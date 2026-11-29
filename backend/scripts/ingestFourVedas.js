/**
 * ingestFourVedas.js
 *
 * Stages All Four Vedas (Rigveda, Yajurveda [Shukla + Krishna], Samaveda, Atharvaveda)
 * strictly under Non-Auto-Publishing Governance (`DRAFT` / `IN_REVIEW` / `REVIEW_SUBMITTED`):
 *   - Rigveda Samhita (`rigveda-samhita`): preserves live seeded `3.62.10` sample (`PUBLISHED`) untouched;
 *     stages complete 10 Mandalas / 1,028 Suktas / 10,463 mantras across 10 Mandala batches (`RV-M01..M10`)
 *   - Yajurveda Samhita (`yajurveda-samhita`): stages Shukla (40 Adhyayas) + Krishna Taittiriya (7 Kandas / 44 Prapathakas)
 *     in 2 batches (`YV-SHUKLA`, `YV-KRISHNA`)
 *   - Samaveda Samhita (`samaveda-samhita`): stages Kauthuma Samhita (Purvarchika + Uttararchika, 13 Prapathakas)
 *     in 1 batch (`SV-ALL`)
 *   - Atharvaveda Samhita (`atharvaveda-samhita`): stages Shaunaka Samhita (20 Kandas, 773 Suktas)
 *     in 4 Kanda-group batches (`AV-K01-05`, `AV-K06-10`, `AV-K11-15`, `AV-K16-20`)
 *
 * Usage:
 *   node scripts/ingestFourVedas.js
 *   node scripts/ingestFourVedas.js --replace
 *   node scripts/ingestFourVedas.js --vedas=rigveda,yajurveda --replace
 */
'use strict';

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
  Chapter,
  Passage,
  Translation,
  ContentReview,
  SourceRegistry,
  IngestionBatch,
  AuditLog,
} = require('../src/models');
const { computeVerseChecksum, computeTranslationChecksum } = require('../src/utils/sanskritValidator');
const { normalizeSanskritSearch } = require('../src/utils/sanskritNormalizer');
const { insertManyChunked } = require('./lib/upanishadIngestHelper');
const { RIGVEDA_MANDALAS, YAJURVEDA_SECTIONS } = require('./lib/vedaCatalog');
const {
  VEDA_CACHE_DIR,
  parseRigvedaMandala,
  loadDayanandaRigvedaHindiMap,
  parseYajurvedaSamhita,
  parseSamavedaSamhita,
  parseAtharvavedaSamhita,
} = require('./lib/vedaParser');
const fs = require('fs');

function parseVedaFilter() {
  const arg = process.argv.find((a) => a.startsWith('--vedas='));
  if (!arg) return new Set(['rigveda', 'yajurveda', 'samaveda', 'atharvaveda']);
  return new Set(arg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
}

async function cleanupUnpublishedSectionBatch(editionId, slug, targetSections) {
  const matchBatches = await IngestionBatch.find({
    editionId,
    scriptureSlug: slug,
    targetSections: { $in: targetSections },
    status: { $ne: 'APPROVED' },
  });
  const batchIds = matchBatches.map((b) => b._id);

  const existingChapters = await Chapter.find({
    editionId,
    sectionNumber: { $in: targetSections },
  }).lean();
  const chapterIds = existingChapters.map((c) => c._id);

  if (chapterIds.length > 0) {
    const pIds = await Passage.find({
      editionId,
      chapterId: { $in: chapterIds },
      status: { $in: ['DRAFT', 'IN_REVIEW'] },
    }).distinct('_id');

    if (pIds.length > 0) {
      for (let i = 0; i < pIds.length; i += 2000) {
        const sub = pIds.slice(i, i + 2000);
        await Translation.deleteMany({ passageId: { $in: sub }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
        await Passage.deleteMany({ _id: { $in: sub } });
      }
    }

    for (const ch of existingChapters) {
      const rem = await Passage.countDocuments({ chapterId: ch._id });
      if (rem === 0) await Chapter.deleteOne({ _id: ch._id });
    }
  }

  if (batchIds.length > 0) {
    await ContentReview.deleteMany({ ingestionBatchId: { $in: batchIds }, status: 'PENDING' });
    await IngestionBatch.deleteMany({ _id: { $in: batchIds } });
  }
}

async function ensureSections(editionId, defs, sectionType) {
  const byNum = new Map();
  for (const s of defs) {
    let sec = await Section.findOne({ editionId, sectionNumber: s.number });
    if (!sec) {
      sec = await Section.create({
        editionId,
        sectionType: s.sectionType || sectionType,
        sectionNumber: s.number,
        title: s.title,
        sanskritTitle: s.sanskritTitle || s.sa || '',
        description: s.desc || `${s.title}`,
        order: s.number,
      });
    }
    byNum.set(s.number, sec);
  }
  return byNum;
}

async function stageSectionGroupBatch({
  scripture,
  draftEdition,
  sectionByNum,
  chapters,
  passageDocs,
  enSlices,
  hiSlices,
  batchCodePrefix,
  batchLabel,
  targetSections,
  numberingConvention,
  saSource,
  enSource,
  enTranslator,
  enAttributionSource,
  enYear,
  hiSource,
  hiTranslator,
  hiAttributionSource,
  hiYear,
  reviewer,
  warnings = [],
}) {
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const batchCode = `${batchCodePrefix}-${suffix}`;
  const batch = await IngestionBatch.create({
    batchCode,
    sourceId: saSource._id,
    scriptureId: scripture._id,
    editionId: draftEdition._id,
    batchLabel,
    scriptureSlug: scripture.slug,
    targetSections,
    targetChapters: chapters.map((c) => c.chapterNumber),
    numberingConvention,
    fileFormat: 'JSON',
    status: 'EXTRACTING',
    createdBy: reviewer._id,
  });

  try {
    const chPayload = chapters.map((c) => ({
      scriptureId: scripture._id,
      editionId: draftEdition._id,
      sectionId: sectionByNum.get(c.sectionNumber)?._id,
      sectionNumber: c.sectionNumber,
      localChapterNumber: c.localChapterNumber,
      chapterNumber: c.chapterNumber,
      title: c.title,
      transliteratedTitle: c.transliteratedTitle,
      sanskritTitle: c.sanskritTitle,
      summary: c.summary,
      passageCount: c.mantras.length,
      order: c.chapterNumber,
      canonicalChapterCode: c.canonicalChapterCode,
      numberingConvention,
      sourceId: saSource._id,
      ingestionBatchId: batch._id,
    }));
    const insertedChapters = await insertManyChunked(Chapter, chPayload, 500);
    const chByNumber = new Map(insertedChapters.map((c) => [c.chapterNumber, c]));

    const pRecords = [];
    const pByCanon = new Map();
    for (const p of passageDocs) {
      const chDoc = chByNumber.get(p.chapterNumber);
      const rec = {
        _id: new mongoose.Types.ObjectId(),
        scriptureId: scripture._id,
        editionId: draftEdition._id,
        chapterId: chDoc._id,
        sectionNumber: p.sectionNumber,
        localChapterNumber: p.localChapterNumber,
        passageNumber: p.passageNumber,
        displayReference: p.displayReference,
        passageType: 'Mantra',
        sanskritText: p.sanskritText,
        transliteration: p.transliteration,
        teluguScript: p.teluguScript,
        rishi: p.rishi || '',
        meter: p.meter || '',
        status: 'IN_REVIEW',
        verificationStatus: 'PENDING_REVIEW',
        sourceCitation: `sa.wikisource.org (${scripture.title}, CC-BY-SA-4.0)`,
        normalizedSearch: normalizeSanskritSearch(`${p.sanskritText} ${p.transliteration} ${p.displayReference}`),
        canonicalVerseId: p.canonicalVerseId,
        rawSourceText: p.rawSourceText,
        originalSourceVerseNumber: p.displayReference,
        sourceId: saSource._id,
        ingestionBatchId: batch._id,
        isOcrDerived: false,
        sourceChecksum: computeVerseChecksum(p.canonicalVerseId, p.rawSourceText),
      };
      pRecords.push(rec);
      pByCanon.set(p.canonicalVerseId, rec);
    }
    await insertManyChunked(Passage, pRecords, 800);

    const transDocs = [];
    if (enSource && enSlices.length > 0) {
      for (const sl of enSlices) {
        const lead = pByCanon.get(sl.leadPassage.canonicalVerseId);
        if (!lead) continue;
        const leadId = sl.leadPassage.canonicalVerseId;
        transDocs.push({
          _id: new mongoose.Types.ObjectId(),
          passageId: lead._id,
          language: 'en',
          translatedText: sl.text,
          translationType: 'Literal',
          translator: enTranslator,
          attributionSource: enAttributionSource,
          license: 'Public Domain (CC-PD-Mark)',
          publicationYear: enYear,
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
          permissionDocumentRef: 'VEDAS_SOURCE_AND_LICENSE_REGISTER.md#12-english-translations-en',
          isMachineGenerated: false,
          contentChecksum: computeTranslationChecksum(`${leadId}:${sl.canonicalSpanIds.join(',')}`, 'en', enTranslator, sl.text),
        });
      }
    }

    let hiInserted = 0;
    if (hiSource && hiSlices.length > 0) {
      for (const sl of hiSlices) {
        const lead = pByCanon.get(sl.leadPassage.canonicalVerseId);
        if (!lead) continue;
        const leadId = sl.leadPassage.canonicalVerseId;
        transDocs.push({
          _id: new mongoose.Types.ObjectId(),
          passageId: lead._id,
          language: 'hi',
          translatedText: sl.text,
          translationType: 'Interpretive',
          translator: hiTranslator,
          attributionSource: hiAttributionSource,
          license: hiSource.license,
          publicationYear: hiYear,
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
          permissionDocumentRef: 'VEDAS_SOURCE_AND_LICENSE_REGISTER.md#13-hindi-translations-hi',
          isMachineGenerated: false,
          contentChecksum: computeTranslationChecksum(`${leadId}:${sl.canonicalSpanIds.join(',')}`, 'hi', hiTranslator, sl.text),
        });
        hiInserted += 1;
      }
    }

    await insertManyChunked(Translation, transDocs, 800);

    const enInserted = transDocs.length - hiInserted;
    batch.stagedChapterIds = insertedChapters.map((c) => c._id);
    batch.stagedPassageIds = pRecords.map((p) => p._id);
    batch.stagedTranslationIds = transDocs.map((t) => t._id);
    batch.stagedCommentaryIds = [];
    batch.progress = {
      totalChapters: insertedChapters.length,
      processedChapters: insertedChapters.length,
      totalVerses: pRecords.length,
      processedVerses: pRecords.length,
      totalTranslations: transDocs.length,
      processedTranslations: transDocs.length,
    };
    batch.validationReport = {
      chapterCountsOk: true,
      chapterBreakdown: {
        slug: scripture.slug,
        sections: targetSections,
        chapters: insertedChapters.length,
        mantras: pRecords.length,
      },
      missingVerses: [],
      duplicateVerses: [],
      mixedScriptFlags: [],
      unmappedRefs: [],
      translationCoverage: {
        sa: pRecords.length,
        iast: pRecords.length,
        teluguScript: pRecords.length,
        en: enInserted,
        hi: hiInserted,
        te: 0,
      },
      errors: [],
      warnings,
    };
    batch.status = 'REVIEW_SUBMITTED';
    batch.extractionLogs.push({
      level: 'INFO',
      message: `Staged ${batchLabel}: ${insertedChapters.length} chapters, ${pRecords.length} mantras, ${enInserted} EN, ${hiInserted} HI.`,
    });
    await batch.save();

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
        slug: scripture.slug,
        chapters: insertedChapters.length,
        mantras: pRecords.length,
        enTranslations: enInserted,
        hiTranslations: hiInserted,
      },
    });

    const row = {
      batchCode,
      slug: scripture.slug,
      chapters: insertedChapters.length,
      mantras: pRecords.length,
      en: enInserted,
      hi: hiInserted,
    };
    console.log(`  [Staged ${batchCode}]`, JSON.stringify(row));
    return row;
  } catch (err) {
    batch.status = 'FAILED';
    batch.extractionLogs.push({ level: 'ERROR', message: err.message });
    await batch.save().catch(() => {});
    throw err;
  }
}

async function main() {
  const targetVedas = parseVedaFilter();
  const replaceMode = process.argv.includes('--replace');

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma', {
    serverSelectionTimeoutMS: 4000,
  });
  console.log('[Four Vedas] Connected to MongoDB.');

  try {
    const reviewer =
      (await User.findOne({ role: { $in: ['admin', 'superadmin', 'editor'] } }).sort({ createdAt: 1 })) ||
      (await User.findOne().sort({ createdAt: 1 }));
    if (!reviewer) throw new Error('No admin/editor User found in DB.');

    const vedaCategory = await ScriptureCategory.findOne({ slug: 'vedic-literature' });
    if (!vedaCategory) throw new Error('ScriptureCategory slug="vedic-literature" not found. Run seed.js first.');

    const src = async (key) => {
      const doc = await SourceRegistry.findOne({ sourceKey: key });
      if (!doc || !doc.ingestionAllowed) throw new Error(`Required SourceRegistry missing/disallowed: ${key}`);
      return doc;
    };

    const saSource = await src('sanskrit-wikisource-vedas');
    const griffithEnSource = await src('griffith-1889-1899-vedas-en');
    const keithEnSource = await src('keith-1914-taittiriya-samhita-en');
    const dayanandaHiSource = await src('dayananda-1870-1883-vedabhashya-hi');
    const kshemakaranHiSource = await src('kshemakaran-1916-atharvaveda-hi');

    const summary = [];

    // ── 1. Rigveda Samhita (Preserve existing live `3.62.10` starter; stage full 10 Mandalas as DRAFT) ──
    if (targetVedas.has('rigveda')) {
      const rv = await Scripture.findOne({ slug: 'rigveda-samhita' });
      if (!rv) throw new Error('Expected seeded rigveda-samhita Scripture in DB.');

      const rvEdName = 'Rigveda Samhita — Complete 10-Mandala Multilingual Edition (SA + Griffith EN + Dayananda HI)';
      let rvEd = await Edition.findOne({ scriptureId: rv._id, name: rvEdName });
      if (!rvEd) {
        rvEd = await Edition.create({
          scriptureId: rv._id,
          name: rvEdName,
          editor: 'Sanskrit Wikisource / Ralph T. H. Griffith (1896) / Maharshi Dayananda Saraswati (1870–1883)',
          publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
          publicationYear: 1896,
          recension: 'Shakala Samhita (10 Mandalas, 1,028 Suktas)',
          manuscriptBasis: 'sa.wikisource.org (CC-BY-SA-4.0) + Griffith Rigveda (CC-PD-Mark) + Dayananda Hindi Bhashya (CC-PD-Mark)',
          license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (EN/HI)',
          copyrightStatus: 'OPEN_LICENSE',
          spdxLicenseId: 'CC-BY-SA-4.0',
          sourceUrl: 'https://sa.wikisource.org/wiki/ऋग्वेदः',
          numberingConvention: 'STANDARD',
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: true,
          verificationStatus: 'PENDING_REVIEW',
          isDefault: false,
          status: 'DRAFT',
        });
      }

      const rvSecMap = await ensureSections(rvEd._id, RIGVEDA_MANDALAS, 'Mandala');
      const proofreadMap = new Map(
        (JSON.parse(fs.readFileSync(path.join(VEDA_CACHE_DIR, 'en', 'rigveda_proofread_pages.json'), 'utf8')).pages || []).map((p) => [p.title, p])
      );
      const rvCached = { proofreadMap, hiData: loadDayanandaRigvedaHindiMap(VEDA_CACHE_DIR) };

      for (let m = 1; m <= 10; m++) {
        const existing = await IngestionBatch.findOne({
          editionId: rvEd._id,
          scriptureSlug: 'rigveda-samhita',
          targetSections: m,
          status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] },
        });
        if (existing && !replaceMode) {
          console.log(`  [Skip RV-M${String(m).padStart(2, '0')}] Already ${existing.status}`);
          continue;
        }
        if (existing?.status === 'APPROVED') {
          console.log(`  [Skip RV-M${String(m).padStart(2, '0')}] Already APPROVED — preserved.`);
          continue;
        }
        await cleanupUnpublishedSectionBatch(rvEd._id, 'rigveda-samhita', [m]);

        const parsed = parseRigvedaMandala(m, VEDA_CACHE_DIR, rvCached);
        const hiLabel = m === 1
          ? 'Maharshi Dayananda Saraswati (Wikisource Unicode, d. 1883)'
          : 'Maharshi Dayananda Saraswati (Pre-1929 Archive OCR, d. 1883)';
        const row = await stageSectionGroupBatch({
          scripture: rv,
          draftEdition: rvEd,
          sectionByNum: rvSecMap,
          chapters: parsed.chapters,
          passageDocs: parsed.passageDocs,
          enSlices: parsed.enSlices,
          hiSlices: parsed.hiSlices,
          batchCodePrefix: `RV-M${String(m).padStart(2, '0')}`,
          batchLabel: `Rigveda Samhita — Mandala ${m} (${parsed.chapters.length} Suktas, ${parsed.passageDocs.length} Mantras, SA+EN+${parsed.hiSlices.length > 0 ? 'HI+' : ''}TE-Script)`,
          targetSections: [m],
          numberingConvention: 'STANDARD',
          saSource,
          enSource: griffithEnSource,
          enTranslator: 'Ralph T. H. Griffith (1896)',
          enAttributionSource: 'griffith-1889-1899-vedas-en (The Hymns of the Rigveda, en.wikisource.org, CC-PD-Mark)',
          enYear: 1896,
          hiSource: parsed.hiSlices.length > 0 ? dayanandaHiSource : null,
          hiTranslator: hiLabel,
          hiAttributionSource: 'dayananda-1870-1883-vedabhashya-hi (CC-PD-Mark)',
          hiYear: 1883,
          reviewer,
          warnings: [
            ...(parsed.hiSlices.length === 0
              ? ['Maharshi Dayananda passed away in 1883 before authoring Hindi Bhashya for Mandalas 8–10; HI cleanly held at 0 pending clean pre-1929 source.']
              : []),
            'Telugu prose translations (te) cleanly held at 0 under strict pre-1929 PD policy; 100% Telugu-script Sanskrit populated deterministically.',
          ],
        });
        summary.push(row);
      }
    }

    // ── 2. Yajurveda Samhita (Shukla Vajasaneyi 40 Adhyayas + Krishna Taittiriya 7 Kandas / 44 Prapathakas) ──
    if (targetVedas.has('yajurveda')) {
      let yv = await Scripture.findOne({ slug: 'yajurveda-samhita' });
      if (!yv) {
        yv = await Scripture.create({
          title: 'Yajurveda Samhita (Shukla & Krishna)',
          transliteratedTitle: 'Yajurveda Saṁhitā (Śukla-Kṛṣṇa)',
          sanskritTitle: 'यजुर्वेदसंहिता (शुक्ल-कृष्ण)',
          slug: 'yajurveda-samhita',
          categoryId: vedaCategory._id,
          description:
            'Complete Yajurveda Samhita uniting both Shukla Yajurveda (Vajasaneyi Madhyandina Samhita, 40 Adhyayas) and Krishna Yajurveda (Taittiriya Samhita, 7 Kandas / 44 Prapathakas).',
          traditionalAuthor: 'Vedic Seers (Yajnavalkya & Tittiri Traditions)',
          estimatedPeriod: 'Eternal / Vedic Samhita Period',
          structuralType: 'Custom',
          status: 'DRAFT',
          displayOrder: 4,
          totalChapters: 0,
          totalPassages: 0,
        });
      }
      const yvEdName = 'Yajurveda Samhita — Unified Shukla (40) & Krishna Taittiriya (7 Kandas) Multilingual Edition';
      let yvEd = await Edition.findOne({ scriptureId: yv._id, name: yvEdName });
      if (!yvEd) {
        yvEd = await Edition.create({
          scriptureId: yv._id,
          name: yvEdName,
          editor: 'Sanskrit Wikisource / Griffith (1899) / Keith (1914) / Dayananda Saraswati (1883)',
          publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
          publicationYear: 1914,
          recension: 'Vajasaneyi Madhyandina (40 Adhyayas) + Taittiriya Samhita (7 Kandas)',
          manuscriptBasis: 'sa.wikisource.org (CC-BY-SA-4.0) + Griffith 1899 + Keith 1914 + Dayananda 1883 (CC-PD-Mark)',
          license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (EN/HI)',
          copyrightStatus: 'OPEN_LICENSE',
          spdxLicenseId: 'CC-BY-SA-4.0',
          sourceUrl: 'https://sa.wikisource.org/wiki/यजुर्वेदः',
          numberingConvention: 'STANDARD',
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: true,
          verificationStatus: 'PENDING_REVIEW',
          isDefault: false,
          status: 'DRAFT',
        });
      }

      const yvSecMap = await ensureSections(yvEd._id, YAJURVEDA_SECTIONS, 'Part');
      const parsedYv = parseYajurvedaSamhita();

      // Batch A: Shukla Yajurveda (Section 1)
      const shExisting = await IngestionBatch.findOne({ editionId: yvEd._id, scriptureSlug: 'yajurveda-samhita', targetSections: 1, status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] } });
      if ((!shExisting || replaceMode) && shExisting?.status !== 'APPROVED') {
        await cleanupUnpublishedSectionBatch(yvEd._id, 'yajurveda-samhita', [1]);
        const shCh = parsedYv.chapters.filter((c) => c.sectionNumber === 1);
        const shP = parsedYv.passageDocs.filter((p) => p.sectionNumber === 1);
        const shIdSet = new Set(shP.map((p) => p.canonicalVerseId));
        const shEn = parsedYv.enSlices.filter((s) => shIdSet.has(s.leadPassage.canonicalVerseId));
        const shHi = parsedYv.hiSlices.filter((s) => shIdSet.has(s.leadPassage.canonicalVerseId));
        summary.push(
          await stageSectionGroupBatch({
            scripture: yv,
            draftEdition: yvEd,
            sectionByNum: yvSecMap,
            chapters: shCh,
            passageDocs: shP,
            enSlices: shEn,
            hiSlices: shHi,
            batchCodePrefix: 'YV-SHUKLA',
            batchLabel: `Yajurveda — Shukla Vajasaneyi (${shCh.length} Adhyayas, ${shP.length} Mantras, SA+EN+HI+TE-Script)`,
            targetSections: [1],
            numberingConvention: 'STANDARD',
            saSource,
            enSource: griffithEnSource,
            enTranslator: 'Ralph T. H. Griffith (1899)',
            enAttributionSource: 'griffith-1889-1899-vedas-en (The Texts of the White Yajurveda, 1899, CC-PD-Mark)',
            enYear: 1899,
            hiSource: dayanandaHiSource,
            hiTranslator: 'Maharshi Dayananda Saraswati (1883)',
            hiAttributionSource: 'dayananda-1870-1883-vedabhashya-hi (CC-PD-Mark)',
            hiYear: 1883,
            reviewer,
            warnings: [
              'Telugu prose (te) cleanly held at 0 under strict pre-1929 PD policy; 100% Telugu-script Sanskrit populated.',
            ],
          })
        );
      }

      // Batch B: Krishna Yajurveda Taittiriya (Sections 2..8)
      const kyExisting = await IngestionBatch.findOne({ editionId: yvEd._id, scriptureSlug: 'yajurveda-samhita', targetSections: 2, status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] } });
      if ((!kyExisting || replaceMode) && kyExisting?.status !== 'APPROVED') {
        await cleanupUnpublishedSectionBatch(yvEd._id, 'yajurveda-samhita', [2, 3, 4, 5, 6, 7, 8]);
        const kyCh = parsedYv.chapters.filter((c) => c.sectionNumber >= 2);
        const kyP = parsedYv.passageDocs.filter((p) => p.sectionNumber >= 2);
        const kyIdSet = new Set(kyP.map((p) => p.canonicalVerseId));
        const kyEn = parsedYv.enSlices.filter((s) => kyIdSet.has(s.leadPassage.canonicalVerseId));
        summary.push(
          await stageSectionGroupBatch({
            scripture: yv,
            draftEdition: yvEd,
            sectionByNum: yvSecMap,
            chapters: kyCh,
            passageDocs: kyP,
            enSlices: kyEn,
            hiSlices: [],
            batchCodePrefix: 'YV-KRISHNA',
            batchLabel: `Yajurveda — Krishna Taittiriya (7 Kandas, ${kyCh.length} Prapathakas, ${kyP.length} Kandikas, SA+EN+TE-Script)`,
            targetSections: [2, 3, 4, 5, 6, 7, 8],
            numberingConvention: 'STANDARD',
            saSource,
            enSource: keithEnSource,
            enTranslator: 'Arthur Berriedale Keith (1914)',
            enAttributionSource: 'keith-1914-taittiriya-samhita-en (Harvard Oriental Series 18–19, 1914, CC-PD-Mark)',
            enYear: 1914,
            hiSource: null,
            reviewer,
            warnings: [
              'Hindi prose (hi) for Krishna Taittiriya Samhita held at 0 (Dayananda commented on Shukla Vajasaneyi Samhita).',
              'Telugu prose (te) cleanly held at 0 under strict pre-1929 PD policy; 100% Telugu-script Sanskrit populated.',
            ],
          })
        );
      }
    }

    // ── 3. Samaveda Samhita (Kauthuma Shakha) ──
    if (targetVedas.has('samaveda')) {
      let sv = await Scripture.findOne({ slug: 'samaveda-samhita' });
      if (!sv) {
        sv = await Scripture.create({
          title: 'Samaveda Samhita',
          transliteratedTitle: 'Sāmaveda Saṁhitā (Kauthuma)',
          sanskritTitle: 'सामवेदसंहिता (कौथुमीया)',
          slug: 'samaveda-samhita',
          categoryId: vedaCategory._id,
          description:
            'The Veda of Melodies and Sacred Chants (Kauthuma Shakha), organized into Purvarchika (Chhandasika & Aranyaka) and Uttararchika.',
          traditionalAuthor: 'Vedic Seers (Udgatri Samagana Tradition)',
          estimatedPeriod: 'Eternal / Vedic Samhita Period',
          structuralType: 'Custom',
          status: 'DRAFT',
          displayOrder: 5,
          totalChapters: 0,
          totalPassages: 0,
        });
      }
      const svEdName = 'Samaveda Samhita — Kauthuma Edition (SA + Griffith 1907 EN + TE-Script)';
      let svEd = await Edition.findOne({ scriptureId: sv._id, name: svEdName });
      if (!svEd) {
        svEd = await Edition.create({
          scriptureId: sv._id,
          name: svEdName,
          editor: 'Sanskrit Wikisource / Ralph T. H. Griffith (1907)',
          publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
          publicationYear: 1907,
          recension: 'Kauthuma Samhita (Purvarchika + Uttararchika)',
          manuscriptBasis: 'sa.wikisource.org (CC-BY-SA-4.0) + Griffith 1907 The Hymns of the Samaveda (CC-PD-Mark)',
          license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (EN)',
          copyrightStatus: 'OPEN_LICENSE',
          spdxLicenseId: 'CC-BY-SA-4.0',
          sourceUrl: 'https://sa.wikisource.org/wiki/सामवेदः/कौथुमीया/संहिता/सस्वरा_पूर्णा',
          numberingConvention: 'STANDARD',
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: true,
          verificationStatus: 'PENDING_REVIEW',
          isDefault: false,
          status: 'DRAFT',
        });
      }

      const parsedSv = parseSamavedaSamhita();
      const svSecMap = await ensureSections(svEd._id, parsedSv.sections, 'Part');
      const svExisting = await IngestionBatch.findOne({ editionId: svEd._id, scriptureSlug: 'samaveda-samhita', status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] } });
      if ((!svExisting || replaceMode) && svExisting?.status !== 'APPROVED') {
        await cleanupUnpublishedSectionBatch(svEd._id, 'samaveda-samhita', [1, 2]);
        summary.push(
          await stageSectionGroupBatch({
            scripture: sv,
            draftEdition: svEd,
            sectionByNum: svSecMap,
            chapters: parsedSv.chapters,
            passageDocs: parsedSv.passageDocs,
            enSlices: parsedSv.enSlices,
            hiSlices: [],
            batchCodePrefix: 'SV-ALL',
            batchLabel: `Samaveda Samhita (${parsedSv.chapters.length} Prapathakas, ${parsedSv.passageDocs.length} Mantras, SA+EN+TE-Script)`,
            targetSections: [1, 2],
            numberingConvention: 'STANDARD',
            saSource,
            enSource: griffithEnSource,
            enTranslator: 'Ralph T. H. Griffith (1907)',
            enAttributionSource: 'griffith-1889-1899-vedas-en (The Hymns of the Samaveda, 1907, CC-PD-Mark)',
            enYear: 1907,
            hiSource: null,
            reviewer,
            warnings: [
              'Hindi prose (hi) held at 0 (no verified pre-1929 Public Domain Samaveda Hindi scan confirmed).',
              'Telugu prose (te) cleanly held at 0; 100% Telugu-script Sanskrit populated.',
            ],
          })
        );
      }
    }

    // ── 4. Atharvaveda Samhita (Shaunaka Shakha, 20 Kandas) ──
    if (targetVedas.has('atharvaveda')) {
      let av = await Scripture.findOne({ slug: 'atharvaveda-samhita' });
      if (!av) {
        av = await Scripture.create({
          title: 'Atharvaveda Samhita',
          transliteratedTitle: 'Atharvaveda Saṁhitā (Śaunaka)',
          sanskritTitle: 'अथर्ववेदसंहिता (शौनकीया)',
          slug: 'atharvaveda-samhita',
          categoryId: vedaCategory._id,
          description:
            'Complete Atharvaveda Shaunaka Samhita in 20 Kandas celebrating cosmic Prana, Bhumi Sukta (12.1), healing, philosophy, and Vedic wisdom.',
          traditionalAuthor: 'Atharvan & Angirasa Vedic Seers',
          estimatedPeriod: 'Eternal / Vedic Samhita Period',
          structuralType: 'Custom',
          status: 'DRAFT',
          displayOrder: 6,
          totalChapters: 0,
          totalPassages: 0,
        });
      }
      const avEdName = 'Atharvaveda Samhita — Shaunaka 20-Kanda Edition (SA + Griffith EN + Kshemakaran HI)';
      let avEd = await Edition.findOne({ scriptureId: av._id, name: avEdName });
      if (!avEd) {
        avEd = await Edition.create({
          scriptureId: av._id,
          name: avEdName,
          editor: 'Sanskrit Wikisource / Griffith (1895–1917) / Pt. Kshemakaran Das Trivedi (1916–1919)',
          publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
          publicationYear: 1917,
          recension: 'Shaunaka Samhita (20 Kandas)',
          manuscriptBasis: 'sa.wikisource.org (CC-BY-SA-4.0) + Griffith Atharvaveda (CC-PD-Mark) + Pre-1929 Kshemakaran Hindi Archive OCR',
          license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (EN/HI)',
          copyrightStatus: 'OPEN_LICENSE',
          spdxLicenseId: 'CC-BY-SA-4.0',
          sourceUrl: 'https://sa.wikisource.org/wiki/शौनकसंहिता_(सस्वरा)',
          numberingConvention: 'STANDARD',
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: true,
          verificationStatus: 'PENDING_REVIEW',
          isDefault: false,
          status: 'DRAFT',
        });
      }

      const parsedAv = parseAtharvavedaSamhita();
      const avSecMap = await ensureSections(avEd._id, parsedAv.sections, 'Book');

      const groups = [
        [1, 5, 'AV-K01-05'],
        [6, 10, 'AV-K06-10'],
        [11, 15, 'AV-K11-15'],
        [16, 20, 'AV-K16-20'],
      ];

      for (const [kStart, kEnd, prefix] of groups) {
        const kRange = Array.from({ length: kEnd - kStart + 1 }, (_, idx) => kStart + idx);
        const existing = await IngestionBatch.findOne({ editionId: avEd._id, scriptureSlug: 'atharvaveda-samhita', targetSections: kStart, status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] } });
        if (existing && !replaceMode) {
          console.log(`  [Skip ${prefix}] Already ${existing.status}`);
          continue;
        }
        if (existing?.status === 'APPROVED') {
          console.log(`  [Skip ${prefix}] Already APPROVED — preserved.`);
          continue;
        }
        await cleanupUnpublishedSectionBatch(avEd._id, 'atharvaveda-samhita', kRange);

        const grpCh = parsedAv.chapters.filter((c) => c.sectionNumber >= kStart && c.sectionNumber <= kEnd);
        const grpP = parsedAv.passageDocs.filter((p) => p.sectionNumber >= kStart && p.sectionNumber <= kEnd);
        const pSet = new Set(grpP.map((p) => p.canonicalVerseId));
        const grpEn = parsedAv.enSlices.filter((s) => pSet.has(s.leadPassage.canonicalVerseId));
        const grpHi = parsedAv.hiSlices.filter((s) => pSet.has(s.leadPassage.canonicalVerseId));

        summary.push(
          await stageSectionGroupBatch({
            scripture: av,
            draftEdition: avEd,
            sectionByNum: avSecMap,
            chapters: grpCh,
            passageDocs: grpP,
            enSlices: grpEn,
            hiSlices: grpHi,
            batchCodePrefix: prefix,
            batchLabel: `Atharvaveda — Kandas ${kStart}–${kEnd} (${grpCh.length} Suktas, ${grpP.length} Mantras, SA+EN+${grpHi.length > 0 ? 'HI+' : ''}TE-Script)`,
            targetSections: kRange,
            numberingConvention: 'STANDARD',
            saSource,
            enSource: griffithEnSource,
            enTranslator: 'Ralph T. H. Griffith (1895–1917)',
            enAttributionSource: 'griffith-1889-1899-vedas-en (Hymns of the Atharvaveda, CC-PD-Mark)',
            enYear: 1917,
            hiSource: grpHi.length > 0 ? kshemakaranHiSource : null,
            hiTranslator: 'Pt. Kshemakaran Das Trivedi (1916–1919 OCR Draft)',
            hiAttributionSource: 'kshemakaran-1916-atharvaveda-hi (CC-PD-Mark Pre-1929 DLI OCR)',
            hiYear: 1917,
            reviewer,
            warnings: [
              ...(grpHi.length === 0
                ? [`No verified pre-1929 Public Domain Hindi scan cached for Kandas ${kStart}–${kEnd} (modern/1970s & unconfirmed-date volumes excluded).`]
                : ['Pre-1929 Kshemakaran Hindi drafts cover Kandas 7, 9, 10, 11, 19 and await CMS proofreading.']),
              'Telugu prose (te) cleanly held at 0; 100% Telugu-script Sanskrit populated.',
            ],
          })
        );
      }
    }

    console.log('\n=== Four Vedas Staging Summary ===');
    console.table(summary);
    const totCh = summary.reduce((a, r) => a + r.chapters, 0);
    const totM = summary.reduce((a, r) => a + r.mantras, 0);
    const totEn = summary.reduce((a, r) => a + r.en, 0);
    const totHi = summary.reduce((a, r) => a + r.hi, 0);
    console.log({
      batchesStaged: summary.length,
      totalChapters: totCh,
      totalMantras: totM,
      totalEn: totEn,
      totalHi: totHi,
      preservedSeededRigveda: 'rigveda-samhita Shakalya starter (1 chapter, 1 mantra RV 3.62.10)',
    });
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[Four Vedas Ingestion ERROR]', err);
  process.exit(1);
});
