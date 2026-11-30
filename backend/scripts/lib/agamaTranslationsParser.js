/**
 * agamaTranslationsParser.js
 *
 * Pre-1929 Public Domain English translation extractors & aligners for the Agamas corpus:
 *   1. Siva Sutras — P. T. Srinivasa Iyengar (1912, zpgm-shiva-sutra-vimarshini-p.-t.-shrinivas-iyengar)
 *   2. Paramarthasara — Lionel David Barnett (1910, JRAS pp. 718-747, in.ernet.dli.2015.70557)
 *   3. Karpuradi Stotra — Arthur Avalon / Sir John Woodroffe (1922, karpuradistotram00vimauoft)
 *
 * Zero Hindi prose, zero Telugu prose, zero post-1928 or BY-NC texts.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { AGAMA_CACHE_DIR } = require('./agamaParser');
const { alignPuranaChapterText, buildSpanSlices } = require('./puranaTranslationsParser');

function readEn(archiveId) {
  const safeName = String(archiveId).replace(/[^a-zA-Z0-9._-]/g, '_');
  const f = path.join(AGAMA_CACHE_DIR, `en_${safeName}.txt`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

function cleanArchiveOcr(txt) {
  return String(txt || '')
    .replace(/-\r?\n[ \t]*/g, '')
    .replace(/Digitized by\s*Google[^\n]*/gi, '')
    .replace(/THE\s+PARAM[AE]RTHAS[AE]RA\s+OF\s+ABHINAVA[\s-]*GUPTA[^\n]*/gi, '')
    .replace(/^\s*\d{2,3}\s+HYMN\s+TO\s+K[AE]LI\s*$/gim, '')
    .replace(/^\s*HYMN\s+TO\s+K[AE]LI\s*$/gim, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 1. Siva Sutras (P. T. Srinivasa Iyengar, 1912)
 *    Returns Map<chapterNumber (1..3), Array<{ startVerseNumber, endVerseNumber, text, canonicalIdSpan }>>
 */
function alignShivaSutrasEn(chapters) {
  const raw = readEn('zpgm-shiva-sutra-vimarshini-p.-t.-shrinivas-iyengar');
  const result = new Map();
  if (!raw || chapters.length < 3) return result;

  // Locate actual Unmesa I start (past Allahabad intro / Delhi reprint front matter)
  const u1Start = raw.indexOf('Chaitanyam Ātmā : Chaitanyam is Ātmā');
  const u2Start = raw.indexOf('Unmesa II-SHĀKTOPĀYA');
  const u3Start = raw.indexOf('Unmésa III - ANAVOPAYA');
  const u3End = raw.indexOf('INDEX', Math.max(0, u3Start)) > 0
    ? raw.indexOf('INDEX', Math.max(0, u3Start))
    : raw.length;

  const slices = [
    u1Start > 0 && u2Start > u1Start ? raw.slice(u1Start, u2Start) : '',
    u2Start > 0 && u3Start > u2Start ? raw.slice(u2Start, u3Start) : '',
    u3Start > 0 && u3End > u3Start ? raw.slice(u3Start, u3End) : '',
  ];

  for (let i = 0; i < 3; i += 1) {
    const ch = chapters[i];
    const clean = cleanArchiveOcr(slices[i]).replace(/^\s*(?:Unm[eé]sa\s+[IVX]+[^\n]*)\s*/i, '').trim();
    if (!ch || clean.length < 100) continue;
    const rows = alignPuranaChapterText(ch.passages, clean);
    if (rows.length > 0) result.set(ch.chapterNumber, rows);
  }
  return result;
}

/**
 * 2. Paramarthasara (L. D. Barnett, 1910 JRAS pp. 718-747)
 *    Extracts numbered translations 1..105 directly into aligned chapter spans.
 */
function alignParamarthasaraEn(chapters) {
  const raw = readEn('in.ernet.dli.2015.70557');
  const result = new Map();
  if (!raw || chapters.length === 0) return result;

  const startIdx = raw.indexOf('WITH NOTES PARAPHRASED', 1300000);
  const altStart = raw.indexOf('WITH NOTES PAEAPHEASED', 1300000);
  const sliceStart = startIdx > 0 ? startIdx : altStart;
  if (sliceStart < 0) return result;

  // JRAS 1910 article ends at p. 747 ("THE SOURCE OF HINDU MATHEMATICS" by Kaye starts at +77385)
  const hardCap = Math.min(raw.length, sliceStart + 77300);
  const endIdx = raw.slice(sliceStart, hardCap).search(/SOURCE\s+OF\s+HINDU/i);
  const section = raw.slice(sliceStart, endIdx > 0 ? sliceStart + endIdx : hardCap);

  // Extract numbered stanzas: tolerates light OCR noise before 1..105 (e.g. "^ /26." or "^r''j42.")
  const cleaned = cleanArchiveOcr(section)
    .replace(/^\s*(?:FROM THE COMMENTARY OF YOGA MUNI|II\.\s*T[KR]ANSLATION[^\n]*)\s*/gim, '')
    .trim();

  const itemRe = /(?:^|\n)[^\w\n]{0,8}(\d{1,3})[.,)]\s+([^\n][\s\S]*?)(?=(?:\n[^\w\n]{0,8}\d{1,3}[.,)]\s+)|$)/g;
  const verseMap = new Map();
  let m;
  let prevNum = 0;
  while ((m = itemRe.exec(cleaned)) !== null) {
    const num = parseInt(m[1], 10);
    if (num < 1 || num > 106) continue;
    if (num < prevNum - 4 || num > prevNum + 12) continue;
    if (verseMap.has(num)) continue;

    // Extract primary verse translation paragraph(s) up to long commentary or footnote
    const paras = m[2].split(/\n{2,}/).filter((p) => p.trim().length > 10);
    const fullBlock = (paras[0] || m[2])
      .replace(/\[?\d+\s*$/gm, '')
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (fullBlock.length >= 15) {
      verseMap.set(num, fullBlock);
      if (num > prevNum) prevNum = num;
    }
  }

  const ch = chapters[0];
  const rows = [];
  if (verseMap.size >= 50) {
    // 1:1 verse mapping where matched, preserving sequential coverage
    for (const p of ch.passages) {
      const txt = verseMap.get(p.passageNumber);
      if (txt) {
        rows.push({
          leadPassage: p,
          canonicalSpanIds: [p.canonicalVerseId],
          text: txt,
        });
      }
    }
  } else {
    // Fallback proportional slice across all verses
    const paras = cleaned.split(/\n{2,}/).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.length > 25);
    rows.push(...buildSpanSlices(ch.passages, paras, { maxPerSpan: 10 }));
  }

  if (rows.length > 0) result.set(ch.chapterNumber, rows);
  return result;
}

/**
 * 3. Karpuradi Stotra (Arthur Avalon, 1922)
 *    Extracts literal verse translation blocks 1..22 before NOTES / COMMENTARY.
 */
function alignKarpuradiEn(chapters) {
  const raw = readEn('karpuradistotram00vimauoft');
  const result = new Map();
  if (!raw || chapters.length === 0) return result;

  const hIdx = raw.indexOf('Hymn  to  Kali', 80000);
  const start = hIdx > 0 ? hIdx : raw.indexOf('KARPCRADISTOTRA', 80000);
  if (start < 0) return result;
  const endSlice = Math.min(raw.length, 186000);
  const sub = raw.slice(start, endSlice);

  const lines = sub.split(/\r?\n/);
  const verseStarts = [];
  let expectedNext = 1;
  let lastMatchedLine = -100;

  for (let i = 0; i < lines.length && expectedNext <= 22; i += 1) {
    const trimmed = lines[i].trim();
    if (expectedNext === 2 && /^0\s+Maheshi/i.test(trimmed)) {
      verseStarts.push({ num: 2, lineIdx: i - 1 });
      lastMatchedLine = i - 1;
      expectedNext = 3;
      continue;
    }
    const cleanNumMatch = trimmed.match(/^[^\w\n]{0,2}([1-9]|1[0-9]|2[0-2])[^\w\n]{0,2}$/);
    if (cleanNumMatch) {
      const n = parseInt(cleanNumMatch[1], 10);
      const lookahead = lines.slice(i + 1, i + 8).join(' ').trim();
      const validBody =
        /[A-Za-z]{3,}/.test(lookahead) && !/^\s*(?:NOTES|COMMENTARY|END OF|Vishvasara|Brihaspati|Dhanada)/i.test(lookahead);
      if (validBody && (n === expectedNext || (n === expectedNext + 1 && i - lastMatchedLine > 45))) {
        verseStarts.push({ num: n, lineIdx: i });
        lastMatchedLine = i;
        expectedNext = n + 1;
      }
    }
  }

  const verseMap = new Map();
  for (let k = 0; k < verseStarts.length; k += 1) {
    const { num, lineIdx } = verseStarts[k];
    const limitLine = k + 1 < verseStarts.length ? verseStarts[k + 1].lineIdx : Math.min(lines.length, lineIdx + 35);
    const extracted = [];
    for (let j = lineIdx + 1; j < limitLine; j += 1) {
      const ln = lines[j].trim();
      if (/^(?:NOTES|COMMENTARY|COMMENTAEY|OOMMENTAKY)$/i.test(ln)) break;
      if (/^\d{1,3}\s+HYMN\s+TO/i.test(ln) || /^HYMN\s+TO\s+K[AE]LI/i.test(ln)) continue;
      if (!ln) continue;
      extracted.push(ln);
    }
    const cleanText = extracted
      .join(' ')
      .replace(/-\s+/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^0\s+(Mother|Kali|Kail|Dark|Thou|Maheshi)/i, 'O $1')
      .trim();
    if (cleanText.length >= 25) {
      verseMap.set(num, cleanText);
    }
  }

  const ch = chapters[0];
  const rows = [];
  for (const p of ch.passages) {
    const txt = verseMap.get(p.passageNumber);
    if (txt) {
      rows.push({
        leadPassage: p,
        canonicalSpanIds: [p.canonicalVerseId],
        text: txt,
      });
    }
  }
  if (rows.length > 0) result.set(ch.chapterNumber, rows);
  return result;
}

function parseAgamaEnglishTranslations(def, chapters) {
  if (!def.enSourceKey || !Array.isArray(def.enArchiveIds) || def.enArchiveIds.length === 0) {
    return new Map();
  }
  if (def.key === 'shiva_sutras') return alignShivaSutrasEn(chapters);
  if (def.key === 'paramarthasara') return alignParamarthasaraEn(chapters);
  if (def.key === 'karpuradi_stotra') return alignKarpuradiEn(chapters);
  return new Map();
}

module.exports = {
  parseAgamaEnglishTranslations,
};
