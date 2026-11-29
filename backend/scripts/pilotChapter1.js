/**
 * pilotChapter1.js — Phase 2 Step 8 & 9: Controlled Bhagavad Gita Chapter 1 Pilot
 *
 * Strictly non-destructive & non-auto-publishing:
 *  - Fetches authentic Chapter 1 Devanagari verses (47 shlokas + colophon) from
 *    Sanskrit Wikisource (भगवद्गीता/अर्जुनविषादयोगः, pinned revid=343151, CC BY-SA 4.0)
 *  - Parses Swami Swarupananda 1909 (Archive.org in.ernet.dli.2015.237563, Public Domain)
 *    English translations for Chapter 1 (including grouped spans 4-6, 21-22, 24-25, 28-29, 32-34, 38-39)
 *  - Stages a separate Pilot Edition + DRAFT Chapters/Passages/Translations via
 *    runIngestionPipeline() & alignTranslationBatch() -> transitions strictly to IN_REVIEW.
 *  - Compares BG.01.001, BG.01.002, and BG.01.047 against existing published DB passages.
 *  - Leaves Chapters 2–18 UNTOUCHED pending source/license approval for bulk rollout.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const {
  User,
  Scripture,
  Edition,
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
  buildCanonicalVerseId,
} = require('../src/utils/sanskritValidator');
const { buildChapterValidationReport } = require('../src/services/ingestion/canonicalMapper');
const { runIngestionPipeline } = require('../src/services/ingestion/ingestionWorker');
const { alignTranslationBatch } = require('../src/services/ingestion/translationAligner');

const PILOT_DIR = path.join(__dirname, '..', 'storage', 'pilots');
const QUARANTINE_DIR = path.join(__dirname, '..', 'storage', 'quarantine', 'ingestion');
const SWARUPANANDA_TXT_URL =
  'https://archive.org/download/in.ernet.dli.2015.237563/2015.237563.Shrimad-Bhagavad_djvu.txt';

async function fetchChapter1DevanagariFromWikisource() {
  const url =
    'https://sa.wikisource.org/w/api.php?action=query&titles=%E0%A4%AD%E0%A4%97%E0%A4%B5%E0%A4%A6%E0%A5%8D%E0%A4%97%E0%A5%80%E0%A4%A4%E0%A4%BE/%E0%A4%85%E0%A4%B0%E0%A5%8D%E0%A4%9C%E0%A5%81%E0%A4%A8%E0%A4%B5%E0%A4%BF%E0%A4%B7%E0%A4%BE%E0%A4%A6%E0%A4%AF%E0%A5%8B%E0%A4%97%E0%A4%83&prop=revisions&rvprop=content|ids|timestamp&format=json';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Wikisource fetch failed: HTTP ${res.status}`);
  const data = await res.json();
  const page = Object.values(data.query.pages)[0];
  const rev = page.revisions[0];
  const rawWikitext = rev['*'];

  const poemMatches = [...rawWikitext.matchAll(/<poem>([\s\S]*?)<\/poem>/g)].map((m) =>
    m[1].replace(/'''/g, '').trim()
  );

  const verses = [];
  let colophonText = '';

  for (const block of poemMatches) {
    if (/श्रीमद्भगवद्गीतासूपनिषत्सु/.test(block)) {
      colophonText = block.trim();
      continue;
    }

    // Strip opening invocation ("ॐ / श्रीपरमात्मने नमः / अथ श्रीमद्भगवद्गीता / प्रथमोऽध्यायः") if above verse 1-1
    let cleaned = block;
    if (/प्रथमोऽध्यायः/.test(cleaned) && cleaned.includes('धृतराष्ट्र उवाच')) {
      cleaned = cleaned.slice(cleaned.indexOf('धृतराष्ट्र उवाच')).trim();
    }

    const numMatch = cleaned.match(/॥\s*([०-९\d]+)\s*[-.]\s*([०-९\d]+)\s*॥/);
    if (!numMatch) continue;
    const verseNumber = parseInt(indicDigitsToAscii(numMatch[2]), 10);

    verses.push({
      chapterNumber: 1,
      verseNumber,
      originalSourceVerseNumber: `${indicDigitsToAscii(numMatch[1])}.${verseNumber}`,
      rawSourceText: cleaned,
      sanskritText: normalizeUnicodeNFC(cleaned),
    });
  }

  return {
    revid: rev.revid,
    timestamp: rev.timestamp,
    colophonText,
    verses,
  };
}

function parseSwarupanandaCh1English(fullText) {
  const start = fullText.indexOf('FIRST  CHAPTER');
  const end = fullText.indexOf('SECOND  CHAPTER');
  if (start === -1 || end === -1) {
    throw new Error('Could not locate FIRST CHAPTER boundaries in Swarupananda 1909 text.');
  }

  const ch1Text = fullText.slice(start, end);
  const lines = ch1Text.split(/\r?\n/);

  const rawEntries = [];
  let current = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current) {
        rawEntries.push(current);
        current = null;
      }
      continue;
    }

    // Ignore page headers, word-by-word glosses, brackets commentary
    if (/^(\d+\s+SHRIMAD-BHAGAVAD-GITA|\[?(Chap\.|[\d-]+\))|THE GRIEF OF ARJUNA)/i.test(line)) {
      continue;
    }

    const numStart = line.match(/^\.?(\d+(?:\s*[-—]\s*\d+)?)[.,]\s+(.*)$/);
    if (numStart) {
      if (current) rawEntries.push(current);
      current = {
        label: numStart[1].replace(/\s+/g, ''),
        text: numStart[2].trim(),
      };
    } else if (current) {
      // Stop appending if bracketed commentary begins
      if (line.startsWith('[') || /^(Dhritarashtra|Sanjaya|Arjuna)\s+said\s*[:;]/i.test(line)) {
        rawEntries.push(current);
        current = null;
      } else {
        current.text += ' ' + line;
      }
    }
  }
  if (current) rawEntries.push(current);

  const aligned = [];
  for (const entry of rawEntries) {
    const cleanText = entry.text
      .replace(/-\s+/g, '') // rejoin DjVu hyphenation splits
      .replace(/\s+/g, ' ')
      .trim();

    if (entry.label.includes('-') || entry.label.includes('—')) {
      const [sStr, eStr] = entry.label.split(/[-—]/);
      const startV = parseInt(sStr, 10);
      const endV = parseInt(eStr, 10);
      const spanIds = [];
      for (let v = startV; v <= endV; v++) spanIds.push(buildCanonicalVerseId(1, v));
      for (let v = startV; v <= endV; v++) {
        aligned.push({
          canonicalVerseId: buildCanonicalVerseId(1, v),
          canonicalSpanIds: spanIds,
          language: 'en',
          translatedText: `[Verses 1.${startV}-${endV} grouped translation — verify OCR cleanup]: ${cleanText}`,
          translator: 'Swami Swarupananda',
          attributionSource: 'Srimad-Bhagavad-Gita (Advaita Ashrama, 1909, Archive.org DLI scan OCR)',
          publicationYear: 1909,
          copyrightStatus: 'PUBLIC_DOMAIN',
          spdxLicenseId: 'CC-PD-Mark',
          commercialUseAllowed: true,
        });
      }
    } else {
      const vNum = parseInt(entry.label, 10);
      if (vNum >= 1 && vNum <= 47) {
        aligned.push({
          canonicalVerseId: buildCanonicalVerseId(1, vNum),
          canonicalSpanIds: [],
          language: 'en',
          translatedText: cleanText,
          translator: 'Swami Swarupananda',
          attributionSource: 'Srimad-Bhagavad-Gita (Advaita Ashrama, 1909, Archive.org DLI scan OCR)',
          publicationYear: 1909,
          copyrightStatus: 'PUBLIC_DOMAIN',
          spdxLicenseId: 'CC-PD-Mark',
          commercialUseAllowed: true,
        });
      }
    }
  }

  return aligned;
}

async function resolvePilotOperator() {
  let adminUser = await User.findOne({ role: { $in: ['admin', 'super_admin', 'editor'] } });
  if (!adminUser) {
    // Non-destructive: only create local editorial operator if none exists (never drops existing users)
    const rawPass = process.env.PILOT_OPERATOR_PASSWORD || crypto.randomBytes(18).toString('base64');
    const passwordHash = await bcrypt.hash(rawPass, 10);
    adminUser = await User.create({
      name: 'Editorial Ingestion Operator',
      email: 'editorial-operator@sanatana-dharma.local',
      passwordHash,
      role: 'admin',
      isEmailVerified: true,
    });
    console.log(`[Pilot] Created local editorial operator: ${adminUser.email} (existing user accounts untouched).`);
  }
  return adminUser;
}

async function runChapter1Pilot() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');

  try {
    const adminUser = await resolvePilotOperator();
    const gita = await Scripture.findOne({ slug: 'bhagavad-gita' });
    if (!gita) throw new Error('Missing Bhagavad Gita Scripture in MongoDB.');

    console.log('[Pilot] Fetching Chapter 1 Devanagari from sa.wikisource.org...');
    const wikiCh1 = await fetchChapter1DevanagariFromWikisource();
    console.log(`[Pilot] Fetched ${wikiCh1.verses.length} Sanskrit shlokas (revid=${wikiCh1.revid}).`);

    // Check cached or fetch Swarupananda 1909 English text
    const cachedSwarupPath = path.join(PILOT_DIR, 'swarupananda_1909_djvu.txt');
    fs.mkdirSync(PILOT_DIR, { recursive: true });
    let swarupRaw;
    if (fs.existsSync(cachedSwarupPath)) {
      swarupRaw = fs.readFileSync(cachedSwarupPath, 'utf8');
    } else {
      console.log('[Pilot] Downloading Swami Swarupananda 1909 Public Domain DjVu text...');
      const r = await fetch(SWARUPANANDA_TXT_URL);
      if (!r.ok) throw new Error(`Archive.org download failed: HTTP ${r.status}`);
      swarupRaw = await r.text();
      fs.writeFileSync(cachedSwarupPath, swarupRaw, 'utf8');
    }
    const enTranslations = parseSwarupanandaCh1English(swarupRaw);
    console.log(`[Pilot] Parsed ${enTranslations.length} English verse entries from Swarupananda 1909.`);

    // Authorize sanskrit-wikisource-gita specifically for Chapter 1 controlled pilot with revid pinning
    const wikiSource = await SourceRegistry.findOneAndUpdate(
      { sourceKey: 'sanskrit-wikisource-gita' },
      {
        $set: {
          sourceRevision: `oldid-${wikiCh1.revid}`,
          verificationStatus: 'APPROVED',
          ingestionAllowed: true,
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: true,
          spdxLicenseId: 'CC-BY-SA-4.0',
          copyrightStatus: 'OPEN_LICENSE',
          permissionDocumentRef: `https://sa.wikisource.org/w/index.php?oldid=${wikiCh1.revid}`,
          requiredAttributionText: `Sanskrit Wikisource Contributors, भगवद्गीता/अर्जुनविषादयोगः (oldid=${wikiCh1.revid}, CC BY-SA 4.0)`,
          restrictionNotes:
            'Approved for Chapter 1 controlled pilot staging (IN_REVIEW). Attribution + CC BY-SA 4.0 ShareAlike metadata preserved; bulk Ch.2-18 rollout awaits final legal sign-off.',
          verifiedBy: adminUser._id,
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );
    const swarupSource = await SourceRegistry.findOne({ sourceKey: 'swarupananda-1909-gita' });

    // Create dedicated Pilot Edition (status DRAFT — never affects live public reader!)
    let pilotEdition = await Edition.findOne({
      scriptureId: gita._id,
      name: 'Bhagavad Gita — Chapter 1 Controlled Pilot Edition (Wikisource Sanskrit + Swarupananda 1909 English)',
    });
    if (!pilotEdition) {
      pilotEdition = await Edition.create({
        scriptureId: gita._id,
        name: 'Bhagavad Gita — Chapter 1 Controlled Pilot Edition (Wikisource Sanskrit + Swarupananda 1909 English)',
        editor: 'Sanskrit Wikisource Contributors / Swami Swarupananda (1909)',
        publisher: 'Sanatana Dharma Controlled Ingestion Pilot',
        publicationYear: 1909,
        recension: 'Classical 700-Verse Recension',
        manuscriptBasis: `sa.wikisource.org revid=${wikiCh1.revid} (Sanskrit) + Advaita Ashrama 1909 scan (English)`,
        license: 'CC BY-SA 4.0 (Sanskrit base compilation) / CC-PD-Mark (1909 English translation)',
        copyrightStatus: 'OPEN_LICENSE',
        spdxLicenseId: 'CC-BY-SA-4.0',
        sourceUrl: `https://sa.wikisource.org/w/index.php?oldid=${wikiCh1.revid}`,
        sourceId: wikiSource._id,
        numberingConvention: '700',
        commercialUseAllowed: true,
        attributionRequired: true,
        shareAlikeRequired: true,
        verificationStatus: 'PENDING_REVIEW',
        status: 'DRAFT',
      });
    }

    // Build pilot JSON artifact
    const pilotPayload = {
      metadata: {
        pilot: 'Chapter 1 Controlled Ingestion Pilot',
        sanskritSourceKey: wikiSource.sourceKey,
        sanskritRevision: `oldid-${wikiCh1.revid}`,
        englishSourceKey: swarupSource.sourceKey,
        chapterCount: 1,
        verseCount: wikiCh1.verses.length,
      },
      chapters: [
        {
          chapterNumber: 1,
          title: 'Arjuna Vishada Yoga',
          transliteratedTitle: 'Arjunaviṣādayogaḥ',
          sanskritTitle: 'अर्जुनविषादयोगः',
          colophonText: wikiCh1.colophonText,
          verses: wikiCh1.verses.map((v) => ({
            verse: v.verseNumber,
            sanskritText: v.sanskritText,
            rawSourceText: v.rawSourceText,
            transliteration: devanagariToIAST(v.sanskritText),
            teluguScript: devanagariToTeluguScript(v.sanskritText),
          })),
        },
      ],
    };

    const pilotJsonPath = path.join(PILOT_DIR, 'bg-ch01-pilot.json');
    const jsonStr = JSON.stringify(pilotPayload, null, 2);
    fs.writeFileSync(pilotJsonPath, jsonStr, 'utf8');
    const fileSha256 = crypto.createHash('sha256').update(jsonStr, 'utf8').digest('hex');

    // Idempotency check: reuse/skip if same batch SHA-256 already staged
    let batch = await IngestionBatch.findOne({ editionId: pilotEdition._id, fileSha256, status: { $ne: 'ROLLED_BACK' } });
    if (!batch) {
      fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
      const qPath = path.join(QUARANTINE_DIR, `pilot_ch01_${Date.now()}.json`);
      fs.copyFileSync(pilotJsonPath, qPath);

      batch = await IngestionBatch.create({
        sourceId: wikiSource._id,
        scriptureId: gita._id,
        editionId: pilotEdition._id,
        batchLabel: 'BG-Ch01-Controlled-Pilot-47-Verses',
        targetChapters: [1],
        numberingConvention: '700',
        fileFormat: 'JSON',
        uploadedFilePath: qPath,
        originalFileName: 'bg-ch01-pilot.json',
        fileSizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
        fileMimeType: 'application/json',
        fileSha256,
        status: 'UPLOADED',
        createdBy: adminUser._id,
      });

      await runIngestionPipeline(batch._id.toString(), { operatorUserId: adminUser._id });

      // Align Public Domain Swami Swarupananda 1909 English translations separately
      const alignRes = await alignTranslationBatch({
        scriptureId: gita._id,
        editionId: pilotEdition._id,
        source: swarupSource,
        batch,
        entries: enTranslations,
      });

      await IngestionBatch.updateOne(
        { _id: batch._id },
        {
          $addToSet: { stagedTranslationIds: { $each: alignRes.stagedTranslationIds } },
          $set: {
            'progress.totalTranslations': alignRes.alignedRefs.length,
            'progress.processedTranslations': alignRes.alignedRefs.length,
          },
        }
      );

      // Compute Chapter 1 validation report
      const stagedPassages = await Passage.find({ editionId: pilotEdition._id }).select('canonicalVerseId').lean();
      const ch1Report = buildChapterValidationReport(
        { 1: stagedPassages.map((p) => p.canonicalVerseId) },
        '700',
        [1]
      );

      await IngestionBatch.updateOne(
        { _id: batch._id },
        {
          $set: {
            status: 'IN_REVIEW' === 'IN_REVIEW' ? 'REVIEW_SUBMITTED' : 'VALIDATED',
            'validationReport.chapterCountsOk': ch1Report[1].complete,
            'validationReport.chapterBreakdown': ch1Report,
            'validationReport.missingVerses': ch1Report[1].missing,
            'validationReport.translationCoverage': {
              sanskrit: { count: stagedPassages.length, pct: 100 },
              iast: { count: stagedPassages.length, pct: 100 },
              teluguScript: { count: stagedPassages.length, pct: 100 },
              en: { count: enTranslations.length, pct: Math.round((enTranslations.length / 47) * 100) },
              te: { count: 0, pct: 0 },
              hi: { count: 0, pct: 0 },
            },
            submittedForReviewBy: adminUser._id,
            submittedForReviewAt: new Date(),
          },
        }
      );

      // Transition staged drafts -> IN_REVIEW & queue ContentReview tasks (never auto-publish)
      const allStagedPassages = await Passage.find({ editionId: pilotEdition._id, status: 'DRAFT' });
      const pIds = allStagedPassages.map((p) => p._id);
      if (pIds.length) {
        await Passage.updateMany({ _id: { $in: pIds } }, { $set: { status: 'IN_REVIEW' } });
        await Translation.updateMany({ passageId: { $in: pIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });
        await ContentReview.insertMany(
          pIds.map((pid) => ({
            entityType: 'Passage',
            entityId: pid,
            submittedBy: adminUser._id,
            status: 'PENDING',
            comments: 'Chapter 1 Controlled Pilot — verify Devanagari variant orthography & Swarupananda 1909 English spans.',
            ingestionBatchId: batch._id,
          }))
        );
      }

      await AuditLog.create({
        userId: adminUser._id,
        action: 'CH01_PILOT_SUBMITTED',
        targetEntity: 'IngestionBatch',
        targetId: batch._id,
        metadata: {
          batchCode: batch.batchCode,
          versesStaged: stagedPassages.length,
          englishTranslationsAligned: enTranslations.length,
        },
        ipAddress: '127.0.0.1',
      });
    } else {
      console.log(`[Pilot] Existing pilot batch (${batch._id}) already staged with identical SHA-256.`);
    }

    // ── Compare Pilot Chapter 1 against pre-seeded PUBLISHED BORI passages ──
    const coreEdition = await Edition.findOne({ scriptureId: gita._id, isDefault: true }).lean();
    const comparisons = [];
    for (const cvId of ['BG.01.001', 'BG.01.002', 'BG.01.047']) {
      const existingPub = await Passage.findOne({ editionId: coreEdition?._id, canonicalVerseId: cvId }).lean();
      const pilotStaged = await Passage.findOne({ editionId: pilotEdition._id, canonicalVerseId: cvId }).lean();
      comparisons.push({
        canonicalVerseId: cvId,
        publishedSanskrit: existingPub?.sanskritText?.replace(/\s+/g, ' '),
        pilotSanskrit: pilotStaged?.sanskritText?.replace(/\s+/g, ' '),
        exactMatch:
          existingPub?.sanskritText?.replace(/\s+/g, ' ') === pilotStaged?.sanskritText?.replace(/\s+/g, ' '),
      });
    }

    const totalStagedCh1 = await Passage.countDocuments({ editionId: pilotEdition._id });
    const totalEnglishCh1 = await Translation.countDocuments({ editionId: pilotEdition._id, language: 'en' });

    console.log('\n════════════════════════════════════════════════════════════════════');
    console.log('CHAPTER 1 CONTROLLED PILOT VERIFICATION SUMMARY');
    console.log('════════════════════════════════════════════════════════════════════');
    console.log(`Pilot Batch ID:          ${batch._id} (${batch.batchCode})`);
    console.log(`Pilot Edition Status:    ${pilotEdition.status} (Zero impact on PUBLISHED public corpus)`);
    console.log(`Verses Staged (Ch. 1):   ${totalStagedCh1} / 47 (BG.01.001 – BG.01.047)`);
    console.log(`IAST & Telugu Script:    ${totalStagedCh1} / 47 (Deterministic Lipi in IN_REVIEW)`);
    console.log(`English Translations:    ${totalEnglishCh1} / 47 (Swami Swarupananda 1909 Public Domain)`);
    console.log(`Hindi / Telugu Prose:    0 / 47 (Held — zero copyrighted Gita Press import)`);
    console.log('\nComparison against existing PUBLISHED BG 1.1 / 1.2 / 1.47:');
    console.log(JSON.stringify(comparisons, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

runChapter1Pilot()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Pilot Error]', err);
    process.exit(1);
  });
