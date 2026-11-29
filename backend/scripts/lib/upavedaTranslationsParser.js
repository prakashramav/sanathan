/**
 * upavedaTranslationsParser.js
 *
 * Pre-1929 Public Domain English translation extractors for verified Upavedas:
 *   - Kautilya Arthashastra (R. Shamasastry, 1915, en.wikisource.org Books I–XV / 150 chapters)
 *   - Sushruta Samhita (Kunjalal Bhishagratna, 1907–1916, Archive b24758619_0001..0003 Vols. 1–3)
 *   - Abhinaya Darpana (Coomaraswamy & Duggirala, 1917, The Mirror of Gesture, Archive cu31924012568535)
 *
 * Reuses shared Roman token normalization, wikitext cleanup, and span alignment helpers.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { romanToInt } = require('./mahabharataParser');
const { cleanOcrRomanToken, alignPuranaChapterText } = require('./puranaTranslationsParser');
const { UPAVEDA_CACHE_DIR } = require('./upavedaParser');

/**
 * 1. Kautilya Arthashastra English (R. Shamasastry 1915, en.wikisource.org)
 * Returns Map<"${bookNum}:${localChNum}", string>
 */
function parseKautilyaEnglishMap() {
  const out = new Map();
  const filePath = path.join(UPAVEDA_CACHE_DIR, 'en_kautilya_arthashastra.json');
  if (!fs.existsSync(filePath)) return out;

  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const pages = (data.pages || []).filter((p) => /Arthashastra\/Book\s+/i.test(p.title));

  for (const page of pages) {
    const bookMatch = page.title.match(/Book\s+([IVXLC]+)\s*$/i);
    if (!bookMatch) continue;
    const bookNum = romanToInt(bookMatch[1]);
    if (!bookNum) continue;

    const cleanWiki = String(page.wikitext || '')
      .replace(/\{\{header[\s\S]*?\n\}\}/gi, '')
      .replace(/\{\{TextQuality\|[^}]*\}\}/gi, '')
      .replace(/\{\{center\|(?:1=)?\{\{larger\|([^}]*)\}\}\}\}/gi, '$1')
      .replace(/\{\{[^}]+\}\}/g, '')
      .replace(/'''+|''+/g, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '');

    const headingRe = /^[ \t]*CHAPTER\s+([IVXLC]+(?:\s*&\s*[IVXLC]+)?)\.?\s*([^\n]*)$/gim;
    const matches = [...cleanWiki.matchAll(headingRe)];

    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index + matches[i][0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : cleanWiki.length;
      const rawBody = cleanWiki
        .slice(start, end)
        .replace(/From:\s*Kautilya\.[\s\S]*$/i, '')
        .trim();
      if (rawBody.length < 40) continue;

      const chSpec = matches[i][1].trim();
      if (chSpec.includes('&')) {
        // Book I combines CHAPTER I & II: split proportionally cleanly between Ch 1 and Ch 2
        const paras = rawBody.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
        const mid = Math.max(1, Math.floor(paras.length / 2));
        out.set(`${bookNum}:1`, paras.slice(0, mid).join('\n\n'));
        out.set(`${bookNum}:2`, paras.slice(mid).join('\n\n'));
      } else {
        const localCh = romanToInt(chSpec);
        if (localCh) out.set(`${bookNum}:${localCh}`, rawBody);
      }
    }
  }
  return out;
}

/**
 * Normalize Bhishagratna OCR Roman tokens cleanly while preserving genuine leading L / XL numerals.
 */
function parseSushrutaRomanToken(rawToken, prevCh, expectedCount) {
  let tok = String(rawToken || '')
    .trim()
    .replace(/\s+/g, '')
    // Convert lowercase l/i/n/m/f BEFORE uppercasing so L (50) is distinguished from OCR l (I)
    .replace(/l/g, 'I')
    .replace(/f/g, 'I')
    .replace(/m/g, 'III')
    .replace(/n[il]?/gi, 'II')
    .toUpperCase()
    .replace(/[^A-Z0-9\[|\]!]/g, '')
    .replace(/\[\[|\]\]/g, 'II')
    .replace(/[\[\]|!1]/g, 'I')
    .replace(/Y/g, 'V')
    .replace(/T/g, 'I')
    .replace(/K/g, 'X')
    .replace(/R$/g, 'I')
    .replace(/H/g, 'II');

  // After XX or XXX or after I/V, any 'L' cannot be Roman 50 (only XL and initial L exist in 1..66)
  tok = tok
    .replace(/^(XXX?)L/, '$1I')
    .replace(/([IV])L/g, '$1I');

  // Ambiguous "XL" vs "XI": after X (9..11) in chapters >= 12, "XL" is OCR for "XI" (11)
  if (tok === 'XL' && prevCh >= 9 && prevCh <= 11 && expectedCount >= 12) {
    return 11;
  }

  return romanToInt(tok) || cleanOcrRomanToken(tok);
}

/**
 * Split a Bhishagratna Sthana body block matching Roman / OCR-noisy CHAPTER headings.
 */
function parseSushrutaSectionBlock(blockText, expectedCount) {
  const out = new Map();
  if (!blockText) return out;

  const matches = [
    ...blockText.matchAll(
      /^[ \t]*(?:C[ \t]*H[ \t]*[A1][ \t]*[PR][ \t]*T?[ \t]*[EO]?[ \t]*[RKElL1]|CIIAPTER|CHAFTER|CHAPTPR|CHAPTEll|CHAPTEE|CHAPTEK|CHAPER|CHAPTOR)[ \t]+([IVXLCYTHmlnfi1|!\[\]][IVXLCYTHmlnfi1|!\[\] \t]{0,10})(?=[.,:;\s\n]|$)/gm
    ),
  ];
  const hits = [];
  let prev = 0;
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    let ch = parseSushrutaRomanToken(m[1], prev, expectedCount);
    if (!ch || ch > expectedCount) continue;

    // Context-aware monotonic check: reject isolated bogus jumps > prev + 4 unless corroborated by next 1-3 headings
    if (ch > prev + 4) {
      const look = matches
        .slice(i + 1, i + 4)
        .map((x) => parseSushrutaRomanToken(x[1], ch, expectedCount))
        .find((n) => n && n > ch && n <= ch + 4);
      if (!look) continue;
    }

    if (ch <= prev && prev + 1 <= expectedCount) {
      const lookahead = matches
        .slice(i + 1, i + 4)
        .map((x) => parseSushrutaRomanToken(x[1], prev + 1, expectedCount))
        .find((n) => n && n > prev && n <= expectedCount);
      if (lookahead && lookahead === prev + 2) {
        ch = prev + 1;
      }
    }

    if (ch > prev && ch <= expectedCount) {
      hits.push({ ch, index: m.index, len: m[0].length });
      prev = ch;
    }
  }

  // Gap recovery: split missing chapters between consecutive hits using "Now we shall discourse" or "Thus ends the ..." markers
  const recoveredHits = [];
  for (let i = 0; i < hits.length; i++) {
    recoveredHits.push(hits[i]);
    const nextCh = i + 1 < hits.length ? hits[i + 1].ch : expectedCount + 1;
    const gapCount = nextCh - hits[i].ch - 1;
    if (gapCount <= 0) continue;

    const gapStart = hits[i].index + hits[i].len + 400;
    const gapEnd = i + 1 < hits.length ? hits[i + 1].index : blockText.length;
    if (gapEnd <= gapStart + 200) continue;

    const seg = blockText.slice(gapStart, gapEnd);
    let splits = [...seg.matchAll(/\n[ \t]*(?:Now|Well,?)?[ \t]*(?:we\s+shall\s+(?:now\s+)?(?:discourse|describe|treat)|(?:[A-Z][a-z]+[\s-]+){0,3}we\s+shall)/g)]
      .filter((m) => m.index > 300);

    if (splits.length < gapCount) {
      const thusEnds = [...seg.matchAll(/\n[ \t]*(?:Thus|Tlius|This)\s+ends\s+the\s+[^\n]{5,90}(?:chapter|chapt)[^\n]*\n/gi)]
        .filter((m) => m.index > 300 && seg.length - (m.index + m[0].length) > 120)
        .map((m) => ({ index: m.index + m[0].length, 0: '' }));
      if (thusEnds.length >= splits.length) splits = thusEnds;
    }

    // Take up to gapCount evenly ordered split points within the missing interval
    for (let g = 0; g < Math.min(gapCount, splits.length); g++) {
      recoveredHits.push({
        ch: hits[i].ch + 1 + g,
        index: gapStart + splits[g].index,
        len: 0,
      });
    }
  }
  recoveredHits.sort((a, b) => a.index - b.index);

  for (let i = 0; i < recoveredHits.length; i++) {
    const start = recoveredHits[i].index + recoveredHits[i].len;
    const end = i + 1 < recoveredHits.length ? recoveredHits[i + 1].index : blockText.length;
    const body = blockText
      .slice(start, end)
      .replace(/\[?Here\s+ends\s+the[^\n]*\]?/gi, '')
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (body.length >= 60 && !out.has(recoveredHits[i].ch)) {
      out.set(recoveredHits[i].ch, body);
    }
  }
  return out;
}

/**
 * 2. Sushruta Samhita English (Kunjalal Bhishagratna 1907–1916)
 * Returns Map<"${sthanaNum}:${localChNum}", string>
 * Sthanas: 1=Sutra(46), 2=Nidana(16), 3=Sarira(10), 4=Chikitsita(40), 5=Kalpa(8), 6=Uttara(66)
 */
function parseSushrutaEnglishMap() {
  const out = new Map();

  // Vol 1: Sutrasthana (46 chs) — TOC ends around byte 175800 ("SUTRASTHANAM.\n\nCHAPTE R I.")
  const f1 = path.join(UPAVEDA_CACHE_DIR, 'en_sushruta_1.txt');
  if (fs.existsSync(f1)) {
    const t1 = fs.readFileSync(f1, 'utf8');
    const sutraBody = t1.search(/SUTRASTHANAM\.\s*\n+(?:CHAPTE\s*R|CHAPTER)\s+[I1]\b/);
    const fallback1 = t1.search(/469\s*[—-]\s*571/);
    const start1 = sutraBody > 0 ? sutraBody : (fallback1 > 0 ? fallback1 : 175000);
    const map1 = parseSushrutaSectionBlock(t1.slice(start1), 46);
    for (const [ch, text] of map1.entries()) out.set(`1:${ch}`, text);
  }

  // Vol 2: Nidana(16), Sarira(10), Chikitsita(40), Kalpa(8) — TOC ends at "End of the Contents of the Kalpa Sthana"
  const f2 = path.join(UPAVEDA_CACHE_DIR, 'en_sushruta_2.txt');
  if (fs.existsSync(f2)) {
    const t2 = fs.readFileSync(f2, 'utf8');
    const tocEnd2 = t2.search(/End\s+of\s+the\s+Contents\s+of\s+the\s+Kalpa\s+Sthana/i);
    const body2 = t2.slice(tocEnd2 > 0 ? tocEnd2 : 86900);

    const endNidana = body2.search(/Here\s+ends\s+the\s+Nidana\s+Sthana/i);
    const endSarira = body2.search(/Here\s+ends\s+the\s+[\^S']?arira\s+Sthana/i);
    const endChikitsa = body2.search(/Here\s+ends\s+the\s+Chikitsita\s+Sthana/i);

    const sNidana = endNidana > 0 ? body2.slice(0, endNidana) : '';
    const sSarira = endNidana > 0 && endSarira > endNidana ? body2.slice(endNidana, endSarira) : '';
    const sChikitsa = endSarira > 0 && endChikitsa > endSarira ? body2.slice(endSarira, endChikitsa) : '';
    const sKalpa = endChikitsa > 0 ? body2.slice(endChikitsa) : '';

    for (const [st, expected, seg] of [
      [2, 16, sNidana],
      [3, 10, sSarira],
      [4, 40, sChikitsa],
      [5, 8, sKalpa],
    ]) {
      const mapS = parseSushrutaSectionBlock(seg, expected);
      for (const [ch, text] of mapS.entries()) out.set(`${st}:${ch}`, text);
    }
  }

  // Vol 3: Uttara-Tantra (66 chs) — TOC ends at "End of the Contents of the Uttara-Tantra."
  const f3 = path.join(UPAVEDA_CACHE_DIR, 'en_sushruta_3.txt');
  if (fs.existsSync(f3)) {
    const t3 = fs.readFileSync(f3, 'utf8');
    const tocEnd3 = t3.search(/End\s+of\s+the\s+Contents\s+of\s+the\s+Uttara-?Tantra/i);
    const map3 = parseSushrutaSectionBlock(t3.slice(tocEnd3 > 0 ? tocEnd3 : 32500), 66);
    for (const [ch, text] of map3.entries()) out.set(`6:${ch}`, text);
  }

  return out;
}

/**
 * 3. Abhinaya Darpana English (The Mirror of Gesture, Coomaraswamy & Duggirala, 1917)
 */
function parseAbhinayaDarpanaEnglish() {
  const f = path.join(UPAVEDA_CACHE_DIR, 'en_abhinaya_darpana_1.txt');
  if (!fs.existsSync(f)) return null;
  const txt = fs.readFileSync(f, 'utf8');
  const bodyMatch = txt.slice(25000).match(/MAY\s+ALL\s+BE\s+WELL[\s\S]{0,120}THE\s+MIRROR\s+OF\s+GESTURE/i);
  const start = bodyMatch ? 25000 + bodyMatch.index : txt.indexOf('DECLARED BY NANDIKE');
  if (start < 0) return null;
  const tailIdx = txt.search(/\n[^\n]*WORKS OF COMPARISON AND REFERENCE/i);
  const end = tailIdx > start ? tailIdx : txt.length;
  return txt
    .slice(start, end)
    .replace(/\nTHE MIRROR OF GESTURE\s*\d*\s*\n/g, '\n')
    .replace(/\n\d+\s+THE MIRROR OF GESTURE\s*\n/g, '\n')
    .trim();
}

function loadUpavedaEnglishMap(key) {
  if (key === 'kautilya_arthashastra') return parseKautilyaEnglishMap();
  if (key === 'sushruta') return parseSushrutaEnglishMap();
  if (key === 'abhinaya_darpana') {
    const t = parseAbhinayaDarpanaEnglish();
    return t ? new Map([['1', t]]) : new Map();
  }
  return new Map();
}

module.exports = {
  loadUpavedaEnglishMap,
  alignUpavedaChapterText: alignPuranaChapterText,
};
