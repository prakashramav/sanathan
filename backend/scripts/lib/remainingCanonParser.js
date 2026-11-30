/**
 * remainingCanonParser.js
 *
 * Unified Sanskrit parser for All 78 Canonical Treatises across 8 Remaining Groups:
 *   1. Vedic Brahmanas & Aranyakas (11)
 *   2. Vedanga Srauta Sutras, Pratisakhya & Vyakarana (15)
 *   3. Upavedas: Ayurveda, Niti & Jyotisha Classics (10)
 *   4. Vedanta & Yoga Prakaranas (14)
 *   5. Classical Gitas (6)
 *   6. Bhakti, Niti & Subhashita (10)
 *   7. Stotras & Sahasranamas (7)
 *   8. Sanskrit Mahakavyas (5)
 *
 * Reuses shared validation, transliteration, ordinal parsing, and unit builders from
 * sanskritValidator, puranaParser, upavedaParser, and vedangaParser.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { indicDigitsToAscii, devanagariToIAST } = require('../../src/utils/sanskritValidator');
const {
  normTitleKey,
  stripHeaderTemplate,
  cleanWikitextForSanskrit,
  parseSanskritOrdinal,
  extractChapterNumFromTitle,
  buildValidatedShloka,
  extractPuranaShlokas,
} = require('./puranaParser');
const {
  toIndicDigits,
  stripTailSourcesSection,
  extractUpavedaUnits,
} = require('./upavedaParser');

const CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/remaining_canon');

function loadSaCache(key) {
  const f = path.join(CACHE_DIR, `sa_${key}.json`);
  if (!fs.existsSync(f)) throw new Error(`Missing Sanskrit cache file: ${f}`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

function dedupePages(pages = []) {
  const seenPid = new Set();
  const seenHash = new Set();
  const out = [];
  for (const p of pages) {
    if (!p || !p.title) continue;
    if (p.pageid && seenPid.has(p.pageid)) continue;
    const raw = String(p.wikitext || '').trim();
    if (/^#(?:REDIRECT|पुनर्निर्देशन)/i.test(raw)) continue;
    const bodyHash = raw.replace(/\s+/g, '');
    if (bodyHash.length > 200 && seenHash.has(bodyHash)) continue;
    if (p.pageid) seenPid.add(p.pageid);
    if (bodyHash.length > 200) seenHash.add(bodyHash);
    out.push(p);
  }
  return out;
}

function normalizeVedicAndPua(text) {
  return String(text || '')
    .replace(/[\uE001\uF156\uF131]/g, '\u0902')
    .replace(/\uE003/g, '\u0903')
    .replace(/\u0929/g, '\u0928')
    .replace(/\u090D/g, '\u090F')
    .replace(/\u0970/g, '.')
    .replace(/[\u0951-\u0954\u1CD0-\u1CFF\uE000-\uF8FF\uFFFD]/g, '');
}

function cleanRemainingWikitext(raw, { dottedVerse = false, ayurvedaTag = false, keepPreText = false } = {}) {
  let s = stripTailSourcesSection(stripHeaderTemplate(raw));
  s = normalizeVedicAndPua(s)
    .replace(/<inputbox>[\s\S]*?<\/inputbox>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/\n==\s*==[\s\S]*?(?=\n==[^=]|\{\{wikipediacat|$)/gi, '')
    .replace(/\{\{\s*टिप्पणी\|[\s\S]*$/gi, '')
    .replace(/\n==\s*(?:संबंधित कड़ियाँ|सम्बद्धसम्पर्कतन्तुः?|सम्बद्ध|संबद्ध|बाह्य\s*(?:सम्पर्कतन्तुः?|सम्पर्क|अनुबन्धाः)?|बाहरी\s*(?:कडियाँ|कड़ियाँ)|अन्यत्र|स्रोत(?:म्)?|सन्दर्भः?|See also|External links)[\s\S]*$/i, '')
    .replace(/^Varitants for the part[^\n]*$/gim, '')
    .replace(/^\[\[सूर्यसिद्धान्त\]\]\s*अनुक्रमणिका[^\n]*$/gim, '')
    .replace(/\[https?:\/\/[^\]]*\]/g, '')
    .replace(/\[\[(?:File|Image|चित्रम्|सञ्चिका|Category|वर्गः):[^\]]+\]\]/gi, '')
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1');

  // Unwrap inline/block layout templates without swallowing poem bodies on unclosed braces
  for (let pass = 0; pass < 3; pass++) {
    s = s.replace(/\{\{\s*(?:block center|c|bold|center|big|small|large|rh|left|right)\s*\|([^{}]*)\}\}/gi, '$1');
  }
  s = s
    .replace(/\{\{\s*(?:block center|c|bold|center)\s*\|/gi, '')
    .replace(/\{\{[^{}\n]{0,250}\}\}/g, '')
    .replace(/^\s*\}\}\s*$/gm, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:poem|pre|span|div|big|small|font|center|b|i|u|p|sup|sub|ref)[^>]*>/gi, '\n')
    .replace(/'''+/g, '')
    .replace(/<M\.[^>]+>/g, '')
    .replace(/-(\d+)-(\d+)-(\d+)-/g, (_, a, b, c) => `${toIndicDigits(a)}.${toIndicDigits(b)}.${toIndicDigits(c)} `)
    .replace(/\.{4,}/g, '')
    .replace(/\(\?\)|\?\)/g, '')
    .replace(/^[ \t]*[:;]+[ \t]*/gm, '');

  if (ayurvedaTag) {
    s = s.replace(/^[ \t]*(?:भेस|अस)[०-९\d.]+\s*$/gm, '@@AYU_TAG@@');
    s = s.replace(/(?:भेस|अस)[०-९\d.]+[ \t]*/g, '@@AYU_TAG@@');
  }
  if (dottedVerse) {
    s = s
      .replace(/\.{2}\s*([०-९\d]+)\s*\.{2}/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n`)
      .replace(/([^\n।॥.\d])\s*\.[ \t]*(?=\n|$)/g, '$1 ।');
  }
  if (!keepPreText) {
    s = cleanWikitextForSanskrit(s);
  }
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

function splitLongTextCleanly(text, maxChars = 1750) {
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
  const finalChunks = [];
  for (const c of chunks) {
    if (c.length <= maxChars) {
      finalChunks.push(c);
    } else {
      const words = c.split(/\s+/);
      let wc = '';
      for (const w of words) {
        if (wc && wc.length + w.length + 1 > maxChars) {
          finalChunks.push(wc.trim());
          wc = w;
        } else {
          wc = wc ? `${wc} ${w}` : w;
        }
      }
      if (wc.trim()) finalChunks.push(wc.trim());
    }
  }
  return finalChunks;
}

function extractUnitsFromClean(cleaned, meta, opts = {}) {
  const { structuralType = 'ChapterVerse', dottedVerse = false, ayurvedaTag = false } = opts;
  let working = String(cleaned || '');
  working = working
    .replace(/।।\s*([०-९\d]+)\s*।।/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`)
    .replace(/[।|]\s*([०-९\d]+(?:\.[०-९\d]+)*)\s*[।|]/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`)
    .replace(/([^\n]{6,}?)[ \t]+([०-९\d]{1,4}(?:\.[०-९\d]+)*)[ \t]*(?=\n|$)/gm, (_, p1, n) => `${p1} ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`)
    .replace(/(?:॥|\|\|)[ \t]*([०-९\d]+(?:[-.:][०-९\d]+)*)[ \t]*(?:॥|\|\|)?/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@U@@\n`);

  if (ayurvedaTag && working.includes('@@AYU_TAG@@')) {
    working = working.replace(/@@AYU_TAG@@/g, '\n@@U@@\n');
  } else {
    working = working.replace(/@@AYU_TAG@@/g, '');
  }

  let units = working.includes('@@U@@')
    ? working.split('@@U@@')
    : working.split(/\n{2,}/);

  units = units
    .map((u) => u.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((u) => (u.match(/[\u0900-\u097F]/g) || []).length >= (structuralType === 'SutraPada' ? 3 : 6));

  if (units.length === 0) {
    units = working.split(/\n+/).map((u) => u.trim()).filter((u) => (u.match(/[\u0900-\u097F]/g) || []).length >= 4);
  }
  if (units.length === 0 && dottedVerse) {
    units = [cleaned.trim()].filter((u) => (u.match(/[\u0900-\u097F]/g) || []).length >= 4);
  }

  // Merge tiny heading fragments (<16 Dev chars) unless SutraPada
  const merged = [];
  let pending = '';
  for (const u of units) {
    const devCount = (u.match(/[\u0900-\u097F]/g) || []).length;
    if (structuralType !== 'SutraPada' && devCount < 16 && !/॥/.test(u)) {
      pending = pending ? `${pending} — ${u}` : u;
      continue;
    }
    const txt = pending ? `${pending}\n${u}` : u;
    pending = '';
    for (const slice of splitLongTextCleanly(txt)) {
      merged.push(slice);
    }
  }
  if (pending && merged.length > 0) merged[merged.length - 1] += ` ${pending}`;

  const out = [];
  let seq = 0;
  for (const raw of merged) {
    seq += 1;
    const doc = buildValidatedShloka({
      raw,
      chapterNumber: meta.chapterNumber,
      sectionNumber: meta.sectionNumber ?? null,
      localChapterNumber: meta.localChapterNumber ?? null,
      passageNumber: seq,
      shortCode: meta.shortCode,
    });
    if (doc) out.push(doc);
    else seq -= 1;
  }
  return out;
}

function makeChapterObj(entry, { chapterNumber, sectionNumber = null, localChapterNumber = null, title, saTitle, rawBody, cleanOpts = {}, sourceTitle = '', sourceRevid = null }) {
  const cleaned = cleanRemainingWikitext(rawBody, cleanOpts);
  const passages = extractUnitsFromClean(cleaned, {
    chapterNumber,
    sectionNumber,
    localChapterNumber,
    shortCode: entry.shortCode,
  }, {
    structuralType: entry.structuralType,
    dottedVerse: cleanOpts.dottedVerse,
    ayurvedaTag: cleanOpts.ayurvedaTag,
  });
  if (!passages.length) return null;
  const cleanSa = (saTitle || `अध्यायः ${toIndicDigits(chapterNumber)}`).replace(/['=[\]]/g, '').trim();
  return {
    chapterNumber,
    sectionNumber,
    localChapterNumber,
    title: title || `Chapter ${chapterNumber}`,
    transliteratedTitle: devanagariToIAST(cleanSa) || title || `Chapter ${chapterNumber}`,
    sanskritTitle: cleanSa,
    unitType: entry.structuralType === 'SutraPada' ? 'Sutra' : 'Shloka',
    sourceTitle,
    sourceRevid,
    passages,
  };
}

function extractLeadingTitleNum(title) {
  const ascii = indicDigitsToAscii(String(title || ''));
  const m = ascii.match(/(\d+)/);
  if (m) return parseInt(m[1], 10);
  const ord = parseSanskritOrdinal(title);
  return ord || null;
}

function sortSubpagesNumerically(pages) {
  return [...pages].sort((a, b) => {
    const la = a.title.split('/').pop();
    const lb = b.title.split('/').pop();
    const na = extractChapterNumFromTitle(la) ?? extractLeadingTitleNum(la) ?? 9999;
    const nb = extractChapterNumFromTitle(lb) ?? extractLeadingTitleNum(lb) ?? 9999;
    if (na !== nb) return na - nb;
    return indicDigitsToAscii(a.title).localeCompare(indicDigitsToAscii(b.title), undefined, { numeric: true });
  });
}

function isSubstantialLeaf(p, rootTitle) {
  if (!p || p.title === rootTitle) return false;
  const leaf = p.title.split('/').pop();
  if (/अनुक्रमणिका|विषयानुक्रमणिका|सूची|उपोद्घात/.test(leaf)) return false;
  const cleaned = cleanRemainingWikitext(p.wikitext || '');
  return (cleaned.match(/[\u0900-\u097F]/g) || []).length >= 60;
}

function splitByRegexMarkers(rawText, markerRe, fallbackTitle = 'Chapter') {
  const matches = [...String(rawText || '').matchAll(markerRe)];
  if (!matches.length) return [];
  const chunks = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : rawText.length;
    const heading = (matches[i][1] || matches[i][0]).replace(/['=[\]:;]+/g, '').trim();
    const body = rawText.slice(start, end).trim();
    if ((body.match(/[\u0900-\u097F]/g) || []).length >= 30) {
      chunks.push({ heading: heading || `${fallbackTitle} ${i + 1}`, body });
    }
  }
  return chunks;
}

// ── SPECIALIZED PARSERS FOR COMPLEX STRUCTURES ────────────────────────────────

function parseTaittiriyaBrahmana(pages, entry) {
  const raw = normalizeVedicAndPua(pages[0]?.wikitext || '').replace(/<\/?pre[^>]*>/gi, '\n');
  // Split into sections using Ashtaka + Prapathaka ending markers or "A.B.0.0" transitions
  const sections = [1, 2, 3].map((n) => ({
    sectionNumber: n,
    sectionType: 'Kanda',
    title: `Ashtaka ${n}`,
    transliteratedTitle: `Aṣṭakam ${n}`,
    sanskritTitle: `${['', 'प्रथम', 'द्वितीय', 'तृतीय'][n]}ाष्टकम्`,
  }));

  const parts = new Map(); // "kanda.prap" -> text
  let curK = 1;
  let curP = 1;
  let buf = [];
  const flush = () => {
    const k = `${curK}.${curP}`;
    const t = buf.join('\n').trim();
    if (t.length > 20) parts.set(k, (parts.get(k) ? parts.get(k) + '\n' : '') + t);
    buf = [];
  };

  for (const line of raw.split(/\r?\n/)) {
    const mAddr = line.match(/^\s*([1-3])\.(\d+)\.(\d+)\.0\s*$/);
    if (mAddr) {
      const k = parseInt(mAddr[1], 10);
      const p = parseInt(mAddr[2], 10);
      if (k !== curK || p !== curP) {
        flush();
        curK = k;
        curP = p;
      }
      if (mAddr[3] !== '0') buf.push(`\n@@ANUVAKA@@ (${k}.${p}.${mAddr[3]})`);
      continue;
    }
    if (/समाप्तः|प्रारंभः|प्रारम्भः/.test(line) && /प्रपाठक|अष्टके/.test(line)) {
      continue;
    }
    buf.push(line);
  }
  flush();

  const orderedKeys = [...parts.keys()].sort((a, b) => {
    const [ka, pa] = a.split('.').map(Number);
    const [kb, pb] = b.split('.').map(Number);
    return ka - kb || pa - pb;
  });

  const chapters = [];
  const localCounts = {};
  for (const key of orderedKeys) {
    const [k, p] = key.split('.').map(Number);
    const body = parts.get(key).replace(/@@ANUVAKA@@/g, '\n\n');
    const localCh = (localCounts[k] = (localCounts[k] || 0) + 1);
    const gCh = chapters.length + 1;
    const ch = makeChapterObj(entry, {
      chapterNumber: gCh,
      sectionNumber: k,
      localChapterNumber: localCh,
      title: `Ashtaka ${k} Prapathaka ${p}`,
      saTitle: `अष्टकम् ${toIndicDigits(k)} प्रपाठकः ${toIndicDigits(p)}`,
      rawBody: body,
      sourceTitle: pages[0]?.title,
    });
    if (ch) chapters.push(ch);
  }
  return { sections, chapters };
}

function parseTaittiriyaAranyaka(pages, entry) {
  const raw = normalizeVedicAndPua(pages[0]?.wikitext || '').replace(/<\/?pre[^>]*>/gi, '\n');
  const prashnas = new Map();
  let curP = 1;
  let buf = [];
  const flush = () => {
    const t = buf.join('\n').trim();
    if (t.length > 20) prashnas.set(curP, (prashnas.get(curP) ? prashnas.get(curP) + '\n' : '') + t);
    buf = [];
  };

  for (const line of raw.split(/\r?\n/)) {
    const mAddr = line.match(/^\s*(\d+)\.(\d+)\.0\s*$/);
    if (mAddr) {
      const p = parseInt(mAddr[1], 10);
      if (p !== curP) {
        flush();
        curP = p;
      }
      if (mAddr[2] !== '0') buf.push('\n');
      continue;
    }
    if (/तैत्तिरीयारण्यके.*(?:समाप्त|प्रारंभ|प्रारम्भ)/.test(line)) continue;
    buf.push(line);
  }
  flush();

  const chapters = [];
  for (const p of [...prashnas.keys()].sort((a, b) => a - b)) {
    const ch = makeChapterObj(entry, {
      chapterNumber: chapters.length + 1,
      title: `Prashna ${p}`,
      saTitle: `प्रपाठकः ${toIndicDigits(p)}`,
      rawBody: prashnas.get(p),
      sourceTitle: pages[0]?.title,
    });
    if (ch) chapters.push(ch);
  }
  return { sections: null, chapters };
}

function parseSatapathaBrahmana(pages, entry) {
  const leaves = [];
  for (const p of pages) {
    const normT = indicDigitsToAscii(p.title);
    const mk = normT.match(/काण्ड(?:म्)?\s*(\d+)\/अध्यायः\s*(\d+)\/(.+)$/);
    if (!mk) continue;
    leaves.push({
      kanda: parseInt(mk[1], 10),
      adhyaya: parseInt(mk[2], 10),
      leafName: mk[3].trim(),
      page: p,
    });
  }

  // Group into Kanda (Section 1..14) -> Adhyaya (Chapter)
  const kandasPresent = [...new Set(leaves.map((l) => l.kanda))].sort((a, b) => a - b);
  const sections = kandasPresent.map((k) => ({
    sectionNumber: k,
    sectionType: 'Kanda',
    title: `Kanda ${k}`,
    transliteratedTitle: `Kāṇḍam ${k}`,
    sanskritTitle: `काण्डम् ${toIndicDigits(k)}`,
  }));

  const chapters = [];
  for (const k of kandasPresent) {
    const kLeaves = leaves.filter((l) => l.kanda === k);
    const adhyayas = [...new Set(kLeaves.map((l) => l.adhyaya))].sort((a, b) => a - b);
    let localCh = 0;
    for (const a of adhyayas) {
      const brs = kLeaves
        .filter((l) => l.adhyaya === a)
        .sort((x, y) => {
          const nx = extractLeadingTitleNum(x.leafName) ?? 999;
          const ny = extractLeadingTitleNum(y.leafName) ?? 999;
          return nx - ny || x.leafName.localeCompare(y.leafName);
        });
      const joined = brs
        .map((b) => `\n${b.leafName}\n${b.page.wikitext || ''}`)
        .join('\n\n');
      const cand = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: k,
        localChapterNumber: localCh + 1,
        title: `Kanda ${k} Adhyaya ${a}`,
        saTitle: `काण्डम् ${toIndicDigits(k)} अध्यायः ${toIndicDigits(a)}`,
        rawBody: joined,
        sourceTitle: `शतपथब्राह्मणम्/काण्डम् ${toIndicDigits(k)}/अध्यायः ${toIndicDigits(a)}`,
      });
      if (cand) {
        localCh += 1;
        chapters.push(cand);
      }
    }
  }
  return { sections, chapters };
}

function parseAitareyaBrahmana(pages, entry) {
  const panchikas = sortSubpagesNumerically(
    pages.filter((p) => /\/पञ्चिका\s*[०-९\d]/.test(p.title) && !/सूची/.test(p.title))
  );
  const sections = [];
  const chapters = [];
  let sNum = 0;
  for (const p of panchikas) {
    const pNum = parseSanskritOrdinal(p.title) || extractLeadingTitleNum(p.title) || ++sNum;
    sections.push({
      sectionNumber: pNum,
      sectionType: 'Part',
      title: `Panchika ${pNum}`,
      transliteratedTitle: `Pañcikā ${pNum}`,
      sanskritTitle: `पञ्चिका ${toIndicDigits(pNum)}`,
    });
    const raw = p.wikitext || '';
    const subChunks = splitByRegexMarkers(raw, /(?:^|\n)(?:अथ\s+)?([^\n]{0,40}अध्यायः[^\n]*)/gm, 'Adhyaya');
    const items = subChunks.length >= 2 ? subChunks : [{ heading: `Panchika ${pNum}`, body: raw }];
    let localCh = 0;
    for (const it of items) {
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: pNum,
        localChapterNumber: localCh + 1,
        title: `Panchika ${pNum} Adhyaya ${localCh + 1}`,
        saTitle: it.heading,
        rawBody: it.body,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
      if (ch) {
        localCh += 1;
        chapters.push(ch);
      }
    }
  }
  return { sections, chapters };
}

function parseAitareyaAranyaka(pages, entry) {
  const subs = pages.filter((p) => /आरण्यक\s*[०-९\d]/.test(p.title) && isSubstantialLeaf(p, 'ऐतरेय आरण्यकम्'));
  const groups = new Map();
  for (const p of subs) {
    const m = indicDigitsToAscii(p.title).match(/आरण्यक\s*(\d+)/);
    const aNum = m ? parseInt(m[1], 10) : 1;
    if (!groups.has(aNum)) groups.set(aNum, []);
    groups.get(aNum).push(p);
  }
  const sections = [];
  const chapters = [];
  for (const aNum of [...groups.keys()].sort((a, b) => a - b)) {
    sections.push({
      sectionNumber: aNum,
      sectionType: 'Book',
      title: `Aranyaka ${aNum}`,
      transliteratedTitle: `Āraṇyakam ${aNum}`,
      sanskritTitle: `आरण्यकम् ${toIndicDigits(aNum)}`,
    });
    const aPages = sortSubpagesNumerically(groups.get(aNum));
    let localCh = 0;
    for (const p of aPages) {
      // Single page Aranyaka 2/3/4 may have internal Adhyayas
      const internal = p.title.split('/').length === 2
        ? splitByRegexMarkers(p.wikitext, /(?:^|\n)इति\s+[^\n]*?अध्यायः[^\n]*/gm, 'Adhyaya')
        : [];
      if (p.title.split('/').length === 2 && (p.wikitext || '').length > 12000 && internal.length < 2) {
        // Fallback split on प्रथमोऽध्यायः etc. or keep full Aranyaka
        const byAtha = splitByRegexMarkers(p.wikitext, /(?:^|\n)(?:[०-९\d.]+\s+)?(?:अथ\s+[^\n]*अध्यायः|[^\n]*(?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ)ोऽध्यायः)/gm, 'Adhyaya');
        if (byAtha.length >= 2) {
          for (const it of byAtha) {
            const ch = makeChapterObj(entry, {
              chapterNumber: chapters.length + 1,
              sectionNumber: aNum,
              localChapterNumber: localCh + 1,
              title: `Aranyaka ${aNum} Adhyaya ${localCh + 1}`,
              saTitle: it.heading,
              rawBody: it.body,
              sourceTitle: p.title,
            });
            if (ch) { localCh += 1; chapters.push(ch); }
          }
          continue;
        }
      }
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: aNum,
        localChapterNumber: localCh + 1,
        title: `Aranyaka ${aNum} Chapter ${localCh + 1}`,
        saTitle: p.title.split('/').pop(),
        rawBody: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
      if (ch) { localCh += 1; chapters.push(ch); }
    }
  }
  return { sections, chapters };
}

function parseTandyaBrahmana(pages, entry) {
  const real = pages.filter((p) => (cleanRemainingWikitext(p.wikitext).match(/[\u0900-\u097F]/g) || []).length >= 80);
  const scored = real.map((p) => {
    const clean = cleanRemainingWikitext(p.wikitext);
    const mHead = clean.match(/^(\d+(?:\.\d+)*)\s+/);
    const angleM = indicDigitsToAscii(clean).match(/^<(\d+\.\d+)/);
    let sortVal = 1;
    if (/\/अध्यायः\s*२५\/पञ्चदश/.test(p.title)) sortVal = 25.15;
    else if (angleM) sortVal = parseFloat(angleM[1]);
    else if (mHead) sortVal = parseFloat(mHead[1]);
    else if (p.title.endsWith('ताण्ड्य ब्राह्मणम्')) sortVal = 1.0;
    return { page: p, sortVal };
  }).sort((a, b) => a.sortVal - b.sortVal);

  const chapters = [];
  for (const item of scored) {
    const ch = makeChapterObj(entry, {
      chapterNumber: chapters.length + 1,
      title: `Chapter ${chapters.length + 1} (${item.page.title.split('/').pop()})`,
      saTitle: item.page.title.split('/').pop(),
      rawBody: item.page.wikitext,
      sourceTitle: item.page.title,
      sourceRevid: item.page.revid,
    });
    if (ch) chapters.push(ch);
  }
  return { sections: null, chapters };
}

function parseJaiminiyaBrahmana(pages, entry) {
  const leaves = pages.filter((p) => /काण्ड(?:म्)?\s*[०-९\d]+\//.test(p.title) && isSubstantialLeaf(p, ''));
  const groups = new Map();
  for (const p of leaves) {
    const m = indicDigitsToAscii(p.title).match(/काण्ड(?:म्)?\s*(\d+)\/(\d+)/);
    const k = m ? parseInt(m[1], 10) : 1;
    const startSec = m ? parseInt(m[2], 10) : 1;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ page: p, startSec });
  }
  const sections = [];
  const chapters = [];
  for (const k of [...groups.keys()].sort((a, b) => a - b)) {
    sections.push({
      sectionNumber: k,
      sectionType: 'Kanda',
      title: `Kanda ${k}`,
      transliteratedTitle: `Kāṇḍam ${k}`,
      sanskritTitle: `काण्डम् ${toIndicDigits(k)}`,
    });
    const list = groups.get(k).sort((a, b) => a.startSec - b.startSec);
    let localCh = 0;
    for (const it of list) {
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: k,
        localChapterNumber: localCh + 1,
        title: `Kanda ${k} Section ${it.page.title.split('/').pop()}`,
        saTitle: `काण्डम् ${toIndicDigits(k)} (${it.page.title.split('/').pop()})`,
        rawBody: it.page.wikitext,
        sourceTitle: it.page.title,
        sourceRevid: it.page.revid,
      });
      if (ch) { localCh += 1; chapters.push(ch); }
    }
  }
  return { sections, chapters };
}

function parsePatanjaliMahabhashya(pages, entry) {
  const leaves = pages.filter((p) => /\/पादः|पादः/.test(p.title) && isSubstantialLeaf(p, entry.saRootTitle));
  const groups = new Map();
  for (const p of leaves) {
    const [adPart, padaPart] = p.title.replace(/^महाभाष्यम्\//, '').split('/');
    const adNum = parseSanskritOrdinal(adPart) || 1;
    const pdNum = parseSanskritOrdinal(padaPart) || 1;
    if (!groups.has(adNum)) groups.set(adNum, []);
    groups.get(adNum).push({ adNum, pdNum, page: p });
  }
  const sections = [];
  const chapters = [];
  for (const adNum of [...groups.keys()].sort((a, b) => a - b)) {
    sections.push({
      sectionNumber: adNum,
      sectionType: 'Part',
      title: `Adhyaya ${adNum}`,
      transliteratedTitle: `Adhyāyaḥ ${adNum}`,
      sanskritTitle: `अध्यायः ${toIndicDigits(adNum)}`,
    });
    const list = groups.get(adNum).sort((a, b) => a.pdNum - b.pdNum);
    let localCh = 0;
    for (const it of list) {
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: adNum,
        localChapterNumber: localCh + 1,
        title: `Adhyaya ${adNum} Pada ${it.pdNum}`,
        saTitle: `अध्यायः ${toIndicDigits(adNum)} पादः ${toIndicDigits(it.pdNum)}`,
        rawBody: it.page.wikitext,
        sourceTitle: it.page.title,
        sourceRevid: it.page.revid,
      });
      if (ch) { localCh += 1; chapters.push(ch); }
    }
  }
  return { sections, chapters };
}

function parseSiddhantaKaumudi(pages, entry) {
  const bundles = sortSubpagesNumerically(pages.filter((p) => p.title !== entry.saRootTitle && isSubstantialLeaf(p, entry.saRootTitle)));
  const chapters = [];
  for (const p of bundles) {
    const raw = p.wikitext || '';
    const chunks = splitByRegexMarkers(raw, /^==+\s*([^=\n]+?)\s*==+$/gm, 'Prakarana');
    const items = chunks.length ? chunks : [{ heading: p.title.split('/').pop(), body: raw }];
    for (const it of items) {
      if (/स्रोतम्|बाह्य/.test(it.heading)) continue;
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        title: `Prakarana ${chapters.length + 1}`,
        saTitle: it.heading,
        rawBody: it.body,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
      if (ch) chapters.push(ch);
    }
  }
  return { sections: null, chapters };
}

function parseSectionedAyurveda(pages, entry, sthanaOrder) {
  const contentPages = pages.filter((p) => !p.title.endsWith(entry.saRootTitle || entry.saPrefix));
  const sthanaMap = new Map();
  for (const p of contentPages) {
    if ((cleanRemainingWikitext(p.wikitext).match(/[\u0900-\u097F]/g) || []).length < 80) continue;
    let matchedIdx = -1;
    for (let i = 0; i < sthanaOrder.length; i++) {
      if (sthanaOrder[i].test.test(p.title)) {
        matchedIdx = i + 1;
        break;
      }
    }
    if (matchedIdx === -1) matchedIdx = sthanaOrder.length;
    if (!sthanaMap.has(matchedIdx)) sthanaMap.set(matchedIdx, []);
    sthanaMap.get(matchedIdx).push(p);
  }

  const sections = [];
  const chapters = [];
  const ayuCleanOpts = { ayurvedaTag: entry.key === 'bhela_samhita' || entry.key === 'ashtanga_sangraha' };

  for (const sNum of [...sthanaMap.keys()].sort((a, b) => a - b)) {
    const def = sthanaOrder[sNum - 1] || { title: `Section ${sNum}`, saTitle: `भागः ${toIndicDigits(sNum)}` };
    sections.push({
      sectionNumber: sNum,
      sectionType: entry.sectionType === 'Book' ? 'Book' : 'Part',
      title: def.title,
      transliteratedTitle: def.translit || devanagariToIAST(def.saTitle),
      sanskritTitle: def.saTitle,
    });
    const list = sortSubpagesNumerically(sthanaMap.get(sNum));
    let localCh = 0;
    for (const p of list) {
      const raw = p.wikitext || '';
      // Split internal Adhyayas / Adhikaras where headings exist
      let chunks = splitByRegexMarkers(raw, /^==+\s*([^=\n]+?)\s*==+$/gm, 'Adhyaya');
      if (chunks.length < 2) {
        chunks = splitByRegexMarkers(
          raw,
          /(?:^|\n)(?:[:; \t]*(?:अथ[^\n]{2,55}(?:ध्यायः|धिकारः)|[^\n]{0,30}(?:प्रथम|द्वितीय|तृतीय|चतुर्थ|पञ्चम|षष्ठ|सप्तम|अष्टम|नवम|दशम|एकादश|द्वादश|त्रयोदश|चतुर्दश|पञ्चदश|षोडश|सप्तदश|अष्टादश|एकोनविंश|विंश)[^\n]{0,25}ऽध्यायः[^\n]*))/gm,
          'Adhyaya'
        );
      }
      if (chunks.length < 2 && entry.key === 'bhavaprakasha') {
        chunks = splitByRegexMarkers(raw, /(?:^|\n):?अथ[^\n]+धिकारः[^\n]*/gm, 'Adhikara');
      }
      const items = chunks.length >= 2 ? chunks : [{ heading: p.title.split('/').pop(), body: raw }];
      for (const it of items) {
        const ch = makeChapterObj(entry, {
          chapterNumber: chapters.length + 1,
          sectionNumber: sNum,
          localChapterNumber: localCh + 1,
          title: `${def.title} Ch. ${localCh + 1}`,
          saTitle: it.heading,
          rawBody: it.body,
          cleanOpts: ayuCleanOpts,
          sourceTitle: p.title,
          sourceRevid: p.revid,
        });
        if (ch) { localCh += 1; chapters.push(ch); }
      }
    }
  }
  return { sections, chapters };
}

function parsePanchatantra(pages, entry) {
  const tantraNames = [
    { num: 1, pat: /पञ्चतन्त्रम्\s*0[12]/, title: 'Tantra 1: Mitra-bheda', saTitle: 'प्रथमं तन्त्रम् — मित्रभेदः' },
    { num: 2, pat: /पञ्चतन्त्रम्\s*03/, title: 'Tantra 2: Mitra-samprapti', saTitle: 'द्वितीयं तन्त्रम् — मित्रसम्प्राप्तिः' },
    { num: 3, pat: /पञ्चतन्त्रम्\s*04/, title: 'Tantra 3: Kakolukiya', saTitle: 'तृतीयं तन्त्रम् — काकोलूकीयम्' },
    { num: 4, pat: /पञ्चतन्त्रम्\s*05/, title: 'Tantra 4: Labdhapranasha', saTitle: 'चतुर्थं तन्त्रम् — लब्धप्रणाशम्' },
    { num: 5, pat: /पञ्चतन्त्रम्\s*06/, title: 'Tantra 5: Aparikshitakaraka', saTitle: 'पञ्चमं तन्त्रम् — अपरीक्षितकारकम्' },
  ];
  const sections = tantraNames.map((t) => ({
    sectionNumber: t.num,
    sectionType: 'Book',
    title: t.title,
    transliteratedTitle: devanagariToIAST(t.saTitle),
    sanskritTitle: t.saTitle,
  }));
  const chapters = [];
  for (const t of tantraNames) {
    const matched = pages
      .filter((p) => t.pat.test(p.title) && isSubstantialLeaf(p, entry.saRootTitle))
      .sort((a, b) => a.title.localeCompare(b.title));
    let localCh = 0;
    for (const p of matched) {
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: t.num,
        localChapterNumber: localCh + 1,
        title: `Tantra ${t.num} Katha ${localCh + 1}`,
        saTitle: p.title,
        rawBody: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
      if (ch) { localCh += 1; chapters.push(ch); }
    }
  }
  return { sections, chapters };
}

function parseHitopadesha(pages, entry) {
  const books = [
    { num: 1, min: 1, max: 6, title: 'Book 1: Mitralabha', saTitle: 'मित्रलाभः' },
    { num: 2, min: 7, max: 13, title: 'Book 2: Suhridbheda', saTitle: 'सुहृद्भेदः' },
    { num: 3, min: 14, max: 18, title: 'Book 3: Vigraha', saTitle: 'विग्रहः' },
    { num: 4, min: 19, max: 25, title: 'Book 4: Sandhi', saTitle: 'सन्धिः' },
  ];
  const leaves = pages
    .filter((p) => /हितोपदेशः\s*[०-९\d]/.test(p.title) && !/०२,०३/.test(p.title))
    .map((p) => {
      const ascii = indicDigitsToAscii(p.title);
      const m = ascii.match(/(\d+)/);
      return { page: p, num: m ? parseInt(m[1], 10) : 99, sub: /[अक-ह]$/.test(p.title) ? 1 : 0 };
    })
    .sort((a, b) => a.num - b.num || a.sub - b.sub);

  const sections = books.map((b) => ({
    sectionNumber: b.num,
    sectionType: 'Book',
    title: b.title,
    transliteratedTitle: devanagariToIAST(b.saTitle),
    sanskritTitle: b.saTitle,
  }));
  const chapters = [];
  for (const b of books) {
    const subset = leaves.filter((l) => l.num >= b.min && l.num <= b.max);
    let localCh = 0;
    for (const item of subset) {
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        sectionNumber: b.num,
        localChapterNumber: localCh + 1,
        title: `${b.title.split(':')[1].trim()} Ch. ${localCh + 1}`,
        saTitle: item.page.title,
        rawBody: item.page.wikitext,
        sourceTitle: item.page.title,
        sourceRevid: item.page.revid,
      });
      if (ch) { localCh += 1; chapters.push(ch); }
    }
  }
  return { sections, chapters };
}

function parseSingleOrMultiChapterFlat(pages, entry) {
  const dottedKeys = new Set(['vidura_niti', 'niti_shataka', 'sringara_shataka', 'surya_siddhanta', 'saundarya_lahari', 'shiva_mahimna_stotram']);
  const cleanOpts = { dottedVerse: dottedKeys.has(entry.key) };
  const rootTitle = entry.saRootTitle || entry.saPrefix;
  const subpages = sortSubpagesNumerically(pages.filter((p) => isSubstantialLeaf(p, rootTitle)));

  const chapters = [];
  if (subpages.length >= 2 && entry.fetchMode !== 'exact') {
    for (const p of subpages) {
      const raw = p.wikitext || '';
      if (entry.key === 'uddhava_gita' || (subpages.length <= 7 && /अथ\s+[^\n]*ऽ?ध्यायः/.test(raw) && raw.length > 15000)) {
        const subChunks = splitByRegexMarkers(raw, /(?:^|\n)अथ\s+[^\n]*?ऽ?ध्यायः[^\n]*/gm, 'Adhyaya');
        if (subChunks.length >= 2) {
          for (const it of subChunks) {
            const ch = makeChapterObj(entry, {
              chapterNumber: chapters.length + 1,
              title: `Adhyaya ${chapters.length + 1}`,
              saTitle: it.heading,
              rawBody: it.body,
              cleanOpts,
              sourceTitle: p.title,
              sourceRevid: p.revid,
            });
            if (ch) chapters.push(ch);
          }
          continue;
        }
      }
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        title: p.title.split('/').pop(),
        saTitle: p.title.split('/').pop(),
        rawBody: raw,
        cleanOpts,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
      if (ch) chapters.push(ch);
    }
    if (chapters.length) return { sections: null, chapters };
  }

  // Single-page (possibly with == headings or Adhyaya/Pada delimiters)
  const mainPage = pages.find((p) => (cleanRemainingWikitext(p.wikitext).match(/[\u0900-\u097F]/g) || []).length >= 80) || pages[0];
  const raw = mainPage?.wikitext || '';

  let chunks = [];
  if (/madhava_nidana|sukraniti|ashtavakra_gita|avadhuta_gita|chanakya_niti|vidura_niti/.test(entry.key)) {
    chunks = splitByRegexMarkers(raw, /^==+\s*([^=\n]+?)\s*==+$/gm, 'Chapter');
  } else if (entry.key === 'atharvaveda_pratisakhya') {
    const clean = cleanRemainingWikitext(raw);
    const ends = [...clean.matchAll(/इति\s+([^\n]+?पादः|[^\n]*प्रपाठक[^\n]*)/g)];
    if (ends.length >= 2) {
      let prev = 0;
      for (const m of ends) {
        const chunk = clean.slice(prev, m.index).trim();
        prev = m.index + m[0].length;
        if ((chunk.match(/[\u0900-\u097F]/g) || []).length >= 40) {
          chunks.push({ heading: m[1].trim(), body: chunk });
        }
      }
    }
  } else if (entry.key === 'vaitana_srautasutra') {
    chunks = splitByRegexMarkers(raw, /(?:^|\n)अथ\s+([^\n]{4,70})/gm, 'Kandika');
    if (chunks.length < 2) chunks = [];
  } else if (entry.key === 'vishnu_sahasranama' || entry.key === 'lalita_sahasranama') {
    chunks = splitByRegexMarkers(raw, /^==+\s*([^=\n]+?)\s*==+$/gm, 'Section');
  }

  if (chunks.length >= 2) {
    for (const it of chunks) {
      const ch = makeChapterObj(entry, {
        chapterNumber: chapters.length + 1,
        title: `Chapter ${chapters.length + 1}`,
        saTitle: it.heading,
        rawBody: it.body,
        cleanOpts,
        sourceTitle: mainPage?.title,
        sourceRevid: mainPage?.revid,
      });
      if (ch) chapters.push(ch);
    }
    if (chapters.length) return { sections: null, chapters };
  }

  const single = makeChapterObj(entry, {
    chapterNumber: 1,
    title: entry.title,
    saTitle: entry.sanskritTitle,
    rawBody: raw,
    cleanOpts,
    sourceTitle: mainPage?.title,
    sourceRevid: mainPage?.revid,
  });
  return { sections: null, chapters: single ? [single] : [] };
}

function parseRemainingCanonBook(entry) {
  const cached = loadSaCache(entry.key);
  const pages = dedupePages(cached.pages || []);

  let result;
  switch (entry.key) {
    case 'taittiriya_brahmana':
      result = parseTaittiriyaBrahmana(pages, entry);
      break;
    case 'taittiriya_aranyaka':
      result = parseTaittiriyaAranyaka(pages, entry);
      break;
    case 'satapatha_brahmana':
      result = parseSatapathaBrahmana(pages, entry);
      break;
    case 'aitareya_brahmana':
      result = parseAitareyaBrahmana(pages, entry);
      break;
    case 'aitareya_aranyaka':
      result = parseAitareyaAranyaka(pages, entry);
      break;
    case 'tandya_brahmana':
      result = parseTandyaBrahmana(pages, entry);
      break;
    case 'jaiminiya_brahmana':
      result = parseJaiminiyaBrahmana(pages, entry);
      break;
    case 'patanjali_mahabhashya':
      result = parsePatanjaliMahabhashya(pages, entry);
      break;
    case 'siddhanta_kaumudi':
      result = parseSiddhantaKaumudi(pages, entry);
      break;
    case 'charaka_samhita':
      result = parseSectionedAyurveda(pages, entry, [
        { test: /सूत्रस्थान/, title: 'Sutra Sthana', saTitle: 'सूत्रस्थानम्' },
        { test: /निदानस्थान/, title: 'Nidana Sthana', saTitle: 'निदानस्थानम्' },
        { test: /विमानस्थान/, title: 'Vimana Sthana', saTitle: 'विमानस्थानम्' },
        { test: /शारीरस्थान/, title: 'Sharira Sthana', saTitle: 'शारीरस्थानम्' },
        { test: /इन्द्रियस्थान/, title: 'Indriya Sthana', saTitle: 'इन्द्रियस्थानम्' },
        { test: /चिकित्सास्थान/, title: 'Chikitsa Sthana', saTitle: 'चिकित्सास्थानम्' },
        { test: /कल्पस्थान/, title: 'Kalpa Sthana', saTitle: 'कल्पस्थानम्' },
        { test: /सिद्धिस्थान/, title: 'Siddhi Sthana', saTitle: 'सिद्धिस्थानम्' },
      ]);
      break;
    case 'sarngadhara_samhita':
      result = parseSectionedAyurveda(pages, entry, [
        { test: /पूर्वखण्ड/, title: 'Purva Khanda', saTitle: 'पूर्वखण्डम्' },
        { test: /मध्यखण्ड/, title: 'Madhyama Khanda', saTitle: 'मध्यखण्डम्' },
        { test: /उत्तरखण्ड/, title: 'Uttara Khanda', saTitle: 'उत्तरखण्डम्' },
        { test: /परिशिष्ट/, title: 'Parishishta', saTitle: 'परिशिष्टम्' },
      ]);
      break;
    case 'bhavaprakasha':
      result = parseSectionedAyurveda(pages, entry, [
        { test: /निघण्टु/, title: 'Purvakhanda: Nighantu', saTitle: 'भावप्रकाशनिघण्टुः' },
        { test: /पूर्वखण्डे\s*प्रकरण/, title: 'Purvakhanda Pt. 1', saTitle: 'पूर्वखण्डः' },
        { test: /परिभाषादि/, title: 'Purvakhanda Pt. 2', saTitle: 'परिभाषादिप्रकरणम्' },
        { test: /मध्यखण्ड/, title: 'Madhyakhanda', saTitle: 'मध्यखण्डम्' },
        { test: /उत्तरखण्ड/, title: 'Uttarakhanda', saTitle: 'उत्तरखण्डम्' },
      ]);
      break;
    case 'kasyapa_samhita_ayurveda':
      result = parseSectionedAyurveda(pages, entry, [
        { test: /सूत्रस्थान/, title: 'Sutra Sthana', saTitle: 'सूत्रस्थानम्' },
        { test: /शारीरस्थान/, title: 'Sharira Sthana', saTitle: 'शारीरस्थानम्' },
        { test: /इन्द्रियस्थान/, title: 'Indriya Sthana', saTitle: 'इन्द्रियस्थानम्' },
        { test: /चिकित्सास्थान/, title: 'Chikitsa Sthana', saTitle: 'चिकित्सास्थानम्' },
        { test: /सिद्ध?स्थान/, title: 'Siddhi Sthana', saTitle: 'सिद्धिस्थानम्' },
        { test: /कल्पस्थान/, title: 'Kalpa Sthana', saTitle: 'कल्पस्थानम्' },
        { test: /विमानस्थान/, title: 'Vimana Sthana', saTitle: 'विमानस्थानम्' },
        { test: /खिलस्थान/, title: 'Khila Sthana', saTitle: 'खिलस्थानम्' },
      ]);
      break;
    case 'bhela_samhita':
      result = parseSectionedAyurveda(pages, entry, [
        { test: /सूत्रस्थान/, title: 'Sutra Sthana', saTitle: 'सूत्रस्थानम्' },
        { test: /निदानस्थान/, title: 'Nidana Sthana', saTitle: 'निदानस्थानम्' },
        { test: /विमानस्थान/, title: 'Vimana Sthana', saTitle: 'विमानस्थानम्' },
        { test: /शारीरस्थान/, title: 'Sharira Sthana', saTitle: 'शारीरस्थानम्' },
        { test: /इन्द्रियस्थान/, title: 'Indriya Sthana', saTitle: 'इन्द्रियस्थानम्' },
        { test: /चिकित्सास्थान/, title: 'Chikitsa Sthana', saTitle: 'चिकित्सास्थानम्' },
        { test: /कल्पस्थान/, title: 'Kalpa Sthana', saTitle: 'कल्पस्थानम्' },
        { test: /सिद्धिस्थान/, title: 'Siddhi Sthana', saTitle: 'सिद्धिस्थानम्' },
      ]);
      break;
    case 'ashtanga_sangraha':
      result = parseSectionedAyurveda(pages, entry, [
        { test: /सूत्रस्थान/, title: 'Sutra Sthana', saTitle: 'सूत्रस्थानम्' },
        { test: /शरीरस्थान|शारीरस्थान/, title: 'Sharira Sthana', saTitle: 'शारीरस्थानम्' },
        { test: /निदानस्थान/, title: 'Nidana Sthana', saTitle: 'निदानस्थानम्' },
        { test: /चिकित्सितस्थान/, title: 'Chikitsita Sthana', saTitle: 'चिकित्सितस्थानम्' },
        { test: /कल्पस्थान/, title: 'Kalpa Sthana', saTitle: 'कल्पस्थानम्' },
        { test: /उत्तरस्थान/, title: 'Uttara Sthana', saTitle: 'उत्तरस्थानम्' },
      ]);
      break;
    case 'panchatantra':
      result = parsePanchatantra(pages, entry);
      break;
    case 'hitopadesha':
      result = parseHitopadesha(pages, entry);
      break;
    default:
      result = parseSingleOrMultiChapterFlat(pages, entry);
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
  normalizeVedicAndPua,
  cleanRemainingWikitext,
  parseRemainingCanonBook,
};
