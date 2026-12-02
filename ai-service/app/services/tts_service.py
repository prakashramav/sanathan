import logging
import re
from collections import OrderedDict
from typing import Dict, Optional, Tuple

import edge_tts

logger = logging.getLogger(__name__)

# Verified Microsoft Edge Neural TTS voices for Sanskrit recitation and Indian languages ($0 API key required)
VOICE_MAP: Dict[str, Dict[str, str]] = {
    "sa": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural", "locale": "hi-IN"},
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
    "sa": "hi-IN",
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
    """Normalize Vedic/classical verse delimiters into natural spoken pauses."""
    cleaned = (text or "").strip()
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


class NeuralTtsService:
    def __init__(self):
        self._audio_cache: "OrderedDict[Tuple[str, str, str], bytes]" = OrderedDict()

    def resolve_voice(self, lang: str, gender: str = "male") -> str:
        code = (lang or "sa").strip().lower()
        meta = VOICE_MAP.get(code)
        if not meta:
            raise UnsupportedVoiceError(
                f"Server neural voice is unavailable for '{code}'. Use browser SpeechSynthesis fallback."
            )
        pick = "female" if (gender or "").strip().lower() == "female" else "male"
        return meta[pick]

    async def synthesize_mp3(
        self,
        text: str,
        lang: str = "sa",
        gender: str = "male",
        rate: Optional[str] = None,
    ) -> Tuple[bytes, str]:
        voice = self.resolve_voice(lang=lang, gender=gender)
        safe_rate = sanitize_rate(rate)
        cleaned = clean_text_for_speech(text, lang=lang)
        if not cleaned:
            raise ValueError("Text to speak cannot be empty.")

        cache_key = ("std", voice, safe_rate, cleaned)
        if cache_key in self._audio_cache:
            self._audio_cache.move_to_end(cache_key)
            cached_bytes, cached_voice = self._audio_cache[cache_key]
            return cached_bytes, cached_voice

        communicate = edge_tts.Communicate(cleaned, voice, rate=safe_rate)
        chunks = bytearray()
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                chunks.extend(chunk["data"])

        audio_bytes = bytes(chunks)
        if not audio_bytes:
            raise RuntimeError("TTS synthesis returned empty audio buffer.")

        self._audio_cache[cache_key] = (audio_bytes, voice)
        self._audio_cache.move_to_end(cache_key)
        while len(self._audio_cache) > 150:
            self._audio_cache.popitem(last=False)

        return audio_bytes, voice


tts_service = NeuralTtsService()
