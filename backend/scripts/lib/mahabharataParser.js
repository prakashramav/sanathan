/**
 * Shared parser and multi-language alignment helpers for Vyasa Mahabharata (All 18 Parvas).
 *
 * Handles:
 *  - Sanskrit Wikisource (sa.wikisource.org, CC-BY-SA-4.0): <table> rows, <poem> blocks
 *    (P-A-V(a/b/x) tags, bare \tN tags, and Devanagari ||१|| tags), plus Nilakantha Tippana notes.
 *  - English Kisari Mohan Ganguli (Archive.org mahatxt_202008, CC-PD-Mark): both Roman "SECTION I.."
 *    and numeric standalone "1", "2" section books (Karna, Shalya, Sauptika, Stri, Mausala, Mahaprasthanika, Svargarohana).
 *  - Hindi pre-1929 / CC0-1.0 Archive.org OCR volumes across all 18 Parvas.
 *  - Telugu-script Sanskrit deterministic conversion via devanagariToTeluguScript().
 */
'use strict';

const fs = require('fs');
const path = require('path');

const {
  normalizeUnicodeNFC,
  indicDigitsToAscii,
  devanagariToIAST,
  devanagariToTeluguScript,
} = require('../../src/utils/sanskritValidator');

const ROMAN_MAP = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
function romanToInt(roman) {
  if (!roman) return null;
  if (/^\d+$/.test(roman)) return parseInt(roman, 10);
  const up = roman.toUpperCase();
  let total = 0;
  for (let i = 0; i < up.length; i++) {
    const val = ROMAN_MAP[up[i]] || 0;
    const next = ROMAN_MAP[up[i + 1]] || 0;
    if (!val) return null;
    total += val < next ? -val : val;
  }
  return total || null;
}

function stripWikiMarkup(s) {
  return String(s || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?poem[^>]*>/gi, '')
    .replace(/<\/?(?:span|big|small|center|div|p|ref|sup|sub|b|i|u|font)[^>]*>/gi, '')
    .replace(/'''?/g, '')
    .replace(/\[\[(?:Category|वर्गः):[^\]]+\]\]/gi, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function parseTippanaNotes(text, tippanaByVerse) {
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = stripWikiMarkup(rawLine).trim();
    if (!line) continue;
    // Note pattern: "1-3-148\tभर्ता धारकः।।" or "3-1-11 ..." or "12-1-4-5 ..."
    const m = line.match(/^(?:(\d+-\d+-))?(\d+)(?:[-,]\d+)?\s+([^\d\s].+)$/);
    if (!m) continue;
    const vNum = parseInt(m[2], 10);
    const note = m[3].trim();
    if (!note || note.length < 2) continue;
    tippanaByVerse[vNum] = tippanaByVerse[vNum] ? `${tippanaByVerse[vNum]}\n${note}` : note;
  }
}

function parseTableVerses(rawWikitext, parvaNum, adhyayaNum) {
  const rows = [...rawWikitext.matchAll(/<tr>\s*<td[^>]*>([\s\S]*?)<td[^>]*>([\s\S]*?)(?:<\/td>)?\s*<\/tr>/gi)];
  const entries = [];
  let pendingPrefix = [];
  let currentEntry = null;
  let colophonText = '';

  for (const r of rows) {
    const bodyText = stripWikiMarkup(r[1]);
    const refCol = stripWikiMarkup(r[2]);
    if (!bodyText) continue;

    if (/इति\s+श्रीमन्?महाभारते|समाप्तम्/i.test(bodyText) && !refCol) {
      colophonText = colophonText ? `${colophonText}\n${bodyText}` : bodyText;
      continue;
    }

    const tags = [...refCol.matchAll(/(\d+)-(\d+)-(\d+)([a-z])?/gi)];
    if (!tags.length) continue;

    if (tags.every((t) => (t[4] || '').toLowerCase() === 'x')) {
      const cueV = parseInt(tags[0][3], 10);
      if (currentEntry && currentEntry.sourceVerseNum === cueV && !bodyText.endsWith('।।')) {
        currentEntry.lines.push(bodyText);
      } else {
        pendingPrefix.push(bodyText);
      }
      continue;
    }

    const primaryNum = parseInt(tags[0][3], 10);
    const distinctNums = [...new Set(tags.map((t) => parseInt(t[3], 10)))];
    const hasLetter = tags.some((t) => Boolean(t[4]));

    // Group sequential a/b rows sharing the same primaryNum, EXCEPT if we already closed a distinct invocation/stanza with the same tag
    const canAppend =
      currentEntry &&
      currentEntry.sourceVerseNum === primaryNum &&
      (hasLetter || !currentEntry.closedComplete);

    if (canAppend) {
      if (pendingPrefix.length) {
        currentEntry.lines.push(...pendingPrefix);
        pendingPrefix = [];
      }
      currentEntry.lines.push(bodyText);
      for (const dn of distinctNums) {
        if (!currentEntry.distinctNums.includes(dn)) currentEntry.distinctNums.push(dn);
      }
      if (!hasLetter || tags.some((t) => ['b', 'c', 'd'].includes((t[4] || '').toLowerCase()))) {
        currentEntry.closedComplete = /।।|\|\|/.test(bodyText);
      }
    } else {
      const entry = {
        sourceVerseNum: primaryNum,
        distinctNums: [...distinctNums],
        lines: [...pendingPrefix, bodyText],
        closedComplete: !hasLetter && /।।|\|\|/.test(bodyText),
      };
      pendingPrefix = [];
      entries.push(entry);
      currentEntry = entry;
    }
  }

  return { entries, colophonText };
}

function parsePoemVerses(rawWikitext, tippanaByVerse) {
  const poemMatches = [...rawWikitext.matchAll(/<poem[^>]*>([\s\S]*?)<\/poem>/gi)];
  const bodyBlock = poemMatches.length > 0
    ? poemMatches.map((m) => m[1]).join('\n')
    : rawWikitext.replace(/\{\{header[\s\S]*?\}\}/gi, '').replace(/\{\{footer[\s\S]*?\}\}/gi, '');

  const lines = stripWikiMarkup(bodyBlock).split(/\r?\n/);
  const entries = [];
  let pendingPrefix = [];
  let bufLines = [];
  let currentEntry = null;
  let colophonText = '';
  let inTippanaZone = false;

  const flushAsEntry = (num, textLines, distinctNums, closed) => {
    const cleanLines = textLines.map((l) => l.trim()).filter(Boolean);
    if (!cleanLines.length) return;
    const canAppend = currentEntry && currentEntry.sourceVerseNum === num && !currentEntry.closedComplete;
    if (canAppend) {
      currentEntry.lines.push(...cleanLines);
      for (const dn of distinctNums) {
        if (!currentEntry.distinctNums.includes(dn)) currentEntry.distinctNums.push(dn);
      }
      if (closed) currentEntry.closedComplete = true;
    } else {
      const entry = {
        sourceVerseNum: num,
        distinctNums: [...distinctNums],
        lines: [...pendingPrefix, ...cleanLines],
        closedComplete: closed,
      };
      pendingPrefix = [];
      entries.push(entry);
      currentEntry = entry;
    }
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const asciiTrimmed = indicDigitsToAscii(trimmed);

    if (/^(?:इति\s+श्रीमन्?महाभारते|।।\s*[\u0900-\u097F]+ोऽध्याय|॥\s*[\u0900-\u097F]+ोऽध्याय)/i.test(trimmed)) {
      colophonText = colophonText ? `${colophonText}\n${trimmed}` : trimmed;
      inTippanaZone = true;
      continue;
    }

    // Detect Nilakantha Tippana note inside <poem> (starts with P-A-V followed by whitespace & gloss, without a trailing P-A-V tag)
    const tipM = asciiTrimmed.match(/^(\d+-\d+-)(\d+)(?:[-,]\d+)?\s+([^\d\s].+)$/);
    if (tipM && !/(\d+-\d+-\d+[a-z]?)[।॥|\s]*$/i.test(asciiTrimmed)) {
      inTippanaZone = true;
      const vNum = parseInt(tipM[2], 10);
      tippanaByVerse[vNum] = tippanaByVerse[vNum] ? `${tippanaByVerse[vNum]}\n${tipM[3].trim()}` : tipM[3].trim();
      continue;
    }
    if (inTippanaZone) {
      parseTippanaNotes(asciiTrimmed, tippanaByVerse);
      continue;
    }

    // Standalone cue line like "5-16-1x"
    const standaloneCue = asciiTrimmed.match(/^(\d+)-(\d+)-(\d+)x[।॥|\s]*$/i);
    if (standaloneCue) {
      if (bufLines.length) {
        pendingPrefix.push(...bufLines);
        bufLines = [];
      }
      continue;
    }

    // Speaker cue ending with "x": "... उवाच 6-1-1x" or "महेश्वर उवाच। 13-214-1x"
    const cueEndM = asciiTrimmed.match(/^(.*?)\s+(\d+)-(\d+)-(\d+)x[।॥|\s]*$/i);
    if (cueEndM) {
      const origCue = trimmed.replace(/\s+[०-९\d]+-[०-९\d]+-[०-९\d]+x[।॥|\s]*$/i, '').trim();
      if (origCue) pendingPrefix.push(origCue);
      continue;
    }

    // Trailing full tag "P-A-V" or "१२-३२५-१" or "13-214-1।।" or half-verse "P-A-Va/b"
    const fullTagM = asciiTrimmed.match(/^(.*?)[\s\t]*(\d+)-(\d+)-(\d+)([a-z])?(?:[।॥|\s]*)$/i);
    if (fullTagM && (fullTagM[1].trim() || bufLines.length > 0)) {
      const origBody = trimmed.replace(/[\s\t]*[०-९\d]+-[०-९\d]+-[०-९\d]+[a-z]?(?:[।॥|\s]*)$/i, '').trim();
      const vNum = parseInt(fullTagM[4], 10);
      const letter = (fullTagM[5] || '').toLowerCase();
      if (origBody) bufLines.push(origBody);
      const isComplete = !letter || letter === 'b' || letter === 'c' || letter === 'd';
      flushAsEntry(vNum, bufLines, [vNum], isComplete);
      bufLines = [];
      continue;
    }

    // Double-danda Devanagari/ASCII verse number "||१||", "॥१॥", or "।। १ ।।"
    const dandaNumM = trimmed.match(/^(.*?)(?:।।|॥|\|\|)\s*([०-९\d]{1,3})\s*(?:।।|॥|\|\|)\s*$/);
    if (dandaNumM) {
      const body = `${dandaNumM[1].trim()} ।।`;
      const vNum = parseInt(indicDigitsToAscii(dandaNumM[2]), 10);
      bufLines.push(body);
      flushAsEntry(vNum, bufLines, [vNum], false);
      bufLines = [];
      continue;
    }

    // Trailing bare/danda+number at end of line: "... ।।1", "... \t12", "... नृपोत्तमः १"
    const bareNumM = raw.match(/^(.*?)(?:।।|॥|\|\||[\s\t]+)\s*([०-९\d]{1,3})\s*$/);
    if (bareNumM && bareNumM[1].trim() && /[\u0900-\u097F]/.test(bareNumM[1])) {
      const tailClean = bareNumM[1].trim();
      const body = /(?:।।|॥|\|\|)\s*$/.test(tailClean) ? tailClean : `${tailClean} ।।`;
      const vNum = parseInt(indicDigitsToAscii(bareNumM[2]), 10);
      bufLines.push(body);
      flushAsEntry(vNum, bufLines, [vNum], true);
      bufLines = [];
      continue;
    }

    // Pure speaker intro line before buffered lines
    if (/उवाच[\*\s।॥\|]*$/.test(trimmed) && bufLines.length === 0) {
      if (currentEntry && !currentEntry.closedComplete) currentEntry.closedComplete = true;
      pendingPrefix.push(trimmed.replace(/\*/g, ''));
      continue;
    }

    if (trimmed === 'श्रीवेदव्यासाय नमः' && bufLines.length === 0) {
      pendingPrefix.push(trimmed);
      continue;
    }

    bufLines.push(trimmed);
  }

  // Fallback if unnumbered double-danda blocks remain in bufLines and no numbered entries were parsed
  if (entries.length === 0 && bufLines.length > 0 && bufLines.some((l) => /।।|॥|\|\|/.test(l))) {
    let chunk = [...pendingPrefix];
    let counter = 1;
    for (const line of bufLines) {
      chunk.push(line);
      if (/।।|॥|\|\|/.test(line)) {
        entries.push({
          sourceVerseNum: counter,
          distinctNums: [counter],
          lines: chunk,
          closedComplete: true,
        });
        counter += 1;
        chunk = [];
      }
    }
    if (chunk.length > 0 && entries.length > 0) {
      entries[entries.length - 1].lines.push(...chunk);
    } else if (chunk.length > 0) {
      entries.push({ sourceVerseNum: 1, distinctNums: [1], lines: chunk, closedComplete: true });
    }
  }

  return { entries, colophonText };
}

function parseSanskritAdhyayaWikitext(rawWikitext, parvaNum, adhyayaNum) {
  if (!rawWikitext || !rawWikitext.trim()) {
    return { introSummary: '', colophon: '', verses: [] };
  }

  const tippanaByVerse = {};
  const tableEnd = rawWikitext.lastIndexOf('</table>');
  if (tableEnd !== -1) {
    parseTippanaNotes(rawWikitext.slice(tableEnd + 8), tippanaByVerse);
  }

  const poemEnd = rawWikitext.lastIndexOf('</poem>');
  if (poemEnd !== -1) {
    parseTippanaNotes(rawWikitext.slice(poemEnd + 7), tippanaByVerse);
  }

  // Intro summary sits between header/template and first <table> or <poem>
  const firstBodyIdx = [rawWikitext.indexOf('<table'), rawWikitext.indexOf('<poem')]
    .filter((i) => i !== -1)
    .reduce((min, v) => Math.min(min, v), rawWikitext.length);
  const preBody = stripWikiMarkup(rawWikitext.slice(0, firstBodyIdx))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^(?:\||\}\}|title|author|translator|section|previous|next|notes)/i.test(l))
    .slice(0, 4)
    .join(' ');

  const tblResult = /<table/i.test(rawWikitext)
    ? parseTableVerses(rawWikitext, parvaNum, adhyayaNum)
    : { entries: [], colophonText: '' };
  const poemResult = /<poem/i.test(rawWikitext) || tblResult.entries.length === 0
    ? parsePoemVerses(rawWikitext, tippanaByVerse)
    : { entries: [], colophonText: '' };

  // Prefer whichever yielded the primary shloka corpus cleanly
  const chosen = poemResult.entries.length > tblResult.entries.length ? poemResult : tblResult;
  const colophon = chosen.colophonText || tblResult.colophonText || poemResult.colophonText || '';

  const verses = [];
  for (let idx = 0; idx < chosen.entries.length; idx++) {
    const entry = chosen.entries[idx];
    const monotonicNum = idx + 1;
    const rawSanskrit = entry.lines.join('\n').trim();
    const cleanedSanskrit = normalizeUnicodeNFC(rawSanskrit);
    if (!cleanedSanskrit) continue;

    const altRefs = [];
    if (entry.distinctNums.length > 1) {
      altRefs.push(`Vulgate ${parvaNum}.${adhyayaNum}.${entry.distinctNums[0]}–${entry.distinctNums[entry.distinctNums.length - 1]}`);
    } else if (entry.sourceVerseNum && entry.sourceVerseNum !== monotonicNum) {
      altRefs.push(`Vulgate ${parvaNum}.${adhyayaNum}.${entry.sourceVerseNum}`);
    }

    verses.push({
      verse: monotonicNum,
      originalSourceVerseNumber:
        entry.distinctNums.length > 1
          ? `${parvaNum}.${adhyayaNum}.${entry.distinctNums[0]}-${entry.distinctNums[entry.distinctNums.length - 1]}`
          : `${parvaNum}.${adhyayaNum}.${entry.sourceVerseNum || monotonicNum}`,
      isAlternateNumberingVerse: entry.distinctNums.length > 1 || entry.sourceVerseNum !== monotonicNum,
      alternateReferences: altRefs,
      rawSourceText: cleanedSanskrit,
      sanskritText: cleanedSanskrit,
      transliteration: devanagariToIAST(cleanedSanskrit),
      teluguScript: devanagariToTeluguScript(cleanedSanskrit),
      tippana: tippanaByVerse[entry.sourceVerseNum] || '',
    });
  }

  return {
    introSummary: preBody,
    colophon,
    verses,
  };
}

function parseKmgParvaSections(parvaNum, kmgDir) {
  const filePath = path.join(kmgDir, `maha${String(parvaNum).padStart(2, '0')}.txt`);
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);

  const sections = [];
  let currentSec = null;
  let paraBuf = [];
  let inFootnotes = false;

  const flushPara = () => {
    const text = paraBuf.join(' ').replace(/\s+/g, ' ').trim();
    paraBuf = [];
    if (!text) return;
    if (/^(?:Scanned and Proofed|Additional proofing|Sacred[- ]Texts|www\.sacred-texts|p\.\s*\d+\s*$|Footnotes?\b)/i.test(text)) {
      return;
    }
    if (currentSec) currentSec.paragraphs.push(text);
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();

    if (/^Footnotes$/i.test(trimmed)) {
      flushPara();
      inFootnotes = true;
      continue;
    }

    const secRomanM = trimmed.match(/^SECTION\s+([IVXLCDM\d]+)\s*$/i);
    // Standalone integer section heading on Mantra-Caitanya proofed Parvas (8, 9, 10, 11, 16, 17, 18)
    const secNumM = !secRomanM && /^(\d{1,3})$/.test(trimmed) &&
      (i === 0 || !lines[i - 1].trim()) &&
      (i + 1 < lines.length && !lines[i + 1].trim())
      ? [trimmed, trimmed]
      : null;

    if (secRomanM || secNumM) {
      flushPara();
      inFootnotes = false;
      const numToken = (secRomanM ? secRomanM[1] : secNumM[1]);
      const secNum = romanToInt(numToken) || sections.length + 1;
      currentSec = {
        sectionNum: secNum,
        heading: `SECTION ${numToken}`,
        paragraphs: [],
      };
      sections.push(currentSec);
      continue;
    }

    if (!currentSec || inFootnotes) continue;
    if (!trimmed) {
      flushPara();
    } else if (!/^\[p\.\s*\d+\]$/.test(trimmed)) {
      paraBuf.push(trimmed);
    }
  }
  flushPara();

  // Split overly long single-block paragraphs cleanly into readable 2-3 sentence units so short span alignment matches shlokas smoothly
  for (const sec of sections) {
    const expanded = [];
    for (const p of sec.paragraphs) {
      if (p.length <= 420) {
        expanded.push(p);
      } else {
        const sentences = p.match(/[^.!?]+[.!?]+(?:\s+["'”’\)]*|$)|[^.!?]+$/g) || [p];
        let bucket = '';
        for (const s of sentences) {
          if (bucket && bucket.length + s.length > 380) {
            expanded.push(bucket.trim());
            bucket = s;
          } else {
            bucket += (bucket ? ' ' : '') + s.trim();
          }
        }
        if (bucket.trim()) expanded.push(bucket.trim());
      }
    }
    sec.paragraphs = expanded;
  }

  return sections;
}

const HINDI_PARVA_CONFIGS = {
  1: { file: 'p01_adi_ramditta_1912.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Lala Ramditta Lal (1912)' },
  2: { file: 'p02_sabha_kunjbihari_1922.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kunjbihari Lal Sharma (1922)' },
  3: { file: 'p03_vana_kunjbihari_1927.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kunjavihari Lalji (1927 CC0)' },
  4: { file: 'p04_virata_ramswarup_1913.txt', sourceKey: 'sharma-1913-mahabharata-hi', label: 'Pt. Ramswarup Sharma (1913)' },
  5: { file: 'p05_udyoga_ramswarup_1928.txt', sourceKey: 'sharma-1913-mahabharata-hi', label: 'Pt. Ramswarup Sharma (1928)' },
  6: { file: 'p06_bhishma_nk_1926.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Naval Kishore Press (1926 CC0)' },
  7: { file: 'p07_drona_gangaprasad_1910.txt', sourceKey: 'gangaprasad-1910-mahabharata-drona-hi', label: 'Pt. Ganga Prasad Shastri (1910)' },
  8: { file: 'p08_karna_nk_1913.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Munshi Naval Kishore Press (1913)' },
  9: { file: 'p09_shalya_kalicharan_1915.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Gaur (1915 CC0)' },
  10: { file: 'multi_malviya_1924.txt', startLine: 17512, endLine: 18037, sourceKey: 'malviya-1924-mahabharata-hi', label: 'Pt. Mahavir Prasad Malviya (1924)' },
  11: { file: 'multi_malviya_1924.txt', startLine: 18038, endLine: 18356, sourceKey: 'malviya-1924-mahabharata-hi', label: 'Pt. Mahavir Prasad Malviya (1924)' },
  12: { file: 'p12_shanti_kalicharan_1912.txt', sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Sharma (1912)' },
  13: { file: 'p09_shalya_kalicharan_1889.txt', startLine: 12586, endLine: 33200, sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Sharma (1889)' },
  14: { file: 'p14_ashvamedha_1852.txt', startLine: 470, endLine: 9780, sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Munshi Naval Kishore Press (1852)' },
  15: { file: 'p15_18_kalicharan_1889.txt', startLine: 345, endLine: 3217, sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Sharma (1889)' },
  16: { file: 'p15_18_kalicharan_1889.txt', startLine: 3218, endLine: 4102, sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Sharma (1889)' },
  17: { file: 'p15_18_kalicharan_1889.txt', startLine: 4103, endLine: 4447, sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Sharma (1889)' },
  18: { file: 'p15_18_kalicharan_1889.txt', startLine: 4448, sourceKey: 'naval-kishore-1926-mahabharata-hi', label: 'Pt. Kalicharan Sharma (1889)' },
};

function cleanHindiOcrLine(line) {
  return String(line || '')
    .replace(/[\uFFFD\u0000-\u001F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isReadableDevanagariUnit(str) {
  if (!str || str.length < 18) return false;
  const devaChars = (str.match(/[\u0900-\u097F]/g) || []).length;
  const asciiNoise = (str.match(/[A-Za-z@#$%^&*=~`|\\/<>]/g) || []).length;
  return devaChars >= 12 && devaChars > asciiNoise * 3;
}

function loadHindiParvaUnits(parvaNum, hiDir) {
  const cfg = HINDI_PARVA_CONFIGS[parvaNum];
  if (!cfg) return { cfg: null, units: [] };
  const fullPath = path.join(hiDir, cfg.file);
  if (!fs.existsSync(fullPath)) return { cfg, units: [] };

  let lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
  if (typeof cfg.startLine === 'number' || typeof cfg.endLine === 'number') {
    lines = lines.slice(cfg.startLine || 0, cfg.endLine || lines.length);
  }

  // Skip front-matter TOC (~first 3% unless already sliced)
  if (!cfg.startLine && lines.length > 400) {
    lines = lines.slice(Math.floor(lines.length * 0.025));
  }

  const units = [];
  let buf = '';
  for (const raw of lines) {
    const cleaned = cleanHindiOcrLine(raw);
    if (!cleaned) {
      if (isReadableDevanagariUnit(buf)) units.push(buf.trim());
      buf = '';
      continue;
    }
    if (!isReadableDevanagariUnit(cleaned) && cleaned.length < 25) continue;
    buf += (buf ? ' ' : '') + cleaned;
    // Flush either at explicit verse danda marker "॥ १२ ॥" or substantial sentence boundary
    if (/॥\s*[०-९\d]{1,3}\s*॥\s*$/.test(buf) || buf.length >= 260) {
      if (isReadableDevanagariUnit(buf)) units.push(buf.trim());
      buf = '';
    }
  }
  if (isReadableDevanagariUnit(buf)) units.push(buf.trim());

  return { cfg, units };
}

/**
 * Splits a sequential list of text units across N passages (or span buckets when units < passages),
 * returning clean { text, canonicalSpanIds } slices without empty gaps or dropped text.
 */
function buildSpanSlices(passageDocs, units, { maxPerSpan = 8, separator = ' ' } = {}) {
  const totalP = passageDocs.length;
  const totalU = units.length;
  if (totalP === 0 || totalU === 0) return [];

  const slices = [];
  if (totalU >= totalP) {
    for (let i = 0; i < totalP; i++) {
      const startU = Math.floor((i * totalU) / totalP);
      const endU = Math.max(startU + 1, Math.floor(((i + 1) * totalU) / totalP));
      const chunk = units.slice(startU, endU).join(separator).trim();
      if (chunk) {
        slices.push({
          leadPassage: passageDocs[i],
          canonicalSpanIds: [passageDocs[i].canonicalVerseId],
          text: chunk,
        });
      }
    }
  } else {
    for (let u = 0; u < totalU; u++) {
      const startP = Math.floor((u * totalP) / totalU);
      const rawEndP = Math.max(startP + 1, Math.floor(((u + 1) * totalP) / totalU));
      const endP = Math.min(rawEndP, startP + maxPerSpan);
      const spanPassages = passageDocs.slice(startP, endP);
      if (spanPassages.length > 0 && units[u]?.trim()) {
        slices.push({
          leadPassage: spanPassages[0],
          canonicalSpanIds: spanPassages.map((p) => p.canonicalVerseId),
          text: units[u].trim(),
        });
      }
    }
  }
  return slices;
}

module.exports = {
  romanToInt,
  HINDI_PARVA_CONFIGS,
  parseSanskritAdhyayaWikitext,
  parseKmgParvaSections,
  loadHindiParvaUnits,
  buildSpanSlices,
};
