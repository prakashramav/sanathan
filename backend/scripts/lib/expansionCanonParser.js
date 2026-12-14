/**
 * expansionCanonParser.js
 *
 * Canonical Devanagari parser & validator for all 19 verified books in
 * EXPANSION_CANON_CATALOG. Reuses shared cleaners, Vedic/PUA normalization,
 * ordinal extractors, and deterministic transliterators from puranaParser,
 * remainingCanonParser, and sanskritValidator.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const {
  normalizeUnicodeNFC,
  indicDigitsToAscii,
  validateDevanagariPurity,
  validateIAST,
  validateTeluguScript,
  devanagariToIAST,
  devanagariToTeluguScript,
  computeVerseChecksum,
  buildEpicCanonicalVerseId,
} = require('../../src/utils/sanskritValidator');
const { normalizeSanskritSearch } = require('../../src/utils/sanskritNormalizer');
const { stripHeaderTemplate, parseSanskritOrdinal } = require('./puranaParser');
const { toIndicDigits } = require('./upavedaParser');
const { normalizeVedicAndPua, cleanRemainingWikitext } = require('./remainingCanonParser');

const CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/expansion_canon');

function loadWikiCache(key) {
  const f = path.join(CACHE_DIR, `sa_${key}.json`);
  if (!fs.existsSync(f)) throw new Error(`Missing cache file: ${f}`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

function loadDbExtractCache(key) {
  const f = path.join(CACHE_DIR, `db_${key}.json`);
  if (!fs.existsSync(f)) throw new Error(`Missing DB extract cache file: ${f}`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

/**
 * Normalize rare Marathi / Vedic Devanagari characters so deterministic IAST
 * and TeluguScript converters never leave an untransliterated Devanagari mark.
 */
function normalizeForConverter(text) {
  return String(text || '')
    .replace(/\u200C|\u200D|\uFEFF/g, '')
    .replace(/\u093C/g, '') // nukta
    .replace(/[\u090D\u090E]/g, 'ए')
    .replace(/\u0911/g, 'ओ')
    .replace(/[\u0945\u0946]/g, 'े')
    .replace(/[\u0949\u094A]/g, 'ो')
    .replace(/\u0929/g, 'न')
    .replace(/\u0931/g, 'र')
    .replace(/\u0934/g, 'ळ')
    .replace(/[\u0950]/g, 'ॐ')
    .replace(/[\u0970\u0971]/g, '.')
    .replace(/[\u0951-\u0954\u0962\u0963\u0972-\u097F]/g, '');
}

function splitLongCleanly(text, maxChars = 1750) {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return [s];
  const sentences = s.split(/(?<=[।॥])\s+/);
  const chunks = [];
  let cur = '';
  for (const part of sentences) {
    if (cur && cur.length + part.length + 1 > maxChars) {
      chunks.push(cur.trim());
      cur = part;
    } else {
      cur = cur ? `${cur} ${part}` : part;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  const out = [];
  for (const c of chunks) {
    if (c.length <= maxChars) {
      out.push(c);
    } else {
      const words = c.split(/\s+/);
      let wc = '';
      for (const w of words) {
        if (wc && wc.length + w.length + 1 > maxChars) {
          out.push(wc.trim());
          wc = w;
        } else {
          wc = wc ? `${wc} ${w}` : w;
        }
      }
      if (wc.trim()) out.push(wc.trim());
    }
  }
  return out;
}

function buildStrictPassage({
  raw,
  chapterNumber,
  sectionNumber = null,
  localChapterNumber = null,
  passageNumber,
  shortCode,
  passageType = 'Shloka',
  meter = 'Anushtup',
}) {
  const sanskritText = normalizeUnicodeNFC(normalizeVedicAndPua(raw))
    .replace(/[\u200C\u200D]/g, '')
    .replace(/\|{2}/g, '॥')
    .replace(/\|/g, '।')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!sanskritText || !validateDevanagariPurity(sanskritText).valid) return null;

  const convSource = normalizeForConverter(sanskritText);
  const transliteration = normalizeUnicodeNFC(devanagariToIAST(convSource));
  if (!transliteration || !validateIAST(transliteration).valid) return null;

  let teluguScript = normalizeUnicodeNFC(devanagariToTeluguScript(convSource));
  // Guarantee zero stray Devanagari diacritic ever leaks into teluguScript
  if (/[\u0900-\u097F]/.test(teluguScript)) {
    teluguScript = teluguScript.replace(/[\u0900-\u097F]/g, '').replace(/\s+/g, ' ').trim();
  }
  if (!teluguScript || !validateTeluguScript(teluguScript).valid) return null;

  const canonicalVerseId = sectionNumber
    ? buildEpicCanonicalVerseId(shortCode, sectionNumber, localChapterNumber || chapterNumber, passageNumber)
    : `${shortCode}.${String(chapterNumber).padStart(2, '0')}.${String(passageNumber).padStart(3, '0')}`;
  const displayReference = sectionNumber
    ? `${shortCode} ${sectionNumber}.${localChapterNumber || chapterNumber}.${passageNumber}`
    : `${shortCode} ${chapterNumber}.${passageNumber}`;

  const normalizedSearch = normalizeSanskritSearch(
    [sanskritText, transliteration, displayReference, canonicalVerseId].join(' ')
  );

  return {
    chapterNumber,
    sectionNumber,
    localChapterNumber,
    passageNumber,
    displayReference,
    canonicalVerseId,
    passageType,
    meter,
    sanskritText,
    transliteration,
    teluguScript,
    normalizedSearch,
    sourceChecksum: computeVerseChecksum(canonicalVerseId, sanskritText),
  };
}

function cleanWikiCommon(raw) {
  let s = String(raw || '').replace(/\{\{\s*शीर्ष[\s\S]*?\n\}\}/gi, '');
  s = stripHeaderTemplate(s);
  s = s
    .replace(/\{\{\s*कूर्मपुराणम्-उत्तरभागः\s*\}\}/gi, '')
    .replace(/\[\[Pandit\s+Manish\s+Joshi[^\]]*\]\]?/gi, '')
    .replace(/\[\[(?:श्रेणी|वर्ग|वर्गः)\s*:[^\]]+\]\]/gi, '')
    .replace(/\n==\s*संबंधित कड़ियाँ\s*==[\s\S]*$/i, '')
    .replace(/\n==\s*बाहरी कडियाँ\s*==[\s\S]*$/i, '')
    .replace(/\n==\s*इमानि अपि पश्यतु\s*==[\s\S]*$/i, '')
    .replace(/\nवर्ग:\s*\[\[[\s\S]*$/i, '')
    .replace(/\[\[File:[^\]]+\]\]/gi, '')
    .replace(/<div[^>]*>/gi, '')
    .replace(/<\/div>/gi, '');

  s = cleanRemainingWikitext(s);
  return s
    .replace(/^[ \t]*[:;]+[ \t]*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitVersesGenerically(cleaned, meta, opts = {}) {
  const { passageType = 'Shloka', allowAsciiNumberEnd = false } = opts;
  let w = String(cleaned || '')
    .replace(/।।\s*([०-९\d]+(?:[-.:][०-९\d]+)*(?:\*\d+)?)\s*।।/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`)
    .replace(/\.{2}\s*([०-९\d]+)\s*\.{2}/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`)
    .replace(/[।|]\s*([०-९\d]+(?:[-.:][०-९\d]+)*)\s*[।|]/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`)
    .replace(/(?:॥|\|\|)[ \t]*([०-९\d]+(?:[-.:*][०-९\d]+)*)[ \t]*(?:॥|\|\|)?/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`);

  if (allowAsciiNumberEnd) {
    w = w.replace(/([^\n]{8,}?)[ \t]+([०-९\d]{1,3}(?:\.[०-९\d]{1,3})+)[ \t]*(?=\n|$)/gm, (_, b, n) => `${b} ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`);
  }

  let units = w.includes('@@U@@') ? w.split('@@U@@') : w.split(/\n{2,}/);
  units = units
    .map((u) => u.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((u) => (u.match(/[\u0900-\u097F]/g) || []).length >= (passageType === 'Sutra' ? 3 : 6));

  if (!units.length) {
    units = w.split(/\n+/).map((u) => u.trim()).filter((u) => (u.match(/[\u0900-\u097F]/g) || []).length >= 6);
  }

  const expanded = [];
  let pendingHeading = '';
  for (const u of units) {
    const devLen = (u.match(/[\u0900-\u097F]/g) || []).length;
    if (passageType !== 'Sutra' && devLen < 18 && !/॥/.test(u)) {
      pendingHeading = pendingHeading ? `${pendingHeading} — ${u}` : u;
      continue;
    }
    const merged = pendingHeading ? `${pendingHeading}\n${u}` : u;
    pendingHeading = '';
    for (const s of splitLongCleanly(merged)) expanded.push(s);
  }
  if (pendingHeading && expanded.length) expanded[expanded.length - 1] += ` ${pendingHeading}`;

  const out = [];
  let seq = 0;
  for (const raw of expanded) {
    seq += 1;
    const doc = buildStrictPassage({ ...meta, raw, passageNumber: seq, passageType });
    if (doc) out.push(doc);
    else seq -= 1;
  }
  return out;
}

// ── SPECIALIZED PARSERS ───────────────────────────────────────────────────────

function parseLocalDbExtract(entry) {
  const data = loadDbExtractCache(entry.key);
  const chapters = [];
  for (const ch of data.chapters || []) {
    const passages = [];
    let seq = 0;
    for (const p of ch.passages || []) {
      seq += 1;
      const doc = buildStrictPassage({
        raw: p.sanskritText,
        chapterNumber: ch.chapterNumber,
        passageNumber: seq,
        shortCode: entry.shortCode,
        passageType: p.passageType || 'Shloka',
        meter: p.meter || 'Anushtup',
      });
      if (doc) passages.push(doc);
      else seq -= 1;
    }
    if (!passages.length) continue;
    const cleanSa = (ch.sanskritTitle || `अध्यायः ${toIndicDigits(ch.chapterNumber)}`).replace(/['=[\]]/g, '').trim();
    chapters.push({
      chapterNumber: ch.chapterNumber,
      title: ch.title || `Adhyaya ${ch.chapterNumber}`,
      transliteratedTitle: devanagariToIAST(normalizeForConverter(cleanSa)) || ch.title,
      sanskritTitle: cleanSa,
      unitType: 'Shloka',
      sourceTitle: entry.extractFromSlug,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseNarayaniyam(pages, entry) {
  const sorted = [...pages].sort((a, b) => {
    const na = parseInt(indicDigitsToAscii(a.title).match(/(\d+)\s*$/)?.[1] || '9999', 10);
    const nb = parseInt(indicDigitsToAscii(b.title).match(/(\d+)\s*$/)?.[1] || '9999', 10);
    return na - nb;
  });
  const chapters = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const p = sorted[i];
    const num = parseInt(indicDigitsToAscii(p.title).match(/(\d+)\s*$/)?.[1] || String(i + 1), 10);
    const cleaned = cleanWikiCommon(p.wikitext);
    const passages = splitVersesGenerically(cleaned, {
      chapterNumber: num,
      shortCode: entry.shortCode,
      passageType: 'Shloka',
    });
    if (!passages.length) continue;
    const saTitle = `दशकम् ${toIndicDigits(num)}`;
    chapters.push({
      chapterNumber: num,
      title: `Dashakam ${num}`,
      transliteratedTitle: `Daśakam ${num}`,
      sanskritTitle: saTitle,
      unitType: 'Shloka',
      sourceTitle: p.title,
      sourceRevid: p.revid,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseSriRudram(pages, entry) {
  const sections = [
    {
      sectionNumber: 1,
      title: 'Sri Rudram — Namakam (Taittiriya Samhita 4.5)',
      transliteratedTitle: 'Śrīrudram — Namakam (11 Anuvākas)',
      sanskritTitle: 'श्रीरुद्रम् — नमकम् (एकादश अनुवाकाः)',
      order: 1,
    },
    {
      sectionNumber: 2,
      title: 'Sri Rudram — Chamakam (Taittiriya Samhita 4.7)',
      transliteratedTitle: 'Śrīrudram — Camakam (11 Anuvākas)',
      sanskritTitle: 'श्रीरुद्रम् — चमकम् (एकादश अनुवाकाः)',
      order: 2,
    },
  ];

  const extractPrapathakaAnuvakas = (wikitext, kandaCode, sectionNumber, startGlobalChapter) => {
    let body = String(wikitext || '');
    // Cut cleanly before Padapatha repeat of Anuvaka 1
    const firstAnu1 = body.search(new RegExp(`4\\.${kandaCode}\\.1\\s+अनुवाक\\s+1`));
    if (firstAnu1 >= 0) {
      const secondAnu1 = body.slice(firstAnu1 + 20).search(new RegExp(`4\\.${kandaCode}\\.1\\s+अनुवाक\\s+1`));
      if (secondAnu1 >= 0) {
        body = body.slice(firstAnu1, firstAnu1 + 20 + secondAnu1);
      } else {
        body = body.slice(firstAnu1);
      }
    }
    // In 4.7 (Chamakam), stop strictly before 4.7.12 (Vajaprasaviya non-Chamakam rites)
    if (kandaCode === 7) {
      const idx12 = body.search(/4\.7\.12\b/);
      if (idx12 > 0) body = body.slice(0, idx12);
    }

    const outChaps = [];
    for (let a = 1; a <= 11; a += 1) {
      const startMatch = body.match(new RegExp(`4\\.${kandaCode}\\.${a}\\s+अनुवाक\\s+${a}[^\\n]*`));
      if (!startMatch) continue;
      const startPos = startMatch.index + startMatch[0].length;
      const nextMatch = body.slice(startPos).match(new RegExp(`4\\.${kandaCode}\\.${a + 1}\\s+अनुवाक\\s+${a + 1}\\b`));
      const slice = nextMatch ? body.slice(startPos, startPos + nextMatch.index) : body.slice(startPos);
      const cleanedSlice = cleanWikiCommon(slice);

      // Split numbered panchasat paragraphs (e.g. "\n 1 नमस् ते...", "\n 2 बिभर्ष्य्...") OR keep concise
      const numberedBlocks = cleanedSlice
        .split(/(?:^|\n)\s*(?=\d{1,2}\s+[\u0900-\u097F])/g)
        .map((b) => b.replace(/^\d{1,2}\s+/, '').replace(/\s+/g, ' ').trim())
        .filter((b) => (b.match(/[\u0900-\u097F]/g) || []).length >= 8);

      const finalRawBlocks = [];
      for (const blk of numberedBlocks.length ? numberedBlocks : [cleanedSlice]) {
        for (const s of splitLongCleanly(blk, 1600)) finalRawBlocks.push(s);
      }

      const globalChapterNumber = startGlobalChapter + (a - 1);
      const passages = [];
      let seq = 0;
      for (const raw of finalRawBlocks) {
        seq += 1;
        const doc = buildStrictPassage({
          raw,
          chapterNumber: globalChapterNumber,
          sectionNumber,
          localChapterNumber: a,
          passageNumber: seq,
          shortCode: entry.shortCode,
          passageType: 'Mantra',
          meter: 'Yajus',
        });
        if (doc) passages.push(doc);
        else seq -= 1;
      }

      if (passages.length) {
        const labelPrefix = sectionNumber === 1 ? 'Namakam' : 'Chamakam';
        const saPrefix = sectionNumber === 1 ? 'नमकम्' : 'चमकम्';
        outChaps.push({
          chapterNumber: globalChapterNumber,
          sectionNumber,
          localChapterNumber: a,
          title: `${labelPrefix} — Anuvaka ${a}`,
          transliteratedTitle: `${labelPrefix} — Anuvāka ${a}`,
          sanskritTitle: `${saPrefix} — अनुवाकः ${toIndicDigits(a)}`,
          unitType: 'Mantra',
          sourceTitle: `Taittiriya Samhita 4.${kandaCode}.${a}`,
          passages,
        });
      }
    }
    return outChaps;
  };

  const namakam = extractPrapathakaAnuvakas(pages[0]?.wikitext, 5, 1, 1);
  const chamakam = extractPrapathakaAnuvakas(pages[1]?.wikitext, 7, 2, 12);
  return { sections, chapters: [...namakam, ...chamakam] };
}

function parseShivaSutras(pages, entry) {
  const raw = cleanWikiCommon(pages[0]?.wikitext || '');
  const unmeshas = [
    { re: /==\s*शाम्भवोपाय\s*==/, title: 'Unmesha 1: Shambhavopaya', saTitle: 'प्रथम उन्मेषः — शाम्भवोपायः', num: 1 },
    { re: /==\s*शाक्तोपाय\s*==/, title: 'Unmesha 2: Shaktopaya', saTitle: 'द्वितीय उन्मेषः — शाक्तोपायः', num: 2 },
    { re: /==\s*आणवोपाय\s*==/, title: 'Unmesha 3: Anavopaya', saTitle: 'तृतीय उन्मेषः — आणवोपायः', num: 3 },
  ];

  const positions = unmeshas
    .map((u) => {
      const m = raw.match(u.re);
      return m ? { ...u, idx: m.index, len: m[0].length } : null;
    })
    .filter(Boolean);

  const chapters = [];
  for (let i = 0; i < positions.length; i += 1) {
    const start = positions[i].idx + positions[i].len;
    const end = i + 1 < positions.length ? positions[i + 1].idx : raw.length;
    const slice = raw.slice(start, end).replace(/ॐ तत् सत्\s*$/, '').trim();
    const lines = slice
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => (l.match(/[\u0900-\u097F]/g) || []).length >= 4 && !/^==/.test(l));

    const passages = [];
    let seq = 0;
    for (const rawLine of lines) {
      seq += 1;
      const doc = buildStrictPassage({
        raw: rawLine,
        chapterNumber: positions[i].num,
        passageNumber: seq,
        shortCode: entry.shortCode,
        passageType: 'Sutra',
        meter: 'Sutra',
      });
      if (doc) passages.push(doc);
      else seq -= 1;
    }
    if (passages.length) {
      chapters.push({
        chapterNumber: positions[i].num,
        title: positions[i].title,
        transliteratedTitle: devanagariToIAST(normalizeForConverter(positions[i].saTitle)),
        sanskritTitle: positions[i].saTitle,
        unitType: 'Sutra',
        sourceTitle: pages[0].title,
        sourceRevid: pages[0].revid,
        passages,
      });
    }
  }
  return { sections: null, chapters };
}

function parsePratyabhijnahridayam(pages, entry) {
  const cleaned = cleanWikiCommon(pages[0]?.wikitext || '').replace(/_+/g, ' ');
  const sutraLines = [...cleaned.matchAll(/^[^\n]*॥\s*([०-९\d]+)\s*॥\s*$/gm)].filter((m) => {
    const n = parseInt(indicDigitsToAscii(m[1]), 10);
    return n >= 1 && n <= 20;
  });

  const chapters = [];
  for (let i = 0; i < sutraLines.length; i += 1) {
    const num = parseInt(indicDigitsToAscii(sutraLines[i][1]), 10);
    const start = i === 0 ? 0 : sutraLines[i].index;
    const end = i + 1 < sutraLines.length ? sutraLines[i + 1].index : cleaned.length;
    const block = cleaned.slice(start, end).replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
    const sutraText = sutraLines[i][0].trim();

    // First passage: Sutra (+ Mangala if i===0); subsequent passages: Vritti paragraphs split cleanly
    const chunks = [];
    if (i === 0) {
      const pre = cleaned.slice(0, sutraLines[0].index).replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
      if (pre.length > 20) chunks.push(pre);
      chunks.push(sutraText);
      const rest = cleaned.slice(sutraLines[0].index + sutraLines[0][0].length, end).replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
      for (const s of splitLongCleanly(rest, 1600)) chunks.push(s);
    } else {
      chunks.push(sutraText);
      const rest = block.slice(sutraText.length).trim();
      for (const s of splitLongCleanly(rest, 1600)) chunks.push(s);
    }

    const passages = [];
    let seq = 0;
    for (const c of chunks) {
      seq += 1;
      const doc = buildStrictPassage({
        raw: c,
        chapterNumber: num,
        passageNumber: seq,
        shortCode: entry.shortCode,
        passageType: seq === (i === 0 ? 2 : 1) ? 'Sutra' : 'Prose',
        meter: 'Sutra-Vritti',
      });
      if (doc) passages.push(doc);
      else seq -= 1;
    }

    if (passages.length) {
      const saTitle = `सूत्रम् ${toIndicDigits(num)}`;
      chapters.push({
        chapterNumber: num,
        title: `Sutra ${num}`,
        transliteratedTitle: `Sūtra ${num}`,
        sanskritTitle: saTitle,
        unitType: 'Sutra',
        sourceTitle: pages[0].title,
        sourceRevid: pages[0].revid,
        passages,
      });
    }
  }
  return { sections: null, chapters };
}

function parseOrdinalChapterPages(pages, entry, prefixLabel = 'Adhyaya') {
  const chapters = [];
  for (let i = 0; i < pages.length; i += 1) {
    const p = pages[i];
    const chNum = i + 1;
    const cleaned = cleanWikiCommon(p.wikitext)
      // Fix Kurma Purana split digit like "॥ १.१\n३श्रुत्वा" -> "॥ १.१३\nश्रुत्वा" and "।११.७४" -> "॥ ११.७४ ॥"
      .replace(/॥\s*([०-९\d]+\.[०-९\d]+)\s*\n\s*([०-९\d])([^\d\s])/g, '॥ $1$2 ॥\n$3')
      .replace(/[।॥]\s*([०-९\d]+\.[०-९\d]+)\s*(?=[ \n]|$)/gm, ' ॥ $1 ॥\n');

    const passages = splitVersesGenerically(cleaned, {
      chapterNumber: chNum,
      shortCode: entry.shortCode,
      passageType: 'Shloka',
    }, { allowAsciiNumberEnd: true });

    if (!passages.length) continue;
    const leaf = (p.title || '').split('/').pop() || `${prefixLabel} ${chNum}`;
    const saTitle = leaf.replace(/^\s*अध्याय\s*/, 'अध्यायः ').trim() || `अध्यायः ${toIndicDigits(chNum)}`;
    chapters.push({
      chapterNumber: chNum,
      title: `${prefixLabel} ${chNum}`,
      transliteratedTitle: devanagariToIAST(normalizeForConverter(saTitle)) || `${prefixLabel} ${chNum}`,
      sanskritTitle: saTitle,
      unitType: 'Shloka',
      sourceTitle: p.title,
      sourceRevid: p.revid,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseDnyaneshwari(pages, entry) {
  const chapters = [];
  for (let i = 0; i < pages.length; i += 1) {
    const chNum = i + 1;
    const cleaned = cleanWikiCommon(pages[i].wikitext);
    // Split STRICTLY on double-danda Ovi/Gita verse delimiters BEFORE single-pipe normalization
    let working = cleaned.replace(
      /(?:॥|\|\||।।)[ \t]*([०-९\d]+(?:[-.:][०-९\d]+)*)[ \t]*(?:॥|\|\||।।)?/g,
      (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`
    );
    const rawUnits = working
      .split('@@U@@')
      .map((u) => u.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((u) => (u.match(/[\u0900-\u097F]/g) || []).length >= 6);

    const passages = [];
    let seq = 0;
    for (const raw of rawUnits) {
      for (const slice of splitLongCleanly(raw, 1600)) {
        seq += 1;
        const doc = buildStrictPassage({
          raw: slice,
          chapterNumber: chNum,
          passageNumber: seq,
          shortCode: entry.shortCode,
          passageType: 'Shloka',
          meter: 'Ovi',
        });
        if (doc) passages.push(doc);
        else seq -= 1;
      }
    }
    if (!passages.length) continue;
    const saTitle = `अध्यायः ${toIndicDigits(chNum)}`;
    chapters.push({
      chapterNumber: chNum,
      title: `Adhyaya ${chNum}`,
      transliteratedTitle: `Adhyāya ${chNum}`,
      sanskritTitle: saTitle,
      unitType: 'Shloka',
      sourceTitle: pages[i].title,
      sourceRevid: pages[i].revid,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseManacheShlok(pages, entry) {
  const cleaned = cleanWikiCommon(pages[0]?.wikitext || '')
    .replace(/==\s*[०-९\d]+\s*-\s*[०-९\d]+\s*==/g, '\n')
    .replace(/श्रीसमर्थ\s+रामदासकृत\s+मनाचे\s+श्लोक/g, '')
    .replace(/॥\s*जय\s+जय\s+रघुवीर\s+समर्थ\s*॥/g, '')
    .trim();
  const passages = splitVersesGenerically(cleaned, {
    chapterNumber: 1,
    shortCode: entry.shortCode,
    passageType: 'Shloka',
  });
  return {
    sections: null,
    chapters: [
      {
        chapterNumber: 1,
        title: 'Manache Shlok (1–205)',
        transliteratedTitle: 'Manāce Śloka',
        sanskritTitle: 'मनाचे श्लोक',
        unitType: 'Shloka',
        sourceTitle: pages[0]?.title,
        sourceRevid: pages[0]?.revid,
        passages,
      },
    ],
  };
}

function parseNaishadhiyacharita(pages, entry) {
  const chapters = [];
  let sargaIdx = 0;
  for (const p of pages) {
    const cleaned = cleanWikiCommon(p.wikitext);
    const parts = cleaned.split(/(==[^\n]+सर्गः==)/);
    for (let i = 1; i < parts.length; i += 2) {
      const heading = parts[i].replace(/=/g, '').trim();
      const body = parts[i + 1] || '';
      const ord = parseSanskritOrdinal(heading);
      sargaIdx = ord || sargaIdx + 1;
      const passages = splitVersesGenerically(body, {
        chapterNumber: sargaIdx,
        shortCode: entry.shortCode,
        passageType: 'Shloka',
      });
      if (!passages.length) continue;
      chapters.push({
        chapterNumber: sargaIdx,
        title: `Sarga ${sargaIdx}`,
        transliteratedTitle: `Sarga ${sargaIdx} (${devanagariToIAST(normalizeForConverter(heading))})`,
        sanskritTitle: heading,
        unitType: 'Shloka',
        sourceTitle: p.title,
        sourceRevid: p.revid,
        passages,
      });
    }
  }
  chapters.sort((a, b) => a.chapterNumber - b.chapterNumber);
  return { sections: null, chapters };
}

function parseShakuntalam(pages, entry) {
  const chapters = [];
  for (let i = 0; i < pages.length; i += 1) {
    const actNum = i + 1;
    const cleaned = cleanWikiCommon(pages[i].wikitext)
      .replace(/^\s*\(श्लोकः\)\s*-?\s*/gm, '')
      .replace(/\s+/g, (m) => (m.includes('\n') ? '\n' : ' '));

    // Group dialogue + verses cleanly: flush whenever a numbered verse ॥ N ॥ ends OR chunk exceeds ~900 chars
    const lines = cleaned.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const blocks = [];
    let cur = '';
    for (const line of lines) {
      if (/^इति\s+(?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ|सप्तम)ोऽङ्कः/.test(line)) {
        if (cur) { blocks.push(cur); cur = ''; }
        blocks.push(line);
        continue;
      }
      const nextChunk = cur ? `${cur}\n${line}` : line;
      cur = nextChunk;
      const hasVerseEnd = /(?:॥|\|\|)\s*[०-९\d]+\s*(?:॥|\|\|)?\s*$/.test(line);
      if (hasVerseEnd || cur.length >= 900) {
        blocks.push(cur);
        cur = '';
      }
    }
    if (cur) blocks.push(cur);

    const passages = [];
    let seq = 0;
    for (const blk of blocks) {
      if ((blk.match(/[\u0900-\u097F]/g) || []).length < 6) continue;
      for (const slice of splitLongCleanly(blk, 1600)) {
        seq += 1;
        const doc = buildStrictPassage({
          raw: slice,
          chapterNumber: actNum,
          passageNumber: seq,
          shortCode: entry.shortCode,
          passageType: 'Shloka',
          meter: 'Nataka',
        });
        if (doc) passages.push(doc);
        else seq -= 1;
      }
    }
    if (!passages.length) continue;
    const saTitle = `अङ्कः ${toIndicDigits(actNum)}`;
    chapters.push({
      chapterNumber: actNum,
      title: `Act ${actNum}`,
      transliteratedTitle: `Aṅka ${actNum}`,
      sanskritTitle: saTitle,
      unitType: 'Shloka',
      sourceTitle: pages[i].title,
      sourceRevid: pages[i].revid,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseAmarakosha(pages, entry) {
  const kandaTitles = [
    { n: 1, title: 'Kanda 1: Svaradi Kanda', saTitle: 'प्रथमकाण्डम् (स्वरादिकाण्डः)' },
    { n: 2, title: 'Kanda 2: Bhuvadi Kanda', saTitle: 'द्वितीयकाण्डम् (भूवादिकाण्डः)' },
    { n: 3, title: 'Kanda 3: Samanyadi Kanda', saTitle: 'तृतीयकाण्डम् (सामान्यकाण्डः)' },
  ];
  const chapters = [];
  for (let i = 0; i < pages.length; i += 1) {
    const cleaned = cleanWikiCommon(pages[i].wikitext);
    const chNum = i + 1;
    const passages = splitVersesGenerically(cleaned, {
      chapterNumber: chNum,
      shortCode: entry.shortCode,
      passageType: 'Shloka',
    });
    if (!passages.length) continue;
    chapters.push({
      chapterNumber: chNum,
      title: kandaTitles[i]?.title || `Kanda ${chNum}`,
      transliteratedTitle: devanagariToIAST(normalizeForConverter(kandaTitles[i]?.saTitle || '')),
      sanskritTitle: kandaTitles[i]?.saTitle || `काण्डम् ${toIndicDigits(chNum)}`,
      unitType: 'Shloka',
      sourceTitle: pages[i].title,
      sourceRevid: pages[i].revid,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseAryabhatiya(pages, entry) {
  const padas = [
    { title: 'Pada 1: Gitikapada', saTitle: 'गीतिकापादः' },
    { title: 'Pada 2: Ganitapada', saTitle: 'गणितपादः' },
    { title: 'Pada 3: Kalakriyapada', saTitle: 'कालक्रियापादः' },
    { title: 'Pada 4: Golapada', saTitle: 'गोलपादः' },
  ];
  const chapters = [];
  for (let i = 0; i < pages.length; i += 1) {
    const chNum = i + 1;
    const cleaned = cleanWikiCommon(pages[i].wikitext);
    const passages = splitVersesGenerically(cleaned, {
      chapterNumber: chNum,
      shortCode: entry.shortCode,
      passageType: 'Sutra',
    });
    if (!passages.length) continue;
    chapters.push({
      chapterNumber: chNum,
      title: padas[i]?.title || `Pada ${chNum}`,
      transliteratedTitle: devanagariToIAST(normalizeForConverter(padas[i]?.saTitle || '')),
      sanskritTitle: padas[i]?.saTitle || `पादः ${toIndicDigits(chNum)}`,
      unitType: 'Sutra',
      sourceTitle: pages[i].title,
      sourceRevid: pages[i].revid,
      passages,
    });
  }
  return { sections: null, chapters };
}

function parseSingleStotra(pages, entry) {
  const cleaned = cleanWikiCommon(pages[0]?.wikitext || '')
    .replace(/^\|\|\s*श्री\s*गणेशाय\s*नम[:ः]\s*\|\|/m, '')
    .replace(/^महिषासुरमर्दिनी\s+स्तोत्रम्\s*/m, '')
    .trim();
  const passages = splitVersesGenerically(cleaned, {
    chapterNumber: 1,
    shortCode: entry.shortCode,
    passageType: entry.structuralType === 'MandalaSuktaMantra' ? 'Mantra' : 'Shloka',
  });
  return {
    sections: null,
    chapters: [
      {
        chapterNumber: 1,
        title: `${entry.title}`,
        transliteratedTitle: entry.transliteratedTitle,
        sanskritTitle: entry.sanskritTitle,
        unitType: entry.structuralType === 'MandalaSuktaMantra' ? 'Mantra' : 'Shloka',
        sourceTitle: pages[0]?.title,
        sourceRevid: pages[0]?.revid,
        passages,
      },
    ],
  };
}

function parseExpansionCanonBook(entry) {
  if (entry.sourceMode === 'localMongoExtract') {
    const res = parseLocalDbExtract(entry);
    return { key: entry.key, slug: entry.slug, title: entry.title, ...res };
  }

  const cache = loadWikiCache(entry.key);
  const pages = cache.pages || [];
  let result;

  switch (entry.key) {
    case 'narayaniyam':
      result = parseNarayaniyam(pages, entry);
      break;
    case 'sri_rudram':
      result = parseSriRudram(pages, entry);
      break;
    case 'shiva_sutras':
      result = parseShivaSutras(pages, entry);
      break;
    case 'pratyabhijnahridayam':
      result = parsePratyabhijnahridayam(pages, entry);
      break;
    case 'ishvara_gita':
    case 'ribhu_gita':
      result = parseOrdinalChapterPages(pages, entry, 'Adhyaya');
      break;
    case 'dnyaneshwari':
      result = parseDnyaneshwari(pages, entry);
      break;
    case 'manache_shlok':
      result = parseManacheShlok(pages, entry);
      break;
    case 'naishadhiyacharita':
      result = parseNaishadhiyacharita(pages, entry);
      break;
    case 'abhijnanashakuntalam':
      result = parseShakuntalam(pages, entry);
      break;
    case 'amarakosha':
      result = parseAmarakosha(pages, entry);
      break;
    case 'aryabhatiya':
      result = parseAryabhatiya(pages, entry);
      break;
    default:
      result = parseSingleStotra(pages, entry);
      break;
  }

  return {
    key: entry.key,
    slug: entry.slug,
    title: entry.title,
    sections: result.sections && result.sections.length ? result.sections : null,
    chapters: result.chapters || [],
  };
}

module.exports = {
  CACHE_DIR,
  parseExpansionCanonBook,
  buildStrictPassage,
  normalizeForConverter,
};
