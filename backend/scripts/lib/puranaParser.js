/**
 * puranaParser.js
 *
 * Modular parser & multilingual aligner for All 19 Mahapuranas
 * (Ashtadasha 18 + Vayu Purana):
 *   - Sanskrit (SA sa.wikisource.org CC-BY-SA-4.0) + deterministic IAST & teluguScript
 *   - Verified Pre-1929 Public Domain English (Vishnu, Bhagavata, Markandeya, Agni, Garuda, Matsya, Brahmavaivarta)
 *   - Verified Classical Telugu Unicode (Bammera Potana's 15th-c. Andhra Maha Bhagavatam)
 *
 * Reuses shared Sanskrit validation, transliteration, Roman numeral, and span slicing helpers.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { validateDevanagariPurity, indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const { romanToInt, buildSpanSlices } = require('./mahabharataParser');
const { stripWikiMarkup, stripVedicAccents, buildTransliterations } = require('./upanishadParser');

const PURANA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/puranas');

const SKIP_INDEX_RE = /(?:विषयानुक्रमणिका|माहात्म्य\s*\(पाद्मे\)|श्रीस्कान्दे\s*माहात्म्यम्|भूमिका|सूचीपत्र|प्रस्तावना|परिचय)/;
const SPEAKER_LINE_RE = /^(?:[*\s'"]*(?:श्री)?(?:[अ-ह\u0900-\u097F]+(?:\s+[अ-ह\u0900-\u097F]+){0,4})\s+(?:उवाच|ऊचुः)\s*[-–—:।॥]*)$/;
const COLOPHON_LINE_RE = /^(?:इति\s+श्री.*(?:पुराण|संहिता|खण्ड|पर्व|अध्याय|सर्ग|समाप्त)|अथ\s+.*(?:अध्याय|प्रकरण)|\*?श्रीगणेशाय\s+नमः|अध्याय\s*[०-९\d]+)/;

// Canonical Devanagari number words (1..99) for Puranas using ordinal titles (प्रथमोऽध्यायः..नवनवतितमोऽध्यायः)
const SANSKRIT_ONES = [
  [/नव/, 9], [/अष्टा?/, 8], [/सप्त/, 7], [/ष[ट्ठडष]/, 6], [/पञ्च/, 5], [/चतु[र्ःसशष]?/, 4], [/त्रय[ःसश]?|त्रि|ती/, 3], [/द्वा|द्व[याि]/, 2], [/एक/, 1],
];
const SANSKRIT_ORDINAL_PREFIXES = [
  [/नवति/, 90], [/अशीति/, 80], [/सप्तति/, 70], [/षष्टि|षष्ठी|षष्ठि/, 60], [/पञ्चाश/, 50], [/चत्वारिंश/, 40],
  [/त्रिंश/, 30], [/विंश/, 20],
  [/अष्टादश/, 18], [/सप्तदश/, 17], [/षोडश/, 16], [/पञ्चदश/, 15], [/चतुर्दश/, 14], [/त्रयोदश/, 13], [/द्वादश/, 12], [/एकादश/, 11], [/दशम/, 10],
  [/नवम/, 9], [/अष्टम/, 8], [/सप्तम/, 7], [/षष्ठ/, 6], [/पञ्चम/, 5], [/चतुर्थ/, 4], [/तृतीय/, 3], [/द्वितीय/, 2], [/प्रथम/, 1],
];

function parseSanskritOrdinal(rawTitle) {
  const clean = String(rawTitle || '').split('/').pop().trim();
  const eco = clean.match(/एकोन([प-ह\u0900-\u097F]+)/);
  if (eco) {
    for (const [tensRe, tensVal] of SANSKRIT_ORDINAL_PREFIXES.slice(0, 8)) {
      if (tensRe.test(eco[1])) return tensVal - 1;
    }
  }
  const uuna = clean.match(/ऊन([प-ह\u0900-\u097F]+)/);
  if (uuna) {
    for (const [tensRe, tensVal] of SANSKRIT_ORDINAL_PREFIXES.slice(0, 8)) {
      if (tensRe.test(uuna[1])) return tensVal - 1;
    }
  }
  for (const [tensRe, tensVal] of SANSKRIT_ORDINAL_PREFIXES.slice(0, 8)) {
    const m = clean.match(tensRe);
    if (m) {
      const prefix = clean.slice(Math.max(0, m.index - 12), m.index);
      for (const [oneRe, oneVal] of SANSKRIT_ONES) {
        if (oneRe.test(prefix)) return tensVal + oneVal;
      }
      return tensVal;
    }
  }
  for (const [re, num] of SANSKRIT_ORDINAL_PREFIXES.slice(8)) {
    if (re.test(clean)) return num;
  }
  return null;
}

function normTitleKey(s) {
  return String(s || '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHeaderTemplate(wikitext) {
  return String(wikitext || '')
    .replace(/\{\{\s*header[\s\S]*?\n\}\}/gi, '')
    .replace(/\{\{\s*తలకట్టు[\s\S]*?\}\}/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<inputbox>[\s\S]*?<\/inputbox>/gi, '');
}

function extractWikiLinks(wikitext, baseTitle) {
  const body = stripHeaderTemplate(wikitext);
  const links = [];
  const seen = new Set();
  const baseDir = String(baseTitle || '').replace(/\/+$/, '');

  for (const m of body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)) {
    let target = normTitleKey(m[1]);
    const label = normTitleKey(m[2] || m[1]);
    if (!target || /^(?:वर्गः|Category|File|Image|चित्रम्|Help|Special|w:|en:|hi:|te:|sa:)/i.test(target)) continue;
    if (target === '../' || target === '..') continue;

    if (target.startsWith('/')) {
      target = `${baseDir}${target}`;
    } else if (target.startsWith('../')) {
      const parentParts = baseDir.split('/');
      while (target.startsWith('../')) {
        parentParts.pop();
        target = target.slice(3);
      }
      target = parentParts.length ? `${parentParts.join('/')}/${target}` : target;
    }

    target = normTitleKey(target);
    if (seen.has(target)) continue;
    seen.add(target);
    links.push({ target, label });
  }
  return links;
}

function countVerseEndings(wikitext) {
  const s = String(wikitext || '');
  const m1 = (s.match(/॥|।।|\|\|/g) || []).length;
  const m2 = (s.match(/[०-९\d]+\s*।/g) || []).length;
  return m1 + m2;
}

function extractChapterNumFromTitle(title) {
  const clean = normTitleKey(indicDigitsToAscii(title));
  const mAdhy = clean.match(/(?:अध्यायः?|अध्यायाः?|सर्गः?|अध्याय)\s*[-–:.]*\s*(\d+)/);
  if (mAdhy) return parseInt(mAdhy[1], 10);
  const tailNum = clean.match(/(\d+)\s*$/);
  if (tailNum) return parseInt(tailNum[1], 10);
  return parseSanskritOrdinal(clean);
}

function isRangeTitle(title) {
  const clean = normTitleKey(indicDigitsToAscii(title));
  return /(\d+)\s*[-–]\s*(\d+)\s*$/.test(clean);
}

function cleanWikitextForSanskrit(wikitext) {
  let src = stripHeaderTemplate(wikitext)
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:poem|center|big|small|div|span|p|font|b|i|u|strong|em)[^>]*>/gi, '')
    .replace(/\[\[(?:वर्गः|Category|File|चित्रम्):[^\]]*\]\]/gi, '')
    .replace(/\[https?:\/\/[^\s\]]+(?:\s+([^\]]+))?\]/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/'''+|''+/g, '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\{\|[\s\S]*?\|\}/g, '');

  src = stripWikiMarkup(src)
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n?/g, '\n');
  return src;
}

/**
 * Normalize single-verse Devanagari string and guarantee Devanagari purity + IAST/Telugu translit.
 */
function buildValidatedShloka({ raw, chapterNumber, passageNumber, shortCode, sectionNumber = null, localChapterNumber = null }) {
  let clean = stripVedicAccents(raw)
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/^[*\s#;:.,'"=-]+/, '')
    .replace(/\[\s*[^\]]*\]/g, '')
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray non-Devanagari ASCII punctuation noise while preserving verse text & dandas
  clean = clean.replace(/[A-Za-z@$^_~`<>\\|=]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || (clean.match(/[\u0900-\u097F]/g) || []).length < 8) return null;
  if (COLOPHON_LINE_RE.test(clean) && clean.length < 130) return null;

  if (!validateDevanagariPurity(clean).valid) return null;
  const { transliteration, teluguScript } = buildTransliterations(clean);
  if (!transliteration || !teluguScript) return null;

  const pad2 = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(n).padStart(3, '0');
  const canonicalVerseId = sectionNumber != null
    ? `${shortCode}.${pad2(sectionNumber)}.${pad3(localChapterNumber ?? chapterNumber)}.${pad3(passageNumber)}`
    : `${shortCode}.${pad3(chapterNumber)}.${pad3(passageNumber)}`;
  const displayReference = sectionNumber != null
    ? `${shortCode} ${sectionNumber}.${localChapterNumber ?? chapterNumber}.${passageNumber}`
    : `${shortCode} ${chapterNumber}.${passageNumber}`;

  return {
    chapterNumber,
    sectionNumber,
    localChapterNumber,
    passageNumber,
    displayReference,
    canonicalVerseId,
    sanskritText: clean,
    rawSourceText: String(raw || clean).replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').replace(/\s+/g, ' ').trim(),
    transliteration,
    teluguScript,
  };
}

/**
 * Split a chapter wikitext block into ordered verse/prose shlokas.
 * Supports double danda (॥), twin single dandas (।।), ASCII pipe (||),
 * Padma-style numbered single dandas (१।), and stanza fallbacks.
 */
function extractPuranaShlokas(wikitext, meta) {
  const cleaned = cleanWikitextForSanskrit(wikitext);
  const rawLines = cleaned.split('\n');
  const filteredLines = [];

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) {
      filteredLines.push('');
      continue;
    }
    if (/^\d+\(\d+\)$/.test(line) || /^[\d०-९]+$/.test(line)) continue;
    if (/^अध्यायः?\s*[०-९\d]+[-–:\s]*$/.test(line)) continue;
    if (COLOPHON_LINE_RE.test(line)) continue;
    filteredLines.push(line);
  }

  const normalizedBlock = filteredLines
    .join('\n')
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    // Padma style: "... शृणु प्रिये १।" -> mark explicit double danda at line/verse end
    .replace(/([०-९\d]+)\s*।(?=\s*(?:\n|$))/g, '॥ $1 ॥\n')
    // Bhagavata style: "। १ ॥" -> normalize to clean "॥ १ ॥"
    .replace(/।\s*([०-९\d]+)\s*॥/g, '॥ $1 ॥\n');

  // Split right after full shloka endings: ॥ [optional verse number] [optional ॥]
  const rawChunks = [];
  const termRe = /([\s\S]*?(?:॥\s*[०-९\d]*(?:[.-][०-९\d]+)?\s*॥?))/g;
  let lastIdx = 0;
  let match;
  while ((match = termRe.exec(normalizedBlock)) !== null) {
    const seg = match[1].trim();
    if (seg) rawChunks.push(seg);
    lastIdx = termRe.lastIndex;
  }
  const tail = normalizedBlock.slice(lastIdx).trim();
  if (tail && (tail.match(/[\u0900-\u097F]/g) || []).length >= 12) {
    rawChunks.push(tail);
  }

  let workingChunks = rawChunks;
  if (workingChunks.length === 0) {
    workingChunks = normalizedBlock
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter((s) => (s.match(/[\u0900-\u097F]/g) || []).length >= 12);
  }

  // Merge standalone short speaker prefixes ("श्रीसूत उवाच") cleanly into the next shloka
  const merged = [];
  let pendingSpeaker = '';
  for (const chunk of workingChunks) {
    const lineClean = chunk.replace(/\s+/g, ' ').trim();
    if (SPEAKER_LINE_RE.test(lineClean) || ((lineClean.match(/[\u0900-\u097F]/g) || []).length < 18 && /(?:उवाच|ऊचुः)/.test(lineClean) && !lineClean.includes('॥'))) {
      pendingSpeaker = pendingSpeaker ? `${pendingSpeaker} ${lineClean}` : lineClean;
      continue;
    }
    const combined = pendingSpeaker ? `${pendingSpeaker}\n${chunk}` : chunk;
    pendingSpeaker = '';
    merged.push(combined);
  }

  const out = [];
  let seq = 0;
  for (const unit of merged) {
    seq += 1;
    const doc = buildValidatedShloka({
      raw: unit,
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

/**
 * Split multi-chapter Markandeya bundle wikitext (e.g. अध्यायः ००१-००५ or ७१-८० or ०९१-०९५)
 * cleanly into individual { chNum, body } chapters.
 */
function splitMultiChapterMarkandeya(title, wikitext) {
  const cleaned = stripHeaderTemplate(wikitext);
  // Match colophons (including optional wrapped continuation line) with Wikisource spellings
  const colophonRe = /^[^\n]*इति\s+श्री\s*मार्क(?:[^\n]*(?:ध्याय|सप्तति|शीति|नवति|विंशति|त्रिंश|चत्वारिंश|पञ्चाश|षष्टि|शततम|समाप्त|माहात्म्य)[^\n]*|[^\n]+\n[^\n]*(?:ध्याय|सप्तति|शीति|नवति|विंशति|त्रिंश|चत्वारिंश|पञ्चाश|षष्टि|शततम|समाप्त)[^\n]*)$/gm;
  const rawMatches = [...cleaned.matchAll(colophonRe)];
  const rangeMatch = normTitleKey(indicDigitsToAscii(title)).match(/(\d+)\s*[-–]\s*(\d+)\s*$/);
  const startRaw = rangeMatch ? parseInt(rangeMatch[1], 10) : 1;
  const endRaw = rangeMatch ? parseInt(rangeMatch[2], 10) : startRaw;
  // Wikisource Markandeya lists post-Devi-Mahatmyam Rauchya..end chapters under plural 'अध्यायाः ०९१-०९५..१३१-१३४' (which correspond to critical/Pargiter 94..137)
  const pluralShift = /अध्यायाः/.test(normTitleKey(title)) ? 3 : 0;
  const startExpected = startRaw + pluralShift;
  const endExpected = endRaw + pluralShift;
  const expectedCount = endExpected >= startExpected ? endExpected - startExpected + 1 : 0;

  if (expectedCount > 0 && rawMatches.length !== expectedCount) {
    // Fallback to explicit N(N) block markers (used in Ch 1-60 ranges on sa.wikisource)
    const startMarkers = [...cleaned.matchAll(/^\s*(?:<[^>]+>\s*)*(\d+)\(\d+\)\s*$/gm)];
    if (startMarkers.length >= 2) {
      const out = [];
      for (let i = 0; i < startMarkers.length; i++) {
        const cur = startMarkers[i];
        const nextIdx = i + 1 < startMarkers.length ? startMarkers[i + 1].index : cleaned.length;
        const body = cleaned.slice(cur.index + cur[0].length, nextIdx).trim();
        const parsedStart = parseInt(cur[1], 10) + pluralShift;
        const chNum =
          expectedCount > 0 && startMarkers.length === expectedCount
            ? startExpected + i
            : parsedStart >= startExpected - 1 && parsedStart <= endExpected + 1
            ? parsedStart
            : startExpected + i;
        out.push({ chNum, body });
      }
      return out;
    }
  }

  if (rawMatches.length >= 2) {
    const out = [];
    let cursor = 0;
    for (let i = 0; i < rawMatches.length; i++) {
      const m = rawMatches[i];
      const endPos = m.index + m[0].length;
      const slice = cleaned.slice(cursor, endPos).trim();
      cursor = endPos;

      let chNum = null;
      if (expectedCount > 0 && rawMatches.length === expectedCount) {
        chNum = startExpected + i;
      } else {
        const tailAscii = indicDigitsToAscii(m[0]);
        const explicitEndNum = tailAscii.match(/(?:अध्यायः?|।\s*)(\d+)\s*[।॥.]?\s*$/);
        const startNumMatch = slice.slice(0, 140).match(/^\s*(?:<[^>]+>\s*)*(?:(\d+)\(\d+\)|(\d+)\s*\n)/);
        if (explicitEndNum) chNum = parseInt(explicitEndNum[1], 10) + pluralShift;
        else if (startNumMatch) chNum = parseInt(startNumMatch[1] || startNumMatch[2], 10) + pluralShift;
        else {
          const ord = parseSanskritOrdinal(m[0]) || parseSanskritOrdinal(slice.slice(0, 200));
          chNum = ord ? ord + pluralShift : null;
        }
        if (!chNum || chNum < startExpected - 3 || chNum > endExpected + 3) {
          chNum = startExpected + i;
        }
      }
      out.push({ chNum, body: slice });
    }
    return out;
  }

  return [{ chNum: (extractChapterNumFromTitle(title) || startRaw) + pluralShift, body: cleaned }];
}

function makeLookupMaps(cacheData) {
  const byTitle = new Map();
  const byNorm = new Map();
  // Register canonical non-redirect pages first so redirect aliases never mask canonical titles
  for (const p of cacheData.pages || []) {
    if (!p || (p.resolvedTitle && p.resolvedTitle !== p.title)) continue;
    byTitle.set(p.title, p);
    byNorm.set(normTitleKey(p.title), p);
  }
  for (const p of cacheData.pages || []) {
    if (!p) continue;
    if (!byTitle.has(p.title)) byTitle.set(p.title, p);
    if (!byNorm.has(normTitleKey(p.title))) byNorm.set(normTitleKey(p.title), p);
    if (p.resolvedTitle) {
      if (!byTitle.has(p.resolvedTitle)) byTitle.set(p.resolvedTitle, p);
      if (!byNorm.has(normTitleKey(p.resolvedTitle))) byNorm.set(normTitleKey(p.resolvedTitle), p);
    }
  }
  const resolve = (t) => byTitle.get(t) || byNorm.get(normTitleKey(t)) || null;
  return { byTitle, byNorm, resolve };
}

function isSectionIndexNode(page, childLinks) {
  const vCount = countVerseEndings(page?.wikitext || '');
  return childLinks.length >= 2 && vCount < 5;
}

/**
 * Clean human-readable section title from a Sanskrit Wikisource section node title/label.
 */
function buildSectionTitle(linkLabel, targetTitle, secIdx, puranaDef) {
  const raw = normTitleKey(linkLabel || targetTitle.split('/').pop() || `Section ${secIdx}`);
  const cleanSa = raw.replace(new RegExp(`^${puranaDef.saPrefix}[/\\s-]*`), '').trim() || raw;
  const { transliteration } = buildTransliterations(cleanSa.replace(/[()]/g, ' ').trim());
  const prettyIast = transliteration
    ? transliteration.replace(/(^|\s)(\p{Ll})/gu, (_, sp, ch) => `${sp}${ch.toUpperCase()}`)
    : `Section ${secIdx}`;
  return {
    sectionNumber: secIdx,
    title: prettyIast,
    sanskritTitle: cleanSa,
  };
}

/**
 * Walk a Purana's cached Wikisource tree into normalized { sections, chapters }.
 * Automatically handles:
 *  - Multi-section trees (Padma, Vishnu, Shiva, Bhagavata, Narada, Bhavishya, Brahmavaivarta, Linga, Skanda, Kurma, Garuda, Brahmanda, Vayu)
 *  - Multi-level sub-khandas (Bhavishya Parts/Khandas, Skanda Upakhandas flattened safely into parent Khandas)
 *  - Multi-chapter bundle pages (Markandeya ranges)
 *  - Flat Puranas > 120 chapters (Brahma, Agni, Varaha, Matsya, Markandeya) grouped into ~75-chapter Part sections
 */
function parseSanskritPuranaTree(puranaDef, cacheData) {
  const { resolve } = makeLookupMaps(cacheData);
  const rootPage = resolve(puranaDef.saPrefix);
  const seenPageIds = new Set();
  if (rootPage?.pageid) seenPageIds.add(rootPage.pageid);

  const rootLinks = rootPage
    ? extractWikiLinks(rootPage.wikitext, rootPage.resolvedTitle || rootPage.title).filter(
        (l) => !SKIP_INDEX_RE.test(l.target) && !SKIP_INDEX_RE.test(l.label) && l.target.startsWith(puranaDef.saPrefix)
      )
    : [];

  // Classify root links: do they point to section index pages?
  const sectionCandidates = [];
  const directChapterLinks = [];

  for (const link of rootLinks) {
    const p = resolve(link.target);
    if (!p || !p.wikitext) continue;
    const subLinks = extractWikiLinks(p.wikitext, p.resolvedTitle || p.title).filter(
      (sl) => !SKIP_INDEX_RE.test(sl.target) && sl.target !== normTitleKey(puranaDef.saPrefix)
    );
    if (isSectionIndexNode(p, subLinks)) {
      sectionCandidates.push({ link, page: p, subLinks });
    } else if (countVerseEndings(p.wikitext) >= 1 || p.wikitext.length > 300) {
      directChapterLinks.push({ link, page: p });
    }
  }

  // Case 1: Sectioned Purana tree
  if (sectionCandidates.length >= 2) {
    const sections = [];
    const chapters = [];
    let globalCh = 0;

    function collectLeaves(links, parentResolvedTitle, stackPrefix = '') {
      const leaves = [];
      for (const l of links) {
        const node = resolve(l.target);
        if (!node || !node.wikitext) continue;
        if (seenPageIds.has(node.pageid)) continue;
        const childLinks = extractWikiLinks(node.wikitext, node.resolvedTitle || node.title).filter(
          (cl) => !SKIP_INDEX_RE.test(cl.target) && normTitleKey(cl.target) !== normTitleKey(puranaDef.saPrefix)
        );
        if (isSectionIndexNode(node, childLinks)) {
          seenPageIds.add(node.pageid);
          const subLabel = normTitleKey(l.label || '').replace(new RegExp(`^${puranaDef.saPrefix}[/\\s-]*`), '').trim();
          const nextPrefix = stackPrefix ? `${stackPrefix} — ${subLabel}` : subLabel;
          leaves.push(...collectLeaves(childLinks, node.resolvedTitle || node.title, nextPrefix));
        } else if (countVerseEndings(node.wikitext) >= 1 || (node.wikitext.match(/[\u0900-\u097F]/g) || []).length >= 40) {
          seenPageIds.add(node.pageid);
          leaves.push({ node, linkLabel: l.label, subContext: stackPrefix });
        }
      }
      return leaves;
    }

    for (let sIdx = 0; sIdx < sectionCandidates.length; sIdx++) {
      const sc = sectionCandidates[sIdx];
      seenPageIds.add(sc.page.pageid);
      const secNum = sIdx + 1;
      const secMeta = buildSectionTitle(sc.link.label, sc.link.target, secNum, puranaDef);
      const leaves = collectLeaves(sc.subLinks, sc.page.resolvedTitle || sc.page.title);

      let localCh = 0;
      const sectionUnitLabel = puranaDef.sectionType === 'Skandha'
        ? `Skandha ${secNum}`
        : secMeta.title;

      for (const leaf of leaves) {
        localCh += 1;
        globalCh += 1;
        const passages = extractPuranaShlokas(leaf.node.wikitext, {
          chapterNumber: globalCh,
          sectionNumber: secNum,
          localChapterNumber: localCh,
          shortCode: puranaDef.shortCode,
        });
        if (passages.length === 0) {
          localCh -= 1;
          globalCh -= 1;
          continue;
        }
        const subTitleTag = leaf.subContext ? `${leaf.subContext} — ` : '';
        const saChTitle = `${secMeta.sanskritTitle} — ${subTitleTag}अध्यायः ${localCh}`;
        chapters.push({
          chapterNumber: globalCh,
          sectionNumber: secNum,
          localChapterNumber: localCh,
          title: `${sectionUnitLabel} — Adhyaya ${localCh}`,
          sanskritTitle: saChTitle,
          transliteratedTitle: `${sectionUnitLabel} — Adhyāya ${localCh}`,
          sourceTitle: leaf.node.title,
          sourceRevid: leaf.node.revid,
          passages,
        });
      }

      if (localCh > 0) {
        sections.push({
          sectionType: puranaDef.sectionType,
          sectionNumber: secNum,
          title: secMeta.title,
          sanskritTitle: secMeta.sanskritTitle,
          order: secNum,
        });
      }
    }

    // Re-pack contiguous sectionNumbers in case any candidate section had 0 live chapters
    return { sections, chapters };
  }

  // Case 2: Flat / Bundled Purana tree (Brahma, Markandeya, Agni, Varaha, Vamana, Matsya)
  const chapterByNum = new Map();

  function addExtractedChapter(chNum, body, sourcePage) {
    if (!chNum || chNum <= 0) return;
    const passages = extractPuranaShlokas(body, {
      chapterNumber: chNum,
      sectionNumber: null,
      localChapterNumber: null,
      shortCode: puranaDef.shortCode,
    });
    if (passages.length === 0) return;

    const existing = chapterByNum.get(chNum);
    if (!existing || passages.length > existing.passages.length) {
      chapterByNum.set(chNum, {
        chapterNumber: chNum,
        title: `Adhyaya ${chNum}`,
        sanskritTitle: `अध्यायः ${chNum}`,
        transliteratedTitle: `Adhyāya ${chNum}`,
        sourceTitle: sourcePage.title,
        sourceRevid: sourcePage.revid,
        passages,
      });
    }
  }

  // Pass 2a: Walk root links in order
  let fallbackCounter = 0;
  for (const { link, page } of directChapterLinks) {
    if (seenPageIds.has(page.pageid)) continue;
    seenPageIds.add(page.pageid);
    const canonTitle = page.resolvedTitle || link.target || page.title;
    if (puranaDef.key === 'markandeya' && isRangeTitle(canonTitle)) {
      const splitList = splitMultiChapterMarkandeya(canonTitle, page.wikitext);
      for (const item of splitList) addExtractedChapter(item.chNum, item.body, page);
    } else {
      fallbackCounter += 1;
      const chNum = extractChapterNumFromTitle(link.target) || extractChapterNumFromTitle(link.label) || fallbackCounter;
      addExtractedChapter(chNum, page.wikitext, page);
    }
  }

  // Pass 2b: Scan unvisited leaf chapter pages (catches Vamana 1-31 vs 32-95 or unlinked pages)
  for (const page of cacheData.pages || []) {
    if (!page || seenPageIds.has(page.pageid) || !page.wikitext) continue;
    if (SKIP_INDEX_RE.test(page.title)) continue;
    if (countVerseEndings(page.wikitext) < 2) continue;
    seenPageIds.add(page.pageid);

    const canonTitle = page.resolvedTitle || page.title;
    if (puranaDef.key === 'markandeya' && isRangeTitle(canonTitle)) {
      const splitList = splitMultiChapterMarkandeya(canonTitle, page.wikitext);
      for (const item of splitList) addExtractedChapter(item.chNum, item.body, page);
    } else {
      const chNum = extractChapterNumFromTitle(canonTitle);
      if (chNum) addExtractedChapter(chNum, page.wikitext, page);
    }
  }

  const sortedRaw = [...chapterByNum.values()].sort((a, b) => a.chapterNumber - b.chapterNumber);
  // Group Puranas > 120 chapters cleanly into sequential 75-chapter Part sections so /scriptures/[slug] UI stays fast
  if (sortedRaw.length > 120) {
    const CHUNK = 75;
    const sections = [];
    const chapters = [];
    const totalParts = Math.ceil(sortedRaw.length / CHUNK);
    for (let pIdx = 0; pIdx < totalParts; pIdx++) {
      const secNum = pIdx + 1;
      const slice = sortedRaw.slice(pIdx * CHUNK, (pIdx + 1) * CHUNK);
      const startCh = slice[0].chapterNumber;
      const endCh = slice[slice.length - 1].chapterNumber;
      sections.push({
        sectionType: puranaDef.sectionType || 'Part',
        sectionNumber: secNum,
        title: `Part ${secNum} (Adhyayas ${startCh}–${endCh})`,
        sanskritTitle: `भागः ${secNum} (अध्यायाः ${startCh}–${endCh})`,
        order: secNum,
      });
      for (let li = 0; li < slice.length; li++) {
        const ch = slice[li];
        const localCh = li + 1;
        const remappedPassages = extractPuranaShlokas(
          cacheData.pages.find((p) => p.title === ch.sourceTitle)?.wikitext || '',
          {
            chapterNumber: ch.chapterNumber,
            sectionNumber: secNum,
            localChapterNumber: localCh,
            shortCode: puranaDef.shortCode,
          }
        );
        const passagesFinal = puranaDef.key === 'markandeya'
          ? ch.passages.map((vp) => ({
              ...vp,
              sectionNumber: secNum,
              localChapterNumber: localCh,
              canonicalVerseId: `${puranaDef.shortCode}.${String(secNum).padStart(2, '0')}.${String(localCh).padStart(3, '0')}.${String(vp.passageNumber).padStart(3, '0')}`,
              displayReference: `${puranaDef.shortCode} ${secNum}.${localCh}.${vp.passageNumber}`,
            }))
          : remappedPassages.length ? remappedPassages : ch.passages;
        chapters.push({
          ...ch,
          sectionNumber: secNum,
          localChapterNumber: localCh,
          title: `Part ${secNum} — Adhyaya ${ch.chapterNumber}`,
          passages: passagesFinal,
        });
      }
    }
    return { sections, chapters };
  }

  return { sections: [], chapters: sortedRaw };
}

module.exports = {
  PURANA_CACHE_DIR,
  normTitleKey,
  stripHeaderTemplate,
  cleanWikitextForSanskrit,
  parseSanskritOrdinal,
  extractChapterNumFromTitle,
  buildValidatedShloka,
  extractPuranaShlokas,
  parseSanskritPuranaTree,
  buildSpanSlices,
  romanToInt,
};
