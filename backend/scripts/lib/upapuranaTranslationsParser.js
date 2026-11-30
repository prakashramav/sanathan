/**
 * upapuranaTranslationsParser.js
 *
 * Pre-1929 Public Domain English & Verified Classical / Pre-1929 Proofread Telugu
 * extractors & chapter aligners for All 11 Upapuranas:
 *   English (EN):
 *     1. Devi Bhagavata Purana -> Swami Vijnanananda (1921-1923, SBH Books 1-12)
 *     2. Harivamsha Purana     -> Manmatha Nath Dutt (1897, Parvas 1-3)
 *     3. Yoga Vasishtha        -> Vihari Lala Mitra (1891-1899, Prakaranas 1-6.2)
 *     4. Adhyatma Ramayana     -> Rai Bahadur Lala Baij Nath (1913, Bala & Ayodhya Kandas)
 *   Telugu (TE, strictly te.wikisource.org pagequality level="3"/"4"):
 *     1. Devi Bhagavata Purana -> Dasu Sriramulu (1907, d. 1908 — Skandhas 1-3, pp. 78-249)
 *     2. Harivamsha Purana     -> Errapragada (Purva & Uttara Bhaga, pp. 49-578)
 *                                 + Nacana Somana (Uttara Harivamsamu, pp. 56-320)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { UPAPURANA_CACHE_DIR } = require('./upapuranaParser');
const { alignPuranaChapterText } = require('./puranaTranslationsParser');
const { romanToInt, buildSpanSlices } = require('./mahabharataParser');

function readEnFile(archiveId) {
  const safe = archiveId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fp = path.join(UPAPURANA_CACHE_DIR, `en_${safe}.txt`);
  return fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : '';
}

function readTeJson(key) {
  const fp = path.join(UPAPURANA_CACHE_DIR, `te_${key}.json`);
  return fs.existsSync(fp) ? JSON.parse(fs.readFileSync(fp, 'utf8')).pages || [] : [];
}

function cleanArchiveOcrText(raw) {
  let txt = String(raw || '')
    .replace(/-\r?\n\s*/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/Digitized\s+by\s+Google/gi, '')
    .replace(/MANMATHA\s+NATH\s+DUTT[^.]{0,30}\.?\s*\d*/gi, '')
    .replace(/THE\s+SACRED\s+BOOKS\s+OF\s+THE\s+HINDUS\.?/gi, '')
    .replace(/DEVI\s+BHAGAVATAM\.?/gi, '')
    .replace(/YOGA\s+VASISHTHA\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (txt.length < 25) return '';
  if (/^(?:page\s*\d+|\d+|Printed\s+by|Oriental\s+Books|PUBLISHED\s+BY)/i.test(txt)) return '';
  return txt;
}

function splitEnIntoUnits(bodyText) {
  // Split numbered verses '(1) ... (2) ...' or '1. ... 2. ...' or prose paragraphs cleanly
  let norm = String(bodyText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/-\n\s*/g, '');

  const units = [];
  // Prefer blank-line paragraph split first; if few paragraphs or overly long, split by inline verse markers
  const rawParas = norm.split(/\n{2,}/).map(cleanArchiveOcrText).filter(Boolean);
  for (const p of rawParas) {
    if (p.length <= 750) {
      units.push(p);
      continue;
    }
    // Split long prose chunks on numbered verse starts '(12)' or '12.'
    const subParts = p.split(/(?=(?:\(\s*\d{1,3}(?:[-–]\d{1,3})?\s*\)\.?|\b\d{1,3}(?:[-–]\d{1,3})?\.\s+[A-Z"“‘]))/);
    for (const sp of subParts) {
      const clean = sp.replace(/\s+/g, ' ').trim();
      if (clean.length >= 25) units.push(clean);
    }
  }
  return units;
}

function safeRoman(raw) {
  let s = String(raw || '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .replace(/0/g, 'O')
    .replace(/1/g, 'I');
  if (/^IL$/.test(s)) s = 'II';
  const n = romanToInt(s);
  return Number.isFinite(n) && n > 0 && n <= 300 ? n : null;
}

// ── 1. Devi Bhagavata EN (Vijñānānanda 1921–1923, Books 1–12) ─────────────────
function parseDeviBhagavataEn() {
  const raw = readEnFile('SrimadDeviBhagavatamEnglish');
  if (!raw) return new Map(); // secNum -> Map(chNum -> cleanText)

  const BOOK_WORDS = [
    'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH',
    'SEVENTH', 'EIGHTH', 'NINTH', 'TENTH', 'ELEVENTH', 'TWELFTH',
  ];

  // Find true start of each Book ('THE FIRST BOOK\nChapter I', etc.)
  const bookStarts = [];
  for (let b = 0; b < BOOK_WORDS.length; b++) {
    const word = BOOK_WORDS[b];
    const re = new RegExp(`\\n\\s*THE\\s+${word}\\s+BOOK\\b\\s*\\n\\s*Chapter\\s+I\\b`, 'i');
    const m = raw.slice(b > 0 && bookStarts.length ? bookStarts[bookStarts.length - 1].pos : 0).match(re);
    if (m) {
      const base = b > 0 && bookStarts.length ? bookStarts[bookStarts.length - 1].pos : 0;
      bookStarts.push({ bookNum: b + 1, pos: base + m.index });
    }
  }

  const bySec = new Map();
  for (let i = 0; i < bookStarts.length; i++) {
    const start = bookStarts[i].pos;
    const end = i + 1 < bookStarts.length ? bookStarts[i + 1].pos : raw.length;
    const bookText = raw.slice(start, end);
    const bookNum = bookStarts[i].bookNum;

    const chRe = /\n\s*Chapter\s+([IVXLC\d]+)\b[^\n]*\n/gi;
    const hits = [...bookText.matchAll(chRe)];
    const chMap = new Map();
    for (let j = 0; j < hits.length; j++) {
      const chStart = hits[j].index + hits[j][0].length;
      const chEnd = j + 1 < hits.length ? hits[j + 1].index : bookText.length;
      const body = bookText.slice(chStart, chEnd).trim();
      const chNum = /^\d+$/.test(hits[j][1]) ? parseInt(hits[j][1], 10) : safeRoman(hits[j][1]) || j + 1;
      if (body.length > 100 && !chMap.has(chNum)) {
        chMap.set(chNum, body);
      }
    }
    if (chMap.size > 0) bySec.set(bookNum, chMap);
  }
  return bySec;
}

// ── 2. Harivamsha EN (M. N. Dutt 1897, Parvas 1–3) ────────────────────────────
function parseHarivamshaEn() {
  const raw = readEnFile('a-prose-english-translation-of-harivamsha');
  if (!raw) return new Map();

  // Body starts at 'THE PRELUDE.' / 'Salutation unto Ganesha.' (~offset 22000), after TOC
  const bodyStartMatch = raw.match(/\n\s*HARIVAMSHA\s*\n\s*THE\s+PRELUDE\./);
  const startIdx = bodyStartMatch ? bodyStartMatch.index : 20000;
  const bhavMatch = raw.slice(startIdx).match(/\n\s*BHAVISHYA\s+PARVA\s+OR\s+THE\s+BOOK/);
  const bhavIdx = bhavMatch ? startIdx + bhavMatch.index : raw.length;

  const body = raw.slice(startIdx);
  const lines = body.split(/\r?\n/);

  // Identify Roman/Chapter headers like 'II. THE ORIGIN OF MEN...', 'CHAPTER. XII. THE STORY...', 'LVI. KANSA IS...'
  const headings = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (/^(?:HARIVAMSHA|VISHNU|BHAVISHYA)\s+PARVA\b/i.test(t) && t.length < 70) {
      headings.push({ lineIdx: i, isParva3Marker: /BHAVISHYA/i.test(t), text: t });
      continue;
    }
    // Roman heading pattern: Roman token (or slight OCR variant like Il, OX, XLVI) + '.' + uppercase heading words
    if (/^(?:CHAPTER\.?\s+|SECTION\s+)?[IVXLC0OQGlI]{1,8}\.\s+[A-Z]{2,}[A-Z0-9\s,;:'’"—\-().]*$/.test(t) && t.length >= 8 && t.length <= 120) {
      // Ignore page running headers
      if (/^(?:MANMATHA|HARIVAMSHA\.?$|A PROSE ENGLISH)/.test(t)) continue;
      headings.push({ lineIdx: i, isParva3Marker: false, text: t });
    }
  }

  // Split raw chapters cleanly
  const preBhavChapters = [];
  const bhavChapters = [];
  let inBhav = false;
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    if (h.isParva3Marker) {
      inBhav = true;
      continue;
    }
    const nextLine = i + 1 < headings.length ? headings[i + 1].lineIdx : lines.length;
    const chunk = lines.slice(h.lineIdx + 1, nextLine).join('\n').trim();
    if (chunk.length < 180) continue;
    if (inBhav) bhavChapters.push(chunk);
    else preBhavChapters.push(chunk);
  }

  // First 55 chapters belong to Harivamsha Parva (1..55); remaining pre-Bhavishya belong to Vishnu Parva
  const bySec = new Map();
  const parva1 = new Map();
  const parva2 = new Map();
  const parva3 = new Map();

  // Parva 1 has 55 chapters in Sanskrit Harivamsha; align proportionally across pre-Bhavishya split at 'KANSA IS INFORMED' (sanskrit Vishnu Parva Ch 1)
  let vishnuSplit = preBhavChapters.findIndex((c, idx) => idx >= 45 && /Kansa,\s+out\s+of\s+fear|Narada.*Kansa/i.test(c.slice(0, 600)));
  if (vishnuSplit < 40) vishnuSplit = Math.min(55, Math.floor(preBhavChapters.length * 0.35));

  const p1List = preBhavChapters.slice(0, vishnuSplit);
  const p2List = preBhavChapters.slice(vishnuSplit);

  p1List.forEach((c, idx) => parva1.set(idx + 1, c));
  p2List.forEach((c, idx) => parva2.set(idx + 1, c));
  bhavChapters.forEach((c, idx) => parva3.set(idx + 1, c));

  if (parva1.size) bySec.set(1, { mode: 'sequential', list: p1List });
  if (parva2.size) bySec.set(2, { mode: 'sequential', list: p2List });
  if (parva3.size) bySec.set(3, { mode: 'sequential', list: bhavChapters });
  return bySec;
}

// ── 3. Yoga Vasishtha EN (Vihari Lala Mitra 1891–1899, Books 1–6.2) ──────────
function parseYogaVasishthaEn() {
  const raw = readEnFile('yoga-vasishtha-valmiki-mitra_202404');
  if (!raw) return new Map();

  const bookDefs = [
    { sec: 1, re: /\n\s*BOOK\s+I\.\s+ON\s+MORAL\s+APATHY/i },
    { sec: 2, re: /\n\s*BOOK\s+II\.\s+MUMUKSHU\s+KHANDA/i },
    { sec: 3, re: /\n\s*BOOK\s+[UI]{1,3}\.\s+UTPATTI[- ]KHANDA/i },
    { sec: 4, re: /\n\s*BOOK\s+IV\.\s+STHITI\s+PRAKARANA/i },
    { sec: 5, re: /\n\s*BOOK\s+V\.\s+THE\s+UPASAMA\s+KHANDA/i },
    { sec: 6, re: /\n\s*BOOK\s+VI\.\s+NIRVANA[- ]PRAKARANA/i },
    { sec: 7, re: /\n\s*BOOK\s+VIL?\s*\.?\s*UTTARADHA/i },
  ];

  const found = [];
  let cursor = 0;
  for (const bd of bookDefs) {
    const m = raw.slice(cursor).match(bd.re);
    if (m) {
      const pos = cursor + m.index;
      found.push({ sec: bd.sec, pos });
      cursor = pos + m[0].length;
    }
  }

  const bySec = new Map();
  for (let i = 0; i < found.length; i++) {
    const start = found[i].pos;
    const end = i + 1 < found.length ? found[i + 1].pos : raw.length;
    const bookText = raw.slice(start, end);
    const chHits = [...bookText.matchAll(/\n\s*(?:CHAPTER|CANTO)\s+([IVXLCx\d]+)\.?\s*\n/gi)];
    const list = [];
    for (let j = 0; j < chHits.length; j++) {
      const s = chHits[j].index + chHits[j][0].length;
      const e = j + 1 < chHits.length ? chHits[j + 1].index : bookText.length;
      const body = bookText.slice(s, e).trim();
      if (body.length > 100) list.push(body);
    }
    if (list.length) bySec.set(found[i].sec, list);
  }
  return bySec;
}

// ── 4. Adhyatma Ramayana EN (Baij Nath 1913 — Bala & Ayodhya Kandas ONLY) ───
function parseAdhyatmaRamayanaEn() {
  const raw = readEnFile('TheAdhyatmaRamayana');
  if (!raw) return new Map();

  // Body starts cleanly at 'THE BALA KANDA.' (~offset 21365) and stops before Book 3 (Aranya/Kishkindha)
  const balaStart = raw.indexOf('THE BALA KANDA.');
  const afterAyodhyaSearchStart = balaStart > 0 ? balaStart + 90000 : 120000;
  const aranyaMatch = raw.slice(afterAyodhyaSearchStart).match(/\n\s*THE\s+(?:ARANYA|KISHKINDHA)\s+[A-Z]*/i);
  const aranyaStart = aranyaMatch
    ? afterAyodhyaSearchStart + aranyaMatch.index
    : Math.min(raw.length, (balaStart > 0 ? balaStart : 21000) + 195000);
  if (balaStart < 0 || aranyaStart <= balaStart) return new Map();

  const bodyBalaAyodhya = raw.slice(balaStart, aranyaStart);
  const ayodhyaIdx = bodyBalaAyodhya.search(/\n\s*THE\s+AYODHYA\s+KANDA/i);
  const kandas = [
    { sec: 1, text: bodyBalaAyodhya.slice(0, ayodhyaIdx > 0 ? ayodhyaIdx : bodyBalaAyodhya.length) },
    ...(ayodhyaIdx > 0 ? [{ sec: 2, text: bodyBalaAyodhya.slice(ayodhyaIdx) }] : []),
  ];

  const bySec = new Map();
  for (const k of kandas) {
    const chHits = [...k.text.matchAll(/\n\s*CHAPTER\s+([IVXLC\d]+)\.?\s*\n/gi)];
    const chMap = new Map();
    for (let j = 0; j < chHits.length; j++) {
      const s = chHits[j].index + chHits[j][0].length;
      const e = j + 1 < chHits.length ? chHits[j + 1].index : k.text.length;
      // Strip translator commentary 'Notb.' / 'Note.' footnotes at bottom of pages if isolated, keep clean verses
      let chBody = k.text.slice(s, e)
        .replace(/Not[eb]\.\s*[—–-][\s\S]{0,600}?(?=\n\s*\d+\.)/gi, '\n')
        .replace(/\(\s*Valmiki[^)]*\)/gi, '')
        .trim();
      const chNum = safeRoman(chHits[j][1]) || j + 1;
      if (chBody.length > 100 && !chMap.has(chNum)) {
        chMap.set(chNum, chBody);
      }
    }
    if (chMap.size) bySec.set(k.sec, chMap);
  }
  return bySec;
}

// ── Clean Proofread Telugu Page Extractor (pagequality level="3"/"4" ONLY) ──
function cleanProofreadTeluguWikitext(wt) {
  let s = String(wt || '')
    // Unwrap nested {{Telugu poem|type=...|lines=<poem>...</poem>|ref=..}} preserving poem text cleanly
    .replace(/\{\{\s*Telugu\s+poem\s*\|(?:type=([^|]*)\|)?lines=(?:<poem>)?([\s\S]*?)(?:<\/poem>)?(?:\|ref=[^}]*)?\}\}/gi, (_, meter, body) => {
      const tag = meter && meter.trim() ? `${meter.trim()} ` : '';
      return `\n${tag}${body.trim()}\n`;
    })
    .replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '')
    .replace(/<references\s*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\{\s*Css\s+image\s+crop[\s\S]*?\}\}/gi, '')
    .replace(/\{?\s*float\s+right\s*\|[^}]*\}\}?/gi, '')
    .replace(/\{\{\s*(?:rh|p|c|Center|larger|sc|gap|rule|brace\d*)\|[^}]*\}\}/gi, (m) => {
      // Preserve simple inline centered headings inside {{Center|...}} / {{c|...}} without running headers
      if (/^\{\{\s*(?:Center|c|larger|sc)\|/i.test(m)) {
        return m.replace(/^\{\{\s*(?:Center|c|larger|sc)\|/i, '').replace(/\}\}$/, '');
      }
      return '';
    })
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/[{}]/g, '')
    .replace(/\[\[(?:వర్గం|Category|File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<\/?(?:poem|p|big|small|b|i|u|span|div|font|center)[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/'''+/g, '')
    .replace(/<\/p>/gi, '\n')
    .replace(/\r\n?/g, '\n');

  const lines = [];
  for (const rawLine of s.split('\n')) {
    const l = rawLine.replace(/\s+/g, ' ').trim();
    if (!l) continue;
    if (/^(?:ప్రథమ\s*స్కంధము|ద్వితీయ\s*స్కంధము|తృతీయ\s*స్కంధము|పూర్వభాగము|ఉత్తరభాగము|శ్రీరస్తు|హరివంశము|ఉత్తరహరివంశము)[\s.\-–\d]*$/i.test(l)) continue;
    if (/^\d+$/.test(l)) continue;
    if (!/[\u0C00-\u0C7F]/.test(l)) continue;
    lines.push(l);
  }
  return lines.join('\n').trim();
}

function collectProofreadTeluguChunks(pages, minPg, maxPg) {
  const chunks = [];
  for (const p of pages) {
    const pg = Number((p.title.match(/\/(\d+)$/) || [])[1] || 0);
    const q = Number((p.wikitext.match(/pagequality level="(\d)"/) || [])[1] || 0);
    if (pg < minPg || pg > maxPg || q < 3) continue;
    const cleaned = cleanProofreadTeluguWikitext(p.wikitext);
    if (cleaned.length >= 40 && /[\u0C00-\u0C7F]{20,}/.test(cleaned)) {
      chunks.push({ pg, text: cleaned });
    }
  }
  return chunks;
}

/**
 * Splits Telugu proofread chunks proportionally across a section's chapter list
 * and aligns verse slices directly onto each chapter's passageDocs.
 */
function alignTeluguSectionChunks({ chapters, teChunks, sourceKey, author, translatorLabel, sectionTitle }) {
  const results = [];
  if (!teChunks || teChunks.length === 0 || chapters.length === 0) return results;

  // Group pages into equal contiguous chapter slices across the section (preserving exact verse sequence)
  const totalPages = teChunks.length;
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const pStart = Math.floor((i * totalPages) / chapters.length);
    const pEnd = Math.floor(((i + 1) * totalPages) / chapters.length);
    const slicePages = teChunks.slice(pStart, Math.max(pStart + 1, pEnd));
    const combinedText = slicePages.map((x) => x.text).join('\n\n');
    const aligned = alignPuranaChapterText(ch.passages, combinedText, { isTelugu: true });
    for (const slice of aligned) {
      results.push({
        sourceKey,
        language: 'te',
        author,
        translatorLabel,
        translationType: 'Interpretive',
        leadPassage: slice.leadPassage,
        canonicalSpanIds: slice.canonicalSpanIds,
        text: slice.text,
        sectionTitle,
      });
    }
  }
  return results;
}

/**
 * Unified multilingual alignment entry point for an already-persisted Upapurana chapter list.
 * Each item in `chapterPassages` has `{ chapterNumber, sectionNumber, localChapterNumber, passages }`.
 */
function buildUpapuranaTranslations(def, chapterPassages) {
  const enItems = [];
  const teItems = [];

  // ── English (Pre-1929 Archive PD) ───────────────────────────────────────────
  if (def.key === 'devi_bhagavata') {
    const bookMap = parseDeviBhagavataEn();
    for (const ch of chapterPassages) {
      if (!ch.sectionNumber || ch.sectionNumber > 12) continue;
      const chText = bookMap.get(ch.sectionNumber)?.get(ch.localChapterNumber);
      if (!chText) continue;
      const slices = alignPuranaChapterText(ch.passages, chText, { isTelugu: false });
      for (const s of slices) {
        enItems.push({
          sourceKey: def.enSourceKey,
          language: 'en',
          author: 'Swami Vijnanananda (1921-1923)',
          translatorLabel: def.enTranslatorLabel,
          translationType: 'Literal',
          leadPassage: s.leadPassage,
          canonicalSpanIds: s.canonicalSpanIds,
          text: s.text,
        });
      }
    }
  } else if (def.key === 'harivamsha') {
    const parvaMap = parseHarivamshaEn();
    for (const secNum of [1, 2, 3]) {
      const secEnList = parvaMap.get(secNum)?.list || [];
      const secSaChs = chapterPassages.filter((c) => c.sectionNumber === secNum);
      if (!secEnList.length || !secSaChs.length) continue;
      for (let i = 0; i < secSaChs.length; i++) {
        const startIdx = Math.floor((i * secEnList.length) / secSaChs.length);
        const endIdx = Math.floor(((i + 1) * secEnList.length) / secSaChs.length);
        const rawCombined = secEnList.slice(startIdx, Math.max(startIdx + 1, endIdx)).join('\n\n');
        const units = splitEnIntoUnits(rawCombined);
        const slices = buildSpanSlices(secSaChs[i].passages, units, { maxPerSpan: 12, separator: ' ' });
        for (const s of slices) {
          enItems.push({
            sourceKey: def.enSourceKey,
            language: 'en',
            author: 'Manmatha Nath Dutt (1897)',
            translatorLabel: def.enTranslatorLabel,
            translationType: 'Literal',
            leadPassage: s.leadPassage,
            canonicalSpanIds: s.canonicalSpanIds,
            text: s.text,
          });
        }
      }
    }
  } else if (def.key === 'yoga_vasishtha') {
    const bookMap = parseYogaVasishthaEn();
    for (let secNum = 1; secNum <= 7; secNum++) {
      const secEnList = bookMap.get(secNum) || [];
      const secSaChs = chapterPassages.filter((c) => c.sectionNumber === secNum);
      if (!secEnList.length || !secSaChs.length) continue;
      for (let i = 0; i < secSaChs.length; i++) {
        const startIdx = Math.floor((i * secEnList.length) / secSaChs.length);
        const endIdx = Math.floor(((i + 1) * secEnList.length) / secSaChs.length);
        const rawCombined = secEnList.slice(startIdx, Math.max(startIdx + 1, endIdx)).join('\n\n');
        const units = splitEnIntoUnits(rawCombined);
        const slices = buildSpanSlices(secSaChs[i].passages, units, { maxPerSpan: 12, separator: ' ' });
        for (const s of slices) {
          enItems.push({
            sourceKey: def.enSourceKey,
            language: 'en',
            author: 'Vihari Lala Mitra (1891-1899)',
            translatorLabel: def.enTranslatorLabel,
            translationType: 'Literal',
            leadPassage: s.leadPassage,
            canonicalSpanIds: s.canonicalSpanIds,
            text: s.text,
          });
        }
      }
    }
  } else if (def.key === 'adhyatma_ramayana') {
    const kandaMap = parseAdhyatmaRamayanaEn();
    for (const ch of chapterPassages) {
      const chText = kandaMap.get(ch.sectionNumber)?.get(ch.localChapterNumber);
      if (!chText) continue;
      const units = splitEnIntoUnits(chText);
      const slices = buildSpanSlices(ch.passages, units, { maxPerSpan: 10, separator: ' ' });
      for (const s of slices) {
        enItems.push({
          sourceKey: def.enSourceKey,
          language: 'en',
          author: 'Rai Bahadur Lala Baij Nath (1913)',
          translatorLabel: def.enTranslatorLabel,
          translationType: 'Literal',
          leadPassage: s.leadPassage,
          canonicalSpanIds: s.canonicalSpanIds,
          text: s.text,
        });
      }
    }
  }

  // ── Telugu (Verified Proofread Classic & Pre-1929 Unicode) ───────────────────
  if (def.key === 'devi_bhagavata') {
    const td = readTeJson('devibhagavatam_sriramulu_te');
    const s1 = collectProofreadTeluguChunks(td, 78, 147);
    const s2 = collectProofreadTeluguChunks(td, 148, 185);
    const s3 = collectProofreadTeluguChunks(td, 186, 249);
    for (const [secNum, teChunks] of [[1, s1], [2, s2], [3, s3]]) {
      const secChs = chapterPassages.filter((c) => c.sectionNumber === secNum);
      teItems.push(
        ...alignTeluguSectionChunks({
          chapters: secChs,
          teChunks,
          sourceKey: def.teSourceKey,
          author: 'Dasu Sriramulu (1907)',
          translatorLabel: def.teTranslatorLabel,
        })
      );
    }
  } else if (def.key === 'harivamsha') {
    const teE = readTeJson('harivamsamu_errapragada_te');
    const teS = readTeJson('harivamsamu_somana_te');
    // Parva 1 <- Errapragada Purvabhaga (pp. 49..284); Parva 2 <- Errapragada Uttarabhaga (pp. 285..578); Parva 3 <- Nacana Somana (pp. 56..320)
    const p1Te = collectProofreadTeluguChunks(teE, 49, 284);
    const p2Te = collectProofreadTeluguChunks(teE, 285, 578);
    const p3Te = collectProofreadTeluguChunks(teS, 56, 320);

    teItems.push(
      ...alignTeluguSectionChunks({
        chapters: chapterPassages.filter((c) => c.sectionNumber === 1),
        teChunks: p1Te,
        sourceKey: def.teSourceKey,
        author: 'Errapragada (14th c.)',
        translatorLabel: 'Errapragada (14th c.) — Purva Harivamsamu',
      }),
      ...alignTeluguSectionChunks({
        chapters: chapterPassages.filter((c) => c.sectionNumber === 2),
        teChunks: p2Te,
        sourceKey: def.teSourceKey,
        author: 'Errapragada (14th c.)',
        translatorLabel: 'Errapragada (14th c.) — Uttara Bhaga',
      }),
      ...alignTeluguSectionChunks({
        chapters: chapterPassages.filter((c) => c.sectionNumber === 3),
        teChunks: p3Te,
        sourceKey: def.teSourceKey,
        author: 'Nacana Somana (14th c.)',
        translatorLabel: 'Nacana Somana (14th c.) — Uttara Harivamsamu',
      })
    );
  }

  return { enItems, teItems };
}

module.exports = {
  buildUpapuranaTranslations,
};
