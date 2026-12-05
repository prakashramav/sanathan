import asyncio
import logging
import re
from collections import OrderedDict
from typing import AsyncIterator, Dict, Optional, Tuple

import edge_tts

from app.services.vagdhenu_client import vagdhenu_client

logger = logging.getLogger(__name__)

# Verified Microsoft Edge Neural TTS voices for Sanskrit recitation and Indian languages ($0 API key required)
VOICE_MAP: Dict[str, Dict[str, str]] = {
    "sa": {"male": "mr-IN-ManoharNeural", "female": "mr-IN-AarohiNeural", "locale": "mr-IN"},
    "hi": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural", "locale": "hi-IN"},
    "te": {"male": "te-IN-MohanNeural", "female": "te-IN-ShrutiNeural", "locale": "te-IN"},
    "ta": {"male": "ta-IN-ValluvarNeural", "female": "ta-IN-PallaviNeural", "locale": "ta-IN"},
    "kn": {"male": "kn-IN-GaganNeural", "female": "kn-IN-SapnaNeural", "locale": "kn-IN"},
    "ml": {"male": "ml-IN-MidhunNeural", "female": "ml-IN-SobhanaNeural", "locale": "ml-IN"},
    "bn": {"male": "bn-IN-BashkarNeural", "female": "bn-IN-TanishaaNeural", "locale": "bn-IN"},
    "gu": {"male": "gu-IN-NiranjanNeural", "female": "gu-IN-DhwaniNeural", "locale": "gu-IN"},
    "mr": {"male": "mr-IN-ManoharNeural", "female": "mr-IN-AarohiNeural", "locale": "mr-IN"},
    "ur": {"male": "ur-IN-SalmanNeural", "female": "ur-IN-GulNeural", "locale": "ur-IN"},
    "ne": {"male": "ne-NP-SagarNeural", "female": "ne-NP-HemkalaNeural", "locale": "ne-NP"},
    "en": {"male": "en-IN-PrabhatNeural", "female": "en-IN-NeerjaExpressiveNeural", "locale": "en-IN"},
    # Devanagari / Perso-Arabic sister languages that read naturally through Hindi/Urdu neural phonetics
    "kok": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural", "locale": "hi-IN"},
    "mai": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural", "locale": "hi-IN"},
    "doi": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural", "locale": "hi-IN"},
    "bho": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural", "locale": "hi-IN"},
    "sd": {"male": "ur-IN-SalmanNeural", "female": "ur-IN-GulNeural", "locale": "ur-IN"},
}

BROWSER_TTS_LOCALE_MAP: Dict[str, str] = {
    "sa": "mr-IN",
    "hi": "hi-IN",
    "te": "te-IN",
    "ta": "ta-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "bn": "bn-IN",
    "mr": "mr-IN",
    "gu": "gu-IN",
    "or": "or-IN",
    "pa": "pa-IN",
    "as": "as-IN",
    "ur": "ur-IN",
    "ne": "ne-NP",
    "en": "en-IN",
    "kok": "kok-IN",
    "mai": "mai-IN",
    "doi": "doi-IN",
    "mni": "mni-IN",
    "sd": "sd-IN",
    "bho": "bho-IN",
}


class UnsupportedVoiceError(ValueError):
    pass


def clean_text_for_speech(text: str, lang: str = "sa") -> str:
    """Normalize Vedic/classical verse delimiters into natural Indian Sanskrit spoken pauses."""
    cleaned = (text or "").strip()
    if (lang or "sa").strip().lower() == "sa":
        # Remove Vedic pitch accent combining marks that can trigger TTS pauses/stutters
        cleaned = re.sub(r"[\u0951\u0952\u1CD0-\u1CFA]", "", cleaned)
        # Render standalone Om symbol phonetically so voice opens smoothly
        cleaned = re.sub(r"\u0950", "ओम्,", cleaned)
    # Remove bracketed or trailing verse index numbers inside double dandas e.g. ॥ २-४७ ॥ or || 2.47 ||
    cleaned = re.sub(r"॥\s*[\d०-९\-\.\s]+\s*॥", ".", cleaned)
    cleaned = re.sub(r"\|\|\s*[\d\-\.\s]+\s*\|\|", ".", cleaned)
    # Turn remaining dandas into gentle breathing pauses
    cleaned = cleaned.replace("॥", ". ").replace("।", ", ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:2400]


def sanitize_rate(rate: Optional[str]) -> str:
    """Accept playback speed multiplier ('1.0', '0.75') or percentage ('+10%', '-15%')."""
    if not rate:
        return "+0%"
    raw = str(rate).strip()
    if raw.endswith("%"):
        try:
            pct = max(-40, min(60, int(float(raw[:-1]))))
            return f"{pct:+d}%"
        except ValueError:
            return "+0%"
    try:
        mult = max(0.6, min(1.6, float(raw)))
        pct = int(round((mult - 1.0) * 100))
        return f"{pct:+d}%"
    except ValueError:
        return "+0%"


def resolve_prosody(lang: str = "sa", gender: str = "male", rate: Optional[str] = None) -> Tuple[str, str]:
    """Apply calm traditional chanting rate & resonant pitch for Sanskrit recitation."""
    base_rate = sanitize_rate(rate)
    if (lang or "sa").strip().lower() != "sa":
        return base_rate, "+0Hz"
    base_pct = int(base_rate[:-1])
    chant_pct = max(-40, min(60, base_pct - 8))
    pitch = "-2Hz" if (gender or "").strip().lower() == "female" else "-4Hz"
    return f"{chant_pct:+d}%", pitch


class NeuralTtsService:
    def __init__(self):
        self._audio_cache: "OrderedDict[Tuple[str, ...], Tuple[bytes, str]]" = OrderedDict()
        self._inflight: Dict[Tuple[str, ...], asyncio.Future] = {}

    def resolve_voice(self, lang: str, gender: str = "male") -> str:
        code = (lang or "sa").strip().lower()
        meta = VOICE_MAP.get(code)
        if not meta:
            raise UnsupportedVoiceError(
                f"Server neural voice is unavailable for '{code}'. Use browser SpeechSynthesis fallback."
            )
        pick = "female" if (gender or "").strip().lower() == "female" else "male"
        return meta[pick]

    def _prepare_request(
        self, text: str, lang: str, gender: str, rate: Optional[str]
    ) -> Tuple[Tuple[str, ...], str, str, str, str]:
        voice = self.resolve_voice(lang=lang, gender=gender)
        safe_rate, safe_pitch = resolve_prosody(lang=lang, gender=gender, rate=rate)
        cleaned = clean_text_for_speech(text, lang=lang)
        if not cleaned:
            raise ValueError("Text to speak cannot be empty.")
        cache_key = ("v2", voice, safe_rate, safe_pitch, cleaned)
        return cache_key, voice, safe_rate, safe_pitch, cleaned

    def _store_cache(self, cache_key: Tuple[str, ...], audio_bytes: bytes, voice: str) -> None:
        self._audio_cache[cache_key] = (audio_bytes, voice)
        self._audio_cache.move_to_end(cache_key)
        while len(self._audio_cache) > 400:
            self._audio_cache.popitem(last=False)

    async def stream_mp3_with_first_chunk(
        self,
        text: str,
        lang: str = "sa",
        gender: str = "male",
        rate: Optional[str] = None,
    ) -> Tuple[bytes, Optional[AsyncIterator[bytes]], str]:
        """Validate first MP3 frame before HTTP 200 and stream subsequent audio chunks immediately."""
        cache_key, voice, safe_rate, safe_pitch, cleaned = self._prepare_request(text, lang, gender, rate)

        if cache_key in self._audio_cache:
            self._audio_cache.move_to_end(cache_key)
            cached_bytes, cached_voice = self._audio_cache[cache_key]
            return cached_bytes, None, cached_voice

        inflight = self._inflight.get(cache_key)
        if inflight is not None:
            audio_bytes, cached_voice = await asyncio.shield(inflight)
            return audio_bytes, None, cached_voice

        loop = asyncio.get_running_loop()
        future: asyncio.Future = loop.create_future()
        self._inflight[cache_key] = future

        communicate = edge_tts.Communicate(cleaned, voice, rate=safe_rate, pitch=safe_pitch)
        stream_iter = communicate.stream()
        first_chunk = b""

        try:
            async for chunk in stream_iter:
                if chunk.get("type") == "audio" and chunk.get("data"):
                    first_chunk = chunk["data"]
                    break
            if not first_chunk:
                raise RuntimeError("TTS synthesis returned empty audio buffer.")
        except Exception as exc:
            self._inflight.pop(cache_key, None)
            if not future.done():
                future.set_exception(exc)
            raise

        async def _remaining_chunks() -> AsyncIterator[bytes]:
            collected = bytearray(first_chunk)
            try:
                async for chunk in stream_iter:
                    if chunk.get("type") == "audio" and chunk.get("data"):
                        data = chunk["data"]
                        collected.extend(data)
                        yield data
                audio_bytes = bytes(collected)
                self._store_cache(cache_key, audio_bytes, voice)
                if not future.done():
                    future.set_result((audio_bytes, voice))
            except BaseException as stream_exc:
                if not future.done():
                    err = (
                        RuntimeError("TTS synthesis stream aborted")
                        if isinstance(stream_exc, BaseException) and not isinstance(stream_exc, Exception)
                        else stream_exc
                    )
                    future.set_exception(err)
                raise
            finally:
                self._inflight.pop(cache_key, None)

        return first_chunk, _remaining_chunks(), voice

    async def synthesize_with_fallback(
        self,
        text: str,
        lang: str = "sa",
        gender: str = "male",
        rate: Optional[str] = None,
    ) -> Tuple[bytes, Optional[AsyncIterator[bytes]], str, str, str]:
        """Try Vāgdhenu meter-aware chanting for Sanskrit; fall back seamlessly to Indian Neural TTS."""
        code = (lang or "sa").strip().lower()
        if code == "sa":
            vagdhenu_result = await vagdhenu_client.synthesize_sanskrit(text=text)
            if vagdhenu_result is not None:
                audio_bytes, media_type, voice_label = vagdhenu_result
                return audio_bytes, None, voice_label, media_type, "vagdhenu"

        first_chunk, remainder, voice = await self.stream_mp3_with_first_chunk(
            text=text, lang=lang, gender=gender, rate=rate
        )
        return first_chunk, remainder, voice, "audio/mpeg", "edge-tts"

    async def synthesize_mp3(
        self,
        text: str,
        lang: str = "sa",
        gender: str = "male",
        rate: Optional[str] = None,
    ) -> Tuple[bytes, str]:
        first_chunk, remainder, voice = await self.stream_mp3_with_first_chunk(
            text=text, lang=lang, gender=gender, rate=rate
        )
        if remainder is None:
            return first_chunk, voice
        chunks = bytearray(first_chunk)
        async for chunk in remainder:
            chunks.extend(chunk)
        return bytes(chunks), voice


tts_service = NeuralTtsService()
