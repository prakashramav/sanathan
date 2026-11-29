/**
 * ingestGitaChapters2To18.js — Phase 2 Bulk Controlled Rollout (Chapters 2–18)
 *
 * Strictly honors Project Owner approvals (2026-11-27):
 *   A1. Leaves Chapter 1 Controlled Pilot batch/edition UNTOUCHED in IN_REVIEW.
 *   A2. Uses approved Sanskrit Wikisource (CC BY-SA 4.0) with pinned per-chapter
 *       revids & oldid URLs across Chapters 2–18 (653 canonical verses).
 *   A3. Uses approved Public Domain Swami Swarupananda (1909, CC-PD-Mark) for
 *       Chapters 2–18 English translations AND stages Public Domain replacement
 *       candidates (IN_REVIEW) on the 4 core PUBLISHED verses currently holding
 *       copyrighted Dr. S. Radhakrishnan (1948) excerpts (BG.01.001, BG.01.047,
 *       BG.02.048, BG.04.007).
 *   A4. Holds Hindi & Telugu prose imports at 0 (never imports copyrighted Gita
 *       Press works or machine translations). Computes deterministic IAST &
 *       Telugu-script Sanskrit drafts staged in IN_REVIEW.
 *
 * Non-destructive & non-auto-publishing:
 *   - Stages into a dedicated DRAFT Edition ('Bhagavad Gita — Chapters 2–18 Rollout Edition')
 *   - Transitions staged Passages & Translations strictly to IN_REVIEW
 *   - Preserves all PUBLISHED records, Pilot Ch.1 records, and user accounts untouched.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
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
} = require('../src/utils/sanskritValidator');
const {
  VERSE_COUNTS_700,
  buildChapterValidationReport,
} = require('../src/services/ingestion/canonicalMapper');
const { runIngestionPipeline } = require('../src/services/ingestion/ingestionWorker');
const { alignTranslationBatch } = require('../src/services/ingestion/translationAligner');

const PILOT_DIR = path.join(__dirname, '..', 'storage', 'pilots');
const QUARANTINE_DIR = path.join(__dirname, '..', 'storage', 'quarantine', 'ingestion');
const WIKISOURCE_CACHE_PATH = path.join(PILOT_DIR, 'wikisource_gita_all_chapters.json');
const SWARUPANANDA_TXT_PATH = path.join(PILOT_DIR, 'swarupananda_1909_djvu.txt');

const CHAPTER_METADATA = {
  2: { title: 'Sankhya Yoga', transliteratedTitle: 'Sāṅkhyayogaḥ', sanskritTitle: 'साङ्ख्ययोगः' },
  3: { title: 'Karma Yoga', transliteratedTitle: 'Karmayogaḥ', sanskritTitle: 'कर्मयोगः' },
  4: { title: 'Jnana Karma Sannyasa Yoga', transliteratedTitle: 'Jñānakarmasannyāsayogaḥ', sanskritTitle: 'ज्ञानकर्मसंन्यासयोगः' },
  5: { title: 'Karma Sannyasa Yoga', transliteratedTitle: 'Karmasannyāsayogaḥ', sanskritTitle: 'कर्मसंन्यासयोगः' },
  6: { title: 'Atma Samyama Yoga', transliteratedTitle: 'Ātmasaṁyamayogaḥ', sanskritTitle: 'आत्मसंयमयोगः' },
  7: { title: 'Jnana Vijnana Yoga', transliteratedTitle: 'Jñānavijñānayogaḥ', sanskritTitle: 'ज्ञानविज्ञानयोगः' },
  8: { title: 'Aksara Brahma Yoga', transliteratedTitle: 'Akṣarabrahmayogaḥ', sanskritTitle: 'अक्षरब्रह्मयोगः' },
  9: { title: 'Raja Vidya Raja Guhya Yoga', transliteratedTitle: 'Rājavidyārājaguhyayogaḥ', sanskritTitle: 'राजविद्याराजगुह्ययोगः' },
  10: { title: 'Vibhuti Yoga', transliteratedTitle: 'Vibhūtiyogaḥ', sanskritTitle: 'विभूतियोगः' },
  11: { title: 'Vishwarupa Darshana Yoga', transliteratedTitle: 'Viśvarūpadarśanayogaḥ', sanskritTitle: 'विश्वरूपदर्शनयोगः' },
  12: { title: 'Bhakti Yoga', transliteratedTitle: 'Bhaktiyogaḥ', sanskritTitle: 'भक्तियोगः' },
  13: { title: 'Ksetra Ksetrajna Vibhaga Yoga', transliteratedTitle: 'Kṣetrakṣetrajñavibhāgayogaḥ', sanskritTitle: 'क्षेत्रक्षेत्रज्ञविभागयोगः' },
  14: { title: 'Gunatraya Vibhaga Yoga', transliteratedTitle: 'Guṇatrayavibhāgayogaḥ', sanskritTitle: 'गुणत्रयविभागयोगः' },
  15: { title: 'Purusottama Yoga', transliteratedTitle: 'Puruṣottamayogaḥ', sanskritTitle: 'पुरुषोत्तमयोगः' },
  16: { title: 'Daivasura Sampad Vibhaga Yoga', transliteratedTitle: 'Daivāsurasampadvibhāgayogaḥ', sanskritTitle: 'दैवासुरसम्पद्विभागयोगः' },
  17: { title: 'Sraddhatraya Vibhaga Yoga', transliteratedTitle: 'Śraddhātrayavibhāgayogaḥ', sanskritTitle: 'श्रद्धात्रयविभागयोगः' },
  18: { title: 'Moksha Sannyasa Yoga', transliteratedTitle: 'Mokṣasannyāsayogaḥ', sanskritTitle: 'मोक्षसंन्यासयोगः' },
};

const ORDINALS = [
  'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH',
  'SEVENTH', 'EIGHTH', 'NINTH', 'TENTH', 'ELEVENTH', 'TWELFTH',
  'THIRTEENTH', 'FOURTEENTH', 'FIFTEENTH', 'SIXTEENTH', 'SEVENTEENTH', 'EIGHTEENTH',
];

function stripChapterOpeningInvocation(rawVerseText) {
  const lines = String(rawVerseText || '').split(/\r?\n/);
  let idx = 0;
  while (idx < lines.length) {
    const t = lines[idx].trim();
    if (!t || /^(?:ॐ|श्रीपरमात्मने\s+नमः|अथ\s+.*ऽध्यायः)$/u.test(t)) {
      idx += 1;
      continue;
    }
    break;
  }
  const stripped = lines.slice(idx).join('\n').trim();
  return stripped || String(rawVerseText || '').trim();
}

function parseSwarupanandaChapter(fullText, chNum) {
  const ord = ORDINALS[chNum - 1];
  const startMatch = fullText.match(new RegExp(`(?:^|\\n)\\s*${ord}\\s+CHAPTER\\b`));
  if (!startMatch) throw new Error(`Cannot find ${ord} CHAPTER in Swarupananda 1909 text`);
  const start = startMatch.index;

  let end;
  if (chNum < 18) {
    const nextOrd = ORDINALS[chNum];
    const nextMatch = fullText.slice(start + 20).match(new RegExp(`(?:^|\\n)\\s*${nextOrd}\\s+CHAPTER\\b`));
    end = nextMatch ? start + 20 + nextMatch.index : fullText.length;
  } else {
    const endMarker = fullText.indexOf('Here the Bhagavad-Gita ends', start);
    end = endMarker > start ? endMarker : fullText.length;
  }

  const lines = fullText.slice(start, end).split(/\r?\n/);
  const maxExpected = VERSE_COUNTS_700[chNum - 1];
  const entries = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    const m = trimmed.match(/^[.,]?\s*(\d(?:\s?\d)?)\s*(?:[-—–]\s*(\d(?:\s?\d)?)\s*)?[.,;]\s+(.*)$/);
    if (!m) continue;

    const a = Number(m[1].replace(/\s+/g, ''));
    const b = m[2] ? Number(m[2].replace(/\s+/g, '')) : a;
    if (a < 1 || b > maxExpected || b < a || b - a > 5) continue;

    const prevMax = entries.length ? entries[entries.length - 1].b : 0;
    if (a <= prevMax && b <= prevMax) continue;
    if (prevMax > 0 && a > prevMax + 8) continue;

    const parts = [m[3]];
    let j = i + 1;
    while (j < lines.length) {
      const next = lines[j].trim();
      if (
        !next ||
        /^\[/.test(next) ||
        /^SHRIMAD-BHAGAVAD-GITA$/i.test(next) ||
        /^\d{1,3}$/.test(next) ||
        /^[.,]?\s*\d(?:\s?\d)?(?:\s*[-—–]\s*\d(?:\s?\d)?)?\s*[.,;]\s+/.test(next)
      ) {
        break;
      }
      parts.push(next);
      j += 1;
    }

    const cleanText = parts
      .join(' ')
      .replace(/(\w)-\s+(\w)/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanText) continue;

    const spanIds = [];
    for (let v = a; v <= b; v += 1) {
      spanIds.push(`BG.${String(chNum).padStart(2, '0')}.${String(v).padStart(3, '0')}`);
    }

    if (b > a) {
      for (let v = a; v <= b; v += 1) {
        entries.push({
          a,
          b,
          canonicalVerseId: `BG.${String(chNum).padStart(2, '0')}.${String(v).padStart(3, '0')}`,
          canonicalSpanIds: spanIds,
          language: 'en',
          translatedText: `[Verses ${chNum}.${a}-${b} grouped translation — verify OCR cleanup]: ${cleanText}`,
          translator: 'Swami Swarupananda',
          translationType: 'Scholarly',
          attributionSource: 'Srimad-Bhagavad-Gita (Advaita Ashrama, 1909, Archive.org DLI scan OCR)',
          publicationYear: 1909,
          copyrightStatus: 'PUBLIC_DOMAIN',
          spdxLicenseId: 'CC-PD-Mark',
          commercialUseAllowed: true,
        });
      }
    } else {
      entries.push({
        a,
        b,
        canonicalVerseId: spanIds[0],
        canonicalSpanIds: [],
        language: 'en',
        translatedText: cleanText,
        translator: 'Swami Swarupananda',
        translationType: 'Scholarly',
        attributionSource: 'Srimad-Bhagavad-Gita (Advaita Ashrama, 1909, Archive.org DLI scan OCR)',
        publicationYear: 1909,
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: 'CC-PD-Mark',
        commercialUseAllowed: true,
      });
    }
    i = j - 1;
  }

  return entries;
}

async function resolveOperator() {
  const adminUser = await User.findOne({ role: { $in: ['admin', 'super_admin', 'editor'] } }).sort({ createdAt: 1 });
  if (!adminUser) {
    throw new Error('No admin/editor User found in database. Run pilotChapter1.js or create an admin user first.');
  }
  return adminUser;
}

async function main() {
  if (!fs.existsSync(WIKISOURCE_CACHE_PATH)) {
    throw new Error(`Missing cached Wikisource chapters file: ${WIKISOURCE_CACHE_PATH}`);
  }
  if (!fs.existsSync(SWARUPANANDA_TXT_PATH)) {
    throw new Error(`Missing cached Swarupananda 1909 DjVu file: ${SWARUPANANDA_TXT_PATH}`);
  }

  const wsChapters = JSON.parse(fs.readFileSync(WIKISOURCE_CACHE_PATH, 'utf8'));
  const swarupRaw = fs.readFileSync(SWARUPANANDA_TXT_PATH, 'utf8');

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');

  try {
    const adminUser = await resolveOperator();
    const gita = await Scripture.findOne({ slug: 'bhagavad-gita' });
    if (!gita) throw new Error('Missing Bhagavad Gita Scripture in MongoDB.');

    const wikiSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-gita' });
    const swarupSource = await SourceRegistry.findOne({ sourceKey: 'swarupananda-1909-gita' });
    if (!wikiSource || !wikiSource.ingestionAllowed || wikiSource.verificationStatus !== 'APPROVED') {
      throw new Error('sanskrit-wikisource-gita must be APPROVED in SourceRegistry before Chapters 2–18 rollout.');
    }
    if (!swarupSource || !swarupSource.ingestionAllowed || swarupSource.verificationStatus !== 'APPROVED') {
      throw new Error('swarupananda-1909-gita must be APPROVED in SourceRegistry before English alignment.');
    }

    // Build payload strictly for Chapters 2–18 (preserving Ch.1 Pilot untouched per A1)
    const targetChapters = Array.from({ length: 17 }, (_, idx) => idx + 2);
    const chaptersPayload = [];
    const perChapterCitations = new Map();
    const enEntries2To18 = [];
    const enCovered2To18 = new Set();

    for (const chNum of targetChapters) {
      const wsCh = wsChapters.find((c) => c.chapter === chNum);
      if (!wsCh || wsCh.verses.length !== VERSE_COUNTS_700[chNum - 1]) {
        throw new Error(`Wikisource Ch.${chNum} verse count mismatch: got ${wsCh?.verses?.length}`);
      }
      const meta = CHAPTER_METADATA[chNum];
      perChapterCitations.set(
        chNum,
        `Sanskrit Wikisource Contributors, ${wsCh.title} (oldid=${wsCh.revid}, CC BY-SA 4.0)`
      );

      chaptersPayload.push({
        chapterNumber: chNum,
        title: meta.title,
        transliteratedTitle: meta.transliteratedTitle,
        sanskritTitle: meta.sanskritTitle,
        colophonText: normalizeUnicodeNFC(wsCh.colophon || ''),
        verses: wsCh.verses
          .slice()
          .sort((x, y) => x.verseNumber - y.verseNumber)
          .map((v) => {
            const rawSourceText = String(v.rawText || '').trim();
            const stripped = v.verseNumber === 1 ? stripChapterOpeningInvocation(rawSourceText) : rawSourceText;
            const sanskritText = normalizeUnicodeNFC(stripped);
            return {
              verse: v.verseNumber,
              originalSourceVerseNumber: `${chNum}.${v.verseNumber}`,
              rawSourceText,
              sanskritText,
              transliteration: devanagariToIAST(sanskritText),
              teluguScript: devanagariToTeluguScript(sanskritText),
            };
          }),
      });

      const swarupEntries = parseSwarupanandaChapter(swarupRaw, chNum);
      for (const entry of swarupEntries) {
        enEntries2To18.push(entry);
        enCovered2To18.add(entry.canonicalVerseId);
      }
    }

    // Also parse Ch.1 Swarupananda entries to pick up BG.01.001 and BG.01.047 core replacements
    const swarupCh1Entries = parseSwarupanandaChapter(swarupRaw, 1);

    const payload = {
      metadata: {
        rollout: 'Bhagavad Gita Chapters 2–18 Controlled Ingestion (653 Verses)',
        sanskritSourceKey: wikiSource.sourceKey,
        englishSourceKey: swarupSource.sourceKey,
        chapterCount: chaptersPayload.length,
        verseCount: chaptersPayload.reduce((acc, c) => acc + c.verses.length, 0),
        chapterRevisions: Object.fromEntries(
          wsChapters
            .filter((c) => c.chapter >= 2)
            .map((c) => [String(c.chapter), { revid: c.revid, url: c.url }])
        ),
        approvedByOwnerOn: '2026-11-27',
        englishCoveredVerseIdsCount: enCovered2To18.size,
      },
      chapters: chaptersPayload,
    };

    const rolloutJsonPath = path.join(PILOT_DIR, 'bg-ch02-18-rollout.json');
    const jsonStr = JSON.stringify(payload, null, 2);
    fs.writeFileSync(rolloutJsonPath, jsonStr, 'utf8');
    const fileSha256 = crypto.createHash('sha256').update(jsonStr, 'utf8').digest('hex');

    // Dedicated DRAFT Rollout Edition (never touches PUBLISHED default edition or Ch.1 Pilot edition)
    const rolloutEditionName =
      'Bhagavad Gita — Chapters 2–18 Rollout Edition (Wikisource Sanskrit + Swarupananda 1909 English)';
    let rolloutEdition = await Edition.findOne({ scriptureId: gita._id, name: rolloutEditionName });
    if (!rolloutEdition) {
      rolloutEdition = await Edition.create({
        scriptureId: gita._id,
        name: rolloutEditionName,
        editor: 'Sanskrit Wikisource Contributors / Swami Swarupananda (1909)',
        publisher: 'Sanatana Dharma Phase 2 Controlled Ingestion',
        publicationYear: 1909,
        recension: 'Classical 700-Verse Recension',
        manuscriptBasis:
          'sa.wikisource.org pinned Ch.2–18 revids (CC BY-SA 4.0) + Advaita Ashrama 1909 scan OCR (CC-PD-Mark)',
        license: 'CC BY-SA 4.0 (Sanskrit Wikisource compilation) / CC-PD-Mark (Swarupananda 1909 English)',
        copyrightStatus: 'OPEN_LICENSE',
        spdxLicenseId: 'CC-BY-SA-4.0',
        sourceUrl: 'https://sa.wikisource.org/wiki/भगवद्गीता',
        sourceId: wikiSource._id,
        numberingConvention: '700',
        commercialUseAllowed: true,
        attributionRequired: true,
        shareAlikeRequired: true,
        verificationStatus: 'PENDING_REVIEW',
        status: 'DRAFT',
      });
    }

    // Idempotency check on (editionId, fileSha256)
    let batch = await IngestionBatch.findOne({
      editionId: rolloutEdition._id,
      fileSha256,
      status: { $ne: 'ROLLED_BACK' },
    });

    let radhaReplacementSummary = { staged: 0, skippedExisting: 0, targetVerses: [] };

    if (!batch) {
      fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
      const qPath = path.join(QUARANTINE_DIR, `rollout_ch02_18_${Date.now()}.json`);
      fs.copyFileSync(rolloutJsonPath, qPath);

      batch = await IngestionBatch.create({
        sourceId: wikiSource._id,
        scriptureId: gita._id,
        editionId: rolloutEdition._id,
        batchLabel: 'BG-Ch02-18-Controlled-Rollout-653-Verses',
        targetChapters,
        numberingConvention: '700',
        fileFormat: 'JSON',
        uploadedFilePath: qPath,
        originalFileName: 'bg-ch02-18-rollout.json',
        fileSizeBytes: Buffer.byteLength(jsonStr, 'utf8'),
        fileMimeType: 'application/json',
        fileSha256,
        status: 'UPLOADED',
        createdBy: adminUser._id,
      });

      await runIngestionPipeline(batch._id.toString(), { operatorUserId: adminUser._id });

      // Apply exact per-chapter oldid sourceCitation on staged Ch.2–18 Passages
      const passageOps = [];
      for (const [chNum, citation] of perChapterCitations.entries()) {
        const chPrefix = `BG.${String(chNum).padStart(2, '0')}.`;
        passageOps.push({
          updateMany: {
            filter: { editionId: rolloutEdition._id, canonicalVerseId: { $regex: `^${chPrefix}` } },
            update: { $set: { sourceCitation: citation } },
          },
        });
      }
      if (passageOps.length) {
        await Passage.bulkWrite(passageOps);
      }

      // Align Swami Swarupananda 1909 Public Domain English translations across Ch.2–18
      const alignRes = await alignTranslationBatch({
        scriptureId: gita._id,
        editionId: rolloutEdition._id,
        source: swarupSource,
        batch,
        entries: enEntries2To18,
      });

      // Stage Public Domain Swami Swarupananda 1909 replacements (IN_REVIEW) for the 4 core PUBLISHED
      // Radhakrishnan (1948) passages without mutating or deleting live PUBLISHED records.
      const coreEdition = await Edition.findOne({ scriptureId: gita._id, isDefault: true }).lean();
      if (coreEdition) {
        const radhaEntries = [
          swarupCh1Entries.find((e) => e.canonicalVerseId === 'BG.01.001'),
          swarupCh1Entries.find((e) => e.canonicalVerseId === 'BG.01.047'),
          enEntries2To18.find((e) => e.canonicalVerseId === 'BG.02.048'),
          enEntries2To18.find((e) => e.canonicalVerseId === 'BG.04.007'),
        ].filter(Boolean);

        const coreAlign = await alignTranslationBatch({
          scriptureId: gita._id,
          editionId: coreEdition._id,
          source: swarupSource,
          batch,
          entries: radhaEntries,
        });

        radhaReplacementSummary = {
          staged: coreAlign.stagedTranslationIds.length,
          skippedExisting: coreAlign.skippedCount || 0,
          targetVerses: radhaEntries.map((e) => e.canonicalVerseId),
        };

        if (coreAlign.stagedTranslationIds.length) {
          await Translation.updateMany(
            { _id: { $in: coreAlign.stagedTranslationIds }, status: 'DRAFT' },
            { $set: { status: 'IN_REVIEW' } }
          );
          await ContentReview.insertMany(
            coreAlign.stagedTranslationIds.map((tid) => ({
              entityType: 'Translation',
              entityId: tid,
              submittedBy: adminUser._id,
              status: 'PENDING',
              comments:
                'Public Domain candidate (Swami Swarupananda 1909, CC-PD-Mark) staged to replace copyrighted Dr. S. Radhakrishnan (1948) excerpt upon reviewer sign-off.',
              ingestionBatchId: batch._id,
            })),
            { ordered: false }
          );
        }
      }

      // Compute Chapter 2–18 validation report & combined Ch.1 Pilot + Ch.2–18 check
      const stagedPassages = await Passage.find({ editionId: rolloutEdition._id })
        .select('canonicalVerseId status')
        .lean();
      const byCh = {};
      for (const p of stagedPassages) {
        const ch = Number(p.canonicalVerseId.split('.')[1]);
        if (!byCh[ch]) byCh[ch] = [];
        byCh[ch].push(p.canonicalVerseId);
      }
      const report2To18 = buildChapterValidationReport(byCh, '700', targetChapters);
      const missing2To18 = Object.values(report2To18).flatMap((r) => r.missing || []);
      const allChComplete = Object.values(report2To18).every((r) => r.complete);

      // Transition all staged DRAFT Passages & Translations on Rollout Edition -> IN_REVIEW
      const draftPassages = await Passage.find({ editionId: rolloutEdition._id, status: 'DRAFT' })
        .select('_id')
        .lean();
      const pIds = draftPassages.map((p) => p._id);
      if (pIds.length) {
        await Passage.updateMany({ _id: { $in: pIds } }, { $set: { status: 'IN_REVIEW' } });
        await Translation.updateMany(
          { editionId: rolloutEdition._id, passageId: { $in: pIds }, status: 'DRAFT' },
          { $set: { status: 'IN_REVIEW' } }
        );
        await ContentReview.insertMany(
          pIds.map((pid) => ({
            entityType: 'Passage',
            entityId: pid,
            submittedBy: adminUser._id,
            status: 'PENDING',
            comments:
              'Chapters 2–18 Rollout — verify Sanskrit Wikisource (CC BY-SA 4.0) Devanagari/IAST/Telugu script & Swarupananda 1909 DjVu OCR English before publishing.',
            ingestionBatchId: batch._id,
          })),
          { ordered: false }
        );
      }

      const allStagedTrIds = [
        ...alignRes.stagedTranslationIds,
        ...(await Translation.find({ ingestionBatchId: batch._id }).distinct('_id')),
      ];
      const uniqueTrIds = [...new Set(allStagedTrIds.map((id) => id.toString()))];

      await IngestionBatch.updateOne(
        { _id: batch._id },
        {
          $addToSet: {
            stagedTranslationIds: { $each: uniqueTrIds.map((id) => new mongoose.Types.ObjectId(id)) },
          },
          $set: {
            status: 'REVIEW_SUBMITTED',
            'progress.totalChapters': 17,
            'progress.processedChapters': 17,
            'progress.totalVerses': stagedPassages.length,
            'progress.processedVerses': stagedPassages.length,
            'progress.totalTranslations': enEntries2To18.length + radhaReplacementSummary.staged,
            'progress.processedTranslations': uniqueTrIds.length,
            'validationReport.chapterCountsOk': allChComplete,
            'validationReport.chapterBreakdown': report2To18,
            'validationReport.missingVerses': missing2To18,
            'validationReport.translationCoverage': {
              sanskrit: { count: stagedPassages.length, pct: 100 },
              iast: { count: stagedPassages.length, pct: 100 },
              teluguScript: { count: stagedPassages.length, pct: 100 },
              en: {
                count: enCovered2To18.size,
                pct: Math.round((enCovered2To18.size / 653) * 100),
              },
              te: { count: 0, pct: 0 },
              hi: { count: 0, pct: 0 },
            },
            submittedForReviewBy: adminUser._id,
            submittedForReviewAt: new Date(),
          },
        }
      );

      await AuditLog.create({
        userId: adminUser._id,
        action: 'CH02_18_ROLLOUT_SUBMITTED',
        targetEntity: 'IngestionBatch',
        targetId: batch._id,
        metadata: {
          batchCode: batch.batchCode,
          versesStaged: stagedPassages.length,
          englishTranslationRecords: alignRes.stagedTranslationIds.length,
          englishVersesCovered: enCovered2To18.size,
          radhakrishnanReplacementsStaged: radhaReplacementSummary.staged,
          targetChapters,
        },
        ipAddress: '127.0.0.1',
      });
    } else {
      console.log(`[Rollout] Existing batch (${batch._id}) already staged with identical SHA-256.`);
    }

    // Verify full 18-chapter canonical coverage across Pilot Ch.1 + Rollout Ch.2–18
    const pilotEdition = await Edition.findOne({
      scriptureId: gita._id,
      name: /Chapter 1 Controlled Pilot Edition/,
    }).lean();
    const combinedByCh = {};
    if (pilotEdition) {
      const ch1Passages = await Passage.find({ editionId: pilotEdition._id }).select('canonicalVerseId').lean();
      combinedByCh[1] = ch1Passages.map((p) => p.canonicalVerseId);
    }
    const rolloutPassages = await Passage.find({ editionId: rolloutEdition._id }).select('canonicalVerseId status').lean();
    for (const p of rolloutPassages) {
      const ch = Number(p.canonicalVerseId.split('.')[1]);
      if (!combinedByCh[ch]) combinedByCh[ch] = [];
      combinedByCh[ch].push(p.canonicalVerseId);
    }
    const combined18 = buildChapterValidationReport(
      combinedByCh,
      '700',
      Array.from({ length: 18 }, (_, i) => i + 1)
    );
    const totalCombinedVerses = Object.values(combined18).reduce((s, r) => s + r.present, 0);
    const all18Complete = Object.values(combined18).every((r) => r.complete);
    const rolloutEnCount = await Translation.countDocuments({ editionId: rolloutEdition._id, language: 'en' });
    const rolloutInReviewCount = await Passage.countDocuments({ editionId: rolloutEdition._id, status: 'IN_REVIEW' });

    console.log('\n════════════════════════════════════════════════════════════════════');
    console.log('CHAPTERS 2–18 CONTROLLED ROLLOUT VERIFICATION SUMMARY');
    console.log('════════════════════════════════════════════════════════════════════');
    console.log(`Rollout Batch ID:        ${batch._id} (${batch.batchCode})`);
    console.log(`Rollout Edition Status:  ${rolloutEdition.status} (Zero impact on PUBLISHED public corpus)`);
    console.log(`Verses Staged Ch.2–18:   ${rolloutPassages.length} / 653 (In IN_REVIEW: ${rolloutInReviewCount})`);
    console.log(`English Entries Ch.2–18: ${rolloutEnCount} records covering ${enCovered2To18.size} / 653 verses`);
    console.log(`Radhakrishnan Swap Queue:${JSON.stringify(radhaReplacementSummary)}`);
    console.log(`Combined 18-Ch Total:    ${totalCombinedVerses} / 700 (all18Complete=${all18Complete})`);
    console.log('Hindi / Telugu Prose:    0 / 653 (Held cleanly per user approval)');
  } finally {
    await mongoose.disconnect();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Rollout Error]', err);
    process.exit(1);
  });
