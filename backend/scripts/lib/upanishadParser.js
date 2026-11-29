const fs = require('fs');
const path = require('path');
const {
  normalizeUnicodeNFC,
  indicDigitsToAscii,
  devanagariToIAST,
  devanagariToTeluguScript,
  validateIAST,
  validateTeluguScript,
  validateDevanagariPurity,
} = require('../../src/utils/sanskritValidator');
const { buildSpanSlices } = require('./mahabharataParser');

const DEFAULT_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/upanishads');

/**
 * Metadata catalog for the 12 Principal Upanishads staged alongside live seeded Isha Upanishad.
 */
const UPANISHAD_CONFIGS = [
  {
    code: 'KENA',
    slug: 'kena-upanishad',
    title: 'Kena Upanishad',
    transliteratedTitle: 'Kenopaniṣad',
    sanskritTitle: 'केनोपनिषद्',
    shortRef: 'Kena Up.',
    veda: 'Sama Veda (Talavakara)',
    period: 'c. 800–500 BCE',
    displayOrder: 20,
    description:
      'One of the oldest Principal Upanishads (Talavakara Brahmana of the Sama Veda), probing the unseen Conscious Power behind mind, breath, speech, sight, and hearing.',
    hiSource: { type: 'aryamuni', startLine: 2772, endLine: 3771, sourceKey: 'aryamuni-1922-upanishad-bhashya-hi', label: 'Pt. Aryamuni — Upanishad Arya Bhashya (1922)' },
  },
  {
    code: 'KATHA',
    slug: 'katha-upanishad',
    title: 'Katha Upanishad',
    transliteratedTitle: 'Kaṭhopaniṣad',
    sanskritTitle: 'कठोपनिषद्',
    shortRef: 'Katha Up.',
    veda: 'Krishna Yajur Veda (Katha)',
    period: 'c. 600–400 BCE',
    displayOrder: 21,
    description:
      'Dialogue between the fearless seeker Nachiketa and Yama (Lord of Death) on the immortal Self (Atman), the chariot of the body-mind, and the path of Shreyas over Preyas.',
    hiSource: { type: 'aryamuni', startLine: 3772, endLine: 7905, sourceKey: 'aryamuni-1922-upanishad-bhashya-hi', label: 'Pt. Aryamuni — Upanishad Arya Bhashya (1922)' },
  },
  {
    code: 'PRAS',
    slug: 'prashna-upanishad',
    title: 'Prashna Upanishad',
    transliteratedTitle: 'Praśnopaniṣad',
    sanskritTitle: 'प्रश्नोपनिषद्',
    shortRef: 'Prashna Up.',
    veda: 'Atharva Veda (Pippalada)',
    period: 'c. 600–400 BCE',
    displayOrder: 22,
    description:
      'Six philosophical questions posed by advanced seekers to Sage Pippalada concerning Rayi and Prana, states of consciousness, meditation on Om, and the sixteenfold Purusha.',
    hiSource: { type: 'aryamuni', startLine: 7911, endLine: 10558, sourceKey: 'aryamuni-1922-upanishad-bhashya-hi', label: 'Pt. Aryamuni — Upanishad Arya Bhashya (1922)' },
  },
  {
    code: 'MUND',
    slug: 'mundaka-upanishad',
    title: 'Mundaka Upanishad',
    transliteratedTitle: 'Muṇḍakopaniṣad',
    sanskritTitle: 'मुण्डकोपनिषद्',
    shortRef: 'Mund. Up.',
    veda: 'Atharva Veda (Shaunaka)',
    period: 'c. 600–300 BCE',
    displayOrder: 23,
    description:
      'Classic poetic Upanishad contrasting lower ritual knowledge (Apara Vidya) with supreme Self-knowledge (Para Vidya), containing the famous "Satyameva Jayate" mantra.',
    hiSource: { type: 'rajaram', file: 'hi_rajaram_mundaka_mandukya_1921.txt', startLine: 80, endLine: 997, sourceKey: 'rajaram-1913-upanishads-hi', label: 'Pt. Rajaram — Arsha Granthavali (1921)' },
  },
  {
    code: 'MAND',
    slug: 'mandukya-upanishad',
    title: 'Mandukya Upanishad',
    transliteratedTitle: 'Māṇḍūkyopaniṣad',
    sanskritTitle: 'माण्डूक्योपनिषद्',
    shortRef: 'Mand. Up.',
    veda: 'Atharva Veda',
    period: 'c. 500–200 BCE',
    displayOrder: 24,
    description:
      'Concise 12-mantra pinnacle of Advaita Vedanta analyzing the syllable Om (A-U-M and the soundless fourth) across waking, dream, deep sleep, and non-dual Turiya.',
    hiSource: { type: 'aryamuni', startLine: 13015, endLine: 13811, sourceKey: 'aryamuni-1922-upanishad-bhashya-hi', label: 'Pt. Aryamuni — Upanishad Arya Bhashya (1922)' },
  },
  {
    code: 'TAIT',
    slug: 'taittiriya-upanishad',
    title: 'Taittiriya Upanishad',
    transliteratedTitle: 'Taittirīyopaniṣad',
    sanskritTitle: 'तैत्तिरीयोपनिषद्',
    shortRef: 'Tait. Up.',
    veda: 'Krishna Yajur Veda (Taittiriya)',
    period: 'c. 700–500 BCE',
    displayOrder: 25,
    description:
      'Threefold treatise comprising Shiksha Valli (ethics & Satyam Vada), Brahmananda Valli (Pancha Kosha & degrees of bliss), and Bhrigu Valli (Tapas as inquiry into Brahman).',
    hiSource: { type: 'rajaram', file: 'hi_rajaram_taittiriya_1923.txt', startLine: 65, endFrac: 0.97, sourceKey: 'rajaram-1913-upanishads-hi', label: 'Pt. Rajaram — Arsha Granthavali (1923)' },
  },
  {
    code: 'AITA',
    slug: 'aitareya-upanishad',
    title: 'Aitareya Upanishad',
    transliteratedTitle: 'Aitareyopaniṣad',
    sanskritTitle: 'ऐतरेयोपनिषद्',
    shortRef: 'Ait. Up.',
    veda: 'Rig Veda (Aitareya Aranyaka)',
    period: 'c. 700–500 BCE',
    displayOrder: 26,
    description:
      'Principal Rigvedic Upanishad describing cosmic creation through Cosmic Will, three births of the individual Self, and culminating in the Mahavakya "Prajnanam Brahma".',
    hiSource: { type: 'aryamuni', startLine: 13812, endLine: 15226, sourceKey: 'aryamuni-1922-upanishad-bhashya-hi', label: 'Pt. Aryamuni — Upanishad Arya Bhashya (1922)' },
  },
  {
    code: 'CHAN',
    slug: 'chandogya-upanishad',
    title: 'Chandogya Upanishad',
    transliteratedTitle: 'Chāndogyopaniṣad',
    sanskritTitle: 'छान्दोग्योपनिषद्',
    shortRef: 'Chan. Up.',
    veda: 'Sama Veda (Tandya)',
    period: 'c. 800–600 BCE',
    displayOrder: 27,
    description:
      'Eight-chapter cornerstone of Sama Veda philosophy featuring Satyakama Jabala, Sandilya Vidya, Narada-Sanatkumara (Bhuma), and Uddalaka Aruni teaching Svetaketu "Tat Tvam Asi".',
    hiSource: { type: 'rajaram', file: 'hi_rajaram_chandogya_1915.txt', startLine: 1750, endFrac: 0.96, sourceKey: 'rajaram-1913-upanishads-hi', label: 'Pt. Rajaram — Arsha Granthavali (1915)' },
  },
  {
    code: 'BRIH',
    slug: 'brihadaranyaka-upanishad',
    title: 'Brihadaranyaka Upanishad',
    transliteratedTitle: 'Bṛhadāraṇyakopaniṣad',
    sanskritTitle: 'बृहदारण्यकोपनिषद्',
    shortRef: 'Brih. Up.',
    veda: 'Shukla Yajur Veda (Kanva)',
    period: 'c. 800–600 BCE',
    displayOrder: 28,
    description:
      'Largest Principal Upanishad across six Adhyayas, preserving the teachings of Yajnavalkya to Maitreyi and King Janaka, "Neti Neti", "Aham Brahmasmi", and the Antaryamin Brahmana.',
    hiSource: { type: 'rajaram', file: 'hi_rajaram_brihadaranyaka_1913.txt', startLine: 797, endLine: 11850, sourceKey: 'rajaram-1913-upanishads-hi', label: 'Pt. Rajaram — Arsha Granthavali (1913)' },
  },
  {
    code: 'SHVET',
    slug: 'shvetashvatara-upanishad',
    title: 'Shvetashvatara Upanishad',
    transliteratedTitle: 'Śvetāśvataropaniṣad',
    sanskritTitle: 'श्वेताश्वतरोपनिषद्',
    shortRef: 'Shvet. Up.',
    veda: 'Krishna Yajur Veda (Taittiriya)',
    period: 'c. 500–200 BCE',
    displayOrder: 29,
    description:
      'Synthesizes Vedanta, Samkhya, Yoga meditation techniques, and Personal Devotion (Bhakti) to the Supreme Lord Rudra-Shiva across six poetic Adhyayas.',
    hiSource: { type: 'rajaram', file: 'hi_rajaram_shvetashvatara_1924.txt', startLine: 50, endLine: 2135, sourceKey: 'rajaram-1913-upanishads-hi', label: 'Pt. Rajaram — Arsha Granthavali (1924)' },
  },
  {
    code: 'KAUSH',
    slug: 'kaushitaki-upanishad',
    title: 'Kaushitaki Upanishad',
    transliteratedTitle: 'Kauṣītaki Brāhmaṇopaniṣad',
    sanskritTitle: 'कौषीतकिब्राह्मणोपनिषद्',
    shortRef: 'Kaush. Up.',
    veda: 'Rig Veda (Kaushitaki)',
    period: 'c. 600–400 BCE',
    displayOrder: 30,
    description:
      'Rigvedic prose Upanishad in four Adhyayas expounding the path of the soul (Devayana/Pitriyana), Prana as Prajnatman, and Ajatashatru’s instruction to Balaki.',
    hiSource: null,
  },
  {
    code: 'MAITR',
    slug: 'maitrayani-upanishad',
    title: 'Maitrayani Upanishad',
    transliteratedTitle: 'Maitrāyaṇīyopaniṣad',
    sanskritTitle: 'मैत्रायण्युपनिषद्',
    shortRef: 'Maitr. Up.',
    veda: 'Krishna Yajur Veda / Sama Veda (Maitrayani)',
    period: 'c. 400–200 BCE',
    displayOrder: 31,
    description:
      'Seven-Prapathaka Upanishad recounting King Brihadratha’s dialogue with Sage Shakayanya on impermanence, Bhutatman, six-limbed Yoga, and liberation through contemplative steadiness.',
    hiSource: null,
  },
];

// ── Shared Text Normalization Helpers ────────────────────────────────────────

function stripWikiMarkup(raw) {
  return String(raw || '')
    .replace(/\{\{Upanishad\}\}/gi, '')
    .replace(/\{\{टिप्पणी\|[\s\S]*?\}\}/g, '')
    .replace(/\[\[(?:File|Image|चित्र|Media):[^\]]+\]\]/gi, '')
    .replace(/\[\[वर्गः:?[^\]]+\]\]/g, '')
    .replace(/\[\[en[^\]]+\]\]/g, '')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/\[https?:\/\/\S+\]/g, '')
    .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[[^\]]+\]\]/g, '')
    .replace(/\{\|[^\n]*/g, '\n')
    .replace(/\|\+[^\n]*/g, '\n')
    .replace(/^\|\-[^\n]*/gm, '\n')
    .replace(/^\|\}/gm, '\n')
    .replace(/^\|\s*(?:style|class|align|width|valign|colspan)=[^|\n]*\|/gim, '\n')
    .replace(/<\/?(?:poem|span|center|br|div|small|blockquote|table|tr|td|th|p|big|b|i|u)[^>]*>/gi, '\n')
    .replace(/&nbsp;/gi, ' ')
    .replace(/'''+/g, '')
    .replace(/==\s*अधिकाध्ययनाय\s*==[\s\S]*$/m, '')
    .replace(/==\s*संबंधित कड़िया[ँꣳ]*\s*==[\s\S]*$/m, '')
    .replace(/==\s*बाहरी कडियाँ\s*==[\s\S]*$/m, '');
}

/**
 * Strips Vedic pitch/svara accents & archaic combining glyphs so IAST and Telugu script stay 100% pure.
 */
function stripVedicAccents(text) {
  return normalizeUnicodeNFC(
    String(text || '')
      .replace(/\{\\म्\+\}/g, 'ँ') // ASCII Wikisource Vedic anunasika artifact
      .replace(/\uA8F3/g, 'ं')     // Devanagari candrabindu virama 'ꣳ' -> anusvara
      .replace(/\u094A/g, 'ो')     // Wikisource variant short-O vowel sign ॊ -> ो
      .replace(/\u0946/g, 'े')     // Wikisource variant short-E vowel sign ॆ -> े
      .replace(/\u090E/g, 'ए')     // Wikisource short-E ऎ -> ए
      .replace(/\u0945/g, '')      // Devanagari candra-E ॅ -> empty
      .replace(/\u0949/g, 'ो')     // Devanagari candra-O ॉ -> ो
      .replace(/\u0931/g, 'र')     // Wikisource variant RRA ऱ -> र
      .replace(/\u093C/g, '')      // Combining nukta ़
      .replace(/[\u1CD0-\u1CFF\u0951-\u0954\uA8E0-\uA8F1\uA8F4-\uA8FF]/g, '')
      .replace(/[\u200C\u200D\u200B]/g, '')
      .replace(/[~`\\]/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim()
  );
}

function buildTransliterations(cleanSanskrit) {
  const accentFree = stripVedicAccents(cleanSanskrit)
    .replace(/[A-Za-z@#^*=+<>\[\]{}]/g, '')
    .trim();

  let transliteration = devanagariToIAST(accentFree).replace(/\s+/g, ' ').trim();
  let teluguScript = devanagariToTeluguScript(accentFree).replace(/\s+/g, ' ').trim();

  if (!transliteration || !validateIAST(transliteration).valid) {
    transliteration = transliteration
      .replace(/[^a-zA-Zāīūṛṝḷḹēōṃḥṅñṭḍṇśṣḻ0-9\s.,;:'"?!\-–—()|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (!teluguScript) {
    teluguScript = devanagariToTeluguScript(cleanSanskrit);
  }

  return { transliteration, teluguScript };
}

/**
 * Removes opening & closing Shanti Patha invocations and colophon headers/footers cleanly
 * so Chapter Mantras start on Mantra 1 and end on the final canonical Mantra.
 */
function stripInvocationsAndColophons(text) {
  const lines = String(text || '').split(/\r?\n/);
  const kept = [];
  let inShantiBlock = false;

  for (const rawLine of lines) {
    const s = rawLine.trim();
    if (!s) {
      if (inShantiBlock) inShantiBlock = false;
      kept.push('');
      continue;
    }
    if (/^:*(?:॥\s*)?(?:[\u0900-\u097F\s()-]{2,60}(?:उपनिष[द्त]|सामान्योपनिषत्)|अथ|श्रीः|शान्तिपाठः|प्रथमोऽध्यायः|द्वितीयोऽध्यायः|तृतीयोऽध्यायः|चतुर्थोऽध्यायः)\s*[।॥:\s]*$/i.test(s)) {
      continue;
    }
    if (/^(?:ऋग्वेद|शुक्लयजुर्वेद|कृष्णयजुर्वेद|सामवेद|अथर्ववेद)ीय[^\n]{0,35}(?:उपनिष[द्त]|शान्तिः)?\s*[।॥\s]*$/i.test(s)) continue;
    if (/^:*(?:ॐ\s*)?(?:॥\s*)?(?:अथ|इति)\s+[^\n]*(?:वल्ली|प्रश्नः|खण्डः|प्रपाठकः|अध्यायः|ब्राह्मणम्|ब्राह्मण्|उपनिष[द्त]|समाप्ता?)[^\n]*$/i.test(s)) continue;
    if (/^\|\|\s*(?:प्रथमो|द्वितीयो|तृतीयो|चतुर्थो|पञ्चमो|षष्ठो)ऽध्यायः\s*\|\|$/.test(s)) continue;
    if (/^(?:ॐ\s*तत्\s*सत्\s*॥?|ॐ\s*आप्यायन्त्विति\s*शान्तिः\s*॥?|कालाग्निरुद्रमैत्रेयी\s+सुबालक्षुरमन्त्रिका\s*।?)$/i.test(s)) continue;
    if (
      /^(?:ॐ\s*)?(?:सह\s*नाववतु|आप्यायन्तु ममाङ्गानि|भद्रं कर्णेभिः|वाङ्\s*मे मनसि|शं नो\s*मित्रः|यत्पदं मुनयो|सामवेदीय सामान्य|मैत्रायणी कौषितकी)/.test(
        s
      )
    ) {
      inShantiBlock = !/ॐ\s*शान्तिः/.test(s);
      continue;
    }
    if (inShantiBlock) {
      if (/ॐ\s*शान्तिः|शान्तिः\s*॥/.test(s)) inShantiBlock = false;
      continue;
    }
    if (/^(?:॥\s*)?ॐ\s*(?:शान्तिः\s*){1,3}[॥।]*(?:\s*॥\s*[०-९\d]+\s*॥)?$/.test(s)) {
      continue;
    }
    if (/^(?:\|\|\s*|॥\s*)?ॐ\s*ब्रह्मणे\s*नमः\s*॥?$/.test(s)) continue;
    kept.push(rawLine);
  }
  return kept.join('\n');
}

function splitByMantraNumerals(sectionText) {
  const cleaned = stripInvocationsAndColophons(stripWikiMarkup(sectionText));
  const lines = cleaned.split(/\r?\n/);

  const units = [];
  let buf = [];
  const endMarkerRe = /(?:॥|\|\||।।)\s*(?:[A-Za-z\u0900-\u097F.]+\s*)?(?:[०-९\d]+[.,])*[०-९\d]+\s*(?:॥|\|\||।।)\s*$/;

  const flush = (mantraNumHint = null) => {
    const raw = buf.join('\n').trim();
    buf = [];
    if (!raw || raw.length < 12) return;
    if (/^[॥|\s]*(?:ॐ\s*(?:शान्तिः\s*)+[॥।]*|(?:अथ|इति)\s+[^।॥\n]+)[॥|\s]*$/.test(raw)) return;
    const stripped = stripVedicAccents(raw);
    if (!validateDevanagariPurity(stripped).valid) return;
    const matchNum = raw.match(/(?:[०-९\d]+)(?=\s*(?:॥|\|\||।।)\s*$)/);
    const parsedNum = mantraNumHint || (matchNum ? parseInt(indicDigitsToAscii(matchNum[0]), 10) : units.length + 1);
    units.push({
      mantraNumber: parsedNum,
      sanskritText: stripped,
      rawSourceText: raw,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (buf.length > 0 && endMarkerRe.test(buf[buf.length - 1])) flush();
      continue;
    }
    if (/^(?:ॐ|हरिः\s*ओम्\s*।?|==.*==)$/.test(line)) continue;
    if (/^॥\s*(?:शान्तिपाठः|प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ|सप्तम|अष्टम|नवम|दशम|एकादश|द्वादश|त्रयोदश)[^॥]*॥$/.test(line)) continue;

    // Strip section prefix tags e.g. `2.1 ॥ प्रथमः खण्डः ॥` or `॥ 3.1 प्रथमः खण्डः ॥`
    let workLine = line
      .replace(/^(?:\d+\.\d+\s*)?॥\s*(?:\d+\.\d+\s*)?(?:प्रथमः|द्वितीयः|तृतीयः|चतुर्थः|पञ्चमः|षष्ठः|सप्तमः|अष्टमः|नवमः|दशमः)?\s*खण्डः\s*॥\s*/, '')
      .trim();
    if (!workLine) continue;

    const parts = workLine.split(/(?<=(?:॥|\|\||।।)\s*(?:[०-९\d]+[.,])*[०-९\d]+\s*(?:॥|\|\||।।))\s+/);
    for (const part of parts) {
      if (!part) continue;
      buf.push(part);
      if (endMarkerRe.test(part)) flush();
    }
  }
  if (buf.length > 0) flush();
  return units;
}

// ── Per-Upanishad Sanskrit Parsers ───────────────────────────────────────────

function parseKenaSa(pages) {
  const txt = stripWikiMarkup(pages[0].wikitext || '');
  const parts = txt.split(/==\s*([^=\n]+)\s*==/);
  const chapters = [];
  let cNum = 0;
  for (let i = 1; i < parts.length; i += 2) {
    const header = parts[i].trim();
    const body = parts[i + 1] || '';
    if (!/खण्डः/.test(header)) continue;
    cNum += 1;
    chapters.push({
      chapterNumber: cNum,
      title: `Khanda ${cNum}`,
      transliteratedTitle: `Khaṇḍa ${cNum}`,
      sanskritTitle: header.replace(/[॥|]/g, '').trim(),
      mantras: splitByMantraNumerals(body),
    });
  }
  return chapters;
}

function parseKathaSa(pages) {
  const valliMeta = [
    { a: 1, v: 1, name: 'Adhyaya 1, Valli 1', sa: 'प्रथमाध्याये प्रथमा वल्ली' },
    { a: 1, v: 2, name: 'Adhyaya 1, Valli 2', sa: 'प्रथमाध्याये द्वितीया वल्ली' },
    { a: 1, v: 3, name: 'Adhyaya 1, Valli 3', sa: 'प्रथमाध्याये तृतीया वल्ली' },
    { a: 2, v: 1, name: 'Adhyaya 2, Valli 1', sa: 'द्वितीयाध्याये प्रथमा वल्ली' },
    { a: 2, v: 2, name: 'Adhyaya 2, Valli 2', sa: 'द्वितीयाध्याये द्वितीया वल्ली' },
    { a: 2, v: 3, name: 'Adhyaya 2, Valli 3', sa: 'द्वितीयाध्याये तृतीया वल्ली' },
  ];
  const chapters = [];
  for (let i = 0; i < 6; i++) {
    let raw = pages[i].wikitext || '';
    if (i === 0) {
      raw = raw.replace('पुत्र आस ॥', 'पुत्र आस ॥ १ ॥').replace(/ददत् ॥ ३\s*\n/g, 'ददत् ॥ ३ ॥\n');
    }
    const meta = valliMeta[i];
    chapters.push({
      chapterNumber: i + 1,
      title: meta.name,
      transliteratedTitle: `Adhyāya ${meta.a} — Vallī ${meta.v}`,
      sanskritTitle: meta.sa,
      mantras: splitByMantraNumerals(raw),
    });
  }
  return chapters;
}

function parsePrashnaSa(pages) {
  const saNames = ['प्रथमः प्रश्नः', 'द्वितीयः प्रश्नः', 'तृतीयः प्रश्नः', 'चतुर्थः प्रश्नः', 'पञ्चमः प्रश्नः', 'षष्ठः प्रश्नः'];
  const chapters = [];
  for (let i = 0; i < 6; i++) {
    const raw = (pages[i].wikitext || '').replace(/^\[\[प्रश्नोपनिषत्[^\]]*\]\]\s*$/gm, '');
    chapters.push({
      chapterNumber: i + 1,
      title: `Prashna ${i + 1}`,
      transliteratedTitle: `Praśna ${i + 1}`,
      sanskritTitle: saNames[i],
      mantras: splitByMantraNumerals(raw),
    });
  }
  return chapters;
}

function parseMundakaSa(pages) {
  const raw = stripWikiMarkup(pages[0].wikitext || '');
  // Handles both "प्रथममुण्डके" and "द्वितीय मुण्डके" / "तृतीय मुण्डके"
  const parts = raw.split(/(॥\s*(?:प्रथम|द्वितीय|तृतीय)\s*मुण्डके\s+(?:प्रथमः|द्वितीयः)\s+खण्डः\s*॥)/);
  const chapters = [];
  for (let i = 1; i < parts.length; i += 2) {
    const header = parts[i].replace(/[॥|]/g, '').trim();
    const body = parts[i + 1] || '';
    const cNum = chapters.length + 1;
    const mundaka = Math.ceil(cNum / 2);
    const khanda = cNum % 2 === 1 ? 1 : 2;
    chapters.push({
      chapterNumber: cNum,
      title: `Mundaka ${mundaka}, Khanda ${khanda}`,
      transliteratedTitle: `Muṇḍaka ${mundaka} — Khaṇḍa ${khanda}`,
      sanskritTitle: header,
      mantras: splitByMantraNumerals(body),
    });
  }
  return chapters;
}

function parseMandukyaSa(pages) {
  const raw = (pages[0].wikitext || '').replace(/हरिः\s*ओम्\s*।/g, '');
  return [
    {
      chapterNumber: 1,
      title: 'Mandukya Upanishad',
      transliteratedTitle: 'Māṇḍūkyopaniṣad',
      sanskritTitle: 'माण्डूक्योपनिषत्',
      mantras: splitByMantraNumerals(raw),
    },
  ];
}

function parseTaittiriyaSa(pages) {
  const valliInfo = [
    { vIdx: 1, title: 'Shiksha Valli', translit: 'Śikṣā Vallī', sa: 'शिक्षावल्ली', hasBhashya: false },
    { vIdx: 2, title: 'Brahmananda Valli', translit: 'Brahmānanda Vallī', sa: 'ब्रह्मानन्दवल्ली', hasBhashya: true },
    { vIdx: 3, title: 'Bhrigu Valli', translit: 'Bhṛgu Vallī', sa: 'भृगुवल्ली', hasBhashya: true },
  ];

  const chapters = [];
  let globalChapter = 0;

  for (let p = 0; p < 3; p++) {
    const meta = valliInfo[p];
    const clean = stripWikiMarkup(pages[p].wikitext || '');
    // Covers Wikisource variants `ऽनुवाकः`, `ऽवाकः` (Brahmananda 2), `ऽनुवकः` (Bhrigu 6 & 10)
    const parts = clean.split(/==\s*(?:॥)?\s*([^=\n]*?(?:नुवा?कः|वाकः)[^=\n]*?)\s*(?:॥)?\s*==/);
    let anuvaka = 0;

    for (let i = 1; i < parts.length; i += 2) {
      const header = parts[i].replace(/[॥|]/g, '').trim();
      const body = (parts[i + 1] || '').trim();
      if (!body) continue;

      anuvaka += 1;
      globalChapter += 1;

      if (!meta.hasBhashya) {
        let mantras = [];
        if (anuvaka === 1 || anuvaka === 12) {
          // Shiksha Anuvaka 1 & 12 ARE the mantra itself ("शं नो मित्रः...") — parse without stripping Shanti Patha!
          const text = stripVedicAccents(stripWikiMarkup(body));
          if (text.length > 20) mantras.push({ mantraNumber: 1, sanskritText: text, rawSourceText: body });
        } else {
          mantras = splitByMantraNumerals(body);
        }
        chapters.push({
          chapterNumber: globalChapter,
          title: `${meta.title} — Anuvaka ${anuvaka}`,
          transliteratedTitle: `${meta.translit} — Anuvāka ${anuvaka}`,
          sanskritTitle: `${meta.sa} — ${header}`,
          mantras,
        });
      } else {
        const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const shrutiLines = [];
        const bhashyaLines = [];
        let seenFirstEnd = false;
        for (const l of lines) {
          if (!seenFirstEnd) {
            shrutiLines.push(l);
            if (/॥\s*[०-९\d]+\s*॥/.test(l)) {
              seenFirstEnd = !(p === 2 && anuvaka === 10 && !/॥\s*६\s*॥/.test(l));
            }
          } else {
            bhashyaLines.push(l);
          }
        }
        const mantras = splitByMantraNumerals(shrutiLines.join('\n'));
        const bhashyaText = stripVedicAccents(stripInvocationsAndColophons(bhashyaLines.join('\n\n')));
        if (mantras.length > 0 && bhashyaText.length > 40) {
          mantras[0].bhashyaSa = bhashyaText;
        }
        chapters.push({
          chapterNumber: globalChapter,
          title: `${meta.title} — Anuvaka ${anuvaka}`,
          transliteratedTitle: `${meta.translit} — Anuvāka ${anuvaka}`,
          sanskritTitle: `${meta.sa} — ${header}`,
          mantras,
        });
      }
    }
  }
  return chapters;
}

function parseAitareyaSa(pages) {
  const txt = stripWikiMarkup(pages[0].wikitext || '');
  const parts = txt.split(/(॥\s*अथ\s+ऐतर[^॥]+॥)/);
  const meta = [
    { a: 1, k: 1 },
    { a: 1, k: 2 },
    { a: 1, k: 3 },
    { a: 2, k: 1 },
    { a: 3, k: 1 },
  ];
  const chapters = [];
  for (let i = 1; i < parts.length; i += 2) {
    const header = parts[i].replace(/[॥|]/g, '').trim();
    const body = parts[i + 1] || '';
    const idx = chapters.length;
    const m = meta[idx] || { a: idx + 1, k: 1 };
    chapters.push({
      chapterNumber: idx + 1,
      title: m.a === 1 ? `Adhyaya ${m.a}, Khanda ${m.k}` : `Adhyaya ${m.a}`,
      transliteratedTitle: m.a === 1 ? `Adhyāya ${m.a} — Khaṇḍa ${m.k}` : `Adhyāya ${m.a}`,
      sanskritTitle: header.replace(/^अथ\s+ऐतरे?योपनिषदि\s+/, ''),
      mantras: splitByMantraNumerals(body),
    });
  }
  return chapters;
}

function parseChandogyaSa(pages) {
  const saNames = ['प्रथमोऽध्यायः', 'द्वितीयोऽध्यायः', 'तृतीयोऽध्यायः', 'चतुर्थोऽध्यायः', 'पञ्चमोऽध्यायः', 'षष्ठोऽध्यायः', 'सप्तमोऽध्यायः', 'अष्टमोऽध्यायः'];
  const chapters = [];
  for (let i = 0; i < 8; i++) {
    let raw = pages[i].wikitext || '';
    raw = raw.replace(/^==\s*॥\s*छान्दोग्योपनिषद्\s*॥\s*==[\s\S]*?(?====|अनुक्रमणिका)/m, '');
    raw = raw.replace(/^अनुक्रमणिका[\s\S]*?(?=<poem>|ॐ\s+आप्यायन्तु|===)/m, '');
    chapters.push({
      chapterNumber: i + 1,
      title: `Adhyaya ${i + 1}`,
      transliteratedTitle: `Adhyāya ${i + 1}`,
      sanskritTitle: saNames[i],
      mantras: splitByMantraNumerals(raw),
    });
  }
  return chapters;
}

function parseBrihadaranyakaSa(pages) {
  const saNames = ['प्रथमोऽध्यायः', 'द्वितीयोऽध्यायः', 'तृतीयोऽध्यायः', 'चतुर्थोऽध्यायः', 'पञ्चमोऽध्यायः', 'षष्ठोऽध्यायः'];
  const combinedApparatusLines = [];
  for (let p = 0; p < 4; p++) {
    const lines = (pages[p].wikitext || '').split(/\r?\n/);
    for (const l of lines) {
      if (p === 3 && /^ch6\s*=\s*hbM\s*14\.9/i.test(l.trim())) break;
      combinedApparatusLines.push(l);
    }
  }

  const adhyayaBuckets = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  let curAdh = 1;
  let curKandika = [];

  const isApparatusLine = (s) => {
    if (!s) return true;
    if (/^(?:\{\{Upanishad\}\}|<poem>|<\/poem>|॥बृहदारण्यकोपनिषत्॥|==संबंधित|==बाहरी|#\[\[|\[\[वर्गः)/.test(s)) return true;
    if (/^(?:ch\d+\s*=|chM\d+|br\d+|pM\w+|pk\d+|K\s+|k\.\s*om\.|k\s*[a-zA-Z]|pro\s+)/.test(s)) return true;
    if (/^[a-zA-Z0-9\s.,;=+\-/`'"()!?~\\]+$/.test(s)) return true;
    return false;
  };

  const flushKandika = () => {
    const raw = curKandika.join(' ').replace(/\s+/g, ' ').trim();
    curKandika = [];
    if (!raw) return;
    const sans = stripVedicAccents(raw)
      .replace(/[A-Za-z0-9\\`]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (sans.length >= 12 && validateDevanagariPurity(sans).valid) {
      adhyayaBuckets[curAdh].push({
        mantraNumber: adhyayaBuckets[curAdh].length + 1,
        sanskritText: sans,
        rawSourceText: raw,
      });
    }
  };

  for (const rawLine of combinedApparatusLines) {
    const line = rawLine.replace(/<br\s*\/?>/gi, '').trim();
    if (!line) continue;
    if (/^ch2\s*=\s*hbM\s*14\.5/i.test(line)) { flushKandika(); curAdh = 2; continue; }
    if (/^ch3\s*=\s*hbM\s*14\.6/i.test(line)) { flushKandika(); curAdh = 3; continue; }
    if (/^ch4(?:\s*=\s*hbM\s*14\.7)?$/i.test(line) && curAdh === 3) { flushKandika(); curAdh = 4; continue; }
    if (/^ch5\s*=\s*hbM\s*14\.8/i.test(line)) { flushKandika(); curAdh = 5; continue; }
    if (/^p[Mk]/.test(line)) { flushKandika(); continue; }
    if (isApparatusLine(line)) continue;
    curKandika.push(line);
  }
  flushKandika();

  const p6Raw = (pages[5].wikitext || '')
    .replace(/^\[\[बृहदारण्यक उपनिषद्[^\]]*\]\]\s*$/gm, '')
    .replace(/^\s*(?:प्रथमं|द्वितीयं|तृतीयं|चतुर्थं|पञ्चमं)\s+ब्राह्मण[^\n]*$/gm, '');
  const adh6Mantras = splitByMantraNumerals(p6Raw);

  const chapters = [];
  for (let a = 1; a <= 5; a++) {
    chapters.push({
      chapterNumber: a,
      title: `Adhyaya ${a}`,
      transliteratedTitle: `Adhyāya ${a}`,
      sanskritTitle: saNames[a - 1],
      mantras: adhyayaBuckets[a],
    });
  }
  chapters.push({
    chapterNumber: 6,
    title: 'Adhyaya 6',
    transliteratedTitle: 'Adhyāya 6',
    sanskritTitle: saNames[5],
    mantras: adh6Mantras,
  });
  return chapters;
}

function parseShvetashvataraSa(pages) {
  const saNames = ['प्रथमोऽध्यायः', 'द्वितीयोऽध्यायः', 'तृतीयोऽध्यायः', 'चतुर्थोऽध्यायः', 'पञ्चमोऽध्यायः', 'षष्ठोऽध्यायः'];
  const chapters = [];
  for (let i = 0; i < 6; i++) {
    chapters.push({
      chapterNumber: i + 1,
      title: `Adhyaya ${i + 1}`,
      transliteratedTitle: `Adhyāya ${i + 1}`,
      sanskritTitle: saNames[i],
      mantras: splitByMantraNumerals(pages[i].wikitext || ''),
    });
  }
  return chapters;
}

function parseKaushitakiSa(pages) {
  // Split cleanly at the 4 canonical Adhyaya openings regardless of Wikisource omission of Adhyaya 2/4 headers
  const raw = stripInvocationsAndColophons(stripWikiMarkup(pages[0].wikitext || ''));
  const marker1 = raw.indexOf('चित्रो ह वै');
  const marker2 = raw.indexOf('प्राणो ब्रह्मेति ह स्माह कौषीतकि');
  const marker3 = raw.indexOf('प्रतर्दनो ह दैवोदासि');
  const marker4 = raw.indexOf('अथ गार्ग्यो ह वै बालाकि');

  if (marker1 >= 0 && marker2 > marker1 && marker3 > marker2 && marker4 > marker3) {
    const slices = [
      { n: 1, sa: 'प्रथमोऽध्यायः', text: raw.slice(marker1, marker2) },
      { n: 2, sa: 'द्वितीयोऽध्यायः', text: raw.slice(marker2, marker3) },
      { n: 3, sa: 'तृतीयोऽध्यायः', text: raw.slice(marker3, marker4) },
      { n: 4, sa: 'चतुर्थोऽध्यायः', text: raw.slice(marker4) },
    ];
    return slices.map((s) => ({
      chapterNumber: s.n,
      title: `Adhyaya ${s.n}`,
      transliteratedTitle: `Adhyāya ${s.n}`,
      sanskritTitle: s.sa,
      mantras: splitByMantraNumerals(s.text),
    }));
  }

  return [
    {
      chapterNumber: 1,
      title: 'Adhyaya 1',
      transliteratedTitle: 'Adhyāya 1',
      sanskritTitle: 'कौषीतकिब्राह्मणोपनिषत्',
      mantras: splitByMantraNumerals(raw),
    },
  ];
}

function parseMaitrayaniSa(pages) {
  const rawAll = pages[0].wikitext || '';
  const lines = rawAll.split(/\r?\n/);
  let startIdx = 36;
  const secondEnd = lines.findIndex((l, idx) => idx > 20 && /इति मैत्रायण्युपनिषत्समाप्ता/.test(l));
  if (secondEnd >= 0 && secondEnd < 60) startIdx = secondEnd + 1;

  // Split Prapathakas BEFORE stripping colophons so `इति प्रथमः प्रपाठकः` & `इति द्वितीयः प्रपाठकः` stay intact
  const copy3 = stripWikiMarkup(lines.slice(startIdx).join('\n'));
  const prapathakas = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  const saNames = ['प्रथमः प्रपाठकः', 'द्वितीयः प्रपाठकः', 'तृतीयः प्रपाठकः', 'चतुर्थः प्रपाठकः', 'पञ्चमः प्रपाठकः', 'षष्ठः प्रपाठकः', 'सप्तमः प्रपाठकः'];

  let curPrap = 1;
  let buf = [];
  const flushUnit = (explicitNum = null) => {
    const raw = stripInvocationsAndColophons(buf.join('\n')).trim();
    buf = [];
    if (!raw || raw.length < 15) return;
    if (/^(?:मैत्रायणी कौषितकी|ॐ आप्यायन्तु|वैराग्योत्थभक्तियुक्त)/.test(raw)) return;
    const clean = stripVedicAccents(raw);
    if (!validateDevanagariPurity(clean).valid) return;
    prapathakas[curPrap].push({
      mantraNumber: explicitNum || prapathakas[curPrap].length + 1,
      sanskritText: clean,
      rawSourceText: raw,
    });
  };

  for (const rawLine of copy3.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/इति मैत्रायण्युपनिषत्समाप्ता/.test(line)) { flushUnit(); break; }
    if (/इति प्रथमः प्रपाठकः/.test(line)) { flushUnit(); curPrap = 2; continue; }
    if (/इति द्वितीयः प्रपाठकः/.test(line)) {
      const beforeCol = line.replace(/इति द्वितीयः प्रपाठकः[\s\S]*$/, '').trim();
      if (beforeCol) buf.push(beforeCol);
      flushUnit();
      curPrap = 3;
      continue;
    }
    if (/तृतीयः प्रपाठकः/.test(line)) {
      const beforeCol = line.replace(/तृतीयः प्रपाठकः[\s\S]*$/, '').trim();
      if (beforeCol) buf.push(beforeCol);
      flushUnit();
      curPrap = 4;
      continue;
    }
    if (/चतुर्थः प्रपाठकः/.test(line)) {
      const beforeCol = line.replace(/चतुर्थः प्रपाठकः[\s\S]*$/, '').trim();
      if (beforeCol) buf.push(beforeCol);
      flushUnit();
      curPrap = 5;
      continue;
    }
    if (/इति पञ्चमः प्रपाठकः/.test(line)) {
      const beforeCol = line.replace(/इति पञ्चमः प्रपाठकः[\s\S]*$/, '').trim();
      if (beforeCol) buf.push(beforeCol);
      flushUnit();
      curPrap = 6;
      continue;
    }
    if (/इति षष्ठः प्रपाठकः/.test(line)) {
      const beforeCol = line.replace(/इति षष्ठः प्रपाठकः[\s\S]*$/, '').trim();
      if (beforeCol) buf.push(beforeCol);
      flushUnit();
      curPrap = 7;
      continue;
    }
    if (/^(?:अथ प्रपाठक\s*[६6]|7\s*प्रपाठक\s*७)\s*।?/.test(line)) {
      const stripped = line.replace(/^(?:अथ प्रपाठक\s*[६6]|7\s*प्रपाठक\s*७)\s*।?\s*/, '').trim();
      if (!stripped) continue;
      buf.push(stripped);
      if (/॥\s*\d+\.\d+\s*॥$/.test(stripped)) flushUnit();
      continue;
    }

    if (/^(?:मैत्रायणी कौषितकी|सामवेदीय सामान्य|वैराग्योत्थभक्ति|ॐ आप्यायन्तु|ॐ शान्तिः|॥?\s*अथ\s+मैत्रायण्युपनिषत्)/.test(line)) continue;

    buf.push(line);
    const mMatch = line.match(/॥\s*(?:[०-९\d]+\.)?([०-९\d]+)\s*॥\s*$/);
    if (mMatch) {
      flushUnit(parseInt(indicDigitsToAscii(mMatch[1]), 10));
    }
  }
  flushUnit();

  if (prapathakas[1].length <= 2) {
    const rawP1 = lines.slice(50, 66).map((x) => x.trim()).filter((x) => x && !/प्रपाठक|शान्ति|कौषितकी|सामवेदीय/.test(x));
    const rebuilt = [];
    let pbuf = [];
    for (const l of rawP1) {
      pbuf.push(l);
      if (/॥\s*(?:[०-९\d]+\.)?[०-९\d]+\s*॥\s*$/.test(l) || pbuf.join(' ').length > 220) {
        const t = stripVedicAccents(pbuf.join('\n'));
        if (t.length >= 20) rebuilt.push({ mantraNumber: rebuilt.length + 1, sanskritText: t, rawSourceText: pbuf.join('\n') });
        pbuf = [];
      }
    }
    if (pbuf.length > 0) {
      const t = stripVedicAccents(pbuf.join('\n'));
      if (t.length >= 20) rebuilt.push({ mantraNumber: rebuilt.length + 1, sanskritText: t, rawSourceText: pbuf.join('\n') });
    }
    if (rebuilt.length > prapathakas[1].length) prapathakas[1] = rebuilt;
  }

  return Array.from({ length: 7 }, (_, i) => ({
    chapterNumber: i + 1,
    title: `Prapathaka ${i + 1}`,
    transliteratedTitle: `Prapāṭhaka ${i + 1}`,
    sanskritTitle: saNames[i],
    mantras: prapathakas[i + 1],
  }));
}

function parseSanskritUpanishad(slug, cacheDir = DEFAULT_CACHE_DIR) {
  const filePath = path.join(cacheDir, 'sa', `${slug}.json`);
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const pages = data.pages || (Array.isArray(data) ? data : [data]);

  switch (slug) {
    case 'kena-upanishad': return parseKenaSa(pages);
    case 'katha-upanishad': return parseKathaSa(pages);
    case 'prashna-upanishad': return parsePrashnaSa(pages);
    case 'mundaka-upanishad': return parseMundakaSa(pages);
    case 'mandukya-upanishad': return parseMandukyaSa(pages);
    case 'taittiriya-upanishad': return parseTaittiriyaSa(pages);
    case 'aitareya-upanishad': return parseAitareyaSa(pages);
    case 'chandogya-upanishad': return parseChandogyaSa(pages);
    case 'brihadaranyaka-upanishad': return parseBrihadaranyakaSa(pages);
    case 'shvetashvatara-upanishad': return parseShvetashvataraSa(pages);
    case 'kaushitaki-upanishad': return parseKaushitakiSa(pages);
    case 'maitrayani-upanishad': return parseMaitrayaniSa(pages);
    default: throw new Error(`Unsupported Upanishad slug: ${slug}`);
  }
}

// ── English Hume 1921 Parser ─────────────────────────────────────────────────

// Exact verified 0-based line indices of the 13 translations in cache/upanishads/en_hume_1921.txt
const HUME_SLICES = [
  { code: 'BRIH', start: 4396, end: 10614 },
  { code: 'CHAN', start: 10614, end: 16326 },
  { code: 'TAIT', start: 16326, end: 17620 },
  { code: 'AITA', start: 17620, end: 18082 },
  { code: 'KAUSH', start: 18082, end: 20168 },
  { code: 'KENA', start: 20168, end: 20550 },
  { code: 'KATHA', start: 20550, end: 22150 },
  { code: 'ISA', start: 22150, end: 22350 },
  { code: 'MUND', start: 22350, end: 23186 },
  { code: 'PRAS', start: 23186, end: 23952 },
  { code: 'MAND', start: 23952, end: 24130 },
  { code: 'SHVET', start: 24130, end: 25445 },
  { code: 'MAITR', start: 25445, end: 28351 },
];

let cachedHumeSections = null;

function cleanHumeLines(rawLines) {
  const cleaned = [];
  for (let i = 0; i < rawLines.length; i++) {
    const s = rawLines[i].trim();
    if (!s) {
      cleaned.push('');
      continue;
    }
    if (/^\d{2,3}\s*$/.test(s)) continue;
    if (/^(?:\[[\d.\s~a-zA-Z-]*\]\s*)?(?:BRIHAD-ARANYAKA|CHANDOGYA|TAITTIRIYA|AITAREYA|KAUSHITAKI|KENA|KATHA|ISA|MUNDAKA|PRASNA|MANDUKYA|SVETASVATARA|MAITRI)\s+UPANISHAD(?:\s*\[[\d.\s~a-zA-Z-]*\])?\s*$/i.test(s)) continue;
    if (/^[1-9]\s+(?:Reading|Compare|Cf\.|Lit\.|Or,\s|See\s+(?:Brih|Chand|Katha|Isa|Mund|Svet|RV|AV|Tait|Mait)|i\. ?e\.)/i.test(s)) continue;
    cleaned.push(s);
  }

  const paragraphs = [];
  let buf = '';
  for (const line of cleaned) {
    if (!line) {
      if (buf) paragraphs.push(buf.trim());
      buf = '';
      continue;
    }
    if (!buf) {
      buf = line;
    } else if (/[¬-]$/.test(buf) && !/\s-$/.test(buf)) {
      buf = buf.replace(/[¬-]$/, '') + line;
    } else {
      buf += ' ' + line;
    }
  }
  if (buf) paragraphs.push(buf.trim());

  return paragraphs
    .map((p) => p.replace(/¬/g, '').replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 16);
}

function loadAllHumeUpanishads(cacheDir = DEFAULT_CACHE_DIR) {
  if (cachedHumeSections) return cachedHumeSections;
  const filePath = path.join(cacheDir, 'en_hume_1921.txt');
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

  const map = {};
  for (const s of HUME_SLICES) {
    map[s.code] = cleanHumeLines(lines.slice(s.start, s.end));
  }
  cachedHumeSections = map;
  return map;
}

// ── Hindi Pre-1929 DLI Parser ────────────────────────────────────────────────

function cleanHiLine(raw) {
  return normalizeUnicodeNFC(String(raw || ''))
    .replace(/[\uFFFD\u0000-\u001F]+/g, ' ')
    .replace(/[|_~=<>@#$%^&*+[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCleanHindiProse(str) {
  if (!str || str.length < 22) return false;
  const deva = (str.match(/[\u0900-\u097F]/g) || []).length;
  const noise = (str.match(/[A-Za-z0-9\\/`]/g) || []).length;
  if (deva < 16 || deva < noise * 3) return false;
  if (/\.{4,}|मूल्य|आर्ष-?ग्रन्थावली|प्रन्थावली|मैनेजर|लाहौर|रुपये|पुस्तक का|निवासी|आर्य्य?भाष्ये\s*\d*$/.test(str)) return false;
  return true;
}

const HINDI_GRAMMAR_RE = /(?:^|\s)(?:है|हैं|था|थी|थे|होंगे|को|के|की|में|से|पर|और|जो|वह|यह|कि|इस|उस|कहा|कहते|करता|करते|होता|होती|होते|नहीं|अपने)(?:\s|[।,]|$)/;

function parseAryamuniHindiUnits(cacheDir, startLine, endLine) {
  const fullPath = path.join(cacheDir, 'hi', 'hi_aryamuni_1922.txt');
  if (!fs.existsSync(fullPath)) return [];
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/).slice(startLine - 1, endLine);

  const units = [];
  let buf = '';
  let capturing = false;

  const flush = () => {
    const t = buf.replace(/\s+/g, ' ').trim();
    buf = '';
    if (isCleanHindiProse(t) && HINDI_GRAMMAR_RE.test(t)) units.push(t);
  };

  for (const raw of lines) {
    const s = cleanHiLine(raw);
    if (!s) {
      if (capturing && buf.length > 60) flush();
      continue;
    }
    if (/^(?:भाष्य|पदा०|अर्थ)[-—:–\s]/.test(s)) {
      if (buf) flush();
      capturing = true;
      buf = s.replace(/^(?:भाष्य|पदा०|अर्थ)[-—:–\s]+/, '');
      continue;
    }
    if (/^(?:पद०|सं०)[-—:–\s]/.test(s) || /(?:उपनिष[द्त]|वल्ली|खण्डः|प्रश्नः|अनुवाकः)\s*\d+$/.test(s)) {
      if (buf) flush();
      capturing = false;
      continue;
    }
    if (capturing) {
      buf += (buf ? ' ' : '') + s;
      if (buf.length >= 340 && /[।॥]$/.test(s)) flush();
    }
  }
  flush();
  return units;
}

function parseRajaramHindiUnits(cacheDir, hiCfg) {
  const fullPath = path.join(cacheDir, 'hi', hiCfg.file);
  if (!fs.existsSync(fullPath)) return [];
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);

  const startIdx = hiCfg.startLine ? hiCfg.startLine - 1 : Math.floor(lines.length * (hiCfg.startFrac || 0));
  const endIdx = hiCfg.endLine ? hiCfg.endLine : Math.floor(lines.length * (hiCfg.endFrac || 1));

  const slice = lines.slice(startIdx, endIdx);
  const units = [];
  let buf = '';

  const flush = () => {
    const t = buf.replace(/\s+/g, ' ').trim();
    buf = '';
    if (isCleanHindiProse(t) && HINDI_GRAMMAR_RE.test(t) && !/^(?:अध्याय|अनुवाक|खण्ड|प्रपाठक|पहला अध्याय)/.test(t)) {
      units.push(t);
    }
  };

  for (const raw of slice) {
    const s = cleanHiLine(raw);
    if (!s) {
      if (buf.length >= 45) flush();
      continue;
    }
    if (!isCleanHindiProse(s) && s.length < 28) continue;
    buf += (buf ? ' ' : '') + s;
    if (/॥\s*[०-९\d]+\s*॥$/.test(s) || (buf.length >= 260 && /[।॥]$/.test(s))) {
      flush();
    }
  }
  flush();
  return units;
}

function loadHindiUpanishadUnits(config, cacheDir = DEFAULT_CACHE_DIR) {
  if (!config.hiSource) return [];
  if (config.hiSource.type === 'aryamuni') {
    return parseAryamuniHindiUnits(cacheDir, config.hiSource.startLine, config.hiSource.endLine);
  }
  if (config.hiSource.type === 'rajaram') {
    return parseRajaramHindiUnits(cacheDir, config.hiSource);
  }
  return [];
}

/**
 * Loads full parsed package (Chapters -> Mantras + Sanskrit/IAST/TeluguScript + EN + HI + Bhashya SA)
 * for one Principal Upanishad config.
 */
function parsePrincipalUpanishad(config, cacheDir = DEFAULT_CACHE_DIR) {
  const chapters = parseSanskritUpanishad(config.slug, cacheDir);
  const humeMap = loadAllHumeUpanishads(cacheDir);
  const enUnits = humeMap[config.code] || [];
  const hiUnits = loadHindiUpanishadUnits(config, cacheDir);

  const passageDocs = [];
  for (const ch of chapters) {
    const cc = String(ch.chapterNumber).padStart(2, '0');
    ch.canonicalChapterCode = `UP.${config.code}.${cc}`;
    let pSeq = 0;
    for (const m of ch.mantras) {
      pSeq += 1;
      const { transliteration, teluguScript } = buildTransliterations(m.sanskritText);
      const vv = String(pSeq).padStart(3, '0');
      const canonicalVerseId = `UP.${config.code}.${cc}.${vv}`;
      const doc = {
        chapterNumber: ch.chapterNumber,
        passageNumber: pSeq,
        canonicalVerseId,
        displayReference: chapters.length === 1 ? `${config.shortRef} ${pSeq}` : `${config.shortRef} ${ch.chapterNumber}.${pSeq}`,
        sanskritText: m.sanskritText,
        transliteration,
        teluguScript,
        rawSourceText: m.rawSourceText,
        bhashyaSa: m.bhashyaSa || null,
      };
      m._doc = doc;
      passageDocs.push(doc);
    }
  }

  const enSlices = buildSpanSlices(passageDocs, enUnits, { maxPerSpan: 5, separator: ' ' });
  const hiSlices = hiUnits.length > 0 ? buildSpanSlices(passageDocs, hiUnits, { maxPerSpan: 6, separator: ' ' }) : [];

  return {
    config,
    chapters,
    passageDocs,
    enUnitsCount: enUnits.length,
    enSlices,
    hiUnitsCount: hiUnits.length,
    hiSlices,
  };
}

module.exports = {
  UPANISHAD_CONFIGS,
  DEFAULT_CACHE_DIR,
  stripWikiMarkup,
  stripInvocationsAndColophons,
  splitByMantraNumerals,
  stripVedicAccents,
  buildTransliterations,
  parseSanskritUpanishad,
  loadAllHumeUpanishads,
  loadHindiUpanishadUnits,
  parsePrincipalUpanishad,
};
