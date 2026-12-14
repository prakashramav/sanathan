import logging
import re
from typing import Tuple

from app.services.vagdhenu_client import vagdhenu_client

logger = logging.getLogger(__name__)


class UnsupportedVoiceError(ValueError):
    pass


class VagdhenuUnavailableError(RuntimeError):
    pass


def clean_text_for_speech(text: str, lang: str = "sa") -> str:
    """Normalize Vedic/classical verse delimiters and accents for clean Sanskrit recitation."""
    cleaned = (text or "").strip()
    code = (lang or "sa").strip().lower()
    if code == "sa":
        # Remove Vedic pitch accent combining marks that can confuse meter tokenization
        cleaned = re.sub(r"[\u0951\u0952\u1CD0-\u1CFA]", "", cleaned)
        cleaned = re.sub(r"\u0950", "ओम्,", cleaned)
    # Remove bracketed or trailing verse index numbers inside double dandas e.g. ॥ २-४७ ॥ or || 2.47 ||
    cleaned = re.sub(r"॥\s*[\d०-९\-\.\s]+\s*॥", ".", cleaned)
    cleaned = re.sub(r"\|\|\s*[\d\-\.\s]+\s*\|\|", ".", cleaned)
    # Turn remaining dandas into gentle phrasing pauses
    cleaned = cleaned.replace("॥", ". ").replace("।", ", ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,")
    return cleaned[:2400]


class VagdhenuTtsService:
    """Sanskrit-only shloka chanting service powered strictly by Vāgdhenu (local cache + GPU server)."""

    async def synthesize_sanskrit(
        self,
        text: str,
        lang: str = "sa",
        priority: bool = True,
    ) -> Tuple[bytes, str, str, str]:
        code = (lang or "sa").strip().lower()
        if code != "sa":
            raise UnsupportedVoiceError(
                f"Vāgdhenu chanting is enabled strictly for Sanskrit shlokas ('sa'); '{code}' speech is disabled."
            )

        cleaned = clean_text_for_speech(text, "sa")
        if not cleaned:
            raise ValueError("Chant text cannot be empty.")

        vagdhenu_result = await vagdhenu_client.synthesize_sanskrit(text=text, priority=priority)
        if vagdhenu_result is None:
            raise VagdhenuUnavailableError("Vāgdhenu Sanskrit chanting service is temporarily unavailable.")

        audio_bytes, media_type, voice_label = vagdhenu_result
        return audio_bytes, media_type, voice_label, "vagdhenu"


tts_service = VagdhenuTtsService()
