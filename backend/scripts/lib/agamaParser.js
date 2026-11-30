/**
 * agamaParser.js
 *
 * Comprehensive modular parser for all 47 Verified Canonical Agamas & Tantras:
 *   - Saiva Siddhanta & Pasupata (7)
 *   - Kasmira Saiva: Trika, Spanda & Pratyabhijna (11)
 *   - Vaisnava Pancaratra, Vaikhanasa & Agama Pramanyam (17)
 *   - Sakta Agamas & Tantras (12)
 *
 * Enforces strict clean-text hygiene (strips headers, nav tables, footnotes,
 * editorial brackets, commentary prose in Karika/Bhasya editions) and generates
 * deterministic IAST transliteration + Telugu-script Sanskrit on every passage.
 */
'use strict';

const path = require('path');
const { indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const {
  normTitleKey,
  cleanWikitextForSanskrit,
  parseSanskritOrdinal,
  extractChapterNumFromTitle,
  buildValidatedShloka,
  extractPuranaShlokas,
} = require('./puranaParser');
const { toIndicDigits, stripTailSourcesSection } = require('./upavedaParser');
const { uniquePages } = require('./vedangaParser');

const AGAMA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/agamas');

const EDITORIAL_LINE_RE =
  /^(?:श्रीभारतधर्ममार्तण्ड|प्रत्नविद्याप्रकाश|तत्त्वविवेचकाख्य|अस्य\s+ग्रन्थस्य\s+सर्वे|संवत्\s+[०-९]+|खैस्ताब्द\s+[०-९]+|काश्मीर\s+श्रीनगर|उद्दिष्टकार्यालयस्थ|संगृह्य|पाश्चात्य\s*विद्वत्|परिष्कृत्य|मुम्बययां|तदध्यक्ष|Cओलोफोन्|\[?\s*श्रीमत्प्रताप|श्रीप्रतापसिंहवर|संस्कारैः\s+परिष्कृत्य|\[?\s*शाक\s*एर|मधुसूदनकौलेन|राजाधिराज\s*हरिसिंह|उच्चैः\s*पदाधिकृति|श्रीरामचन्द्रविबुध|संपाद्य\s*शास्त्रि|प्राकाशि\s*शास्त्रि|मुकुन्द\s*-?\s*रामाध्यक्ष|पूर्त्या\s*शुद्ध्या|तिलकम्|शुभमस्तु\s+साधक|श्रीमन्महामाहेश्वराचार्य|प्रोक्ताचार्येणैव\s+विवृतश्च|श्रीमहानयप्रकाशः$|श्रीमन्महाप्रकाशवपुषे|गन्धर्वतन्त्रम्\s*।\s*श्रीनगर|श्रीपरमदेवतायै|कर्पूरादिस्तोत्रम्\.\.|श्रीगुरवे\s+नमः\s*\.)/i;

/**
 * Strip Wikisource headers, tables, nav templates, footnotes, KSTS print colophons,
 * and stray replacement chars while preserving authentic Devanagari verses/sutras.
 */
function cleanAgamaWikitext(wikitext, opts = {}) {
  let s = String(wikitext || '');
  s = stripTailSourcesSection(s);
  s = s.replace(/\uFFFD/g, '');
  s = s.replace(/<inputbox>[\s\S]*?<\/inputbox>/gi, '');
  s = s.replace(/<(?:includeonly|noinclude)>[\s\S]*?<\/(?:includeonly|noinclude)>/gi, '');
  s = s.replace(/\{\|[\s\S]*?\|\}/g, '');
  // Repeatedly strip flat/nested {{...}} templates
  let guard = 0;
  while (/\{\{[^{}]*\}\}/.test(s) && guard < 15) {
    s = s.replace(/\{\{[^{}]*\}\}/g, '');
    guard += 1;
  }
  s = s.replace(/\{\{header[\s\S]*?\}\}/gi, '');
  s = s.replace(/\[\[(?:वर्गः|Category):[^\]]+\]\]/gi, '');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/?(?:poem|pre|div|span|center|p|font|small|big)[^>]*>/gi, '');
  s = s.replace(/'''?/g, '');

  if (opts.stripVariantBrackets !== false) {
    // Bounded single-line replacement prevents catastrophic backtracking on unbalanced '['
    s = s.replace(/\[[^\]\n]{1,280}\]/g, (blk) =>
      /(?:पु\s*:|पाठः|मातृका|अ\.\s*म\.|Verehrung|[A-Za-z]{3,}|[०-९\d]+\s+[^\]]+)/i.test(blk)
        ? ''
        : blk
    );
  }
  if (opts.stripInlineFootnoteNumbers) {
    // e.g. "(1)नमो" or "[12]" inside verses
    s = s.replace(/\(\d+\)/g, '');
    s = s.replace(/\[\d+\]/g, '');
  }

  const lines = s.split(/\r?\n/);
  const kept = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      kept.push('');
      continue;
    }
    if (EDITORIAL_LINE_RE.test(line)) continue;
    // Drop pure print-house page pins like "(प्. २)"
    if (/^\(प्\.\s*[०-९\d]+\)$/.test(line)) continue;
    // Drop standalone Roman apparatus/divider lines without Devanagari
    if (/^[_\-*.\s]+$/.test(line)) continue;
    kept.push(line);
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Cleanly convert ASCII || N || and multi-level dotted refs (१,१.१ -> १.१.१)
 * before running puranaParser's verse chunker, or use a unified Agama shloka extractor.
 */
function extractAgamaShlokas(wikitext, meta, opts = {}) {
  const cleanedRaw = cleanAgamaWikitext(wikitext, opts);
  let normalized = cleanWikitextForSanskrit(cleanedRaw)
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥');

  if (opts.asciiDotVerseEndings) {
    // Handles ". 1\n" (Purushottama Samhita) and ".. १..\n" (Karpuradi Stotra)
    normalized = normalized
      .replace(/\.\.\s*([०-९\d]+)\s*\.\./g, ' ॥ $1 ॥\n')
      .replace(/\.\s*([०-९\d]+)\s*(?=\n|$)/gm, ' ॥ $1 ॥\n');
  }

  const cleaned = normalized
    // Convert M,N.K or N-M verse markers inside ॥ ... ॥ so purana termRe doesn't split badly
    .replace(/॥\s*([०-९\d]+(?:[.,-][०-९\d]+)*)\s*॥/g, (_, numStr) => {
      const last = indicDigitsToAscii(numStr).split(/[.,-]/).pop();
      return `॥ ${toIndicDigits(last || 1)} ॥`;
    });

  const out = extractPuranaShlokas(cleaned, meta);
  if (out.length > 0) return out;

  // Fallback: unnumbered verses separated by blank lines (e.g., short stotras)
  const blocks = cleaned
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\s+/g, ' ').trim())
    .filter((b) => (b.match(/[\u0900-\u097F]/g) || []).length >= 12);

  const fallbackOut = [];
  let seq = 0;
  for (const blk of blocks) {
    seq += 1;
    const doc = buildValidatedShloka({
      raw: blk,
      chapterNumber: meta.chapterNumber,
      sectionNumber: meta.sectionNumber ?? null,
      localChapterNumber: meta.localChapterNumber ?? null,
      passageNumber: seq,
      shortCode: meta.shortCode,
    });
    if (doc) fallbackOut.push(doc);
    else seq -= 1;
  }
  return fallbackOut;
}

function buildSutraPassages(lines, meta, passageType = 'Sutra') {
  const out = [];
  let seq = 0;
  for (const rawLine of lines) {
    const clean = cleanWikitextForSanskrit(rawLine)
      .replace(/^\s*:\s*/, '')
      .replace(/\{[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if ((clean.match(/[\u0900-\u097F]/g) || []).length < 4) continue;
    seq += 1;
    const doc = buildValidatedShloka({
      raw: clean,
      chapterNumber: meta.chapterNumber,
      sectionNumber: meta.sectionNumber ?? null,
      localChapterNumber: meta.localChapterNumber ?? null,
      passageNumber: seq,
      shortCode: meta.shortCode,
    });
    if (doc) {
      doc.passageType = passageType;
      out.push(doc);
    } else {
      seq -= 1;
    }
  }
  return out;
}

function cleanPrettyTitle(raw, prefixRegex) {
  let t = String(raw || '').replace(prefixRegex, '').trim();
  t = t.replace(/^\s*[/_-]+\s*/, '').trim();
  return t;
}

function extractNumericOrderFromPageTitle(pageTitle, fallbackIdx) {
  const leaf = String(pageTitle || '').split('/').pop().trim();
  const asciiLeaf = indicDigitsToAscii(leaf);
  const trailingNum = asciiLeaf.match(/(\d+)\s*$/);
  if (trailingNum) return parseInt(trailingNum[1], 10);
  const midNum = asciiLeaf.match(/(?:अध्यायः?|पटलः?)\s*[-–:]?\s*(\d+)/);
  if (midNum) return parseInt(midNum[1], 10);
  const ord = parseSanskritOrdinal(leaf);
  if (ord) return ord;
  const ex = extractChapterNumFromTitle(leaf);
  if (ex) return ex;
  if (/परिशिष्ट/.test(leaf)) return 99999;
  return 10000 + fallbackIdx;
}

function sortSubpagesNumerically(pages, rootPrefix) {
  const cleanRoot = String(rootPrefix || '').replace(/[/\s]+$/, '');
  const filtered = uniquePages(pages).filter((p) => {
    const t = normTitleKey(p.title);
    if (!t || t === normTitleKey(cleanRoot) || t === normTitleKey(`${cleanRoot}/`)) return false;
    if ((p.wikitext || '').length < 150) return false;
    return true;
  });

  return filtered
    .map((p, idx) => ({
      page: p,
      sortKey: extractNumericOrderFromPageTitle(p.title, idx),
      idx,
    }))
    .sort((a, b) => (a.sortKey !== b.sortKey ? a.sortKey - b.sortKey : a.idx - b.idx))
    .map((x) => x.page);
}

// ── SPECIALIZED PARSER 1: SATTVATA SAMHITA (Mula Slokas separated from Bhasya) ──
function extractSattvataMulaShlokas(wikitext, meta) {
  const body = cleanAgamaWikitext(wikitext, {
    stripVariantBrackets: true,
    stripInlineFootnoteNumbers: true,
  });

  // Normalize || -> ॥, । । -> ॥, । N । -> ॥ N ॥
  const normalized = body
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    .replace(/।\s*([०-९\d]+)\s*॥/g, '॥ $1 ॥')
    .replace(/\|\s*([०-९\d]+)\s*\|\|/g, '॥ $1 ॥');

  // Split right after every ॥ N ॥ ending
  const blocks = [];
  const re = /([\s\S]*?॥\s*[०-९\d]+\s*॥)/g;
  let m;
  while ((m = re.exec(normalized)) !== null) {
    const seg = m[1].trim();
    if (seg) blocks.push(seg);
  }

  // Separate crisp verse couplets (short lines, <= 340 chars, NOT commentary prose)
  // from long Alasimgabhatta Bhasya prose paragraphs ending in the same ।। N ।।
  const BHS_START_RE =
    /^(?:अत्र\s+|तत्र\s+|अथ\s+भगवान्|एतदेव|इति\s+श्री|किञ्च|ननु\s+|यत्तु\s+|तथाहि|अस्यार्थः|भावार्थः|तदुक्तम्)/;
  const verses = [];
  let seq = 0;
  let seenNumbers = new Set();

  for (const rawBlk of blocks) {
    const cleanBlk = rawBlk
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^(?:सात्वतसंहिता|अलशिङ्गभट्ट|प्रथमः|द्वितीयः|इति\s+श्रीमौञ्ज्यायन|इति\s+श्री\s*पाञ्चरात्र)/.test(l))
      .join('\n')
      .trim();
    if (!cleanBlk) continue;

    const numMatch = cleanBlk.match(/॥\s*([०-९\d]+)\s*॥\s*$/);
    const numVal = numMatch ? parseInt(indicDigitsToAscii(numMatch[1]), 10) : null;
    const lines = cleanBlk.split('\n');
    const maxLineLen = Math.max(...lines.map((l) => l.length));
    const singleSpaceLen = cleanBlk.replace(/\s+/g, ' ').length;

    // A root verse is metrical (2-4 short lines or <= 300 chars total, not prose starter)
    const looksLikeBhasya =
      singleSpaceLen > 340 ||
      maxLineLen > 140 ||
      BHS_START_RE.test(cleanBlk) ||
      (numVal !== null && seenNumbers.has(numVal) && singleSpaceLen > 180);

    if (looksLikeBhasya) continue;
    if (numVal !== null) seenNumbers.add(numVal);

    seq += 1;
    const doc = buildValidatedShloka({
      raw: cleanWikitextForSanskrit(cleanBlk),
      chapterNumber: meta.chapterNumber,
      sectionNumber: meta.sectionNumber ?? null,
      localChapterNumber: meta.localChapterNumber ?? null,
      passageNumber: seq,
      shortCode: meta.shortCode,
    });
    if (doc) verses.push(doc);
    else seq -= 1;
  }

  return verses.length >= 3 ? verses : extractAgamaShlokas(wikitext, meta, { stripInlineFootnoteNumbers: true });
}

// ── SPECIALIZED PARSER 2: PARAMARTHASARA (105 Arya Karikas from Yogaraja Vivrti) ──
function parseParamarthasara(saCache, def) {
  const body = cleanAgamaWikitext(saCache.pages[0]?.wikitext || '', { stripVariantBrackets: true });
  // Start right at root verse 1 ("परं परस्थं") skipping Yogaraja's 2 opening invocation verses
  const startIdx = body.indexOf('परं परस्थं');
  const slice = startIdx >= 0 ? body.slice(startIdx) : body;

  const chunks = [];
  const re = /([\s\S]*?॥\s*([०-९\d]+)\s*॥)/g;
  const seen = new Set();
  let m;
  let lastNum = 0;

  while ((m = re.exec(slice)) !== null) {
    const rawSeg = m[1].trim();
    const vNum = parseInt(indicDigitsToAscii(m[2]), 10);
    if (!Number.isFinite(vNum) || vNum < 1 || vNum > 106) continue;
    if (seen.has(vNum)) continue;
    if (lastNum > 0 && vNum < lastNum) continue; // Monotonic guard (skips inner Yogaraja colophon verses 1..2 at tail)

    // Take only the last 1-4 short poetic lines right before "॥ N ॥" (root Arya karika)
    const segLines = rawSeg.split('\n').map((l) => l.trim()).filter(Boolean);
    const poeticLines = [];
    for (let i = segLines.length - 1; i >= 0; i -= 1) {
      const ln = segLines[i];
      if (poeticLines.length > 0 && (ln.length > 135 || /^(?:इह\s|अत्र\s|तत्र\s|ननु\s|यत्तु|अन्यच्च|तदित्थम्|एवम्|अत\s|तथा\s|किञ्च|उक्तं\s*च|इति\s)/.test(ln))) {
        break;
      }
      poeticLines.unshift(ln);
      if (poeticLines.length >= 4) break;
    }
    const verseText = cleanWikitextForSanskrit(poeticLines.join('\n')).replace(/\s+\n/g, '\n').trim();
    if (verseText.length < 20) continue;

    seen.add(vNum);
    lastNum = vNum;
    chunks.push({ vNum, text: verseText });
  }

  const passages = [];
  let seq = 0;
  for (const ch of chunks) {
    seq += 1;
    const doc = buildValidatedShloka({
      raw: ch.text,
      chapterNumber: 1,
      sectionNumber: null,
      localChapterNumber: null,
      passageNumber: seq,
      shortCode: def.shortCode,
    });
    if (doc) passages.push(doc);
    else seq -= 1;
  }

  return {
    sections: [],
    chapters: [
      {
        chapterNumber: 1,
        sectionNumber: null,
        localChapterNumber: 1,
        title: 'Paramarthasara (105 Arya Karikas)',
        sanskritTitle: 'परमार्थसारः (मूलकारिकाः)',
        transliteratedTitle: 'Paramārthasāraḥ',
        passages,
      },
    ],
  };
}

// ── SPECIALIZED PARSER 3: KARIKA-WITH-COMMENTARY EXTRACTORS ────────────────────
function extractRootKarikasSequential(rawText, def, maxExpected = 150) {
  const body = cleanAgamaWikitext(rawText, { stripVariantBrackets: true })
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    .replace(/।\s*([०-९\d]+)\s*॥/g, '॥ $1 ॥')
    .replace(/।\s*([०-९\d]+)\s*।+/g, '॥ $1 ॥');

  const re = /([\s\S]*?॥\s*([०-९\d]+)\s*॥)/g;
  const picked = new Map();
  let m;

  while ((m = re.exec(body)) !== null) {
    const rawSeg = m[1].trim();
    const num = parseInt(indicDigitsToAscii(m[2]), 10);
    if (!Number.isFinite(num) || num < 1 || num > maxExpected) continue;
    if (picked.has(num)) continue;

    // Strip leading commentary prose if multi-sentence
    const lines = rawSeg
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^[०-९\d]+\)$/.test(l) && !/^(?:अत्र\s|वृत्तिः|अथ\s+कामकलाविलासः)/.test(l));

    // Keep short metrical lines ending at ॥ N ॥
    const verseLines = [];
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const l = lines[i];
      if (verseLines.length > 0 && (l.length > 140 || /^[०-९\d]+\)/.test(l) || /^(?:अत्र|वृत्तिः|ननु|यदा|एवम्|तथाहि|अस्य)/.test(l))) {
        break;
      }
      verseLines.unshift(l);
      if (verseLines.length >= 4) break;
    }
    const candidate = cleanWikitextForSanskrit(verseLines.join('\n')).trim();
    if (candidate.length >= 16) picked.set(num, candidate);
  }

  const ordered = [...picked.entries()].sort((a, b) => a[0] - b[0]);
  const passages = [];
  let seq = 0;
  for (const [, text] of ordered) {
    seq += 1;
    const doc = buildValidatedShloka({
      raw: text,
      chapterNumber: 1,
      sectionNumber: null,
      localChapterNumber: null,
      passageNumber: seq,
      shortCode: def.shortCode,
    });
    if (doc) passages.push(doc);
    else seq -= 1;
  }
  return passages;
}

// ── SPECIALIZED PARSER 4: CHANDRAJNANAGAMA (Kriya + Carya + Jnana) ───────────
function splitByVerseResetsAndColophons(rawBody, opts = {}) {
  const cleaned = cleanAgamaWikitext(rawBody, opts)
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    .replace(/।\s*([०-९\d]+)\s*॥/g, '॥ $1 ॥');

  const lines = cleaned.split('\n');
  const chapters = [];
  let buf = [];
  let maxSeenInChunk = 0;
  let verseEndCountInChunk = 0;
  const colophonRe =
    opts.colophonRe ||
    /^(?:इति\s+(?:श्री)?[^\n]*(?:पटलः?|अध्यायः?|परिच्छेदः?|सर्गः?|समाप्त[^\n]*))/;

  function flushChunk(titleHint) {
    const text = buf.join('\n').trim();
    buf = [];
    maxSeenInChunk = 0;
    verseEndCountInChunk = 0;
    if ((text.match(/[\u0900-\u097F]/g) || []).length < 25) return;
    chapters.push({ titleHint: titleHint || '', body: text });
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) {
      buf.push('');
      continue;
    }

    // Explicit colophon terminator (only flush if chunk already holds substantial verses)
    if (colophonRe.test(line) && verseEndCountInChunk >= 2 && !/इति\s+स्मृत|इति\s+प्रोक्त/.test(line)) {
      const mName = line.match(/नाम\s+([^\s]+)\s+पटल/);
      const titleHint = line.replace(/^इति\s+/, '').replace(/॥.*$/, '').trim();
      flushChunk(mName ? mName[1] : titleHint);
      continue;
    }

    // Verse or half-verse/shloka ending detection (handles both numbered "॥ १ ॥" and unnumbered "॥")
    const vNumMatch = line.match(/॥\s*([०-९\d]+)\s*॥\s*$/);
    if (vNumMatch) {
      const vNum = parseInt(indicDigitsToAscii(vNumMatch[1]), 10);
      if (vNum === 1 && maxSeenInChunk >= 4 && verseEndCountInChunk >= 4) {
        // Carry over 1 leading half-line if it belongs to verse 1!
        const carry = [];
        while (buf.length > 0 && carry.length < 2) {
          const prev = buf[buf.length - 1].trim();
          if (!prev || /॥/.test(prev) || colophonRe.test(prev) || /पटलः/.test(prev)) break;
          carry.unshift(buf.pop());
        }
        flushChunk('');
        buf.push(...carry);
      }
      if (Number.isFinite(vNum) && vNum > maxSeenInChunk && vNum < 500) {
        maxSeenInChunk = vNum;
      }
      verseEndCountInChunk += 1;
    } else if (/॥\s*$/.test(line) && !colophonRe.test(line)) {
      verseEndCountInChunk += 1;
    }
    buf.push(line);
  }
  flushChunk('');
  return chapters;
}

function parseChandrajnana(saCache, def) {
  const pages = saCache.pages || [];
  const p0 = cleanAgamaWikitext(pages[0]?.wikitext || '');
  const p1 = cleanAgamaWikitext(pages[1]?.wikitext || '');

  const caryaMarker = p0.indexOf('चर्यापादे प्रथमः पटलः');
  const kriyaBody = caryaMarker > 0 ? p0.slice(0, caryaMarker) : p0;
  const caryaBody = caryaMarker > 0 ? p0.slice(caryaMarker) : '';

  const sectionsMeta = [
    { num: 1, title: 'Kriyapada', sanskritTitle: 'क्रियापादः', body: kriyaBody },
    { num: 2, title: 'Caryapada (Sivasasana)', sanskritTitle: 'चर्यापादः', body: caryaBody },
    { num: 3, title: 'Candrajnana Jnanapada', sanskritTitle: 'ज्ञानपादः', body: p1 },
  ].filter((s) => s.body && s.body.length > 100);

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (const sec of sectionsMeta) {
    sections.push({
      sectionNumber: sec.num,
      title: sec.title,
      sanskritTitle: sec.sanskritTitle,
      description: `${def.title} — ${sec.title}`,
    });

    const rawChs = splitByVerseResetsAndColophons(sec.body);
    let localCh = 0;
    for (const chObj of rawChs) {
      gCh += 1;
      localCh += 1;
      const passages = extractAgamaShlokas(chObj.body, {
        chapterNumber: gCh,
        sectionNumber: sec.num,
        localChapterNumber: localCh,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) {
        gCh -= 1;
        localCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: sec.num,
        localChapterNumber: localCh,
        title: `${sec.title} — Patala ${localCh}`,
        sanskritTitle: `${sec.sanskritTitle} पटलः ${toIndicDigits(localCh)}`,
        passages,
      });
    }
  }

  return { sections, chapters };
}

// ── SPECIALIZED PARSER 5: ISVARAPRATYABHIJNAKARIKA (Root 4 Adhikaras -> Ahnikas) ─
function parseIshvaraPratyabhijna(saCache, def) {
  // Always take Page 0 (root Karikas), leaving Vrtti prose separate
  const rootPage =
    saCache.pages.find((p) => normTitleKey(p.title) === normTitleKey('ईश्वरप्रत्यभिज्ञाकारिका')) ||
    saCache.pages[0];
  const wt = cleanAgamaWikitext(rootPage?.wikitext || '');

  const secSplits = [...wt.matchAll(/^==\s*([^=\n]+?)\s*==$/gm)];
  const sections = [];
  const chapters = [];
  let gCh = 0;

  const secNamesEn = ['Jnana Adhikara', 'Kriya Adhikara', 'Agama Adhikara', 'Tattvasangraha Adhikara'];

  for (let sIdx = 0; sIdx < secSplits.length; sIdx += 1) {
    const sNum = sIdx + 1;
    const rawSecHeading = secSplits[sIdx][1].replace(/[॥।]/g, '').trim();
    const start = secSplits[sIdx].index + secSplits[sIdx][0].length;
    const end = sIdx + 1 < secSplits.length ? secSplits[sIdx + 1].index : wt.length;
    const secBody = wt.slice(start, end).trim();

    sections.push({
      sectionNumber: sNum,
      title: secNamesEn[sIdx] || `Adhikara ${sNum}`,
      sanskritTitle: rawSecHeading,
      description: `Isvarapratyabhijnakarika Section ${sNum}: ${rawSecHeading}`,
    });

    // Split inside Adhikara primarily by dotted (Sec,Ahnika) verse reference keys (१,१..३,२, ४)
    const refGroups = new Map();
    const refRe = /([\s\S]*?॥\s*([०-९\d]+(?:,[०-९\d]+)?)\.[०-९\d]+\s*॥)/g;
    let rm;
    while ((rm = refRe.exec(secBody)) !== null) {
      const refKey = indicDigitsToAscii(rm[2]);
      if (!refGroups.has(refKey)) refGroups.set(refKey, []);
      refGroups.get(refKey).push(rm[1].trim());
    }

    const subChunks = [];
    if (refGroups.size >= 1) {
      for (const [refKey, segs] of refGroups.entries()) {
        const aPart = refKey.includes(',') ? refKey.split(',')[1] : '1';
        subChunks.push({
          title: `आह्निकम् ${toIndicDigits(aPart)}`,
          body: segs.join('\n\n'),
        });
      }
    } else {
      subChunks.push({ title: `${rawSecHeading} (1)`, body: secBody });
    }

    let localCh = 0;
    for (const sc of subChunks) {
      gCh += 1;
      localCh += 1;
      const passages = extractAgamaShlokas(sc.body, {
        chapterNumber: gCh,
        sectionNumber: sNum,
        localChapterNumber: localCh,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) {
        gCh -= 1;
        localCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: sNum,
        localChapterNumber: localCh,
        title: `Ahnika ${localCh}`,
        sanskritTitle: sc.title || `आह्निकम् ${toIndicDigits(localCh)}`,
        passages,
      });
    }
  }

  return { sections, chapters };
}

// ── SPECIALIZED PARSER 6: MRIGENDRAGAMA (Dotted M,N.K refs) ──────────────────
function parseMrigendra(saCache, def) {
  const body = cleanAgamaWikitext(saCache.pages[0]?.wikitext || '').replace(/\|\|/g, '॥');
  const re = /([\s\S]*?॥\s*([०-९\d]+(?:,[०-९\d]+)?)\.[०-९\d]+\s*॥)/g;
  const groups = new Map();
  let m;
  while ((m = re.exec(body)) !== null) {
    const chKey = indicDigitsToAscii(m[2]);
    if (!groups.has(chKey)) groups.set(chKey, []);
    groups.get(chKey).push(m[1].trim());
  }

  const chapters = [];
  let gCh = 0;
  for (const [key, segs] of groups.entries()) {
    gCh += 1;
    const rawJoined = segs.join('\n\n');
    const passages = extractAgamaShlokas(rawJoined, {
      chapterNumber: gCh,
      sectionNumber: null,
      localChapterNumber: gCh,
      shortCode: def.shortCode,
    });
    if (passages.length === 0) {
      gCh -= 1;
      continue;
    }
    const labelSa = key.includes(',') ? `पटलः ${toIndicDigits(key.split(',')[1])}` : `प्रकरणम् ${toIndicDigits(key)}`;
    chapters.push({
      chapterNumber: gCh,
      sectionNumber: null,
      localChapterNumber: gCh,
      title: key.includes(',') ? `Vidyapada Patala ${key.split(',')[1]}` : `Prakarana ${key}`,
      sanskritTitle: labelSa,
      passages,
    });
  }
  return { sections: [], chapters };
}

// ── SPECIALIZED PARSER 7: BRIHANNILA TANTRA (N-M verse numbers) ────────────────
function parseBrihannila(saCache, def) {
  const body = cleanAgamaWikitext(saCache.pages[0]?.wikitext || '')
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    .replace(/।\s*([०-९\d]+-[०-९\d]+)\s*॥/g, '॥ $1 ॥');

  const re = /([\s\S]*?॥\s*([०-९\d]+)-[०-९\d]+\s*॥)/g;
  const groups = new Map();
  let m;
  while ((m = re.exec(body)) !== null) {
    const patalaNum = parseInt(indicDigitsToAscii(m[2]), 10);
    if (!Number.isFinite(patalaNum) || patalaNum < 1 || patalaNum > 60) continue;
    if (!groups.has(patalaNum)) groups.set(patalaNum, []);
    groups.get(patalaNum).push(m[1].trim());
  }

  const chapters = [];
  let gCh = 0;
  for (const [pNum, segs] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    gCh += 1;
    const passages = extractAgamaShlokas(segs.join('\n\n'), {
      chapterNumber: gCh,
      sectionNumber: null,
      localChapterNumber: pNum,
      shortCode: def.shortCode,
    });
    if (passages.length === 0) {
      gCh -= 1;
      continue;
    }
    chapters.push({
      chapterNumber: gCh,
      sectionNumber: null,
      localChapterNumber: gCh,
      title: `Patala ${pNum}`,
      sanskritTitle: `पटलः ${toIndicDigits(pNum)}`,
      passages,
    });
  }
  return { sections: [], chapters };
}

// ── SPECIALIZED PARSER 8: PRATYABHIJNAHRDAYAM (20 Sutras) ─────────────────────
function parsePratyabhijnahrdayam(saCache, def) {
  const raw = saCache.pages[0]?.wikitext || '';
  const cleaned = cleanAgamaWikitext(raw);
  const sutraLines = [...cleaned.matchAll(/^:\s*([^\n]+?॥\s*[०-९\d]+\s*॥)/gm)].map((m) => m[1].trim());
  const passages = buildSutraPassages(
    sutraLines,
    { chapterNumber: 1, sectionNumber: null, localChapterNumber: 1, shortCode: def.shortCode },
    'Sutra'
  );
  return {
    sections: [],
    chapters: [
      {
        chapterNumber: 1,
        sectionNumber: null,
        localChapterNumber: 1,
        title: 'Pratyabhijnahrdayam (20 Root Sutras)',
        sanskritTitle: 'प्रत्यभिज्ञाहृदयम् (मूळसूत्राणि)',
        transliteratedTitle: 'Pratyabhijñāhṛdayam',
        passages,
      },
    ],
  };
}

// ── SPECIALIZED PARSER 9: AGAMA PRAMANYAM (Prose + Quote Units) ───────────────
function parseAgamaPramanya(saCache, def) {
  const cleaned = cleanAgamaWikitext(saCache.pages[0]?.wikitext || '');
  // Drop title masthead lines up to first benediction / discussion
  const rawParagraphs = cleaned
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((p) => {
      if ((p.match(/[\u0900-\u097F]/g) || []).length < 25) return false;
      if (/^(?:आगमप्रामाण्यम्|श्रीपञ्चरात्रतन्त्रप्रामाण्य|श्रीभाष्यकाराणां|श्रीयामुनाचार्य|स्वामिश्रीराममिश्र|सत्संप्रदायाचार्य)/.test(p)) {
        return false;
      }
      return true;
    });

  // Group very short lines (< 160 chars) into coherent 280-750 char prose units
  const grouped = [];
  let acc = '';
  for (const para of rawParagraphs) {
    if (!acc) {
      acc = para;
    } else if (acc.length < 220) {
      acc = `${acc} ${para}`;
    } else {
      grouped.push(acc);
      acc = para;
    }
    if (acc.length >= 650) {
      grouped.push(acc);
      acc = '';
    }
  }
  if (acc) grouped.push(acc);

  const passages = buildSutraPassages(
    grouped,
    { chapterNumber: 1, sectionNumber: null, localChapterNumber: 1, shortCode: def.shortCode },
    'Prose'
  );

  return {
    sections: [],
    chapters: [
      {
        chapterNumber: 1,
        sectionNumber: null,
        localChapterNumber: 1,
        title: 'Agama Pramanyam (Complete Treatise)',
        sanskritTitle: 'आगमप्रामाण्यम्',
        transliteratedTitle: 'Āgamaprāmāṇyam',
        passages,
      },
    ],
  };
}

// ── SPECIALIZED PARSER 10: JNANAMRITASARA SAMHITA (5 Ratras via ज्ञा. सा. सं_R,A.V) ─
function parseJnanamritasara(saCache, def) {
  const body = cleanAgamaWikitext(saCache.pages[0]?.wikitext || '')
    .replace(/\|\|/g, '॥')
    .replace(/\|/g, '।');
  const re = /([\s\S]*?॥\s*ज्ञा\.\s*सा\.\s*सं_([०-९\d]+),([०-९\d]+)\.([०-९\d]+)\s*॥)/g;
  const ratraMap = new Map();
  let m;
  while ((m = re.exec(body)) !== null) {
    const ratra = parseInt(indicDigitsToAscii(m[2]), 10);
    const adh = parseInt(indicDigitsToAscii(m[3]), 10);
    const vNum = indicDigitsToAscii(m[4]);
    if (!Number.isFinite(ratra) || !Number.isFinite(adh)) continue;
    if (!ratraMap.has(ratra)) ratraMap.set(ratra, new Map());
    const adhMap = ratraMap.get(ratra);
    if (!adhMap.has(adh)) adhMap.set(adh, []);
    const cleanVerseSeg = m[1]
      .replace(/॥\s*ज्ञा\.\s*सा\.\s*सं_[^\s॥]+\s*॥/g, ` ॥ ${toIndicDigits(vNum)} ॥`)
      .trim();
    adhMap.get(adh).push(cleanVerseSeg);
  }

  if (ratraMap.size === 0) return null;

  const sections = [];
  const chapters = [];
  let gCh = 0;
  const singleRatra = ratraMap.size === 1;
  for (const [ratraNum, adhMap] of [...ratraMap.entries()].sort((a, b) => a[0] - b[0])) {
    if (!singleRatra) {
      sections.push({
        sectionNumber: ratraNum,
        title: `Ratra ${ratraNum}`,
        sanskritTitle: `रात्रः ${toIndicDigits(ratraNum)}`,
        description: `${def.title} — Ratra ${ratraNum}`,
      });
    }
    let localCh = 0;
    for (const [adhNum, segs] of [...adhMap.entries()].sort((a, b) => a[0] - b[0])) {
      gCh += 1;
      localCh += 1;
      const passages = extractAgamaShlokas(segs.join('\n\n'), {
        chapterNumber: gCh,
        sectionNumber: singleRatra ? null : ratraNum,
        localChapterNumber: localCh,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) {
        gCh -= 1;
        localCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: singleRatra ? null : ratraNum,
        localChapterNumber: localCh,
        title: singleRatra ? `Adhyaya ${adhNum}` : `Ratra ${ratraNum} — Adhyaya ${adhNum}`,
        sanskritTitle: `अध्यायः ${toIndicDigits(adhNum)}`,
        passages,
      });
    }
  }
  return { sections, chapters };
}

// ── SPECIALIZED PARSER 11: KARPURADI STOTRA (22 Verses delimited by .. N..) ─────
function parseKarpuradiStotra(saCache, def) {
  const raw = saCache.pages[0]?.wikitext || '';
  const bodyStart = raw.indexOf('कर्पूरं');
  const trimmedRaw = bodyStart > 0 ? raw.slice(bodyStart) : raw;
  const passages = extractAgamaShlokas(
    trimmedRaw,
    { chapterNumber: 1, sectionNumber: null, localChapterNumber: 1, shortCode: def.shortCode },
    { asciiDotVerseEndings: true }
  );
  return {
    sections: [],
    chapters: [
      {
        chapterNumber: 1,
        sectionNumber: null,
        localChapterNumber: 1,
        title: 'Karpuradi Stotra (22 Verses)',
        sanskritTitle: 'कर्पूरादिस्तोत्रम्',
        transliteratedTitle: 'Karpūrādistotram',
        passages,
      },
    ],
  };
}

// ── MASTER PARSE DISPATCHER FOR ALL 47 AGAMAS ─────────────────────────────────
function parseSanskritAgama(def, saCache) {
  const pages = saCache.pages || [];
  if (pages.length === 0) throw new Error(`Empty cache for ${def.key}`);

  // 1. Custom one-off handlers
  if (def.key === 'paramarthasara') return parseParamarthasara(saCache, def);
  if (def.key === 'kamakalavilasa') {
    const passages = extractRootKarikasSequential(pages[0].wikitext, def, 60);
    return {
      sections: [],
      chapters: [{ chapterNumber: 1, sectionNumber: null, localChapterNumber: 1, title: 'Kamakalavilasa (55 Karikas)', sanskritTitle: 'कामकलाविलासः', passages }],
    };
  }
  if (def.key === 'ajadapramatrisiddhi') {
    const passages = extractRootKarikasSequential(pages[0].wikitext, def, 35);
    return {
      sections: [],
      chapters: [{ chapterNumber: 1, sectionNumber: null, localChapterNumber: 1, title: 'Ajadapramatrsiddhi (Root Karikas)', sanskritTitle: 'अजडप्रमातृसिद्धिः', passages }],
    };
  }
  if (def.key === 'pratyabhijnahrdayam') return parsePratyabhijnahrdayam(saCache, def);
  if (def.key === 'chandrajnana_agama') return parseChandrajnana(saCache, def);
  if (def.key === 'ishvara_pratyabhijna_karika') return parseIshvaraPratyabhijna(saCache, def);
  if (def.key === 'mrigendra_agama') return parseMrigendra(saCache, def);
  if (def.key === 'brihannila_tantra') return parseBrihannila(saCache, def);
  if (def.key === 'agama_pramanya') return parseAgamaPramanya(saCache, def);
  if (def.key === 'jnanamritasara_samhita') {
    const jnm = parseJnanamritasara(saCache, def);
    if (jnm) return jnm;
  }
  if (def.key === 'karpuradi_stotra') return parseKarpuradiStotra(saCache, def);

  // 2. Multi-Section Prefix Works (Padma Samhita & Vaikhanasa Bhrigu Samhita)
  if (def.fetchMode === 'multiPrefix' && Array.isArray(saCache.sectionPageGroups)) {
    const pageByTitle = new Map(pages.map((p) => [p.title, p]));
    const sections = [];
    const chapters = [];
    let gCh = 0;

    for (let sIdx = 0; sIdx < saCache.sectionPageGroups.length; sIdx += 1) {
      const grp = saCache.sectionPageGroups[sIdx];
      const secNum = sIdx + 1;
      const metaSec = def.sectionTitles?.[sIdx] || {
        title: `Part ${secNum}`,
        sanskritTitle: grp.prefix.replace('/', ''),
      };

      sections.push({
        sectionNumber: secNum,
        title: metaSec.title,
        sanskritTitle: metaSec.sanskritTitle,
        description: `${def.title} — ${metaSec.title}`,
      });

      const rawPages = grp.titles.map((t) => pageByTitle.get(t)).filter(Boolean);
      const sortedPages = sortSubpagesNumerically(rawPages, grp.prefix);
      let localCh = 0;
      for (const pg of sortedPages) {
        gCh += 1;
        localCh += 1;
        const passages = extractAgamaShlokas(pg.wikitext, {
          chapterNumber: gCh,
          sectionNumber: secNum,
          localChapterNumber: localCh,
          shortCode: def.shortCode,
        });
        if (passages.length === 0) {
          gCh -= 1;
          localCh -= 1;
          continue;
        }
        const leaf = pg.title.split('/').pop().trim();
        chapters.push({
          chapterNumber: gCh,
          sectionNumber: secNum,
          localChapterNumber: localCh,
          title: `${metaSec.title} — Adhyaya ${localCh}`,
          sanskritTitle: leaf || `अध्यायः ${toIndicDigits(localCh)}`,
          passages,
        });
      }
    }
    return { sections, chapters };
  }

  // 3. Links-ordered multi-page work (Tantraloka — 37 Ahnikas)
  if (def.fetchMode === 'links') {
    const chapters = [];
    let gCh = 0;
    for (const pg of uniquePages(pages)) {
      gCh += 1;
      const passages = extractAgamaShlokas(pg.wikitext, {
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) {
        gCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        title: `Ahnika ${gCh}`,
        sanskritTitle: pg.title.replace(/^.*?तन्त्रालोकः\s*/, '').trim() || `आह्निकम् ${toIndicDigits(gCh)}`,
        passages,
      });
    }
    return { sections: [], chapters };
  }

  // 4. Multi-page Subpage Prefix Works (Amshumat-Kasyapagama & 13 Pancaratra Samhitas)
  if (def.fetchMode === 'prefix' && pages.length > 1) {
    const sortedPages = sortSubpagesNumerically(pages, def.saPrefix);
    const chapters = [];
    let gCh = 0;
    const isSattvata = def.key === 'sattvata_samhita';
    const stripFnNums = def.key === 'prashna_samhita';

    for (const pg of sortedPages) {
      gCh += 1;
      const meta = {
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        shortCode: def.shortCode,
      };
      const passages = isSattvata
        ? extractSattvataMulaShlokas(pg.wikitext, meta)
        : extractAgamaShlokas(pg.wikitext, meta, {
            stripInlineFootnoteNumbers: stripFnNums,
            asciiDotVerseEndings: def.key === 'purushottama_samhita',
          });

      if (passages.length === 0) {
        gCh -= 1;
        continue;
      }
      const leaf = cleanPrettyTitle(pg.title, new RegExp(`^${def.saPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
      const isParisista = /परिशिष्ट/.test(leaf);
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        title: isParisista ? 'Parisista (Appendix)' : `Adhyaya ${gCh}`,
        sanskritTitle: leaf || `अध्यायः ${toIndicDigits(gCh)}`,
        passages,
      });
    }
    return { sections: [], chapters };
  }

  // 5. Single-page Works split by == MediaWiki == headings (Siva Sutras, Svacchanda, Malinivijayottara, Jnanarnava, Todala, Parasurama Kalpasutra)
  const rawWt = cleanAgamaWikitext(pages[0].wikitext);
  const headingMatches = [...rawWt.matchAll(/^={2,4}\s*([^=\n]+?)\s*={2,4}$/gm)].filter(
    (m) => !/^(?:स्रोत|इमानि|एतान्)/.test(m[1].trim())
  );

  if (headingMatches.length >= 3) {
    const isSutra = def.structuralType === 'SutraPada';
    const unitWord =
      def.key === 'shiva_sutras'
        ? 'Unmesa'
        : def.key === 'parashurama_kalpasutra'
          ? 'Khanda'
          : def.key === 'malinivijayottara_tantra'
            ? 'Adhikara'
            : 'Patala';

    const chapters = [];
    let gCh = 0;
    for (let i = 0; i < headingMatches.length; i += 1) {
      const start = headingMatches[i].index + headingMatches[i][0].length;
      const end = i + 1 < headingMatches.length ? headingMatches[i + 1].index : rawWt.length;
      const body = rawWt.slice(start, end).trim();
      const saHead = headingMatches[i][1].trim();
      gCh += 1;

      let passages;
      if (def.key === 'shiva_sutras') {
        const sLines = body
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && /[\u0900-\u097F]/.test(l) && /[।॥]/.test(l));
        passages = buildSutraPassages(
          sLines,
          { chapterNumber: gCh, sectionNumber: null, localChapterNumber: gCh, shortCode: def.shortCode },
          'Sutra'
        );
      } else if (def.key === 'parashurama_kalpasutra') {
        const sLines = body
          .replace(/\|\|/g, '॥')
          .replace(/।\s*।/g, '॥')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && (l.match(/[\u0900-\u097F]/g) || []).length >= 4 && !/^अथ\s+/.test(l));
        passages = buildSutraPassages(
          sLines,
          { chapterNumber: gCh, sectionNumber: null, localChapterNumber: gCh, shortCode: def.shortCode },
          'Sutra'
        );
      } else if (def.key === 'malinivijayottara_tantra') {
        // Malini prefixes every half-verse line with "Ch.V  <pada>" without trailing ॥
        const verseGroups = [];
        let curTag = null;
        let curLines = [];
        for (const rawLine of body.split('\n')) {
          const ln = rawLine.trim();
          if (!ln) continue;
          const mTag = ln.match(/^([०-९\d]+\.[०-९\d]+)\s+(.+)$/);
          if (mTag) {
            if (curTag && mTag[1] !== curTag && curLines.length > 0) {
              verseGroups.push({ tag: curTag, text: curLines.join('\n') });
              curLines = [];
            }
            curTag = mTag[1];
            curLines.push(mTag[2].trim());
          } else if (curLines.length > 0 && (ln.match(/[\u0900-\u097F]/g) || []).length >= 5) {
            curLines.push(ln);
          }
        }
        if (curLines.length > 0) verseGroups.push({ tag: curTag || String(verseGroups.length + 1), text: curLines.join('\n') });

        passages = [];
        let seq = 0;
        for (const vg of verseGroups) {
          seq += 1;
          const vNumStr = toIndicDigits(String(vg.tag).split('.').pop() || seq);
          const withDanda = /[।॥]$/.test(vg.text)
            ? `${vg.text.replace(/[।॥]+$/, '')} ॥ ${vNumStr} ॥`
            : `${vg.text} ॥ ${vNumStr} ॥`;
          const doc = buildValidatedShloka({
            raw: cleanWikitextForSanskrit(withDanda),
            chapterNumber: gCh,
            sectionNumber: null,
            localChapterNumber: gCh,
            passageNumber: seq,
            shortCode: def.shortCode,
          });
          if (doc) passages.push(doc);
          else seq -= 1;
        }
      } else {
        passages = extractAgamaShlokas(body, {
          chapterNumber: gCh,
          sectionNumber: null,
          localChapterNumber: gCh,
          shortCode: def.shortCode,
        });
      }

      if (passages.length === 0) {
        gCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        title: `${unitWord} ${gCh}`,
        sanskritTitle: saHead,
        passages,
      });
    }
    return { sections: [], chapters };
  }

  // 6. Specific Sutra/Karika Multi-Chapter Plaintext Splits (Pasupata Sutras, Spandakarika)
  if (def.key === 'pashupata_sutras') {
    const chMatches = [...rawWt.matchAll(/^अथ\s+[^\n]*[अऽ]ध्यायः\s*$/gm)];
    const chapters = [];
    for (let i = 0; i < chMatches.length; i += 1) {
      const start = chMatches[i].index + chMatches[i][0].length;
      const end = i + 1 < chMatches.length ? chMatches[i + 1].index : rawWt.length;
      const body = rawWt.slice(start, end);
      const sLines = body
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !/^इति\s+/.test(l));
      const passages = buildSutraPassages(
        sLines,
        { chapterNumber: i + 1, sectionNumber: null, localChapterNumber: i + 1, shortCode: def.shortCode },
        'Sutra'
      );
      if (passages.length > 0) {
        chapters.push({
          chapterNumber: i + 1,
          sectionNumber: null,
          localChapterNumber: i + 1,
          title: `Adhyaya ${i + 1}`,
          sanskritTitle: `अध्यायः ${toIndicDigits(i + 1)}`,
          passages,
        });
      }
    }
    return { sections: [], chapters };
  }

  if (def.key === 'spanda_karika') {
    const nihMatches = [...rawWt.matchAll(/^(?:प्रथमो|द्वितीयो|तृतीयो)\s+निःष्यन्दः.*$/gm)];
    const chapters = [];
    for (let i = 0; i < nihMatches.length; i += 1) {
      const start = nihMatches[i].index + nihMatches[i][0].length;
      const end = i + 1 < nihMatches.length ? nihMatches[i + 1].index : rawWt.length;
      const body = rawWt.slice(start, end);
      const passages = extractAgamaShlokas(body, {
        chapterNumber: i + 1,
        sectionNumber: null,
        localChapterNumber: i + 1,
        shortCode: def.shortCode,
      });
      if (passages.length > 0) {
        chapters.push({
          chapterNumber: i + 1,
          sectionNumber: null,
          localChapterNumber: i + 1,
          title: `Nihsyanda ${i + 1}`,
          sanskritTitle: `निःष्यन्दः ${toIndicDigits(i + 1)}`,
          passages,
        });
      }
    }
    return { sections: [], chapters };
  }

  // 7. Single-Page Multi-Chapter Texts via Colophon + Verse Resets
  // Covers: Achintya, Suprabheda, Kalottara, Jnanamritasara, Mahanaya, Kulacudamani, Gandharva, Bhutasuddhi
  const multiSplitKeys = new Set([
    'achintya_vishvasadakhya',
    'suprabhedagama',
    'kalottara_agama',
    'jnanamritasara_samhita',
    'mahanaya_prakasha',
    'kulachudamani_tantra',
    'gandharva_tantra',
    'bhutashuddhi_tantra',
  ]);
  if (multiSplitKeys.has(def.key)) {
    const rawChs = splitByVerseResetsAndColophons(pages[0].wikitext);
    const chapters = [];
    let gCh = 0;
    const isAdhyaya = def.key === 'jnanamritasara_samhita';
    const isSarga = def.key === 'mahanaya_prakasha';
    const unitLabel = isAdhyaya ? 'Adhyaya' : isSarga ? 'Ullasa' : 'Patala';

    for (const chObj of rawChs) {
      gCh += 1;
      const passages = extractAgamaShlokas(chObj.body, {
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) {
        gCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: null,
        localChapterNumber: gCh,
        title: `${unitLabel} ${gCh}`,
        sanskritTitle: `${isAdhyaya ? 'अध्यायः' : isSarga ? 'सर्गः' : 'पटलः'} ${toIndicDigits(gCh)}`,
        passages,
      });
    }
    return { sections: [], chapters };
  }

  // 8. Single-Chapter Stotra / Short Tantra Texts
  // Covers: Vijnana Bhairava, Vinasikha, Akulavira, Devikalottara, Karpuradi Stotra
  const passages = extractAgamaShlokas(pages[0].wikitext, {
    chapterNumber: 1,
    sectionNumber: null,
    localChapterNumber: 1,
    shortCode: def.shortCode,
  });

  return {
    sections: [],
    chapters: [
      {
        chapterNumber: 1,
        sectionNumber: null,
        localChapterNumber: 1,
        title: `${def.title} (Complete)`,
        sanskritTitle: def.sanskritTitle,
        transliteratedTitle: def.transliteratedTitle,
        passages,
      },
    ],
  };
}

module.exports = {
  AGAMA_CACHE_DIR,
  cleanAgamaWikitext,
  extractAgamaShlokas,
  parseSanskritAgama,
};
