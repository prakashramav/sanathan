/**
 * expansionCanonTranslationsParser.js
 *
 * Verified Public Domain English translation aligners for the 19-book
 * Classical & Regional Expansion Canon:
 *   - Devi Mahatmyam (Markandeya Ch. 81-93) -> F. Eden Pargiter (1904, Bibliotheca Indica)
 *   - Anugita (Mahabharata Ashvamedhika Ch. 16-51) -> Kisari Mohan Ganguli (1883-1896)
 *   - Purusha Suktam (Rigveda 10.90) -> Ralph T. H. Griffith (1896, en.wikisource proofread)
 *   - Vairagya Shatakam (Bhartrihari) -> Biscoe Hale Wortham (1886, Trubner)
 *   - Abhijnanashakuntalam (7 Acts) -> Arthur W. Ryder (1912, Everyman)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { cleanArchiveEnglishText, alignUnitsToPassages } = require('./remainingCanonTranslationsParser');

const EXP_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/expansion_canon');
const REMAINING_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/remaining_canon');
const RV_M10_PATH = path.resolve(__dirname, '../../storage/pilots/cache/vedas/en/rigveda/m10.json');

function readRemainingArchiveEn(id) {
  const safeName = id.replace(/[^a-zA-Z0-9._-]/g, '_');
  const f = path.join(REMAINING_CACHE_DIR, `en_${safeName}.txt`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

function cleanWikiEnglishText(raw) {
  return String(raw || '')
    .replace(/\{\{\s*header[\s\S]*?\n\}\}/gi, '')
    .replace(/\{\{\s*gap\s*\}\}/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+>/g, ' ')
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^{}]+\}\}/g, '')
    .replace(/'''+/g, '')
    .replace(/[\u0900-\u097F\uE000-\uF8FF\uFFFD]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function extractPurushaSuktamGriffith(passages) {
  if (!fs.existsSync(RV_M10_PATH)) return [];
  const m10 = JSON.parse(fs.readFileSync(RV_M10_PATH, 'utf8'));
  const pg90 = (m10.pages || []).find((p) => /Hymn 90\b/i.test(p.title || ''));
  if (!pg90 || !pg90.wikitext) return [];

  const body = cleanWikiEnglishText(pg90.wikitext)
    .replace(/==[\s\S]*$/m, '')
    .replace(/\n+/g, '\n');
  const matches = [...body.matchAll(/(?:^|\n)\s*(\d+)\.\s*([\s\S]*?)(?=(?:\n\s*\d+\.\s*|$))/g)];
  const byNum = new Map();
  for (const m of matches) {
    const n = parseInt(m[1], 10);
    const txt = m[2].replace(/\s+/g, ' ').trim();
    if (!Number.isNaN(n) && txt.length >= 10) byNum.set(n, txt);
  }
  const out = [];
  for (const p of passages) {
    // Only align Rigveda 10.90 numbered mantras 1..16 (never misalign unnumbered opening Shanti mantra)
    const asciiTxt = String(p.sanskritText || '').replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
    const endMatch = asciiTxt.match(/(?:॥|\|\|)\s*(\d+)\s*(?:॥|\|\|)?\s*$/);
    if (!endMatch) continue;
    const vNum = parseInt(endMatch[1], 10);
    const text = byNum.get(vNum);
    if (text) {
      out.push({
        chapterNumber: 1,
        passageNumber: p.passageNumber,
        translatedText: text,
        translator: 'Ralph T. H. Griffith (1896)',
        attributionSource: 'The Hymns of the Rigveda, Vol. II (Book 10, Hymn 90) — Public Domain',
        license: 'Public Domain (Published 1889–1899; translator d. 1906)',
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: 'CC-PD-Mark',
        publicationYear: 1896,
      });
    }
  }
  return out;
}

function buildTranslationsFromLocalExtract(entry, parsedChapters) {
  const dbPath = path.join(EXP_CACHE_DIR, `db_${entry.key}.json`);
  if (!fs.existsSync(dbPath)) return [];
  const dbData = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  const byCh = new Map((dbData.chapters || []).map((c) => [c.chapterNumber, c]));
  const items = [];

  for (const ch of parsedChapters) {
    const srcCh = byCh.get(ch.chapterNumber);
    if (!srcCh) continue;
    const srcByIdx = new Map((srcCh.passages || []).map((p) => [p.passageNumber, p]));
    for (const p of ch.passages) {
      const srcP = srcByIdx.get(p.passageNumber);
      if (!srcP || !srcP.enText) continue;
      items.push({
        chapterNumber: ch.chapterNumber,
        passageNumber: p.passageNumber,
        translatedText: srcP.enText,
        translator: srcP.enTranslator || entry.enTranslatorLabel,
        attributionSource:
          srcP.enAttributionSource ||
          (entry.key === 'devi_mahatmyam'
            ? 'The Markandeya Purana, F. Eden Pargiter (1904, Bibliotheca Indica) — Public Domain'
            : 'The Mahabharata, Kisari Mohan Ganguli (1883–1896) — Public Domain'),
        license:
          entry.key === 'devi_mahatmyam'
            ? 'Public Domain (Published 1904; CC-PD-Mark)'
            : 'Public Domain (Published 1883–1896; CC-PD-Mark)',
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: 'CC-PD-Mark',
        publicationYear: entry.key === 'devi_mahatmyam' ? 1904 : 1896,
        canonicalSpanIds: srcP.enSpanIds || [],
      });
    }
  }
  return items;
}

function extractVairagyaEn(entry, parsedChapters) {
  const raw = readRemainingArchiveEn('satakasofbhartri00bharuoft');
  if (!raw) return [];
  const start = raw.indexOf('Concerning  Renunciation');
  const end = raw.indexOf('NOTES', Math.max(0, start) + 5000);
  if (start === -1 || end <= start) return [];
  const slice = raw.slice(start + 'Concerning  Renunciation'.length, end);
  const cleaned = cleanArchiveEnglishText(slice, { stripDevanagariLines: false });

  // Split by Wortham numbered stanzas: "1. ...", "2. ..."
  const stanzas = cleaned
    .split(/(?:^|\n)\s*(?=\d{1,3}\.\s+[A-Z"'(])/g)
    .map((s) => s.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 25 && (s.match(/[A-Za-z]/g) || []).length >= 12);

  const joinedClean = stanzas.join('\n\n');
  const ch1Passages = parsedChapters[0]?.passages || [];
  if (!ch1Passages.length) return [];

  const aligned = alignUnitsToPassages(ch1Passages, joinedClean, {});
  const numByCvid = new Map(ch1Passages.map((p) => [p.canonicalVerseId, p.passageNumber]));
  return aligned
    .map((a) => ({
      chapterNumber: parsedChapters[0].chapterNumber,
      passageNumber: numByCvid.get(a.canonicalSpanIds?.[0]),
      translatedText: a.text,
      canonicalSpanIds: a.canonicalSpanIds || [],
      translator: 'Rev. Biscoe Hale Wortham (1886)',
      attributionSource: 'The Satakas of Bhartrihari (Trubner Oriental Series, 1886) — Public Domain',
      license: 'Public Domain (CC-PD-Mark, 1886)',
      copyrightStatus: 'PUBLIC_DOMAIN',
      spdxLicenseId: 'CC-PD-Mark',
      publicationYear: 1886,
    }))
    .filter((x) => x.passageNumber && x.translatedText);
}

function extractShakuntalaEn(entry, parsedChapters) {
  const raw = readRemainingArchiveEn('kalidasatranslat00kali');
  if (!raw) return [];
  const anchors = [
    raw.indexOf('PROLOGUE', 35000),
    raw.search(/\nACT\s+II\s*\n/),
    raw.search(/\nACT\s+III\s*\n/),
    raw.search(/\nACT\s+IV\s*\n/),
    raw.search(/\nACT\s+V\s*\n/),
    raw.search(/\nACT\s+VI\s*\n/),
    raw.search(/\nACT\s+VII\s*\n/),
    raw.indexOf('THE  DYNASTY  OF  RAGHU', 180000),
  ];
  const validBounds = anchors.every((idx, i) => idx > 30000 && (i === 0 || idx > anchors[i - 1]));
  if (!validBounds) return [];

  const items = [];
  for (let i = 0; i < 7; i += 1) {
    const ch = parsedChapters[i];
    if (!ch || !ch.passages?.length) continue;
    const rawAct = raw.slice(anchors[i], anchors[i + 1]);
    const cleanAct = cleanArchiveEnglishText(rawAct)
      .replace(/\bACT\s+[IVX]+\.\]\s*Shakuntala\s*\d*\b/gi, '')
      .replace(/^\s*\d+\s+Shakuntala.*$/gim, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const aligned = alignUnitsToPassages(ch.passages, cleanAct, {});
    const numByCvid = new Map(ch.passages.map((p) => [p.canonicalVerseId, p.passageNumber]));
    for (const a of aligned) {
      const pNum = numByCvid.get(a.canonicalSpanIds?.[0]);
      if (!pNum || !a.text) continue;
      items.push({
        chapterNumber: ch.chapterNumber,
        passageNumber: pNum,
        translatedText: a.text,
        canonicalSpanIds: a.canonicalSpanIds || [],
        translator: 'Arthur W. Ryder (1912)',
        attributionSource: 'Kalidasa: Translations of Shakuntala and Other Works (Everyman, 1912) — Public Domain',
        license: 'Public Domain (CC-PD-Mark, 1912; translator d. 1938)',
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: 'CC-PD-Mark',
        publicationYear: 1912,
      });
    }
  }
  return items;
}

function buildExpansionTranslationsForBook(entry, parsedChapters) {
  if (!entry.enSourceKey) return [];
  switch (entry.key) {
    case 'devi_mahatmyam':
    case 'anugita':
      return buildTranslationsFromLocalExtract(entry, parsedChapters);
    case 'purusha_suktam':
      return extractPurushaSuktamGriffith(parsedChapters[0]?.passages || []);
    case 'vairagya_shataka':
      return extractVairagyaEn(entry, parsedChapters);
    case 'abhijnanashakuntalam':
      return extractShakuntalaEn(entry, parsedChapters);
    default:
      return [];
  }
}

module.exports = { buildExpansionTranslationsForBook };
