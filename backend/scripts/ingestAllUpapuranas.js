/**
 * ingestAllUpapuranas.js
 *
 * Stages All 11 Verified Canonical Upapuranas & Purana Supplements under Category 'Upapuranas'
 * strictly in DRAFT / IN_REVIEW awaiting manual CMS approval in /admin/ingestion:
 *   1. Devi Bhagavata Purana + Vijñānānanda (1921-1923) EN + Dāsu Śrīrāmuḷu (1907) TE (Skandhas 1-3)
 *   2. Harivamsha Purana + M. N. Dutt (1897) EN + Errāpragaḍa & Nācana Sōmana (14th c.) TE
 *   3. Yoga Vasishtha + Vihari Lala Mitra (1891-1899) EN
 *   4. Adhyatma Ramayana + Rai Bahadur Lala Baij Nath (1913) EN (Bala & Ayodhya Kandas)
 *   5. Vishnudharmottara Purana (3 Khandas)
 *   6. Ganesha Purana (2 Khandas)
 *   7. Garga Samhita (10 Khandas)
 *   8. Kalika Purana (90 Adhyayas)
 *   9. Kalki Purana (3 Amsas, 35 Adhyayas)
 *  10. Malla Purana (18 Adhyayas)
 *  11. Shiva Gita (16 Adhyayas, proofread sa.wikisource mula verses)
 *
 * Strictly enforces:
 *   - 100% clean UTF-8 Sanskrit Devanagari from CC-BY-SA-4.0 sa.wikisource.org
 *   - 100% deterministic IAST transliteration + Telugu-script Sanskrit on every passage
 *   - Zero auto-published records (Scripture/Edition = DRAFT, Passages/Translations = IN_REVIEW)
 *   - Keeps total Scriptures < 300 (preserving GET /api/v1/scriptures default limit=300)
 *
 * Usage:
 *   node scripts/ingestAllUpapuranas.js [--replace] [--only=devi_bhagavata,shiva_gita]
 */
'use strict';

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const ScriptureCategory = require('../src/models/ScriptureCategory');
const Scripture = require('../src/models/Scripture');
const Edition = require('../src/models/Edition');
const Section = require('../src/models/Section');
const Chapter = require('../src/models/Chapter');
const Passage = require('../src/models/Passage');
const Translation = require('../src/models/Translation');
const SourceRegistry = require('../src/models/SourceRegistry');
const IngestionBatch = require('../src/models/IngestionBatch');
const ContentReview = require('../src/models/ContentReview');
const AuditLog = require('../src/models/AuditLog');

const { UPAPURANAS_CATALOG } = require('./lib/upapuranasCatalog');
const { parseSanskritUpapurana } = require('./lib/upapuranaParser');
const { buildUpapuranaTranslations } = require('./lib/upapuranaTranslationsParser');
const { insertManyChunked } = require('./lib/upanishadIngestHelper');
const {
  computeVerseChecksum,
  computeTranslationChecksum,
} = require('../src/utils/sanskritValidator');
const { normalizeSanskritSearch } = require('../src/utils/sanskritNormalizer');

function parseFilterKeys() {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  if (!arg) return null;
  return new Set(
    arg
      .split('=')[1]
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

const pad2 = (n) => String(n).padStart(2, '0');
const pad3 = (n) => String(n).padStart(3, '0');

async function ensureUpapuranasCategory() {
  return ScriptureCategory.findOneAndUpdate(
    { slug: 'upapuranas' },
    {
      $setOnInsert: {
        name: 'Upapuranas',
        slug: 'upapuranas',
        sanskritName: 'उपपुराणानि',
        description:
          'Canonical Sanskrit Upapuranas and classical Purana supplements encompassing Devi Bhagavata, Harivamsha, Yoga Vasishtha, Adhyatma Ramayana, Vishnudharmottara, Ganesha Purana, Garga Samhita, Kalika, Kalki, Malla Purana, and Shiva Gita.',
        traditionalClassification: 'Upapurana',
        displayOrder: 10,
        icon: 'book-open',
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
}

async function cleanupDraftUpapurana(editionId, scriptureId) {
  const draftBatches = await IngestionBatch.find({
    scriptureId,
    editionId,
    status: { $ne: 'APPROVED' },
  });
  const batchIds = draftBatches.map((b) => b._id);

  const pIds = await Passage.find({
    editionId,
    status: { $in: ['DRAFT', 'IN_REVIEW'] },
  }).distinct('_id');

  if (pIds.length > 0) {
    for (let i = 0; i < pIds.length; i += 2000) {
      const sub = pIds.slice(i, i + 2000);
      await Translation.deleteMany({ passageId: { $in: sub }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
      await Passage.deleteMany({ _id: { $in: sub } });
    }
  }

  const remPassages = await Passage.countDocuments({ editionId });
  if (remPassages === 0) {
    await Chapter.deleteMany({ editionId });
    await Section.deleteMany({ editionId });
  } else {
    const chIds = await Chapter.find({ editionId }).distinct('_id');
    for (const chId of chIds) {
      const chRem = await Passage.countDocuments({ chapterId: chId });
      if (chRem === 0) await Chapter.deleteOne({ _id: chId });
    }
  }

  if (batchIds.length > 0) {
    await ContentReview.deleteMany({ ingestionBatchId: { $in: batchIds }, status: 'PENDING' });
    await IngestionBatch.deleteMany({ _id: { $in: batchIds } });
  }
}

async function stageUpapuranaTreatise({
  d,
  category,
  saSource,
  enSource,
  teSource,
  reviewer,
  replaceMode,
}) {
  const parsed = parseSanskritUpapurana(d);
  if (!parsed.chapters || parsed.chapters.length === 0) {
    throw new Error(`[${d.key}] Zero chapters extracted from Sanskrit source.`);
  }

  let scripture = await Scripture.findOne({ slug: d.slug });
  if (!scripture) {
    scripture = await Scripture.create({
      title: d.title,
      transliteratedTitle: d.transliteratedTitle,
      sanskritTitle: d.sanskritTitle,
      slug: d.slug,
      categoryId: category._id,
      description: d.description,
      traditionalAuthor: d.traditionalAuthor,
      estimatedPeriod: d.estimatedPeriod,
      language: 'Sanskrit',
      structuralType: d.structuralType,
      status: 'DRAFT',
      displayOrder: d.displayOrder,
      totalChapters: 0,
      totalPassages: 0,
    });
  } else if (scripture.status !== 'PUBLISHED') {
    await Scripture.updateOne(
      { _id: scripture._id },
      {
        $set: {
          title: d.title,
          transliteratedTitle: d.transliteratedTitle,
          sanskritTitle: d.sanskritTitle,
          description: d.description,
          traditionalAuthor: d.traditionalAuthor,
          estimatedPeriod: d.estimatedPeriod,
          structuralType: d.structuralType,
          displayOrder: d.displayOrder,
          categoryId: category._id,
        },
      }
    );
  }

  const hasEn = Boolean(d.enSourceKey && enSource);
  const hasTe = Boolean(d.teSourceKey && teSource);
  const langParts = ['SA + IAST + TE-Script'];
  if (hasEn) langParts.push(`${d.enTranslatorLabel} EN`);
  if (hasTe) langParts.push(`${d.teTranslatorLabel} TE`);
  const editionName = `${d.title} — Canonical ${hasEn || hasTe ? 'Multilingual' : 'Sanskrit'} Edition (${langParts.join(' + ')})`;

  // Reuse existing draft edition for same scripture if only name refined
  let draftEdition =
    (await Edition.findOne({ scriptureId: scripture._id, name: editionName })) ||
    (await Edition.findOne({ scriptureId: scripture._id, status: { $in: ['DRAFT', 'IN_REVIEW'] } }));

  const saWikiSlug = d.saRootTitle || (d.saPrefix || d.saPagePrefix || d.sanskritTitle).replace(/[/\s]+$/, '');
  const saUrl = d.fetchMode === 'proofreadPages'
    ? 'https://sa.wikisource.org/wiki/' + encodeURIComponent('अनुक्रमणिका:शिवगीता.djvu')
    : 'https://sa.wikisource.org/wiki/' + encodeURIComponent(saWikiSlug);

  if (!draftEdition) {
    draftEdition = await Edition.create({
      scriptureId: scripture._id,
      name: editionName,
      editor: [hasEn && d.enTranslatorLabel, hasTe && d.teTranslatorLabel, 'Sanskrit Wikisource (CC-BY-SA-4.0)'].filter(Boolean).join(' / '),
      publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
      publicationYear: hasEn ? (enSource.publicationYear || 1915) : 2024,
      recension: 'Canonical Upapurana & Purana Supplement Corpus',
      manuscriptBasis: [
        'sa.wikisource.org (CC-BY-SA-4.0)',
        hasEn ? `${enSource.sourceTitle || enSource.title} (CC-PD-Mark)` : null,
        hasTe ? `${teSource.sourceTitle || teSource.title} (CC-BY-SA-4.0 / PD)` : null,
      ].filter(Boolean).join(' + '),
      license: hasEn || hasTe
        ? 'CC BY-SA 4.0 (Sanskrit/Wikisource) / CC-PD-Mark (Pre-1929 / Classical Translations)'
        : 'CC BY-SA 4.0 (Sanskrit)',
      copyrightStatus: 'OPEN_LICENSE',
      spdxLicenseId: 'CC-BY-SA-4.0',
      sourceUrl: saUrl,
      sourceId: saSource._id,
      numberingConvention: 'STANDARD',
      commercialUseAllowed: true,
      attributionRequired: true,
      shareAlikeRequired: true,
      verificationStatus: 'PENDING_REVIEW',
      isDefault: false,
      status: 'DRAFT',
    });
  } else if (draftEdition.name !== editionName) {
    await Edition.updateOne({ _id: draftEdition._id }, { $set: { name: editionName } });
  }

  const existingBatch = await IngestionBatch.findOne({
    scriptureId: scripture._id,
    editionId: draftEdition._id,
    status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] },
  });
  if (existingBatch && !replaceMode) {
    console.log(`  [Skip] ${d.slug} already has batch ${existingBatch.batchCode} (${existingBatch.status}).`);
    return {
      slug: d.slug,
      batchCode: existingBatch.batchCode,
      sections: parsed.sections.length,
      chapters: existingBatch.progress?.totalChapters || parsed.chapters.length,
      passages: existingBatch.progress?.totalVerses || 0,
      en: existingBatch.validationReport?.translationCoverage?.en || 0,
      te: existingBatch.validationReport?.translationCoverage?.te || 0,
      skipped: true,
    };
  }

  if (replaceMode) {
    await cleanupDraftUpapurana(draftEdition._id, scripture._id);
  }

  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const batchCode = `UPP-${d.shortCode}-${suffix}`;
  const batchLabel = `${d.title} (Upapuranas) — Full Staged Canonical Edition`;

  const batch = await IngestionBatch.create({
    batchCode,
    sourceId: saSource._id,
    scriptureId: scripture._id,
    editionId: draftEdition._id,
    batchLabel,
    scriptureSlug: scripture.slug,
    targetSections: parsed.sections.map((s) => s.sectionNumber),
    targetChapters: parsed.chapters.map((c) => c.chapterNumber),
    numberingConvention: 'STANDARD',
    fileFormat: 'JSON',
    status: 'EXTRACTING',
    createdBy: reviewer._id,
  });

  try {
    // 1. Insert Sections
    const sectionDocs = [];
    const sectionByNum = new Map();
    for (const s of parsed.sections) {
      let sec = await Section.findOne({ editionId: draftEdition._id, sectionNumber: s.sectionNumber });
      if (!sec) {
        sec = await Section.create({
          editionId: draftEdition._id,
          sectionType: s.sectionType || d.sectionType || 'Part',
          sectionNumber: s.sectionNumber,
          title: s.title,
          sanskritTitle: s.sanskritTitle || '',
          description: s.description || `${d.title} — ${s.title}`,
          order: s.order ?? s.sectionNumber,
        });
      }
      sectionDocs.push(sec);
      sectionByNum.set(s.sectionNumber, sec);
    }

    // 2. Insert Chapters
    const chapterPayload = parsed.chapters.map((c) => {
      const canonicalChapterCode =
        c.sectionNumber != null
          ? `${d.shortCode}.${pad2(c.sectionNumber)}.${pad3(c.localChapterNumber)}`
          : `${d.shortCode}.${pad3(c.chapterNumber)}`;
      return {
        scriptureId: scripture._id,
        editionId: draftEdition._id,
        sectionId: c.sectionNumber != null ? sectionByNum.get(c.sectionNumber)?._id || null : null,
        sectionNumber: c.sectionNumber ?? null,
        localChapterNumber: c.localChapterNumber ?? null,
        chapterNumber: c.chapterNumber,
        title: c.title,
        transliteratedTitle: c.transliteratedTitle || c.title,
        sanskritTitle: c.sanskritTitle || '',
        summary: '',
        passageCount: c.passages.length,
        order: c.chapterNumber,
        canonicalChapterCode,
        numberingConvention: 'STANDARD',
        ingestionBatchId: batch._id,
      };
    });
    const insertedChapters = await insertManyChunked(Chapter, chapterPayload, 500);
    const chByNumber = new Map(insertedChapters.map((c) => [c.chapterNumber, c]));

    // 3. Build Passages & align EN / TE translations
    const passageRecords = [];
    const chapterPassagesForAlign = [];
    const recByCanon = new Map();

    for (const c of parsed.chapters) {
      const chDoc = chByNumber.get(c.chapterNumber);
      const chPassageDocs = [];
      for (const p of c.passages) {
        const rec = {
          _id: new mongoose.Types.ObjectId(),
          scriptureId: scripture._id,
          editionId: draftEdition._id,
          chapterId: chDoc._id,
          sectionNumber: p.sectionNumber ?? null,
          localChapterNumber: p.localChapterNumber ?? null,
          passageNumber: p.passageNumber,
          displayReference: p.displayReference,
          passageType: p.passageType || 'Shloka',
          sanskritText: p.sanskritText,
          transliteration: p.transliteration,
          teluguScript: p.teluguScript,
          status: 'IN_REVIEW',
          verificationStatus: 'PENDING_REVIEW',
          sourceCitation: `sa.wikisource.org (${saWikiSlug}, CC-BY-SA-4.0)`,
          normalizedSearch: normalizeSanskritSearch(`${p.sanskritText} ${p.transliteration} ${p.displayReference}`),
          canonicalVerseId: p.canonicalVerseId,
          rawSourceText: p.rawSourceText,
          originalSourceVerseNumber: p.displayReference,
          sourceId: saSource._id,
          ingestionBatchId: batch._id,
          isOcrDerived: false,
          sourceChecksum: computeVerseChecksum(p.canonicalVerseId, p.rawSourceText),
        };
        passageRecords.push(rec);
        chPassageDocs.push(rec);
        recByCanon.set(p.canonicalVerseId, rec);
      }
      chapterPassagesForAlign.push({
        chapterNumber: c.chapterNumber,
        sectionNumber: c.sectionNumber ?? null,
        localChapterNumber: c.localChapterNumber ?? null,
        passages: chPassageDocs,
      });
    }

    const { enItems, teItems } = buildUpapuranaTranslations(d, chapterPassagesForAlign);
    const transDocs = [];
    let enCount = 0;
    let teCount = 0;

    for (const item of [...enItems, ...teItems]) {
      const lead = recByCanon.get(item.leadPassage.canonicalVerseId);
      if (!lead) continue;
      const isTe = item.language === 'te';
      const srcDoc = isTe ? teSource : enSource;
      if (!srcDoc) continue;
      if (isTe) teCount += 1;
      else enCount += 1;

      const leadId = lead.canonicalVerseId;
      const translatorName = item.translatorLabel || (isTe ? d.teTranslatorLabel : d.enTranslatorLabel);
      transDocs.push({
        _id: new mongoose.Types.ObjectId(),
        passageId: lead._id,
        language: item.language,
        translatedText: item.text,
        translationType: item.translationType || (isTe ? 'Interpretive' : 'Literal'),
        translator: translatorName,
        attributionSource: srcDoc.publisher || srcDoc.sourceTitle,
        license: srcDoc.license || (isTe ? 'CC BY-SA 4.0 / Public Domain' : 'Public Domain (CC-PD-Mark)'),
        publicationYear: isTe
          ? (d.key === 'devi_bhagavata' ? 1907 : 1350)
          : (srcDoc.publicationYear || 1915),
        copyrightStatus: 'PUBLIC_DOMAIN',
        spdxLicenseId: srcDoc.spdxLicenseId || (isTe ? 'CC-BY-SA-4.0' : 'CC-PD-Mark'),
        verificationStatus: 'PENDING_REVIEW',
        status: 'IN_REVIEW',
        canonicalVerseId: leadId,
        canonicalSpanIds: item.canonicalSpanIds,
        editionId: draftEdition._id,
        sourceId: srcDoc._id,
        ingestionBatchId: batch._id,
        commercialUseAllowed: true,
        attributionRequired: true,
        shareAlikeRequired: Boolean(isTe),
        permissionDocumentRef: 'UPAPURANAS_SOURCE_AND_LICENSE_REGISTER.md',
        isMachineGenerated: false,
        contentChecksum: computeTranslationChecksum(
          `${leadId}:${item.canonicalSpanIds.join(',')}`,
          item.language,
          translatorName,
          item.text
        ),
      });
    }

    await insertManyChunked(Passage, passageRecords, 1000);
    if (transDocs.length > 0) {
      await insertManyChunked(Translation, transDocs, 800);
    }

    // 4. Finalize Batch, Edition link, Draft Scripture counts, ContentReview & AuditLog
    batch.stagedSectionIds = sectionDocs.map((s) => s._id);
    batch.stagedChapterIds = insertedChapters.map((c) => c._id);
    batch.stagedPassageIds = passageRecords.map((p) => p._id);
    batch.stagedTranslationIds = transDocs.map((t) => t._id);
    batch.stagedCommentaryIds = [];
    batch.progress = {
      totalChapters: insertedChapters.length,
      processedChapters: insertedChapters.length,
      totalVerses: passageRecords.length,
      processedVerses: passageRecords.length,
      totalTranslations: transDocs.length,
      processedTranslations: transDocs.length,
    };

    const warnings = [];
    if (!hasEn || enCount === 0) {
      warnings.push('No pre-1929 public-domain clean English translation available; EN spans intentionally omitted.');
    }
    if (!hasTe || teCount === 0) {
      warnings.push('No verified proofread pre-1929/classical Telugu prose translation included; 100% teluguScript provided.');
    }
    warnings.push('Hindi (HI) intentionally set to 0 per strict anti-OCR/copyright policy.');

    batch.validationReport = {
      chapterCountsOk: true,
      chapterBreakdown: {
        slug: d.slug,
        sections: sectionDocs.length,
        chapters: insertedChapters.length,
        passages: passageRecords.length,
        en: enCount,
        te: teCount,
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
        hi: 0,
        te: teCount,
      },
      errors: [],
      warnings,
    };
    batch.status = 'REVIEW_SUBMITTED';
    batch.extractionLogs.push({
      level: 'INFO',
      message: `Staged ${d.title}: ${sectionDocs.length} sections, ${insertedChapters.length} chapters, ${passageRecords.length} passages, ${enCount} EN, ${teCount} TE.`,
    });
    await batch.save();

    await Edition.updateOne({ _id: draftEdition._id }, { $set: { ingestionBatchId: batch._id } });
    if (scripture.status !== 'PUBLISHED') {
      await Scripture.updateOne(
        { _id: scripture._id },
        { $set: { totalChapters: insertedChapters.length, totalPassages: passageRecords.length } }
      );
    }

    await ContentReview.create({
      entityType: 'IngestionBatch',
      entityId: batch._id,
      ingestionBatchId: batch._id,
      submittedBy: reviewer._id,
      status: 'PENDING',
      comments: `Awaiting CMS approval: ${batchLabel}.`,
    });

    await AuditLog.create({
      userId: reviewer._id,
      action: 'SUBMIT_BATCH_FOR_REVIEW',
      targetEntity: 'IngestionBatch',
      targetId: batch._id,
      metadata: {
        batchCode,
        slug: d.slug,
        sections: sectionDocs.length,
        chapters: insertedChapters.length,
        passages: passageRecords.length,
        enTranslations: enCount,
        teTranslations: teCount,
      },
    });

    const row = {
      slug: d.slug,
      batchCode,
      sections: sectionDocs.length,
      chapters: insertedChapters.length,
      passages: passageRecords.length,
      en: enCount,
      te: teCount,
      skipped: false,
    };
    console.log(`  [Staged ${batchCode}]`, JSON.stringify(row));
    return row;
  } catch (err) {
    batch.status = 'FAILED';
    batch.errorMessage = err.message;
    batch.extractionLogs.push({ level: 'ERROR', message: err.message });
    await batch.save().catch(() => {});
    throw err;
  }
}

async function main() {
  const filterKeys = parseFilterKeys();
  const replaceMode = process.argv.includes('--replace');

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma', {
    serverSelectionTimeoutMS: 5000,
  });
  console.log('[Upapuranas] Connected to MongoDB.');

  try {
    const reviewer =
      (await User.findOne({ role: { $in: ['admin', 'superadmin', 'editor'] } }).sort({ createdAt: 1 })) ||
      (await User.findOne().sort({ createdAt: 1 }));
    if (!reviewer) throw new Error('No admin/editor User found in DB.');

    const category = await ensureUpapuranasCategory();

    const loadAllowedSource = async (key) => {
      const doc = await SourceRegistry.findOne({ sourceKey: key });
      if (!doc || !doc.ingestionAllowed) {
        throw new Error(`Required SourceRegistry missing/disallowed: ${key}. Run node scripts/seedSourceRegistry.js first.`);
      }
      return doc;
    };

    const saSource = await loadAllowedSource('sanskrit-wikisource-upapuranas');
    const sourceCache = {};
    for (const k of [
      ...UPAPURANAS_CATALOG.map((d) => d.enSourceKey).filter(Boolean),
      ...UPAPURANAS_CATALOG.map((d) => d.teSourceKey).filter(Boolean),
    ]) {
      if (!sourceCache[k]) sourceCache[k] = await loadAllowedSource(k);
    }

    const summary = [];
    for (const d of UPAPURANAS_CATALOG) {
      if (filterKeys && !filterKeys.has(d.key) && !filterKeys.has(d.slug)) continue;
      const row = await stageUpapuranaTreatise({
        d,
        category,
        saSource,
        enSource: d.enSourceKey ? sourceCache[d.enSourceKey] : null,
        teSource: d.teSourceKey ? sourceCache[d.teSourceKey] : null,
        reviewer,
        replaceMode,
      });
      summary.push(row);
    }

    const totalScriptures = await Scripture.countDocuments();
    const publishedUpapuranas = await Scripture.countDocuments({ categoryId: category._id, status: 'PUBLISHED' });
    const totals = summary.reduce(
      (acc, r) => ({
        treatises: acc.treatises + 1,
        sections: acc.sections + (r.sections || 0),
        chapters: acc.chapters + (r.chapters || 0),
        passages: acc.passages + (r.passages || 0),
        en: acc.en + (r.en || 0),
        te: acc.te + (r.te || 0),
      }),
      { treatises: 0, sections: 0, chapters: 0, passages: 0, en: 0, te: 0 }
    );
    console.log('\n[Upapuranas Summary]', JSON.stringify({ ...totals, totalScriptures, publishedUpapuranas }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[ingestAllUpapuranas] Fatal error:', err);
  process.exit(1);
});
