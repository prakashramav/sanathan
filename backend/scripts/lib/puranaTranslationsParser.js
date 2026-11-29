/**
 * puranaTranslationsParser.js
 *
 * Pre-1929 Public Domain English (Archive OCR) & Classical Telugu Unicode
 * (Bammera Potana Andhra Maha Bhagavatam) extractors & chapter aligners
 * for Puranas.
 *
 * Zero copyrighted post-1929 sources, zero garbled Hindi/Telugu DLI OCR.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { romanToInt, buildSpanSlices } = require('./mahabharataParser');
const { PURANA_CACHE_DIR, normTitleKey } = require('./puranaParser');

function cleanOcrRomanToken(tok) {
  let s = String(tok || '')
    .replace(/\s+/g, '')
    .replace(/\\/g, 'X')
    .toUpperCase()
    .replace(/[^A-Z0-9!]/g, '');
  if (!s) return null;
  if (/^\d+$/.test(s)) return parseInt(s, 10);

  // Explicit whole-token OCR confusions seen in Dutt / SBH / Pargiter / Wilson DLI scans
  const wholeOverrides = {
    MUI: 'III',
    IN: 'III',
    IL: 'II',
    LL: 'II',
    HL: 'III',
    HI: 'III',
    IT: 'II',
    IIH: 'III',
    IU: 'III',
    CCXO: 'CCXC',
    OXXIII: 'CXXIII',
    COLXXII: 'CCLXXII',
    OLXXI: 'CLXXI',
    OLXXR: 'CLXXI',
    CLXVIL: 'CLXVII',
    CLXIT: 'CLXII',
    CLXILH: 'CLXIII',
    CCLXXIU: 'CCLXXIII',
    CCXLIIF: 'CCXLIII',
    CCXLIU: 'CCXLII',
  };
  if (wholeOverrides[s]) s = wholeOverrides[s];

  // Positional OCR substitutions inside Roman tokens (OCR C->O/G/0/Q, X->K, L->U, III->IN/JII/VIL)
  s = s.replace(/OEL/g, 'CXL');
  if (/^[OG0Q][A-Z0-9]{2,}$/.test(s)) s = 'C' + s.slice(1);
  if (/^C[OG0Q][A-Z0-9]+$/.test(s)) s = 'CC' + s.slice(2);
  s = s
    .replace(/OK/g, 'CX')
    .replace(/CK/g, 'CX')
    .replace(/([A-Z])[O0]/g, '$1C')
    .replace(/VIL$/g, 'VII')
    .replace(/VIR$/g, 'VII')
    .replace(/VLIR$/g, 'VIII')
    .replace(/VJI$/g, 'VII')
    .replace(/VJII$/g, 'VIII')
    .replace(/VIIIR$/g, 'VIII')
    .replace(/IR$/g, 'II')
    .replace(/IN$/g, 'III')
    .replace(/JII$/g, 'III')
    .replace(/LU$/g, 'LII')
    .replace(/FLL$/g, 'VII')
    .replace(/LFL$/g, 'LII')
    .replace(/LF!$/g, 'LII')
    .replace(/T$/g, 'I')
    .replace(/H$/g, 'II')
    .replace(/F$/g, 'I')
    .replace(/1/g, 'I')
    .replace(/!/g, 'I');

  // Trim invalid leading noise (e.g. "UI" -> "III") if unambiguous
  if (/^U[IVX]+$/.test(s)) s = 'I' + s.slice(1);
  if (/^[AEIOU]/.test(s) && s[0] !== 'I') s = s.replace(/^./, 'I');

  const n = romanToInt(s);
  return Number.isFinite(n) && n > 0 && n <= 400 ? n : null;
}

function cleanEnglishProseBlock(raw) {
  let txt = String(raw || '')
    .replace(/-\r?\n\s*/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/Digitized\s+by\s+Google/gi, '')
    .replace(/MATSYA\s+PURANAM\.?/gi, '')
    .replace(/MARKANDEYA\s+PURANA\.?/gi, '')
    .replace(/VISHNU\s+PURANA\.?/gi, '')
    .replace(/AGNI\s+PURANAM\.?/gi, '')
    .replace(/GARUDA\s+PURANAM\.?/gi, '')
    .replace(/BRAHMAVAIVARTA\s+PURANAM\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (txt.length < 40) return '';
  const words = txt.split(/\s+/);
  const alphaWords = words.filter((w) => /[A-Za-z]{2,}/.test(w)).length;
  if (alphaWords / Math.max(words.length, 1) < 0.6) return '';
  return txt;
}

/**
 * Generic Archive OCR chapter splitter keyed by strict uppercase chapter headings
 * so TOC summaries and inline Index references never contaminate chapter bodies.
 */
function extractGenericChapterMap(rawText, { startLine = 0, headingRe, minBodyLen = 140, maxChapter = 400 }) {
  const lines = String(rawText || '').split(/\r?\n/).slice(startLine);
  const sections = [];
  let curNum = null;
  let buf = [];

  function flush() {
    if (curNum == null) return;
    const raw = buf.join('\n').trim();
    if (raw.length >= 40) {
      sections.push({ chNum: curNum, raw });
    }
    buf = [];
  }

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length <= 42 && !/—|\.\.\.\s*\d+$/.test(trimmed)) {
      const m = trimmed.match(headingRe);
      if (m) {
        const parsed = cleanOcrRomanToken(m[1]);
        if (parsed && parsed >= 1 && parsed <= maxChapter) {
          flush();
          curNum = parsed;
          if (m[2]) buf.push(m[2]);
          continue;
        }
      }
    }
    if (curNum != null) buf.push(trimmed);
  }
  flush();

  const byCh = new Map();
  for (const item of sections) {
    const cleaned = cleanEnglishProseBlock(item.raw);
    if (cleaned.length < minBodyLen) continue;
    const prev = byCh.get(item.chNum);
    if (!prev) {
      byCh.set(item.chNum, cleaned);
    } else if (!prev.includes(cleaned.slice(0, 60))) {
      byCh.set(item.chNum, `${prev}\n\n${cleaned}`);
    }
  }
  return byCh;
}

function readCachedEnFiles(puranaKey) {
  const texts = [];
  for (let i = 1; i <= 6; i++) {
    const f = path.join(PURANA_CACHE_DIR, `en_${puranaKey}_${i}.txt`);
    if (fs.existsSync(f)) texts.push(fs.readFileSync(f, 'utf8'));
  }
  return texts;
}

function parseVishnuEnglish() {
  const [raw] = readCachedEnFiles('vishnu');
  if (!raw) return new Map();
  const lines = raw.split(/\r?\n/);
  const bodyStart = lines.findIndex((l, i) => i > 700 && /^PART\s+I\.$/i.test(l.trim()));
  const bodyLines = lines.slice(Math.max(bodyStart, 800));

  const out = new Map();
  let curPart = 1;
  let curSec = null;
  let lastSecNum = 0;
  let buf = [];

  const flush = () => {
    if (curSec == null) return;
    const txt = cleanEnglishProseBlock(buf.join('\n'));
    if (txt.length >= 120) {
      const key = `${curPart}:${curSec}`;
      const prev = out.get(key);
      out.set(key, prev ? `${prev}\n\n${txt}` : txt);
    }
    buf = [];
  };

  for (const line of bodyLines) {
    const tr = line.trim();
    const partMatch = tr.match(/^PART\s+([IVXLC]+|IL|HL|HI)\.?$/);
    if (partMatch) {
      const pNum = cleanOcrRomanToken(partMatch[1]);
      if (pNum && pNum >= curPart && pNum <= 6) {
        flush();
        curPart = pNum;
        curSec = null;
        lastSecNum = 0;
        continue;
      }
    }
    const secMatch = tr.match(/^SECTION\s+([A-Za-z0-9!]+)\.?$/);
    if (secMatch) {
      const sNum = cleanOcrRomanToken(secMatch[1]);
      if (sNum && sNum >= 1 && sNum <= 45) {
        flush();
        // Part III title header was OCR'd cleanly or skipped -> detect reset from Sec XVIII..XXII -> I
        if (sNum === 1 && lastSecNum >= 12 && curPart < 6) {
          curPart += 1;
        }
        curSec = sNum;
        lastSecNum = sNum;
        continue;
      }
    }
    if (curSec != null) buf.push(tr);
  }
  flush();
  return out;
}

function parseBhagavataEnglish() {
  const [raw] = readCachedEnFiles('bhagavata');
  if (!raw) return new Map();
  const lines = raw.split(/\r?\n/);
  const bodyStart = lines.findIndex((l, i) => i > 1750 && /^ADHYAYA\s+1\b/.test(l.trim()));
  const bodyLines = lines.slice(Math.max(bodyStart, 1900));

  const out = new Map();
  let curSkandha = 1;
  let curAdh = null;
  let lastAdh = 0;
  let buf = [];

  const skWordMap = { FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FIFTH: 5, SIXTH: 6, SEVENTH: 7 };
  const flush = () => {
    if (curAdh == null) return;
    const txt = cleanEnglishProseBlock(buf.join('\n'));
    if (txt.length >= 120) {
      const key = `${curSkandha}:${curAdh}`;
      const prev = out.get(key);
      out.set(key, prev ? `${prev}\n\n${txt}` : txt);
    }
    buf = [];
  };

  for (const line of bodyLines) {
    const tr = line.trim();
    const skHeading = tr.match(/^(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH)\s+SKANDHA/i);
    if (skHeading) {
      flush();
      curSkandha = skWordMap[skHeading[1].toUpperCase()] || curSkandha;
      curAdh = null;
      lastAdh = 0;
      continue;
    }
    const adhM = tr.match(/^ADHYAY[AV][.,]?\s*(\d+|[IVXL]+)\b[.,\s-]*(.*)$/);
    if (adhM) {
      const aNum = cleanOcrRomanToken(adhM[1]);
      if (aNum && aNum >= 1 && aNum <= 40) {
        flush();
        if (aNum === 1 && lastAdh >= 8 && curSkandha < 7) {
          curSkandha += 1;
        }
        curAdh = aNum;
        lastAdh = aNum;
        if (adhM[2]) buf.push(adhM[2]);
        continue;
      }
    }
    if (curAdh != null) buf.push(tr);
  }
  flush();
  return out;
}

function parseBrahmavaivartaEnglish() {
  const [raw] = readCachedEnFiles('brahmavaivarta');
  if (!raw) return new Map();
  const lines = raw.split(/\r?\n/);
  const out = new Map();
  const bodyStart = lines.findIndex((l, i) => i > 300 && /^BRAHMA\s+KHANDA/i.test(l.trim()));
  const bodyLines = lines.slice(Math.max(bodyStart, 400));

  let curKhanda = 1;
  let curCh = null;
  let buf = [];
  const flush = () => {
    if (curCh == null) return;
    const txt = cleanEnglishProseBlock(buf.join('\n'));
    if (txt.length >= 120) {
      const key = `${curKhanda}:${curCh}`;
      const prev = out.get(key);
      out.set(key, prev ? `${prev}\n\n${txt}` : txt);
    }
    buf = [];
  };

  for (const line of bodyLines) {
    const tr = line.trim();
    if (/^PRAKRITI[- ]?KHANDA/i.test(tr) && curKhanda === 1) {
      flush();
      curKhanda = 2;
      curCh = null;
      continue;
    }
    if (tr.length <= 42) {
      const chM = tr.match(/^(?:['"^■*.\s]*)?CH[AP]PT[ER]R\s+([A-Za-z0-9\s]{1,12})\.?$/i);
      if (chM) {
        const n = cleanOcrRomanToken(chM[1]);
        if (n && n >= 1 && n <= 70) {
          flush();
          curCh = n;
          continue;
        }
      }
    }
    if (curCh != null) buf.push(tr);
  }
  flush();
  return out;
}

function findBodyStartLine(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  // Skip upfront TOC where "Chapter I." appears with summaries/leaders; find body header line
  const idx = lines.findIndex((l, i) => {
    if (i < 80) return false;
    const t = l.trim();
    return /^(?:CHAPTER|CANTO)\s+(?:[IVXLC]+|\d+)\.?$/.test(t);
  });
  return idx > 0 ? idx : 100;
}

/**
 * Load verified Pre-1929 English chapter map for a Purana if available.
 */
function loadPuranaEnglishMap(puranaDef) {
  if (!puranaDef.enSourceKey) return new Map();
  if (puranaDef.key === 'vishnu') return parseVishnuEnglish();
  if (puranaDef.key === 'bhagavata') return parseBhagavataEnglish();
  if (puranaDef.key === 'brahmavaivarta') return parseBrahmavaivartaEnglish();

  const vols = readCachedEnFiles(puranaDef.key);
  if (vols.length === 0) return new Map();
  const merged = new Map();

  if (puranaDef.key === 'markandeya') {
    const map = extractGenericChapterMap(vols[0], {
      startLine: 500,
      headingRe: /^(?:CANTO|Canto)\s+([A-Za-z0-9!]{1,10})\.?\s*(.*)$/,
      minBodyLen: 160,
      maxChapter: 137,
    });
    for (const [k, v] of map.entries()) merged.set(String(k), v);
    return merged;
  }

  for (const vText of vols) {
    const startLine = findBodyStartLine(vText);
    const headingRe = /^(?:['"^]*\s*)?CH[AP][PR]T[ER]R\s+([A-Za-z0-9!\\\s]{1,16}?)[.,]*$/;
    const volMap = extractGenericChapterMap(vText, {
      startLine,
      headingRe,
      minBodyLen: 160,
      maxChapter: 400,
    });
    for (const [k, v] of volMap.entries()) {
      const sk = String(k);
      if (!merged.has(sk) || v.length > merged.get(sk).length) merged.set(sk, v);
    }
  }
  return merged;
}

// ── Bammera Potana Telugu Bhagavatam (te.wikisource.org) ──────────────────────

function cleanTeluguWikiText(wt) {
  let s = String(wt || '')
    .replace(/\{\{\s*తలకట్టు[\s\S]*?\}\}/gi, '')
    .replace(/\[\[(?:వర్గం|Category|File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/__NOTOC__/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|big|small|b|i|u|span|div|font|center|poem|ref)[^>]*>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\r\n?/g, '\n');

  const lines = s
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l && !/^తెభా-\d+-\d+-/.test(l) && !/^(?:మూలం:|రచయిత:)/.test(l));

  return lines.join('\n').trim();
}

const POTANA_SKANDHA_INDEX_ORDER = [
  { sk: 1, roots: ['పోతన తెలుగు భాగవతము/ప్రథమ స్కంధము'] },
  { sk: 2, roots: ['పోతన తెలుగు భాగవతము/ద్వితీయ స్కంధము'] },
  { sk: 3, roots: ['పోతన తెలుగు భాగవతము/తృతీయ స్కంధము'] },
  { sk: 4, roots: ['పోతన తెలుగు భాగవతము/చతుర్ధ స్కంధము'] },
  { sk: 5, roots: ['పోతన తెలుగు భాగవతము/పంచమ స్కంధము (ప్రథమాశ్వాసము)', 'పోతన తెలుగు భాగవతము/పంచమ స్కంధము (ద్వితీయాశ్వాసము)'] },
  { sk: 6, roots: ['పోతన తెలుగు భాగవతము/షష్ఠ స్కంధము'] },
  { sk: 7, roots: ['పోతన తెలుగు భాగవతము/సప్తమ స్కంధము'] },
  { sk: 8, roots: ['పోతన తెలుగు భాగవతము/అష్ఠమ స్కంధము'] },
  { sk: 9, roots: ['పోతన తెలుగు భాగవతము/నవమ స్కంధము'] },
  { sk: 10, roots: ['పోతన తెలుగు భాగవతము/దశమ స్కంధము (ప్రథమాశ్వాసము)', 'పోతన తెలుగు భాగవతము/దశమ స్కంధము (ద్వితీయాశ్వాసము)'] },
  { sk: 11, roots: ['పోతన తెలుగు భాగవతము/ఏకాదశ స్కంధము'] },
  { sk: 12, roots: ['పోతన తెలుగు భాగవతము/ద్వాదశ స్కంధము'] },
];

function loadPotanaTeluguBySkandha() {
  const f = path.join(PURANA_CACHE_DIR, 'te_potana_bhagavatam.json');
  if (!fs.existsSync(f)) return new Map();
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));

  const byNorm = new Map();
  for (const p of data.pages || []) {
    if (!p) continue;
    byNorm.set(normTitleKey(p.title), p);
    if (p.resolvedTitle) byNorm.set(normTitleKey(p.resolvedTitle), p);
  }

  const out = new Map();
  for (const spec of POTANA_SKANDHA_INDEX_ORDER) {
    const episodes = [];
    const seenPid = new Set();

    for (const rootTitle of spec.roots) {
      const idxPage = byNorm.get(normTitleKey(rootTitle));
      if (idxPage && idxPage.wikitext) {
        const body = idxPage.wikitext.replace(/\{\{\s*తలకట్టు[\s\S]*?\}\}/gi, '');
        for (const m of body.matchAll(/\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]/g)) {
          const target = normTitleKey(m[1]);
          if (!target.startsWith('పోతన తెలుగు భాగవతము/') || target === normTitleKey(rootTitle)) continue;
          const p = byNorm.get(target);
          if (!p || seenPid.has(p.pageid)) continue;
          seenPid.add(p.pageid);
          const cleaned = cleanTeluguWikiText(p.wikitext);
          if (cleaned.length >= 60 && /[\u0C00-\u0C7F]{20,}/.test(cleaned)) {
            episodes.push({ title: normTitleKey(m[2] || target.split('/').pop()), text: cleaned });
          }
        }
      }

      for (const p of data.pages || []) {
        if (!p || seenPid.has(p.pageid)) continue;
        if (!normTitleKey(p.title).startsWith(`${normTitleKey(rootTitle)}/`)) continue;
        seenPid.add(p.pageid);
        const cleaned = cleanTeluguWikiText(p.wikitext);
        if (cleaned.length >= 60 && /[\u0C00-\u0C7F]{20,}/.test(cleaned)) {
          episodes.push({ title: p.title.split('/').pop(), text: cleaned });
        }
      }
    }

    if (episodes.length > 0) out.set(spec.sk, episodes);
  }

  return out;
}

function splitProseIntoSpanUnits(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  // Prefer blank-line stanza/paragraph blocks when abundant; else sentence boundaries
  const paraUnits = raw.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  if (paraUnits.length >= 6) return paraUnits;
  const lineOrSentenceUnits = raw
    .split(/\n+|(?<=[.!?।॥])\s+(?=[A-Z0-9"“\u0900-\u097F\u0C00-\u0C7F])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  return lineOrSentenceUnits.length > 0 ? lineOrSentenceUnits : [raw];
}

function alignPuranaChapterText(passageDocs, rawText, { isTelugu = false } = {}) {
  const units = splitProseIntoSpanUnits(rawText);
  return buildSpanSlices(passageDocs, units, {
    maxPerSpan: 25,
    separator: isTelugu ? '\n' : ' ',
  });
}

module.exports = {
  loadPuranaEnglishMap,
  loadPotanaTeluguBySkandha,
  alignPuranaChapterText,
  buildSpanSlices,
  cleanOcrRomanToken,
};
