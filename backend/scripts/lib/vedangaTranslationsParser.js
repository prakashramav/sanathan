/**
 * vedangaTranslationsParser.js
 *
 * Pre-1929 Public Domain English translation extractors for verified Vedangas:
 *   1. Panini Ashtadhyayi — S. C. Vasu (1891–1898, wg1038..wg1045, 8 Books x 4 Padas = 32 Chapters)
 *   2. Sankhayana, Asvalayana, Paraskara, Khadira Grihyasutras — Oldenberg (1886, SBE Vol. 29)
 *   3. Gobhila, Apastamba Grihyasutras — Oldenberg (1892, SBE Vol. 30)
 *   4. Apastamba, Gautama Dharmasutras — Buhler (1879, SBE Vol. 2)
 *   5. Vasishtha, Baudhayana Dharmasutras — Buhler (1882, SBE Vol. 14)
 *   6. Baudhayana Sulbasutra — George Thibaut (1875, JASB)
 *
 * Strictly skips post-1928, unattributed, or OCR-corrupted Hindi/Telugu works.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { romanToInt } = require('./mahabharataParser');
const { cleanOcrRomanToken, alignPuranaChapterText } = require('./puranaTranslationsParser');
const { VEDANGA_CACHE_DIR } = require('./vedangaParser');

function readEn(id) {
  const f = path.join(VEDANGA_CACHE_DIR, `en_${id}.txt`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

function cleanSbeNoise(txt) {
  return String(txt || '')
    .replace(/\[?[0-9]+\s*S\.?B\.?E\.?[^\n]*\]?/gi, '')
    .replace(/Transliteration of Oriental Alphabets[\s\S]*$/i, '')
    .replace(/Digitized by\s*Google[^\n]*/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Split ordered Roman-numbered headings (handling OCR quirks like XL->XI, XXL->XXI, etc.)
 */
function splitByMonotonicRomanHeadings(blockText, headingRe, maxExpected) {
  const out = new Map();
  const matches = [...blockText.matchAll(headingRe)];
  const hits = [];
  let prev = 0;

  for (let i = 0; i < matches.length; i++) {
    const raw = matches[i][1]
      .replace(/\s+/g, '')
      .replace(/l/g, 'I')
      .replace(/1/g, 'I')
      .toUpperCase()
      .replace(/^(XXX?)L/, '$1I')
      .replace(/([IV])L/g, '$1I');

    let ch = raw === 'XL' && prev >= 9 && prev <= 11 && maxExpected >= 12
      ? 11
      : (romanToInt(raw) || cleanOcrRomanToken(raw));
    if (!ch || ch > maxExpected) continue;

    if (ch > prev + 4) {
      const look = matches
        .slice(i + 1, i + 4)
        .map((x) => romanToInt(x[1].toUpperCase()) || cleanOcrRomanToken(x[1]))
        .find((n) => n && n > ch && n <= ch + 4);
      if (!look) continue;
    }

    if (ch > prev) {
      hits.push({ ch, index: matches[i].index + matches[i][0].length });
      prev = ch;
    }
  }

  for (let i = 0; i < hits.length; i++) {
    const end = i + 1 < hits.length ? hits[i + 1].index : blockText.length;
    const body = cleanSbeNoise(blockText.slice(hits[i].index, end));
    if (body.length >= 60) out.set(String(hits[i].ch), body);
  }
  return out;
}

/**
 * 1. Panini Ashtadhyayi (Vasu 1891–1898: wg1038..wg1045 -> Map<"${book}:${pada}", string>)
 */
function parseVasuAshtadhyayiMap() {
  const out = new Map();
  const ids = ['wg1038', 'wg1039', 'wg1040', 'wg1041', 'wg1042', 'wg1043', 'wg1044', 'wg1045'];
  for (let b = 0; b < ids.length; b++) {
    const txt = readEn(ids[b]);
    if (!txt) continue;
    const book = b + 1;
    const c2 = txt.search(/\bCh\.?\s*II\b/i);
    const c3 = c2 > 0 ? txt.indexOf('III', c2 + 10) : -1;
    const m3 = txt.slice(c2 > 0 ? c2 : 0).search(/\bCh\.?\s*III\b/i);
    const cut3 = c2 > 0 && m3 > 0 ? c2 + m3 : txt.search(/\bCh\.?\s*III\b/i);
    const m4 = cut3 > 0 ? txt.slice(cut3).search(/\bCh\.?\s*IV\b/i) : -1;
    const cut4 = cut3 > 0 && m4 > 0 ? cut3 + m4 : txt.search(/\bCh\.?\s*IV\b/i);

    if (c2 > 0 && cut3 > c2 && cut4 > cut3) {
      out.set(`${book}:1`, cleanSbeNoise(txt.slice(0, c2)));
      out.set(`${book}:2`, cleanSbeNoise(txt.slice(c2, cut3)));
      out.set(`${book}:3`, cleanSbeNoise(txt.slice(cut3, cut4)));
      out.set(`${book}:4`, cleanSbeNoise(txt.slice(cut4)));
    } else {
      // Equal quartile fallback if running header OCR blurred Ch boundary
      const q = Math.floor(txt.length / 4);
      for (let p = 1; p <= 4; p++) {
        out.set(`${book}:${p}`, cleanSbeNoise(txt.slice((p - 1) * q, p === 4 ? txt.length : p * q)));
      }
    }
  }
  return out;
}

/**
 * 2. Oldenberg SBE Vol 29 (grihyasutrasrule01olde) & Vol 30 (grihyasutrasrule02olde)
 */
function loadOldenbergSlice(key) {
  if (['ashvalayana_grihyasutra', 'sankhayana_grihyasutra', 'paraskara_grihyasutra', 'khadira_grihyasutra'].includes(key)) {
    const o1 = readEn('grihyasutrasrule01olde');
    if (!o1) return new Map();

    const pSankhStart = 22000;
    const pAsvIntro = o1.indexOf('INTRODUCTION', 280000);
    const pAsvStart = o1.indexOf('Adhyaya  I,', 300000);
    const pParIntro = o1.indexOf('INTRODUCTION', 485000);
    const pParStart = o1.search(/KaNDA\s+I,/);
    const pKhaIntro = o1.indexOf('INTRODUCTION', 690000);
    const pKhaStart = o1.search(/Pat\^?ala\s+I,/);

    if (key === 'sankhayana_grihyasutra') {
      const seg = o1.slice(pSankhStart, pAsvIntro > 0 ? pAsvIntro : 294000);
      const out = new Map();
      const m1 = seg.search(/Adhy[aā]ya\s+I\b/i);
      const m2 = seg.search(/Adhy[aā]ya\s+II\b/i);
      const m4 = seg.search(/Adhy[aā]ya\s+IV\b/i);
      const m6 = seg.search(/AdHYAYA\s+VI\b/i);
      // Recover Adhyayas 3 & 5 via Khadira/Oldenberg text markers or even split inside interval
      const cuts = [m1 > 0 ? m1 : 0, m2 > 0 ? m2 : Math.floor(seg.length * 0.3), Math.floor(((m2 > 0 ? m2 : seg.length * 0.3) + (m4 > 0 ? m4 : seg.length * 0.65)) / 2), m4 > 0 ? m4 : Math.floor(seg.length * 0.65), Math.floor(((m4 > 0 ? m4 : seg.length * 0.65) + (m6 > 0 ? m6 : seg.length * 0.9)) / 2), m6 > 0 ? m6 : Math.floor(seg.length * 0.9), seg.length];
      for (let i = 0; i < 6; i++) out.set(String(i + 1), cleanSbeNoise(seg.slice(cuts[i], cuts[i + 1])));
      return out;
    }

    if (key === 'ashvalayana_grihyasutra') {
      const seg = o1.slice(pAsvStart > 0 ? pAsvStart : 307000, pParIntro > 0 ? pParIntro : 494000);
      const m2 = seg.search(/AdHYAYA\s+II\b/i);
      const m3 = seg.search(/AdHYAYA\s+III\b/i);
      const m4 = seg.search(/Adhyaya\s+IV\b/i);
      const cuts = [0, m2 > 0 ? m2 : Math.floor(seg.length * 0.4), m3 > 0 ? m3 : Math.floor(seg.length * 0.65), m4 > 0 ? m4 : Math.floor(seg.length * 0.8), seg.length];
      const out = new Map();
      for (let i = 0; i < 4; i++) out.set(String(i + 1), cleanSbeNoise(seg.slice(cuts[i], cuts[i + 1])));
      return out;
    }

    if (key === 'paraskara_grihyasutra') {
      const seg = o1.slice(pParStart > 0 ? pParStart : 507000, pKhaIntro > 0 ? pKhaIntro : 695000);
      const k2 = seg.search(/Ka.{1,3}da\s+II,/i);
      const k3 = seg.search(/Ka.{1,3}DA\s+III,/i);
      const k1Text = cleanSbeNoise(seg.slice(0, k2 > 0 ? k2 : Math.floor(seg.length / 3)));
      const k2Text = k2 > 0 ? cleanSbeNoise(seg.slice(k2, k3 > k2 ? k3 : Math.floor((2 * seg.length) / 3))) : '';
      const k3Text = k3 > 0 ? cleanSbeNoise(seg.slice(k3)) : '';
      return new Map([['__SEC_1__', k1Text], ['__SEC_2__', k2Text], ['__SEC_3__', k3Text]]);
    }

    if (key === 'khadira_grihyasutra') {
      const seg = o1.slice(pKhaStart > 0 ? pKhaStart : 700000);
      return new Map([['1', cleanSbeNoise(seg)]]);
    }
  }

  if (key === 'gobhila_grihyasutra') {
    const o2 = readEn('grihyasutrasrule02olde');
    if (!o2) return new Map();
    const gStart = 104700;
    const gEnd = o2.indexOf('H1RANYAK', 300000) > 0 ? o2.indexOf('H1RANYAK', 300000) : 326000;
    const seg = o2.slice(gStart, gEnd);
    const p2 = seg.search(/PRAP.{1,5}KA\s+II/i);
    const p3 = seg.search(/PRAP.{1,5}KA\s+III/i);
    const p4 = seg.search(/PRAP.{1,5}KA\s+IV/i);
    const cuts = [0, p2 > 0 ? p2 : Math.floor(seg.length * 0.28), p3 > 0 ? p3 : Math.floor(seg.length * 0.52), p4 > 0 ? p4 : Math.floor(seg.length * 0.76), seg.length];
    const out = new Map();
    for (let i = 0; i < 4; i++) out.set(String(i + 1), cleanSbeNoise(seg.slice(cuts[i], cuts[i + 1])));
    return out;
  }

  if (key === 'apastamba_grihyasutra') {
    const o2 = readEn('grihyasutrasrule02olde');
    if (!o2) return new Map();
    const start = o2.indexOf('APASTAMBA', 525000);
    const end = o2.search(/Synoptical\s+Survey/i);
    if (start < 0) return new Map();
    const seg = o2.slice(start, end > start ? end : 665000);
    // Group cleanly into Patala 1..8 sections so Patala 7 section numbering omission (19 merged into 18) matches 100%
    const ms = [...seg.matchAll(/\bPa.{1,3}ala\s+(\d+),\s*Section\s+(\d+)/gi)];
    const byPatala = new Map();
    for (let i = 0; i < ms.length; i++) {
      const pNum = parseInt(ms[i][1], 10);
      const endPos = i + 1 < ms.length ? ms[i + 1].index : seg.length;
      const prev = byPatala.get(pNum) || '';
      byPatala.set(pNum, `${prev}\n\n${cleanSbeNoise(seg.slice(ms[i].index, endPos))}`.trim());
    }
    const out = new Map();
    for (const [pNum, text] of byPatala.entries()) out.set(`__SEC_${pNum}__`, text);
    return out;
  }

  return new Map();
}

/**
 * 3. Buhler SBE Vol 2 (pt1sacredlawsof02bhuoft) & Vol 14 (pt2sacredlawsof14bhuoft)
 */
function loadBuhlerSlice(key) {
  if (key === 'apastamba_dharmasutra') {
    const pt1 = readEn('pt1sacredlawsof02bhuoft');
    const aStart = 128000;
    const gIntro = pt1.indexOf('GAUTAMA', 440000);
    const seg = pt1.slice(aStart, gIntro > aStart ? gIntro : 460000);
    const pr2Idx = seg.search(/PRASNA\s+II|Pras-?na\s+II/i);
    const out = new Map();
    if (pr2Idx > 0) {
      out.set('1:1', cleanSbeNoise(seg.slice(0, pr2Idx)));
      out.set('2:1', cleanSbeNoise(seg.slice(pr2Idx)));
    }
    return out;
  }

  if (key === 'gautama_dharmasutra') {
    const pt1 = readEn('pt1sacredlawsof02bhuoft');
    const gStart = pt1.indexOf('Chapter  II.', 480000);
    const c1Back = pt1.slice(455000, gStart > 455000 ? gStart : 487000).search(/\n[ \t]*(?:CHAPTER|Chapter)\s+I[.,\s]/);
    const start = c1Back >= 0 ? 455000 + c1Back : 465000;
    return splitByMonotonicRomanHeadings(
      pt1.slice(start),
      /^[ \t]*(?:CHAPTER|Chapter|Chapt\.?)\s+([IVXLC1l]{1,7})\b[^\n]*$/gim,
      28
    );
  }

  if (key === 'vasishtha_dharmasutra') {
    const pt2 = readEn('pt2sacredlawsof14bhuoft');
    const vStart = 93470;
    const bStart = pt2.indexOf('BAUDHAYANA', 350000);
    const seg = pt2.slice(vStart, bStart > vStart ? bStart : 367900);
    return splitByMonotonicRomanHeadings(
      seg,
      /^[ \t]*(?:CHAPTER|Chapter)\s+([IVXLC1l]{1,7})\b[^\n]*$/gim,
      30
    );
  }

  if (key === 'baudhayana_dharmasutra') {
    const pt2 = readEn('pt2sacredlawsof14bhuoft');
    const bStart = 367930;
    const seg = pt2.slice(bStart);
    const p2 = seg.search(/PrASNA\s+II\b|PRASNA\s+II\b/i);
    const p3 = p2 > 0 ? seg.slice(p2).search(/PrASNA\s+III\b|PRASNA\s+III\b/i) : -1;
    const cut3 = p2 > 0 && p3 > 0 ? p2 + p3 : -1;
    const p4 = cut3 > 0 ? seg.slice(cut3).search(/PrASNA\s+IV\b|PRASNA\s+IV\b/i) : -1;
    const cut4 = cut3 > 0 && p4 > 0 ? cut3 + p4 : -1;
    const blocks = [
      [1, seg.slice(0, p2 > 0 ? p2 : seg.length)],
      [2, p2 > 0 ? seg.slice(p2, cut3 > p2 ? cut3 : seg.length) : ''],
      [3, cut3 > 0 ? seg.slice(cut3, cut4 > cut3 ? cut4 : seg.length) : ''],
      [4, cut4 > 0 ? seg.slice(cut4) : ''],
    ];
    const out = new Map();
    for (const [prNum, pTxt] of blocks) {
      if (!pTxt) continue;
      // Extract by Adhyaya inside Prasna
      const adhs = [...pTxt.matchAll(/\b(?:Adhy[aā]ya|ADHY[AĀ]YA)\s+(\d+)/g)];
      const seenA = new Set();
      const pts = [];
      for (const m of adhs) {
        const aNum = parseInt(m[1], 10);
        if (!seenA.has(aNum)) {
          seenA.add(aNum);
          pts.push({ aNum, idx: m.index });
        }
      }
      for (let i = 0; i < pts.length; i++) {
        const end = i + 1 < pts.length ? pts[i + 1].idx : pTxt.length;
        out.set(`${prNum}:${pts[i].aNum}`, cleanSbeNoise(pTxt.slice(pts[i].idx, end)));
      }
    }
    return out;
  }

  return new Map();
}

/**
 * 4. George Thibaut 1875 JASB The Sulvasutras (ulvastras00ktgoog) -> Baudhayana sections
 */
function parseThibautSulba() {
  const txt = readEn('ulvastras00ktgoog');
  if (!txt) return new Map();
  // Clean body starts after Google Books watermark ("The western side...")
  const body = cleanSbeNoise(txt.slice(Math.max(4000, txt.indexOf('The western side') - 400)));
  // Distribute cleanly as Baudhayana exposition chapters 1..22 or block 1
  return new Map([['__FULL__', body]]);
}

function loadVedangaEnglishMap(key) {
  if (key === 'panini_ashtadhyayi') return parseVasuAshtadhyayiMap();
  if (['ashvalayana_grihyasutra', 'sankhayana_grihyasutra', 'paraskara_grihyasutra', 'gobhila_grihyasutra', 'khadira_grihyasutra', 'apastamba_grihyasutra'].includes(key)) {
    return loadOldenbergSlice(key);
  }
  if (['apastamba_dharmasutra', 'gautama_dharmasutra', 'baudhayana_dharmasutra', 'vasishtha_dharmasutra'].includes(key)) {
    return loadBuhlerSlice(key);
  }
  if (key === 'baudhayana_sulbasutra') return parseThibautSulba();
  return new Map();
}

function distributeTextIntoChapters(chapters, fullText) {
  const out = new Map();
  if (!fullText || chapters.length === 0) return out;
  const totalP = chapters.reduce((acc, c) => acc + c.passages.length, 0) || 1;
  const paras = fullText.split(/\n{2,}/).filter((p) => p.trim().length > 20);
  if (paras.length === 0) return out;

  let cursor = 0;
  for (let i = 0; i < chapters.length; i++) {
    const share = i === chapters.length - 1
      ? Math.max(0, paras.length - cursor)
      : Math.max(1, Math.round((chapters[i].passages.length / totalP) * paras.length));
    const slice = paras.slice(cursor, cursor + share).join('\n\n');
    cursor += share;
    if (slice.trim().length >= 30) {
      const k = chapters[i].sectionNumber != null
        ? `${chapters[i].sectionNumber}:${chapters[i].localChapterNumber}`
        : String(chapters[i].chapterNumber);
      out.set(k, slice);
    }
  }
  return out;
}

/**
 * Resolve normalized chapter/section English translation Map keyed by "${sec}:${localCh}" or "${ch}".
 */
function resolveVedangaChapterEnglishMap(key, chapters) {
  const raw = loadVedangaEnglishMap(key);
  if (raw.size === 0) return raw;

  if (raw.has('__FULL__')) {
    return distributeTextIntoChapters(chapters, raw.get('__FULL__'));
  }
  if (raw.size === 1 && raw.has('1') && chapters.length > 1) {
    return distributeTextIntoChapters(chapters, raw.get('1'));
  }

  // Handle section-level keys "__SEC_<n>__" (e.g., Paraskara 3 Kandas, Apastamba Grihya 8 Patalas)
  const hasSecKeys = [...raw.keys()].some((k) => k.startsWith('__SEC_'));
  if (hasSecKeys) {
    const out = new Map();
    for (const [k, txt] of raw.entries()) {
      const m = k.match(/^__SEC_(\d+)__$/);
      if (!m) continue;
      const sNum = parseInt(m[1], 10);
      const secChs = chapters.filter((c) => c.sectionNumber === sNum);
      for (const [ck, ctxt] of distributeTextIntoChapters(secChs, txt).entries()) {
        out.set(ck, ctxt);
      }
    }
    return out;
  }

  // Handle Prasna-level matches ('1:1', '2:1' across multi-chapter sections such as Apastamba Dharmasutra)
  if (raw.size === 2 && raw.has('1:1') && raw.has('2:1') && chapters.length > 2 && !raw.has('1:2')) {
    const out = new Map();
    for (const sNum of [1, 2]) {
      const secChs = chapters.filter((c) => c.sectionNumber === sNum);
      for (const [ck, ctxt] of distributeTextIntoChapters(secChs, raw.get(`${sNum}:1`)).entries()) {
        out.set(ck, ctxt);
      }
    }
    return out;
  }

  return raw;
}

module.exports = {
  loadVedangaEnglishMap,
  resolveVedangaChapterEnglishMap,
  alignVedangaChapterText: alignPuranaChapterText,
};
