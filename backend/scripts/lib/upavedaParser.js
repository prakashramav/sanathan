/**
 * upavedaParser.js
 *
 * Modular parser for All 11 Verified Canonical Sanskrit Upaveda Treatises
 * across all 4 Upaveda branches (Ayurveda, Dhanurveda, Gandharvaveda, Arthashastra/Sthapatyaveda).
 *
 * Reuses shared validation, transliteration, wikitext cleanup, and shloka builder helpers
 * from sanskritValidator, sanskritNormalizer, upanishadParser, mahabharataParser, and puranaParser.
 */
'use strict';

const path = require('path');
const { indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const {
  normTitleKey,
  stripHeaderTemplate,
  cleanWikitextForSanskrit,
  parseSanskritOrdinal,
  extractChapterNumFromTitle,
  buildValidatedShloka,
  extractPuranaShlokas,
} = require('./puranaParser');

const UPAVEDA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/upavedas');

const toIndicDigits = (n) => String(n).replace(/\d/g, (d) => '०१२३४५६७८९'[Number(d)]);

function stripTailSourcesSection(wikitext) {
  return String(wikitext || '')
    .replace(/\n==\s*(?:स्रोतः|स्रोतम्|सन्दर्भः|वाह्य\s*सूत्र(?:ाणि)?)\s*==[\s\S]*$/i, '')
    .replace(/\[https?:\/\/[^\]]*\]/g, '');
}

/**
 * Extract ordered verse OR prose-sutra units into validated Passage candidates.
 */
function extractUpavedaUnits(rawText, meta, { mode = 'shloka' } = {}) {
  const preCleaned = String(rawText || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/^[ \t]*[:;]+[ \t]*/gm, '')
    .replace(/^[ \t]*अध्यायः?[ \t]*[०-९\d]*[-–:\s]*$/gm, '')
    .replace(/^[^\n]*(?:संहितायां[^\n]*समाप्तम्|सम्पूर्णम्\s*$)/gm, '');

  if (mode === 'shloka') {
    // Normalize common Sanskrit Wikisource verse endings (. १.. / ॥१ / digits at EOL) before delegating
    let norm = preCleaned
      // Natyashastra ch 1-3 ".. १.." or ". १.." -> "॥ १ ॥\n"
      .replace(/\.{1,2}\s*([०-९\d]+)\s*\.{1,2}/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n`)
      // Samarangana "॥१" without closing "॥"
      .replace(/(?:॥|\|\|)\s*([०-९\d]+)(?!\s*॥)/g, (_, n) => ` ॥ ${toIndicDigits(n)} ॥\n`)
      // Mayamata " ... 1\n" or Sadashiva "(1.2)\n" where verse number closes stanza
      .replace(/\(\s*[०-९\d]+\.[०-९\d]+\s*\)/g, (m) => {
        const inner = indicDigitsToAscii(m).replace(/[()]/g, '').trim();
        return inner.endsWith('.2') || inner.endsWith('.3') || inner.endsWith('.0')
          ? ` ॥ ${toIndicDigits(inner.split('.')[0])} ॥`
          : '';
      })
      .replace(/([^\n।॥])\s+([०-९\d]{1,3})\s*(?=\n|$)/gm, (_, p1, n) => `${p1} ॥ ${toIndicDigits(n)} ॥`);

    // Fall back to line-group / paragraph extraction when dandas are absent
    const shlokas = extractPuranaShlokas(norm, meta);
    if (shlokas.length >= 3) return shlokas;
  }

  // Prose/Sutra or Paragraph mode (e.g., Arthashastra sutras, Sushruta prose paragraphs, prose Natyashastra chapters)
  const cleaned = cleanWikitextForSanskrit(stripTailSourcesSection(preCleaned))
    // Arthashastra sutra endings: "।। ०१.१.०३क  ।।" or "।। १५.१.०२ ।।"
    .replace(/[।|]{1,2}\s*[०-९\d]+\.[०-९\d]+\.[०-९\d]+[^\n।|]*[।|]{1,2}/g, '\n@@UNIT_SPLIT@@\n')
    // Sushruta / Vasishtha numbered prose/verse endings: " व्याख्यास्यामः १\n" or " १.१\n"
    .replace(/([^\n]{12,}?)\s+(?:[०-९\d]+\.)?([०-९\d]{1,3})\s*(?=\n|$)/g, (_, p1, n) => `${p1} ॥ ${toIndicDigits(n)} ॥\n@@UNIT_SPLIT@@\n`);

  let rawBlocks = cleaned.includes('@@UNIT_SPLIT@@')
    ? cleaned.split('@@UNIT_SPLIT@@')
    : cleaned.split(/\n{2,}/);

  rawBlocks = rawBlocks
    .map((b) => b.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((b) => (b.match(/[\u0900-\u097F]/g) || []).length >= 8);

  // Merge overly tiny prose headings (<20 Devanagari chars) with next unit
  const merged = [];
  let pending = '';
  for (const b of rawBlocks) {
    const devLen = (b.match(/[\u0900-\u097F]/g) || []).length;
    if (/^;/.test(b) || (devLen < 20 && !/[।॥]$/.test(b))) {
      pending = pending ? `${pending} — ${b.replace(/^[:;\s]+/, '')}` : b.replace(/^[:;\s]+/, '');
      continue;
    }
    const text = pending ? `${pending}\n${b}` : b;
    pending = '';
    merged.push(text);
  }
  if (pending && merged.length > 0) merged[merged.length - 1] += ` ${pending}`;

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

function makeChaptersFromPageMap(pageByTitle, orderedTitles, upavedaDef, { mode = 'shloka' } = {}) {
  const chapters = [];
  let gCh = 0;
  for (const spec of orderedTitles) {
    const page = pageByTitle.get(normTitleKey(spec.title));
    if (!page) throw new Error(`[${upavedaDef.key}] Missing Sanskrit cached page: ${spec.title}`);
    const chNum = spec.chapterNumber ?? ++gCh;
    const passages = extractUpavedaUnits(stripTailSourcesSection(page.wikitext), {
      chapterNumber: chNum,
      sectionNumber: spec.sectionNumber ?? null,
      localChapterNumber: spec.localChapterNumber ?? null,
      shortCode: upavedaDef.shortCode,
    }, { mode });
    if (passages.length === 0) continue;
    chapters.push({
      chapterNumber: chNum,
      sectionNumber: spec.sectionNumber ?? null,
      localChapterNumber: spec.localChapterNumber ?? null,
      title: spec.engTitle || `Adhyaya ${chNum}`,
      transliteratedTitle: spec.translitTitle || `Adhyāyaḥ ${chNum}`,
      sanskritTitle: spec.saTitle || `अध्यायः ${chNum}`,
      sourceTitle: page.title,
      sourceRevid: page.revid || null,
      passages,
    });
  }
  return { sections: [], chapters };
}

function splitByMediaWikiHeadings(wikitext, headingRe = /^==+\s*([^=\n]+?)\s*==+$/gm) {
  const cleaned = stripTailSourcesSection(stripHeaderTemplate(wikitext));
  const matches = [...cleaned.matchAll(headingRe)];
  const chunks = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i][0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : cleaned.length;
    const heading = matches[i][1].trim();
    if (/^(?:वाह्य\s*सूत्र|सन्दर्भ|स्रोत)/i.test(heading)) continue;
    const body = cleaned.slice(start, end).trim();
    if ((body.match(/[\u0900-\u097F]/g) || []).length >= 40) {
      chunks.push({ heading, body });
    }
  }
  return chunks;
}

/**
 * 1. SUSHRUTA SAMHITA (6 Sthanas, 186 Adhyayas)
 */
function parseSushruta(pageByTitle, upavedaDef) {
  const sthanas = [
    {
      num: 1,
      name: 'Sutrasthana',
      saName: 'सूत्रस्थानम्',
      pages: [
        'सुश्रुतसंहिता/सूत्रस्थानम्/अध्याय ०१-१५',
        'सुश्रुतसंहिता/सूत्रस्थानम्/अध्याय १६-३०',
        'सुश्रुतसंहिता/सूत्रस्थानम्/अध्याय ३१-४६',
      ],
    },
    { num: 2, name: 'Nidanasthana', saName: 'निदानस्थानम्', pages: ['सुश्रुतसंहिता/निदानस्थानम्'] },
    { num: 3, name: 'Sharirasthana', saName: 'शारीरस्थानम्', pages: ['सुश्रुतसंहिता/शारीरस्थानम्'] },
    {
      num: 4,
      name: 'Chikitsasthana',
      saName: 'चिकित्सास्थानम्',
      pages: [
        'सुश्रुतसंहिता/चिकित्सास्थानम्/अध्याय ०१-२०',
        'सुश्रुतसंहिता/चिकित्सास्थानम्/अध्याय २१-२५',
        'सुश्रुतसंहिता/चिकित्सास्थानम्/अध्याय २६-३०',
        'सुश्रुतसंहिता/चिकित्सास्थानम्/अध्याय ३१-३५',
        'सुश्रुतसंहिता/चिकित्सास्थानम्/अध्याय ३५-४०',
      ],
    },
    { num: 5, name: 'Kalpasthana', saName: 'कल्पस्थानम्', pages: ['सुश्रुतसंहिता/कल्पस्थानम्'] },
    {
      num: 6,
      name: 'Uttaratantra',
      saName: 'उत्तरतन्त्रम्',
      pages: [
        'सुश्रुतसंहिता/उत्तरतन्त्रम्/अध्याय ०१-२०',
        'सुश्रुतसंहिता/उत्तरतन्त्रम्/अध्याय २१-४०',
        'सुश्रुतसंहिता/उत्तरतन्त्रम्/अध्याय ४१-६६',
      ],
    },
  ];

  const sections = [];
  const chapters = [];
  let globalCh = 0;

  for (const st of sthanas) {
    sections.push({
      sectionNumber: st.num,
      sectionType: 'Part',
      title: `${st.name} (${st.saName})`,
      sanskritTitle: st.saName,
      order: st.num,
    });

    let localSeq = 0;

    for (const pTitle of st.pages) {
      const page = pageByTitle.get(normTitleKey(pTitle));
      if (!page) throw new Error(`[sushruta] Missing page: ${pTitle}`);
      const cleaned = stripTailSourcesSection(stripHeaderTemplate(page.wikitext));

      // Split each grouped page reliably by every chapter opening ("अथात...व्याख्यास्यामः/वक्ष्यामः"),
      // absorbing an optional preceding "==heading==" line when present (e.g., Uttaratantra 41-66).
      const startRe = /^(?:==[^=\n]+==\s*\n)?[ \t]*[:;]*[ \t]*अथात[^\n]{0,120}(?:व्याख्यास्याम|वक्ष्याम)[^\n]*$/gm;
      const starts = [...cleaned.matchAll(startRe)];

      const rawSlices = [];
      if (starts.length > 0) {
        for (let i = 0; i < starts.length; i++) {
          const sIdx = starts[i].index;
          const eIdx = i + 1 < starts.length ? starts[i + 1].index : cleaned.length;
          rawSlices.push(cleaned.slice(sIdx, eIdx));
        }
      } else {
        for (const c of splitByMediaWikiHeadings(cleaned)) {
          rawSlices.push(`${c.heading}\n${c.body}`);
        }
      }

      for (const slice of rawSlices) {
        localSeq += 1;
        globalCh += 1;

        // Strip trailing colophon / sthana-closing banner and optional leading ==heading==
        const cleanBody = slice
          .replace(/^(?:==[^=\n]+==\s*\n)+/, '')
          .replace(/^(?:\s*(?::;सुश्रुतसंहिता|::?;[^\n]+|\d{1,3})\s*\n)+/, '')
          .replace(/\n[ \t]*[:;]*[ \t]*इति\s+(?:श्री|भगवता\s+श्री)?[^\n]*सुश्रुत\s*संहिता[\s\S]*$/i, '')
          .replace(/\n[ \t]*[:;]*[ \t]*(?:समाप्तं|समाप्तम्)[^\n]*$/i, '')
          .trim();

        const passages = extractUpavedaUnits(cleanBody, {
          chapterNumber: globalCh,
          sectionNumber: st.num,
          localChapterNumber: localSeq,
          shortCode: upavedaDef.shortCode,
        }, { mode: 'prose' });

        chapters.push({
          chapterNumber: globalCh,
          sectionNumber: st.num,
          localChapterNumber: localSeq,
          title: `${st.name} — Adhyaya ${localSeq}`,
          transliteratedTitle: `${st.name} — Adhyāyaḥ ${localSeq}`,
          sanskritTitle: `${st.saName} — अध्यायः ${localSeq}`,
          sourceTitle: page.title,
          sourceRevid: page.revid || null,
          passages,
        });
      }
    }
  }

  return { sections, chapters };
}

/**
 * 2. ASHTANGA HRIDAYA (6 Sthanas, 120 Adhyayas)
 */
function stripAshtangaCriticalApparatus(rawWikitext) {
  return stripTailSourcesSection(stripHeaderTemplate(rawWikitext))
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      // Drop variant apparatus lines: "१.२dv आरोग्यार्थं...", "६.२६bv ...", "२२.६९bv ..."
      if (/^[०-९\d]+\.[०-९\d]+[^\s]*[a-z]/i.test(t)) return false;
      return true;
    })
    .join('\n')
    .replace(/अथ\s*\n(?=\S)/g, ''); // orphan wrapped variant token from 1.2bv
}

function parseAshtangaHridaya(pageByTitle, upavedaDef) {
  const sthanas = [
    { num: 1, name: 'Sutrasthana', saName: 'सूत्रस्थानम्', mode: 'subpages', maxCh: 30 },
    { num: 2, name: 'Sharirasthana', saName: 'शारीरस्थानम्', mode: 'subpages', maxCh: 6 },
    { num: 3, name: 'Nidanasthana', saName: 'निदानस्थानम्', mode: 'bundled', title: 'अष्टाङ्गहृदयम्/निदानस्थानम्' },
    { num: 4, name: 'Chikitsasthana', saName: 'चिकित्सास्थानम्', mode: 'bundled', title: 'अष्टाङ्गहृदयम्/चिकित्सास्थानम्' },
    { num: 5, name: 'Kalpasiddhisthana', saName: 'कल्पस्थानम्', mode: 'bundled', title: 'अष्टाङ्गहृदयम्/कल्पस्थानम्' },
    { num: 6, name: 'Uttarasthana', saName: 'उत्तरस्थानम्', mode: 'bundled', title: 'अष्टाङ्गहृदयम्/उत्तरस्थानम्' },
  ];

  const sections = [];
  const chapters = [];
  let globalCh = 0;

  for (const st of sthanas) {
    sections.push({
      sectionNumber: st.num,
      sectionType: 'Part',
      title: `${st.name} (${st.saName})`,
      sanskritTitle: st.saName,
      order: st.num,
    });

    if (st.mode === 'subpages') {
      for (let lc = 1; lc <= st.maxCh; lc++) {
        const pTitle = `अष्टाङ्गहृदयम्/${st.saName}/अध्यायः ${toIndicDigits(lc)}`;
        const page = pageByTitle.get(normTitleKey(pTitle));
        if (!page) throw new Error(`[ashtanga_hridaya] Missing subpage: ${pTitle}`);
        globalCh += 1;
        const cleanBody = stripAshtangaCriticalApparatus(page.wikitext);
        const passages = extractUpavedaUnits(cleanBody, {
          chapterNumber: globalCh,
          sectionNumber: st.num,
          localChapterNumber: lc,
          shortCode: upavedaDef.shortCode,
        });
        chapters.push({
          chapterNumber: globalCh,
          sectionNumber: st.num,
          localChapterNumber: lc,
          title: `${st.name} — Adhyaya ${lc}`,
          transliteratedTitle: `${st.name} — Adhyāyaḥ ${lc}`,
          sanskritTitle: `${st.saName} — अध्यायः ${lc}`,
          sourceTitle: page.title,
          sourceRevid: page.revid || null,
          passages,
        });
      }
    } else {
      const page = pageByTitle.get(normTitleKey(st.title));
      if (!page) throw new Error(`[ashtanga_hridaya] Missing bundled sthana: ${st.title}`);
      const blocks = splitByMediaWikiHeadings(stripAshtangaCriticalApparatus(page.wikitext));
      for (let i = 0; i < blocks.length; i++) {
        const lc = i + 1;
        globalCh += 1;
        const passages = extractUpavedaUnits(blocks[i].body, {
          chapterNumber: globalCh,
          sectionNumber: st.num,
          localChapterNumber: lc,
          shortCode: upavedaDef.shortCode,
        });
        chapters.push({
          chapterNumber: globalCh,
          sectionNumber: st.num,
          localChapterNumber: lc,
          title: `${st.name} — Adhyaya ${lc}`,
          transliteratedTitle: `${st.name} — Adhyāyaḥ ${lc}`,
          sanskritTitle: `${st.saName} — अध्यायः ${lc}`,
          sourceTitle: page.title,
          sourceRevid: page.revid || null,
          passages,
        });
      }
    }
  }

  return { sections, chapters };
}

/**
 * 3. VASISHTHA DHANURVEDA SAMHITA (4 Padas on 1 page)
 */
function parseVasishthaDhanurveda(pageByTitle, upavedaDef) {
  const page = pageByTitle.get(normTitleKey(upavedaDef.saPrefix));
  const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext));
  const p2Idx = raw.search(/\n[^\n]*२\.१(?:\s|$)/);
  const p3Idx = raw.search(/\n[^\n]*३\.१(?:\s|$)/);
  const p3EndMatch = p3Idx > 0 ? raw.slice(p3Idx).match(/\n[^\n]*३\.९[^\n]*\n/) : null;
  const p4Idx = p3EndMatch ? p3Idx + p3EndMatch.index + p3EndMatch[0].length : -1;

  const padaDefs = [
    { ch: 1, title: 'Prathama Pada — Diksha & Dhanurvidya', sa: 'प्रथमः पादः (दीक्षाप्रकारः)' },
    { ch: 2, title: 'Dvitiya Pada — Samgraha & Astra-Sadhana', sa: 'द्वितीयः पादः (सङ्ग्रहः)' },
    { ch: 3, title: 'Tritiya Pada — Siddha Prayoga', sa: 'तृतीयः पादः (सिद्धप्रयोगाः)' },
    { ch: 4, title: 'Chaturtha Pada — Prayogavidhi & Warfare Ethics', sa: 'चतुर्थः पादः (प्रयोगविधयः)' },
  ];

  const slices = [];
  if (p2Idx > 0 && p3Idx > p2Idx && p4Idx > p3Idx) {
    slices.push(raw.slice(0, p2Idx), raw.slice(p2Idx, p3Idx), raw.slice(p3Idx, p4Idx), raw.slice(p4Idx));
  } else {
    slices.push(raw);
  }

  const chapters = slices.map((body, idx) => {
    const meta = padaDefs[idx] || { ch: idx + 1, title: `Pada ${idx + 1}`, sa: `पादः ${idx + 1}` };
    const cleanBody = body
      .replace(/\[\[File:[^\]]+\]\]/gi, '')
      .replace(/महर्षि\s*वसिष्ठ\s*विरचिता\s*धनुर्वेदसंहिता/, '')
      .replace(/[।॥]*\s*([०-९]+\.[०-९]+|[०-९]{1,3})[ \t]*(?=\n|$)/g, ' ॥ $1 ॥\n');
    return {
      chapterNumber: meta.ch,
      title: meta.title,
      transliteratedTitle: meta.title,
      sanskritTitle: meta.sa,
      sourceTitle: page.title,
      sourceRevid: page.revid || null,
      passages: extractUpavedaUnits(cleanBody, {
        chapterNumber: meta.ch,
        shortCode: upavedaDef.shortCode,
      }, { mode: 'shloka' }),
    };
  });

  return { sections: [], chapters };
}

/**
 * 4. SADASHIVA DHANURVEDA (Single page, 226 numbered verses)
 */
function parseSadashivaDhanurveda(pageByTitle, upavedaDef) {
  const page = pageByTitle.get(normTitleKey(upavedaDef.saPrefix));
  const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext));
  const passages = extractUpavedaUnits(raw, { chapterNumber: 1, shortCode: upavedaDef.shortCode }, { mode: 'shloka' });
  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Sadashiva Dhanurveda Samhita',
      transliteratedTitle: 'Sadāśivadhanurvedaḥ',
      sanskritTitle: 'श्रीमत्सदाशिवप्रोक्तो धनुर्वेदः',
      sourceTitle: page.title,
      sourceRevid: page.revid || null,
      passages,
    }],
  };
}

/**
 * 5. BHARATA NATYASHASTRA (Chapters 1..30, 33, 35..37; skipping 31/32/34 stubs)
 */
function parseNatyashastra(pageByTitle, upavedaDef) {
  const chapterPages = [];
  for (const [title, page] of pageByTitle.entries()) {
    const m = title.match(/^नाट्यशास्त्रम्\/अध्यायः\s*([०-९\d]+)$/);
    if (!m) continue;
    const chNum = parseInt(indicDigitsToAscii(m[1]), 10);
    if ((stripTailSourcesSection(stripHeaderTemplate(page.wikitext)).match(/[\u0900-\u097F]/g) || []).length < 80) continue;
    chapterPages.push({ chNum, page });
  }
  chapterPages.sort((a, b) => a.chNum - b.chNum);

  const chapters = [];
  for (const item of chapterPages) {
    const raw = stripTailSourcesSection(stripHeaderTemplate(item.page.wikitext))
      .replace(/\{\{नाट्यशास्त्रम्\}\}/g, '')
      .replace(/this is not complete text.*$/gim, '');
    // Ch 6 and 7 combine rasa prose with shlokas; prose fallback handles both cleanly
    const mode = item.chNum === 6 || item.chNum === 7 ? 'prose' : 'shloka';
    const passages = extractUpavedaUnits(raw, {
      chapterNumber: item.chNum,
      shortCode: upavedaDef.shortCode,
    }, { mode });
    if (passages.length === 0) continue;
    chapters.push({
      chapterNumber: item.chNum,
      title: `Adhyaya ${item.chNum}`,
      transliteratedTitle: `Adhyāyaḥ ${item.chNum}`,
      sanskritTitle: `अध्यायः ${item.chNum}`,
      sourceTitle: item.page.title,
      sourceRevid: item.page.revid || null,
      passages,
    });
  }
  return { sections: [], chapters };
}

/**
 * 6. SANGITA RATNAKARA (7 Canonical Chapters + Appendix)
 */
function parseSangitaRatnakara(pageByTitle, upavedaDef) {
  const ordered = [
    { chapterNumber: 1, title: 'सङ्गीतरत्नाकरः/स्वरगताध्यायः', engTitle: '1. Svaragatadhyaya (Pitch, Shruti & Scale)', saTitle: 'प्रथमः स्वरगताध्यायः' },
    { chapterNumber: 2, title: 'सङ्गीतरत्नाकरः/रागविवेकाध्यायः', engTitle: '2. Ragavivekadhyaya (Classification of Ragas)', saTitle: 'द्वितीयः रागविवेकाध्यायः' },
    { chapterNumber: 3, title: 'सङ्गीतरत्नाकरः/प्रकीर्णकाध्यायः', engTitle: '3. Prakirnakadhyaya (Performance & Gamakas)', saTitle: 'तृतीयः प्रकीर्णकाध्यायः' },
    { chapterNumber: 4, title: 'सङ्गीतरत्नाकरः/प्रबन्धाध्यायः', engTitle: '4. Prabandhadhyaya (Compositional Forms)', saTitle: 'चतुर्थः प्रबन्धाध्यायः' },
    { chapterNumber: 5, title: 'सङ्गीतरत्नाकरः/तालाध्यायः', engTitle: '5. Taladhyaya (Rhythm & Time Measures)', saTitle: 'पञ्चमः तालाध्यायः' },
    { chapterNumber: 6, title: 'सङ्गीतरत्नाकरः/वाद्याध्यायः', engTitle: '6. Vadyadhyaya (Musical Instruments)', saTitle: 'षष्ठः वाद्याध्यायः' },
    { chapterNumber: 7, title: 'सङ्गीतरत्नाकरः/नर्तनाध्यायः', engTitle: '7. Nartanadhyaya (Dance & Dramatic Gesture)', saTitle: 'सप्तमः नर्तनाध्यायः' },
    { chapterNumber: 8, title: 'सङ्गीतरत्नाकरः/परिशिष्ट १', engTitle: '8. Parishishta (Supplementary Appendix)', saTitle: 'परिशिष्ट १' },
  ];
  return makeChaptersFromPageMap(pageByTitle, ordered, upavedaDef, { mode: 'prose' });
}

/**
 * 7. ABHINAYA DARPANA (1 Complete Classical Manual Page)
 */
function parseAbhinayaDarpana(pageByTitle, upavedaDef) {
  const page = pageByTitle.get(normTitleKey(upavedaDef.saPrefix));
  const raw = stripTailSourcesSection(stripHeaderTemplate(page.wikitext));
  const passages = extractUpavedaUnits(raw, { chapterNumber: 1, shortCode: upavedaDef.shortCode }, { mode: 'shloka' });
  return {
    sections: [],
    chapters: [{
      chapterNumber: 1,
      title: 'Nandikeshvara Abhinaya Darpana (The Mirror of Gesture)',
      transliteratedTitle: 'Nandikeśvaraviracitam Abhinayadarpaṇam',
      sanskritTitle: 'नन्दिकेश्वरविरचितम् अभिनयदर्पणम्',
      sourceTitle: page.title,
      sourceRevid: page.revid || null,
      passages,
    }],
  };
}

/**
 * 8. KAUTILYA ARTHASHASTRA (15 Adhikaranas / Books -> 150 Adhyayas)
 */
const ARTHA_BOOKS = [
  [1, 'Book I — Concerning Discipline', 'प्रथममधिकरणम् — विनयाधिकारिकम्'],
  [2, 'Book II — The Duties of Government Superintendents', 'द्वितीयमधिकरणम् — अध्यक्षप्रचारः'],
  [3, 'Book III — Concerning Law', 'तृतीयमधिकरणम् — धर्मस्थीयम्'],
  [4, 'Book IV — The Removal of Thorns', 'चतुर्थमधिकरणम् — कण्टकशोधनम्'],
  [5, 'Book V — The Conduct of Courtiers', 'पञ्चममधिकरणम् — योगवृत्तम्'],
  [6, 'Book VI — The Source of Sovereign States', 'षष्ठमधिकरणम् — मण्डलयोनिः'],
  [7, 'Book VII — The End of the Six-Fold Policy', 'सप्तममधिकरणम् — षाड्गुण्यम्'],
  [8, 'Book VIII — Concerning Vices and Calamities', 'अष्टममधिकरणम् — व्यसनाधिकारिकम्'],
  [9, 'Book IX — The Work of an Invader', 'नवममधिकरणम् — अभियास्यत्कर्म'],
  [10, 'Book X — Relating to War', 'दशममधिकरणम् — साङ्ग्रामिकम्'],
  [11, 'Book XI — The Conduct of Corporations', 'एकादशमधिकरणम् — सङ्घवृत्तम्'],
  [12, 'Book XII — Concerning a Powerful Enemy', 'द्वादशमधिकरणम् — आबलीयम्'],
  [13, 'Book XIII — Strategic Means to Capture a Fortress', 'त्रयोदशमधिकरणम् — दुर्गलम्भोपायः'],
  [14, 'Book XIV — Secret Means', 'चतुर्दशमधिकरणम् — औपनिषदिकम्'],
  [15, 'Book XV — The Plan of a Treatise', 'पञ्चदशमधिकरणम् — तन्त्रयुक्तिः'],
];

function parseArthashastra(pageByTitle, upavedaDef) {
  const byBook = new Map();
  for (const [title, page] of pageByTitle.entries()) {
    const m = title.match(/^अर्थशास्त्रम्\/अधिकरणम्\s*([०-९\d]+)\/अध्यायः\s*([०-९\d]+)$/);
    if (!m) continue;
    const book = parseInt(indicDigitsToAscii(m[1]), 10);
    const localCh = parseInt(indicDigitsToAscii(m[2]), 10);
    if (!byBook.has(book)) byBook.set(book, []);
    byBook.get(book).push({ localCh, page });
  }

  const sections = [];
  const chapters = [];
  let globalCh = 0;

  for (const [bookNum, enTitle, saTitle] of ARTHA_BOOKS) {
    const list = (byBook.get(bookNum) || []).sort((a, b) => a.localCh - b.localCh);
    if (list.length === 0) throw new Error(`[kautilya_arthashastra] No adhyayas for Adhikarana ${bookNum}`);
    sections.push({
      sectionNumber: bookNum,
      sectionType: 'Book',
      title: enTitle,
      sanskritTitle: saTitle,
      order: bookNum,
    });

    for (const item of list) {
      globalCh += 1;
      const raw = stripTailSourcesSection(stripHeaderTemplate(item.page.wikitext));
      const passages = extractUpavedaUnits(raw, {
        chapterNumber: globalCh,
        sectionNumber: bookNum,
        localChapterNumber: item.localCh,
        shortCode: upavedaDef.shortCode,
      }, { mode: 'prose' });

      chapters.push({
        chapterNumber: globalCh,
        sectionNumber: bookNum,
        localChapterNumber: item.localCh,
        title: `Book ${bookNum} — Chapter ${item.localCh}`,
        transliteratedTitle: `Adhikaraṇa ${bookNum} — Adhyāyaḥ ${item.localCh}`,
        sanskritTitle: `अधिकरणम् ${bookNum} — अध्यायः ${item.localCh}`,
        sourceTitle: item.page.title,
        sourceRevid: item.page.revid || null,
        passages,
      });
    }
  }

  return { sections, chapters };
}

/**
 * 9. MANASARA SHILPASHASTRA (Single 1.3MB page -> 70 Adhyayas split on ==heading==)
 */
function parseManasara(pageByTitle, upavedaDef) {
  const page = pageByTitle.get(normTitleKey(upavedaDef.saPrefix));
  const blocks = splitByMediaWikiHeadings(page.wikitext);
  const chapters = blocks.map((blk, i) => {
    const chNum = i + 1;
    const saTitle = blk.heading.replace(/\s+/g, ' ').trim();
    const cleanBody = blk.body.replace(/!/g, '');
    return {
      chapterNumber: chNum,
      title: `Adhyaya ${chNum} — ${saTitle}`,
      transliteratedTitle: `Adhyāyaḥ ${chNum}`,
      sanskritTitle: saTitle,
      sourceTitle: page.title,
      sourceRevid: page.revid || null,
      passages: extractUpavedaUnits(cleanBody, { chapterNumber: chNum, shortCode: upavedaDef.shortCode }),
    };
  });
  return { sections: [], chapters };
}

/**
 * 10. MAYAMATA VASTUSHASTRA (7 chapter bundles -> 36 Adhyayas)
 */
function parseMayamata(pageByTitle, upavedaDef) {
  const bundles = [...pageByTitle.values()]
    .map((p) => {
      const m = indicDigitsToAscii(p.title).match(/^मयमतम्\/अध्याय\s*(\d+)\s*-\s*(\d+)$/);
      return m ? { start: parseInt(m[1], 10), end: parseInt(m[2], 10), page: p } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.start - b.start);

  const chapters = [];
  let seqCh = 0;
  for (const b of bundles) {
    const blocks = splitByMediaWikiHeadings(b.page.wikitext);
    for (const blk of blocks) {
      // Skip appendix fragment after "इति मयमतं समाप्तम्" if > 36
      if (/कत्नप|रत्नप/.test(blk.heading) && seqCh >= 36) continue;
      seqCh += 1;
      const saTitle = blk.heading.replace(/^अथ\s*/, '').trim();
      const passages = extractUpavedaUnits(blk.body, {
        chapterNumber: seqCh,
        shortCode: upavedaDef.shortCode,
      });
      if (passages.length === 0) {
        seqCh -= 1;
        continue;
      }
      chapters.push({
        chapterNumber: seqCh,
        title: `Adhyaya ${seqCh}`,
        transliteratedTitle: `Adhyāyaḥ ${seqCh}`,
        sanskritTitle: saTitle || `अध्यायः ${seqCh}`,
        sourceTitle: b.page.title,
        sourceRevid: b.page.revid || null,
        passages,
      });
    }
  }
  return { sections: [], chapters };
}

/**
 * 11. SAMARANGANA SUTRADHARA (83 Adhyayas)
 */
function parseSamarangana(pageByTitle, upavedaDef) {
  const list = [...pageByTitle.values()]
    .map((p) => {
      const m = indicDigitsToAscii(p.title).match(/^समराङ्गणसूत्रधार\s+अध्याय\s+(\d+)$/);
      return m ? { chNum: parseInt(m[1], 10), page: p } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.chNum - b.chNum);

  const chapters = list.map((item) => {
    const raw = stripTailSourcesSection(stripHeaderTemplate(item.page.wikitext))
      .replace(/'''\[\[समराङ्गणसूत्रधार[^\]]*\]\]'''/g, '')
      .replace(/^\s*महाराजाधिराज[^\n]*अध्यायः[।.]?\s*$/gm, '');
    return {
      chapterNumber: item.chNum,
      title: `Adhyaya ${item.chNum}`,
      transliteratedTitle: `Adhyāyaḥ ${item.chNum}`,
      sanskritTitle: `अध्यायः ${item.chNum}`,
      sourceTitle: item.page.title,
      sourceRevid: item.page.revid || null,
      passages: extractUpavedaUnits(raw, { chapterNumber: item.chNum, shortCode: upavedaDef.shortCode }),
    };
  });
  return { sections: [], chapters };
}

const PARSERS_BY_KEY = {
  sushruta: parseSushruta,
  ashtanga_hridaya: parseAshtangaHridaya,
  vasishtha_dhanurveda: parseVasishthaDhanurveda,
  sadashiva_dhanurveda: parseSadashivaDhanurveda,
  natyashastra: parseNatyashastra,
  sangita_ratnakara: parseSangitaRatnakara,
  abhinaya_darpana: parseAbhinayaDarpana,
  kautilya_arthashastra: parseArthashastra,
  manasara: parseManasara,
  mayamata: parseMayamata,
  samarangana_sutradhara: parseSamarangana,
};

function parseSanskritUpavedaTree(upavedaDef, saCacheJson) {
  const pageByTitle = new Map();
  for (const p of saCacheJson.pages || []) {
    pageByTitle.set(normTitleKey(p.title), p);
  }
  const fn = PARSERS_BY_KEY[upavedaDef.key];
  if (!fn) throw new Error(`No Upaveda parser registered for ${upavedaDef.key}`);
  return fn(pageByTitle, upavedaDef);
}

module.exports = {
  UPAVEDA_CACHE_DIR,
  toIndicDigits,
  stripTailSourcesSection,
  splitByMediaWikiHeadings,
  extractUpavedaUnits,
  parseSanskritUpavedaTree,
};
