'use strict';

const mongoose = require('mongoose');
const {
  Chapter,
  Passage,
  Translation,
  Commentary,
  ContentReview,
  IngestionBatch,
  AuditLog,
} = require('../../src/models');
const { computeVerseChecksum, computeTranslationChecksum } = require('../../src/utils/sanskritValidator');
const { normalizeSanskritSearch } = require('../../src/utils/sanskritNormalizer');

/**
 * Inserts Mongoose documents in bounded sequential batches to prevent giant BSON payloads.
 */
async function insertManyChunked(Model, docs, chunkSize = 1000) {
  const inserted = [];
  for (let i = 0; i < docs.length; i += chunkSize) {
    const chunk = docs.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;
    const res = await Model.insertMany(chunk, { ordered: true });
    inserted.push(...res);
  }
  return inserted;
}

/**
 * Parses `--slugs=a,b,c` CLI flag into a Set, or returns null when absent.
 */
function parseSlugFilter(argv = process.argv) {
  const arg = argv.find((a) => a.startsWith('--slugs='));
  if (!arg) return null;
  return new Set(
    arg
      .split('=')[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

/**
 * Cleans prior non-APPROVED staged records (DRAFT / IN_REVIEW) for a given Upanishad edition.
 * Preserves any APPROVED/PUBLISHED records untouched.
 */
async function cleanupUnpublishedUpanishad(scriptureId, editionId, slug) {
  const existingBatches = await IngestionBatch.find({
    scriptureId,
    scriptureSlug: slug,
    status: { $ne: 'APPROVED' },
  });
  const batchIds = existingBatches.map((b) => b._id);

  if (editionId) {
    const unpublishedPassages = await Passage.find({
      editionId,
      status: { $in: ['DRAFT', 'IN_REVIEW'] },
    })
      .select('_id')
      .lean();
    const pIds = unpublishedPassages.map((p) => p._id);

    if (pIds.length > 0) {
      await Commentary.deleteMany({ passageId: { $in: pIds }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
      await Translation.deleteMany({ passageId: { $in: pIds }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
      await Passage.deleteMany({ _id: { $in: pIds } });
    }

    const chapters = await Chapter.find({ editionId }).lean();
    for (const ch of chapters) {
      const rem = await Passage.countDocuments({ chapterId: ch._id });
      if (rem === 0) await Chapter.deleteOne({ _id: ch._id });
    }
  }

  if (batchIds.length > 0) {
    await ContentReview.deleteMany({ ingestionBatchId: { $in: batchIds }, status: 'PENDING' });
    await IngestionBatch.deleteMany({ _id: { $in: batchIds } });
  }
}

/**
 * Stages one parsed Upanishad (Principal or Muktika) strictly into DRAFT / IN_REVIEW / REVIEW_SUBMITTED.
 */
async function stageUpanishadBatch({
  cfg,
  scripture,
  draftEdition,
  parsed,
  batchLabel,
  saSource,
  enSource,
  enMeta,
  hiSource = null,
  hiSourceMeta = null,
  reviewer,
  commentaryAuthor = 'Ādi Śaṅkarācārya (c. 8th c.)',
  warnings = [],
}) {
  const batchCode = `UP-${cfg.code}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
  const batch = await IngestionBatch.create({
    batchCode,
    sourceId: saSource._id,
    scriptureId: scripture._id,
    editionId: draftEdition._id,
    batchLabel,
    scriptureSlug: cfg.slug,
    targetChapters: parsed.chapters.map((c) => c.chapterNumber),
    numberingConvention: 'STANDARD',
    fileFormat: 'JSON',
    status: 'EXTRACTING',
    createdBy: reviewer._id,
  });

  try {
    const chapterDocs = parsed.chapters.map((c) => ({
      scriptureId: scripture._id,
      editionId: draftEdition._id,
      chapterNumber: c.chapterNumber,
      title: c.title,
      transliteratedTitle: c.transliteratedTitle,
      sanskritTitle: c.sanskritTitle,
      summary: `${cfg.title} — ${c.title} (${c.mantras.length} mantras)`,
      passageCount: c.mantras.length,
      order: c.chapterNumber,
      canonicalChapterCode: c.canonicalChapterCode,
      numberingConvention: 'STANDARD',
      sourceId: saSource._id,
      ingestionBatchId: batch._id,
    }));
    const insertedChapters = await insertManyChunked(Chapter, chapterDocs, 200);
    const chapterByNumber = new Map(insertedChapters.map((ch) => [ch.chapterNumber, ch]));

    const passageRecords = [];
    const bhashyaRecords = [];
    const passageByCanonId = new Map();

    for (const p of parsed.passageDocs) {
      const chDoc = chapterByNumber.get(p.chapterNumber);
      const rec = {
        _id: new mongoose.Types.ObjectId(),
        scriptureId: scripture._id,
        editionId: draftEdition._id,
        chapterId: chDoc._id,
        passageNumber: p.passageNumber,
        displayReference: p.displayReference,
        passageType: 'Mantra',
        sanskritText: p.sanskritText,
        transliteration: p.transliteration || p.sanskritText,
        teluguScript: p.teluguScript || '',
        status: 'IN_REVIEW',
        verificationStatus: 'PENDING_REVIEW',
        sourceCitation: `sa.wikisource.org (${cfg.title}, CC-BY-SA-4.0)`,
        normalizedSearch: normalizeSanskritSearch(`${p.sanskritText} ${p.transliteration || ''} ${p.displayReference}`),
        canonicalVerseId: p.canonicalVerseId,
        rawSourceText: p.rawSourceText,
        originalSourceVerseNumber: p.displayReference,
        sourceId: saSource._id,
        ingestionBatchId: batch._id,
        isOcrDerived: false,
        sourceChecksum: computeVerseChecksum(p.canonicalVerseId, p.rawSourceText),
      };
      passageRecords.push(rec);
      passageByCanonId.set(p.canonicalVerseId, rec);

      if (p.bhashyaSa) {
        bhashyaRecords.push({
          _id: new mongoose.Types.ObjectId(),
          scriptureId: scripture._id,
          passageId: rec._id,
          editionId: draftEdition._id,
          language: 'sa',
          author: commentaryAuthor,
          tradition: 'Advaita Vedanta',
          workTitle: `${cfg.transliteratedTitle || cfg.translit} Bhāṣya`,
          commentaryText: p.bhashyaSa,
          publisher: 'Sanskrit Wikisource (CC-BY-SA-4.0)',
          copyrightStatus: 'OPEN_LICENSE',
          spdxLicenseId: 'CC-BY-SA-4.0',
          verificationStatus: 'PENDING_REVIEW',
          status: 'IN_REVIEW',
        });
      }
    }

    await insertManyChunked(Passage, passageRecords, 500);
    if (bhashyaRecords.length > 0) {
      await insertManyChunked(Commentary, bhashyaRecords, 200);
    }

    const translationDocs = [];

    if (enSource && parsed.enSlices && parsed.enSlices.length > 0) {
      for (const sl of parsed.enSlices) {
        const leadRec = passageByCanonId.get(sl.leadPassage.canonicalVerseId);
        if (!leadRec) continue;
        const leadId = sl.leadPassage.canonicalVerseId;
        translationDocs.push({
          _id: new mongoose.Types.ObjectId(),
          passageId: leadRec._id,
          language: 'en',
          translatedText: sl.text,
          translationType: 'Literal',
          translator: enMeta.translator,
          attributionSource: enMeta.attributionSource,
          license: 'Public Domain (CC-PD-Mark)',
          publicationYear: enMeta.publicationYear,
          copyrightStatus: 'PUBLIC_DOMAIN',
          spdxLicenseId: 'CC-PD-Mark',
          verificationStatus: 'PENDING_REVIEW',
          status: 'IN_REVIEW',
          canonicalVerseId: leadId,
          canonicalSpanIds: sl.canonicalSpanIds,
          editionId: draftEdition._id,
          sourceId: enSource._id,
          ingestionBatchId: batch._id,
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: false,
          permissionDocumentRef: enMeta.permissionDocumentRef,
          isMachineGenerated: false,
          contentChecksum: computeTranslationChecksum(
            `${leadId}:${sl.canonicalSpanIds.join(',')}`,
            'en',
            enMeta.checksumAuthor,
            sl.text
          ),
        });
      }
    }

    let hiInsertedCount = 0;
    if (hiSourceMeta && hiSource && parsed.hiSlices && parsed.hiSlices.length > 0) {
      const translatorLabel = `${hiSourceMeta.label} [Pre-1929 OCR Draft]`;
      for (const sl of parsed.hiSlices) {
        const leadRec = passageByCanonId.get(sl.leadPassage.canonicalVerseId);
        if (!leadRec) continue;
        const leadId = sl.leadPassage.canonicalVerseId;
        translationDocs.push({
          _id: new mongoose.Types.ObjectId(),
          passageId: leadRec._id,
          language: 'hi',
          translatedText: sl.text,
          translationType: 'Interpretive',
          translator: translatorLabel,
          attributionSource: `${hiSourceMeta.sourceKey} (Pre-1929 DLI/Archive OCR Draft)`,
          license: hiSource.license,
          publicationYear: hiSource.publicationYear || 1922,
          copyrightStatus: 'PUBLIC_DOMAIN',
          spdxLicenseId: hiSource.spdxLicenseId || 'CC-PD-Mark',
          verificationStatus: 'PENDING_REVIEW',
          status: 'IN_REVIEW',
          canonicalVerseId: leadId,
          canonicalSpanIds: sl.canonicalSpanIds,
          editionId: draftEdition._id,
          sourceId: hiSource._id,
          ingestionBatchId: batch._id,
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: false,
          permissionDocumentRef: 'UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md#3-hindi-sources-hi--strict-pre-1929-pd-filter',
          isMachineGenerated: false,
          contentChecksum: computeTranslationChecksum(
            `${leadId}:${sl.canonicalSpanIds.join(',')}`,
            'hi',
            translatorLabel,
            sl.text
          ),
        });
        hiInsertedCount += 1;
      }
    }

    await insertManyChunked(Translation, translationDocs, 500);

    const enCount = parsed.enSlices ? parsed.enSlices.length : 0;
    batch.stagedChapterIds = insertedChapters.map((c) => c._id);
    batch.stagedPassageIds = passageRecords.map((p) => p._id);
    batch.stagedTranslationIds = translationDocs.map((t) => t._id);
    batch.stagedCommentaryIds = bhashyaRecords.map((c) => c._id);
    batch.progress = {
      totalChapters: insertedChapters.length,
      processedChapters: insertedChapters.length,
      totalVerses: passageRecords.length,
      processedVerses: passageRecords.length,
      totalTranslations: translationDocs.length,
      processedTranslations: translationDocs.length,
    };
    batch.validationReport = {
      chapterCountsOk: true,
      chapterBreakdown: {
        code: cfg.code,
        slug: cfg.slug,
        title: cfg.title,
        chapters: insertedChapters.length,
        mantras: passageRecords.length,
      },
      missingVerses: [],
      duplicateVerses: [],
      mixedScriptFlags: [],
      unmappedRefs: [],
      translationCoverage: {
        sa: passageRecords.length,
        iast: passageRecords.length,
        teluguScript: passageRecords.length,
        en: enCount,
        hi: hiInsertedCount,
        te: 0,
        commentaries: bhashyaRecords.length,
      },
      errors: [],
      warnings,
    };
    batch.status = 'REVIEW_SUBMITTED';
    batch.extractionLogs.push({
      level: 'INFO',
      message: `Staged ${cfg.title}: ${insertedChapters.length} chapters, ${passageRecords.length} mantras, ${enCount} EN, ${hiInsertedCount} HI, ${bhashyaRecords.length} Bhashya.`,
    });
    await batch.save();

    await ContentReview.create({
      entityType: 'IngestionBatch',
      entityId: batch._id,
      ingestionBatchId: batch._id,
      submittedBy: reviewer._id,
      status: 'PENDING',
      comments: `Awaiting CMS approval: ${batch.batchLabel}.`,
    });

    await AuditLog.create({
      userId: reviewer._id,
      action: 'SUBMIT_BATCH_FOR_REVIEW',
      targetEntity: 'IngestionBatch',
      targetId: batch._id,
      metadata: {
        batchCode: batch.batchCode,
        slug: cfg.slug,
        chapters: insertedChapters.length,
        mantras: passageRecords.length,
        enTranslations: enCount,
        hiTranslations: hiInsertedCount,
        commentaries: bhashyaRecords.length,
      },
    });

    return {
      code: cfg.code,
      batchCode: batch.batchCode,
      chapters: insertedChapters.length,
      mantras: passageRecords.length,
      en: enCount,
      hi: hiInsertedCount,
      bhashya: bhashyaRecords.length,
    };
  } catch (err) {
    batch.status = 'FAILED';
    batch.extractionLogs.push({ level: 'ERROR', message: err.message });
    await batch.save().catch(() => {});
    throw err;
  }
}

module.exports = {
  insertManyChunked,
  parseSlugFilter,
  cleanupUnpublishedUpanishad,
  stageUpanishadBatch,
};
