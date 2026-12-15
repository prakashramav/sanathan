import json
import logging
import re
import threading
import time
import unicodedata
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple


class TranslationServiceBusyError(RuntimeError):
    """Raised when external translation providers are temporarily rate-limited."""


_INDIC_SCRIPT_BASES: Dict[str, int] = {
    "hi": 0x0900,
    "mr": 0x0900,
    "ne": 0x0900,
    "mai": 0x0900,
    "bho": 0x0900,
    "kok": 0x0900,
    "doi": 0x0900,
    "sa": 0x0900,
    "bn": 0x0980,
    "as": 0x0980,
    "pa": 0x0A00,
    "gu": 0x0A80,
    "or": 0x0B00,
    "ta": 0x0B80,
    "te": 0x0C00,
    "kn": 0x0C80,
    "ml": 0x0D00,
}

_TAMIL_CONSONANT_FALLBACK: Dict[int, int] = {
    0x16: 0x15, 0x17: 0x15, 0x18: 0x15,
    0x1B: 0x1A, 0x1D: 0x1C, 0x1E: 0x1C,
    0x20: 0x1F, 0x21: 0x1F, 0x22: 0x1F,
    0x25: 0x24, 0x26: 0x24, 0x27: 0x24,
    0x2B: 0x2A, 0x2C: 0x2A, 0x2D: 0x2A,
    0x36: 0x38,
}

_DEVANAGARI_SPECIAL_MAP: Dict[int, int] = {
    0x0D: 0x0E,
    0x11: 0x12,
    0x45: 0x46,
    0x49: 0x4A,
}


def normalize_indic_script_text(text: str, target_code: str) -> str:
    """Repair stray cross-Brahmic characters (e.g. Bengali/Devanagari tokens in Telugu) and dotted circles."""
    if not text:
        return ""
    cleaned = text.replace("\u25cc", "")
    target_base = _INDIC_SCRIPT_BASES.get(target_code)
    if target_base is None:
        return cleaned

    out: List[str] = []
    for ch in cleaned:
        cp = ord(ch)
        if 0x0900 <= cp <= 0x0D7F:
            src_base = (cp // 0x80) * 0x80
            if src_base == target_base:
                out.append(ch)
                continue
            offset = cp - src_base
            if offset in (0x64, 0x65):
                out.append("." if offset == 0x64 else "")
                continue
            if 0x66 <= offset <= 0x6F:
                out.append(str(offset - 0x66))
                continue
            if target_code in ("ta", "te", "kn", "ml") and offset in _DEVANAGARI_SPECIAL_MAP:
                offset = _DEVANAGARI_SPECIAL_MAP[offset]
            # Map Tamil/Malayalam LLLA (ழ/ഴ, 0x34) to standard retroflex LLA (ళ/ळ, 0x33) in non-Tamil/Malayalam scripts
            if offset == 0x34 and target_code not in ("ta", "ml"):
                offset = 0x33
            cand_cp = target_base + offset
            if target_code == "ta" and offset in _TAMIL_CONSONANT_FALLBACK and unicodedata.category(chr(cand_cp)) == "Cn":
                cand_cp = target_base + _TAMIL_CONSONANT_FALLBACK[offset]
            if unicodedata.category(chr(cand_cp)) != "Cn":
                out.append(chr(cand_cp))
        else:
            out.append(ch)
    return "".join(out)

import httpx
from deep_translator import GoogleTranslator

from app.config import settings
from app.db.mongo import mongo_repo

logger = logging.getLogger(__name__)

TRANSLATION_CACHE_VERSION = "v3_explained"
SUMMARY_CACHE_VERSION = "v3_summary"

# Complete registry of Indian languages supported for AI translation (only Sanskrit supports Vāgdhenu chanting)
INDIAN_LANGUAGES: Dict[str, Dict[str, Any]] = {
    "hi": {"name": "Hindi", "nativeName": "हिन्दी", "mmCode": "hi", "dtCode": "hi", "voice": None, "voiceSupported": False},
    "te": {"name": "Telugu", "nativeName": "తెలుగు", "mmCode": "te", "dtCode": "te", "voice": None, "voiceSupported": False},
    "ta": {"name": "Tamil", "nativeName": "தமிழ்", "mmCode": "ta", "dtCode": "ta", "voice": None, "voiceSupported": False},
    "kn": {"name": "Kannada", "nativeName": "ಕನ್ನಡ", "mmCode": "kn", "dtCode": "kn", "voice": None, "voiceSupported": False},
    "ml": {"name": "Malayalam", "nativeName": "മലയാളം", "mmCode": "ml", "dtCode": "ml", "voice": None, "voiceSupported": False},
    "bn": {"name": "Bengali", "nativeName": "বাংলা", "mmCode": "bn", "dtCode": "bn", "voice": None, "voiceSupported": False},
    "mr": {"name": "Marathi", "nativeName": "मराठी", "mmCode": "mr", "dtCode": "mr", "voice": None, "voiceSupported": False},
    "gu": {"name": "Gujarati", "nativeName": "ગુજરાતી", "mmCode": "gu", "dtCode": "gu", "voice": None, "voiceSupported": False},
    "or": {"name": "Odia", "nativeName": "ଓଡ଼ିଆ", "mmCode": "or", "dtCode": "or", "voice": None, "voiceSupported": False},
    "pa": {"name": "Punjabi", "nativeName": "ਪੰਜਾਬੀ", "mmCode": "pa", "dtCode": "pa", "voice": None, "voiceSupported": False},
    "as": {"name": "Assamese", "nativeName": "অসমীয়া", "mmCode": "as", "dtCode": "as", "voice": None, "voiceSupported": False},
    "ur": {"name": "Urdu", "nativeName": "اردو", "mmCode": "ur", "dtCode": "ur", "voice": None, "voiceSupported": False},
    "ne": {"name": "Nepali", "nativeName": "नेपाली", "mmCode": "ne", "dtCode": "ne", "voice": None, "voiceSupported": False},
    "mai": {"name": "Maithili", "nativeName": "मैथिली", "mmCode": "mai", "dtCode": "mai", "voice": None, "voiceSupported": False},
    "bho": {"name": "Bhojpuri", "nativeName": "भोजपुरी", "mmCode": "bho", "dtCode": "bho", "voice": None, "voiceSupported": False},
    "sd": {"name": "Sindhi", "nativeName": "سنڌي", "mmCode": "sd", "dtCode": "sd", "voice": None, "voiceSupported": False},
    "kok": {"name": "Konkani", "nativeName": "कोंकणी", "mmCode": None, "dtCode": "gom", "voice": None, "voiceSupported": False},
    "doi": {"name": "Dogri", "nativeName": "डोगरी", "mmCode": None, "dtCode": "doi", "voice": None, "voiceSupported": False},
    "mni": {"name": "Manipuri", "nativeName": "ꯃꯩꯇꯩꯂꯣꯟ", "mmCode": None, "dtCode": "mni-Mtei", "voice": None, "voiceSupported": False},
    "sa": {"name": "Sanskrit", "nativeName": "संस्कृतम्", "mmCode": "sa", "dtCode": "sa", "voice": "Vāgdhenu Chant", "voiceSupported": True},
    "en": {"name": "English", "nativeName": "English", "mmCode": "en", "dtCode": "en", "voice": None, "voiceSupported": False},
}

_NAME_TO_CODE = {meta["name"].lower(): code for code, meta in INDIAN_LANGUAGES.items()}
_NAME_TO_CODE.update({
    "oriya": "or",
    "gom": "kok",
    "meitei": "mni",
    "mni-mtei": "mni",
})


def normalize_language_code(language: str) -> str:
    raw = (language or "hi").strip().lower()
    if raw in INDIAN_LANGUAGES:
        return raw
    if raw in _NAME_TO_CODE:
        return _NAME_TO_CODE[raw]
    raise ValueError(f"Unsupported target language: '{language}'.")


def list_supported_languages() -> List[Dict[str, Any]]:
    return [
        {
            "code": code,
            "name": meta["name"],
            "nativeName": meta["nativeName"],
            "voiceSupported": meta["voiceSupported"],
            "recommendedVoice": meta["voice"],
        }
        for code, meta in INDIAN_LANGUAGES.items()
    ]


def _chunk_text(text: str, max_chars: int = 360) -> List[str]:
    clean = (text or "").strip()
    if len(clean) <= max_chars:
        return [clean] if clean else []

    chunks: List[str] = []
    sentences = re.split(r"(?<=[।॥.!?])\s+", clean)
    current = ""
    for sent in sentences:
        if len(sent) > max_chars:
            if current:
                chunks.append(current.strip())
                current = ""
            words = sent.split()
            buf = ""
            for w in words:
                if len(buf) + len(w) + 1 <= max_chars:
                    buf = f"{buf} {w}".strip()
                else:
                    if buf:
                        chunks.append(buf)
                    buf = w[:max_chars]
            if buf:
                chunks.append(buf)
        elif len(current) + len(sent) + 1 <= max_chars:
            current = f"{current} {sent}".strip()
        else:
            if current:
                chunks.append(current.strip())
            current = sent
    if current:
        chunks.append(current.strip())
    return chunks


def _extract_json_pair(raw: str) -> Optional[Tuple[str, str]]:
    if not raw:
        return None
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{[\s\S]*\})\s*```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1)
    candidates = [cleaned]
    first_brace = cleaned.find("{")
    last_brace = cleaned.rfind("}")
    if first_brace != -1 and last_brace > first_brace:
        candidates.append(cleaned[first_brace : last_brace + 1])

    for cand in candidates:
        try:
            obj = json.loads(cand)
            meaning = str(obj.get("meaning") or obj.get("translatedText") or "").strip()
            explanation = str(obj.get("explanation") or "").strip()
            if meaning:
                return meaning, explanation
        except Exception:
            continue
    return None


def _extract_batch_json_pairs(raw: str) -> Dict[str, Tuple[str, str]]:
    """Parse structured batch JSON translations keyed by verse/passage identifier, tolerating truncated arrays."""
    results: Dict[str, Tuple[str, str]] = {}
    if not raw:
        return results
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*([\[{][\s\S]*[\]}])\s*```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1)

    parsed = None
    candidates = [cleaned]
    for open_ch, close_ch in (("{", "}"), ("[", "]")):
        start = cleaned.find(open_ch)
        end = cleaned.rfind(close_ch)
        if start != -1 and end > start:
            candidates.append(cleaned[start : end + 1])

    for cand in candidates:
        try:
            parsed = json.loads(cand)
            break
        except Exception:
            continue

    entries = []
    if isinstance(parsed, dict):
        if isinstance(parsed.get("items"), list):
            entries = parsed["items"]
        elif isinstance(parsed.get("translations"), list):
            entries = parsed["translations"]
        elif parsed.get("id") or parsed.get("passageId") or parsed.get("key"):
            entries = [parsed]
        else:
            for k, val in parsed.items():
                if isinstance(val, dict):
                    entries.append({"id": k, **val})
    elif isinstance(parsed, list):
        entries = parsed

    if not isinstance(parsed, list) and not (isinstance(parsed, dict) and entries):
        # Scan valid JSON objects sequentially with raw_decode when batch JSON array/envelope truncated
        decoder = json.JSONDecoder()
        scan_pos = 0
        salvaged = []
        while scan_pos < len(cleaned):
            brace_idx = cleaned.find("{", scan_pos)
            if brace_idx == -1:
                break
            try:
                obj, next_pos = decoder.raw_decode(cleaned, brace_idx)
                if isinstance(obj, dict) and (obj.get("id") or obj.get("passageId") or obj.get("key")):
                    salvaged.append(obj)
                scan_pos = next_pos
            except Exception:
                scan_pos = brace_idx + 1
        if len(salvaged) > len(entries):
            entries = salvaged

    for entry in entries:
        if not isinstance(entry, dict):
            continue
        item_id = str(entry.get("id") or entry.get("passageId") or entry.get("key") or "").strip()
        meaning = str(entry.get("meaning") or entry.get("translatedText") or "").strip()
        explanation = str(entry.get("explanation") or "").strip()
        if item_id and meaning:
            results[item_id] = (meaning, explanation)
    return results


def _sanitize_archaic_english(text: str) -> str:
    """Replace confusing 19th-century literal terms before machine translation into Indic languages."""
    if not text:
        return ""
    replacements = [
        (r"\bminister of sacrifice\b", "sacred guide of Yajna worship"),
        (r"\bchosen priest\b", "foremost spiritual priest"),
        (r"\bsacrificial offerings?\b", "sacred Yajna offerings"),
        (r"\bsacrifices\b", "sacred Yajna rituals"),
        (r"\bsacrifice\b", "sacred Yajna ritual"),
        (r"\bholocausts?\b", "sacred fire ceremonies"),
        (r"\bthe hotar\b", "the invoker of the Divine"),
        (r"\bhotar\b", "invoker of the Divine"),
        (r"\blavishest of wealth\b", "abundant bestower of blessings and treasures"),
    ]
    out = text
    for pat, rep in replacements:
        out = re.sub(pat, rep, out, flags=re.IGNORECASE)
    return out


class PassageTranslator:
    def __init__(self):
        self._memory_cache: "OrderedDict[Tuple[str, str, str], Dict[str, Any]]" = OrderedDict()
        self._cache_lock = threading.Lock()
        self._inflight_lock = threading.Lock()
        self._inflight_translations: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
        self._provider_semaphore = threading.BoundedSemaphore(
            max(1, int(getattr(settings, "translation_max_concurrency", 12)))
        )
        self._gemini_client = None
        self._genai_types = None
        self._gemini_lock = threading.Lock()
        self._gemini_cooldown_until = 0.0
        self._last_gemini_call_at = 0.0
        self._dt_lock = threading.Lock()
        self._last_dt_call_at = 0.0
        self._dt_cooldown_until = 0.0
        self._mymemory_cooldown_until = 0.0
        gemini_key = settings.resolved_gemini_key
        if gemini_key:
            try:
                from google import genai
                from google.genai import types as genai_types
                self._gemini_client = genai.Client(api_key=gemini_key)
                self._genai_types = genai_types
            except Exception as e:
                logger.warning(f"Gemini initialization skipped: {e}")

    def _gemini_json_config(self):
        """Low-latency deterministic structured JSON config for repeatable translations."""
        if self._genai_types is None:
            try:
                from google.genai import types as genai_types
                self._genai_types = genai_types
            except Exception:
                return None
        return self._genai_types.GenerateContentConfig(
            temperature=0.0,
            response_mime_type="application/json",
            thinking_config=self._genai_types.ThinkingConfig(thinking_budget=0),
        )

    def has_api_key(self) -> bool:
        return bool(settings.resolved_gemini_key or settings.openai_api_key or settings.groq_api_key)

    def _get_memory_cache(self, key: Optional[Tuple[str, str, str]]) -> Optional[Dict[str, Any]]:
        if not key:
            return None
        with self._cache_lock:
            entry = self._memory_cache.get(key)
            if entry is None:
                return None
            self._memory_cache.move_to_end(key)
            return dict(entry)

    def _put_memory_cache(self, key: Tuple[str, str, str], val: Dict[str, Any]) -> None:
        with self._cache_lock:
            self._memory_cache[key] = val
            self._memory_cache.move_to_end(key)
            while len(self._memory_cache) > 2000:
                self._memory_cache.popitem(last=False)

    def _pick_source_context(
        self,
        passage: Optional[Dict[str, Any]],
        target_code: str,
        inline_sanskrit: Optional[str] = None,
        inline_source_text: Optional[str] = None,
        inline_source_lang: Optional[str] = None,
    ) -> Tuple[str, str, str]:
        """Choose the clearest verified meaning anchor (English/Hindi -> Indic) or fall back to Sanskrit."""
        if inline_source_text and inline_source_text.strip():
            src_code = (inline_source_lang or "en").strip().lower()
            src_dt = INDIAN_LANGUAGES.get(src_code, {}).get("dtCode", "en")
            return inline_source_text.strip(), src_dt, f"inline-{src_code}"

        if passage:
            translations = passage.get("translations", []) or []
            preference = ["en", "hi", "te"] if target_code != "en" else ["hi", "te", "en"]
            for pref_lang in preference:
                if pref_lang == target_code:
                    continue
                for tr in translations:
                    txt = (tr.get("translatedText") or "").strip()
                    if (tr.get("language") or "").lower() == pref_lang and txt:
                        return txt, INDIAN_LANGUAGES[pref_lang]["dtCode"], f"curated-{pref_lang}"

            words = passage.get("wordByWordMeaning", []) or []
            if words:
                gloss_parts = [w.get("englishMeaning") or w.get("hindiMeaning") or "" for w in words]
                gloss = "; ".join([g.strip() for g in gloss_parts if g and g.strip()])
                if gloss:
                    return gloss, "en", "word-by-word"

            sanskrit = (passage.get("sanskritText") or "").strip()
            if sanskrit:
                return sanskrit, "sa", "sanskrit-verse"

        if inline_sanskrit and inline_sanskrit.strip():
            return inline_sanskrit.strip(), "sa", "sanskrit-verse"

        raise ValueError("No passage text or reference available to translate.")

    def _build_rich_scholar_context(
        self,
        passage: Optional[Dict[str, Any]],
        resolved_ref: str,
        resolved_sanskrit: str,
        anchor_text: str,
        src_dt: str,
        include_lexical_baseline: bool = True,
    ) -> str:
        # Place primary meaning & stored scholar translations FIRST so batch prompt budgets never truncate the meaning anchor
        parts = []
        primary_snippet = (anchor_text or "")[:120].strip()
        if anchor_text and src_dt != "sa":
            parts.append(f"Primary Meaning Reference: {anchor_text[:520]}")

        if passage:
            for tr in (passage.get("translations") or [])[:2]:
                lang_l = (tr.get("language") or "").upper()
                tr_txt = (tr.get("translatedText") or "").strip()
                if tr_txt and tr_txt[:120].strip() != primary_snippet:
                    parts.append(f"Stored {lang_l} reference ({tr.get('translator', '')}): {tr_txt[:420]}")
            words = passage.get("wordByWordMeaning", []) or []
            if words:
                padavibhaga = ", ".join(
                    f"{w.get('word', '')}={w.get('englishMeaning', '') or w.get('hindiMeaning', '')}"
                    for w in words[:10]
                    if w.get("word")
                )
                if padavibhaga:
                    parts.append(f"Word Meanings: {padavibhaga}")
            comms = passage.get("commentaries") or []
            if comms and comms[0].get("commentaryText"):
                parts.append(f"Commentary ({comms[0].get('author', 'Traditional')}): {comms[0]['commentaryText'][:320]}")
            if passage.get("scripture"):
                parts.append(f"Scripture: {passage['scripture']} ({resolved_ref})")
            if passage.get("chapterTitle"):
                parts.append(f"Section/Chapter: {passage['chapterTitle']}")
            if passage.get("rishi") or passage.get("deity") or passage.get("meter"):
                parts.append(
                    f"Rishi: {passage.get('rishi', '')} | Deity: {passage.get('deity', '')} | Meter: {passage.get('meter', '')}".strip(" |")
                )
            if passage.get("transliteration"):
                parts.append(f"IAST: {passage['transliteration']}")
        elif not parts and anchor_text:
            parts.append(f"Reference: {anchor_text[:450]}")

        # Only fetch lexical MyMemory baseline for single-item non-LLM translation; never block LLM batches
        if include_lexical_baseline and not self.has_api_key() and resolved_sanskrit and src_dt == "sa":
            sa_anchor = self._translate_via_mymemory(resolved_sanskrit, "sa", "en")
            if sa_anchor:
                parts.append(f"Lexical English Baseline: {sa_anchor}")

        return "\n".join(parts)

    def _direct_llm_prompt(self, sanskrit_text: str, rich_context: str, display_ref: str, target_meta: Dict[str, Any]) -> str:
        return (
            f"You are an authentic Hindu scripture scholar explaining verse {display_ref or ''} "
            f"to a reader in natural, everyday {target_meta['name']} ({target_meta['nativeName']}).\n"
            f"Rules:\n"
            f"1. Write BOTH 'meaning' and 'explanation' directly in clear, respectful, grammatical {target_meta['name']} ({target_meta['nativeName']}).\n"
            f"2. CRITICAL: Every single word and character MUST strictly belong to the {target_meta['name']} ({target_meta['nativeName']}) script ONLY. NEVER mix Devanagari, Bengali, Tamil, Kannada, or foreign script letters inside {target_meta['name']} text, and when target language is not English NEVER insert English words such as 'verse', 'shloka', 'chapter', 'stanza', 'line', or 'explanation' in Latin letters.\n"
            f"3. NEVER copy 19th-century mistranslations verbatim (for example, 'minister of sacrifice' must NOT become a political minister or animal slaughter; 'Yajna' is sacred fire/spiritual worship, 'Hotar' is the invoker of the Divine).\n"
            f"4. Stay strictly faithful to the Sanskrit words, Word Meanings (Padavibhaga), and stored scholar reference—do not omit key clauses or invent unrelated stories.\n"
            f"5. Return ONLY valid JSON with keys:\n"
            f'   "meaning": 1-2 clear complete sentences conveying the true shloka meaning in {target_meta["name"]}.\n'
            f'   "explanation": 2-4 simple, easy-to-understand sentences explaining the core spiritual teaching and key terms in {target_meta["name"]}.\n\n'
            f"Original Sanskrit:\n{sanskrit_text or 'N/A'}\n\n"
            f"Scripture Context:\n{rich_context}"
        )

    def _invoke_gemini_paced(self, prompt: str) -> Optional[str]:
        """Pace Gemini requests safely under free-tier RPM and handle transient 429/503 without throwing."""
        if not self._gemini_client:
            return None
        cfg = self._gemini_json_config()
        kwargs: Dict[str, Any] = {
            "model": settings.gemini_model,
            "contents": prompt,
        }
        if cfg is not None:
            kwargs["config"] = cfg

        for attempt in range(2):
            with self._gemini_lock:
                now = time.monotonic()
                if now < self._gemini_cooldown_until:
                    remaining = self._gemini_cooldown_until - now
                    if remaining > 4.0:
                        return None
                    time.sleep(remaining)
                since_last = time.monotonic() - self._last_gemini_call_at
                if since_last < 0.35:
                    time.sleep(0.35 - since_last)
                self._last_gemini_call_at = time.monotonic()

            try:
                response = self._gemini_client.models.generate_content(**kwargs)
                return response.text or ""
            except Exception as e:
                err_str = str(e)
                is_rate_limit = "429" in err_str or "RESOURCE_EXHAUSTED" in err_str
                is_overloaded = "503" in err_str or "UNAVAILABLE" in err_str
                lite_model = "gemini-2.5-flash-lite"

                if attempt == 0 and is_overloaded:
                    if kwargs.get("model") != lite_model:
                        kwargs["model"] = lite_model
                        time.sleep(0.35)
                    else:
                        time.sleep(1.0)
                    continue

                if is_rate_limit:
                    delay_match = re.search(r"retry in (\d+(?:\.\d+)?)s", err_str, flags=re.IGNORECASE)
                    retry_delay = float(delay_match.group(1)) if delay_match else 12.0
                    if attempt == 0 and retry_delay <= 4.0:
                        time.sleep(retry_delay + 0.4)
                        continue
                    if attempt == 0 and kwargs.get("model") != lite_model:
                        kwargs["model"] = lite_model
                        time.sleep(0.25)
                        continue
                    with self._gemini_lock:
                        self._gemini_cooldown_until = time.monotonic() + min(max(retry_delay, 5.0), 30.0)
                    logger.warning(f"Gemini quota cooldown ({retry_delay:.1f}s): {e}")
                    return None

                if is_overloaded:
                    with self._gemini_lock:
                        self._gemini_cooldown_until = time.monotonic() + 8.0
                logger.warning(f"Gemini explanation fallback triggered: {e}")
                return None
        return None

    def _explain_with_gemini(
        self, sanskrit_text: str, rich_context: str, display_ref: str, target_meta: Dict[str, Any]
    ) -> Optional[Tuple[str, str]]:
        if not self._gemini_client:
            return None
        prompt = self._direct_llm_prompt(sanskrit_text, rich_context, display_ref, target_meta)
        raw = self._invoke_gemini_paced(prompt)
        return _extract_json_pair(raw or "") if raw else None

    def _explain_batch_with_gemini(
        self, batch_items: List[Dict[str, Any]], target_meta: Dict[str, Any], mode: str = "verse"
    ) -> Dict[str, Tuple[str, str]]:
        """Translate and explain up to 12 verses (or chapter summaries) in one low-latency Gemini JSON request."""
        if not self._gemini_client or not batch_items:
            return {}
        is_summary = mode == "summary"
        verses_payload = [
            {
                "id": item["batchKey"],
                "reference": item["resolvedRef"],
                **({"text": item.get("anchorText") or item["resolvedSanskrit"] or ""} if is_summary else {
                    "sanskrit": item["resolvedSanskrit"] or "N/A",
                    "context": (item["richContext"] or "")[:1100],
                }),
            }
            for item in batch_items
        ]
        if is_summary:
            prompt = (
                f"Translate each Sanskrit or English scripture chapter summary below into clear, natural, everyday "
                f"{target_meta['name']} ({target_meta['nativeName']}).\n"
                f"Rules:\n"
                f"1. Write 'meaning' ONLY in clear, grammatical {target_meta['name']} ({target_meta['nativeName']}) script. "
                f"NEVER mix Devanagari, Bengali, Tamil, Kannada, or foreign script letters inside {target_meta['name']} text.\n"
                f"2. Keep numbered topic markers (e.g., 1., 2., 3.) intact and concise without inventing extra commentary.\n"
                f"3. Set 'explanation' to an empty string \"\".\n"
                f"4. Return ONLY valid JSON with key \"items\" containing one object per input item:\n"
                f'   {{"items": [{{"id": "<exact input id>", "meaning": "concise translated summary", "explanation": ""}}]}}\n\n'
                f"Input Summaries JSON:\n{json.dumps(verses_payload, ensure_ascii=False)}"
            )
        else:
            prompt = (
                f"You are an authentic Hindu scripture scholar explaining each verse below to a reader "
                f"in natural, everyday {target_meta['name']} ({target_meta['nativeName']}).\n"
                f"Rules:\n"
                f"1. Write BOTH 'meaning' and 'explanation' directly in clear, respectful, grammatical {target_meta['name']} ({target_meta['nativeName']}).\n"
                f"2. CRITICAL: Every single word and character MUST strictly belong to the {target_meta['name']} ({target_meta['nativeName']}) script ONLY. NEVER mix Devanagari, Bengali, Tamil, Kannada, or foreign script letters inside {target_meta['name']} text, and when target language is not English NEVER insert English words such as 'verse', 'shloka', 'chapter', 'stanza', 'line', or 'explanation' in Latin letters.\n"
                f"3. NEVER copy 19th-century mistranslations verbatim ('Yajna' is sacred fire/spiritual worship, 'Hotar' is invoker of the Divine).\n"
                f"4. Stay faithful to the Sanskrit words, Word Meanings, and stored scholar references.\n"
                f"5. Return ONLY valid JSON with key \"items\" containing an array with one object per input verse:\n"
                f'   {{"items": [{{"id": "<exact input id>", "meaning": "1-2 clear sentences", "explanation": "2-3 simple everyday sentences"}}]}}\n\n'
                f"Input Verses JSON:\n{json.dumps(verses_payload, ensure_ascii=False)}"
            )
        raw = self._invoke_gemini_paced(prompt)
        return _extract_batch_json_pairs(raw or "") if raw else {}

    def _explain_with_openai_compat(
        self, api_key: str, base_url: str, model: str, sanskrit_text: str, rich_context: str, display_ref: str, target_meta: Dict[str, Any]
    ) -> Optional[Tuple[str, str]]:
        try:
            prompt = self._direct_llm_prompt(sanskrit_text, rich_context, display_ref, target_meta)
            with httpx.Client(timeout=35.0) as client:
                r = client.post(
                    f"{base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                    json={
                        "model": model,
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.2,
                        "response_format": {"type": "json_object"},
                    },
                )
            if r.status_code != 200:
                logger.warning(f"Cloud LLM HTTP {r.status_code}: {r.text[:160]}")
                return None
            content = r.json()["choices"][0]["message"]["content"]
            return _extract_json_pair(content)
        except Exception as e:
            logger.warning(f"OpenAI-compatible LLM fallback triggered: {e}")
            return None

    def _translate_via_mymemory(self, text: str, src_mm: str, tgt_mm: str) -> Optional[str]:
        if src_mm == tgt_mm:
            return text
        if time.monotonic() < self._mymemory_cooldown_until:
            return None
        chunks = _chunk_text(text, max_chars=360)
        translated_parts: List[str] = []
        with httpx.Client(timeout=15.0) as client:
            for chunk in chunks:
                resp = client.get(
                    "https://api.mymemory.translated.net/get",
                    params={"q": chunk, "langpair": f"{src_mm}|{tgt_mm}"},
                )
                if resp.status_code == 429:
                    self._mymemory_cooldown_until = time.monotonic() + 60.0
                    return None
                if resp.status_code != 200:
                    return None
                payload = resp.json()
                if payload.get("responseStatus") != 200:
                    return None
                translated = ((payload.get("responseData") or {}).get("translatedText") or "").strip()
                if not translated or "INVALID TARGET LANGUAGE" in translated.upper():
                    return None
                translated_parts.append(translated)
        joined = " ".join(translated_parts).strip()
        return joined if joined else None

    def _translate_with_deep_translator(self, text: str, source_dt: str, target_dt: str) -> str:
        if source_dt == target_dt:
            return text
        if time.monotonic() < self._dt_cooldown_until:
            return ""
        chunks = _chunk_text(text, max_chars=4000)
        for attempt in range(2):
            translated_chunks: List[str] = []
            try:
                translator = GoogleTranslator(source=source_dt, target=target_dt)
                for chunk in chunks:
                    with self._dt_lock:
                        elapsed = time.monotonic() - self._last_dt_call_at
                        if elapsed < 0.28:
                            time.sleep(0.28 - elapsed)
                        self._last_dt_call_at = time.monotonic()
                        part = translator.translate(chunk)
                    if part:
                        translated_chunks.append(part.strip())
                return " ".join(translated_chunks).strip()
            except Exception as e:
                err_lower = str(e).lower()
                is_dt_rate_limit = "many requests" in err_lower or "429" in err_lower
                if attempt == 0 and is_dt_rate_limit:
                    time.sleep(1.0)
                    continue
                if is_dt_rate_limit:
                    self._dt_cooldown_until = time.monotonic() + 20.0
                logger.warning(f"GoogleTranslator backup failed: {e}")
                return ""
        return ""

    def _translate_zero_cost(self, text: str, src_code: str, target_meta: Dict[str, Any]) -> Tuple[str, str]:
        """Multi-engine zero-cost neural translation (MyMemory primary with sa->en pivot + GoogleTranslator fallback)."""
        clean_src = _sanitize_archaic_english(text) if src_code == "en" else text
        mm_target = target_meta.get("mmCode")
        src_mm = "sa" if src_code == "sa" else INDIAN_LANGUAGES.get(src_code, {}).get("mmCode", "en")

        if mm_target and src_mm:
            try:
                if src_mm == "sa" and mm_target != "en":
                    en_pivot = self._translate_via_mymemory(clean_src, "sa", "en")
                    if en_pivot:
                        en_pivot = _sanitize_archaic_english(en_pivot)
                        out = self._translate_via_mymemory(en_pivot, "en", mm_target)
                        if out:
                            return out, "mymemory-free"
                else:
                    out = self._translate_via_mymemory(clean_src, src_mm, mm_target)
                    if out:
                        return out, "mymemory-free"
            except Exception as e:
                logger.warning(f"MyMemory notice (trying GoogleTranslator backup): {e}")

        out_dt = self._translate_with_deep_translator(clean_src, src_code, target_meta["dtCode"])
        return out_dt, "neural-translator-free"

    def _translate_batch_zero_cost(
        self,
        entries: List[Dict[str, Any]],
        target_meta: Dict[str, Any],
        deadline: float,
    ) -> Dict[str, Tuple[str, str]]:
        """Fast single-request packed neural translation fallback avoiding per-verse timeouts & 429 storms."""
        out_map: Dict[str, Tuple[str, str]] = {}
        if not entries or time.monotonic() >= deadline:
            return out_map

        target_dt = target_meta["dtCode"]
        prepared: List[Tuple[Dict[str, Any], str, str]] = []
        for entry in entries:
            src_code = entry["srcDt"]
            raw_text = re.sub(r"\s+", " ", (entry["anchorText"] or "")).strip()
            if src_code == "en":
                raw_text = _sanitize_archaic_english(raw_text)
            if raw_text:
                prepared.append((entry, raw_text[:650], src_code))

        # Group by source language and pack up to 3,200 chars in one newline-delimited GoogleTranslator call
        by_src: Dict[str, List[Tuple[Dict[str, Any], str]]] = {}
        for entry, clean_txt, src_code in prepared:
            by_src.setdefault(src_code, []).append((entry, clean_txt))

        for src_code, group in by_src.items():
            if time.monotonic() >= deadline:
                break
            if src_code == target_dt:
                for entry, txt in group:
                    out_map[entry["batchKey"]] = (txt, "source-text")
                continue

            idx = 0
            while idx < len(group) and time.monotonic() < deadline:
                pack: List[Tuple[Dict[str, Any], str]] = []
                total_chars = 0
                while idx < len(group):
                    candidate = group[idx]
                    added_len = len(candidate[1]) + 1
                    if pack and (total_chars + added_len > 3000 or len(pack) >= 8):
                        break
                    pack.append(candidate)
                    total_chars += added_len
                    idx += 1

                joined_payload = "\n".join(txt for _, txt in pack)
                translated_joined = self._translate_with_deep_translator(joined_payload, src_code, target_dt)
                lines = [ln.strip() for ln in translated_joined.splitlines() if ln.strip()] if translated_joined else []

                if len(lines) == len(pack):
                    for (entry, _), tx_line in zip(pack, lines):
                        out_map[entry["batchKey"]] = (tx_line, "neural-translator-fast")
                elif translated_joined:
                    # Clean line-safe fallback per entry only when GoogleTranslator returned text with a newline mismatch
                    for entry, single_txt in pack:
                        if time.monotonic() >= deadline:
                            break
                        tx_one, eng_one = self._translate_zero_cost(single_txt, src_code, target_meta)
                        if tx_one:
                            out_map[entry["batchKey"]] = (tx_one, eng_one)
                else:
                    # GoogleTranslator is rate-limited/empty; try MyMemory directly without re-hitting Google per entry
                    mm_target = target_meta.get("mmCode")
                    src_mm = "sa" if src_code == "sa" else INDIAN_LANGUAGES.get(src_code, {}).get("mmCode", "en")
                    if mm_target and src_mm and time.monotonic() >= self._mymemory_cooldown_until:
                        for entry, single_txt in pack:
                            if time.monotonic() >= deadline or time.monotonic() < self._mymemory_cooldown_until:
                                break
                            clean_mm = _sanitize_archaic_english(single_txt) if src_code == "en" else single_txt
                            if src_mm == "sa" and mm_target != "en":
                                en_pivot = self._translate_via_mymemory(clean_mm, "sa", "en")
                                tx_one = (
                                    self._translate_via_mymemory(_sanitize_archaic_english(en_pivot), "en", mm_target)
                                    if en_pivot
                                    else None
                                )
                            else:
                                tx_one = self._translate_via_mymemory(clean_mm, src_mm, mm_target)
                            if tx_one:
                                out_map[entry["batchKey"]] = (tx_one, "mymemory-free")
                            else:
                                break

        return out_map

    def _build_curated_result(
        self,
        passage: Optional[Dict[str, Any]],
        target_code: str,
        target_meta: Dict[str, Any],
        resolved_id: str,
        resolved_ref: str,
    ) -> Optional[Dict[str, Any]]:
        if not passage:
            return None
        for tr in passage.get("translations", []) or []:
            lang = (tr.get("language") or "").strip().lower()
            text_val = (tr.get("translatedText") or "").strip()
            if lang == target_code and text_val:
                return {
                    "passageId": resolved_id,
                    "displayReference": resolved_ref,
                    "language": target_code,
                    "languageName": target_meta["name"],
                    "nativeName": target_meta["nativeName"],
                    "translatedText": text_val,
                    "explanation": "",
                    "isAiGenerated": False,
                    "sourceType": "CURATED_CORPUS",
                    "engine": "curated-corpus",
                    "apiKeyConfigured": self.has_api_key(),
                    "translator": tr.get("translator") or "Attributed Scholar",
                    "spdxLicenseId": tr.get("spdxLicenseId") or "CC-PD-Mark",
                    "cached": True,
                    "voiceSupported": target_meta["voiceSupported"],
                    "recommendedVoice": target_meta["voice"],
                }
        return None

    def _hydrate_db_cached(self, db_cached: Dict[str, Any], target_meta: Dict[str, Any]) -> Dict[str, Any]:
        entry = dict(db_cached)
        entry.pop("disclaimer", None)
        lang_code = str(entry.get("language") or "")
        entry["translatedText"] = normalize_indic_script_text(str(entry.get("translatedText") or ""), lang_code)
        entry["explanation"] = normalize_indic_script_text(str(entry.get("explanation") or ""), lang_code)
        entry["cached"] = True
        entry.setdefault("apiKeyConfigured", self.has_api_key())
        entry.setdefault("voiceSupported", target_meta["voiceSupported"])
        entry.setdefault("recommendedVoice", target_meta["voice"])
        return entry

    def _build_ai_result(
        self,
        resolved_id: str,
        resolved_ref: str,
        target_code: str,
        target_meta: Dict[str, Any],
        translated_text: str,
        explanation_text: str,
        engine_name: str,
        origin_label: str,
    ) -> Dict[str, Any]:
        clean_meaning = normalize_indic_script_text(translated_text, target_code)
        clean_explanation = normalize_indic_script_text(explanation_text, target_code)
        return {
            "passageId": resolved_id,
            "displayReference": resolved_ref,
            "language": target_code,
            "languageName": target_meta["name"],
            "nativeName": target_meta["nativeName"],
            "translatedText": clean_meaning,
            "explanation": clean_explanation,
            "isAiGenerated": True,
            "sourceType": "AI_TRANSLATION",
            "engine": engine_name,
            "apiKeyConfigured": self.has_api_key(),
            "cacheVersion": TRANSLATION_CACHE_VERSION,
            "sourceAnchor": origin_label,
            "translator": "Sanatana AI Scholar & Translator",
            "cached": False,
            "voiceSupported": target_meta["voiceSupported"],
            "recommendedVoice": target_meta["voice"],
        }

    def _generate_single_pair(
        self,
        resolved_sanskrit: str,
        rich_context: str,
        resolved_ref: str,
        anchor_text: str,
        src_dt: str,
        target_code: str,
        target_meta: Dict[str, Any],
    ) -> Tuple[str, str, str]:
        translated_text = None
        explanation_text = ""
        engine_name = "mymemory-free"

        if self._gemini_client:
            pair = self._explain_with_gemini(resolved_sanskrit, rich_context, resolved_ref, target_meta)
            if pair:
                translated_text, explanation_text = pair
                engine_name = settings.gemini_model

        if not translated_text and settings.groq_api_key:
            pair = self._explain_with_openai_compat(
                settings.groq_api_key,
                "https://api.groq.com/openai/v1",
                settings.groq_model,
                resolved_sanskrit,
                rich_context,
                resolved_ref,
                target_meta,
            )
            if pair:
                translated_text, explanation_text = pair
                engine_name = settings.groq_model

        if not translated_text and settings.openai_api_key:
            pair = self._explain_with_openai_compat(
                settings.openai_api_key,
                settings.openai_base_url,
                settings.openai_model,
                resolved_sanskrit,
                rich_context,
                resolved_ref,
                target_meta,
            )
            if pair:
                translated_text, explanation_text = pair
                engine_name = settings.openai_model

        if not translated_text:
            translated_text, engine_name = self._translate_zero_cost(
                text=anchor_text,
                src_code=src_dt,
                target_meta=target_meta,
            )

        if not translated_text:
            raise TranslationServiceBusyError(
                "Translation service is temporarily busy due to provider rate limits. Please wait a few seconds and retry."
            )

        return translated_text, explanation_text, engine_name

    def translate_passage(
        self,
        target_language: str,
        passage_id: Optional[str] = None,
        reference: Optional[str] = None,
        sanskrit_text: Optional[str] = None,
        source_text: Optional[str] = None,
        source_language: Optional[str] = None,
        display_reference: Optional[str] = None,
        force_ai: bool = False,
        tier: str = "free",
    ) -> Dict[str, Any]:
        target_code = normalize_language_code(target_language)
        target_meta = INDIAN_LANGUAGES[target_code]

        passage = None
        if passage_id or reference:
            passage = mongo_repo.get_passage_by_id_or_ref(passage_id=passage_id, reference=reference)
            if passage is None and reference:
                passage = mongo_repo.get_fallback_passage_by_reference(reference)

        resolved_id = str((passage or {}).get("id") or passage_id or reference or display_reference or "")
        resolved_ref = str((passage or {}).get("displayReference") or display_reference or reference or "Passage")
        resolved_sanskrit = str((passage or {}).get("sanskritText") or sanskrit_text or "")

        if not force_ai:
            curated = self._build_curated_result(passage, target_code, target_meta, resolved_id, resolved_ref)
            if curated:
                return curated

        cache_variant = "explained" if force_ai else "default"
        cache_key = (resolved_id, target_code, cache_variant) if resolved_id else None
        mem_hit = self._get_memory_cache(cache_key)
        if mem_hit is not None:
            mem_hit["cached"] = True
            return mem_hit

        if not cache_key:
            return self._compute_and_cache_single_translation(
                passage=passage,
                resolved_id=resolved_id,
                resolved_ref=resolved_ref,
                resolved_sanskrit=resolved_sanskrit,
                sanskrit_text=sanskrit_text,
                source_text=source_text,
                source_language=source_language,
                target_code=target_code,
                target_meta=target_meta,
                force_ai=force_ai,
                cache_key=None,
            )

        # Singleflight coalescing: N simultaneous misses for identical (verse, lang, variant) share 1 upstream call
        is_leader = False
        with self._inflight_lock:
            flight = self._inflight_translations.get(cache_key)
            if flight is None:
                flight = {"event": threading.Event(), "result": None, "error": None}
                self._inflight_translations[cache_key] = flight
                is_leader = True

        if not is_leader:
            flight["event"].wait(timeout=75.0)
            if flight.get("result") is not None:
                shared = dict(flight["result"])
                shared["cached"] = True
                return shared
            if flight.get("error") is not None:
                raise flight["error"]
            raise TranslationServiceBusyError("Translation request timed out while waiting in queue.")

        try:
            computed = self._compute_and_cache_single_translation(
                passage=passage,
                resolved_id=resolved_id,
                resolved_ref=resolved_ref,
                resolved_sanskrit=resolved_sanskrit,
                sanskrit_text=sanskrit_text,
                source_text=source_text,
                source_language=source_language,
                target_code=target_code,
                target_meta=target_meta,
                force_ai=force_ai,
                cache_key=cache_key,
            )
            flight["result"] = computed
            return dict(computed)
        except Exception as exc:
            flight["error"] = exc
            raise
        finally:
            with self._inflight_lock:
                self._inflight_translations.pop(cache_key, None)
            flight["event"].set()

    def _compute_and_cache_single_translation(
        self,
        *,
        passage: Optional[Dict[str, Any]],
        resolved_id: str,
        resolved_ref: str,
        resolved_sanskrit: str,
        sanskrit_text: Optional[str],
        source_text: Optional[str],
        source_language: Optional[str],
        target_code: str,
        target_meta: Dict[str, Any],
        force_ai: bool,
        cache_key: Optional[Tuple[str, str, str]],
    ) -> Dict[str, Any]:
        if resolved_id:
            db_cached = mongo_repo.get_cached_ai_translation(resolved_id, target_code, TRANSLATION_CACHE_VERSION)
            if db_cached and db_cached.get("translatedText") and (not force_ai or db_cached.get("explanation") or not self.has_api_key()):
                hydrated = self._hydrate_db_cached(db_cached, target_meta)
                if cache_key:
                    self._put_memory_cache(cache_key, hydrated)
                return hydrated

        anchor_text, src_dt, origin_label = self._pick_source_context(
            passage=passage,
            target_code=target_code,
            inline_sanskrit=sanskrit_text,
            inline_source_text=source_text,
            inline_source_lang=source_language,
        )
        rich_context = self._build_rich_scholar_context(
            passage=passage,
            resolved_ref=resolved_ref,
            resolved_sanskrit=resolved_sanskrit,
            anchor_text=anchor_text,
            src_dt=src_dt,
        )

        acquired = self._provider_semaphore.acquire(timeout=25.0)
        if not acquired:
            raise TranslationServiceBusyError(
                "Translation queue is temporarily full under peak load. Please retry in a few seconds."
            )
        try:
            translated_text, explanation_text, engine_name = self._generate_single_pair(
                resolved_sanskrit=resolved_sanskrit,
                rich_context=rich_context,
                resolved_ref=resolved_ref,
                anchor_text=anchor_text,
                src_dt=src_dt,
                target_code=target_code,
                target_meta=target_meta,
            )
        finally:
            self._provider_semaphore.release()

        result = self._build_ai_result(
            resolved_id=resolved_id,
            resolved_ref=resolved_ref,
            target_code=target_code,
            target_meta=target_meta,
            translated_text=translated_text,
            explanation_text=explanation_text,
            engine_name=engine_name,
            origin_label=origin_label,
        )

        if cache_key and (not force_ai or explanation_text or not self.has_api_key()):
            self._put_memory_cache(cache_key, result)
            if passage and passage.get("id"):
                mongo_repo.save_cached_ai_translation(result)

        return result

    def translate_batch(
        self,
        items: List[Dict[str, Any]],
        target_language: str,
        force_ai: bool = True,
        strict_llm: bool = False,
        mode: str = "verse",
        tier: str = "free",
    ) -> List[Dict[str, Any]]:
        """Translate a batch of chapter passages (or summaries) with bulk DB lookup and chunked Gemini calls."""
        if not items:
            return []

        target_code = normalize_language_code(target_language)
        target_meta = INDIAN_LANGUAGES[target_code]
        is_summary = mode == "summary"
        active_cache_version = SUMMARY_CACHE_VERSION if is_summary else TRANSLATION_CACHE_VERSION
        cache_variant = "summary" if is_summary else ("explained" if force_ai else "default")

        p_ids = [str(it.get("passageId")) for it in items if it.get("passageId")]
        refs = [str(it.get("reference") or it.get("displayReference")) for it in items if (it.get("reference") or it.get("displayReference"))]
        passage_map = mongo_repo.get_passages_by_ids_bulk(passage_ids=p_ids, references=refs)

        results: List[Optional[Dict[str, Any]]] = [None] * len(items)
        need_db_check: List[Dict[str, Any]] = []

        for idx, raw in enumerate(items):
            pid_in = raw.get("passageId")
            ref_in = raw.get("reference")
            disp_in = raw.get("displayReference")

            passage = None
            if pid_in and str(pid_in) in passage_map:
                passage = passage_map[str(pid_in)]
            elif ref_in and str(ref_in).strip() in passage_map:
                passage = passage_map[str(ref_in).strip()]
            elif ref_in:
                passage = mongo_repo.get_fallback_passage_by_reference(str(ref_in))

            resolved_id = str((passage or {}).get("id") or pid_in or ref_in or disp_in or "")
            resolved_ref = str((passage or {}).get("displayReference") or disp_in or ref_in or "Passage")
            resolved_sanskrit = str((passage or {}).get("sanskritText") or raw.get("sanskritText") or "")

            if not force_ai:
                curated = self._build_curated_result(passage, target_code, target_meta, resolved_id, resolved_ref)
                if curated:
                    results[idx] = curated
                    continue

            cache_key = (resolved_id, target_code, cache_variant) if resolved_id else None
            mem_hit = self._get_memory_cache(cache_key)
            if mem_hit is not None:
                mem_hit["cached"] = True
                results[idx] = mem_hit
                continue

            need_db_check.append({
                "idx": idx,
                "raw": raw,
                "passage": passage,
                "resolvedId": resolved_id,
                "resolvedRef": resolved_ref,
                "resolvedSanskrit": resolved_sanskrit,
                "cacheKey": cache_key,
            })

        db_keys = [entry["resolvedId"] for entry in need_db_check if entry["resolvedId"]]
        db_hits = (
            mongo_repo.get_cached_ai_translations_bulk(db_keys, target_code, active_cache_version)
            if db_keys
            else {}
        )

        uncached_entries: List[Dict[str, Any]] = []
        for entry in need_db_check:
            rid = entry["resolvedId"]
            db_doc = db_hits.get(rid)
            if db_doc and db_doc.get("translatedText") and (is_summary or not force_ai or db_doc.get("explanation") or not self.has_api_key()):
                hydrated = self._hydrate_db_cached(db_doc, target_meta)
                if entry["cacheKey"]:
                    self._put_memory_cache(entry["cacheKey"], hydrated)
                results[entry["idx"]] = hydrated
                continue

            raw = entry["raw"]
            try:
                anchor_text, src_dt, origin_label = self._pick_source_context(
                    passage=entry["passage"],
                    target_code=target_code,
                    inline_sanskrit=raw.get("sanskritText"),
                    inline_source_text=raw.get("sourceText"),
                    inline_source_lang=raw.get("sourceLanguage"),
                )
            except ValueError:
                continue

            entry["anchorText"] = anchor_text
            entry["srcDt"] = src_dt
            entry["originLabel"] = origin_label
            entry["richContext"] = (
                f"{entry['resolvedRef']}: {anchor_text[:700]}"
                if is_summary
                else self._build_rich_scholar_context(
                    passage=entry["passage"],
                    resolved_ref=entry["resolvedRef"],
                    resolved_sanskrit=entry["resolvedSanskrit"],
                    anchor_text=anchor_text,
                    src_dt=src_dt,
                    include_lexical_baseline=False,
                )
            )
            entry["batchKey"] = rid or f"item-{entry['idx']}"
            uncached_entries.append(entry)

        is_pro = str(tier or "free").strip().lower() == "pro"
        batch_deadline = time.monotonic() + (50.0 if is_pro else 35.0)
        batch_pairs: Dict[str, Tuple[str, str]] = {}
        chunk_size = 8 if not is_summary else 12
        if self._gemini_client and uncached_entries:
            chunks = [uncached_entries[i : i + chunk_size] for i in range(0, len(uncached_entries), chunk_size)]
            for chunk in chunks:
                if time.monotonic() >= batch_deadline:
                    break
                batch_pairs.update(self._explain_batch_with_gemini(chunk, target_meta, mode=mode))

            # Retry any dropped batch entries on Pro in compact sub-batches so 0 verses are left blank
            if is_pro and time.monotonic() < batch_deadline and time.monotonic() >= self._gemini_cooldown_until:
                retry_entries = [e for e in uncached_entries if e["batchKey"] not in batch_pairs]
                if retry_entries:
                    sub_size = 3
                    for s_idx in range(0, len(retry_entries), sub_size):
                        if time.monotonic() >= batch_deadline or time.monotonic() < self._gemini_cooldown_until:
                            break
                        sub_chunk = retry_entries[s_idx : s_idx + sub_size]
                        if len(sub_chunk) == 1 and not is_summary:
                            pair = self._explain_with_gemini(
                                sub_chunk[0]["resolvedSanskrit"],
                                sub_chunk[0]["richContext"],
                                sub_chunk[0]["resolvedRef"],
                                target_meta,
                            )
                            if pair:
                                batch_pairs[sub_chunk[0]["batchKey"]] = pair
                        else:
                            batch_pairs.update(self._explain_batch_with_gemini(sub_chunk, target_meta, mode=mode))

        missing_entries = [e for e in uncached_entries if e["batchKey"] not in batch_pairs]
        fast_fallback_map: Dict[str, Tuple[str, str]] = {}
        if missing_entries and not strict_llm:
            # For multi-item fallback (or when Gemini is on cooldown), use fast packed neural translation fallback
            if len(missing_entries) > 1 or is_summary or time.monotonic() < self._gemini_cooldown_until:
                fast_fallback_map = self._translate_batch_zero_cost(missing_entries, target_meta, batch_deadline)

        db_to_save: List[Dict[str, Any]] = []
        for entry in uncached_entries:
            bkey = entry["batchKey"]
            if bkey in batch_pairs:
                translated_text, explanation_text = batch_pairs[bkey]
                engine_name = settings.gemini_model
            elif bkey in fast_fallback_map:
                translated_text, engine_name = fast_fallback_map[bkey]
                explanation_text = ""
            elif strict_llm or settings.groq_api_key or settings.openai_api_key:
                # Try cloud OpenAI-compatible backup if configured, otherwise leave uncached for clean retry
                translated_text = None
                explanation_text = ""
                engine_name = ""
                if settings.groq_api_key and time.monotonic() < batch_deadline:
                    pair = self._explain_with_openai_compat(
                        settings.groq_api_key,
                        "https://api.groq.com/openai/v1",
                        settings.groq_model,
                        entry["resolvedSanskrit"],
                        entry["richContext"],
                        entry["resolvedRef"],
                        target_meta,
                    )
                    if pair:
                        translated_text, explanation_text = pair
                        engine_name = settings.groq_model
                if not translated_text and settings.openai_api_key and time.monotonic() < batch_deadline:
                    pair = self._explain_with_openai_compat(
                        settings.openai_api_key,
                        settings.openai_base_url,
                        settings.openai_model,
                        entry["resolvedSanskrit"],
                        entry["richContext"],
                        entry["resolvedRef"],
                        target_meta,
                    )
                    if pair:
                        translated_text, explanation_text = pair
                        engine_name = settings.openai_model
                if not translated_text:
                    continue
            elif time.monotonic() >= batch_deadline or len(missing_entries) > 1:
                continue
            else:
                try:
                    translated_text, explanation_text, engine_name = self._generate_single_pair(
                        resolved_sanskrit=entry["resolvedSanskrit"],
                        rich_context=entry["richContext"],
                        resolved_ref=entry["resolvedRef"],
                        anchor_text=entry["anchorText"],
                        src_dt=entry["srcDt"],
                        target_code=target_code,
                        target_meta=target_meta,
                    )
                except TranslationServiceBusyError as busy_err:
                    logger.warning(f"Skipping rate-limited batch item {bkey}: {busy_err}")
                    continue

            item_result = self._build_ai_result(
                resolved_id=entry["resolvedId"],
                resolved_ref=entry["resolvedRef"],
                target_code=target_code,
                target_meta=target_meta,
                translated_text=translated_text,
                explanation_text="" if is_summary else explanation_text,
                engine_name=engine_name,
                origin_label=entry["originLabel"],
            )
            item_result["cacheVersion"] = active_cache_version
            results[entry["idx"]] = item_result
            if entry["cacheKey"] and (is_summary or not force_ai or explanation_text or not self.has_api_key()):
                self._put_memory_cache(entry["cacheKey"], item_result)
                if (entry["passage"] and entry["passage"].get("id")) or str(entry["resolvedId"]).startswith("chapter-summary:"):
                    db_to_save.append(item_result)

        if db_to_save:
            mongo_repo.save_cached_ai_translations_bulk(db_to_save)

        final_results = [r for r in results if r is not None]
        if uncached_entries and not final_results:
            raise TranslationServiceBusyError(
                "Translation providers are temporarily busy. Please retry in a few seconds."
            )
        return final_results


translator = PassageTranslator()
