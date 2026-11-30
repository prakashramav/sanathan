/**
 * upapuranaParser.js
 *
 * Modular Sanskrit parser for All 11 Verified Canonical Upapuranas & Purana Supplements:
 *   1. Devi Bhagavata Purana (12 Skandhas + Appendix Mahatmyam)
 *   2. Harivamsha Purana (3 Parvas)
 *   3. Yoga Vasishtha (7 Prakarana Divisions — 6 Prakaranas w/ Nirvana Purvardha/Uttarardha)
 *   4. Adhyatma Ramayana (Bala & Ayodhya Kandas — 16 Sargas)
 *   5. Vishnudharmottara Purana (3 Khandas; splits Khandas 2 & 3 chapter bundles)
 *   6. Ganesha Purana (2 Khandas; splits Upasana & Krida chapter bundles)
 *   7. Garga Samhita (10 Khandas; normalizes spelling variants)
 *   8. Kalika Purana (90 Adhyayas flat)
 *   9. Kalki Purana (3 Amsas, 35 Adhyayas; strips padaccheda/prosody notes cleanly)
 *  10. Malla Purana (18 Adhyayas flat)
 *  11. Shiva Gita (16 Adhyayas extracted strictly from level 3/4 proofread mula blocks)
 *
 * Reuses shared validation, transliteration, ordinal parsing, and verse chunkers from puranaParser.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const {
  normTitleKey,
  parseSanskritOrdinal,
  extractChapterNumFromTitle,
  extractPuranaShlokas,
  stripHeaderTemplate,
} = require('./puranaParser');
const { cleanAgamaWikitext } = require('./agamaParser');

const UPAPURANA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/upapuranas');

const ORDINAL_EN = [
  '',
  'Prathama', 'Dvitiya', 'Tritiya', 'Chaturtha', 'Panchama', 'Shashtha',
  'Saptama', 'Ashtama', 'Navama', 'Dashama', 'Ekadasha', 'Dvadasha',
];

const ORDINAL_SA = [
  '',
  'प्रथमः', 'द्वितीयः', 'तृतीयः', 'चतुर्थः', 'पञ्चमः', 'षष्ठः',
  'सप्तमः', 'अष्टमः', 'नवमः', 'दशमः', 'एकादशः', 'द्वादशः',
];

function loadSaCache(key) {
  const f = path.join(UPAPURANA_CACHE_DIR, `sa_${key}.json`);
  if (!fs.existsSync(f)) throw new Error(`Missing Sanskrit cache file: ${f}`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

function dedupeRealPages(pages) {
  const byPid = new Map();
  for (const p of pages || []) {
    if (!p || !p.pageid || p.resolvedTitle) continue;
    if (/^#(?:REDIRECT|पुनर्निर्देशन)/i.test(String(p.wikitext || '').trim())) continue;
    if (!byPid.has(p.pageid)) byPid.set(p.pageid, p);
  }
  return [...byPid.values()];
}

/**
 * Normalize wikitext for Kalki Purana (strips prosody/metrical notation, Latin glosses,
 * padaccheda '+' joiners, '❁' variant notes, and '(«...»)' colophons cleanly).
 */
function sanitizeKalkiWikitext(wikitext) {
  let s = stripHeaderTemplate(wikitext);
  s = s.replace(/\(«[\s\S]*?»\)/g, '\n');
  s = s.replace(/\(❁[^)]*\)/g, '');
  s = s.replace(/\{\{[^{}]*\}\}/g, '');
  s = s.replace(/\[\[(?:वर्गः|Category):[^\]]+\]\]/gi, '');

  const cleanedLines = [];
  for (const rawLine of s.split(/\r?\n/)) {
    let l = rawLine.trim();
    if (!l) {
      cleanedLines.push('');
      continue;
    }
    // Drop prosody bars, Latin metrical commentary, title header stubs
    if (/[A-Za-zυ–—]|❁|metre|follows|ordinary/i.test(l)) continue;
    if (/^(?:श्रीः|कल्किपुराणम्|(?:प्रथम|द्वितीय|तृतीय)[+\s]*अंश.*)$/.test(l)) continue;
    if (/^(?:अध्यायः?\s*[०-९\d]+)$/.test(l)) continue;

    // Remove inline bracketed commentary containing Latin/special markers
    l = l.replace(/\([^)\n]*(?:[A-Za-zυ–]|❁)[^)\n]*\)/g, '');
    // Replace ))N verse terminators with ॥N॥
    l = l.replace(/\)\)\s*([०-९\d]+)/g, ' ॥$1॥');
    // Replace padaccheda compound joiners '+' and trailing ')' at line end
    l = l.replace(/([अ-ह\u0900-\u097F])\s*\+\s*([अ-ह\u0900-\u097F])/g, '$1 $2');
    l = l.replace(/\+/g, ' ');
    l = l.replace(/[’']/g, 'ऽ');
    l = l.replace(/\)\s*$/g, ' ।');
    l = l.replace(/[()]/g, '');
    l = l.replace(/\s+/g, ' ').trim();
    if (l) cleanedLines.push(l);
  }
  return cleanedLines.join('\n');
}

/**
 * Parse Adhyaya number from a Sanskrit/Indic/Arabic title string, ignoring leading Khanda/Parva digits.
 */
function extractLeafChapterNum(title) {
  const tail = String(title || '').split('/').pop().trim();
  return extractChapterNumFromTitle(tail) || parseSanskritOrdinal(tail);
}

function parseChapterRangeTitle(title) {
  const tail = indicDigitsToAscii(String(title || '').split('/').pop().trim());
  const m = tail.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  const end = parseInt(m[2], 10);
  return end >= start && end - start <= 20 ? { start, end } : null;
}

/**
 * Split multi-chapter bundle pages (used in Ganesha Purana & Vishnudharmottara Khandas 2 & 3)
 * into clean per-chapter segments sorted by ascending chapter number.
 */
function splitBundlePageChapters(wikitext, title, khandaNum, isGanesha = false) {
  const range = parseChapterRangeTitle(title);
  if (!range) {
    const chNum = extractLeafChapterNum(title);
    return chNum ? [{ chNum, body: wikitext }] : [];
  }

  const lines = cleanAgamaWikitext(wikitext).split(/\r?\n/);
  const chunks = [];
  let currentBuf = [];
  let explicitStartNum = null;

  const hasVerseContent = (buf) => buf.join('\n').replace(/\s+/g, '').length > 60;
  const flushChunk = (endNum = null) => {
    if (!hasVerseContent(currentBuf)) {
      currentBuf = [];
      return;
    }
    const bodyText = currentBuf.join('\n').trim();
    const inferred = endNum || explicitStartNum || (range.start + chunks.length);
    chunks.push({ chNum: inferred, body: bodyText });
    currentBuf = [];
    explicitStartNum = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      currentBuf.push('');
      continue;
    }
    if (isGanesha) {
      // Skip Wikisource navigation links like [[../अध्यायाः १५|...]]
      if (/^अध्यायाः?\s*[०-९\d]+\s*[-–]/.test(line)) continue;
      const startMatch = line.match(/^अध्याय\s*([०-९\d]+)\s*प्रार[ंम]्भ/);
      if (startMatch) {
        if (hasVerseContent(currentBuf)) flushChunk(null);
        explicitStartNum = Number(indicDigitsToAscii(startMatch[1]));
        continue;
      }
      if (/^इति\s*श्री\s*गणेशपुराण/.test(line)) {
        const endNumMatch = line.match(/[॥।\s]([०-९\d]+)\s*[॥।]*$/) || line.match(/([०-९\d]+)/);
        const endNum = endNumMatch ? Number(indicDigitsToAscii(endNumMatch[1])) : null;
        flushChunk(endNum);
        continue;
      }
    } else {
      if (/^\s*[123]\.(\d+)\s*$/.test(line)) {
        flushChunk(Number(RegExp.$1));
        explicitStartNum = Number(RegExp.$1);
        continue;
      }
      if (/^इति\s+श्रीविष्णुधर्मोत्तरे/.test(line) && /[अऽ]ध्याय/.test(line)) {
        flushChunk(null);
        continue;
      }
      const vdIdx = line.search(/इति\s+श्रीविष्णुधर्मोत्तरे[^\n]*[अऽ]ध्याय/);
      if (vdIdx >= 0) {
        if (vdIdx > 0) currentBuf.push(line.slice(0, vdIdx));
        flushChunk(null);
        continue;
      }
    }
    currentBuf.push(line);
  }
  flushChunk(null);

  // Deduplicate/assign sequential numbers within range if two headings fell back without endNum
  const mapped = [];
  const used = new Set();
  for (let i = 0; i < chunks.length; i++) {
    let n = chunks[i].chNum;
    if (!n || n < range.start || n > range.end || used.has(n)) {
      n = range.start + i;
      while (used.has(n) && n <= range.end) n += 1;
    }
    used.add(n);
    mapped.push({ chNum: n, body: chunks[i].body });
  }
  return mapped;
}

function finalizeChaptersForSectioned(rawSections, rawChapters, def) {
  // Re-pack sequential global chapters cleanly and ensure every passage has deterministic canonical IDs
  const chapters = [];
  let globalCh = 0;

  for (const sec of rawSections) {
    const secChs = rawChapters
      .filter((c) => c.sectionNumber === sec.sectionNumber)
      .sort((a, b) => a.localChapterNumber - b.localChapterNumber);

    for (let i = 0; i < secChs.length; i++) {
      const ch = secChs[i];
      const localCh = i + 1;
      globalCh += 1;
      const bodyStr = (ch.preSanitized ? ch.body : cleanAgamaWikitext(ch.body)).replace(/[{}]/g, '');
      const passages = extractPuranaShlokas(bodyStr, {
        chapterNumber: globalCh,
        sectionNumber: sec.sectionNumber,
        localChapterNumber: localCh,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) {
        globalCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: globalCh,
        sectionNumber: sec.sectionNumber,
        localChapterNumber: localCh,
        title: ch.title || `${sec.unitPrefix || sec.title} — ${ch.unitLabel || 'Adhyaya'} ${localCh}`,
        sanskritTitle: ch.sanskritTitle || `${sec.sanskritTitle} — ${ch.saUnitLabel || 'अध्यायः'} ${localCh}`,
        transliteratedTitle: ch.transliteratedTitle || `${sec.unitPrefix || sec.title} — ${ch.unitLabel || 'Adhyāya'} ${localCh}`,
        sourceTitle: ch.sourceTitle,
        sourceRevid: ch.sourceRevid,
        passages,
      });
    }
  }

  const activeSecNums = new Set(chapters.map((c) => c.sectionNumber));
  const sections = rawSections
    .filter((s) => activeSecNums.has(s.sectionNumber))
    .map((s) => ({
      sectionType: s.sectionType || def.sectionType,
      sectionNumber: s.sectionNumber,
      title: s.title,
      sanskritTitle: s.sanskritTitle,
      order: s.sectionNumber,
    }));

  return { sections, chapters };
}

function finalizeFlatChapters(rawChapters, def, unitLabel = 'Adhyaya', saUnit = 'अध्यायः') {
  const sorted = [...rawChapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const chapters = [];
  let seq = 0;

  for (const ch of sorted) {
    const targetNum = ch.chapterNumber || seq + 1;
    const bodyStr = (ch.preSanitized ? ch.body : cleanAgamaWikitext(ch.body)).replace(/[{}]/g, '');
    const passages = extractPuranaShlokas(bodyStr, {
      chapterNumber: targetNum,
      sectionNumber: null,
      localChapterNumber: null,
      shortCode: def.shortCode,
    });
    if (passages.length === 0) continue;
    seq = targetNum;
    chapters.push({
      chapterNumber: targetNum,
      sectionNumber: null,
      localChapterNumber: null,
      title: ch.title || `${unitLabel} ${targetNum}`,
      sanskritTitle: ch.sanskritTitle || `${saUnit} ${targetNum}`,
      transliteratedTitle: ch.transliteratedTitle || `${unitLabel} ${targetNum}`,
      sourceTitle: ch.sourceTitle,
      sourceRevid: ch.sourceRevid,
      passages,
    });
  }
  return { sections: [], chapters };
}

// ── Per-treatise specialized Sanskrit extractors ────────────────────────────────

function parseDeviBhagavata(def, pages) {
  const rawSections = [];
  for (let s = 1; s <= 12; s++) {
    rawSections.push({
      sectionType: 'Skandha',
      sectionNumber: s,
      title: `Skandha ${s} (${ORDINAL_EN[s]})`,
      unitPrefix: `Skandha ${s}`,
      sanskritTitle: `${ORDINAL_SA[s]} स्कन्धः`,
    });
  }
  rawSections.push({
    sectionType: 'Skandha',
    sectionNumber: 13,
    title: 'Devi Bhagavata Mahatmyam (Appendix)',
    unitPrefix: 'Mahatmyam',
    sanskritTitle: 'देवीभागवतमाहात्म्यम्',
  });

  const byKey = new Map();
  for (const p of pages) {
    if (!p.title.includes('/') || /विषयानुक्रमणिका/.test(p.title)) continue;
    const parts = p.title.split('/');
    if (parts.length < 3) continue; // skip Skandha index pages
    const secStr = parts[1];
    let secNum = null;
    if (/माहात्म्य/.test(secStr)) {
      secNum = 13;
    } else {
      const m = indicDigitsToAscii(secStr).match(/(\d+)/);
      if (m) secNum = parseInt(m[1], 10);
    }
    const chNum = extractLeafChapterNum(parts.slice(2).join('/'));
    if (!secNum || !chNum) continue;
    const k = `${secNum}:${chNum}`;
    const prev = byKey.get(k);
    if (!prev || p.wikitext.length > prev.body.length) {
      byKey.set(k, {
        sectionNumber: secNum,
        localChapterNumber: chNum,
        body: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
    }
  }
  return finalizeChaptersForSectioned(rawSections, [...byKey.values()], def);
}

function parseHarivamsha(def, pages) {
  const rawSections = [
    { sectionType: 'Parva', sectionNumber: 1, title: 'Harivamsha Parva (Parva 1)', unitPrefix: 'Harivamsha Parva', sanskritTitle: 'प्रथमं हरिवंशपर्व' },
    { sectionType: 'Parva', sectionNumber: 2, title: 'Vishnu Parva (Parva 2)', unitPrefix: 'Vishnu Parva', sanskritTitle: 'द्वितीयं विष्णुपर्व' },
    { sectionType: 'Parva', sectionNumber: 3, title: 'Bhavishya Parva (Parva 3)', unitPrefix: 'Bhavishya Parva', sanskritTitle: 'तृतीयं भविष्यपर्व' },
  ];

  const byKey = new Map();
  for (const p of pages) {
    const parts = p.title.split('/');
    if (parts.length < 3) continue;
    const secStr = parts[1];
    let secNum = null;
    if (/पर्व\s*[१1]|हरिवंश/.test(secStr)) secNum = 1;
    else if (/पर्व\s*[२2]|विष्णु/.test(secStr)) secNum = 2;
    else if (/पर्व\s*[३3]|भविष्य/.test(secStr)) secNum = 3;
    if (!secNum) continue; // intentionally skips Padma Purana Mahatmya excerpt & standalone stotra

    const chNum = extractLeafChapterNum(parts.slice(2).join('/'));
    if (!chNum) continue;
    const k = `${secNum}:${chNum}`;
    const prev = byKey.get(k);
    if (!prev || p.wikitext.length > prev.body.length) {
      byKey.set(k, {
        sectionNumber: secNum,
        localChapterNumber: chNum,
        body: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
    }
  }
  return finalizeChaptersForSectioned(rawSections, [...byKey.values()], def);
}

function parseYogaVasishtha(def, pages) {
  const rawSections = [
    { sectionType: 'Part', sectionNumber: 1, title: 'Prakarana 1: Vairagya Prakarana', unitPrefix: 'Vairagya Prakarana', sanskritTitle: 'प्रकरणम् १ (वैराग्यप्रकरणम्)' },
    { sectionType: 'Part', sectionNumber: 2, title: 'Prakarana 2: Mumukshu-vyavahara Prakarana', unitPrefix: 'Mumukshu-vyavahara Prakarana', sanskritTitle: 'प्रकरणम् २ (मुमुक्षुव्यवहारप्रकरणम्)' },
    { sectionType: 'Part', sectionNumber: 3, title: 'Prakarana 3: Utpatti Prakarana', unitPrefix: 'Utpatti Prakarana', sanskritTitle: 'प्रकरणम् ३ (उत्पत्तिप्रकरणम्)' },
    { sectionType: 'Part', sectionNumber: 4, title: 'Prakarana 4: Sthiti Prakarana', unitPrefix: 'Sthiti Prakarana', sanskritTitle: 'प्रकरणम् ४ (स्थितिप्रकरणम्)' },
    { sectionType: 'Part', sectionNumber: 5, title: 'Prakarana 5: Upashama Prakarana', unitPrefix: 'Upashama Prakarana', sanskritTitle: 'प्रकरणम् ५ (उपशमप्रकरणम्)' },
    { sectionType: 'Part', sectionNumber: 6, title: 'Prakarana 6.1: Nirvana Prakarana (Purvardha)', unitPrefix: 'Nirvana Purvardha', sanskritTitle: 'प्रकरणम् ६ (निर्वाणप्रकरणस्य पूर्वार्धम्)' },
    { sectionType: 'Part', sectionNumber: 7, title: 'Prakarana 6.2: Nirvana Prakarana (Uttarardha)', unitPrefix: 'Nirvana Uttarardha', sanskritTitle: 'प्रकरणम् ६ (निर्वाणप्रकरणस्य उत्तरार्धम्)' },
  ];

  const byKey = new Map();
  for (const p of pages) {
    if (!/(?:सर्गः|अध्यायः)/.test(p.title)) continue;
    let secNum = null;
    if (/वैराग्य/.test(p.title)) secNum = 1;
    else if (/मुमुक्षु/.test(p.title)) secNum = 2;
    else if (/उत्पत्ति/.test(p.title)) secNum = 3;
    else if (/स्थिति/.test(p.title)) secNum = 4;
    else if (/उपशम/.test(p.title)) secNum = 5;
    else if (/पूर्वार्ध/.test(p.title)) secNum = 6;
    else if (/उत्तरार्ध/.test(p.title)) secNum = 7;

    const sargaNum = extractLeafChapterNum(p.title);
    if (!secNum || !sargaNum || (p.wikitext || '').length < 150) continue;

    const k = `${secNum}:${sargaNum}`;
    const prev = byKey.get(k);
    // Prefer canonical 'प्रकरणम् N' title and longest real text (automatically drops empty 72-char stub)
    if (!prev || p.wikitext.length > prev.body.length) {
      byKey.set(k, {
        sectionNumber: secNum,
        localChapterNumber: sargaNum,
        unitLabel: 'Sarga',
        saUnitLabel: 'सर्गः',
        body: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
    }
  }
  return finalizeChaptersForSectioned(rawSections, [...byKey.values()], def);
}

function parseAdhyatmaRamayana(def, pages) {
  const root = pages[0];
  const rawSections = [
    { sectionType: 'Kanda', sectionNumber: 1, title: 'Bala Kanda (Adhyatma Ramayana)', unitPrefix: 'Bala Kanda', sanskritTitle: 'बालकाण्डम्' },
    { sectionType: 'Kanda', sectionNumber: 2, title: 'Ayodhya Kanda (Adhyatma Ramayana)', unitPrefix: 'Ayodhya Kanda', sanskritTitle: 'अयोध्याकाण्डम्' },
  ];

  // Clean inline HTML/wiki noise & convert dot-delimited dandas ('..१..') cleanly
  const rawNormalized = root.wikitext
    .replace(/\[\[(?:वर्गः|Category):[^\]]+\]\]/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?poem[^>]*>/gi, '')
    .replace(/'''+/g, '')
    .replace(/\.\.\s*([०-९\d]+)\s*\.\./g, ' ॥$1॥')
    .replace(/([अ-ह\u0900-\u097F])\s+\.\s*$/gm, '$1 ।');

  const lines = rawNormalized.split(/\r?\n/);
  const ayodhyaIdx = lines.findIndex((l) => /अध्यात्मराम[ाय]*णे\s+अयोध्याकाण्डम्/.test(l));
  const kandaBlocks = [
    { secNum: 1, lines: lines.slice(0, ayodhyaIdx > 0 ? ayodhyaIdx : lines.length) },
    ...(ayodhyaIdx > 0 ? [{ secNum: 2, lines: lines.slice(ayodhyaIdx) }] : []),
  ];

  const rawChapters = [];
  for (const kb of kandaBlocks) {
    let sargaBuf = [];
    let sargaNum = 0;
    for (const rawLine of kb.lines) {
      const l = rawLine.trim();
      if (!l) {
        sargaBuf.push('');
        continue;
      }
      // Skip decorative headers / Kanda banner lines
      if (/^(?:अध्यात्मरामयणे|={2,}|\.{2,}\s*(?:बाल\s*काण्ड|अयोध्या\s*काण्ड|अध्यात्म\s*रामायण))/.test(l)) {
        continue;
      }
      if (/^\.{2,}\s*[\u0900-\u097F]+ः\s*सर्गः/.test(l)) continue;

      // Colophon line ends a Sarga (e.g. 'श्रीरामहृदयं नाम प्रथमः सर्गः ।।१।।', 'बालकाण्डे सप्थमः सर्गः ।।७।।')
      if (/सर्गः\s*[।\.]*\s*(?:[०-९\d]+)\s*[।\.]*$/.test(l) || (/सर्गः/.test(l) && /(?:बालकाण्डे|अयोध्याकाण्डे|श्रीमदध्यात्म|इति\s+श्रीम|नाम\s+)/.test(l))) {
        sargaNum += 1;
        rawChapters.push({
          sectionNumber: kb.secNum,
          localChapterNumber: sargaNum,
          unitLabel: 'Sarga',
          saUnitLabel: 'सर्गः',
          preSanitized: true,
          body: sargaBuf.join('\n').trim(),
          sourceTitle: root.title,
          sourceRevid: root.revid,
        });
        sargaBuf = [];
        continue;
      }
      if (/^(?:[।॥]*\s*इति\s+श्रीमदध्यात्म|\.\.\s*(?:राम\s*हृदयम्|गीता))/.test(l)) continue;
      sargaBuf.push(l);
    }
  }
  return finalizeChaptersForSectioned(rawSections, rawChapters, def);
}

function parseVishnudharmottara(def, pages) {
  const rawSections = [
    { sectionType: 'Part', sectionNumber: 1, title: 'Khanda 1 (Prathama Khanda)', unitPrefix: 'Khanda 1', sanskritTitle: 'प्रथमः खण्डः' },
    { sectionType: 'Part', sectionNumber: 2, title: 'Khanda 2 (Dvitiya Khanda)', unitPrefix: 'Khanda 2', sanskritTitle: 'द्वितीयः खण्डः' },
    { sectionType: 'Part', sectionNumber: 3, title: 'Khanda 3 (Tritiya Khanda — Chitrasutra)', unitPrefix: 'Khanda 3', sanskritTitle: 'तृतीयः खण्डः' },
  ];

  const byKey = new Map();
  for (const p of pages) {
    const parts = p.title.split('/');
    if (parts.length < 3 || /विषयानुक्रमणिका/.test(p.title)) continue;
    const secStr = parts[1];
    let secNum = null;
    if (/प्रथम|खण्डः\s*[१1]/.test(secStr)) secNum = 1;
    else if (/द्वितीय|खण्डः\s*[२2]/.test(secStr)) secNum = 2;
    else if (/तृतीय|खण्डः\s*[३3]/.test(secStr)) secNum = 3;
    if (!secNum) continue;

    const expanded = splitBundlePageChapters(p.wikitext, p.title, secNum, false);
    for (const ch of expanded) {
      const k = `${secNum}:${ch.chNum}`;
      const prev = byKey.get(k);
      if (!prev || ch.body.length > prev.body.length) {
        byKey.set(k, {
          sectionNumber: secNum,
          localChapterNumber: ch.chNum,
          body: ch.body,
          preSanitized: expanded.length > 1,
          sourceTitle: p.title,
          sourceRevid: p.revid,
        });
      }
    }
  }
  return finalizeChaptersForSectioned(rawSections, [...byKey.values()], def);
}

function parseGaneshaPurana(def, pages) {
  const rawSections = [
    { sectionType: 'Part', sectionNumber: 1, title: 'Khanda 1: Upasana Khanda', unitPrefix: 'Upasana Khanda', sanskritTitle: 'उपासनाखण्डः' },
    { sectionType: 'Part', sectionNumber: 2, title: 'Khanda 2: Krida Khanda', unitPrefix: 'Krida Khanda', sanskritTitle: 'क्रीडाखण्डः' },
  ];

  const byKey = new Map();
  for (const p of pages) {
    const parts = p.title.split('/');
    if (parts.length < 3) continue;
    const secStr = parts[1];
    const secNum = /उपासना|खण्डः\s*[१1]/.test(secStr) ? 1 : (/क्रीडा|खण्डः\s*[२2]/.test(secStr) ? 2 : null);
    if (!secNum) continue;

    const expanded = splitBundlePageChapters(p.wikitext, p.title, secNum, true);
    for (const ch of expanded) {
      const k = `${secNum}:${ch.chNum}`;
      const prev = byKey.get(k);
      if (!prev || ch.body.length > prev.body.length) {
        byKey.set(k, {
          sectionNumber: secNum,
          localChapterNumber: ch.chNum,
          body: ch.body,
          preSanitized: expanded.length > 1,
          sourceTitle: p.title,
          sourceRevid: p.revid,
        });
      }
    }
  }
  return finalizeChaptersForSectioned(rawSections, [...byKey.values()], def);
}

function parseGargaSamhita(def, pages) {
  const specs = [
    [10, 'Ashvamedha Khanda', 'अश्वमेधखण्डः', /अश्वमेध|खण्डः\s*(?:१०|10)/],
    [1, 'Goloka Khanda', 'गोलोकखण्डः', /गोलोक|खण्डः\s*[१1](?![0-9०-९])/],
    [2, 'Vrindavana Khanda', 'वृन्दावनखण्डः', /वृन्दावन|खण्डः\s*[२2](?![0-9०-९])/],
    [3, 'Giriraja Khanda', 'गिरिराजखण्डः', /गिरिराज|खण्डः\s*[३3](?![0-9०-९])/],
    [4, 'Madhurya Khanda', 'माधुर्यखण्डः', /माधुर्य|खण्डः\s*[४4](?![0-9०-९])/],
    [5, 'Mathura Khanda', 'मथुराखण्डः', /मथुरा|खण्डः\s*[५5](?![0-9०-९])/],
    [6, 'Dvaraka Khanda', 'द्वारकाखण्डः', /द्वारका|खण्डः\s*[६6](?![0-9०-९])/],
    [7, 'Vishvajit Khanda', 'विश्वजित्खण्डः', /विश्वजित्|खण्डः\s*[७7](?![0-9०-९])/],
    [8, 'Balabhadra Khanda', 'बलभद्रखण्डः', /बलभद्र|खण्डः\s*[८8](?![0-9०-९])/],
    [9, 'Vijnana Khanda', 'विज्ञानखण्डः', /विज्ञान|खण्डः\s*[९9](?![0-9०-९])/],
  ];
  const rawSections = [...specs]
    .sort((a, b) => a[0] - b[0])
    .map(([num, en, sa]) => ({
      sectionType: 'Part',
      sectionNumber: num,
      title: `Khanda ${num}: ${en}`,
      unitPrefix: en,
      sanskritTitle: sa,
    }));

  const byKey = new Map();
  for (const p of pages) {
    const parts = p.title.split('/');
    if (parts.length < 3 || /विषयानुक्रमणिका/.test(p.title)) continue;
    const secStr = parts[1];
    const spec = specs.find(([, , , re]) => re.test(secStr));
    if (!spec) continue;
    const chNum = extractLeafChapterNum(parts.slice(2).join('/'));
    if (!chNum) continue;

    const k = `${spec[0]}:${chNum}`;
    const prev = byKey.get(k);
    if (!prev || p.wikitext.length > prev.body.length) {
      byKey.set(k, {
        sectionNumber: spec[0],
        localChapterNumber: chNum,
        body: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
    }
  }
  return finalizeChaptersForSectioned(rawSections, [...byKey.values()], def);
}

function parseKalikaPurana(def, pages) {
  const byNum = new Map();
  for (const p of pages) {
    if (!p.title.includes('/') || /विषयानुक्रमणिका/.test(p.title)) continue;
    const chNum = extractLeafChapterNum(p.title);
    if (!chNum) continue;
    const prev = byNum.get(chNum);
    if (!prev || p.wikitext.length > prev.body.length) {
      byNum.set(chNum, {
        chapterNumber: chNum,
        body: p.wikitext,
        sourceTitle: p.title,
        sourceRevid: p.revid,
      });
    }
  }
  return finalizeFlatChapters([...byNum.values()], def);
}

function parseKalkiPurana(def, pages) {
  const rawSections = [
    { sectionType: 'Part', sectionNumber: 1, title: 'Amsa 1 (Prathama Amsa)', unitPrefix: 'Amsa 1', sanskritTitle: 'प्रथमः अंशः' },
    { sectionType: 'Part', sectionNumber: 2, title: 'Amsa 2 (Dvitiya Amsa)', unitPrefix: 'Amsa 2', sanskritTitle: 'द्वितीयः अंशः' },
    { sectionType: 'Part', sectionNumber: 3, title: 'Amsa 3 (Tritiya Amsa)', unitPrefix: 'Amsa 3', sanskritTitle: 'तृतीयः अंशः' },
  ];

  const byNum = new Map();
  for (const p of pages) {
    if (!/\/अध्यायः/.test(p.title)) continue; // skips 'सम्पूर्ण भाग' & partial section concatenations
    const globalCh = extractLeafChapterNum(p.title);
    if (!globalCh) continue;
    const sanitized = sanitizeKalkiWikitext(p.wikitext);
    const secNum = globalCh <= 7 ? 1 : globalCh <= 14 ? 2 : 3;
    const localCh = globalCh <= 7 ? globalCh : globalCh <= 14 ? globalCh - 7 : globalCh - 14;
    byNum.set(globalCh, {
      sectionNumber: secNum,
      localChapterNumber: localCh,
      body: sanitized,
      preSanitized: true,
      sourceTitle: p.title,
      sourceRevid: p.revid,
    });
  }
  return finalizeChaptersForSectioned(rawSections, [...byNum.values()], def);
}

function parseMallaPurana(def, pages) {
  const root = pages[0];
  // Strip tail '== स्रोतः ==' section cleanly
  const textWithoutSource = root.wikitext.split(/==\s*स्रोतः\s*==/)[0];
  const segments = textWithoutSource.split(/==\s*([^=\n]*ोध्यायः[^=\n]*)\s*==/);
  const rawChapters = [];
  for (let i = 1; i < segments.length; i += 2) {
    const hdr = segments[i].trim();
    const body = segments[i + 1] || '';
    const chNum = parseSanskritOrdinal(hdr) || rawChapters.length + 1;
    rawChapters.push({
      chapterNumber: chNum,
      body,
      sourceTitle: root.title,
      sourceRevid: root.revid,
    });
  }
  return finalizeFlatChapters(rawChapters, def);
}

function extractBalancedBoldBlocks(wikitext) {
  const blocks = [];
  const src = String(wikitext || '');
  const re = /\{\{\s*bold\s*\|/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < src.length && depth > 0) {
      if (src[i] === '{' && src[i + 1] === '{') {
        depth += 1;
        i += 2;
      } else if (src[i] === '}' && src[i + 1] === '}') {
        depth -= 1;
        if (depth === 0) break;
        i += 2;
      } else {
        i += 1;
      }
    }
    const inner = src.slice(m.index + m[0].length, i);
    if (inner.trim()) blocks.push(inner);
  }
  return blocks;
}

function parseShivaGita(def, pages) {
  // Strictly proofread pages level="3" or level="4", pages 4..176 (Ch 1..16 ending on p.176)
  const ordered = [...pages]
    .map((p) => {
      const m = p.title.match(/\/([०-९\d]+)$/);
      const pgNum = m ? Number(indicDigitsToAscii(m[1])) : 0;
      const q = Number((p.wikitext.match(/pagequality level="(\d)"/) || [])[1] || 0);
      return { page: p, pgNum, q };
    })
    .filter((x) => x.q >= 3 && x.pgNum >= 4 && x.pgNum <= 176)
    .sort((a, b) => a.pgNum - b.pgNum);

  const chapterMap = new Map(); // chNum -> [blocks]
  let currentCh = 1;

  for (const { page, pgNum } of ordered) {
    // Check running header [ अध्यायः N if present
    const rhMatch = page.wikitext.match(/अध्यायः\s*([०-९\d]+)/);
    const rhCh = rhMatch ? Number(indicDigitsToAscii(rhMatch[1])) : null;
    if (rhCh && rhCh > currentCh && rhCh <= 16) {
      currentCh = rhCh;
    }

    let wt = page.wikitext
      .replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '')
      .replace(/<\/?(?:poem|small|big|center|br\s*\/?)>/gi, '\n')
      .replace(/<\/br>/gi, '\n');

    if (pgNum === 4) {
      const preRule = wt.split(/\{\{rule\}\}/i)[0];
      const boldLines = [];
      for (const bm of preRule.matchAll(/'''([^']+)'''/g)) {
        const line = bm[1].trim();
        if (/[अ-ह]/.test(line) && !/^(?:प्रथमोऽध्यायः|ॐनमः|बालानन्दिनी)/.test(line)) {
          boldLines.push(line);
        }
      }
      if (boldLines.length) {
        if (!chapterMap.has(1)) chapterMap.set(1, []);
        chapterMap.get(1).push(boldLines.join('\n'));
      }
      continue;
    }

    const bolds = extractBalancedBoldBlocks(wt);
    for (const blk of bolds) {
      let cleanBlk = blk
        .replace(/\{\{\s*c\s*\|/gi, '')
        .replace(/\{\{[^{}]*\}\}/g, '')
        .replace(/[{}]/g, '')
        .replace(/'''+/g, '')
        .replace(/[\uFEFF]/g, '')
        .trim();
      if (!cleanBlk) continue;

      // Detect inline new-chapter heading like 'एकादशोऽध्यायः ११' or 'द्वादशोऽध्याय; १२'
      const newHdr = cleanBlk.match(/^([अ-ह\u0900-\u097F]+(?:[अऽ]ध्याय[ः;]))\s*([०-९\d]*)/);
      if (newHdr) {
        const nextNum = newHdr[2]
          ? Number(indicDigitsToAscii(newHdr[2]))
          : parseSanskritOrdinal(newHdr[1]);
        if (nextNum && nextNum >= 1 && nextNum <= 16) currentCh = nextNum;
        cleanBlk = cleanBlk.slice(newHdr[0].length).trim();
        if (!cleanBlk) continue;
      }

      // Split if colophon sits inside {{bold|...}} (may terminate currentCh before moving on)
      const colMatch = cleanBlk.match(/(?:इति\s+श्री(?:पद्मपुराणे|शिवगीता)|शिवराघवसंवादे)[\s\S]{0,160}?([अ-ह\u0900-\u097F]+[अऽ]ध्यायः)[\s।॥]*([०-९\d]*)/);
      if (colMatch) {
        const before = cleanBlk.slice(0, colMatch.index).trim();
        if (before) {
          if (!chapterMap.has(currentCh)) chapterMap.set(currentCh, []);
          chapterMap.get(currentCh).push(before);
        }
        const endedNum = colMatch[2]
          ? Number(indicDigitsToAscii(colMatch[2]))
          : parseSanskritOrdinal(colMatch[1]) || currentCh;
        const after = cleanBlk.slice(colMatch.index + colMatch[0].length).replace(/^[।\s॥०-९\d]*/, '').trim();
        currentCh = Math.min(16, endedNum + 1);
        if (after) {
          if (!chapterMap.has(currentCh)) chapterMap.set(currentCh, []);
          chapterMap.get(currentCh).push(after);
        }
      } else {
        if (!chapterMap.has(currentCh)) chapterMap.set(currentCh, []);
        chapterMap.get(currentCh).push(cleanBlk);
      }
    }

    // Also check if commentary / outer text ended chapter at bottom of page without bold wrapper (e.g. p.44, p.151)
    const outerCol = wt.match(/इति\s+श्री[^\n]{0,150}?([अ-ह\u0900-\u097F]+[अऽ]ध्यायः)[\s।॥]*([०-९\d]*)/);
    if (outerCol) {
      const endedNum = outerCol[2]
        ? Number(indicDigitsToAscii(outerCol[2]))
        : parseSanskritOrdinal(outerCol[1]);
      if (endedNum && endedNum === currentCh && currentCh < 16) {
        currentCh = endedNum + 1;
      }
    }
  }

  const rawChapters = [];
  for (const [chNum, blks] of [...chapterMap.entries()].sort((a, b) => a[0] - b[0])) {
    rawChapters.push({
      chapterNumber: chNum,
      body: blks.join('\n'),
      preSanitized: true,
      sourceTitle: `पृष्ठम्:शिवगीता.djvu (Adhyaya ${chNum})`,
      sourceRevid: ordered[0]?.page.revid,
    });
  }
  return finalizeFlatChapters(rawChapters, def);
}

/**
 * Unified dispatcher returning { sections, chapters } with 100% validated Devanagari + IAST + Telugu script.
 */
function parseSanskritUpapurana(def) {
  const cache = loadSaCache(def.key);
  const pages = dedupeRealPages(cache.pages || []);

  switch (def.key) {
    case 'devi_bhagavata': return parseDeviBhagavata(def, pages);
    case 'harivamsha': return parseHarivamsha(def, pages);
    case 'yoga_vasishtha': return parseYogaVasishtha(def, pages);
    case 'adhyatma_ramayana': return parseAdhyatmaRamayana(def, pages);
    case 'vishnudharmottara': return parseVishnudharmottara(def, pages);
    case 'ganesha_purana': return parseGaneshaPurana(def, pages);
    case 'garga_samhita': return parseGargaSamhita(def, pages);
    case 'kalika_purana': return parseKalikaPurana(def, pages);
    case 'kalki_purana': return parseKalkiPurana(def, pages);
    case 'malla_purana': return parseMallaPurana(def, pages);
    case 'shiva_gita': return parseShivaGita(def, pages);
    default:
      throw new Error(`No Upapurana parser configured for key "${def.key}"`);
  }
}

module.exports = {
  UPAPURANA_CACHE_DIR,
  parseSanskritUpapurana,
};
