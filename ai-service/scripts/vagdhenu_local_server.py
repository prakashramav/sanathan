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
import unicodedata
import wave
from pathlib import Path
from typing import Optional

import numpy as np
import torch
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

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
from render_core import FALLBACK_METER, Renderer, SR, detect_meter_key  # type: ignore  # noqa: E402

BANK_PATH = SRC_DIR / "reference_bank" / "bank.json"
VOCAB_PATH = Path(os.environ.get("VAGDHENU_VOCAB", str(MODELS_DIR / "vocab.txt")))
if not VOCAB_PATH.is_file():
    VOCAB_PATH = SRC_DIR / "reference_bank" / "vocab.txt"

VOICE_PATH = Path(os.environ.get("VAGDHENU_VOICE", str(MODELS_DIR / "voice_steer_ema_2026-06-17.pt")))
VOC_PATH = Path(os.environ.get("VAGDHENU_VOC", str(MODELS_DIR / "voc_bigvgan_EMA_2026-06-11.pth")))
AUTO = "__auto__"
NFE = int(os.environ.get("VAGDHENU_NFE", "16"))
REQUEST_DEVICE = os.environ.get("VAGDHENU_DEVICE", "auto").strip().lower()
BIGVGAN_CPU = os.environ.get("VAGDHENU_BIGVGAN_CPU", "0").strip() == "1"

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
    return _ALIAS.get((detected or "").lower(), FALLBACK_METER)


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


app = FastAPI(title="Vāgdhenu Local Chanting Engine")
_renderer: Optional[Renderer] = None
_gpu_lock = asyncio.Lock()
_active_device = _resolve_device()


def _offload_bigvgan_to_cpu(renderer: Renderer) -> None:
    renderer.g = renderer.g.to("cpu").eval()

    def _cpu_bvgan(mel):
        m = torch.from_numpy(mel).to("cpu")
        with torch.no_grad():
            if m.dim() == 3 and m.shape[1] != 100 and m.shape[2] == 100:
                m = m.transpose(1, 2)
            return renderer.g(m).squeeze().cpu().numpy().astype(np.float32)

    renderer._bvgan = _cpu_bvgan  # type: ignore[method-assign]


def _load_renderer() -> Renderer:
    global _renderer, _active_device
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
        )
        if device == "cuda" and BIGVGAN_CPU:
            _offload_bigvgan_to_cpu(r)
            torch.cuda.empty_cache()
        _active_device = device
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
            )
            _active_device = "cpu"
        else:
            raise
    _renderer = r
    return _renderer


def _synthesize_blocking(text: str, meter_choice: str, seed: int):
    renderer = _load_renderer()
    deva_text = PT.to_deva(text)
    meter = _resolve_meter(deva_text, meter_choice)
    try:
        sr, audio = renderer.render_one(deva_text, meter, seed=int(seed))
    except RuntimeError as exc:
        if renderer.device == "cuda" and "out of memory" in str(exc).lower():
            torch.cuda.empty_cache()
            _offload_bigvgan_to_cpu(renderer)
            sr, audio = renderer.render_one(deva_text, meter, seed=int(seed))
        else:
            raise
    finally:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    return _float32_to_wav_bytes(audio, sr), meter


@app.on_event("startup")
def warmup_on_startup() -> None:
    _load_renderer()


@app.get("/health")
def health():
    return {
        "status": "ok",
        "loaded": _renderer is not None,
        "device": _active_device,
        "nfe": NFE,
        "voiceFile": VOICE_PATH.name,
        "vocoderFile": VOC_PATH.name,
    }


@app.post("/synthesize")
async def synthesize(payload: SynthesizeRequest):
    clean = (payload.text or "").strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    async with _gpu_lock:
        try:
            wav_bytes, meter = await asyncio.to_thread(
                _synthesize_blocking, clean, payload.meter_choice, payload.seed
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Vāgdhenu synthesis error: {exc}")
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
