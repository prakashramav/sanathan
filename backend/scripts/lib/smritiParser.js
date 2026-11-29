/**
 * smritiParser.js
 *
 * Modular Sanskrit parser for the Classical Smritis Corpus (21 Verified Non-Overlapping Treatises):
 *   1. Manusmriti (12 Adhyayas)
 *   2. Yajnavalkya Smriti (3 Adhyayas / 44 Prakaranas)
 *   3. Parashara Smriti (12 Adhyayas)
 *   4. Narada Smriti (2 Sections: Matrikas + Vyavaharapadani -> 22 Chapters)
 *   5. Brihaspati Smriti (Vyavahara Code, 29 Topical Chapters sorted by 1,N ref)
 *   6. Vishnu Smriti (100 Adhyayas following canonical root TOC order)
 *   7. Katyayana Smriti Saroddhara (Topical headings)
 *   8. Katyayana Samhita (Karmapradipa Khandas)
 *   9. Apastamba Samhita (10 Adhyayas)
 *  10. Sankha Samhita (18 Adhyayas)
 *  11. Daksha Smriti (7 Adhyayas)
 *  12. Satatapa Samhita (6 Adhyayas)
 *  13. Vedavyasa Smriti (4 Adhyayas)
 *  14. Brihaspati Samhita (Dana Dharma, 1 Chapter)
 *  15. Yama Smriti (1 Chapter)
 *  16. Brihadyama Smriti (5 Adhyayas)
 *  17. Laghuyama Smriti (1 Chapter)
 *  18. Devala Smriti (1 Chapter)
 *  19. Vishvamitra Smriti (8 Adhyayas)
 *  20. Kashyapa Smriti (Prose Dharma, 1 Chapter)
 *  21. Pulastya Smriti (1 Chapter)
 */
'use strict';

const path = require('path');
const { indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const {
  normTitleKey,
  stripHeaderTemplate,
  cleanWikitextForSanskrit,
  buildValidatedShloka,
} = require('./puranaParser');
const {
  toIndicDigits,
  stripTailSourcesSection,
  splitByMediaWikiHeadings,
  extractUpavedaUnits,
} = require('./upavedaParser');
const { uniquePages } = require('./vedangaParser');

const SMRITI_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/smritis');

const ORDINAL_SA = [
  '', 'प्रथमः', 'द्वितीयः', 'तृतीयः', 'चतुर्थः', 'पञ्चमः', 'षष्ठः',
  'सप्तमः', 'अष्टमः', 'नवमः', 'दशमः', 'एकादशः', 'द्वादशः',
  'त्रयोदशः', 'चतुर्दशः', 'पञ्चदशः', 'षोडशः', 'सप्तदशः', 'अष्टादशः',
];

function decodeHtmlEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#160;/g, ' ');
}

/**
 * Extracts verses from HTML <table><tr><td><p> blocks, <poem> numeric-couplets, or । / ।। delimited shlokas.
 */
function extractSmritiPassages(rawWikitext, meta, passageType = 'Shloka') {
  const src = decodeHtmlEntities(stripTailSourcesSection(stripHeaderTemplate(rawWikitext)))
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:वर्गः|Category|File|चित्रम्):[^\]]*\]\]/gi, '')
    .replace(/^[ \t]*(?:ॐ\s*तत्सद्ब्रह्मणे\s*नमः|श्रीगणेशाय\s*नमः|तत्सद्ब्रह्मणे\s*नमः)[^\n]*$/gim, '')
    .replace(/^[ \t]*(?:अथ\s+)?[^\n]{1,35}(?:स्मृतिः|संहिता)\s*[।.]?\s*$/gim, '')
    .replace(/^[ \t]*(?:अथ\s+)?[^\n]{0,40}(?:प्रारभ्यते|प्रारम्भः|वर्णनम्)[^\n]*$/gim, '')
    .replace(/^[ \t]*इति\s+[^\n]*(?:अध्यायः|प्रकरणम्|स्मृतिः|संहिता|कर्म्मविपाके|धर्मशास्त्रे|धर्म्मशास्त्रे|खण्डः|प्रपाठकः|समाप्ता|समाप्तम्)[^\n]*$/gim, '');

  const out = [];
  let seq = 0;

  const pushRaw = (candidate) => {
    const clean = cleanWikitextForSanskrit(candidate)
      .replace(/\{[^}]+\}/g, '')
      .replace(/^[*\s#;:.,'"=-]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if ((clean.match(/[\u0900-\u097F]/g) || []).length < 8) return;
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
  };

  // Strategy 1: HTML <tr> table-row verses (Manu, Yajnavalkya, Parashara, Narada, parts of Brihaspati)
  if (/<tr\b/i.test(src)) {
    const rows = src.split(/<tr\b[^>]*>/i).slice(1);
    for (const row of rows) {
      const cell = row
        .replace(/<\/(?:tr|td|table|p)>/gi, ' ')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/।\s*।/g, '॥');
      pushRaw(cell);
    }
    if (out.length > 0) return out;
  }

  // Strategy 2: Normalize ।। / ॥ endings or trailing bare-number couplets
  const text = src
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:poem|center|big|small|div|span|p|font|b|i|u|strong|em)[^>]*>/gi, '\n')
    .replace(/^==+[^=\n]+==+$/gm, '')
    .replace(/^[:;]+/gm, '')
    .replace(/\|\|/g, '॥')
    .replace(/।\s*।/g, '॥')
    .replace(/।।/g, '॥');

  // Count how many explicit ॥ <num> ॥ endings vs bare-number line endings exist
  const doubleDandaEnds = (text.match(/॥\s*[०-९\d,.\-]+\s*॥|॥\s*$/gm) || []).length;
  if (doubleDandaEnds >= 3) {
    // Use extractUpavedaUnits-compatible splitting preserving full verses cleanly
    const mode = passageType === 'Sutra' ? 'prose' : 'shloka';
    const units = extractUpavedaUnits(text, meta, { mode });
    if (units.length > 0) {
      for (const u of units) u.passageType = passageType;
      return units;
    }
  }

  // Strategy 3: Bare number at end of verse couplet (e.g. Yama, Brihadyama, Laghuyama, Vishvamitra, Pulastya)
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  let buf = [];
  for (const line of lines) {
    const cleanLine = cleanWikitextForSanskrit(line).trim();
    if (!cleanLine || (cleanLine.match(/[\u0900-\u097F]/g) || []).length < 3) continue;
    buf.push(cleanLine);
    if (/(?:॥|[०-९\d]+\s*$|।\s*[०-९\d]+\s*$)/.test(cleanLine) && buf.join(' ').length >= 20) {
      const joined = buf.join(' ').replace(/\s+([०-९\d]+)\s*$/, (_, n) => ` ॥ ${n} ॥`);
      pushRaw(joined);
      buf = [];
    }
  }
  if (buf.length > 0) {
    const joined = buf.join(' ').trim();
    if ((joined.match(/[\u0900-\u097F]/g) || []).length >= 8) {
      pushRaw(joined);
    }
  }

  if (out.length === 0) {
    const fallbackUnits = extractUpavedaUnits(text, meta, { mode: 'shloka' });
    for (const u of fallbackUnits) u.passageType = passageType;
    return fallbackUnits;
  }
  return out;
}

function extractRootLinks(wikitext, prefix) {
  const links = [];
  const seen = new Set();
  for (const m of String(wikitext || '').matchAll(/\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g)) {
    let target = m[1].trim().replace(/_/g, ' ');
    if (/^(?:वर्गः|Category|File|चित्रम्|\.\.\/)/i.test(target)) continue;
    if (target.startsWith('/')) {
      target = `${prefix}${target}`;
    } else if (!target.includes('/') && prefix && target !== prefix) {
      target = `${prefix}/${target}`;
    }
    const key = normTitleKey(target);
    if (key === normTitleKey(prefix) || seen.has(key)) continue;
    seen.add(key);
    links.push(target);
  }
  return links;
}

function buildPageMap(saCache) {
  const map = new Map();
  for (const p of saCache.pages || []) {
    if (!p || /^#(?:redirect|पुनर्निदेशन)/i.test((p.wikitext || '').trim())) continue;
    map.set(normTitleKey(p.title), p);
    if (p.resolvedTitle) map.set(normTitleKey(p.resolvedTitle), p);
  }
  return map;
}

// ── 1 & 3. MANU (12) & PARASHARA (12) ─────────────────────────────────────────
function parseOrdinalChapterRoot(saCache, def, expectedCount) {
  const pageMap = buildPageMap(saCache);
  const root = pageMap.get(normTitleKey(def.saPrefix));
  const links = root ? extractRootLinks(root.wikitext, def.saPrefix) : [];
  const chapters = [];
  const ordered = links.length >= expectedCount ? links.slice(0, expectedCount) : [];

  if (ordered.length === 0) {
    throw new Error(`[${def.key}] Could not extract ${expectedCount} chapter links from root ${def.saPrefix}`);
  }

  ordered.forEach((title, idx) => {
    const ch = idx + 1;
    const page = pageMap.get(normTitleKey(title));
    if (!page) throw new Error(`[${def.key}] Missing chapter page: ${title}`);
    const leaf = title.split('/').pop();
    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: leaf,
      passages: extractSmritiPassages(page.wikitext, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka'),
    });
  });
  return { sections: [], chapters };
}

// ── 2. YAJNAVALKYA SMRITI (3 Adhyayas / Kandas -> 44 Prakaranas) ──────────────
function parseYajnavalkyaSmriti(saCache, def) {
  const pageMap = buildPageMap(saCache);
  const kandas = [
    { num: 1, title: 'Achara Adhyaya', sa: 'आचाराध्यायः', desc: 'Rules of Right Conduct, Samskaras, Ashrama Duties & Rajadharma.' },
    { num: 2, title: 'Vyavahara Adhyaya', sa: 'व्यवहाराध्यायः', desc: 'Judicial Procedure, Contracts, Property, Inheritance & Criminal Law.' },
    { num: 3, title: 'Prayaschitta Adhyaya', sa: 'प्रायश्चित्ताध्यायः', desc: 'Impurity, Apaddharma, Vanaprastha, Yati Dharma (Yoga) & Atonement.' },
  ];

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (const k of kandas) {
    sections.push({
      sectionNumber: k.num,
      title: `Adhyaya ${k.num} — ${k.title}`,
      sanskritTitle: k.sa,
      description: k.desc,
    });

    const subRootTitle = `${def.saPrefix}/${k.sa}`;
    const subRoot = pageMap.get(normTitleKey(subRootTitle));
    if (!subRoot) throw new Error(`[yajnavalkya_smriti] Missing Adhyaya index: ${subRootTitle}`);

    const seenLocal = new Set();
    const prakaranas = [];
    for (const m of (subRoot.wikitext || '').matchAll(/\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g)) {
      let target = m[1].trim().replace(/_/g, ' ');
      if (/^(?:वर्गः|Category|\.\.\/$)/i.test(target) || target === def.saPrefix) continue;
      if (target.startsWith('../')) {
        // e.g. ../आचाराध्यायः/उपोद्घातप्रकरणम् -> याज्ञवल्क्यस्मृतिः/आचाराध्यायः/उपोद्घातप्रकरणम्
        target = `${def.saPrefix}/${target.replace(/^\.\.\//, '')}`;
      } else if (target.startsWith('/')) {
        target = `${subRootTitle}${target}`;
      } else if (!target.includes('/')) {
        target = `${subRootTitle}/${target}`;
      }
      // Match page in cache (note राजधर्मप्रकरणम् lives under आचाराध्यायः in Achara index, also linked in Vyavahara header)
      const pKey = normTitleKey(target);
      if (pageMap.has(pKey) && !seenLocal.has(pKey)) {
        // Skip duplicate Rajadharma link if already added under Achara
        if (k.num === 2 && target.endsWith('राजधर्मप्रकरणम्')) continue;
        seenLocal.add(pKey);
        prakaranas.push(pageMap.get(pKey));
      }
    }

    let localCh = 0;
    for (const page of prakaranas) {
      const passagesPreview = extractSmritiPassages(page.wikitext, {
        chapterNumber: gCh + 1,
        sectionNumber: k.num,
        localChapterNumber: localCh + 1,
        shortCode: def.shortCode,
      }, 'Shloka');
      if (passagesPreview.length === 0) continue;
      gCh += 1;
      localCh += 1;
      // Rebuild with finalized gCh/localCh
      const passages = extractSmritiPassages(page.wikitext, {
        chapterNumber: gCh,
        sectionNumber: k.num,
        localChapterNumber: localCh,
        shortCode: def.shortCode,
      }, 'Shloka');
      const leaf = page.title.split('/').pop();
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: k.num,
        localChapterNumber: localCh,
        title: `${k.title.split(' ')[0]} ${localCh} — ${leaf}`,
        transliteratedTitle: leaf,
        sanskritTitle: leaf,
        passages,
      });
    }
  }
  return { sections, chapters };
}

// ── 4. NARADA SMRITI (Matrikas 3 + Vyavaharapadani 19 = 22 Chapters) ──────────
function parseNaradaSmriti(saCache, def) {
  const pageMap = buildPageMap(saCache);
  const subParts = [
    { num: 1, sa: 'मातृकाः', en: 'Part I — Matrikas (Introductory Judicial Principles)' },
    { num: 2, sa: 'व्यवहारपदानि', en: 'Part II — Vyavaharapadani (Titles of Law)' },
  ];

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (const sp of subParts) {
    sections.push({
      sectionNumber: sp.num,
      title: sp.en,
      sanskritTitle: sp.sa,
      description: `Narada Smriti ${sp.en}`,
    });
    const subRootTitle = `${def.saPrefix}/${sp.sa}`;
    const subRoot = pageMap.get(normTitleKey(subRootTitle));
    if (!subRoot) throw new Error(`[narada_smriti] Missing section index: ${subRootTitle}`);

    const rawText = stripHeaderTemplate(subRoot.wikitext);
    const links = extractRootLinks(rawText, subRootTitle);
    let localCh = 0;
    for (const target of links) {
      const page = pageMap.get(normTitleKey(target));
      if (!page) continue;
      const testP = extractSmritiPassages(page.wikitext, { chapterNumber: gCh + 1, shortCode: def.shortCode }, 'Shloka');
      if (testP.length === 0) continue;
      gCh += 1;
      localCh += 1;
      const leaf = page.title.split('/').pop();
      chapters.push({
        chapterNumber: gCh,
        sectionNumber: sp.num,
        localChapterNumber: localCh,
        title: `${sp.num === 1 ? 'Matrika' : 'Title'} ${localCh} — ${leaf}`,
        transliteratedTitle: leaf,
        sanskritTitle: leaf,
        passages: extractSmritiPassages(page.wikitext, {
          chapterNumber: gCh,
          sectionNumber: sp.num,
          localChapterNumber: localCh,
          shortCode: def.shortCode,
        }, 'Shloka'),
      });
    }
  }
  return { sections, chapters };
}

// ── 5. BRIHASPATI SMRITI VYAVAHARA (29 Topical Chapters ordered by 1,N ref) ───
function parseBrihaspatiSmriti(saCache, def) {
  const pages = uniquePages(saCache.pages);
  const items = pages
    .map((p) => {
      const m = (p.wikitext || '').match(/([०-९\d]+)\s*,\s*([०-९\d]+)\./);
      const secNo = m ? parseInt(indicDigitsToAscii(m[2]), 10) : 999;
      return { secNo, page: p };
    })
    .sort((a, b) => a.secNo - b.secNo);

  const chapters = [];
  items.forEach((item, idx) => {
    const ch = idx + 1;
    const leaf = item.page.title.split('/').pop().replace(/^-+/, '') || 'व्यवहारक्रमः';
    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch} — ${leaf}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: leaf,
      passages: extractSmritiPassages(item.page.wikitext, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka'),
    });
  });
  return { sections: [], chapters };
}

// ── 6. VISHNU SMRITI (100 Adhyayas following canonical TOC order) ─────────────
function parseVishnuSmriti(saCache, def) {
  const pageMap = buildPageMap(saCache);
  const root = pageMap.get(normTitleKey(def.saPrefix));
  if (!root) throw new Error('[vishnu_smriti] Missing root page');
  const links = extractRootLinks(root.wikitext, def.saPrefix);
  const chapters = [];

  links.forEach((target, idx) => {
    const ch = idx + 1;
    const page = pageMap.get(normTitleKey(target));
    if (!page) throw new Error(`[vishnu_smriti] Missing chapter page #${ch}: ${target}`);
    const leaf = page.title.split('/').pop();
    const passages = extractSmritiPassages(page.wikitext, { chapterNumber: ch, shortCode: def.shortCode }, 'Sutra');
    if (passages.length === 0) throw new Error(`[vishnu_smriti] Empty chapter #${ch}: ${target}`);
    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: leaf,
      passages,
    });
  });
  return { sections: [], chapters };
}

// ── 7. KATYAYANA SMRITI SARODDHARA (Topical ==heading== chapters) ───────────────
function parseKatyayanaSmriti(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(saCache.pages[0].wikitext))
    .replace(/===\s*कात्यायनस्मृतिसारोद्धारः\s*===/g, '');
  const blocks = splitByMediaWikiHeadings(raw);
  const chapters = [];
  for (const b of blocks) {
    const ps = extractSmritiPassages(b.body, { chapterNumber: chapters.length + 1, shortCode: def.shortCode }, 'Shloka');
    if (ps.length === 0) continue;
    const ch = chapters.length + 1;
    chapters.push({
      chapterNumber: ch,
      title: `Topic ${ch} — ${b.heading}`,
      transliteratedTitle: b.heading,
      sanskritTitle: b.heading,
      passages: extractSmritiPassages(b.body, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka'),
    });
  }
  return { sections: [], chapters };
}

// ── 8. KATYAYANA SAMHITA (All 29 Karmapradipa Khandas) ─────────────────────────
function parseKatyayanaSamhita(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(saCache.pages[0].wikitext))
    .replace(/<\/?poem>/gi, '')
    .replace(/^[ \t]*कात्यायनसंहिता\s*।\s*/m, '');

  // Match all 29 opening markers: "प्रथमोऽध्यायः ।" plus "द्वितीयः खण्डः ।" .. "एकोनत्रिंशः खण्डः ।"
  const openRe = /(?:^|\n)[ \t]*(?:प्रथमोऽध्यायः|(?:द्वितीयः|तृतीयः|चतुर्थः|पञ्चमः|षष्ठः|सप्तमः|अष्टमः|नवमः|दशमः|एकादशः|द्वादशः|त्रयोदशः|चतुर्द्दशः|पञ्चदशः|षोड़शः|सप्तदशः|अष्टादशः|एकोनविंशः|विंशः|एकविंशः|द्वाविंशः|त्रयोविंशः|चतुर्व्विंशः|पञ्चविंशः|षड़्‌विंशः|सप्तविंशः|अष्टाविंशः|एकोनत्रिंशः)\s+खण्डः)\s*।?/g;
  const opens = [...raw.matchAll(openRe)];

  const chapters = [];
  for (let i = 0; i < opens.length; i++) {
    const start = opens[i].index + opens[i][0].length;
    const end = i + 1 < opens.length ? opens[i + 1].index : raw.length;
    const body = raw
      .slice(start, end)
      .replace(/^[ \t]*इति\s+[^\n]*$/gm, '')
      .trim();
    const ch = chapters.length + 1;
    const passages = extractSmritiPassages(body, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka');
    if (passages.length === 0) continue;
    chapters.push({
      chapterNumber: ch,
      title: `Khanda ${ch}`,
      transliteratedTitle: `Khaṇḍaḥ ${ch}`,
      sanskritTitle: `खण्डः ${toIndicDigits(ch)}`,
      passages,
    });
  }
  return { sections: [], chapters };
}

// ── Split by exact closing colophons (e.g. Satatapa 6, Brihadyama 5) ──────────
function parseByClosingColophons(saCache, def, colophonPattern) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(saCache.pages[0].wikitext))
    .replace(/<\/?poem>/gi, '')
    .replace(/^[;:\s]*(?:शातातपसंहिता|बृहद्यमस्मृतिः|शातातपस्मृतिः[^\n]*)[^\n]*$/gm, '');
  const matches = [...raw.matchAll(colophonPattern)];
  const chapters = [];
  let cursor = 0;
  for (const m of matches) {
    const seg = raw.slice(cursor, m.index).replace(/^[ \t]*(?:प्रथमोऽध्यायः|[^\n]*प्रायश्चित्तवर्णनम्)[^\n]*$/gm, '').trim();
    cursor = m.index + m[0].length;
    const ch = chapters.length + 1;
    const ps = extractSmritiPassages(seg, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka');
    if (ps.length === 0) continue;
    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: `अध्यायः ${toIndicDigits(ch)}`,
      passages: ps,
    });
  }
  return { sections: [], chapters };
}

// ── Multi-Adhyaya Single-Page Splitter ────────────────────────────────────────
function parseSinglePageAdhyayas(saCache, def, adhyayaTitles, { inlineCouplets = false } = {}) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(saCache.pages[0].wikitext))
    .replace(/<\/?poem>/gi, '')
    .replace(/^[;:\s]*(?:दक्षस्मृतिः|आपस्तम्बसंहिता|शङ्खसंहिता|शातातपसंहिता|बृहद्यमस्मृतिः|विश्वामित्रस्मृतिः)[^\n]*$/gm, '');

  const chapters = [];
  if (/^==[^=\n]+==/m.test(raw)) {
    const blocks = splitByMediaWikiHeadings(raw).filter((b) => !/स्रोतः|बाह्य/.test(b.heading));
    for (const b of blocks) {
      const ps = extractSmritiPassages(b.body, { chapterNumber: chapters.length + 1, shortCode: def.shortCode }, 'Shloka');
      if (ps.length === 0) continue;
      const ch = chapters.length + 1;
      chapters.push({
        chapterNumber: ch,
        title: `Adhyaya ${ch}`,
        transliteratedTitle: `Adhyāyaḥ ${ch}`,
        sanskritTitle: b.heading || `अध्यायः ${toIndicDigits(ch)}`,
        passages: extractSmritiPassages(b.body, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka'),
      });
    }
    if (chapters.length > 0) return { sections: [], chapters };
  }

  // Locate each chapter boundary robustly using closing colophons or explicit ordinal markers
  const alt = adhyayaTitles.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const markRe = new RegExp(`(?:^|\\n)[^\\n]{0,45}(?:${alt})[^\\n]*`, 'g');
  const allMarks = [...raw.matchAll(markRe)];
  // Group adjacent/duplicate occurrences (< 150 chars apart belong to same header/colophon; pick opening)
  const marks = [];
  for (const m of allMarks) {
    // Ignore "इति ..." closing lines when searching openings, UNLESS only closing lines exist
    if (/^\s*इति\b/.test(m[0])) continue;
    marks.push(m);
  }

  const slices = [];
  if (marks.length > 0) {
    for (let i = 0; i < marks.length; i++) {
      const start = marks[i].index;
      const end = i + 1 < marks.length ? marks[i + 1].index : raw.length;
      slices.push({ header: marks[i][0].trim(), body: raw.slice(start + marks[i][0].length, end) });
    }
  } else {
    slices.push({ header: def.sanskritTitle, body: raw });
  }

  for (const sl of slices) {
    const body = inlineCouplets ? sl.body : sl.body;
    const testPs = extractSmritiPassages(body, { chapterNumber: chapters.length + 1, shortCode: def.shortCode }, 'Shloka');
    if (testPs.length === 0) continue;
    const ch = chapters.length + 1;
    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāyaḥ ${ch}`,
      sanskritTitle: `अध्यायः ${toIndicDigits(ch)}`,
      passages: extractSmritiPassages(body, { chapterNumber: ch, shortCode: def.shortCode }, 'Shloka'),
    });
  }
  return { sections: [], chapters };
}

// ── Single-Chapter Metrical & Prose Smritis ───────────────────────────────────
function parseSingleChapterSmriti(saCache, def, passageType = 'Shloka') {
  let raw = stripTailSourcesSection(stripHeaderTemplate(saCache.pages[0].wikitext))
    .replace(/==\s*वाह्यसूत्राणि\s*==[\s\S]*$/i, '')
    .replace(/==\s*बाह्यसूत्राणि\s*==[\s\S]*$/i, '');

  if (passageType === 'Prose') {
    const clean = cleanWikitextForSanskrit(raw).replace(/\s+/g, ' ').trim();
    const sents = clean.split(/(?<=[।॥])\s+/).filter((s) => (s.match(/[\u0900-\u097F]/g) || []).length >= 5);
    const units = [];
    for (let i = 0; i < sents.length; i += 3) {
      units.push(sents.slice(i, i + 3).join(' ').trim());
    }
    const passages = [];
    let seq = 0;
    for (const u of units) {
      seq += 1;
      const doc = buildValidatedShloka({ raw: u, chapterNumber: 1, passageNumber: seq, shortCode: def.shortCode });
      if (doc) {
        doc.passageType = 'Prose';
        passages.push(doc);
      } else {
        seq -= 1;
      }
    }
    return {
      sections: [],
      chapters: [{
        chapterNumber: 1,
        title: `${def.title} (Complete Text)`,
        transliteratedTitle: def.transliteratedTitle,
        sanskritTitle: def.sanskritTitle,
        passages,
      }],
    };
  }

  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: `${def.title} (Complete Text)`,
      transliteratedTitle: def.transliteratedTitle,
      sanskritTitle: def.sanskritTitle,
      passages: extractSmritiPassages(raw, { chapterNumber: 1, shortCode: def.shortCode }, passageType),
    }],
  };
}

const ADHYAYA_1_18 = [
  'प्रथमाऽध्यायः', 'प्रथमोऽध्यायः', 'द्वितीयोऽध्यायः', 'तृतीयोऽध्यायः', 'चतुर्थोऽध्यायः',
  'पञ्चमोऽध्यायः', 'षष्ठोऽध्यायः', 'सप्तमोऽध्यायः', 'अष्टमोऽध्यायः', 'नवमोऽध्यायः',
  'दशमोऽध्यायः', 'एकादशोऽध्यायः', 'द्वादशोऽध्यायः', 'त्रयोदशोऽध्यायः', 'चतुर्दशोऽध्यायः',
  'पञ्चदशोऽध्यायः', 'षोडशोऽध्यायः', 'सप्तदशोऽध्यायः', 'अष्टादशोऽध्यायः',
];

const PARSERS = {
  manu_smriti: (c, d) => parseOrdinalChapterRoot(c, d, 12),
  yajnavalkya_smriti: parseYajnavalkyaSmriti,
  parashara_smriti: (c, d) => parseOrdinalChapterRoot(c, d, 12),
  narada_smriti: parseNaradaSmriti,
  brihaspati_smriti: parseBrihaspatiSmriti,
  vishnu_smriti: parseVishnuSmriti,
  katyayana_smriti: parseKatyayanaSmriti,
  katyayana_samhita: parseKatyayanaSamhita,
  apastamba_samhita: (c, d) => parseSinglePageAdhyayas(c, d, ADHYAYA_1_18.slice(0, 11)),
  sankha_samhita: (c, d) => parseSinglePageAdhyayas(c, d, ADHYAYA_1_18),
  daksha_smriti: (c, d) => parseSinglePageAdhyayas(c, d, ADHYAYA_1_18.slice(0, 8)),
  satatapa_samhita: (c, d) => parseByClosingColophons(c, d, /इति\s+शातातप[ौी]ये\s+कर्म्मविपाके[^\n]*/g),
  vedavyasa_smriti: (c, d) => parseSinglePageAdhyayas(c, d, ADHYAYA_1_18.slice(0, 5)),
  brihaspati_samhita: (c, d) => parseSingleChapterSmriti(c, d, 'Shloka'),
  yama_smriti: (c, d) => parseSingleChapterSmriti(c, d, 'Shloka'),
  brihadyama_smriti: (c, d) => parseByClosingColophons(c, d, /इति\s+श्रीयाम्ये\s+धर्मशास्त्रे[^\n]*/g),
  laghuyama_smriti: (c, d) => parseSingleChapterSmriti(c, d, 'Shloka'),
  devala_smriti: (c, d) => parseSingleChapterSmriti(c, d, 'Shloka'),
  vishvamitra_smriti: (c, d) => parseSinglePageAdhyayas(c, d, ADHYAYA_1_18.slice(0, 9)),
  kashyapa_smriti: (c, d) => parseSingleChapterSmriti(c, d, 'Prose'),
  pulastya_smriti: (c, d) => parseSingleChapterSmriti(c, d, 'Shloka'),
};

function parseSanskritSmritiTree(def, saCacheJson) {
  const fn = PARSERS[def.key];
  if (!fn) throw new Error(`No Smriti parser registered for ${def.key}`);
  return fn(saCacheJson, def);
}

module.exports = {
  SMRITI_CACHE_DIR,
  parseSanskritSmritiTree,
};
