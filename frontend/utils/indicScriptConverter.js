/**
 * indicScriptConverter.js — Deterministic Zero-Cost Sanskrit Devanagari to All-Indian Scripts (Lipi)
 * Converts canonical Sanskrit Devanagari (`sanskritText`) into Telugu, Kannada, Tamil,
 * Malayalam, Bengali, Gujarati, Odia, Gurmukhi, and scholarly IAST without altering meaning.
 */

export const SCRIPT_OPTIONS = [
  { id: 'devanagari', label: 'Devanagari', nativeName: 'देवनागरी', badge: 'सं' },
  { id: 'telugu', label: 'Telugu Script', nativeName: 'తెలుగు లిపి', badge: 'తె' },
  { id: 'kannada', label: 'Kannada Script', nativeName: 'ಕನ್ನಡ ಲಿಪಿ', badge: 'ಕ' },
  { id: 'tamil', label: 'Tamil Script', nativeName: 'தமிழ் எழுத்து', badge: 'த' },
  { id: 'malayalam', label: 'Malayalam Script', nativeName: 'മലയാളം ലിപി', badge: 'മ' },
  { id: 'bengali', label: 'Bengali / Assamese', nativeName: 'বাংলা লিপি', badge: 'বা' },
  { id: 'gujarati', label: 'Gujarati Script', nativeName: 'ગુજરાતી લિપિ', badge: 'ગુ' },
  { id: 'odia', label: 'Odia Script', nativeName: 'ଓଡ଼ିଆ ଲିପି', badge: 'ଓ' },
  { id: 'gurmukhi', label: 'Gurmukhi (Punjabi)', nativeName: 'ਗੁਰਮੁਖੀ', badge: 'ਗੁ' },
  { id: 'iast', label: 'Romanized IAST', nativeName: 'IAST Diacritics', badge: 'Ā' },
];

export const INDIAN_LANGUAGE_OPTIONS = [
  { code: 'en', name: 'English', nativeName: 'English', voiceSupported: false },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', voiceSupported: false },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', voiceSupported: false },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', voiceSupported: false },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', voiceSupported: false },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', voiceSupported: false },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', voiceSupported: false },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', voiceSupported: false },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', voiceSupported: false },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', voiceSupported: false },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', voiceSupported: false },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', voiceSupported: false },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', voiceSupported: false },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', voiceSupported: false },
  { code: 'kok', name: 'Konkani', nativeName: 'कोंकणी', voiceSupported: false },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली', voiceSupported: false },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी', voiceSupported: false },
  { code: 'mni', name: 'Manipuri', nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ', voiceSupported: false },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', voiceSupported: false },
  { code: 'bho', name: 'Bhojpuri', nativeName: 'भोजपुरी', voiceSupported: false },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्', voiceSupported: true },
];

const DEV_VOWELS_IAST = {
  'अ': 'a', 'आ': 'ā', 'इ': 'i', 'ई': 'ī', 'उ': 'u', 'ऊ': 'ū',
  'ऋ': 'ṛ', 'ॠ': 'ṝ', 'ऌ': 'ḷ', 'ॡ': 'ḹ', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
};

const DEV_MATRAS_IAST = {
  'ा': 'ā', 'ि': 'i', 'ी': 'ī', 'ु': 'u', 'ू': 'ū',
  'ृ': 'ṛ', 'ॄ': 'ṝ', 'ॢ': 'ḷ', 'ॣ': 'ḹ', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
};

const DEV_CONSONANTS_IAST = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ṅ',
  'च': 'c', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'ñ',
  'ट': 'ṭ', 'ठ': 'ṭh', 'ड': 'ḍ', 'ढ': 'ḍh', 'ण': 'ṇ',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'ḻ', 'व': 'v',
  'श': 'ś', 'ष': 'ṣ', 'स': 's', 'ह': 'h',
};

const DEV_SIGNS_IAST = { 'ं': 'ṁ', 'ँ': 'm̐', 'ः': 'ḥ', 'ऽ': "'" };
const DEV_DIGITS = '०१२३४५६७८९';

// Direct Devanagari -> Tamil (Sanskrit-friendly Grantha mapping)
const TAMIL_MAP = {
  'अ': 'அ', 'आ': 'ஆ', 'इ': 'இ', 'ई': 'ஈ', 'उ': 'உ', 'ऊ': 'ஊ',
  'ऋ': 'ரு', 'ॠ': 'ரூ', 'ऌ': 'லு', 'ॡ': 'லூ', 'ए': 'ஏ', 'ऐ': 'ஐ', 'ओ': 'ஓ', 'औ': 'ஔ',
  'ा': 'ா', 'ि': 'ி', 'ी': 'ீ', 'ु': 'ு', 'ू': 'ூ',
  'ृ': '்ரு', 'ॄ': '்ரூ', 'ॢ': '்லு', 'ॣ': '்லூ', 'े': 'ே', 'ै': 'ை', 'ो': 'ோ', 'ौ': 'ௌ',
  'क': 'க', 'ख': 'க', 'ग': 'க', 'घ': 'க', 'ङ': 'ங',
  'च': 'ச', 'छ': 'ச', 'ज': 'ஜ', 'झ': 'ஜ', 'ञ': 'ஞ',
  'ट': 'ட', 'ठ': 'ட', 'ड': 'ட', 'ढ': 'ட', 'ण': 'ண',
  'त': 'த', 'थ': 'த', 'द': 'த', 'ध': 'த', 'न': 'ந',
  'प': 'ப', 'फ': 'ப', 'ब': 'ப', 'भ': 'ப', 'म': 'ம',
  'य': 'ய', 'र': 'ர', 'ल': 'ல', 'ळ': 'ள', 'व': 'வ',
  'श': 'ஶ', 'ष': 'ஷ', 'स': 'ஸ', 'ह': 'ஹ',
  '्': '்', 'ं': 'ம்', 'ँ': 'ம்', 'ः': 'ஃ', 'ऽ': "'", 'ॐ': 'ஓம்',
  '।': '|', '॥': '||',
};

// Direct Devanagari -> Gurmukhi mapping
const GURMUKHI_MAP = {
  'अ': 'ਅ', 'आ': 'ਆ', 'इ': 'ਇ', 'ई': 'ਈ', 'उ': 'ਉ', 'ऊ': 'ਊ',
  'ऋ': 'ਰਿ', 'ॠ': 'ਰੀ', 'ऌ': 'ਲੁ', 'ॡ': 'ਲੂ', 'ए': 'ਏ', 'ऐ': 'ਐ', 'ओ': 'ਓ', 'औ': 'ਔ',
  'ा': 'ਾ', 'ि': 'ਿ', 'ी': 'ੀ', 'ु': 'ੁ', 'ू': 'ੂ',
  'ृ': '੍ਰਿ', 'ॄ': '੍ਰੀ', 'ॢ': '੍ਲੁ', 'ॣ': '੍ਲੂ', 'े': 'ੇ', 'ै': 'ੈ', 'ो': 'ੋ', 'ौ': 'ੌ',
  'क': 'ਕ', 'ख': 'ਖ', 'ग': 'ਗ', 'घ': 'ਘ', 'ङ': 'ਙ',
  'च': 'ਚ', 'छ': 'ਛ', 'ज': 'ਜ', 'झ': 'ਝ', 'ञ': 'ਞ',
  'ट': 'ਟ', 'ठ': 'ਠ', 'ड': 'ਡ', 'ढ': 'ਢ', 'ण': 'ਣ',
  'त': 'ਤ', 'थ': 'ਥ', 'द': 'ਦ', 'ध': 'ਧ', 'न': 'ਨ',
  'प': 'ਪ', 'फ': 'ਫ', 'ब': 'ਬ', 'भ': 'ਭ', 'म': 'ਮ',
  'य': 'ਯ', 'र': 'ਰ', 'ल': 'ਲ', 'ळ': 'ਲ਼', 'व': 'ਵ',
  'श': 'ਸ਼', 'ष': 'ਸ਼', 'स': 'ਸ', 'ह': 'ਹ',
  '्': '੍', 'ं': 'ਂ', 'ँ': 'ਁ', 'ः': 'ਃ', 'ऽ': "'", 'ॐ': 'ਓਮ੍',
  '।': '|', '॥': '||',
};

const BRAHMIC_BLOCK_SCRIPTS = {
  bengali: { offset: 0x0080, om: 'ওম্', vaFallback: 'ব', laFallback: 'ল', avagraha: 'ঽ' },
  gujarati: { offset: 0x0180, om: 'ૐ', avagraha: 'ઽ' },
  odia: { offset: 0x0200, om: 'ଓମ୍', avagraha: 'ଽ' },
  telugu: { offset: 0x0300, om: 'ఓం', avagraha: 'ఽ' },
  kannada: { offset: 0x0380, om: 'ಓಂ', avagraha: 'ಽ' },
  malayalam: { offset: 0x0400, om: 'ഓം', avagraha: 'ഽ' },
};

const GURMUKHI_DIGITS = ['੦', '੧', '੨', '੩', '੪', '੫', '੬', '੭', '੮', '੯'];

export function devanagariToIAST(text) {
  if (!text || typeof text !== 'string') return '';
  const nfc = text.normalize('NFC');
  let out = '';

  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];
    const next = nfc[i + 1];

    if (DEV_CONSONANTS_IAST[ch]) {
      out += DEV_CONSONANTS_IAST[ch];
      if (next === '्') {
        i += 1;
      } else if (next && DEV_MATRAS_IAST[next]) {
        out += DEV_MATRAS_IAST[next];
        i += 1;
      } else {
        out += 'a';
      }
    } else if (DEV_VOWELS_IAST[ch]) {
      out += DEV_VOWELS_IAST[ch];
    } else if (DEV_SIGNS_IAST[ch]) {
      out += DEV_SIGNS_IAST[ch];
    } else if (ch >= '०' && ch <= '९') {
      out += String(DEV_DIGITS.indexOf(ch));
    } else if (ch === '।') {
      out += '|';
    } else if (ch === '॥') {
      out += '||';
    } else if (ch === 'ॐ') {
      out += 'oṁ';
    } else {
      out += ch;
    }
  }
  return out.replace(/ +\|/g, ' |').trim();
}

function convertByTable(text, charMap, targetDigits = null) {
  const nfc = text.normalize('NFC');
  let out = '';
  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];
    if (charMap[ch] !== undefined) {
      out += charMap[ch];
    } else if (ch >= '०' && ch <= '९') {
      const idx = DEV_DIGITS.indexOf(ch);
      out += targetDigits ? targetDigits[idx] : String(idx);
    } else {
      out += ch;
    }
  }
  return out.trim();
}

function convertByBrahmicOffset(text, spec) {
  const nfc = text.normalize('NFC');
  const shift = spec.offset;
  let out = '';

  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];
    const code = ch.charCodeAt(0);

    if (ch === 'ॐ') {
      out += spec.om;
    } else if (ch === '।') {
      out += '|';
    } else if (ch === '॥') {
      out += '||';
    } else if (ch === 'ऽ') {
      out += spec.avagraha;
    } else if (ch === 'व' && spec.vaFallback) {
      out += spec.vaFallback;
    } else if (ch === 'ळ' && spec.laFallback) {
      out += spec.laFallback;
    } else if (ch === 'ँ' && spec.offset === 0x0380) {
      out += 'ಂ'; // Kannada uses anusvara widely in classical Sanskrit print
    } else if (ch >= '०' && ch <= '९') {
      out += String.fromCharCode(0x0966 + shift + DEV_DIGITS.indexOf(ch));
    } else if (ch >= '0' && ch <= '9') {
      out += String.fromCharCode(0x0966 + shift + Number(ch));
    } else if (
      (code >= 0x0901 && code <= 0x0903) ||
      (code >= 0x0905 && code <= 0x0914) ||
      (code >= 0x0915 && code <= 0x0939) ||
      (code >= 0x093e && code <= 0x094d) ||
      (code >= 0x0960 && code <= 0x0963)
    ) {
      out += String.fromCharCode(code + shift);
    } else {
      out += ch;
    }
  }

  return out.trim();
}

/**
 * Convert canonical passage fields (`sanskritText`, `teluguScript`, `transliteration`)
 * into the user's selected reading script (`scriptMode`).
 */
export function convertSanskritToScript(sanskritText, scriptMode = 'devanagari', storedTeluguScript = '', storedIast = '') {
  if (!scriptMode || scriptMode === 'devanagari') {
    return sanskritText || '';
  }
  if (scriptMode === 'iast') {
    return storedIast || devanagariToIAST(sanskritText || '');
  }
  if (scriptMode === 'telugu' && storedTeluguScript) {
    return storedTeluguScript;
  }
  if (!sanskritText || typeof sanskritText !== 'string') {
    return storedIast || '';
  }
  if (scriptMode === 'tamil') {
    return convertByTable(sanskritText, TAMIL_MAP);
  }
  if (scriptMode === 'gurmukhi') {
    return convertByTable(sanskritText, GURMUKHI_MAP, GURMUKHI_DIGITS);
  }
  const blockSpec = BRAHMIC_BLOCK_SCRIPTS[scriptMode];
  if (blockSpec) {
    return convertByBrahmicOffset(sanskritText, blockSpec);
  }
  return sanskritText;
}

export function getScriptMeta(scriptMode) {
  return SCRIPT_OPTIONS.find((s) => s.id === scriptMode) || SCRIPT_OPTIONS[0];
}

const LANGUAGE_DEFAULT_SCRIPT = {
  te: 'telugu',
  kn: 'kannada',
  ta: 'tamil',
  ml: 'malayalam',
  bn: 'bengali',
  as: 'bengali',
  gu: 'gujarati',
  or: 'odia',
  pa: 'gurmukhi',
};

export function suggestScriptForLanguage(langCode) {
  return LANGUAGE_DEFAULT_SCRIPT[(langCode || '').toLowerCase()] || 'devanagari';
}
