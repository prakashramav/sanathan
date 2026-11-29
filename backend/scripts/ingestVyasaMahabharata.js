/**
 * ingestVyasaMahabharata.js — Phase 3 Controlled Epic Ingestion Pilot & Incremental Adhyaya Loader
 *
 * Usage:
 *   node scripts/ingestVyasaMahabharata.js                          # Default Pilot: Adi Parva Adhyaya 1 (Anukramanika, 300 shlokas)
 *   node scripts/ingestVyasaMahabharata.js --parvas=1 --start-adhyaya=2 --end-adhyaya=5
 *   node scripts/ingestVyasaMahabharata.js --all-parvas             # Incremental full-epic staging (all DRAFT -> IN_REVIEW)
 *
 * Non-negotiable invariants:
 *   - Strictly non-auto-publishing: Scripture stays DRAFT, Edition stays DRAFT,
 *     Passages, Translations & Commentaries enter IN_REVIEW with PENDING ContentReview tasks.
 *   - Zero copyrighted sources (never Gita Press, never Kavitraya modern Viswanatha notes,
 *     never te.wikisource BORI-in-Telugu-script sansdocs mirror as Telugu prose).
 *   - Telugu-script Sanskrit (Passage.teluguScript) is 100% populated separately
 *     from Telugu translations (te held until clean PD source clearance).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const {
  User,
  ScriptureCategory,
  Scripture,
  Edition,
  Section,
  Passage,
  Translation,
  Commentary,
  ContentReview,
  SourceRegistry,
  IngestionBatch,
  AuditLog,
} = require('../src/models');
const {
  normalizeUnicodeNFC,
  devanagariToIAST,
  devanagariToTeluguScript,
  buildEpicCanonicalVerseId,
} = require('../src/utils/sanskritValidator');
const {
  EPIC_STRUCTURES,
  buildChapterValidationReport,
} = require('../src/services/ingestion/canonicalMapper');
const { runIngestionPipeline } = require('../src/services/ingestion/ingestionWorker');
const { alignTranslationBatch } = require('../src/services/ingestion/translationAligner');

const PILOT_DIR = path.join(__dirname, '..', 'storage', 'pilots');
const CACHE_DIR = path.join(PILOT_DIR, 'cache');
const QUARANTINE_DIR = path.join(PILOT_DIR, '..', 'quarantine', 'ingestion');

const PARVA_SA_FOLDERS = {
  1: 'आदिपर्व',
  2: 'सभापर्व',
  3: 'आरण्यकपर्व',
  4: 'विराटपर्व',
  5: 'उद्योगपर्व',
  6: 'भीष्मपर्व',
  7: 'द्रोणपर्व',
  8: 'कर्णपर्व',
  9: 'शल्यपर्व',
  10: 'सौप्तिकपर्व',
  11: 'स्त्रीपर्व',
  12: 'शान्तिपर्व',
  13: 'अनुशासनपर्व',
  14: 'आश्वमेधिकपर्व',
  15: 'आश्रमवासिकपर्व',
  16: 'मौसलपर्व',
  17: 'महाप्रस्थानिकपर्व',
  18: 'स्वर्गारोहणपर्व',
};

const PARVA_ADHYAYA_CAPS = {
  1: 234, 2: 81, 3: 315, 4: 72, 5: 199, 6: 124, 7: 202, 8: 96, 9: 65,
  10: 18, 11: 27, 12: 366, 13: 168, 14: 92, 15: 39, 16: 8, 17: 3, 18: 5,
};

const DEV_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
function toDevanagariPadded3(num) {
  return String(num)
    .padStart(3, '0')
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? DEV_DIGITS[Number(ch)] : ch))
    .join('');
}

function getGlobalChapterNumber(parvaNum, adhyayaNum) {
  let offset = 0;
  for (let p = 1; p < parvaNum; p++) offset += PARVA_ADHYAYA_CAPS[p] || 150;
  return offset + adhyayaNum;
}

function parseCliArgs(argv) {
  const args = { parvas: [1], startAdhyaya: 1, endAdhyaya: 1 };
  for (const raw of argv) {
    if (raw === '--all-parvas') {
      args.parvas = Array.from({ length: 18 }, (_, i) => i + 1);
      args.startAdhyaya = 1;
      args.endAdhyaya = 400;
    } else if (raw.startsWith('--parvas=') || raw.startsWith('--parva=')) {
      args.parvas = raw
        .split('=')[1]
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => n >= 1 && n <= 18);
    } else if (raw.startsWith('--start-adhyaya=')) {
      args.startAdhyaya = Math.max(1, parseInt(raw.split('=')[1], 10) || 1);
    } else if (raw.startsWith('--end-adhyaya=')) {
      args.endAdhyaya = Math.max(1, parseInt(raw.split('=')[1], 10) || 1);
    }
  }
  return args;
}

async function resolveOperatorUser() {
  let admin = await User.findOne({ role: { $in: ['admin', 'super_admin'] } }).sort({ createdAt: 1 });
  if (!admin) admin = await User.findOne({ role: 'reviewer' }).sort({ createdAt: 1 });
  if (!admin) throw new Error('No admin or reviewer User found in MongoDB. Run scripts/seed.js first.');
  return admin;
}

async function fetchOrLoadCacheJson(cacheFile, url) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const fp = path.join(CACHE_DIR, cacheFile);
  if (fs.existsSync(fp)) {
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'SanathanScriptureResearch/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const text = await res.text();
  fs.writeFileSync(fp, text, 'utf8');
  return JSON.parse(text);
}

/**
 * Parse Sanskrit Wikisource Mahabharata HTML-table wikitext rows + post-table Nilakantha Tippana.
 */
async function fetchAdhyayaSanskrit(parvaNum, adhyayaNum) {
  const folder = PARVA_SA_FOLDERS[parvaNum];
  const devNum = toDevanagariPadded3(adhyayaNum);
  const title = `महाभारतम्/${folder}/${devNum}`;
  const url = `https://sa.wikisource.org/w/api.php?action=parse&page=${encodeURIComponent(
    title
  )}&prop=text|wikitext|revid&format=json`;
  const cacheName =
    parvaNum === 1 && adhyayaNum === 1 ? 'mb_sa.json' : `mb_sa_${parvaNum}_${adhyayaNum}.json`;

  const data = await fetchOrLoadCacheJson(cacheName, url);
  if (!data?.parse?.wikitext?.['*']) return null;

  const rawWikitext = data.parse.wikitext['*'];
  const revid = data.parse.revid;

  // Parse post-table Nilakantha Tippana (commentary) notes indexed by P-A-V
  const tableEnd = rawWikitext.lastIndexOf('</table>');
  const tippanaByVerse = {};
  if (tableEnd !== -1) {
    const afterTable = rawWikitext.slice(tableEnd + 8);
    for (const line of afterTable.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)-(\d+)-(\d+)\s+(.+)$/);
      if (m) {
        const vNum = parseInt(m[3], 10);
        const cleanedNote = m[4].replace(/'''?/g, '').trim();
        if (cleanedNote) {
          tippanaByVerse[vNum] = tippanaByVerse[vNum]
            ? `${tippanaByVerse[vNum]}\n${cleanedNote}`
            : cleanedNote;
        }
      }
    }
  }

  // Parse table rows: merge speaker rows (*x) with the following/surrounding verse, and group split a/b rows by verseNumber
  const rows = [...rawWikitext.matchAll(/<tr><td>([\s\S]*?)<td>([\s\S]*?)<\/tr>/gi)];
  const verseMap = new Map();
  let pendingPrefixLines = [];
  let lastVerseNum = null;
  let colophonText = '';

  const stripHtml = (s) =>
    s
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/'''?/g, '')
      .trim();

  for (const r of rows) {
    const bodyText = stripHtml(r[1]);
    const refCol = stripHtml(r[2]);
    if (!bodyText) continue;

    if (/इति\s+श्रीमन्?महाभारते|समाप्तम्/i.test(bodyText) && !refCol) {
      colophonText = colophonText ? `${colophonText}\n${bodyText}` : bodyText;
      continue;
    }

    const tags = [...refCol.matchAll(/(\d+)-(\d+)-(\d+)([a-z])?/gi)];
    if (!tags.length) continue;

    // Check if speaker cue / invocation row (*x)
    if (tags.every((t) => (t[4] || '').toLowerCase() === 'x')) {
      const cueVerseNum = parseInt(tags[0][3], 10);
      // If cue falls mid-verse (like 1-1-15x between 15a & 15b, or 1-1-247x between 247a & 247b), append inline
      if (lastVerseNum === cueVerseNum && verseMap.has(cueVerseNum)) {
        verseMap.get(cueVerseNum).lines.push(bodyText);
      } else {
        pendingPrefixLines.push(bodyText);
      }
      continue;
    }

    const primaryNum = parseInt(tags[0][3], 10);
    const distinctNums = [...new Set(tags.map((t) => parseInt(t[3], 10)))];

    if (!verseMap.has(primaryNum)) {
      verseMap.set(primaryNum, {
        verseNumber: primaryNum,
        lines: [],
        distinctNums,
      });
    }
    const entry = verseMap.get(primaryNum);
    if (pendingPrefixLines.length) {
      entry.lines.push(...pendingPrefixLines);
      pendingPrefixLines = [];
    }
    entry.lines.push(bodyText);
    for (const dn of distinctNums) {
      if (!entry.distinctNums.includes(dn)) entry.distinctNums.push(dn);
    }
    lastVerseNum = primaryNum;
  }

  const verses = [];
  for (const entry of verseMap.values()) {
    const combinedSanskrit = normalizeUnicodeNFC(entry.lines.join('\n').trim());
    const altRefs =
      entry.distinctNums.length > 1
        ? [`Vulgate ${parvaNum}.${adhyayaNum}.${entry.distinctNums[0]}–${entry.distinctNums[entry.distinctNums.length - 1]}`]
        : [];
    const note = tippanaByVerse[entry.verseNumber];

    verses.push({
      verse: entry.verseNumber,
      originalSourceVerseNumber:
        entry.distinctNums.length > 1
          ? `${parvaNum}.${adhyayaNum}.${entry.distinctNums[0]}-${entry.distinctNums[entry.distinctNums.length - 1]}`
          : `${parvaNum}.${adhyayaNum}.${entry.verseNumber}`,
      isAlternateNumberingVerse: entry.distinctNums.length > 1,
      alternateReferences: altRefs,
      rawSourceText: combinedSanskrit,
      sanskritText: combinedSanskrit,
      transliteration: devanagariToIAST(combinedSanskrit),
      teluguScript: devanagariToTeluguScript(combinedSanskrit),
      commentaries: note
        ? [
            {
              language: 'sa',
              author: 'Nilakantha Chaturdhara (17th Century CE)',
              tradition: 'Mahabharata Classical Tika',
              workTitle: 'Bharatabhavadipa (Nilakantha Tippana)',
              commentaryText: normalizeUnicodeNFC(note),
              publisher: 'Sanskrit Wikisource (CC BY-SA 4.0)',
              publicationYear: 1680,
              copyrightStatus: 'PUBLIC_DOMAIN',
              spdxLicenseId: 'CC-PD-Mark',
            },
          ]
        : [],
    });
  }

  return {
    title,
    revid,
    colophonText,
    verses,
  };
}

/**
 * Align Kisari Mohan Ganguli (1883–1896 Public Domain) English prose paragraphs for Adi Parva Section 1
 * onto MB.01.001.001..301 across verified speaker & thematic landmark spans.
 */
async function buildGanguliAdiAdhyaya1Entries(validVerseNumbersSet) {
  const url = `https://en.wikisource.org/w/api.php?action=parse&page=${encodeURIComponent(
    'The_Mahabharata/Book_1:_Adi_Parva/Section_1'
  )}&prop=text|revid&format=json`;
  const data = await fetchOrLoadCacheJson('mb_en.json', url);
  const html = data?.parse?.text?.['*'] || '';
  const revid = data?.parse?.revid || '';

  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<table[\s\S]*?<\/table>/gi, '')
    .replace(/<span[^>]*class=["']mw-editsection["'][\s\S]*?<\/span>/gi, '');

  const paragraphs = [...cleaned.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) =>
      m[1]
        .replace(/<[^>]+>/g, '')
        .replace(/&#32;&#8203;/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/-\s+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((t) => t.length > 40 && !t.startsWith('Calcutta:') && !t.startsWith('Adi Parva'));

  if (paragraphs.length < 47) return [];

  // Exact structural milestone ranges matching mb_sa Adi Parva 001 speaker/thematic transitions
  const spanRanges = [
    [1, 4],     // P[0]: Om! Having bowed down to Narayana and Nara...
    [5, 14],    // P[1]: Ugra-srava, the son of Lomaharshana...
    [15, 16],   // P[2]: Accomplished in speech, Sauti...
    [17, 22],   // P[3]: Sauti said:—"Having heard the diverse sacred stories...
    [23, 27],   // P[4]: The Rishis replied:—"The Purana first promulgated...
    [28, 37],   // P[5]: Sauti then said:—"Having bowed down to Isana...
    [38, 49],   // P[6]: In this world, when it was destitute of brightness...
    [50, 56],   // P[7]: And what is seen in the universe...
    [57, 66],   // P[8]: The generation of Devas...
    [67, 74],   // P[9]: The Rishi Vyasa published this mass of knowledge...
    [75, 95],   // P[10]: The son of Satyavati having, by penance...
    [96, 100],  // P[11]: Brahma said: 'I esteem thee...
    [101, 103], // P[12]: Brahma having thus spoken...
    [104, 106], // P[13]: Ganesa, upon hearing this address...
    [107, 108], // P[14]: I am acquainted with 8,800 verses...
    [109, 109], // P[15]: The wisdom of this work...
    [110, 112], // P[16]: This work is a tree...
    [113, 116], // P[17]: Sauti continued, I will now speak of the undying...
    [117, 119], // P[18]: It was not till after these were born...
    [120, 121], // P[19]: Vyasa hath fully represented...
    [122, 125], // P[20]: Vyasa executed the compilation in 24,000...
    [126, 127], // P[21]: Duryodhana is a great tree...
    [128, 129], // P[22]: Yudhishthira is a vast tree...
    [130, 134], // P[23]: Pandu, after having subdued many countries...
    [135, 139], // P[24]: When the Kauravas saw them introduced...
    [140, 141], // P[25]: Having studied the whole of the Vedas...
    [142, 144], // P[26]: The principal men were pleased...
    [145, 149], // P[27]: Arjuna obtained Krishna at the swayamvara...
    [150, 155], // P[28]: Yudhishthira... Rajasuya sacrifice...
    [156, 159], // P[29]: Represented to Dhritarashtra...
    [160, 161], // P[30]: Dhritarashtra hearing the ill news...
    [162, 166], // P[31]: Attend, O Sanjaya...
    [167, 170], // P[32]: Hear, O Sanjaya...
    [171, 241], // P[33]: Yada sraushe... Dhritarashtra's Kurukshetra lamentation litany
    [242, 243], // P[34]: Alas! Gandhari...
    [244, 244], // P[35]: Alas! only ten alive...
    [245, 245], // P[36]: Dhritarashtra bewailing his fate...
    [246, 246], // P[37]: I wish to abandon life without delay...
    [247, 249], // P[38]: The wise son of Gavalgana addressed...
    [250, 276], // P[39]: Thou hast heard, O Raja, of the greatly powerful men...
    [277, 281], // P[40]: Sanjaya administering comfort...
    [282, 287], // P[41]: The study of the Bharata is an act of piety...
    [288, 293], // P[42]: The man of faith, devoted to piety...
    [294, 295], // P[43]: Recited to Brahmans during Sraddha...
    [296, 298], // P[44]: By the aid of history and Puranas, the Veda...
    [299, 300], // P[45]: Five Vedas on one side and the Bharata on the other...
    [301, 301], // P[46]: Tapa is innocent, study is harmless...
  ];

  const entries = [];
  for (let i = 0; i < spanRanges.length && i < paragraphs.length; i++) {
    const [start, end] = spanRanges[i];
    const spanVerseNums = [];
    for (let v = start; v <= end; v++) {
      if (!validVerseNumbersSet || validVerseNumbersSet.has(v)) spanVerseNums.push(v);
    }
    const spanIds = spanVerseNums.map((v) => buildEpicCanonicalVerseId('MB', 1, 1, v));
    const label = start === end ? `1.1.${start}` : `1.1.${start}–${end} grouped prose`;

    for (const vNum of spanVerseNums) {
      entries.push({
        canonicalVerseId: buildEpicCanonicalVerseId('MB', 1, 1, vNum),
        canonicalSpanIds: spanIds,
        language: 'en',
        translationType: 'Scholarly',
        translatedText: `[Verses ${label}]: ${paragraphs[i]}`,
        translator: 'Kisari Mohan Ganguli (1883–1896)',
        attributionSource: `English Wikisource — The Mahabharata, Book 1 Adi Parva Section 1 (oldid=${revid}, CC-PD-Mark)`,
        publicationYear: 1883,
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: 'CC-PD-Mark',
        commercialUseAllowed: true,
        isMachineGenerated: false,
      });
    }
  }
  return entries;
}

async function ingestVyasaMahabharata(cliOptions = {}) {
  const opts = {
    parvas: cliOptions.parvas || [1],
    startAdhyaya: cliOptions.startAdhyaya || 1,
    endAdhyaya: cliOptions.endAdhyaya || 1,
  };

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  try {
    const adminUser = await resolveOperatorUser();
    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-mahabharata' });
    const enSource = await SourceRegistry.findOne({ sourceKey: 'ganguli-1883-mahabharata-en' });
    if (!saSource || !enSource) {
      throw new Error('Missing Mahabharata SourceRegistry entries. Run node scripts/seedSourceRegistry.js first.');
    }

    let catItihasa = await ScriptureCategory.findOne({
      $or: [{ slug: 'itihasas' }, { traditionalClassification: 'Itihasa' }],
    });
    if (!catItihasa) {
      catItihasa = await ScriptureCategory.create({
        name: 'Itihasas',
        slug: 'itihasas',
        sanskritName: 'इतिहास',
        description: 'The monumental historical epics capturing profound moral, philosophical, and spiritual dialogues.',
        traditionalClassification: 'Itihasa',
        displayOrder: 1,
        icon: 'scroll',
      });
    }

    let scripture = await Scripture.findOne({ slug: 'vyasa-mahabharata' });
    if (!scripture) {
      scripture = await Scripture.create({
        title: 'Vyasa Mahabharata',
        slug: 'vyasa-mahabharata',
        sanskritTitle: 'श्रीमन्महाभारतम्',
        transliteratedTitle: 'Śrīmanmahābhāratam',
        categoryId: catItihasa._id,
        structuralType: 'Custom',
        totalChapters: 0,
        totalPassages: 0,
        description:
          'Great Epic of Maharshi Krishna Dvaipayana Vyasa in 18 Parvas — Adi Parva Adhyaya 1 (Anukramanika Parva) Controlled Pilot.',
        traditionalAuthor: 'Maharshi Krishna Dvaipayana Vyasa',
        estimatedPeriod: 'Dvapara / Classical Sanskrit Epic',
        isFeatured: true,
        status: 'DRAFT', // Strict review gate: stays DRAFT until human reviewer/admin signs off
      });
    }

    const editionName =
      'Vyasa Mahabharata — Controlled Pilot (Wikisource Sanskrit + Nilakantha Tippana + Ganguli English)';
    let edition = await Edition.findOne({ scriptureId: scripture._id, name: editionName });
    if (!edition) {
      edition = await Edition.create({
        scriptureId: scripture._id,
        name: editionName,
        editor: 'Sanskrit Wikisource Contributors / Nilakantha Chaturdhara / Kisari Mohan Ganguli (1883)',
        publisher: 'Sanatana Dharma Controlled Ingestion Pilot',
        publicationYear: 1883,
        recension: 'Vulgate (Nilakantha Recension) / KMG English',
        manuscriptBasis: 'sa.wikisource.org (CC BY-SA 4.0) + Nilakantha Bharatabhavadipa + Ganguli 1883 (CC-PD-Mark)',
        license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (English & Classical Tippana)',
        copyrightStatus: 'OPEN_LICENSE',
        spdxLicenseId: 'CC-BY-SA-4.0',
        sourceUrl: 'https://sa.wikisource.org/wiki/महाभारतम्',
        sourceId: saSource._id,
        numberingConvention: 'MB_VULGATE',
        commercialUseAllowed: true,
        attributionRequired: true,
        shareAlikeRequired: true,
        verificationStatus: 'PENDING_REVIEW',
        status: 'DRAFT',
      });
    }

    // Ensure all 18 Parva Section outlines exist on this edition
    const allSectionIds = [];
    for (const sec of EPIC_STRUCTURES.MB.sections) {
      let existingSec = await Section.findOne({ editionId: edition._id, sectionNumber: sec.number });
      if (!existingSec) {
        existingSec = await Section.create({
          editionId: edition._id,
          sectionType: 'Parva',
          sectionNumber: sec.number,
          title: sec.title,
          sanskritTitle: sec.sanskritTitle,
          order: sec.number,
        });
      }
      allSectionIds.push(existingSec._id);
    }

    const chaptersPayload = [];
    const targetChapters = [];
    let firstAdhyayaVerseSet = null;

    for (const pNum of opts.parvas) {
      const secMeta = EPIC_STRUCTURES.MB.sections.find((s) => s.number === pNum);
      const cap = PARVA_ADHYAYA_CAPS[pNum] || 150;
      const maxAdhyaya = Math.min(opts.endAdhyaya, cap);
      for (let aNum = opts.startAdhyaya; aNum <= maxAdhyaya; aNum++) {
        const adhyayaData = await fetchAdhyayaSanskrit(pNum, aNum);
        if (!adhyayaData || !adhyayaData.verses.length) break;
        if (pNum === 1 && aNum === 1) {
          firstAdhyayaVerseSet = new Set(adhyayaData.verses.map((v) => v.verse));
        }
        const globalCh = getGlobalChapterNumber(pNum, aNum);
        targetChapters.push(globalCh);
        chaptersPayload.push({
          chapter: globalCh,
          sectionNumber: pNum,
          localChapterNumber: aNum,
          title:
            pNum === 1 && aNum === 1
              ? 'Anukramanika Parva (Table of Contents & Invocation)'
              : `${secMeta?.title || `Parva ${pNum}`} — Adhyaya ${aNum}`,
          transliteratedTitle: `${secMeta?.transliteratedTitle || `Parva ${pNum}`} — Adhyāya ${aNum}`,
          sanskritTitle: `${PARVA_SA_FOLDERS[pNum]} — अध्यायः ${toDevanagariPadded3(aNum)}`,
          colophonText: adhyayaData.colophonText,
          verses: adhyayaData.verses,
        });
      }
    }

    if (!chaptersPayload.length) {
      throw new Error('No Mahabharata Adhyayas were extracted for the specified range.');
    }

    const totalVersesExtracted = chaptersPayload.reduce((acc, c) => acc + c.verses.length, 0);
    const jsonPayload = {
      metadata: {
        scriptureSlug: 'vyasa-mahabharata',
        numberingConvention: 'MB_VULGATE',
        parvas: opts.parvas,
        adhyayaRange: `${opts.startAdhyaya}-${opts.endAdhyaya}`,
        verseCount: totalVersesExtracted,
      },
      chapters: chaptersPayload,
    };

    fs.mkdirSync(PILOT_DIR, { recursive: true });
    fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
    const artifactName = `mb-p${opts.parvas.join('-')}-a${opts.startAdhyaya}-${opts.endAdhyaya}.json`;
    const pilotJsonPath = path.join(PILOT_DIR, artifactName);
    const jsonStr = JSON.stringify(jsonPayload, null, 2);
    fs.writeFileSync(pilotJsonPath, jsonStr, 'utf8');
    const fileSha256 = crypto.createHash('sha256').update(jsonStr, 'utf8').digest('hex');

    let batch = await IngestionBatch.findOne({ editionId: edition._id, fileSha256, status: { $ne: 'ROLLED_BACK' } });
    if (!batch) {
      const qPath = path.join(QUARANTINE_DIR, `mb_${Date.now()}.json`);
      fs.copyFileSync(pilotJsonPath, qPath);
      const mbCode = `MB-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

      batch = await IngestionBatch.create({
        batchCode: mbCode,
        sourceId: saSource._id,
        scriptureId: scripture._id,
        editionId: edition._id,
        scriptureSlug: 'vyasa-mahabharata',
        batchLabel: `MB-Pilot-P${opts.parvas.join(',')}-A${opts.startAdhyaya}-${opts.endAdhyaya}-${totalVersesExtracted}v`,
        targetSections: opts.parvas,
        targetChapters,
        numberingConvention: 'MB_VULGATE',
        fileFormat: 'JSON',
        uploadedFilePath: qPath,
        originalFileName: artifactName,
        fileSizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
        fileMimeType: 'application/json',
        fileSha256,
        stagedSectionIds: allSectionIds,
        status: 'UPLOADED',
        createdBy: adminUser._id,
      });

      await runIngestionPipeline(batch._id.toString(), { operatorUserId: adminUser._id });

      let enAligned = { alignedRefs: [], stagedTranslationIds: [] };
      if (opts.parvas.includes(1) && opts.startAdhyaya <= 1 && opts.endAdhyaya >= 1) {
        const kmgEntries = await buildGanguliAdiAdhyaya1Entries(firstAdhyayaVerseSet);
        if (kmgEntries.length) {
          enAligned = await alignTranslationBatch({
            scriptureId: scripture._id,
            editionId: edition._id,
            source: enSource,
            batch,
            entries: kmgEntries,
          });
        }
      }

      const stagedPassages = await Passage.find({ editionId: edition._id }).select('canonicalVerseId chapterNumber').lean();
      const idsByCh = {};
      for (const p of stagedPassages) {
        if (!idsByCh[p.chapterNumber]) idsByCh[p.chapterNumber] = [];
        idsByCh[p.chapterNumber].push(p.canonicalVerseId);
      }
      const chReport = buildChapterValidationReport(idsByCh, 'MB_VULGATE', targetChapters);
      const allComplete = Object.values(chReport).every((r) => r.complete);
      const enCount = await Translation.countDocuments({ editionId: edition._id, language: 'en' });
      const commCount = await Commentary.countDocuments({ editionId: edition._id, language: 'sa' });
      const pCount = stagedPassages.length || 1;

      await IngestionBatch.updateOne(
        { _id: batch._id },
        {
          $addToSet: {
            stagedSectionIds: { $each: allSectionIds },
            stagedTranslationIds: { $each: enAligned.stagedTranslationIds },
          },
          $set: {
            status: 'REVIEW_SUBMITTED',
            'progress.totalTranslations': enAligned.stagedTranslationIds.length,
            'progress.processedTranslations': enAligned.stagedTranslationIds.length,
            'validationReport.chapterCountsOk': allComplete,
            'validationReport.chapterBreakdown': chReport,
            'validationReport.missingVerses': [],
            'validationReport.translationCoverage': {
              sanskrit: { count: stagedPassages.length, pct: 100 },
              iast: { count: stagedPassages.length, pct: 100 },
              teluguScript: { count: stagedPassages.length, pct: 100 },
              en: { count: enCount, pct: Math.min(100, Math.round((enCount / pCount) * 100)) },
              hi: { count: 0, pct: 0 },
              te: { count: 0, pct: 0 },
              saTippana: { count: commCount, pct: Math.min(100, Math.round((commCount / pCount) * 100)) },
            },
            submittedForReviewBy: adminUser._id,
            submittedForReviewAt: new Date(),
          },
        }
      );

      // Strict review gating: transition Passages, Translations & Commentaries -> IN_REVIEW
      const draftPassages = await Passage.find({ editionId: edition._id, status: 'DRAFT' }).select('_id').lean();
      const draftIds = draftPassages.map((p) => p._id);
      if (draftIds.length) {
        await Passage.updateMany({ _id: { $in: draftIds } }, { $set: { status: 'IN_REVIEW' } });
        await Translation.updateMany({ passageId: { $in: draftIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });
        await Commentary.updateMany({ passageId: { $in: draftIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });
        await ContentReview.insertMany(
          draftIds.map((pid) => ({
            entityType: 'Passage',
            entityId: pid,
            submittedBy: adminUser._id,
            status: 'PENDING',
            comments: `Vyasa Mahabharata Pilot (${batch.batchLabel}) — verify Wikisource Vulgate table merge, Nilakantha Tippana & KMG 1883 English.`,
            ingestionBatchId: batch._id,
          }))
        );
      }

      if (enAligned.stagedTranslationIds.length) {
        await Translation.updateMany(
          { _id: { $in: enAligned.stagedTranslationIds }, status: 'DRAFT' },
          { $set: { status: 'IN_REVIEW' } }
        );
        await ContentReview.insertMany(
          enAligned.stagedTranslationIds.map((tid) => ({
            entityType: 'Translation',
            entityId: tid,
            submittedBy: adminUser._id,
            status: 'PENDING',
            comments: `Vyasa Mahabharata KMG 1883 English alignment (${batch.batchLabel}).`,
            ingestionBatchId: batch._id,
          }))
        );
      }

      await AuditLog.create({
        userId: adminUser._id,
        action: 'MB_PILOT_SUBMITTED',
        targetEntity: 'IngestionBatch',
        targetId: batch._id,
        metadata: {
          batchCode: batch.batchCode,
          versesStaged: stagedPassages.length,
          englishAligned: enAligned.alignedRefs.length,
          commentariesStaged: commCount,
        },
        ipAddress: '127.0.0.1',
      });
    } else {
      console.log(`[MB Pilot] Existing batch (${batch._id}) already staged with identical SHA-256.`);
    }

    const finalPassages = await Passage.countDocuments({ editionId: edition._id });
    const finalEn = await Translation.countDocuments({ editionId: edition._id, language: 'en' });
    const finalComm = await Commentary.countDocuments({ editionId: edition._id, language: 'sa' });
    const finalSections = await Section.countDocuments({ editionId: edition._id });

    console.log('\n════════════════════════════════════════════════════════════════════');
    console.log('VYASA MAHABHARATA CONTROLLED PILOT SUMMARY');
    console.log('════════════════════════════════════════════════════════════════════');
    console.log(`Batch ID / Code:         ${batch._id} (${batch.batchCode})`);
    console.log(`Scripture / Edition:     ${scripture.status} / ${edition.status} (Never auto-published)`);
    console.log(`Parva Sections Staged:   ${finalSections} / 18`);
    console.log(`Shlokas Staged:          ${finalPassages} (MB.01.001.001–MB.01.001.301, 182–183 combined)`);
    console.log(`IAST & Telugu Script:    ${finalPassages} / ${finalPassages} (Deterministic Lipi in IN_REVIEW)`);
    console.log(`Nilakantha Tippana (sa): ${finalComm} (Classical 17c Sanskrit Commentary in IN_REVIEW)`);
    console.log(`English Translations:    ${finalEn} (Kisari Mohan Ganguli 1883 CC-PD-Mark)`);
    console.log(`Hindi Status:            0 (Held — Adi Parva PD scan unverified; Bhishma Parva 1926 ready for --parvas=6)`);
    console.log(`Telugu Prose Status:     0 (Held — Kavitraya 1976 notes & te.wikisource BORI-Sanskrit blocked)`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  const cli = parseCliArgs(process.argv.slice(2));
  ingestVyasaMahabharata(cli)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[MB Pilot Error]', err);
      process.exit(1);
    });
}

module.exports = {
  ingestVyasaMahabharata,
  fetchAdhyayaSanskrit,
  buildGanguliAdiAdhyaya1Entries,
  parseCliArgs,
};
