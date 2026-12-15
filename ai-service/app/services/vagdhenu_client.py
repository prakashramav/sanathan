import asyncio
import base64
import hashlib
import json
import logging
import os
import re
import time
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple
from urllib.parse import urljoin

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_AI_SERVICE_ROOT = Path(__file__).resolve().parents[2]
_SUPPORTED_EXTENSIONS = (".wav", ".mp3", ".ogg", ".flac")
_DEFAULT_COOLDOWN_SECONDS = 60.0


def canonical_chant_key(text: str) -> str:
    """Compute a punctuation-insensitive hash key for caching Sanskrit verse chants."""
    normalized = unicodedata.normalize("NFC", text or "").strip()
    if not normalized:
        return ""
    stripped = re.sub(r"[\s।॥\|\.,:;!\?\u0964\u0965०-९\d\-–—'\"()\[\]]+", "", normalized).lower()
    if not stripped:
        return ""
    return hashlib.sha256(stripped.encode("utf-8")).hexdigest()[:24]


def prepare_vagdhenu_input(text: str) -> str:
    """Clean trailing verse index numbers while preserving pāda structure for meter detection."""
    cleaned = unicodedata.normalize("NFC", text or "").strip()
    if not cleaned:
        return ""
    cleaned = cleaned.replace("\r\n", "\n")
    cleaned = re.sub(r"॥\s*[\d०-९\-\.\s]+\s*॥", "॥", cleaned)
    cleaned = re.sub(r"\|\|\s*[\d\-\.\s]+\s*\|\|", "॥", cleaned)
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return cleaned[:1500]


def sniff_audio_media_type(data: bytes, filename_hint: Optional[str] = None) -> Tuple[str, str]:
    """Identify WAV/MP3/OGG/FLAC MIME type and file extension from audio bytes."""
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav", ".wav"
    if data.startswith(b"OggS"):
        return "audio/ogg", ".ogg"
    if data.startswith(b"fLaC"):
        return "audio/flac", ".flac"
    if data.startswith(b"ID3") or (len(data) >= 2 and data[0] == 0xFF and (data[1] & 0xE0) == 0xE0):
        return "audio/mpeg", ".mp3"

    hint = (filename_hint or "").lower()
    if hint.endswith(".wav"):
        return "audio/wav", ".wav"
    if hint.endswith(".ogg"):
        return "audio/ogg", ".ogg"
    if hint.endswith(".flac"):
        return "audio/flac", ".flac"
    return "audio/mpeg", ".mp3"


class _PreemptedRemoteError(RuntimeError):
    pass


class VagdhenuClient:
    """Client + local cache for IISc Vāgdhenu meter-aware Sanskrit verse recitation."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        hf_token: Optional[str] = None,
        audio_dir: Optional[str] = None,
        timeout_seconds: Optional[float] = None,
        max_cache_bytes: Optional[int] = None,
    ):
        self.base_url: str = (base_url if base_url is not None else (settings.vagdhenu_url or "")).strip().rstrip("/")
        self.hf_token: Optional[str] = hf_token if hf_token is not None else settings.vagdhenu_hf_token
        self.audio_dir_setting: str = audio_dir if audio_dir is not None else settings.vagdhenu_audio_dir
        self.timeout_seconds: float = float(
            timeout_seconds if timeout_seconds is not None else settings.vagdhenu_timeout_seconds
        )
        default_max_bytes = max(1, int(getattr(settings, "vagdhenu_cache_max_mb", 4096))) * 1024 * 1024
        self.max_cache_bytes: int = int(max_cache_bytes if max_cache_bytes is not None else default_max_bytes)
        self._cooldown_until: float = 0.0
        self._inflight: Dict[str, Tuple[asyncio.Future, bool]] = {}
        self._interactive_count: int = 0
        self._prewarm_queue: Optional[asyncio.Queue] = None
        self._prewarm_worker_task: Optional[asyncio.Task] = None
        self._prewarm_loop: Optional[asyncio.AbstractEventLoop] = None
        self._prewarm_pending: Set[str] = set()
        self._http_client: Optional[httpx.AsyncClient] = None
        self._http_client_loop: Optional[asyncio.AbstractEventLoop] = None
        self._remote_sem: Optional[asyncio.Semaphore] = None
        self._remote_sem_loop: Optional[asyncio.AbstractEventLoop] = None

    @property
    def audio_dir(self) -> Path:
        raw = Path(self.audio_dir_setting or "./static_chant_cache")
        if raw.is_absolute():
            return raw
        return (_AI_SERVICE_ROOT / raw).resolve()

    def is_remote_configured(self) -> bool:
        return bool(self.base_url)

    def cached_count(self) -> int:
        cache_dir = self.audio_dir
        if not cache_dir.is_dir():
            return 0
        count = 0
        for ext in _SUPPORTED_EXTENSIONS:
            count += sum(1 for p in cache_dir.glob(f"*{ext}") if p.is_file() and p.stat().st_size > 64)
        return count

    def _auth_headers(self) -> Dict[str, str]:
        if self.hf_token and self.hf_token.strip():
            return {"Authorization": f"Bearer {self.hf_token.strip()}"}
        return {}

    def get_cached_audio(self, text: str) -> Optional[Tuple[bytes, str, str]]:
        key = canonical_chant_key(text)
        if not key:
            return None
        cache_dir = self.audio_dir
        if not cache_dir.is_dir():
            return None
        for ext in _SUPPORTED_EXTENSIONS:
            candidate = cache_dir / f"{key}{ext}"
            if candidate.is_file() and candidate.stat().st_size > 64:
                try:
                    data = candidate.read_bytes()
                    media_type, _ = sniff_audio_media_type(data, candidate.name)
                    try:
                        os.utime(candidate, None)
                    except OSError:
                        pass
                    return data, media_type, "vagdhenu-chant"
                except OSError as exc:
                    logger.warning("Failed reading cached Vagdhenu file %s: %s", candidate, exc)
        return None

    def enforce_cache_limit(self) -> int:
        """Evict oldest cached audio files when static_chant_cache exceeds max_cache_bytes (ENOSPC prevention)."""
        if self.max_cache_bytes <= 0:
            return 0
        cache_dir = self.audio_dir
        if not cache_dir.is_dir():
            return 0

        entries = []
        total_bytes = 0
        for p in cache_dir.iterdir():
            if not p.is_file() or p.suffix.lower() not in _SUPPORTED_EXTENSIONS:
                continue
            try:
                st = p.stat()
                total_bytes += st.st_size
                entries.append((st.st_mtime, st.st_size, p))
            except OSError:
                continue

        if total_bytes <= self.max_cache_bytes:
            return 0

        target_bytes = int(self.max_cache_bytes * 0.85)
        entries.sort(key=lambda item: item[0])
        removed = 0
        for _, fsize, fpath in entries:
            if total_bytes <= target_bytes:
                break
            try:
                fpath.unlink()
                total_bytes -= fsize
                removed += 1
            except OSError:
                continue
        if removed:
            logger.info("Evicted %d old Vagdhenu audio cache files to stay under %d MB cap.", removed, self.max_cache_bytes // (1024 * 1024))
        return removed

    def save_cached_audio(self, text: str, data: bytes, filename_hint: Optional[str] = None) -> Optional[Path]:
        key = canonical_chant_key(text)
        if not key or len(data) <= 64:
            return None
        _, ext = sniff_audio_media_type(data, filename_hint)
        cache_dir = self.audio_dir
        cache_dir.mkdir(parents=True, exist_ok=True)
        target = cache_dir / f"{key}{ext}"
        tmp_path = cache_dir / f".{key}.tmp"
        tmp_path.write_bytes(data)
        tmp_path.replace(target)
        self.enforce_cache_limit()
        return target

    def _resolve_file_url(self, file_obj: object) -> Optional[str]:
        if isinstance(file_obj, str):
            return file_obj if file_obj.startswith("http") else f"{self.base_url}/gradio_api/file={file_obj.lstrip('/')}"
        if not isinstance(file_obj, dict):
            return None
        direct_url = file_obj.get("url")
        if isinstance(direct_url, str) and direct_url.strip():
            if direct_url.startswith("http"):
                return direct_url
            return urljoin(f"{self.base_url}/", direct_url.lstrip("/"))
        path = file_obj.get("path")
        if isinstance(path, str) and path.strip():
            return f"{self.base_url}/gradio_api/file={path.lstrip('/')}"
        return None

    async def _download_audio_bytes(self, client: httpx.AsyncClient, url: str) -> Tuple[bytes, Optional[str]]:
        resp = await client.get(url, headers=self._auth_headers())
        resp.raise_for_status()
        data = resp.content
        if len(data) <= 64:
            raise RuntimeError("Vagdhenu downloaded audio file was empty.")
        return data, url

    async def _get_http_client(self) -> httpx.AsyncClient:
        loop = asyncio.get_running_loop()
        if (
            self._http_client is not None
            and not self._http_client.is_closed
            and self._http_client_loop is loop
        ):
            return self._http_client
        if self._http_client is not None and not self._http_client.is_closed:
            try:
                await self._http_client.aclose()
            except Exception:
                pass
        self._http_client = httpx.AsyncClient(
            timeout=self.timeout_seconds,
            follow_redirects=True,
            limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
        )
        self._http_client_loop = loop
        return self._http_client

    def _get_remote_semaphore(self) -> asyncio.Semaphore:
        loop = asyncio.get_running_loop()
        if self._remote_sem is None or self._remote_sem_loop is not loop:
            limit = max(1, int(getattr(settings, "vagdhenu_max_concurrency", 4)))
            self._remote_sem = asyncio.Semaphore(limit)
            self._remote_sem_loop = loop
        return self._remote_sem

    async def _call_remote_synthesize(
        self, prepared_text: str, meter_choice: str, seed: int, priority: str = "high"
    ) -> Tuple[bytes, str, str]:
        headers = self._auth_headers()
        client = await self._get_http_client()
        async with self._get_remote_semaphore():
            if self.base_url.endswith("/synthesize") and "/gradio_api/" not in self.base_url:
                resp = await client.post(
                    self.base_url,
                    json={
                        "text": prepared_text,
                        "meter_choice": meter_choice,
                        "seed": seed,
                        "priority": priority,
                    },
                    headers=headers,
                )
                if resp.status_code in (409, 499):
                    raise _PreemptedRemoteError("Vagdhenu low-priority prewarm preempted.")
                resp.raise_for_status()
                ctype = (resp.headers.get("content-type") or "").lower()
                if ctype.startswith("audio/") or resp.content[:4] in (b"RIFF", b"OggS", b"fLaC"):
                    data = resp.content
                    hint = None
                else:
                    payload = resp.json()
                    if payload.get("audio_base64"):
                        data = base64.b64decode(payload["audio_base64"])
                        hint = payload.get("filename")
                    elif payload.get("url"):
                        data, hint = await self._download_audio_bytes(client, payload["url"])
                    else:
                        raise RuntimeError("Unsupported custom Vagdhenu response payload.")
                media_type, _ = sniff_audio_media_type(data, hint)
                return data, media_type, "vagdhenu-chant"

            # Standard Gradio 4/5/6 queue-less HTTP + SSE contract (/gradio_api/call/synthesize)
            call_url = f"{self.base_url}/gradio_api/call/synthesize"
            init_resp = await client.post(
                call_url,
                json={"data": [prepared_text, meter_choice, seed]},
                headers=headers,
            )
            init_resp.raise_for_status()
            event_id = init_resp.json().get("event_id")
            if not event_id:
                raise RuntimeError("Vagdhenu Gradio API did not return event_id.")

            sse_url = f"{call_url}/{event_id}"
            file_url: Optional[str] = None
            current_event = ""
            async with client.stream("GET", sse_url, headers=headers) as sse_resp:
                sse_resp.raise_for_status()
                async for line in sse_resp.aiter_lines():
                    stripped = line.strip()
                    if not stripped:
                        continue
                    if stripped.startswith("event:"):
                        current_event = stripped.split(":", 1)[1].strip().lower()
                        if current_event == "error":
                            raise RuntimeError("Vagdhenu remote Space returned error event.")
                    elif stripped.startswith("data:") and current_event == "complete":
                        raw_json = stripped.split(":", 1)[1].strip()
                        parsed = json.loads(raw_json)
                        if isinstance(parsed, list) and parsed:
                            file_url = self._resolve_file_url(parsed[0])
                        break

            if not file_url:
                raise RuntimeError("Vagdhenu SSE stream completed without output audio URL.")

            data, hint = await self._download_audio_bytes(client, file_url)
            media_type, _ = sniff_audio_media_type(data, hint)
            return data, media_type, "vagdhenu-chant"

    async def synthesize_sanskrit(
        self,
        text: str,
        meter_choice: str = "__auto__",
        seed: int = 60,
        priority: bool = True,
    ) -> Optional[Tuple[bytes, str, str]]:
        """Return Vāgdhenu Sanskrit chant bytes from local disk cache or configured GPU server."""
        cached = self.get_cached_audio(text)
        if cached is not None:
            return cached

        if not self.is_remote_configured():
            return None

        now = time.monotonic()
        if now < self._cooldown_until:
            return None

        prepared = prepare_vagdhenu_input(text)
        key = canonical_chant_key(text)
        if not prepared or not key:
            return None

        inflight_entry = self._inflight.get(key)
        if inflight_entry is not None:
            inflight_future, inflight_is_high = inflight_entry
            if inflight_is_high or not priority:
                return await asyncio.shield(inflight_future)

        loop = asyncio.get_running_loop()
        future: asyncio.Future = loop.create_future()
        self._inflight[key] = (future, bool(priority))
        if priority:
            self._interactive_count += 1

        try:
            audio_bytes, media_type, voice_label = await self._call_remote_synthesize(
                prepared_text=prepared,
                meter_choice=meter_choice,
                seed=seed,
                priority="high" if priority else "low",
            )
            _, ext = sniff_audio_media_type(audio_bytes)
            self.save_cached_audio(text, audio_bytes, filename_hint=f"{key}{ext}")
            result = (audio_bytes, media_type, voice_label)
            if not future.done():
                future.set_result(result)
            return result
        except _PreemptedRemoteError:
            if not future.done():
                future.set_result(None)
            raise
        except asyncio.CancelledError:
            if not future.done():
                future.set_result(None)
            raise
        except Exception as exc:
            self._cooldown_until = time.monotonic() + _DEFAULT_COOLDOWN_SECONDS
            logger.warning("Vagdhenu unavailable for Sanskrit chant synthesis: %s", exc)
            if not future.done():
                future.set_result(None)
            return None
        finally:
            if priority:
                self._interactive_count = max(0, self._interactive_count - 1)
            current_entry = self._inflight.get(key)
            if current_entry is not None and current_entry[0] is future:
                self._inflight.pop(key, None)

    async def stop_prewarm_worker(self) -> None:
        task = self._prewarm_worker_task
        self._prewarm_worker_task = None
        if task is not None and not task.done():
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        self._prewarm_pending.clear()
        self._prewarm_queue = None
        self._prewarm_loop = None
        if self._http_client is not None and not self._http_client.is_closed:
            try:
                await self._http_client.aclose()
            except Exception:
                pass
        self._http_client = None
        self._http_client_loop = None

    async def _prewarm_worker_loop(self) -> None:
        assert self._prewarm_queue is not None
        while True:
            key, text = await self._prewarm_queue.get()
            requeue = False
            try:
                while self._interactive_count > 0 or time.monotonic() < self._cooldown_until:
                    await asyncio.sleep(0.12)
                if self.get_cached_audio(text) is None and self.is_remote_configured():
                    try:
                        await self.synthesize_sanskrit(text, priority=False)
                    except _PreemptedRemoteError:
                        requeue = self.get_cached_audio(text) is None
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.debug("Vagdhenu prewarm skipped item cleanly: %s", exc)
            finally:
                if requeue and self._prewarm_queue is not None and len(self._prewarm_pending) <= 48:
                    await self._prewarm_queue.put((key, text))
                else:
                    self._prewarm_pending.discard(key)
                if self._prewarm_queue is not None:
                    self._prewarm_queue.task_done()

    async def enqueue_prewarm(self, texts: List[str], replace: bool = True) -> Dict[str, int]:
        """Queue uncached Sanskrit verses for idle GPU background chanting."""
        if replace and self._prewarm_queue is not None:
            while not self._prewarm_queue.empty():
                try:
                    dropped_key, _ = self._prewarm_queue.get_nowait()
                    self._prewarm_pending.discard(dropped_key)
                    self._prewarm_queue.task_done()
                except asyncio.QueueEmpty:
                    break

        already_cached = 0
        queued = 0
        seen: Set[str] = set()
        candidates: List[Tuple[str, str]] = []

        for raw in texts[:30]:
            clean = (raw or "").strip()
            key = canonical_chant_key(clean)
            if not clean or not key or key in seen:
                continue
            seen.add(key)
            if self.get_cached_audio(clean) is not None:
                already_cached += 1
            elif key not in self._prewarm_pending and len(self._prewarm_pending) + len(candidates) < 48:
                candidates.append((key, clean))

        if not candidates or not self.is_remote_configured():
            return {"alreadyCached": already_cached, "queued": 0, "total": len(seen)}

        loop = asyncio.get_running_loop()
        if (
            self._prewarm_queue is None
            or self._prewarm_loop is not loop
            or self._prewarm_worker_task is None
            or self._prewarm_worker_task.done()
        ):
            self._prewarm_loop = loop
            self._prewarm_queue = asyncio.Queue()
            self._prewarm_worker_task = loop.create_task(self._prewarm_worker_loop())

        for key, clean in candidates:
            self._prewarm_pending.add(key)
            await self._prewarm_queue.put((key, clean))
            queued += 1

        return {"alreadyCached": already_cached, "queued": queued, "total": len(seen)}


vagdhenu_client = VagdhenuClient()
