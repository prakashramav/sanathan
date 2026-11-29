/**
 * sanskritValidator.js — Phase 2 Sanskrit Processing (Task 4)
 *
 * Pure Sanskrit Unicode processing, validation, deterministic phonetic lipi
 * transliteration (Devanagari -> IAST / Telugu Script), and chapter/verse boundary
 * extraction. Keeps raw source text immutable while preparing normalized NFC text.
 */
'use strict';

const crypto = require('crypto');

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const NON_DEVANAGARI_INDIC_RE = /[\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/g;
const TELUGU_RE = /[\u0C00-\u0C7F]/;
const IAST_DIACRITICS_RE = /[āīūṛṝḷḹṃḥṭḍṇśṣñṅṁĀĪŪṚṜḶḸṂḤṬḌṆŚṢÑṄṀ]/;
const TELUGU_PROSE_HINT_RE = /(?:^|[\s:;,।॥!?])(పలికెను|చెప్పెను|కొరకు|యొక్క|ద్వారా|వలన|కాని|చేయుచున్న|మాత్రమే)(?=$|[\s:;,।॥!?])/u;

/**
 * Normalize line endings and apply Unicode NFC normalization WITHOUT removing
 * dandas, double-dandas, anusvara, visarga, candrabindu, avagraha, or variants.
 */
function normalizeUnicodeNFC(text) {
  if (!text || typeof text !== 'string') return '';
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').normalize('NFC').trim();
}

/**
 * Convert Devanagari/Telugu numerals to ASCII digits.
 */
function indicDigitsToAscii(str = '') {
  return String(str)
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/[౦-౯]/g, (d) => String('౦౧౨౩౪౫౬౭౮౯'.indexOf(d)));
}

/**
 * Validate that Devanagari field contains Devanagari text and has zero foreign Indic contamination.
 */
function validateDevanagariPurity(text, fieldName = 'sanskritText') {
  const issues = [];
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { valid: false, issues: [`${fieldName}: empty or non-string`] };
  }

  if (!DEVANAGARI_RE.test(text)) {
    issues.push(`${fieldName}: no Devanagari characters found`);
  }

  const contamMatches = text.match(NON_DEVANAGARI_INDIC_RE);
  if (contamMatches) {
    issues.push(
      `${fieldName}: non-Devanagari Indic characters detected (${[...new Set(contamMatches)].slice(0, 6).join('')})`
    );
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Validate IAST transliteration field preserves diacritics rather than lossy ASCII.
 */
function validateIAST(text, fieldName = 'transliteration') {
  const issues = [];
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { valid: false, hasIAST: false, issues: [`${fieldName}: empty`] };
  }

  const hasIAST = IAST_DIACRITICS_RE.test(text);
  if (text.includes('\uFFFD')) {
    issues.push(`${fieldName}: contains Unicode replacement character (U+FFFD)`);
  }
  if (!hasIAST && text.length > 20) {
    issues.push(`${fieldName}: no IAST diacritics detected — check diacritic preservation`);
  }

  return { valid: !issues.some((i) => i.includes('U+FFFD')), hasIAST, issues };
}

/**
 * Validate Telugu-script Sanskrit (teluguScript) is pure Telugu script and distinct from Telugu prose translation.
 */
function validateTeluguScript(text, fieldName = 'teluguScript') {
  const issues = [];
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { valid: true, issues: [] };
  }

  if (!TELUGU_RE.test(text)) {
    issues.push(`${fieldName}: expected Telugu Unicode characters (U+0C00-U+0C7F)`);
  }

  if (DEVANAGARI_RE.test(text)) {
    issues.push(`${fieldName}: Devanagari characters leaked into Telugu-script Sanskrit field`);
  }

  if (TELUGU_PROSE_HINT_RE.test(text)) {
    issues.push(`${fieldName}: appears to contain Telugu prose vocabulary instead of Sanskrit in Telugu script`);
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Locate danda (। / |) and double-danda (॥ / ||) punctuation boundaries.
 */
function detectDandaBoundaries(text) {
  if (!text) return [];
  const boundaries = [];
  const re = /([।॥]|\|\||\|)/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    const ch = match[0];
    boundaries.push({
      position: match.index,
      character: ch,
      type: ch === '॥' || ch === '||' ? 'full' : 'half',
    });
  }
  return boundaries;
}

/**
 * Detect if a block is a Bhagavad Gita chapter closing colophon (ॐ तत्सदिति श्रीमद्भगवद्गीतासु...).
 */
function isColophonBlock(text) {
  if (!text) return false;
  return /(ॐ\s*तत्सद्?\s*इति\s*श्रीमद्?भगवद्?गीतासूपनिषत्सु|iti\s+śrīmadbhagavadgītāsūpaniṣatsu|नामो?ऽध्यायः\s*॥)/i.test(
    text
  );
}

/**
 * Parse trailing verse numeral marker inside double-dandas:
 * Examples: "१-१", "2.47", "१.४७", "47", "13-2" -> { chapterHint, verseHint, rawNumeral }
 */
function parseVerseNumeral(rawNumeral) {
  if (!rawNumeral) return null;
  const ascii = indicDigitsToAscii(rawNumeral).trim();
  const parts = ascii.split(/[-.:]/).filter(Boolean);
  if (parts.length >= 2) {
    const ch = parseInt(parts[0], 10);
    const v = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(v)) return { chapterHint: Number.isNaN(ch) ? null : ch, verseHint: v, rawNumeral: ascii };
  }
  const single = parseInt(ascii, 10);
  if (!Number.isNaN(single)) return { chapterHint: null, verseHint: single, rawNumeral: ascii };
  return null;
}

/**
 * Split raw chapter text into clean verse blocks and isolate chapter closing colophon text.
 * Handles:
 *  - Devanagari & ASCII danda/double-danda: "॥ १-१ ॥", "॥ 2.47 ॥", "|| 1.47 ||", "॥ 47 ॥"
 *  - Multi-line speaker prefixes: "धृतराष्ट्र उवाच ।", "सञ्जय उवाच ।", "श्रीभगवानुवाच ।"
 *  - Ignores chapter title banners ("अथ प्रथमोऽध्यायः", "Chapter 1") and colophons
 */
function splitIntoVerseBlocks(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];

  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  const withoutHeader = text.replace(
    /^\s*(?:अथ\s+[\u0900-\u097Fऽ]+\s*[।॥]?|[\u0900-\u097F\s]*अध्यायः?\s*[\d०-९]*\s*[।॥]?|Chapter\s+\d+[^\n]*)\n+/i,
    ''
  );

  const versePattern = /([\s\S]*?(?:॥|\|\|)\s*[\d०-९]+(?:[-.:][\d०-९]+)?\s*(?:॥|\|\|)?)/g;
  const verses = [];
  let match;

  while ((match = versePattern.exec(withoutHeader)) !== null) {
    const chunk = match[1].trim();
    if (!chunk || isColophonBlock(chunk)) continue;

    const numMatch = chunk.match(/(?:॥|\|\|)\s*([\d०-९]+(?:[-.:][\d०-९]+)?)\s*(?:॥|\|\|)?\s*$/);
    const parsedNum = numMatch ? parseVerseNumeral(numMatch[1]) : null;

    verses.push({
      raw: chunk,
      bodyText: chunk,
      chapterNumberHint: parsedNum?.chapterHint ?? null,
      verseNumber: parsedNum?.verseHint ?? null,
      verseNumberHint: parsedNum ? String(parsedNum.verseHint) : null,
      originalSourceVerseNumber: parsedNum?.rawNumeral ?? '',
    });
  }

  if (verses.length > 0) return verses;

  return withoutHeader
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block && !isColophonBlock(block))
    .map((block) => ({
      raw: block,
      bodyText: block,
      chapterNumberHint: null,
      verseNumber: null,
      verseNumberHint: null,
      originalSourceVerseNumber: '',
    }));
}

/**
 * Extract colophon text from a raw chapter string (if present).
 */
function extractColophon(rawChapterText) {
  if (!rawChapterText) return '';
  const match = rawChapterText.match(/(ॐ\s*तत्सद्?[\s\S]*?(?:अध्यायः|समाप्तः|॥)[^\n]*)/);
  return match ? match[1].trim() : '';
}

/**
 * Detect chapter boundaries across multi-chapter raw TXT files.
 */
function detectChapterBoundaries(text) {
  if (!text) return [];
  const boundaries = [];

  const ORDINAL_TO_NUM = {
    प्रथम: 1, द्वितीय: 2, तृतीय: 3, चतुर्थ: 4, पञ्चम: 5, षष्ठ: 6,
    सप्तम: 7, अष्टम: 8, नवम: 9, दशम: 10, एकादश: 11, द्वादश: 12,
    त्रयोदश: 13, चतुर्दश: 14, पञ्चदश: 15, षोडश: 16, सप्तदश: 17, अष्टादश: 18,
  };

  const re = /(?:^|\n)\s*(?:#*\s*(?:अध्यायः?|Chapter|Adhy[āa]ya)\s*[:-]?\s*([०-९\d]+)|अथ\s+([\u0900-\u097F]+?)ऽ?ध्यायः?)/gim;
  let m;
  while ((m = re.exec(text)) !== null) {
    let chNum = null;
    if (m[1]) {
      chNum = parseInt(indicDigitsToAscii(m[1]), 10);
    } else if (m[2]) {
      for (const [word, num] of Object.entries(ORDINAL_TO_NUM)) {
        if (m[2].includes(word)) {
          chNum = num;
          break;
        }
      }
    }
    boundaries.push({
      chapterNumberHint: chNum,
      position: m.index,
      matchedText: m[0].trim(),
    });
  }

  return boundaries.sort((a, b) => a.position - b.position);
}

// ── Deterministic Sanskrit Devanagari -> IAST & Telugu Script Transliteration ──
const DEV_VOWELS = {
  'अ': { iast: 'a', te: 'అ' }, 'आ': { iast: 'ā', te: 'ఆ' }, 'इ': { iast: 'i', te: 'ఇ' }, 'ई': { iast: 'ī', te: 'ఈ' },
  'उ': { iast: 'u', te: 'ఉ' }, 'ऊ': { iast: 'ū', te: 'ఊ' }, 'ऋ': { iast: 'ṛ', te: 'ఋ' }, 'ॠ': { iast: 'ṝ', te: 'ౠ' },
  'ऌ': { iast: 'ḷ', te: 'ఌ' }, 'ॡ': { iast: 'ḹ', te: 'ౡ' }, 'ए': { iast: 'e', te: 'ఏ' }, 'ऐ': { iast: 'ai', te: 'ఐ' },
  'ओ': { iast: 'o', te: 'ఓ' }, 'औ': { iast: 'au', te: 'ఔ' },
};

const DEV_MATRAS = {
  'ा': { iast: 'ā', te: 'ా' }, 'ि': { iast: 'i', te: 'ి' }, 'ी': { iast: 'ī', te: 'ీ' },
  'ु': { iast: 'u', te: 'ు' }, 'ू': { iast: 'ū', te: 'ూ' }, 'ृ': { iast: 'ṛ', te: 'ృ' },
  'ॄ': { iast: 'ṝ', te: 'ౄ' }, 'ॢ': { iast: 'ḷ', te: 'ౢ' }, 'ॣ': { iast: 'ḹ', te: 'ౣ' },
  'े': { iast: 'e', te: 'ే' }, 'ै': { iast: 'ai', te: 'ై' }, 'ो': { iast: 'o', te: 'ో' },
  'ौ': { iast: 'au', te: 'ౌ' },
};

const DEV_CONSONANTS = {
  'क': { iast: 'k', te: 'క' }, 'ख': { iast: 'kh', te: 'ఖ' }, 'ग': { iast: 'g', te: 'గ' }, 'घ': { iast: 'gh', te: 'ఘ' }, 'ङ': { iast: 'ṅ', te: 'ఙ' },
  'च': { iast: 'c', te: 'చ' }, 'छ': { iast: 'ch', te: 'ఛ' }, 'ज': { iast: 'j', te: 'జ' }, 'झ': { iast: 'jh', te: 'ఝ' }, 'ञ': { iast: 'ñ', te: 'ఞ' },
  'ट': { iast: 'ṭ', te: 'ట' }, 'ठ': { iast: 'ṭh', te: 'ఠ' }, 'ड': { iast: 'ḍ', te: 'డ' }, 'ढ': { iast: 'ḍh', te: 'ఢ' }, 'ण': { iast: 'ṇ', te: 'ణ' },
  'त': { iast: 't', te: 'త' }, 'थ': { iast: 'th', te: 'థ' }, 'द': { iast: 'd', te: 'ద' }, 'ध': { iast: 'dh', te: 'ధ' }, 'न': { iast: 'n', te: 'న' },
  'प': { iast: 'p', te: 'ప' }, 'फ': { iast: 'ph', te: 'ఫ' }, 'ब': { iast: 'b', te: 'బ' }, 'भ': { iast: 'bh', te: 'భ' }, 'म': { iast: 'm', te: 'మ' },
  'य': { iast: 'y', te: 'య' }, 'र': { iast: 'r', te: 'ర' }, 'ल': { iast: 'l', te: 'ల' }, 'ळ': { iast: 'ḻ', te: 'ళ' }, 'व': { iast: 'v', te: 'వ' },
  'श': { iast: 'ś', te: 'శ' }, 'ष': { iast: 'ṣ', te: 'ష' }, 'स': { iast: 's', te: 'స' }, 'ह': { iast: 'h', te: 'హ' },
};

const DEV_SIGNS = {
  'ं': { iast: 'ṁ', te: 'ం' },
  'ँ': { iast: 'm̐', te: 'ఁ' },
  'ः': { iast: 'ḥ', te: 'ః' },
  'ऽ': { iast: "'", te: 'ఽ' },
};

const TELUGU_DIGITS = ['౦', '౧', '౨', '౩', '౪', '౫', '౬', '౭', '౮', '౯'];

/**
 * Deterministic Sanskrit Devanagari -> IAST phonetic transliteration.
 * Used as draft fallback when source supplies only Devanagari Sanskrit.
 */
function devanagariToIAST(text) {
  if (!text || typeof text !== 'string') return '';
  const nfc = text.normalize('NFC');
  let out = '';

  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];
    const next = nfc[i + 1];

    if (DEV_CONSONANTS[ch]) {
      out += DEV_CONSONANTS[ch].iast;
      if (next === '्') {
        i += 1;
      } else if (next && DEV_MATRAS[next]) {
        out += DEV_MATRAS[next].iast;
        i += 1;
      } else {
        out += 'a';
      }
    } else if (DEV_VOWELS[ch]) {
      out += DEV_VOWELS[ch].iast;
    } else if (DEV_SIGNS[ch]) {
      out += DEV_SIGNS[ch].iast;
    } else if (ch >= '०' && ch <= '९') {
      out += String('०१२३४५६७८९'.indexOf(ch));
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

/**
 * Deterministic Sanskrit Devanagari -> Telugu Script phonetic representation (Lipi conversion).
 * Strictly phonetic Sanskrit in Telugu script (not a Telugu translation).
 */
function devanagariToTeluguScript(text) {
  if (!text || typeof text !== 'string') return '';
  const nfc = text.normalize('NFC');
  let out = '';

  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];

    if (DEV_CONSONANTS[ch]) {
      out += DEV_CONSONANTS[ch].te;
    } else if (ch === '्') {
      out += '్';
    } else if (DEV_MATRAS[ch]) {
      out += DEV_MATRAS[ch].te;
    } else if (DEV_VOWELS[ch]) {
      out += DEV_VOWELS[ch].te;
    } else if (DEV_SIGNS[ch]) {
      out += DEV_SIGNS[ch].te;
    } else if (ch === '।') {
      out += '|';
    } else if (ch === '॥') {
      out += '||';
    } else if (ch >= '०' && ch <= '९') {
      out += TELUGU_DIGITS['०१२३४५६७८९'.indexOf(ch)];
    } else if (ch >= '0' && ch <= '9') {
      out += TELUGU_DIGITS[Number(ch)];
    } else if (ch === 'ॐ') {
      out += 'ఓం';
    } else {
      out += ch;
    }
  }
  return out.trim();
}

function computeVerseChecksum(canonicalVerseId, rawSourceText) {
  return crypto
    .createHash('sha256')
    .update(`${canonicalVerseId}|${normalizeUnicodeNFC(rawSourceText || '')}`)
    .digest('hex');
}

function computeTranslationChecksum(canonicalVerseId, language, translator, translatedText) {
  return crypto
    .createHash('sha256')
    .update(`${canonicalVerseId || ''}|${language || ''}|${translator || ''}|${normalizeUnicodeNFC(translatedText || '')}`)
    .digest('hex');
}

function validateCanonicalVerseId(id) {
  return /^BG\.\d{2}\.\d{3}$/.test(id);
}

function validateAnyCanonicalVerseId(id) {
  return /^(?:BG\.\d{2}\.\d{3}|(?:VR|MB)\.\d{2}\.\d{3}\.\d{3})$/.test(id);
}

function buildCanonicalVerseId(chapter, verse) {
  return `BG.${String(chapter).padStart(2, '0')}.${String(verse).padStart(3, '0')}`;
}

function buildCanonicalChapterCode(chapter) {
  return `BG.${String(chapter).padStart(2, '0')}`;
}

function buildEpicCanonicalVerseId(prefix, sectionNumber, localChapterNumber, verse) {
  return `${prefix}.${String(sectionNumber).padStart(2, '0')}.${String(localChapterNumber).padStart(3, '0')}.${String(verse).padStart(3, '0')}`;
}

function buildEpicCanonicalChapterCode(prefix, sectionNumber, localChapterNumber) {
  return `${prefix}.${String(sectionNumber).padStart(2, '0')}.${String(localChapterNumber).padStart(3, '0')}`;
}

module.exports = {
  normalizeUnicodeNFC,
  indicDigitsToAscii,
  validateDevanagariPurity,
  validateIAST,
  validateTeluguScript,
  detectDandaBoundaries,
  isColophonBlock,
  parseVerseNumeral,
  splitIntoVerseBlocks,
  extractColophon,
  detectChapterBoundaries,
  devanagariToIAST,
  devanagariToTeluguScript,
  computeVerseChecksum,
  computeTranslationChecksum,
  validateCanonicalVerseId,
  validateAnyCanonicalVerseId,
  buildCanonicalVerseId,
  buildCanonicalChapterCode,
  buildEpicCanonicalVerseId,
  buildEpicCanonicalChapterCode,
};
