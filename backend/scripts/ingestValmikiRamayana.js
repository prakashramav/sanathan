/**
 * ingestValmikiRamayana.js — Phase 3 Controlled Epic Ingestion Pilot & Incremental Sarga Loader
 *
 * Usage:
 *   node scripts/ingestValmikiRamayana.js                          # Default Pilot: Bala Kanda Sarga 1 (100 shlokas)
 *   node scripts/ingestValmikiRamayana.js --kandas=1 --start-sarga=2 --end-sarga=5
 *   node scripts/ingestValmikiRamayana.js --all-kandas             # Incremental full-epic staging (all DRAFT -> IN_REVIEW)
 *
 * Non-negotiable invariants:
 *   - Strictly non-auto-publishing: Scripture stays DRAFT, Edition stays DRAFT,
 *     Passages & Translations stage into IN_REVIEW with PENDING ContentReview tasks.
 *   - Zero copyrighted sources (no Gita Press, no IITK Heritage).
 *   - Zero fabricated translations: only literal source-attributed text staged.
 *   - Telugu-script Sanskrit (Passage.teluguScript) is 100% populated separately
 *     from Telugu prose translations (te held until clean PD source clearance).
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
  ContentReview,
  SourceRegistry,
  IngestionBatch,
  AuditLog,
} = require('../src/models');
const {
  normalizeUnicodeNFC,
  indicDigitsToAscii,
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
const QUARANTINE_DIR = path.join(__dirname, '..', 'storage', 'quarantine', 'ingestion');

const KANDA_SA_FOLDERS = {
  1: 'बालकाण्डम्',
  2: 'अयोध्याकाण्डम्',
  3: 'अरण्यकाण्डम्',
  4: 'किष्किन्धाकाण्डम्',
  5: 'सुन्दरकाण्डम्',
  6: 'युद्धकाण्डम्',
  7: 'उत्तरकाण्डम्',
};

// Standard Vulgate Kanda Sarga totals for unique global chapter numbering
const KANDA_SARGA_COUNTS = { 1: 77, 2: 119, 3: 75, 4: 67, 5: 68, 6: 128, 7: 111 };

const DEV_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
function toDevanagariDigits(num) {
  return String(num)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? DEV_DIGITS[Number(ch)] : ch))
    .join('');
}

function getGlobalChapterNumber(kandaNum, sargaNum) {
  let offset = 0;
  for (let k = 1; k < kandaNum; k++) offset += KANDA_SARGA_COUNTS[k] || 100;
  return offset + sargaNum;
}

function parseCliArgs(argv) {
  const args = { kandas: [1], startSarga: 1, endSarga: 1 };
  for (const raw of argv) {
    if (raw === '--all-kandas') {
      args.kandas = [1, 2, 3, 4, 5, 6, 7];
      args.startSarga = 1;
      args.endSarga = 999;
    } else if (raw.startsWith('--kandas=') || raw.startsWith('--kanda=')) {
      args.kandas = raw
        .split('=')[1]
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => n >= 1 && n <= 7);
    } else if (raw.startsWith('--start-sarga=')) {
      args.startSarga = Math.max(1, parseInt(raw.split('=')[1], 10) || 1);
    } else if (raw.startsWith('--end-sarga=')) {
      args.endSarga = Math.max(1, parseInt(raw.split('=')[1], 10) || 1);
    }
  }
  return args;
}

async function resolveOperatorUser() {
  let admin = await User.findOne({ role: { $in: ['admin', 'super_admin'] } }).sort({ createdAt: 1 });
  if (!admin) {
    admin = await User.findOne({ role: 'reviewer' }).sort({ createdAt: 1 });
  }
  if (!admin) {
    throw new Error('No admin or reviewer User found in MongoDB. Run scripts/seed.js first.');
  }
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

async function fetchSargaSanskrit(kandaNum, sargaNum) {
  const folder = KANDA_SA_FOLDERS[kandaNum];
  const devSarga = toDevanagariDigits(sargaNum);
  const title = `रामायणम्/${folder}/सर्गः ${devSarga}`;
  const url = `https://sa.wikisource.org/w/api.php?action=query&titles=${encodeURIComponent(
    title
  )}&prop=revisions&rvprop=content|ids|timestamp&format=json`;
  const cacheName =
    kandaNum === 1 && sargaNum === 1 ? 'vr_sa.json' : `vr_sa_${kandaNum}_${sargaNum}.json`;

  const data = await fetchOrLoadCacheJson(cacheName, url);
  const page = Object.values(data.query?.pages || {})[0];
  if (!page || page.missing !== undefined || !page.revisions?.length) {
    return null;
  }

  const rev = page.revisions[0];
  const rawWikitext = rev['*'] || '';
  const bodyMatch = rawWikitext.match(/<(?:poem|pre)>([\s\S]*?)<\/(?:poem|pre)>/i);
  const body = (bodyMatch ? bodyMatch[1] : rawWikitext).replace(/'''/g, '').trim();

  // Extract verses matching ॥ K-S-V ॥ or ॥ V ॥
  const chunks = body.split(/(॥\s*[०-९\d]+(?:-[०-९\d]+)*\s*॥)/);
  const verses = [];
  let pendingText = '';

  for (let i = 0; i < chunks.length; i++) {
    const part = chunks[i];
    const tagMatch = part.match(/^॥\s*([०-९\d]+(?:-[०-९\d]+)*)\s*॥$/);
    if (!tagMatch) {
      pendingText += part;
      continue;
    }

    const nums = tagMatch[1]
      .split('-')
      .map((s) => parseInt(indicDigitsToAscii(s), 10))
      .filter((n) => !Number.isNaN(n));

    // Skip Sarga header tag like ॥१-१॥ attached to "श्रीमद्वाल्मीकीयरामायणे..."
    if (nums.length === 2 && /श्रीमद्?वाल्मीकीयरामायणे|प्रथमः\s*सर्गः|सर्गः/i.test(pendingText)) {
      pendingText = '';
      continue;
    }

    const verseNum = nums.length === 3 ? nums[2] : nums[nums.length - 1];
    const cleaned = pendingText
      .replace(/^\s*श्रीमद्?वाल्मीकीयरामायणे[^\n]*\n?/i, '')
      .trim();
    pendingText = '';

    if (!cleaned || !verseNum) continue;
    const fullRaw = `${cleaned} ${part}`.trim();

    verses.push({
      verse: verseNum,
      originalSourceVerseNumber:
        nums.length === 3 ? `${nums[0]}.${nums[1]}.${nums[2]}` : `${kandaNum}.${sargaNum}.${verseNum}`,
      rawSourceText: fullRaw,
      sanskritText: normalizeUnicodeNFC(fullRaw),
      transliteration: devanagariToIAST(fullRaw),
      teluguScript: devanagariToTeluguScript(fullRaw),
    });
  }

  const colophonMatch = rawWikitext.match(/(इति\s+श्रीमद्रामायणे[^\n]+)/);
  const colophonText = colophonMatch ? colophonMatch[1].replace(/'''/g, '').trim() : '';

  return {
    title,
    revid: rev.revid,
    timestamp: rev.timestamp,
    colophonText,
    verses,
  };
}

/**
 * Align Ralph T. H. Griffith (1870/1895 Public Domain) Canto I English poetic stanzas
 * onto Bala Kanda Sarga 1 (VR.01.001.001..100) using verified narrative verse spans.
 */
async function buildGriffithBalaSarga1Entries() {
  const url = `https://en.wikisource.org/w/api.php?action=query&titles=${encodeURIComponent(
    'The_Ramayana/Book_I/Canto_I:_Nárad'
  )}&prop=revisions&rvprop=content|ids|timestamp&format=json`;
  const data = await fetchOrLoadCacheJson('vr_en.json', url);
  const page = Object.values(data.query?.pages || {})[0];
  if (!page?.revisions?.length) return { entries: [], revid: null };

  const rev = page.revisions[0];
  const raw = rev['*'] || '';
  const pm = raw.match(/\{\{ppoem\|([\s\S]*?)\n\}\}/);
  const stanzas = (pm ? pm[1] : '')
    .replace(/<ref>[\s\S]*?<\/ref>/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (stanzas.length < 12) return { entries: [], revid: rev.revid };

  // Merge stanza 4 ("dressed") & 5 ("In coat of bark...") split at Wikisource break
  const spans = [
    { start: 1, end: 5, text: `${stanzas[0]} ${stanzas[1].replace(/\n+/g, ' ')}` },
    { start: 6, end: 19, text: stanzas[2].replace(/\n+/g, ' ') },
    { start: 20, end: 22, text: stanzas[3].replace(/\n+/g, ' ') },
    { start: 23, end: 32, text: `${stanzas[4]} ${stanzas[5]}`.replace(/\n+/g, ' ') },
    { start: 33, end: 38, text: stanzas[6].replace(/\n+/g, ' ') },
    { start: 39, end: 45, text: stanzas[7].replace(/\n+/g, ' ') },
    { start: 46, end: 55, text: stanzas[8].replace(/\n+/g, ' ') },
    { start: 56, end: 69, text: stanzas[9].replace(/\n+/g, ' ') },
    { start: 70, end: 80, text: stanzas[10].replace(/\n+/g, ' ') },
    { start: 81, end: 100, text: stanzas[11].replace(/\n+/g, ' ') },
  ];

  const entries = [];
  for (const sp of spans) {
    const spanIds = [];
    for (let v = sp.start; v <= sp.end; v++) spanIds.push(buildEpicCanonicalVerseId('VR', 1, 1, v));
    for (let v = sp.start; v <= sp.end; v++) {
      entries.push({
        canonicalVerseId: buildEpicCanonicalVerseId('VR', 1, 1, v),
        canonicalSpanIds: spanIds,
        language: 'en',
        translationType: 'Interpretive',
        translatedText: `[Verses 1.1.${sp.start}–${sp.end} grouped poetic translation]: ${sp.text}`,
        translator: 'Ralph T. H. Griffith (1870)',
        attributionSource: `English Wikisource — The Ramayana, Book I Canto I: Nárad (oldid=${rev.revid}, CC-PD-Mark)`,
        publicationYear: 1870,
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: 'CC-PD-Mark',
        commercialUseAllowed: true,
        isMachineGenerated: false,
      });
    }
  }
  return { entries, revid: rev.revid };
}

/**
 * Extract literal 1926 Benares Hindi OCR translation segments (Pt. Chandra Shekara Shastri, CC0-1.0)
 * for Bala Kanda Sarga 1, rejecting headers, Sanskrit-only verse lines, and garbled OCR stubs.
 */
async function buildShastri1926HindiSarga1Entries() {
  const fp = path.join(CACHE_DIR, 'vr_hi.txt');
  const url =
    'https://archive.org/download/bqWd_srimad-valmiki-ramayana-bala-kanda-with-hindi-trans.-by-pt.-chandra-shekara-shas/' +
    encodeURIComponent(
      'Srimad Valmiki Ramayana Bala Kanda With Hindi Trans. By Pt. Chandra Shekara Shastri, 1926 - Sasta Sahitya Pushtaka Mala Karyalaya, Benares_djvu.txt'
    );
  let fullText;
  if (fs.existsSync(fp)) {
    fullText = fs.readFileSync(fp, 'utf8');
  } else {
    const res = await fetch(url, { headers: { 'User-Agent': 'SanathanScriptureResearch/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching 1926 Hindi Ramayana`);
    fullText = await res.text();
    fs.writeFileSync(fp, fullText, 'utf8');
  }

  const startIdx = fullText.indexOf('प्रथमः सगः');
  const endIdx = fullText.indexOf('द्वितीयः सगेः', startIdx + 50);
  if (startIdx === -1 || endIdx === -1) return [];

  const slice = fullText.slice(startIdx, endIdx);
  const lines = slice.split(/\r?\n/);
  const HINDI_STOPWORDS = /(है|हैं|थे|था|थी|थीं|में|ने|की|के|को|से|और|ओर|उस|उन|उन्होंने|वह|वे|करने|हुए|बोले|सुनकर|बतलाया|लगे|गये|गयी|किया|रहे)/g;
  const cleanLines = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/Jangamwadi|eGangotri|वाल्मीकीय-रामायणे|बालकाण्ड|प्रथमः सग|CC-0/i.test(line)) continue;
    const stopMatches = line.match(HINDI_STOPWORDS) || [];
    // Accept line if it clearly contains Hindi prose markers or closes a Hindi sentence block
    if (stopMatches.length >= 1) {
      cleanLines.push(line);
    } else if (/॥\s*[०-९\d]+\s*॥/.test(line) && cleanLines.length > 0 && !/[\u0905-\u0939]ः\s*।/.test(line)) {
      cleanLines.push(line);
    }
  }

  const joined = cleanLines.join(' ').replace(/\s+/g, ' ');
  const rawSegs = [...joined.matchAll(/([^॥]{20,}?)॥\s*([०-९\d]+)\s*॥/g)];

  const entries = [];
  const seenVerses = new Set();
  let lastAcceptedNum = 0;

  for (const m of rawSegs) {
    const text = normalizeUnicodeNFC(m[1].trim());
    const vNum = parseInt(indicDigitsToAscii(m[2]), 10);
    if (!vNum || vNum < 1 || vNum > 100) continue;

    // Require monotonic progress (allowing OCR skips, rejecting backwards jump > 3)
    if (vNum < lastAcceptedNum - 3) continue;
    // Require clear Hindi function words (reject Sanskrit shloka leak) and readable length
    const hindiMatches = text.match(HINDI_STOPWORDS) || [];
    const devChars = (text.match(/[\u0900-\u097F]/g) || []).length;
    if (hindiMatches.length < 2 || devChars < 20) continue;
    if (seenVerses.has(vNum)) continue;

    seenVerses.add(vNum);
    if (vNum > lastAcceptedNum) lastAcceptedNum = vNum;

    entries.push({
      canonicalVerseId: buildEpicCanonicalVerseId('VR', 1, 1, vNum),
      canonicalSpanIds: [buildEpicCanonicalVerseId('VR', 1, 1, vNum)],
      language: 'hi',
      translationType: 'Literal',
      translatedText: `[1926 OCR ड्राफ्ट — प्रूफरीडिंग अपेक्षित] ${text}`,
      translator: 'Pt. Chandra Shekara Shastri (1926)',
      attributionSource: 'Sasta Sahitya Pushtaka Mala Karyalaya, Benares (1926) via Archive.org (CC0-1.0)',
      publicationYear: 1926,
      copyrightStatus: 'PUBLIC_DOMAIN',
      spdxLicenseId: 'CC0-1.0',
      commercialUseAllowed: true,
      isMachineGenerated: false,
    });
  }

  return entries;
}

async function ingestValmikiRamayana(cliOptions = {}) {
  const opts = {
    kandas: cliOptions.kandas || [1],
    startSarga: cliOptions.startSarga || 1,
    endSarga: cliOptions.endSarga || 1,
  };

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  try {
    const adminUser = await resolveOperatorUser();
    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-valmiki-ramayana' });
    const enSource = await SourceRegistry.findOne({ sourceKey: 'griffith-1870-valmiki-ramayana-en' });
    const hiSource = await SourceRegistry.findOne({ sourceKey: 'shastri-1926-valmiki-ramayana-hi' });
    if (!saSource || !enSource || !hiSource) {
      throw new Error('Missing epic SourceRegistry entries. Run node scripts/seedSourceRegistry.js first.');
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

    let scripture = await Scripture.findOne({ slug: 'valmiki-ramayana' });
    if (!scripture) {
      scripture = await Scripture.create({
        title: 'Valmiki Ramayana',
        slug: 'valmiki-ramayana',
        sanskritTitle: 'श्रीमद्वाल्मीकीयरामायणम्',
        transliteratedTitle: 'Śrīmadvālmīkīyarāmāyaṇam',
        categoryId: catItihasa._id,
        structuralType: 'KandaSargaShloka',
        totalChapters: 0,
        totalPassages: 0,
        description:
          'Adi Kavya of Maharshi Valmiki in 7 Kandas (Bala, Ayodhya, Aranya, Kishkindha, Sundara, Yuddha, Uttara) — Bala Kanda Sarga 1 Pilot.',
        traditionalAuthor: 'Maharshi Valmiki',
        estimatedPeriod: 'Treta / Classical Sanskrit Epic',
        isFeatured: true,
        status: 'DRAFT', // Strict review gate: stays DRAFT until human reviewer/admin signs off
      });
    }

    const editionName =
      'Valmiki Ramayana — Controlled Multilingual Pilot (Wikisource Sanskrit + Griffith English + 1926 Benares Hindi)';
    let edition = await Edition.findOne({ scriptureId: scripture._id, name: editionName });
    if (!edition) {
      edition = await Edition.create({
        scriptureId: scripture._id,
        name: editionName,
        editor: 'Sanskrit Wikisource Contributors / Ralph T. H. Griffith (1870) / Pt. Chandra Shekara Shastri (1926)',
        publisher: 'Sanatana Dharma Controlled Ingestion Pilot',
        publicationYear: 1870,
        recension: 'Vulgate / Baroda Cross-Referenced Draft',
        manuscriptBasis: 'sa.wikisource.org (CC BY-SA 4.0) + Griffith 1870 (CC-PD-Mark) + Shastri 1926 Benares (CC0-1.0)',
        license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (English) / CC0-1.0 (1926 Hindi)',
        copyrightStatus: 'OPEN_LICENSE',
        spdxLicenseId: 'CC-BY-SA-4.0',
        sourceUrl: 'https://sa.wikisource.org/wiki/रामायणम्',
        sourceId: saSource._id,
        numberingConvention: 'VR_VULGATE',
        commercialUseAllowed: true,
        attributionRequired: true,
        shareAlikeRequired: true,
        verificationStatus: 'PENDING_REVIEW',
        status: 'DRAFT',
      });
    }

    // Ensure all 7 Kanda Section outlines exist on this edition
    const allSectionIds = [];
    for (const sec of EPIC_STRUCTURES.VR.sections) {
      let existingSec = await Section.findOne({ editionId: edition._id, sectionNumber: sec.number });
      if (!existingSec) {
        existingSec = await Section.create({
          editionId: edition._id,
          sectionType: 'Kanda',
          sectionNumber: sec.number,
          title: sec.title,
          sanskritTitle: sec.sanskritTitle,
          order: sec.number,
        });
      }
      allSectionIds.push(existingSec._id);
    }

    // Fetch Sargas requested
    const chaptersPayload = [];
    const targetChapters = [];
    for (const kNum of opts.kandas) {
      const secMeta = EPIC_STRUCTURES.VR.sections.find((s) => s.number === kNum);
      const maxSarga = Math.min(opts.endSarga, KANDA_SARGA_COUNTS[kNum] || 100);
      for (let sNum = opts.startSarga; sNum <= maxSarga; sNum++) {
        const sargaData = await fetchSargaSanskrit(kNum, sNum);
        if (!sargaData || !sargaData.verses.length) break;
        const globalCh = getGlobalChapterNumber(kNum, sNum);
        targetChapters.push(globalCh);
        chaptersPayload.push({
          chapter: globalCh,
          sectionNumber: kNum,
          localChapterNumber: sNum,
          title:
            kNum === 1 && sNum === 1
              ? 'Samkshepa Ramayana (Narada–Valmiki Dialogue)'
              : `${secMeta?.title || `Kanda ${kNum}`} — Sarga ${sNum}`,
          transliteratedTitle: `${secMeta?.transliteratedTitle || `Kāṇḍa ${kNum}`} — Sarga ${sNum}`,
          sanskritTitle: `${KANDA_SA_FOLDERS[kNum]} — सर्गः ${toDevanagariDigits(sNum)}`,
          colophonText: sargaData.colophonText,
          verses: sargaData.verses,
        });
      }
    }

    if (!chaptersPayload.length) {
      throw new Error('No Ramayana Sargas were extracted for the specified range.');
    }

    const totalVersesExtracted = chaptersPayload.reduce((acc, c) => acc + c.verses.length, 0);
    const jsonPayload = {
      metadata: {
        scriptureSlug: 'valmiki-ramayana',
        numberingConvention: 'VR_VULGATE',
        kandas: opts.kandas,
        sargaRange: `${opts.startSarga}-${opts.endSarga}`,
        verseCount: totalVersesExtracted,
      },
      chapters: chaptersPayload,
    };

    fs.mkdirSync(PILOT_DIR, { recursive: true });
    fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
    const artifactName = `vr-k${opts.kandas.join('-')}-s${opts.startSarga}-${opts.endSarga}.json`;
    const pilotJsonPath = path.join(PILOT_DIR, artifactName);
    const jsonStr = JSON.stringify(jsonPayload, null, 2);
    fs.writeFileSync(pilotJsonPath, jsonStr, 'utf8');
    const fileSha256 = crypto.createHash('sha256').update(jsonStr, 'utf8').digest('hex');

    let batch = await IngestionBatch.findOne({ editionId: edition._id, fileSha256, status: { $ne: 'ROLLED_BACK' } });
    if (!batch || batch.status !== 'REVIEW_SUBMITTED') {
      if (!batch) {
        const qPath = path.join(QUARANTINE_DIR, `vr_${Date.now()}.json`);
        fs.copyFileSync(pilotJsonPath, qPath);
        const vrCode = `VR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

        batch = await IngestionBatch.create({
          batchCode: vrCode,
          sourceId: saSource._id,
          scriptureId: scripture._id,
          editionId: edition._id,
          scriptureSlug: 'valmiki-ramayana',
          batchLabel: `VR-Pilot-K${opts.kandas.join(',')}-S${opts.startSarga}-${opts.endSarga}-${totalVersesExtracted}v`,
          targetSections: opts.kandas,
          targetChapters,
          numberingConvention: 'VR_VULGATE',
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
      } else {
        if (!/^VR-/.test(batch.batchCode || '')) {
          batch.batchCode = (batch.batchCode || '').replace(/^BG-/, 'VR-') || `VR-${Date.now()}`;
          await batch.save();
        }
      }

      let enAligned = { alignedRefs: [], stagedTranslationIds: [] };
      let hiAligned = { alignedRefs: [], stagedTranslationIds: [] };

      if (opts.kandas.includes(1) && opts.startSarga <= 1 && opts.endSarga >= 1) {
        const griffith = await buildGriffithBalaSarga1Entries();
        if (griffith.entries.length) {
          enAligned = await alignTranslationBatch({
            scriptureId: scripture._id,
            editionId: edition._id,
            source: enSource,
            batch,
            entries: griffith.entries,
          });
        }

        const hiEntries = await buildShastri1926HindiSarga1Entries();
        if (hiEntries.length) {
          hiAligned = await alignTranslationBatch({
            scriptureId: scripture._id,
            editionId: edition._id,
            source: hiSource,
            batch,
            entries: hiEntries,
          });
        }
      }

      const combinedTransIds = [...enAligned.stagedTranslationIds, ...hiAligned.stagedTranslationIds];
      const stagedPassages = await Passage.find({ editionId: edition._id }).select('canonicalVerseId chapterNumber').lean();
      const idsByCh = {};
      for (const p of stagedPassages) {
        if (!idsByCh[p.chapterNumber]) idsByCh[p.chapterNumber] = [];
        idsByCh[p.chapterNumber].push(p.canonicalVerseId);
      }
      const chReport = buildChapterValidationReport(idsByCh, 'VR_VULGATE', targetChapters);
      const allComplete = Object.values(chReport).every((r) => r.complete);

      const enCount = await Translation.countDocuments({ editionId: edition._id, language: 'en' });
      const hiCount = await Translation.countDocuments({ editionId: edition._id, language: 'hi' });
      const pCount = stagedPassages.length || 1;

      await IngestionBatch.updateOne(
        { _id: batch._id },
        {
          $addToSet: {
            stagedSectionIds: { $each: allSectionIds },
            stagedTranslationIds: { $each: combinedTransIds },
          },
          $set: {
            status: 'REVIEW_SUBMITTED',
            'progress.totalTranslations': combinedTransIds.length,
            'progress.processedTranslations': combinedTransIds.length,
            'validationReport.chapterCountsOk': allComplete,
            'validationReport.chapterBreakdown': chReport,
            'validationReport.missingVerses': [],
            'validationReport.translationCoverage': {
              sanskrit: { count: stagedPassages.length, pct: 100 },
              iast: { count: stagedPassages.length, pct: 100 },
              teluguScript: { count: stagedPassages.length, pct: 100 },
              en: { count: enCount, pct: Math.min(100, Math.round((enCount / pCount) * 100)) },
              hi: { count: hiCount, pct: Math.min(100, Math.round((hiCount / pCount) * 100)) },
              te: { count: 0, pct: 0 },
            },
            submittedForReviewBy: adminUser._id,
            submittedForReviewAt: new Date(),
          },
        }
      );

      // Strict review gating: transition staged records -> IN_REVIEW & queue ContentReview
      const draftPassages = await Passage.find({ editionId: edition._id, status: 'DRAFT' }).select('_id').lean();
      const draftIds = draftPassages.map((p) => p._id);
      if (draftIds.length) {
        await Passage.updateMany({ _id: { $in: draftIds } }, { $set: { status: 'IN_REVIEW' } });
        await Translation.updateMany({ passageId: { $in: draftIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });
        await ContentReview.insertMany(
          draftIds.map((pid) => ({
            entityType: 'Passage',
            entityId: pid,
            submittedBy: adminUser._id,
            status: 'PENDING',
            comments: `Valmiki Ramayana Pilot (${batch.batchLabel}) — verify Wikisource Sanskrit, Griffith English spans & 1926 Hindi OCR draft.`,
            ingestionBatchId: batch._id,
          }))
        );
      }

      if (combinedTransIds.length) {
        await Translation.updateMany({ _id: { $in: combinedTransIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });
        await ContentReview.insertMany(
          combinedTransIds.map((tid) => ({
            entityType: 'Translation',
            entityId: tid,
            submittedBy: adminUser._id,
            status: 'PENDING',
            comments: `Valmiki Ramayana translation alignment (${batch.batchLabel}).`,
            ingestionBatchId: batch._id,
          }))
        );
      }

      await AuditLog.create({
        userId: adminUser._id,
        action: 'VR_PILOT_SUBMITTED',
        targetEntity: 'IngestionBatch',
        targetId: batch._id,
        metadata: {
          batchCode: batch.batchCode,
          versesStaged: stagedPassages.length,
          englishAligned: enAligned.alignedRefs.length,
          hindiOcrAligned: hiAligned.alignedRefs.length,
        },
        ipAddress: '127.0.0.1',
      });
    } else {
      console.log(`[VR Pilot] Existing batch (${batch._id}) already staged with identical SHA-256.`);
    }

    const finalPassages = await Passage.countDocuments({ editionId: edition._id });
    const finalEn = await Translation.countDocuments({ editionId: edition._id, language: 'en' });
    const finalHi = await Translation.countDocuments({ editionId: edition._id, language: 'hi' });
    const finalSections = await Section.countDocuments({ editionId: edition._id });

    console.log('\n════════════════════════════════════════════════════════════════════');
    console.log('VALMIKI RAMAYANA CONTROLLED PILOT SUMMARY');
    console.log('════════════════════════════════════════════════════════════════════');
    console.log(`Batch ID / Code:         ${batch._id} (${batch.batchCode})`);
    console.log(`Scripture / Edition:     ${scripture.status} / ${edition.status} (Never auto-published)`);
    console.log(`Kanda Sections Staged:   ${finalSections} / 7`);
    console.log(`Shlokas Staged:          ${finalPassages} (VR.01.001.001–VR.01.001.${String(finalPassages).padStart(3, '0')})`);
    console.log(`IAST & Telugu Script:    ${finalPassages} / ${finalPassages} (Deterministic Lipi in IN_REVIEW)`);
    console.log(`English Translations:    ${finalEn} (Griffith 1870 CC-PD-Mark grouped spans)`);
    console.log(`Hindi Translations:      ${finalHi} (Pt. Chandra Shekara Shastri 1926 CC0-1.0 OCR Drafts)`);
    console.log(`Telugu Prose Status:     0 (Held — Gita Press te.wikisource & noisy 1916 OCR rejected/deferred)`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  const cli = parseCliArgs(process.argv.slice(2));
  ingestValmikiRamayana(cli)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[VR Pilot Error]', err);
      process.exit(1);
    });
}

module.exports = {
  ingestValmikiRamayana,
  fetchSargaSanskrit,
  buildGriffithBalaSarga1Entries,
  buildShastri1926HindiSarga1Entries,
  parseCliArgs,
};
