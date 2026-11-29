import re
import unicodedata

DEVANAGARI_CONSONANTS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
    'च': 'c', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
    'श': 's', 'ष': 's', 'स': 's', 'ह': 'h',
}

DEVANAGARI_VOWELS_SIGNS = {
    'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u',
    'ऋ': 'r', 'ॠ': 'r', 'ऌ': 'l', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
    'ॐ': 'om',
}

DEVANAGARI_MATRAS = {
    'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'r',
    'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
    'ं': 'm', 'ः': 'h', 'ँ': 'm', '्': '', 'ऽ': '',
}

TELUGU_CONSONANTS = {
    'క': 'k', 'ఖ': 'kh', 'గ': 'g', 'ఘ': 'gh', 'ఙ': 'n',
    'చ': 'c', 'ఛ': 'ch', 'జ': 'j', 'ఝ': 'jh', 'ఞ': 'n',
    'ట': 't', 'ఠ': 'th', 'డ': 'd', 'ఢ': 'dh', 'ణ': 'n',
    'త': 't', 'థ': 'th', 'ద': 'd', 'ధ': 'dh', 'న': 'n',
    'ప': 'p', 'ఫ': 'ph', 'బ': 'b', 'భ': 'bh', 'మ': 'm',
    'య': 'y', 'ర': 'r', 'ల': 'l', 'వ': 'v',
    'శ': 's', 'ష': 's', 'స': 's', 'హ': 'h',
}

TELUGU_VOWELS_SIGNS = {
    'అ': 'a', 'ఆ': 'a', 'ఇ': 'i', 'ఈ': 'i', 'ఉ': 'u', 'ఊ': 'u',
    'ఋ': 'r', 'ఎ': 'e', 'ఏ': 'e', 'ఐ': 'ai', 'ఒ': 'o', 'ఓ': 'o', 'ఔ': 'au',
}

TELUGU_MATRAS = {
    'ా': 'a', 'ి': 'i', 'ీ': 'i', 'ు': 'u', 'ూ': 'u', 'ృ': 'r',
    'ె': 'e', 'ే': 'e', 'ై': 'ai', 'ొ': 'o', 'ో': 'o', 'ౌ': 'au',
    'ం': 'm', 'ః': 'h', '్': '',
}

ALL_DEPENDENT_MARKS = set(DEVANAGARI_MATRAS.keys()) | set(TELUGU_MATRAS.keys())
VOWEL_MATRAS_WITHOUT_INHERENT_A = ALL_DEPENDENT_MARKS - {'ं', 'ः', 'ँ', 'ం', 'ః'}
INDIC_DIGITS = str.maketrans('०१२३४५६७८९౦౧౨౩౪౫౬౭౮౯', '01234567890123456789')


def devanagari_telugu_phonetic_fold(text: str) -> str:
    """
    Abugida-aware transliteration folding Devanagari & Telugu script into plain ASCII syllables.
    Appends inherent 'a' after consonants unless followed by a vowel matra or halanta/virama.
    """
    if not text:
        return ""
    text = text.translate(INDIC_DIGITS)
    out = []
    n = len(text)
    for i, ch in enumerate(text):
        next_ch = text[i + 1] if i + 1 < n else ""
        if ch in DEVANAGARI_CONSONANTS:
            out.append(DEVANAGARI_CONSONANTS[ch])
            if next_ch not in VOWEL_MATRAS_WITHOUT_INHERENT_A:
                out.append('a')
        elif ch in TELUGU_CONSONANTS:
            out.append(TELUGU_CONSONANTS[ch])
            if next_ch not in VOWEL_MATRAS_WITHOUT_INHERENT_A:
                out.append('a')
        elif ch in DEVANAGARI_VOWELS_SIGNS:
            out.append(DEVANAGARI_VOWELS_SIGNS[ch])
        elif ch in TELUGU_VOWELS_SIGNS:
            out.append(TELUGU_VOWELS_SIGNS[ch])
        elif ch in DEVANAGARI_MATRAS:
            out.append(DEVANAGARI_MATRAS[ch])
        elif ch in TELUGU_MATRAS:
            out.append(TELUGU_MATRAS[ch])
        else:
            out.append(ch)
    folded = re.sub(r'\s+', ' ', "".join(out)).strip().lower()
    # Canonicalize phonetic equivalents across IAST/English/Indic (sh->s, anusvara before stop mt->nt / mp->np)
    folded = folded.replace('sh', 's').replace('mt', 'nt').replace('md', 'nd')
    return folded


def normalize_sanskrit(text: str) -> str:
    """
    Normalizes Sanskrit and vernacular text for indexing and retrieval.
    Strips Latin combining diacritics, danda (।), double danda (॥), punctuation, and normalizes whitespace.
    Preserves authentic Devanagari, Telugu, and Hindi characters and matras.
    """
    if not text or not isinstance(text, str):
        return ""

    decomposed = unicodedata.normalize('NFD', text.translate(INDIC_DIGITS))
    stripped = re.sub(r'[\u0300-\u036f]', '', decomposed)
    cleaned = re.sub(r'[।॥,;.?!\'"`\-\(\)\[\]\{\}]', ' ', stripped)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip().lower()
    return cleaned


def clean_script_text(text: str) -> str:
    """Clean standard sacred text display without modifying character meanings."""
    if not text:
        return ""
    return re.sub(r'\s+', ' ', text).strip()
