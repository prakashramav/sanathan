/**
 * darshanaParser.js
 *
 * Modular parser for the Sad-Darsana Classical Corpus (11 Canonical Sanskrit Treatises):
 *   1. Nyaya Sutras (Gautama — 5 Adhyayas / 10 Ahnikas)
 *   2. Vaisheshika Sutras (Kanada — 10 Adhyayas / 20 Ahnikas)
 *   3. Sankhya Sutras (Kapila — 6 Adhyayas)
 *   4. Sankhya Karika (Isvarakrsna — 72 Metrical Karikas)
 *   5. Yoga Sutras of Patanjali (Patanjali — 4 Padas)
 *   6. Purva Mimamsa Sutras (Jaimini — 12 Adhyayas / 60 Padas)
 *   7. Brahma Sutras (Badarayana Vyasa — 4 Adhyayas / 16 Padas)
 *   8. Tarkasangraha (Annambhatta — Classical Primer)
 *   9. Arthasangraha (Laugakshi Bhaskara — 7 Topical Prakaranas)
 *  10. Vedantasara (Sadananda Yogindra — 227 Classical Prakaraṇa Units)
 *  11. Sarvadarshanasamgraha (Madhavacharya Vidyaranya — 16 Philosophical Schools)
 *
 * Reuses shared validation, transliteration, wikitext cleanup, and extraction helpers
 * cleanly from sanskritValidator, puranaParser, upavedaParser, and vedangaParser.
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
const { extractSutraLines, uniquePages } = require('./vedangaParser');

const DARSHANA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/darshanas');

const ORDINAL_EN = [
  '', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth',
  'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth',
];
const ORDINAL_SA = [
  '', 'प्रथमः', 'द्वितीयः', 'तृतीयः', 'चतुर्थः', 'पञ्चमः', 'षष्ठः',
  'सप्तमः', 'अष्टमः', 'नवमः', 'दशमः', 'एकादशः', 'द्वादशः',
];

function findPageBySuffix(pages, suffix) {
  const key = normTitleKey(suffix);
  return pages.find((p) => normTitleKey(p.title) === key || normTitleKey(p.resolvedTitle) === key);
}

function buildSutraPassagesFromLines(lines, meta, passageType = 'Sutra') {
  const out = [];
  let seq = 0;
  for (const rawLine of lines) {
    const clean = cleanWikitextForSanskrit(rawLine)
      .replace(/\{[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if ((clean.match(/[\u0900-\u097F]/g) || []).length < 3) continue;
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

// ── 1. NYAYA SUTRAS (5 Adhyayas x 2 Ahnikas = 10 Chapters) ──────────────────────
function parseNyayaSutras(saCache, def) {
  const pages = uniquePages(saCache.pages);
  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (let a = 1; a <= 5; a++) {
    const aInd = toIndicDigits(a);
    sections.push({
      sectionNumber: a,
      title: `Adhyaya ${a}`,
      sanskritTitle: `अध्यायः ${aInd}`,
      description: `Nyaya Sutra Adhyaya ${a} (2 Ahnikas).`,
    });

    if (a <= 2) {
      const pNames = ['प्रथमभागः', 'द्वितीयभागः'];
      for (let ah = 1; ah <= 2; ah++) {
        gCh += 1;
        const page = findPageBySuffix(pages, `न्यायसूत्राणि/अध्यायः ${aInd}/${pNames[ah - 1]}`);
        if (!page) throw new Error(`[nyaya_sutras] Missing page ${a}:${ah}`);
        const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
          .replace(/\{[^}]+\}/g, '')
          .replace(/(\t| )*(?:।।|॥)\s*([०-९\d]+)\s*(?:।।|॥)/g, (_, __, n) => ` ॥ ${toIndicDigits(n)} ॥`);
        const lines = raw.split(/<br\s*\/?>|\n/).map((l) => l.trim()).filter(Boolean);
        chapters.push({
          sectionNumber: a,
          localChapterNumber: ah,
          chapterNumber: gCh,
          title: `Adhyaya ${a}, Ahnika ${ah}`,
          transliteratedTitle: `Adhyāya ${a}, Āhnika ${ah}`,
          sanskritTitle: `${ORDINAL_SA[a]} अध्यायः, ${ORDINAL_SA[ah]} आह्निकः`,
          passages: buildSutraPassagesFromLines(lines, {
            chapterNumber: gCh,
            sectionNumber: a,
            localChapterNumber: ah,
            shortCode: def.shortCode,
          }, 'Sutra'),
        });
      }
    } else {
      const page = findPageBySuffix(pages, `न्यायसूत्राणि/अध्यायः ${aInd}`);
      if (!page) throw new Error(`[nyaya_sutras] Missing page ${a}`);
      const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
        .replace(/-\r?\n+/g, '')
        .replace(/;[ \t]*इति[^\n]*/g, '')
        .replace(/^[ \t]*इति\s+(?:प्रथम|द्वितीय)\s+आह्निक[^\n]*/gm, '');

      const ah2Split = raw.search(/^[^\n]*द्वितीय\s+आह्निकः/m);
      const chunks = ah2Split >= 0
        ? [raw.slice(0, ah2Split), raw.slice(ah2Split)]
        : [raw.slice(0, Math.floor(raw.length / 2)), raw.slice(Math.floor(raw.length / 2))];

      for (let ah = 1; ah <= 2; ah++) {
        gCh += 1;
        const body = chunks[ah - 1]
          .replace(/^[^\n]*आह्निकः[^\n]*/gm, '')
          .replace(/([^\n।॥])\s+([०-९\d]{1,3})\s*(?=\n|$)/gm, (_, p1, n) => `${p1} ॥ ${toIndicDigits(n)} ॥\n`);
        chapters.push({
          sectionNumber: a,
          localChapterNumber: ah,
          chapterNumber: gCh,
          title: `Adhyaya ${a}, Ahnika ${ah}`,
          transliteratedTitle: `Adhyāya ${a}, Āhnika ${ah}`,
          sanskritTitle: `${ORDINAL_SA[a]} अध्यायः, ${ORDINAL_SA[ah]} आह्निकः`,
          passages: extractSutraLines(body, {
            chapterNumber: gCh,
            sectionNumber: a,
            localChapterNumber: ah,
            shortCode: def.shortCode,
          }),
        });
      }
    }
  }
  for (const ch of chapters) for (const p of ch.passages) p.passageType = 'Sutra';
  return { sections, chapters };
}

// ── 2. VAISHESHIKA SUTRAS (10 Adhyayas x 2 Ahnikas = 20 Chapters) ────────────────
function parseVaisheshikaSutras(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const grouped = new Map();

  for (const line of raw.split('\n')) {
    const m = line.match(/[।|]?\s*वैशेषिक-([०-९\d]+),([०-९\d]+)\.([०-९\d]+)\s*[।|]?\s*$/);
    if (!m) continue;
    const ad = Number(indicDigitsToAscii(m[1]));
    const ah = Number(indicDigitsToAscii(m[2]));
    const su = m[3];
    const body = `${line.slice(0, m.index).replace(/[।\s]+$/, '')} ॥ ${toIndicDigits(su)} ॥`;
    const key = `${ad}:${ah}`;
    if (!grouped.has(key)) grouped.set(key, { ad, ah, lines: [] });
    grouped.get(key).lines.push(body);
  }

  const sections = [];
  const chapters = [];
  let gCh = 0;
  for (let ad = 1; ad <= 10; ad++) {
    sections.push({
      sectionNumber: ad,
      title: `Adhyaya ${ad}`,
      sanskritTitle: `${ORDINAL_SA[ad]} अध्यायः`,
      description: `Vaisheshika Sutra Adhyaya ${ad} (2 Ahnikas).`,
    });
    for (let ah = 1; ah <= 2; ah++) {
      gCh += 1;
      const entry = grouped.get(`${ad}:${ah}`);
      if (!entry || entry.lines.length === 0) throw new Error(`[vaisheshika] Empty ${ad}:${ah}`);
      chapters.push({
        sectionNumber: ad,
        localChapterNumber: ah,
        chapterNumber: gCh,
        title: `Adhyaya ${ad}, Ahnika ${ah}`,
        transliteratedTitle: `Adhyāya ${ad}, Āhnika ${ah}`,
        sanskritTitle: `${ORDINAL_SA[ad]} अध्यायः, ${ORDINAL_SA[ah]} आह्निकः`,
        passages: buildSutraPassagesFromLines(entry.lines, {
          chapterNumber: gCh,
          sectionNumber: ad,
          localChapterNumber: ah,
          shortCode: def.shortCode,
        }, 'Sutra'),
      });
    }
  }
  return { sections, chapters };
}

// ── 3. SANKHYA SUTRAS (6 Adhyayas) ─────────────────────────────────────────────
function parseSankhyaSutras(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext))
    .replace(/<\/?poem>/gi, '')
    .replace(/^सांख्यदर्शनम्\s*$/gm, '')
    .replace(/^इति\s+.*(?:अध्यायः|सांख्यदर्शनम्)[^\n]*$/gm, '');

  const adhRe = /^(प्रथमो|द्वितीयो|तृतीयो|चतुर्थो|पञ्चमो|षष्ठो)ऽध्यायः\s*$/gm;
  const marks = [...raw.matchAll(adhRe)];
  if (marks.length !== 6) throw new Error(`[sankhya_sutras] Expected 6 Adhyayas, found ${marks.length}`);

  const chapters = [];
  for (let i = 0; i < marks.length; i++) {
    const ch = i + 1;
    const end = i + 1 < marks.length ? marks[i + 1].index : raw.length;
    const seg = raw.slice(marks[i].index + marks[i][0].length, end);
    const lines = seg
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /[\u0900-\u097F]/.test(l))
      .map((l) => l.replace(/\s+([०-९\d]+)\s*$/, (_, n) => ` ॥ ${toIndicDigits(n)} ॥`));

    chapters.push({
      chapterNumber: ch,
      title: `Adhyaya ${ch}`,
      transliteratedTitle: `Adhyāya ${ch}`,
      sanskritTitle: `${ORDINAL_SA[ch]} अध्यायः`,
      passages: buildSutraPassagesFromLines(lines, { chapterNumber: ch, shortCode: def.shortCode }, 'Sutra'),
    });
  }
  return { sections: [], chapters };
}

// ── 4. SANKHYA KARIKA (72 Karikas) ─────────────────────────────────────────────
function parseSankhyaKarika(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext));
  const cleaned = raw
    .replace(/==\s*बाह्यसूत्राणि\s*==[\s\S]*$/i, '')
    .replace(/==[^=]+==/g, '');
  const passages = extractUpavedaUnits(cleaned, { chapterNumber: 1, shortCode: def.shortCode }, { mode: 'shloka' });
  for (const p of passages) p.passageType = 'Shloka';
  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Sankhya Karika (All 72 Karikas)',
      transliteratedTitle: 'Sāṅkhyakārikā',
      sanskritTitle: 'साङ्ख्यकारिका',
      passages,
    }],
  };
}

// ── 5. PATANJALA YOGA SUTRAS (4 Padas) ─────────────────────────────────────────
function parseYogaSutras(saCache, def) {
  const pages = uniquePages(saCache.pages);
  const padaTitles = [
    ['Samadhi Pada', 'Samādhipādaḥ', 'प्रथमः समाधिपादः'],
    ['Sadhana Pada', 'Sādhanapādaḥ', 'द्वितीयः साधनपादः'],
    ['Vibhuti Pada', 'Vibhūtipādaḥ', 'तृतीयः विभूतिपादः'],
    ['Kaivalya Pada', 'Kaivalyapādaḥ', 'चतुर्थः कैवल्यपादः'],
  ];

  const chapters = [];
  for (let i = 1; i <= 4; i++) {
    const page = findPageBySuffix(pages, `योगसूत्रम्/पादः ${toIndicDigits(i)}`);
    if (!page) throw new Error(`[patanjala_yogasutras] Missing Pada ${i}`);
    const body = stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
      .replace(/^[^\n]*(?:समाधिपादः|साधनपादः|विभूतिपादः|कैवल्यपादः)[^\n]*/m, '');
    const passages = extractSutraLines(body, { chapterNumber: i, shortCode: def.shortCode });
    for (const p of passages) p.passageType = 'Sutra';
    chapters.push({
      chapterNumber: i,
      title: padaTitles[i - 1][0],
      transliteratedTitle: padaTitles[i - 1][1],
      sanskritTitle: padaTitles[i - 1][2],
      passages,
    });
  }
  return { sections: [], chapters };
}

// ── 6. PURVA MIMAMSA SUTRAS (12 Adhyayas / 60 Padas) ───────────────────────────
function parsePurvaMimamsaSutras(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext))
    .replace(/==\s*इमानि अपि पश्यतु\s*==[\s\S]*$/i, '');

  const grouped = new Map(); // ad -> Map(pada -> lines[])
  for (const line of raw.split('\n')) {
    const m = line.match(/-\s*([०-९\d]+),([०-९\d]+)\.([०-९\d]+)\s*$/);
    if (!m) continue;
    const ad = Number(indicDigitsToAscii(m[1]));
    const pd = Number(indicDigitsToAscii(m[2]));
    const su = m[3];
    const body = `${line.slice(0, m.index).replace(/[।\s-]+$/, '')} ॥ ${toIndicDigits(su)} ॥`;
    if (!grouped.has(ad)) grouped.set(ad, new Map());
    if (!grouped.get(ad).has(pd)) grouped.get(ad).set(pd, []);
    grouped.get(ad).get(pd).push(body);
  }

  const sections = [];
  const chapters = [];
  let gCh = 0;
  for (let ad = 1; ad <= 12; ad++) {
    const padasMap = grouped.get(ad);
    if (!padasMap) throw new Error(`[mimamsa] Missing Adhyaya ${ad}`);
    const padaNums = [...padasMap.keys()].sort((a, b) => a - b);
    sections.push({
      sectionNumber: ad,
      title: `Adhyaya ${ad}`,
      sanskritTitle: `${ORDINAL_SA[ad]} अध्यायः`,
      description: `Purva Mimamsa Adhyaya ${ad} (${padaNums.length} Padas).`,
    });
    for (const pd of padaNums) {
      gCh += 1;
      chapters.push({
        sectionNumber: ad,
        localChapterNumber: pd,
        chapterNumber: gCh,
        title: `Adhyaya ${ad}, Pada ${pd}`,
        transliteratedTitle: `Adhyāya ${ad}, Pāda ${pd}`,
        sanskritTitle: `अध्यायः ${toIndicDigits(ad)}, पादः ${toIndicDigits(pd)}`,
        passages: buildSutraPassagesFromLines(padasMap.get(pd), {
          chapterNumber: gCh,
          sectionNumber: ad,
          localChapterNumber: pd,
          shortCode: def.shortCode,
        }, 'Sutra'),
      });
    }
  }
  return { sections, chapters };
}

// ── 7. BRAHMA SUTRAS (4 Adhyayas x 4 Padas = 16 Chapters) ──────────────────────
function parseBrahmaSutras(saCache, def) {
  const pages = uniquePages(saCache.pages);
  const adhMeta = [
    ['प्रथमोऽध्यायः', 'Samanvayadhyaya (Adhyaya 1)', 'Samanvayādhyāyaḥ'],
    ['द्वितीयोऽध्यायः', 'Avirodhadhyaya (Adhyaya 2)', 'Avirodhādhyāyaḥ'],
    ['तृतीयोऽध्यायः', 'Sadhanadhyaya (Adhyaya 3)', 'Sādhanādhyāyaḥ'],
    ['चतुर्थोऽध्यायः', 'Phaladhyaya (Adhyaya 4)', 'Phalādhyāyaḥ'],
  ];

  const sections = [];
  const chapters = [];
  let gCh = 0;

  for (let ad = 1; ad <= 4; ad++) {
    sections.push({
      sectionNumber: ad,
      title: adhMeta[ad - 1][1],
      sanskritTitle: `${ORDINAL_SA[ad]} अध्यायः`,
      description: `Brahma Sutra ${adhMeta[ad - 1][1]} (4 Padas).`,
    });
    const page = findPageBySuffix(pages, `वेदान्तदर्शनम्/${adhMeta[ad - 1][0]}`);
    if (!page) throw new Error(`[brahma_sutras] Missing page ${ad}`);
    const body = stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
      .replace(/^इति\s+[^\n]*(?:पादः|अध्यायः|वेदान्तदर्शनम्)[^\n]*/gm, '');
    const padas = splitByMediaWikiHeadings(body).filter((b) => /पादः/.test(b.heading));
    if (padas.length !== 4) throw new Error(`[brahma_sutras] Adhyaya ${ad} expected 4 Padas, got ${padas.length}`);

    for (let pd = 1; pd <= 4; pd++) {
      gCh += 1;
      const lines = padas[pd - 1].body
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /[\u0900-\u097F]/.test(l))
        .map((l) => l.replace(/\s+([०-९\d]+)\s*$/, (_, n) => ` ॥ ${toIndicDigits(n)} ॥`));

      chapters.push({
        sectionNumber: ad,
        localChapterNumber: pd,
        chapterNumber: gCh,
        title: `Adhyaya ${ad}, Pada ${pd}`,
        transliteratedTitle: `Adhyāya ${ad}, Pāda ${pd}`,
        sanskritTitle: `${ORDINAL_SA[ad]} अध्यायः, ${ORDINAL_SA[pd]} पादः`,
        passages: buildSutraPassagesFromLines(lines, {
          chapterNumber: gCh,
          sectionNumber: ad,
          localChapterNumber: pd,
          shortCode: def.shortCode,
        }, 'Sutra'),
      });
    }
  }
  return { sections, chapters };
}

// ── 8. TARKASANGRAHA (Classical Primer) ────────────────────────────────────────
function parseTarkasangraha(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext))
    .replace(/\{\{block center\|<poem>([\s\S]*?)<\/poem>\}\}/gi, '$1\n')
    .replace(/\{\{c\|[^}]+\}\}/gi, '')
    .replace(/\([^)]*[A-Za-z][^)]*\)/g, '')
    .replace(/<br\s*\/?>/gi, '\n');

  const blocks = raw
    .split(/(?<=॥)\s*\n+/)
    .map((b) => b.replace(/\s+/g, ' ').trim())
    .filter((b) => (b.match(/[\u0900-\u097F]/g) || []).length >= 8);

  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Tarkasangraha (Complete Text)',
      transliteratedTitle: 'Tarkasaṅgrahaḥ',
      sanskritTitle: 'तर्कसंग्रहः',
      passages: buildSutraPassagesFromLines(blocks, { chapterNumber: 1, shortCode: def.shortCode }, 'Prose'),
    }],
  };
}

// ── 9. ARTHASANGRAHA (5 Classical Topical Prakaranas) ──────────────────────────
function parseArthasangraha(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext))
    .replace(/^'''अर्थसङ्ग्रहः'''\s*/m, '')
    .replace(/^इति\s+.*समाप्तिमगात[^\n]*$/gm, '');
  const subBlocks = splitByMediaWikiHeadings(raw, /^==+\s*([^=\n]+?)\s*==+[ \t]*$/gm);

  const chapterDefs = [
    { title: 'Dharma, Veda & Bhavana', tr: 'Dharma-Bhāvanā-Nirūpaṇam', sa: 'धर्म-भावना-निरूपणम्' },
    { title: 'Vidhi-Mimamsa & Utpatti Vidhi', tr: 'Vidhi-Utpattividhi-Nirūpaṇam', sa: 'विधि-उत्पत्तिविधि-निरूपणम्' },
    { title: 'Viniyoga Vidhi & Six Pramanas', tr: 'Viniyogavidhi-Pramāṇa-Nirūpaṇam', sa: 'विनियोगविधि-षट्प्रमाणानि' },
    { title: 'Prayoga Vidhi, Krama & Adhikara', tr: 'Prayogavidhi-Krama-Adhikāra', sa: 'प्रयोगविधि-क्रम-अधिकारः' },
    { title: 'Mantra, Namadheya, Nishedha & Arthavada', tr: 'Mantra-Niṣedha-Arthavāda', sa: 'मन्त्र-निषेध-अर्थवादः' },
  ];

  const chunkSize = Math.ceil(subBlocks.length / chapterDefs.length);
  const chapters = [];
  for (let gi = 0; gi < chapterDefs.length; gi++) {
    const g = chapterDefs[gi];
    const slice = subBlocks.slice(gi * chunkSize, gi === chapterDefs.length - 1 ? subBlocks.length : (gi + 1) * chunkSize);
    const units = [];
    for (const item of slice) {
      const cleanBody = cleanWikitextForSanskrit(item.body).replace(/\s+/g, ' ').trim();
      const head = cleanWikitextForSanskrit(item.heading).trim();
      if (!cleanBody) continue;
      const sentences = cleanBody.split(/(?<=[।॥])\s+/).filter(Boolean);
      for (let si = 0; si < sentences.length; si += 3) {
        const chunk = sentences.slice(si, si + 3).join(' ').trim();
        units.push(si === 0 && head ? `${head} — ${chunk}` : chunk);
      }
    }
    const chNum = gi + 1;
    chapters.push({
      chapterNumber: chNum,
      title: g.title,
      transliteratedTitle: g.tr,
      sanskritTitle: g.sa,
      passages: buildSutraPassagesFromLines(units, { chapterNumber: chNum, shortCode: def.shortCode }, 'Prose'),
    });
  }
  return { sections: [], chapters };
}

// ── 10. VEDANTASARA (227 Classical Prakaraṇa Units) ────────────────────────────
function parseVedantasara(saCache, def) {
  const raw = stripTailSourcesSection(stripHeaderTemplate(uniquePages(saCache.pages)[0].wikitext))
    .replace(/={5,}/g, '\n')
    .replace(/^इति\s+सदानन्द[^\n]*/gm, '');
  const passages = extractUpavedaUnits(raw, { chapterNumber: 1, shortCode: def.shortCode }, { mode: 'shloka' });
  for (const p of passages) p.passageType = 'Prose';
  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Vedantasara (Complete Prakarana)',
      transliteratedTitle: 'Vedāntasāraḥ',
      sanskritTitle: 'वेदान्तसारः',
      passages,
    }],
  };
}

// ── 11. SARVADARSHANASAMGRAHA (16 Chapters — Classical Schools) ──────────────────
const SDS_ORDER = [
  ['चार्वाकदर्शनम्', 'Charvaka Darsana', 'Cārvākadarśanam'],
  ['बौद्धदर्शनम्', 'Bauddha Darsana', 'Bauddhadarśanam'],
  ['अर्हतदर्शनम्', 'Arhata (Jaina) Darsana', 'Ārhatadarśanam'],
  ['रामानुजदर्शनम्', 'Ramanuja (Visishtadvaita) Darsana', 'Rāmānujadarśanam'],
  ['पूर्णप्रज्ञदर्शनम्', 'Purnaprajna (Dvaita) Darsana', 'Pūrṇaprajñadarśanam'],
  ['नकुलीशपाशुपतदर्शनम्', 'Nakulisa Pasupata Darsana', 'Nakulīśapāśupatadarśanam'],
  ['शैवदर्शनम्', 'Saiva Darsana', 'Śaivadarśanam'],
  ['प्रत्यभिज्ञादर्शनम्', 'Pratyabhijna Darsana', 'Pratyabhijñādarśanam'],
  ['रसेश्वरदर्शनम्', 'Rasesvara Darsana', 'Raseśvaradarśanam'],
  ['औलूक्यदर्शनम्', 'Aulukya (Vaisheshika) Darsana', 'Aulūkyadarśanam'],
  ['अक्षपाददर्शनम्', 'Akshapada (Nyaya) Darsana', 'Akṣapādadarśanam'],
  ['जैमिनिदर्शनम्', 'Jaimini (Purva Mimamsa) Darsana', 'Jaiminidarśanam'],
  ['पाणिनिदर्शनम्', 'Panini (Vyakarana) Darsana', 'Pāṇinidarśanam'],
  ['सांख्यदर्शनम्', 'Sankhya Darsana', 'Sāṅkhyadarśanam'],
  ['पातञ्जलदर्शनम्', 'Patanjala (Yoga) Darsana', 'Pātañjaladarśanam'],
  ['शांकरदर्शनम्', 'Sankara (Advaita Vedanta) Darsana', 'Śāṅkaradarśanam'],
];

function parseSarvadarsanaSamgraha(saCache, def) {
  const pages = uniquePages(saCache.pages);
  const chapters = [];

  for (let i = 0; i < SDS_ORDER.length; i++) {
    const ch = i + 1;
    const [saLeaf, enTitle, trTitle] = SDS_ORDER[i];
    const page = findPageBySuffix(pages, `सर्वदर्शनसंग्रहः/${saLeaf}`);
    if (!page) throw new Error(`[sarvadarsana] Missing page ${saLeaf}`);

    const clean = cleanWikitextForSanskrit(
      stripTailSourcesSection(stripHeaderTemplate(page.wikitext))
        .replace(/'''\[\[सर्वदर्शनसंग्रहः\]\]'''/g, '')
        .replace(/;\s*॥?\s*इति\s+श्रीमत्सायण[^\n]*/g, '')
        .replace(/;\s*॥?\s*समाप्तोयं[^\n]*/g, '')
        .replace(/^इति\s+श्रीमत्सायण[^\n]*/gm, '')
        .replace(/([\u0900-\u097F])0/g, '$1.')
        .replace(/([क-हअ-औ])0/g, '$1.')
        .replace(/<br\s*\/?>/gi, ' ')
    ).replace(/\s+/g, ' ').trim();

    // Group continuous prose into readable 3-sentence passages
    const parts = clean.split(/(?<=[।॥])\s+/).filter(Boolean);
    const units = [];
    for (let k = 0; k < parts.length; k += 3) {
      units.push(parts.slice(k, k + 3).join(' ').trim());
    }

    chapters.push({
      chapterNumber: ch,
      title: `${ch}. ${enTitle}`,
      transliteratedTitle: trTitle,
      sanskritTitle: saLeaf,
      passages: buildSutraPassagesFromLines(units, { chapterNumber: ch, shortCode: def.shortCode }, 'Prose'),
    });
  }
  return { sections: [], chapters };
}

const PARSERS = {
  nyaya_sutras: parseNyayaSutras,
  vaisheshika_sutras: parseVaisheshikaSutras,
  sankhya_sutras: parseSankhyaSutras,
  sankhya_karika: parseSankhyaKarika,
  patanjala_yogasutras: parseYogaSutras,
  purva_mimamsa_sutras: parsePurvaMimamsaSutras,
  brahma_sutras: parseBrahmaSutras,
  tarkasangraha: parseTarkasangraha,
  arthasangraha: parseArthasangraha,
  vedantasara: parseVedantasara,
  sarvadarsana_samgraha: parseSarvadarsanaSamgraha,
};

function parseSanskritDarshanaTree(def, saCacheJson) {
  const fn = PARSERS[def.key];
  if (!fn) throw new Error(`No Darshana parser registered for ${def.key}`);
  return fn(saCacheJson, def);
}

module.exports = {
  DARSHANA_CACHE_DIR,
  parseSanskritDarshanaTree,
};
