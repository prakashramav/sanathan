"""Standalone local Vāgdhenu inference server for Sanatana Dharma.

Runs inside the Python 3.10 `vagdhenu` Conda environment and exposes:
  - GET  /health
  - POST /synthesize   (JSON {"text": ..., "meter_choice": "__auto__", "seed": 60} -> audio/wav)
"""

import asyncio
import io
import json
import os
import sys
import threading
import unicodedata
import wave
from contextlib import asynccontextmanager, nullcontext
from pathlib import Path
from typing import Dict, Optional, Tuple

import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

if torch.cuda.is_available():
    # Keep benchmark=False to avoid 10-18s cuDNN autotuning stalls on every unseen verse length
    torch.backends.cudnn.benchmark = False
    torch.set_float32_matmul_precision("high")
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True

_AI_SERVICE_SCRIPTS = Path(__file__).resolve().parent
_REPO_ROOT = _AI_SERVICE_SCRIPTS.parents[1]
ENGINE_DIR = Path(os.environ.get("VAGDHENU_ENGINE_DIR", str(_REPO_ROOT / "vagdhenu-engine"))).resolve()
SRC_DIR = ENGINE_DIR / "src"
BIGVGAN_DIR = ENGINE_DIR / "BigVGAN"
MODELS_DIR = ENGINE_DIR / "models"

for _p in (str(SRC_DIR), str(BIGVGAN_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import prep_text as PT  # type: ignore  # noqa: E402
from chant_text import (  # type: ignore  # noqa: E402
    _aksharas,
    _anusvara_m,
    _danda_fix,
    _ends_halant,
    _hna_metathesis,
    _rep_depths,
    _visarga_ksha,
    _vocalic_l,
    detect_meter_key,
    n_aksharas,
    split_padas,
)
from f5_tts.infer.utils_infer import chunk_text  # type: ignore  # noqa: E402
from f5_tts.model.utils import convert_char_to_pinyin  # type: ignore  # noqa: E402
from render_core import FALLBACK_METER, Renderer, SR  # type: ignore  # noqa: E402

BANK_PATH = SRC_DIR / "reference_bank" / "bank.json"
VOCAB_PATH = Path(os.environ.get("VAGDHENU_VOCAB", str(MODELS_DIR / "vocab.txt")))
if not VOCAB_PATH.is_file():
    VOCAB_PATH = SRC_DIR / "reference_bank" / "vocab.txt"

VOICE_PATH = Path(os.environ.get("VAGDHENU_VOICE", str(MODELS_DIR / "voice_steer_ema_2026-06-17.pt")))
VOC_PATH = Path(os.environ.get("VAGDHENU_VOC", str(MODELS_DIR / "voc_bigvgan_EMA_2026-06-11.pth")))
AUTO = "__auto__"
# NFE=12 + CFG=2.2 with BF16 CFM + FP32 BigVGAN gives crisp, click-free, unclipped chanting
NFE = int(os.environ.get("VAGDHENU_NFE", "12"))
CFG_STRENGTH = float(os.environ.get("VAGDHENU_CFG", "2.2"))
REQUEST_DEVICE = os.environ.get("VAGDHENU_DEVICE", "auto").strip().lower()
BIGVGAN_CPU = os.environ.get("VAGDHENU_BIGVGAN_CPU", "0").strip() == "1"
HOP_LENGTH = 256
TARGET_RMS = 0.1

_bank = json.loads(BANK_PATH.read_text(encoding="utf-8"))
_ALIAS = {}
for _k, _v in _bank.items():
    if _k.startswith("_") or not isinstance(_v, dict) or "wav" not in _v:
        continue
    _ALIAS[_k.lower()] = _k
    _ALIAS[_v["wav"].replace(".wav", "").lower()] = _k


def _resolve_device() -> str:
    if REQUEST_DEVICE in ("cuda", "cpu"):
        return REQUEST_DEVICE
    return "cuda" if torch.cuda.is_available() else "cpu"


def _resolve_meter(text: str, requested_meter: str) -> str:
    if requested_meter and requested_meter != AUTO:
        return _ALIAS.get(requested_meter.strip().lower(), requested_meter.strip())
    detected = detect_meter_key(text)
    if detected and detected.lower() in _ALIAS:
        return _ALIAS[detected.lower()]
    # Default unrecognized/prose Vedic passages to anushtubh (smoother 59-click steady pandit voice vs 178-click vasantatilaka)
    return _ALIAS.get("anushtubh", FALLBACK_METER)


def _float32_to_wav_bytes(samples: np.ndarray, sample_rate: int = SR) -> bytes:
    arr = np.asarray(samples, dtype=np.float32)
    arr = np.nan_to_num(arr, nan=0.0, posinf=1.0, neginf=-1.0)
    arr = np.clip(arr, -1.0, 1.0)
    pcm16 = (arr * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm16.tobytes())
    return buf.getvalue()


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    meter_choice: str = Field(AUTO)
    seed: int = Field(60, ge=0, le=10000)
    priority: str = Field("high")


class _PreemptedError(RuntimeError):
    pass


_renderer: Optional[Renderer] = None
_gpu_lock = asyncio.Lock()
_state_lock = threading.Lock()
_high_epoch = 0
_high_waiters = 0
_active_device = _resolve_device()
_use_bf16 = torch.cuda.is_available() and torch.cuda.is_bf16_supported()
# Cache normalized 24 kHz reference waveforms on GPU/CPU to skip per-verse disk I/O cleanly
_ref_bundle_cache: Dict[str, Tuple[torch.Tensor, int, str, float, float]] = {}


def _offload_bigvgan_to_cpu(renderer: Renderer) -> None:
    renderer.g = renderer.g.to("cpu").eval()

    def _cpu_bvgan(mel):
        m = torch.from_numpy(mel).to("cpu")
        with torch.inference_mode():
            if m.dim() == 3 and m.shape[1] != 100 and m.shape[2] == 100:
                m = m.transpose(1, 2)
            return renderer.g(m).squeeze().cpu().numpy().astype(np.float32)

    renderer._bvgan = _cpu_bvgan  # type: ignore[method-assign]


def _load_renderer() -> Renderer:
    global _renderer, _active_device, _use_bf16
    if _renderer is not None:
        return _renderer

    if not VOICE_PATH.is_file() or not VOC_PATH.is_file():
        raise FileNotFoundError(
            f"Missing Vāgdhenu checkpoints: VOICE={VOICE_PATH.exists()} VOC={VOC_PATH.exists()}"
        )

    device = _resolve_device()
    try:
        r = Renderer(
            str(VOICE_PATH),
            str(VOC_PATH),
            str(BANK_PATH),
            device=device,
            vocab_file=str(VOCAB_PATH),
            nfe=NFE,
            cfg=CFG_STRENGTH,
        )
        if device == "cuda" and BIGVGAN_CPU:
            _offload_bigvgan_to_cpu(r)
            torch.cuda.empty_cache()
        _active_device = device
        _use_bf16 = device == "cuda" and torch.cuda.is_bf16_supported()
    except RuntimeError as exc:
        if device == "cuda" and "out of memory" in str(exc).lower():
            torch.cuda.empty_cache()
            r = Renderer(
                str(VOICE_PATH),
                str(VOC_PATH),
                str(BANK_PATH),
                device="cpu",
                vocab_file=str(VOCAB_PATH),
                nfe=NFE,
                cfg=CFG_STRENGTH,
            )
            _active_device = "cpu"
            _use_bf16 = False
        else:
            raise
    _renderer = r
    return _renderer


def _get_cached_ref_bundle(
    renderer: Renderer, cache_key: str, ref_audio_path: str, ref_text: str, sps: float, ref_len: float
) -> Tuple[torch.Tensor, int, str, float, float]:
    cached = _ref_bundle_cache.get(cache_key)
    if cached is not None:
        return cached

    audio, sr = renderer._ta.load(ref_audio_path)
    if audio.shape[0] > 1:
        audio = torch.mean(audio, dim=0, keepdim=True)
    ref_rms = float(torch.sqrt(torch.mean(torch.square(audio))))
    if ref_rms > 0 and ref_rms < TARGET_RMS:
        audio = audio * (TARGET_RMS / ref_rms)
    if sr != SR:
        audio = renderer._ta.transforms.Resample(sr, SR)(audio)
    audio = audio.to(renderer.device).contiguous()
    ref_audio_len = int(audio.shape[-1] // HOP_LENGTH)

    padded_ref = ref_text
    if len(padded_ref.encode("utf-8")) > 0 and len(padded_ref[-1].encode("utf-8")) == 1 and not padded_ref.endswith(" "):
        padded_ref += " "

    bundle = (audio, ref_audio_len, padded_ref, float(sps), float(ref_len))
    _ref_bundle_cache[cache_key] = bundle
    return bundle


def _decode_mel_bigvgan_fp32(renderer: Renderer, mel: torch.Tensor) -> np.ndarray:
    """Keep BigVGAN waveform synthesis strictly in FP32 to avoid quantization clicks or uneven timbre."""
    if renderer.device != "cuda" or BIGVGAN_CPU or next(renderer.g.parameters()).device.type == "cpu":
        y = renderer._bvgan(mel.float().cpu().numpy())
    else:
        with torch.inference_mode():
            m = mel.float()
            if m.dim() == 3 and m.shape[1] != 100 and m.shape[2] == 100:
                m = m.transpose(1, 2)
            y = renderer.g(m).squeeze().cpu().numpy().astype(np.float32)

    mx = float(np.abs(y).max()) if y.size else 0.0
    if mx > 1.0:
        y = (y / mx) * 0.97
    return y.astype(np.float32, copy=False)


def _crossfade_concat(waves: list) -> np.ndarray:
    if len(waves) == 1:
        return waves[0]
    out = waves[0]
    xfade = int(0.12 * SR)
    for nxt in waves[1:]:
        n = min(xfade, len(out), len(nxt))
        if n <= 0:
            out = np.concatenate([out, nxt])
        else:
            fade_out = np.linspace(1.0, 0.0, n, dtype=np.float32)
            fade_in = np.linspace(0.0, 1.0, n, dtype=np.float32)
            mid = out[-n:] * fade_out + nxt[:n] * fade_in
            out = np.concatenate([out[:-n], mid, nxt[n:]])
    return out


def _synthesize_fast(
    renderer: Renderer,
    text: str,
    meter_choice: str,
    seed: int,
    check_preempt,
) -> Tuple[int, np.ndarray, str]:
    deva_text = PT.to_deva(text)
    meter = _resolve_meter(deva_text, meter_choice)
    padas = split_padas(deva_text)
    if not padas:
        raise ValueError("empty text")

    pieces = [_vocalic_l(_hna_metathesis(_danda_fix(_visarga_ksha(_anusvara_m(PT.model_text(p)))))) for p in padas]
    pieces = [p for p in pieces if p.strip()]
    if not pieces:
        raise ValueError("empty chantable text after normalization")

    ref_audio, ref_t, ref_sps, ref_len = renderer._get_ref(meter)
    bundle_key = f"meter:{meter.lower()}"

    _mono = max((_rep_depths(_aksharas(x))[0] for x in pieces), default=1)
    _di = max((_rep_depths(_aksharas(x))[1] for x in pieces), default=1)
    _pick = None
    if _di >= 3:
        _pick = next(
            (k for k in ["prime_jaya", "prime_chata"] if k in renderer._primes and renderer._primes[k].get("di_max", 0) >= _di),
            None,
        ) or next(
            (k for k, v in renderer._primes.items() if isinstance(v, dict) and v.get("di_max", 0) >= _di),
            None,
        )
    if _pick is None and _mono >= 2 and "prime_mono" in renderer._primes and renderer._primes["prime_mono"].get("mono_max", 0) >= _mono:
        _pick = "prime_mono"
    if _pick:
        _pv = renderer._primes[_pick]
        ref_audio, ref_t = renderer._preprocess(os.path.join(renderer._bdir, _pv["wav"]), _pv["ref_text"], clip_short=True)
        _prb, _psr = renderer._ta.load(ref_audio)
        ref_len = _prb.shape[-1] / _psr
        bundle_key = f"prime:{_pick}"

    cond_audio, ref_audio_len, padded_ref, active_sps, active_ref_len = _get_cached_ref_bundle(
        renderer, bundle_key, ref_audio, ref_t, ref_sps, ref_len
    )

    nsyll = [n_aksharas(x) for x in pieces]
    detected_exact = bool(detect_meter_key(deva_text)) if (meter_choice == AUTO) else True
    base_gap = float(renderer.gap if detected_exact else min(renderer.gap, 0.40))
    gaps = [
        np.zeros(int(base_gap * SR) + (int(renderer.gap_halant * SR) if _ends_halant(p) else 0), dtype=np.float32)
        for p in pieces
    ]

    max_chars = max(90, int(len(padded_ref.encode("utf-8")) / max(0.5, active_ref_len) * max(4.0, 25.0 - active_ref_len)))
    bseg = []
    # Accelerate Transformer ODE steps via Ampere bf16 while leaving BigVGAN purely FP32
    cfm_amp_ctx = (
        torch.amp.autocast("cuda", dtype=torch.bfloat16)
        if renderer.device == "cuda" and _use_bf16
        else nullcontext()
    )

    for i, piece in enumerate(pieces):
        check_preempt()
        sub_chunks = chunk_text(piece, max_chars=max_chars) or [piece]
        piece_waves = []

        for chunk in sub_chunks:
            text_list = convert_char_to_pinyin([padded_ref + chunk])
            chunk_sylls = n_aksharas(chunk) or (nsyll[i] / len(sub_chunks))
            est_dur_sec = active_ref_len + (chunk_sylls * active_sps if active_sps > 0 else 0.0)
            dur_frames = max(ref_audio_len + 16, int(est_dur_sec * SR / HOP_LENGTH))

            best_wave: Optional[np.ndarray] = None
            for att in range(3):
                check_preempt()
                torch.manual_seed(int(seed) + att)
                with torch.inference_mode(), cfm_amp_ctx:
                    gen, _ = renderer.cfm.sample(
                        cond=cond_audio,
                        text=text_list,
                        duration=dur_frames,
                        steps=renderer.nfe,
                        cfg_strength=renderer.cfg,
                        sway_sampling_coef=-1.0,
                    )
                mel = gen[:, ref_audio_len:, :].float().permute(0, 2, 1).contiguous()
                check_preempt()
                y = _decode_mel_bigvgan_fp32(renderer, mel)
                best_wave = y
                rms = float(np.sqrt(np.mean(np.square(y)))) if y.size else 0.0
                if np.isfinite(y).all() and rms > 0.04:
                    break
            piece_waves.append(best_wave if best_wave is not None else np.zeros(2400, dtype=np.float32))

        bseg.append(_crossfade_concat(piece_waves))

    slp = PT.align_slp1(padas[0])
    fric = bool(slp) and slp[0] in ("S", "z", "s", "h")
    halant = _ends_halant(pieces[-1])
    final = renderer._stitch(bseg, gaps, fric=fric, halant=halant)
    return SR, final, meter


def _synthesize_blocking(
    text: str,
    meter_choice: str,
    seed: int,
    is_low_priority: bool = False,
    start_epoch: int = 0,
    cancel_event: Optional[threading.Event] = None,
):
    renderer = _load_renderer()

    def _check_preempt():
        if cancel_event is not None and cancel_event.is_set():
            raise _PreemptedError("Aborted because client disconnected.")
        if not is_low_priority:
            return
        with _state_lock:
            if _high_waiters > 0 or _high_epoch != start_epoch:
                raise _PreemptedError("Preempted by interactive user chant request.")

    _check_preempt()
    orig_transformer_forward = renderer.cfm.transformer.forward
    if is_low_priority or cancel_event is not None:
        def _guarded_transformer_forward(*args, **kwargs):
            _check_preempt()
            return orig_transformer_forward(*args, **kwargs)

        renderer.cfm.transformer.forward = _guarded_transformer_forward

    try:
        try:
            sr, audio, meter = _synthesize_fast(renderer, text, meter_choice, seed, _check_preempt)
        except RuntimeError as exc:
            if isinstance(exc, _PreemptedError):
                raise
            if renderer.device == "cuda" and "out of memory" in str(exc).lower():
                torch.cuda.empty_cache()
                _offload_bigvgan_to_cpu(renderer)
                sr, audio, meter = _synthesize_fast(renderer, text, meter_choice, seed, _check_preempt)
            else:
                raise
    finally:
        if is_low_priority or cancel_event is not None:
            renderer.cfm.transformer.forward = orig_transformer_forward
    return _float32_to_wav_bytes(audio, sr), meter


@asynccontextmanager
async def lifespan(_app: FastAPI):
    renderer = _load_renderer()
    try:
        # Warm up primary anushtubh meter ref cache and CUDA kernels at startup
        await asyncio.to_thread(
            _synthesize_fast,
            renderer,
            "धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः । मामकाः पाण्डवाश्चैव किमकुर्वत सञ्जय ॥",
            "anushtubh",
            60,
            lambda: None,
        )
    except Exception:
        pass
    yield


app = FastAPI(title="Vāgdhenu Local Chanting Engine", lifespan=lifespan)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "loaded": _renderer is not None,
        "device": _active_device,
        "bf16": _use_bf16,
        "nfe": NFE,
        "voiceFile": VOICE_PATH.name,
        "vocoderFile": VOC_PATH.name,
    }


@app.post("/synthesize")
async def synthesize(request: Request, payload: SynthesizeRequest):
    global _high_epoch, _high_waiters
    clean = (payload.text or "").strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    is_low = (payload.priority or "high").strip().lower() == "low"
    with _state_lock:
        if not is_low:
            _high_epoch += 1
            _high_waiters += 1
        start_epoch = _high_epoch

    cancel_event = threading.Event()

    async def _watch_disconnect() -> None:
        while not cancel_event.is_set():
            if await request.is_disconnected():
                cancel_event.set()
                return
            await asyncio.sleep(0.15)

    watch_task = asyncio.create_task(_watch_disconnect())
    try:
        async with _gpu_lock:
            wav_bytes, meter = await asyncio.to_thread(
                _synthesize_blocking,
                clean,
                payload.meter_choice,
                payload.seed,
                is_low,
                start_epoch,
                cancel_event,
            )
    except _PreemptedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Vāgdhenu synthesis error: {exc}")
    finally:
        cancel_event.set()
        watch_task.cancel()
        try:
            await watch_task
        except asyncio.CancelledError:
            pass
        if not is_low:
            with _state_lock:
                _high_waiters = max(0, _high_waiters - 1)
    ascii_meter = (
        _bank.get(meter, {}).get("wav", "").replace(".wav", "")
        or unicodedata.normalize("NFKD", meter).encode("ascii", "ignore").decode("ascii")
        or "fallback"
    )
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "X-Detected-Meter": ascii_meter,
            "Cache-Control": "public, max-age=86400",
        },
    )


if __name__ == "__main__":
    import uvicorn

    host = os.environ.get("VAGDHENU_HOST", "127.0.0.1")
    port = int(os.environ.get("VAGDHENU_PORT", "7860"))
    uvicorn.run(app, host=host, port=port, log_level="info")
