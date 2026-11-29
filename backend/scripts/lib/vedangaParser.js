/**
 * vedangaParser.js
 *
 * Modular parser for All 21 Verified Canonical Sanskrit Vedanga Treatises
 * across all 6 Vedanga limbs (Siksha, Chandas, Vyakarana, Nirukta, Kalpa, Jyotisha).
 *
 * Reuses shared validation, transliteration, wikitext cleanup, and shloka builder helpers
 * cleanly from sanskritValidator, puranaParser, and upavedaParser.
 */
'use strict';

const path = require('path');
const { indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const {
  normTitleKey,
  stripHeaderTemplate,
  cleanWikitextForSanskrit,
  parseSanskritOrdinal,
  buildValidatedShloka,
} = require('./puranaParser');
const {
  toIndicDigits,
  stripTailSourcesSection,
  splitByMediaWikiHeadings,
  extractUpavedaUnits,
} = require('./upavedaParser');

const VEDANGA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/vedangas');

/**
 * Split dotted-prefix aphorisms/sutras cleanly (e.g., Ashtadhyayi 1.1.1, Baudhayana 1।1।1।1, Gautama 1,1.1, Apastamba Sulba ॥1.1॥, Pingala । 8.13 ।).
 */
function extractSutraLines(rawText, meta, { prefixLineRe = null, inlinePrefixRe = null, inlineNumbers = false } = {}) {
  let preCleaned = stripTailSourcesSection(stripHeaderTemplate(rawText))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:poem|span|div|p|font)[^>]*>/gi, '\n')
    .replace(/\[https?:\/\/[^\]]*\]/g, '')
    .replace(/'''+/g, '')
    .replace(/\[(?:[^\]]*Stenzler[^\]]*|[^\]]*आनन्दाश्रम[^\]]*)\]/gi, '')
    .replace(/\{[^}]*Stenzler[^}]*\}/gi, '')
    .replace(/^[ \t]*[:;]+[ \t]*/gm, '');

  if (inlinePrefixRe) {
    preCleaned = preCleaned.replace(inlinePrefixRe, '\n$1');
  }

  const cleaned = cleanWikitextForSanskrit(preCleaned);
  let units = [];

  if (prefixLineRe) {
    // Line-start sutra IDs (Ashtadhyayi "१.१.१ ...", Baudhayana "१।१।१।१ ...", Gautama "१,१.१ /१: ...")
    const lines = cleaned.split('\n').map((l) => l.trim()).filter(Boolean);
    let current = '';
    for (const line of lines) {
      if (prefixLineRe.test(line)) {
        if (current) units.push(current);
        current = line;
      } else if (current) {
        current += ` ${line}`;
      }
    }
    if (current) units.push(current);
  } else {
    // Generic numbered aphorisms ending with "। १.१ ।", inline Indic numeral, or danda+numeral markers
    let norm = cleaned
      .replace(/[।|]\s*([०-९\d]+\.[०-९\d]+[क-ह]?)\s*[।|]/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n@@SPLIT@@\n`)
      .replace(/([^\n]{8,}?)\s+([०-९\d]{1,3})\s*(?=\n|$)/gm, (_, p1, n) => `${p1} ॥ ${toIndicDigits(n)} ॥\n@@SPLIT@@\n`)
      .replace(/॥\s*[०-९\d]+(?:\.[०-९\d]+)*[a-zक-ह]?\s*॥/gi, (m) => `${m}\n@@SPLIT@@\n`);

    if (inlineNumbers) {
      norm = norm.replace(/([\u0900-\u097F।॥])[ \t]+([०-९]{1,3})(?=[ \t]+[\u0900-\u097F]|$)/g, '$1 ॥ $2 ॥\n@@SPLIT@@\n');
    }

    units = norm.includes('@@SPLIT@@')
      ? norm.split('@@SPLIT@@')
      : cleaned.split(/\n{2,}/);
  }

  const out = [];
  let seq = 0;
  const minDevChars = prefixLineRe ? 2 : 4;
  for (const rawUnit of units) {
    const u = String(rawUnit || '').replace(/\s+/g, ' ').trim();
    if ((u.match(/[\u0900-\u097F]/g) || []).length < minDevChars) continue;
    seq += 1;
    const doc = buildValidatedShloka({
      raw: u,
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
 * Deduplicate redirected Wikisource pages (same pageid or resolvedTitle).
 */
function uniquePages(pages) {
  const seenIds = new Set();
  const seenTitles = new Set();
  const out = [];
  for (const p of pages || []) {
    if (!p || /^#(?:redirect|पुनर्निदेशन)/i.test((p.wikitext || '').trim())) continue;
    if ((p.wikitext || '').length < 150) continue;
    if (p.pageid && seenIds.has(p.pageid)) continue;
    const canonKey = normTitleKey(p.resolvedTitle || p.title);
    if (seenTitles.has(canonKey)) continue;
    if (p.pageid) seenIds.add(p.pageid);
    seenTitles.add(canonKey);
    out.push(p);
  }
  return out;
}

// ── 1. PANINIYA SHIKSHA (11 Khandas) ───────────────────────────────────────────
function parsePaniniyaShiksha(saCache, def) {
  const uniq = uniquePages(saCache.pages).filter((p) => !normTitleKey(p.title).endsWith('पाणिनीयशिक्षा'));
  const items = uniq
    .map((p) => {
      const m = (p.wikitext || '').match(/section\s*=\s*खण्डः\s*([०-९\d]+)/);
      const ord = parseSanskritOrdinal(indicDigitsToAscii(p.title));
      const ch = m ? parseInt(indicDigitsToAscii(m[1]), 10) : (ord || 0);
      return { ch, page: p };
    })
    .filter((x) => x.ch > 0)
    .sort((a, b) => a.ch - b.ch);

  const chapters = items.map((x) => ({
    chapterNumber: x.ch,
    title: `Khanda ${x.ch}`,
    transliteratedTitle: `Khaṇḍaḥ ${x.ch}`,
    sanskritTitle: `खण्डः ${toIndicDigits(x.ch)}`,
    passages: extractUpavedaUnits(x.page.wikitext, { chapterNumber: x.ch, shortCode: def.shortCode }, { mode: 'shloka' }),
  }));
  return { sections: [], chapters };
}

// ── 2. YAJNAVALKYA SHIKSHA ─────────────────────────────────────────────────────
function parseYajnavalkyaShiksha(saCache, def) {
  const page = uniquePages(saCache.pages)[0];
  const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
    .replace(/श्री\s*याज्ञवल्क्यऋषिप्रणीता\s*याज्ञवल्क्यशिक्षा/g, '')
    .replace(/इति\s+श्रीयाज्ञवल्क्यशिक्षा\s+समाप्ता[^\n]*/g, '');
  let passages = extractUpavedaUnits(raw, { chapterNumber: 1, shortCode: def.shortCode }, { mode: 'shloka' });
  if (passages.length < 20) {
    passages = extractSutraLines(raw, { chapterNumber: 1, shortCode: def.shortCode });
  }
  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Yajnavalkya Siksha Samhita',
      transliteratedTitle: 'Yājñavalkyaśikṣā',
      sanskritTitle: 'याज्ञवल्क्यशिक्षा',
      passages,
    }],
  };
}

// ── 3. NARADIYA SHIKSHA (2 Prapathakas, 16 Kandikas) ───────────────────────────
function parseNaradiyaShiksha(saCache, def) {
  const page = uniquePages(saCache.pages)[0];
  const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
    .replace(/naradiya_shiksha[^\n]*\n/gi, '');

  const prap2Split = raw.search(/इति\s+प्रथमः\s+प्रपाठकः|इति\s+प्रथमस्याष्टमी\s+कण्डिका/);
  const parts = prap2Split > 0
    ? [
        { num: 1, title: 'Prathama Prapathaka (प्रथमः प्रपाठकः)', sa: 'प्रथमः प्रपाठकः', text: raw.slice(0, prap2Split + 35) },
        { num: 2, title: 'Dvitiya Prapathaka (द्वितीयः प्रपाठकः)', sa: 'द्वितीयः प्रपाठकः', text: raw.slice(prap2Split + 35) },
      ]
    : [{ num: 1, title: 'Naradiya Siksha (नारदीयशिक्षा)', sa: 'नारदीयशिक्षा', text: raw }];

  const sections = parts.map((pt) => ({
    sectionNumber: pt.num,
    sectionType: 'Part',
    title: pt.title,
    sanskritTitle: pt.sa,
    order: pt.num,
  }));

  const chapters = [];
  let gCh = 0;
  for (const pt of parts) {
    const colRe = /^[^\n]*इति[^\n]*कण्डिका[^\n]*$/gm;
    const cols = [...pt.text.matchAll(colRe)];
    const slices = [];
    let cursor = 0;
    for (const c of cols) {
      const s = pt.text.slice(cursor, c.index).trim();
      cursor = c.index + c[0].length;
      if ((s.match(/[\u0900-\u097F]/g) || []).length >= 25) slices.push(s);
    }
    if (pt.text.slice(cursor).trim().match(/[\u0900-\u097F]{20,}/)) {
      slices.push(pt.text.slice(cursor).trim());
    }
    if (slices.length === 0) slices.push(pt.text);

    for (let i = 0; i < slices.length; i++) {
      gCh += 1;
      const lc = i + 1;
      const passages = extractUpavedaUnits(slices[i], {
        chapterNumber: gCh,
        sectionNumber: pt.num,
        localChapterNumber: lc,
        shortCode: def.shortCode,
      }, { mode: 'shloka' });
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: pt.num,
        localChapterNumber: lc,
        title: `Prapathaka ${pt.num} — Kandika ${lc}`,
        transliteratedTitle: `Prapāṭhakaḥ ${pt.num} — Kaṇḍikā ${lc}`,
        sanskritTitle: `प्रपाठकः ${toIndicDigits(pt.num)} — कण्डिका ${toIndicDigits(lc)}`,
        passages,
      });
    }
  }
  return { sections, chapters };
}

// ── 4. RGVEDA PRATISHAKHYA (3 Adhyayas / Parts, 18 Patalas) ────────────────────
function parseRgvedaPratishakhya(saCache, def) {
  const page = uniquePages(saCache.pages)[0];
  const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext));
  const adhyBlocks = splitByMediaWikiHeadings(raw, /^==\s*([^=\n]+?)\s*==$/gm);

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (let ai = 0; ai < adhyBlocks.length; ai++) {
    const aNum = ai + 1;
    sections.push({
      sectionNumber: aNum,
      sectionType: 'Part',
      title: `Adhyaya ${aNum} (${adhyBlocks[ai].heading})`,
      sanskritTitle: adhyBlocks[ai].heading,
      order: aNum,
    });

    const patBlocks = splitByMediaWikiHeadings(adhyBlocks[ai].body, /^===\s*([^=\n]+?)\s*===$/gm);
    const list = patBlocks.length > 0 ? patBlocks : [{ heading: adhyBlocks[ai].heading, body: adhyBlocks[ai].body }];
    for (let pi = 0; pi < list.length; pi++) {
      gCh += 1;
      const lc = pi + 1;
      const cleanPat = list[pi].body.replace(/इति\s+(?:मृ|ऋ)ग्वेदप्रातिशा[^\n]*/g, '');
      const passages = extractUpavedaUnits(cleanPat, {
        chapterNumber: gCh,
        sectionNumber: aNum,
        localChapterNumber: lc,
        shortCode: def.shortCode,
      }, { mode: 'shloka' });
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: aNum,
        localChapterNumber: lc,
        title: `Adhyaya ${aNum} — Patala ${gCh}`,
        transliteratedTitle: `Adhyāyaḥ ${aNum} — Paṭalam ${gCh}`,
        sanskritTitle: `अध्यायः ${toIndicDigits(aNum)} — ${list[pi].heading}`,
        passages,
      });
    }
  }
  return { sections, chapters };
}

// ── 5. PINGALA CHANDAHSHASTRA (8 Adhyayas) ─────────────────────────────────────
function parsePingala(saCache, def) {
  const uniq = uniquePages(saCache.pages).filter((p) => p.title.includes('/'));
  const items = uniq
    .map((p) => ({ ch: parseSanskritOrdinal(p.title), page: p }))
    .filter((x) => x.ch > 0)
    .sort((a, b) => a.ch - b.ch);

  const chapters = items.map((x) => ({
    chapterNumber: x.ch,
    title: `Adhyaya ${x.ch}`,
    transliteratedTitle: `Adhyāyaḥ ${x.ch}`,
    sanskritTitle: `अध्यायः ${toIndicDigits(x.ch)}`,
    passages: extractSutraLines(x.page.wikitext, { chapterNumber: x.ch, shortCode: def.shortCode }),
  }));
  return { sections: [], chapters };
}

// ── 6. PANINI ASHTADHYAYI (8 Adhyayas x 4 Padas = 32 Chapters) ──────────────────
function parsePaniniAshtadhyayi(saCache, def) {
  const orderedPages = def.saTitles.map((t) => {
    const p = saCache.pages.find((x) => normTitleKey(x.title) === normTitleKey(t));
    if (!p) throw new Error(`[panini_ashtadhyayi] Missing page: ${t}`);
    return p;
  });

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (let a = 1; a <= orderedPages.length; a++) {
    sections.push({
      sectionNumber: a,
      sectionType: 'Part',
      title: `Adhyaya ${a} (${['Prathama', 'Dvitiya', 'Tritiya', 'Chaturtha', 'Panchama', 'Shashtha', 'Saptama', 'Ashtama'][a - 1]} Adhyaya)`,
      sanskritTitle: `अध्यायः ${toIndicDigits(a)}`,
      order: a,
    });

    const raw = stripTailSourcesSection(stripHeaderTemplate(orderedPages[a - 1].wikitext));
    const blocks = splitByMediaWikiHeadings(raw);
    const padaBlocks = blocks.filter((b) => /(?:भाग|पाद)\s*[०-९\d]+\.[०-९\d]+/.test(b.heading));
    const pratyahara = blocks.find((b) => /प्रत्याहार/.test(b.heading));

    for (let p = 0; p < padaBlocks.length; p++) {
      const lc = p + 1;
      gCh += 1;
      let body = padaBlocks[p].body;
      if (a === 1 && lc === 1 && pratyahara) {
        body = `${pratyahara.body}\n${body}`;
      }
      const prefixRe = /^(?:[०-९\d]+\.[०-९\d]+\.[०-९\d]+(?=\s)|अइउण्|ऋऌक्|एओङ्|ऐऔच्|हयवरट्|लण्|ञमङणनम्|झभञ्|घढधष्|जबगडदश्|खफछठथचटतव्|कपय्|शषसर्|हल्)/;
      let passages = extractSutraLines(body, {
        chapterNumber: gCh,
        sectionNumber: a,
        localChapterNumber: lc,
        shortCode: def.shortCode,
      }, {
        prefixLineRe: prefixRe,
        inlinePrefixRe: /(?<![०-९\d.])([०-९\d]+\.[०-९\d]+\.[०-९\d]+(?=[ \t]))/g,
      });

      if (passages.length === 0) {
        passages = extractSutraLines(body, { chapterNumber: gCh, sectionNumber: a, localChapterNumber: lc, shortCode: def.shortCode });
      }

      chapters.push({
        chapterNumber: gCh,
        sectionNumber: a,
        localChapterNumber: lc,
        title: `Adhyaya ${a} — Pada ${lc}`,
        transliteratedTitle: `Adhyāyaḥ ${a} — Pādaḥ ${lc}`,
        sanskritTitle: `अध्यायः ${toIndicDigits(a)} — पादः ${toIndicDigits(lc)}`,
        passages,
      });
    }
  }
  return { sections, chapters };
}

// ── 7. YASKA NIGHANTU (5) & NIRUKTA (13) ───────────────────────────────────────
function parseYaskaNirukta(saCache, def) {
  const uniq = uniquePages(saCache.pages).filter((p) => p.title.includes('/'));
  const nighantu = [];
  const nirukta = [];

  for (const p of uniq) {
    const ord = /षष्ट|षष्ठ/.test(p.title) && !/षष्टि/.test(p.title) ? 6 : parseSanskritOrdinal(p.title);
    if (!ord) continue;
    if (p.title.startsWith('निघण्टुशास्त्रम्/')) {
      if (!nighantu.some((x) => x.ch === ord)) nighantu.push({ ch: ord, page: p });
    } else if (p.title.startsWith('निरुक्तशास्त्रम्/')) {
      if (!nirukta.some((x) => x.ch === ord)) nirukta.push({ ch: ord, page: p });
    }
  }
  nighantu.sort((a, b) => a.ch - b.ch);
  nirukta.sort((a, b) => a.ch - b.ch);

  const sections = [
    { sectionNumber: 1, sectionType: 'Part', title: 'Part I — Nighantu (निघण्टुशास्त्रम्)', sanskritTitle: 'निघण्टुशास्त्रम्', order: 1 },
    { sectionNumber: 2, sectionType: 'Part', title: 'Part II — Yaska Nirukta (निरुक्तशास्त्रम्)', sanskritTitle: 'निरुक्तशास्त्रम्', order: 2 },
  ];

  const chapters = [];
  let gCh = 0;
  for (const item of nighantu) {
    gCh += 1;
    const raw = stripHeaderTemplate(item.page.wikitext).replace(/MAHARISHI UNIVERSITY[^\n]*/gi, '');
    chapters.push({
      chapterNumber: gCh,
      sectionNumber: 1,
      localChapterNumber: item.ch,
      title: `Nighantu — Adhyaya ${item.ch}`,
      transliteratedTitle: `Nighaṇṭuḥ — Adhyāyaḥ ${item.ch}`,
      sanskritTitle: `निघण्टुः — अध्यायः ${toIndicDigits(item.ch)}`,
      passages: extractSutraLines(raw, { chapterNumber: gCh, sectionNumber: 1, localChapterNumber: item.ch, shortCode: def.shortCode }),
    });
  }
  for (const item of nirukta) {
    gCh += 1;
    const raw = stripHeaderTemplate(item.page.wikitext).replace(/MAHARISHI UNIVERSITY[^\n]*/gi, '');
    chapters.push({
      chapterNumber: gCh,
      sectionNumber: 2,
      localChapterNumber: item.ch,
      title: `Nirukta — Adhyaya ${item.ch}`,
      transliteratedTitle: `Niruktam — Adhyāyaḥ ${item.ch}`,
      sanskritTitle: `निरुक्तम् — अध्यायः ${toIndicDigits(item.ch)}`,
      passages: extractSutraLines(raw, { chapterNumber: gCh, sectionNumber: 2, localChapterNumber: item.ch, shortCode: def.shortCode }),
    });
  }
  return { sections, chapters };
}

// ── 8. KALPA GRIHYASUTRAS & SULBASUTRAS & DHARMASUTRAS ─────────────────────────
function parseSimpleSubpages(saCache, def, { titlePrefix = 'Adhyaya', saPrefix = 'अध्यायः', orderedTitles = null, inlineNumbers = false } = {}) {
  const list = orderedTitles
    ? orderedTitles.map((t, i) => ({
        ch: i + 1,
        page: saCache.pages.find((x) => normTitleKey(x.title) === normTitleKey(t)),
      }))
    : uniquePages(saCache.pages).map((p, i) => ({ ch: i + 1, page: p }));

  const chapters = list.map((x) => ({
    chapterNumber: x.ch,
    title: `${titlePrefix} ${x.ch}`,
    transliteratedTitle: `${titlePrefix} ${x.ch}`,
    sanskritTitle: `${saPrefix} ${toIndicDigits(x.ch)}`,
    passages: extractSutraLines(x.page.wikitext, { chapterNumber: x.ch, shortCode: def.shortCode }, { inlineNumbers }),
  }));
  return { sections: [], chapters };
}

function parseSankhayana(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const headingRe = /'''\s*(अथ\s+[^'\n]*?ध्याय[^'\n]*?)\s*'''[ः]?/g;
  const matches = [...raw.matchAll(headingRe)];
  const chapters = matches.map((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : raw.length;
    const ch = i + 1;
    return {
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: m[1].replace(/\s+/g, ' ').trim(),
      passages: extractSutraLines(raw.slice(start, end), { chapterNumber: ch, shortCode: def.shortCode }, { inlineNumbers: true }),
    };
  });
  return { sections: [], chapters };
}

function parseParaskara(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const k2Idx = raw.search(/'''\s*2nd\s+kanda\s*'''/i);
  const k3Idx = raw.search(/'''\s*3rd\s+kanda\s*'''/i);
  const kSlices = [
    { k: 1, title: 'Kanda 1 (प्रथमं काण्डम्)', sa: 'प्रथमं काण्डम्', text: raw.slice(0, k2Idx) },
    { k: 2, title: 'Kanda 2 (द्वितीयं काण्डम्)', sa: 'द्वितीयं काण्डम्', text: raw.slice(k2Idx, k3Idx) },
    { k: 3, title: 'Kanda 3 (तृतीयं काण्डम्)', sa: 'तृतीयं काण्डम्', text: raw.slice(k3Idx) },
  ];

  const sections = kSlices.map((s) => ({ sectionNumber: s.k, sectionType: 'Kanda', title: s.title, sanskritTitle: s.sa, order: s.k }));
  const chapters = [];
  let gCh = 0;

  for (const ks of kSlices) {
    const kandikaRe = /^[ \t]*(\d+)\.(\d+)[ \t]*$/gm;
    const matches = [...ks.text.matchAll(kandikaRe)].filter((m) => parseInt(m[1], 10) === ks.k);
    const list = matches.length > 0
      ? matches.map((m, idx) => ({
          lc: parseInt(m[2], 10),
          body: ks.text.slice(m.index + m[0].length, idx + 1 < matches.length ? matches[idx + 1].index : ks.text.length),
        }))
      : [{ lc: 1, body: ks.text }];

    for (const item of list) {
      const passages = extractSutraLines(item.body, {
        chapterNumber: gCh + 1,
        sectionNumber: ks.k,
        localChapterNumber: item.lc,
        shortCode: def.shortCode,
      });
      if (passages.length === 0) continue;
      gCh += 1;
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: ks.k,
        localChapterNumber: item.lc,
        title: `Kanda ${ks.k} — Kandika ${item.lc}`,
        transliteratedTitle: `Kāṇḍam ${ks.k} — Kaṇḍikā ${item.lc}`,
        sanskritTitle: `काण्डम् ${toIndicDigits(ks.k)} — कण्डिका ${toIndicDigits(item.lc)}`,
        passages,
      });
    }
  }
  return { sections, chapters };
}

function parseKhadira(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const patalaBreaks = [
    { p: 1, start: 0 },
    ...['प्रथमः पटलः', 'द्वितीयः पटलः', 'तृतीयः पटलः'].map((marker, i) => ({ p: i + 2, idx: raw.indexOf(marker) }))
      .filter((x) => x.idx > 0)
      .map((x) => ({ p: x.p, start: x.idx + 15 })),
  ];
  // Group directly by खण्डः colophons so every Khanda is cleanly parsed (around 24-26 khandas across 4 patalas)
  const khandaRe = /^[^\n]*इति[^\n]*खण्डः[^\n]*$/gm;
  const cols = [...raw.matchAll(khandaRe)];
  const chapters = [];
  let cursor = 0;
  for (let i = 0; i < cols.length; i++) {
    const ch = chapters.length + 1;
    const body = raw.slice(cursor, cols[i].index);
    cursor = cols[i].index + cols[i][0].length;
    const passages = extractSutraLines(body, { chapterNumber: ch, shortCode: def.shortCode }, { inlineNumbers: true });
    if (passages.length === 0) continue;
    chapters.push({
      chapterNumber: ch,
      title: `Khanda ${ch}`,
      transliteratedTitle: `Khaṇḍaḥ ${ch}`,
      sanskritTitle: `खण्डः ${toIndicDigits(ch)}`,
      passages,
    });
  }
  if (chapters.length === 0) {
    chapters.push({
      chapterNumber: 1,
      title: 'Khadira Grihyasutra',
      transliteratedTitle: 'Khādiragṛhyasūtram',
      sanskritTitle: 'खादिरगृह्यसूत्रम्',
      passages: extractSutraLines(raw, { chapterNumber: 1, shortCode: def.shortCode }),
    });
  }
  return { sections: [], chapters };
}

function parseApastambaGrihya(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const patBlocks = splitByMediaWikiHeadings(raw, /^=='''\s*([^=\n']+?)\s*'''==$/gm);
  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (let pi = 0; pi < patBlocks.length; pi++) {
    const pNum = pi + 1;
    sections.push({
      sectionNumber: pNum,
      sectionType: 'Part',
      title: `Patala ${pNum}`,
      sanskritTitle: `पटलः ${toIndicDigits(pNum)}`,
      order: pNum,
    });
    const khBlocks = splitByMediaWikiHeadings(patBlocks[pi].body, /^===\s*([^=\n]+?)\s*===$/gm);
    for (let ki = 0; ki < khBlocks.length; ki++) {
      gCh += 1;
      const lc = ki + 1;
      const body = khBlocks[ki].body.replace(/इति\s+[^।॥\n]*पटलः/g, '');
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: pNum,
        localChapterNumber: lc,
        title: `Patala ${pNum} — Khanda ${gCh}`,
        transliteratedTitle: `Paṭalaḥ ${pNum} — Khaṇḍaḥ ${gCh}`,
        sanskritTitle: `पटलः ${toIndicDigits(pNum)} — ${khBlocks[ki].heading}`,
        passages: extractSutraLines(body, { chapterNumber: gCh, sectionNumber: pNum, localChapterNumber: lc, shortCode: def.shortCode }),
      });
    }
  }
  return { sections, chapters };
}

function parseApastambaDharma(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const firstTenEnd = raw.indexOf('इति दशमः पटलः');
  // Prasna 1 ends shortly after 10th Patala -> look for "यच्चान्यत्परिचक्षते" (end of Prasna 1, Patala 11)
  const p1EndMarker = raw.indexOf('यच्चान्यत्परिचक्षते', firstTenEnd);
  const p2Start = p1EndMarker > 0 ? raw.indexOf('\n', p1EndMarker) + 1 : Math.floor(raw.length / 2);

  const prasnas = [
    { num: 1, title: 'Prasna I (प्रथमः प्रश्नः)', sa: 'प्रथमः प्रश्नः', text: raw.slice(0, p2Start) },
    { num: 2, title: 'Prasna II (द्वितीयः प्रश्नः)', sa: 'द्वितीयः प्रश्नः', text: raw.slice(p2Start) },
  ];
  const sections = prasnas.map((p) => ({ sectionNumber: p.num, sectionType: 'Part', title: p.title, sanskritTitle: p.sa, order: p.num }));
  const chapters = [];
  let gCh = 0;

  for (const pr of prasnas) {
    const colRe = /^[^\n]*इति\s+[^\n]*पटलः[^\n]*$/gm;
    const cols = [...pr.text.matchAll(colRe)];
    const slices = [];
    let cursor = 0;
    for (const c of cols) {
      const s = pr.text.slice(cursor, c.index).trim();
      cursor = c.index + c[0].length;
      if ((s.match(/[\u0900-\u097F]/g) || []).length >= 30) slices.push(s);
    }
    if ((pr.text.slice(cursor).match(/[\u0900-\u097F]/g) || []).length >= 30) {
      slices.push(pr.text.slice(cursor).trim());
    }
    for (let i = 0; i < slices.length; i++) {
      gCh += 1;
      const lc = i + 1;
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: pr.num,
        localChapterNumber: lc,
        title: `Prasna ${pr.num} — Patala ${lc}`,
        transliteratedTitle: `Praśnaḥ ${pr.num} — Paṭalaḥ ${lc}`,
        sanskritTitle: `प्रश्नः ${toIndicDigits(pr.num)} — पटलः ${toIndicDigits(lc)}`,
        passages: extractSutraLines(slices[i], { chapterNumber: gCh, sectionNumber: pr.num, localChapterNumber: lc, shortCode: def.shortCode }, { inlineNumbers: true }),
      });
    }
  }
  return { sections, chapters };
}

function parseGautamaDharma(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const lines = raw.split('\n');
  const buckets = new Map();
  let lastKey = null;
  for (const line of lines) {
    const m = line.match(/^\s*([०-९]+,[०-९]+)\./);
    if (m) lastKey = indicDigitsToAscii(m[1]);
    if (!lastKey) continue;
    if (!buckets.has(lastKey)) buckets.set(lastKey, []);
    buckets.get(lastKey).push(line);
  }

  const orderedKeys = [...buckets.keys()];
  const chapters = orderedKeys.map((k, idx) => {
    const ch = idx + 1;
    const text = buckets.get(k).join('\n');
    return {
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: `अध्यायः ${toIndicDigits(ch)}`,
      passages: extractSutraLines(text, { chapterNumber: ch, shortCode: def.shortCode }, { prefixLineRe: /^[०-९]+,[०-९]+\.[०-९]+/ }),
    };
  });
  return { sections: [], chapters };
}

function parseBaudhayanaDharma(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const byPrasna = new Map();
  let curPr = null;
  let curAdh = null;
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([०-९]+)।([०-९]+)।/);
    if (m) {
      curPr = parseInt(indicDigitsToAscii(m[1]), 10);
      curAdh = parseInt(indicDigitsToAscii(m[2]), 10);
    }
    if (!curPr || !curAdh) continue;
    if (!byPrasna.has(curPr)) byPrasna.set(curPr, new Map());
    const aMap = byPrasna.get(curPr);
    if (!aMap.has(curAdh)) aMap.set(curAdh, []);
    aMap.get(curAdh).push(line);
  }

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (const pNum of [...byPrasna.keys()].sort((a, b) => a - b)) {
    sections.push({
      sectionNumber: pNum,
      sectionType: 'Part',
      title: `Prasna ${pNum}`,
      sanskritTitle: `प्रश्नः ${toIndicDigits(pNum)}`,
      order: pNum,
    });
    const aMap = byPrasna.get(pNum);
    for (const lc of [...aMap.keys()].sort((a, b) => a - b)) {
      gCh += 1;
      const text = aMap.get(lc).join('\n');
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: pNum,
        localChapterNumber: lc,
        title: `Prasna ${pNum} — Adhyaya ${lc}`,
        transliteratedTitle: `Praśnaḥ ${pNum} — Adhyāyaḥ ${lc}`,
        sanskritTitle: `प्रश्नः ${toIndicDigits(pNum)} — अध्यायः ${toIndicDigits(lc)}`,
        passages: extractSutraLines(text, { chapterNumber: gCh, sectionNumber: pNum, localChapterNumber: lc, shortCode: def.shortCode }, { prefixLineRe: /^[०-९]+।[०-९]+।[०-९]+/ }),
      });
    }
  }
  return { sections, chapters };
}

function parseVasishthaDharma(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const colRe = /^[^\n]*इति\s+वासिष्ठधर्मशास्त्र[^\n]*$/gm;
  const cols = [...raw.matchAll(colRe)];
  const chapters = [];
  let cursor = 0;
  for (let i = 0; i < cols.length; i++) {
    const ch = i + 1;
    const slice = raw.slice(cursor, cols[i].index);
    cursor = cols[i].index + cols[i][0].length;
    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: `अध्यायः ${toIndicDigits(ch)}`,
      passages: extractSutraLines(slice, { chapterNumber: ch, shortCode: def.shortCode }, { inlineNumbers: true }),
    });
  }
  return { sections: [], chapters };
}

function parseBaudhayanaSulba(saCache, def) {
  const blocks = splitByMediaWikiHeadings(uniquePages(saCache.pages)[0].wikitext);
  const chapters = blocks.map((b, i) => {
    const ch = i + 1;
    return {
      chapterNumber: ch,
      title: `Section ${ch - 1} (${b.heading})`,
      transliteratedTitle: `Paricchedaḥ ${ch}`,
      sanskritTitle: `परिच्छेदः ${b.heading}`,
      passages: extractSutraLines(b.body, { chapterNumber: ch, shortCode: def.shortCode }),
    };
  });
  return { sections: [], chapters };
}

function parseApastambaSulba(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const buckets = new Map();
  let lastCh = 1;
  for (const line of raw.split('\n')) {
    const m = line.match(/॥\s*([०-९]+)\./);
    if (m) lastCh = parseInt(indicDigitsToAscii(m[1]), 10);
    if (!buckets.has(lastCh)) buckets.set(lastCh, []);
    buckets.get(lastCh).push(line);
  }
  const chapters = [...buckets.keys()].sort((a, b) => a - b).map((ch) => ({
    chapterNumber: ch,
    title: `Chapter ${ch}`,
    transliteratedTitle: `Adhyāyaḥ ${ch}`,
    sanskritTitle: `अध्यायः ${toIndicDigits(ch)}`,
    passages: extractSutraLines(buckets.get(ch).join('\n'), { chapterNumber: ch, shortCode: def.shortCode }),
  }));
  return { sections: [], chapters };
}

function parseKatyayanaSulba(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext))
    .replace(/इति\s+कात्यायनशुल्बसूत्रम्[^\n]*/g, '');
  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Katyayana Sulbasutra',
      transliteratedTitle: 'Kātyāyanaśulbasūtram',
      sanskritTitle: 'कात्यायनशुल्बसूत्रम्',
      passages: extractSutraLines(raw, { chapterNumber: 1, shortCode: def.shortCode }),
    }],
  };
}

function parseVedangaJyotisha(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const blocks = splitByMediaWikiHeadings(raw).filter((b) => !/इमानि अपि/.test(b.heading));
  const chapters = blocks.map((b, i) => {
    const ch = i + 1;
    const isArca = /आर्च/.test(b.heading);
    const title = isArca ? 'Arcajyotisham (Rigveda Recension)' : 'Yajushajyotisham (Yajurveda Recension)';
    const tr = isArca ? 'Ārcajyotiṣam' : 'Yājuṣajyotiṣam';
    return {
      chapterNumber: ch,
      title,
      transliteratedTitle: tr,
      sanskritTitle: b.heading,
      passages: extractUpavedaUnits(b.body, { chapterNumber: ch, shortCode: def.shortCode }, { mode: 'shloka' }),
    };
  });
  return { sections: [], chapters };
}

const PARSERS = {
  paniniya_shiksha: parsePaniniyaShiksha,
  yajnavalkya_shiksha: parseYajnavalkyaShiksha,
  naradiya_shiksha: parseNaradiyaShiksha,
  rgveda_pratishakhya: parseRgvedaPratishakhya,
  pingala_chandahshastra: parsePingala,
  panini_ashtadhyayi: parsePaniniAshtadhyayi,
  yaska_nirukta: parseYaskaNirukta,
  ashvalayana_grihyasutra: (sc, d) => parseSimpleSubpages(sc, d, { titlePrefix: 'Adhyaya', saPrefix: 'अध्यायः', orderedTitles: d.saTitles }),
  sankhayana_grihyasutra: parseSankhayana,
  paraskara_grihyasutra: parseParaskara,
  gobhila_grihyasutra: (sc, d) => parseSimpleSubpages(sc, d, { titlePrefix: 'Prapathaka', saPrefix: 'प्रपाठकः', orderedTitles: d.saTitles, inlineNumbers: true }),
  khadira_grihyasutra: parseKhadira,
  apastamba_grihyasutra: parseApastambaGrihya,
  apastamba_dharmasutra: parseApastambaDharma,
  gautama_dharmasutra: parseGautamaDharma,
  baudhayana_dharmasutra: parseBaudhayanaDharma,
  vasishtha_dharmasutra: parseVasishthaDharma,
  baudhayana_sulbasutra: parseBaudhayanaSulba,
  apastamba_sulbasutra: parseApastambaSulba,
  katyayana_sulbasutra: parseKatyayanaSulba,
  vedanga_jyotisha: parseVedangaJyotisha,
};

function parseSanskritVedangaTree(def, saCacheJson) {
  const fn = PARSERS[def.key];
  if (!fn) throw new Error(`No Vedanga parser registered for ${def.key}`);
  return fn(saCacheJson, def);
}

module.exports = {
  VEDANGA_CACHE_DIR,
  parseSanskritVedangaTree,
  extractSutraLines,
  uniquePages,
};
