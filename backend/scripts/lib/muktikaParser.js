const fs = require('fs');
const path = require('path');
const { validateDevanagariPurity } = require('../../src/utils/sanskritValidator');
const { buildSpanSlices } = require('./mahabharataParser');
const {
  stripWikiMarkup,
  stripInvocationsAndColophons,
  splitByMantraNumerals,
  stripVedicAccents,
  buildTransliterations,
} = require('./upanishadParser');

const MUKTIKA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/upanishads/muktika');

const NARA_30_SLICES = [
  { code: 'MUKTI', start: 576, end: 1121 },
  { code: 'SARVS', start: 1121, end: 1388 },
  { code: 'NIRAL', start: 1388, end: 1694 },
  { code: 'MAITY', start: 1694, end: 1990 },
  { code: 'KAIV', start: 1990, end: 2116 },
  { code: 'BRHBD', start: 2116, end: 2210 },
  { code: 'ATMAB', start: 2210, end: 2358 },
  { code: 'SKAND', start: 2358, end: 2437 },
  { code: 'PAING', start: 2437, end: 2949 },
  { code: 'ADHYT', start: 2949, end: 3208 },
  { code: 'SUBAL', start: 3208, end: 4040 },
  { code: 'TEJOB', start: 4040, end: 5228 },
  { code: 'BRAHM', start: 5228, end: 5394 },
  { code: 'VAJRA', start: 5394, end: 5508 },
  { code: 'SHARI', start: 5508, end: 5601 },
  { code: 'GARBH', start: 5601, end: 5990 },
  { code: 'TARAS', start: 5990, end: 6140 },
  { code: 'NARAY', start: 6140, end: 6222 },
  { code: 'KALIS', start: 6222, end: 6295 },
  { code: 'BHIKS', start: 6295, end: 6356 },
  { code: 'NARPV', start: 6356, end: 8104 },
  { code: 'SHAND', start: 8105, end: 8989 },
  { code: 'YOGAT', start: 8989, end: 9415 },
  { code: 'DHYAN', start: 9415, end: 9825 },
  { code: 'HAMSA', start: 9825, end: 9997 },
  { code: 'AMRTN', start: 9997, end: 10174 },
  { code: 'VARAH', start: 10174, end: 11516 },
  { code: 'MANDB', start: 11516, end: 12028 },
  { code: 'NADAB', start: 12029, end: 12341 },
  { code: 'YOGKN', start: 12341, end: 12970 },
];

let cachedNaraMap = null;

function cleanNarayanasvamiLines(rawLines) {
  const cleaned = [];
  for (const raw of rawLines) {
    const s = raw.trim();
    if (!s) {
      cleaned.push('');
      continue;
    }
    if (/^[-|<>.,:;^`'*\s\d]{0,16}$/.test(s)) continue;
    if (/^(?:\d{1,3}\s+)?THIRTY\s+MINOR\s+UPANISHADS\b/i.test(s)) continue;
    if (/^[^a-z\n]{0,20}[A-Z\s'`*\u2018\u2019.-]{2,45}(?:UPANISHAD|OPANISHAD|UPANPSHAD)[^a-z\n]{0,30}$/.test(s)) {
      continue;
    }
    if (/^`?\s*\[This Upanishad is intended/i.test(s)) continue;
    if (/^[-|<>.,:;^`'*()\s\d]*(?:OF|oF|Ca|0|4)?\s*(?:SUKLA|KRSHNA?|KRISHNA|ATHARVA\w*|SAMA|RG|RIG)?[-|\s]*(?:YAJUR|ATHARVA|SAMA|RG|RIG)?[-\s]*VEDA(?:\s*[|.\-\s*A-Za-z0-9]{0,20})?$/i.test(s)) {
      continue;
    }
    if (/^(?:OF|oF|Ca|[|*-.\s\d]{1,8})\s*$/i.test(s)) continue;
    if (/^[-*\s|]*(?:C[hu]a[pr]+[tz]?[ez][r]?|A[pd][uh]y[aiA]ya|\(?\s*ष+\s*\)?)\s+[IVX\d]+\s*$/i.test(s)) continue;
    if (/^[*>^\s\d]*(?:Comm\.?:|Note:|Literally|Cf\.|Lit\.|Another reading)/i.test(s)) continue;
    if (/[\u0900-\u097F]/.test(s)) continue;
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
    if (!buf) buf = line;
    else if (/[¬-]$/.test(buf) && !/\s-$/.test(buf)) buf = buf.replace(/[¬-]$/, '') + line;
    else buf += ' ' + line;
  }
  if (buf) paragraphs.push(buf.trim());

  return paragraphs
    .map((p) =>
      p
        .replace(/^\d+\s+(?=[A-Z])/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((p) => p.length >= 16 && !/^\[?Footnotes?|^\d+\s+(?:Literally|Cf\.|Lit\.|Or\b|Another reading)/i.test(p));
}

function loadAllNarayanasvami1914(cacheDir = MUKTIKA_CACHE_DIR) {
  if (cachedNaraMap) return cachedNaraMap;
  const filePath = path.join(cacheDir, 'en_narayanasvami_1914.txt');
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const map = {};
  for (const sl of NARA_30_SLICES) {
    map[sl.code] = cleanNarayanasvamiLines(lines.slice(sl.start, sl.end));
  }
  cachedNaraMap = map;
  return map;
}

function cleanMuktikaWikitext(raw) {
  let src = String(raw || '');
  // Preserve strictly the Shruti verses inside <blockquote...> when followed by vernacular Marathi glosses (Narayana Upanishad)
  if (/<blockquote\b/i.test(src)) {
    const blocks = [...src.matchAll(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi)].map((m) => m[1]);
    if (blocks.length >= 3) {
      src = blocks.join('\n\n');
    }
  }
  // Strip embedded Sanskrit OCR commentary sections (`## Cओम्मेन्तर्य् ... ##` up to `## टेxत्##`) such as Advayataraka
  if (/##\s*Cओम्मेन्तर्य्/.test(src)) {
    src = src
      .replace(/##\s*Cओम्मेन्तर्य्[\s\S]*?(?=##\s*टेxत्\s*##|$)/g, '\n')
      .replace(/##\s*(?:टेxत्|Eद्[^#]*)\s*##/g, '\n')
      .replace(/^\s*उपनिषद्ब्रह्मयोगिविरचितं विवरणम्.*$/gm, '')
      .replace(/^\s*श्रीमदप्पयशिवाचार्यविरचितभाष्योपेता.*$/gm, '')
      .replace(/^\s*व्याख्येयो विषयः तदधिकारी च\s*$/gm, '')
      .replace(/^\s*इति श्रीमदीशाद्यष्टोत्तरशत[\s\S]*$/m, '');
  }
  return stripWikiMarkup(src)
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/^:+/gm, '')
    .replace(/^==+\s*(?:संबंधित|बाहरी|अधिकाध्ययनाय|टिप्पणी)[\s\S]*$/m, '')
    .replace(/^\*+\s*http\S+.*$/gm, '')
    .replace(/^#\[\[.*$/gm, '')
    .replace(/^(?:हरिः\s*ओम्\s*।?\s*|श्रीः\s*।?\s*|॥\s*श्रीः\s*॥\s*)$/gm, '');
}

/**
 * Fallback prose splitter for unnumbered prose Upanishads (Garbha, Bhikshuka, Surya, Nirvana, etc.).
 */
function splitMuktikaProseUnits(sectionText) {
  const clean = stripInvocationsAndColophons(cleanMuktikaWikitext(sectionText));
  const rawParas = clean
    .split(/\n{2,}|(?<=॥)\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const sentenceUnits = [];
  for (const para of rawParas) {
    if (para.length <= 420) {
      sentenceUnits.push(para);
      continue;
    }
    // Split long continuous prose block cleanly on sentence danda boundaries into ~250-380 char units
    const pieces = para.split(/(?<=[।॥])\s+/);
    let acc = '';
    for (const s of pieces) {
      if (!s) continue;
      acc += (acc ? ' ' : '') + s;
      if (acc.length >= 240) {
        sentenceUnits.push(acc.trim());
        acc = '';
      }
    }
    if (acc.trim()) sentenceUnits.push(acc.trim());
  }

  const mantras = [];
  for (const u of sentenceUnits) {
    if (u.length < 16) continue;
    if (/^(?:[॥:\s]*ॐ\s*(?:शान्तिः\s*)+[॥।]*|[॥:\s]*(?:अथ|इति)\s+[^।॥]+|[॥:\s]*(?:[\u0900-\u097F\s()-]{2,55})(?:उपनिष[द्त]|सामान्योपनिषत्))[॥।:\s]*$/.test(u)) {
      continue;
    }
    const stripped = stripVedicAccents(u);
    if (!validateDevanagariPurity(stripped).valid) continue;
    mantras.push({
      mantraNumber: mantras.length + 1,
      sanskritText: stripped,
      rawSourceText: u,
    });
  }
  return mantras;
}

function splitSinglePageOrSection(cfg, bodyText) {
  // Strip any leading opening invocation stanzas in prose/mixed files if followed by content
  let mantras = splitByMantraNumerals(bodyText);
  if (mantras.length < 2 || mantras.some((m) => m.sanskritText.length > 900)) {
    const proseMantras = splitMuktikaProseUnits(bodyText);
    if (proseMantras.length > mantras.length) {
      mantras = proseMantras;
    }
  }
  return mantras;
}

function splitChaptersInPage(cfg, pageText) {
  const cleaned = cleanMuktikaWikitext(pageText);

  // Detect internal chapter delimiters: `== Header ==` OR standalone ordinal chapter header `॥ प्रथमः खण्डः ॥` / `॥ प्रथमोऽध्यायः ॥` / `॥ प्रथमोपनिषत् ॥`
  const chapterRe =
    /(?:^|\n)(?:==+\s*([^=\n]+?)\s*==+|(?:॥|\|\|)\s*((?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ|सप्तम|अष्टम|नवम|दशम|एकादश|द्वादश)[ःोाी]?\s*(?:अध्यायः|खण्डः|उपदेशः|ब्राह्मणम्|प्रपाठकः|परिच्छेदः|उपनिषत्|विन्दुः|उल्लासः))\s*(?:॥|\|\|)|((?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ|सप्तम|अष्टम|नवम|दशम)(?:ः|ो)\s*(?:अध्यायः|खण्डः|उपदेशः|ब्राह्मणम्|प्रपाठकः))\s*)/g;

  const matches = [];
  let m;
  while ((m = chapterRe.exec(cleaned)) !== null) {
    const title = (m[1] || m[2] || m[3] || '').trim();
    if (!title || /शान्तिपाठ|टिप्पणी|अनुक्रमणिका|विषय/.test(title)) continue;
    matches.push({ idx: m.index, endIdx: m.index + m[0].length, title });
  }

  if (matches.length >= 2) {
    const sections = [];
    // Include any meaningful preamble prose before chapter 1 only if it has substantial content (>= 250 chars outside invocations)
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].endIdx;
      const end = i + 1 < matches.length ? matches[i + 1].idx : cleaned.length;
      const slice = cleaned.slice(start, end).trim();
      const mantras = splitSinglePageOrSection(cfg, slice);
      if (mantras.length > 0) {
        sections.push({ saTitle: matches[i].title, mantras });
      }
    }
    if (sections.length >= 2) return sections;
  }

  const mantras = splitSinglePageOrSection(cfg, cleaned);
  if (mantras.length === 0) return [];
  return [{ saTitle: cfg.sa, mantras }];
}

/**
 * Parses one Muktika Upanishad (SA + IAST + Telugu-script + optional Narayanasvami 1914 EN).
 */
function parseMuktikaUpanishad(cfg, cacheDir = MUKTIKA_CACHE_DIR) {
  const filePath = path.join(cacheDir, 'sa', `${cfg.slug}.json`);
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

  // Deduplicate pages by pageid & skip tiny TOC index pages
  const seenPageIds = new Set();
  const validPages = [];
  for (const p of data.pages || []) {
    if (!p || !p.wikitext || p.wikitext.trim().length < 180) continue;
    if (p.pageid && seenPageIds.has(p.pageid)) continue;
    if (/अनुक्रमणिका[\s\S]*#\[\[/.test(p.wikitext) && p.wikitext.length < 500) continue;
    if (p.pageid) seenPageIds.add(p.pageid);
    validPages.push(p);
  }

  const rawChapters = [];
  for (const p of validPages) {
    const secs = splitChaptersInPage(cfg, p.wikitext);
    for (const s of secs) rawChapters.push(s);
  }

  const chapters = [];
  const passageDocs = [];
  for (let i = 0; i < rawChapters.length; i++) {
    const chNum = i + 1;
    const cc = String(chNum).padStart(2, '0');
    const canonicalChapterCode = `UP.${cfg.code}.${cc}`;
    const chTitle = rawChapters.length === 1 ? cfg.title : `Chapter ${chNum}`;
    const chTranslit = rawChapters.length === 1 ? cfg.translit : `Khaṇḍa / Adhyāya ${chNum}`;

    const chMantras = [];
    let pSeq = 0;
    for (const m of rawChapters[i].mantras) {
      pSeq += 1;
      const { transliteration, teluguScript } = buildTransliterations(m.sanskritText);
      const vv = String(pSeq).padStart(3, '0');
      const canonicalVerseId = `UP.${cfg.code}.${cc}.${vv}`;
      const doc = {
        chapterNumber: chNum,
        passageNumber: pSeq,
        canonicalVerseId,
        displayReference: rawChapters.length === 1 ? `${cfg.shortRef} ${pSeq}` : `${cfg.shortRef} ${chNum}.${pSeq}`,
        sanskritText: m.sanskritText,
        transliteration,
        teluguScript,
        rawSourceText: m.rawSourceText,
      };
      chMantras.push(doc);
      passageDocs.push(doc);
    }

    chapters.push({
      chapterNumber: chNum,
      title: chTitle,
      transliteratedTitle: chTranslit,
      sanskritTitle: rawChapters[i].saTitle || cfg.sa,
      canonicalChapterCode,
      mantras: chMantras,
    });
  }

  const naraMap = loadAllNarayanasvami1914(cacheDir);
  const enUnits = cfg.narayanasvami && naraMap[cfg.code] ? naraMap[cfg.code] : [];
  const enSlices = enUnits.length > 0 ? buildSpanSlices(passageDocs, enUnits, { maxPerSpan: 5, separator: ' ' }) : [];

  return {
    config: cfg,
    chapters,
    passageDocs,
    enUnitsCount: enUnits.length,
    enSlices,
  };
}

module.exports = {
  MUKTIKA_CACHE_DIR,
  loadAllNarayanasvami1914,
  parseMuktikaUpanishad,
};
