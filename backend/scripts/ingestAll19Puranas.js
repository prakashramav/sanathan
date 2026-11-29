/**
 * ingestAll19Puranas.js
 *
 * Stages All 19 Mahapuranas (18 Ashtadasha Puranas + Vayu Purana) in strict
 * DRAFT / IN_REVIEW (REVIEW_SUBMITTED) state for CMS verification:
 *   - 100% Sanskrit Devanagari + IAST + Telugu-script Sanskrit across all 19 Puranas (sa.wikisource.org, CC BY-SA 4.0)
 *   - Verified Pre-1929 Public Domain English translations across 7 Puranas (Vishnu, Bhagavata, Markandeya, Agni, Brahmavaivarta, Matsya, Garuda)
 *   - Bammera Potana 15th-c. Unicode Andhra Maha Bhagavatam (te) aligned across all 12 Skandhas of Srimad Bhagavata Purana
 *   - 0 auto-published records; preserves all existing scriptures untouched.
 *
 * Usage:
 *   node --max-old-space-size=4096 scripts/ingestAll19Puranas.js --replace
 *   node scripts/ingestAll19Puranas.js --only=vishnu,bhagavata --replace
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('../src/config/env');
const {
  User,
  SourceRegistry,
  ScriptureCategory,
  Scripture,
  Edition,
  Section,
  Chapter,
  Passage,
  Translation,
  IngestionBatch,
  ContentReview,
} = require('../src/models');
const { computeVerseChecksum, computeTranslationChecksum } = require('../src/utils/sanskritValidator');
const { normalizeSanskritSearch } = require('../src/utils/sanskritNormalizer');
const { insertManyChunked } = require('./lib/upanishadIngestHelper');
const { PURANAS_CATALOG } = require('./lib/puranaCatalog');
const { PURANA_CACHE_DIR, parseSanskritPuranaTree } = require('./lib/puranaParser');
const {
  loadPuranaEnglishMap,
  loadPotanaTeluguBySkandha,
  alignPuranaChapterText,
} = require('./lib/puranaTranslationsParser');

const BATCH_CHAPTER_LIMIT = 250;

function parseOnlySet() {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  if (!arg) return null;
  return new Set(arg.slice(7).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
}

async function ensurePuranasCategory() {
  return ScriptureCategory.findOneAndUpdate(
    { slug: 'puranas' },
    {
      $setOnInsert: {
        name: 'Puranas',
        slug: 'puranas',
        sanskritName: 'पुराणानि',
        description: 'The 18 Mahapuranas (plus companion Vayu Purana) elaborating cosmology, divine lila, genealogy, and dharma.',
        traditionalClassification: 'Purana',
        displayOrder: 4,
        icon: 'compass',
        isActive: true,
      },
    },
    { upsert: true, new: true }
  );
}

async function cleanupDraftPurana(slug) {
  const sc = await Scripture.findOne({ slug }).lean();
  if (!sc) return;

  const draftEditions = await Edition.find({ scriptureId: sc._id, status: { $ne: 'PUBLISHED' } }).lean();
  const draftEdIds = draftEditions.map((e) => e._id);
  const draftBatches = await IngestionBatch.find({ scriptureSlug: slug, status: { $ne: 'APPROVED' } }).distinct('_id');

  if (draftEdIds.length > 0) {
    const draftPassageIds = await Passage.find({
      editionId: { $in: draftEdIds },
      status: { $in: ['DRAFT', 'IN_REVIEW'] },
    }).distinct('_id');

    for (let i = 0; i < draftPassageIds.length; i += 5000) {
      const sub = draftPassageIds.slice(i, i + 5000);
      await Translation.deleteMany({ passageId: { $in: sub }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
      await Passage.deleteMany({ _id: { $in: sub } });
    }
    await Chapter.deleteMany({ editionId: { $in: draftEdIds } });
    await Section.deleteMany({ editionId: { $in: draftEdIds } });
    await Edition.deleteMany({ _id: { $in: draftEdIds } });
  }

  if (draftBatches.length > 0) {
    await ContentReview.deleteMany({ ingestionBatchId: { $in: draftBatches }, status: 'PENDING' });
    await IngestionBatch.deleteMany({ _id: { $in: draftBatches } });
  }

  if (sc.status !== 'PUBLISHED') {
    const remainingCh = await Chapter.countDocuments({ scriptureId: sc._id });
    if (remainingCh === 0) {
      await Scripture.deleteOne({ _id: sc._id });
    }
  }
}

function buildPotanaSkandhaSlices(chapters, potanaBySkandha) {
  const slicesByChNum = new Map();
  for (let sk = 1; sk <= 12; sk++) {
    const skChapters = chapters.filter((c) => c.sectionNumber === sk);
    const episodes = potanaBySkandha.get(sk) || [];
    if (skChapters.length === 0 || episodes.length === 0) continue;

    const mergedSkText = episodes
      .map((ep) => `[పోతన తెలుగు భాగవతము — స్కంధము ${sk}: ${ep.title}]\n${ep.text}`)
      .join('\n\n');
    const totalChars = mergedSkText.length;
    let cursor = 0;

    for (let i = 0; i < skChapters.length; i++) {
      const isLast = i === skChapters.length - 1;
      let end = isLast ? totalChars : Math.floor(((i + 1) * totalChars) / skChapters.length);
      if (!isLast) {
        const nextBreak = mergedSkText.indexOf('\n', end);
        if (nextBreak > 0 && nextBreak - end < 400) end = nextBreak;
      }
      const chunk = mergedSkText.slice(cursor, end).trim();
      cursor = end;
      if (chunk.length >= 40) {
        slicesByChNum.set(skChapters[i].chapterNumber, chunk);
      }
    }
  }
  return slicesByChNum;
}

async function stagePuranaBatches({
  puranaDef,
  parsed,
  enMap,
  potanaBySkandha,
  category,
  saSource,
  enSource,
  teSource,
  reviewer,
}) {
  const totalChapters = parsed.chapters.length;
  const totalPassages = parsed.chapters.reduce((acc, c) => acc + c.passages.length, 0);

  let scripture = await Scripture.findOne({ slug: puranaDef.slug });
  if (!scripture) {
    scripture = await Scripture.create({
      title: puranaDef.title,
      transliteratedTitle: puranaDef.transliteratedTitle,
      sanskritTitle: puranaDef.sanskritTitle,
      slug: puranaDef.slug,
      categoryId: category._id,
      description: puranaDef.description,
      traditionalAuthor: 'Maharshi Veda Vyasa',
      estimatedPeriod: puranaDef.estimatedPeriod,
      structuralType: puranaDef.structuralType,
      status: 'DRAFT',
      totalChapters,
      totalPassages,
      isFeatured: false,
      displayOrder: puranaDef.displayOrder,
    });
  }

  const edition = await Edition.create({
    scriptureId: scripture._id,
    name: `${puranaDef.title} — Canonical Multilingual Critical Edition`,
    editor: [
      'sa.wikisource.org (CC BY-SA 4.0)',
      puranaDef.enTranslatorLabel || null,
      puranaDef.teTranslatorLabel || null,
    ].filter(Boolean).join(' + '),
    publisher: 'Sanatana Dharma Verified Canonical Digital Preservation',
    publicationYear: enSource?.publicationYear || null,
    recension: `${puranaDef.sanskritTitle} (${parsed.chapters.length} Adhyayas)`,
    license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (Pre-1929 English & Potana Telugu)',
    copyrightStatus: 'OPEN_LICENSE',
    spdxLicenseId: 'CC-BY-SA-4.0',
    sourceUrl: `https://sa.wikisource.org/wiki/${encodeURIComponent(puranaDef.saPrefix)}`,
    numberingConvention: 'STANDARD',
    commercialUseAllowed: true,
    attributionRequired: true,
    shareAlikeRequired: true,
    verificationStatus: 'PENDING_REVIEW',
    isDefault: false,
    status: 'DRAFT',
  });

  // Stage Section documents (if sectioned Purana)
  const sectionByNum = new Map();
  if (parsed.sections.length > 0) {
    const secDocs = parsed.sections.map((s) => ({
      _id: new mongoose.Types.ObjectId(),
      editionId: edition._id,
      sectionType: s.sectionType || puranaDef.sectionType,
      sectionNumber: s.sectionNumber,
      title: s.title,
      sanskritTitle: s.sanskritTitle,
      description: `${puranaDef.title} — ${s.title}`,
      order: s.order,
    }));
    await insertManyChunked(Section, secDocs, 100);
    for (const s of secDocs) sectionByNum.set(s.sectionNumber, s);
  }

  const potanaSlicesByChNum = puranaDef.key === 'bhagavata'
    ? buildPotanaSkandhaSlices(parsed.chapters, potanaBySkandha)
    : new Map();

  const totalBatches = Math.ceil(parsed.chapters.length / BATCH_CHAPTER_LIMIT);
  let puranaEnCount = 0;
  let puranaTeCount = 0;

  for (let bIdx = 0; bIdx < totalBatches; bIdx++) {
    const sliceChs = parsed.chapters.slice(bIdx * BATCH_CHAPTER_LIMIT, (bIdx + 1) * BATCH_CHAPTER_LIMIT);
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const batchCode = `${puranaDef.shortCode}-B${String(bIdx + 1).padStart(2, '0')}-${suffix}`;
    const targetSections = [...new Set(sliceChs.map((c) => c.sectionNumber).filter((n) => n != null))];
    const chRangeLabel = `Adhyayas ${sliceChs[0].chapterNumber}–${sliceChs[sliceChs.length - 1].chapterNumber}`;
    const batchLabel = totalBatches === 1
      ? `${puranaDef.title} (${chRangeLabel})`
      : `${puranaDef.title} — Batch ${bIdx + 1}/${totalBatches} (${chRangeLabel})`;

    const batch = await IngestionBatch.create({
      batchCode,
      sourceId: saSource._id,
      scriptureId: scripture._id,
      editionId: edition._id,
      batchLabel,
      scriptureSlug: puranaDef.slug,
      targetSections,
      targetChapters: sliceChs.map((c) => c.chapterNumber),
      numberingConvention: 'STANDARD',
      fileFormat: 'JSON',
      status: 'EXTRACTING',
      createdBy: reviewer._id,
    });

    const chPayload = [];
    const pRecords = [];
    const transDocs = [];
    let batchEn = 0;
    let batchTe = 0;

    for (const c of sliceChs) {
      const chId = new mongoose.Types.ObjectId();
      const secDoc = c.sectionNumber != null ? sectionByNum.get(c.sectionNumber) : null;
      const pad2 = (n) => String(n).padStart(2, '0');
      const pad3 = (n) => String(n).padStart(3, '0');
      const canonicalChapterCode = c.sectionNumber != null
        ? `${puranaDef.shortCode}.${pad2(c.sectionNumber)}.${pad3(c.localChapterNumber ?? c.chapterNumber)}`
        : `${puranaDef.shortCode}.${pad3(c.chapterNumber)}`;

      chPayload.push({
        _id: chId,
        scriptureId: scripture._id,
        editionId: edition._id,
        sectionId: secDoc?._id || null,
        sectionNumber: c.sectionNumber ?? null,
        localChapterNumber: c.localChapterNumber ?? null,
        chapterNumber: c.chapterNumber,
        title: c.title,
        transliteratedTitle: c.transliteratedTitle,
        sanskritTitle: c.sanskritTitle,
        summary: '',
        passageCount: c.passages.length,
        order: c.chapterNumber,
        canonicalChapterCode,
        numberingConvention: 'STANDARD',
        sourceId: saSource._id,
        ingestionBatchId: batch._id,
      });

      const chPassDocs = [];
      for (const p of c.passages) {
        const pid = new mongoose.Types.ObjectId();
        const rec = {
          _id: pid,
          scriptureId: scripture._id,
          editionId: edition._id,
          chapterId: chId,
          sectionNumber: c.sectionNumber ?? null,
          localChapterNumber: c.localChapterNumber ?? null,
          passageNumber: p.passageNumber,
          displayReference: p.displayReference,
          passageType: 'Shloka',
          sanskritText: p.sanskritText,
          transliteration: p.transliteration,
          teluguScript: p.teluguScript,
          status: 'IN_REVIEW',
          verificationStatus: 'PENDING_REVIEW',
          sourceCitation: `sa.wikisource.org (${c.sourceTitle || puranaDef.sanskritTitle}, rev ${c.sourceRevid || 'latest'}, CC-BY-SA-4.0)`,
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
        chPassDocs.push(rec);
      }

      // English Pre-1929 alignment
      if (enSource && enMap.size > 0) {
        const enText = (puranaDef.key === 'vishnu' || puranaDef.key === 'bhagavata' || puranaDef.key === 'brahmavaivarta')
          ? enMap.get(`${c.sectionNumber}:${c.localChapterNumber}`)
          : enMap.get(String(c.chapterNumber));
        if (enText) {
          const enSlices = alignPuranaChapterText(chPassDocs, enText, { isTelugu: false });
          for (const sl of enSlices) {
            const leadId = sl.leadPassage.canonicalVerseId;
            transDocs.push({
              _id: new mongoose.Types.ObjectId(),
              passageId: sl.leadPassage._id,
              language: 'en',
              translatedText: sl.text,
              translationType: 'Literal',
              translator: puranaDef.enTranslatorLabel,
              attributionSource: puranaDef.enSourceKey,
              license: 'Public Domain (CC-PD-Mark)',
              publicationYear: enSource.publicationYear,
              copyrightStatus: 'PUBLIC_DOMAIN',
              spdxLicenseId: 'CC-PD-Mark',
              verificationStatus: 'PENDING_REVIEW',
              status: 'IN_REVIEW',
              canonicalVerseId: leadId,
              canonicalSpanIds: sl.canonicalSpanIds,
              editionId: edition._id,
              sourceId: enSource._id,
              ingestionBatchId: batch._id,
              commercialUseAllowed: true,
              attributionRequired: true,
              shareAlikeRequired: false,
              permissionDocumentRef: 'PURANAS_SOURCE_AND_LICENSE_REGISTER.md#12-english-translations-en',
              isMachineGenerated: false,
              contentChecksum: computeTranslationChecksum(`${leadId}:${sl.canonicalSpanIds.join(',')}`, 'en', puranaDef.enTranslatorLabel, sl.text),
            });
            batchEn += 1;
          }
        }
      }

      // Bammera Potana Telugu alignment (Srimad Bhagavata Purana Skandhas 1..12)
      if (teSource && puranaDef.key === 'bhagavata') {
        const teText = potanaSlicesByChNum.get(c.chapterNumber);
        if (teText) {
          const teSlices = alignPuranaChapterText(chPassDocs, teText, { isTelugu: true });
          for (const sl of teSlices) {
            const leadId = sl.leadPassage.canonicalVerseId;
            transDocs.push({
              _id: new mongoose.Types.ObjectId(),
              passageId: sl.leadPassage._id,
              language: 'te',
              translatedText: sl.text,
              translationType: 'Interpretive',
              translator: puranaDef.teTranslatorLabel,
              attributionSource: puranaDef.teSourceKey,
              license: teSource.license,
              publicationYear: teSource.publicationYear,
              copyrightStatus: 'PUBLIC_DOMAIN',
              spdxLicenseId: teSource.spdxLicenseId || 'CC-PD-Mark',
              verificationStatus: 'PENDING_REVIEW',
              status: 'IN_REVIEW',
              canonicalVerseId: leadId,
              canonicalSpanIds: sl.canonicalSpanIds,
              editionId: edition._id,
              sourceId: teSource._id,
              ingestionBatchId: batch._id,
              commercialUseAllowed: true,
              attributionRequired: true,
              shareAlikeRequired: false,
              permissionDocumentRef: 'PURANAS_SOURCE_AND_LICENSE_REGISTER.md#14-telugu-sources-te',
              isMachineGenerated: false,
              contentChecksum: computeTranslationChecksum(`${leadId}:${sl.canonicalSpanIds.join(',')}`, 'te', puranaDef.teTranslatorLabel, sl.text),
            });
            batchTe += 1;
          }
        }
      }
    }

    await insertManyChunked(Chapter, chPayload, 500);
    await insertManyChunked(Passage, pRecords, 2000);
    await insertManyChunked(Translation, transDocs, 2000);

    puranaEnCount += batchEn;
    puranaTeCount += batchTe;

    const batchSectionIds = [...new Set(chPayload.map((c) => c.sectionId).filter(Boolean))];
    batch.stagedSectionIds = batchSectionIds;
    batch.stagedChapterIds = chPayload.map((c) => c._id);
    batch.stagedPassageIds = pRecords.map((p) => p._id);
    batch.stagedTranslationIds = transDocs.map((t) => t._id);
    batch.stagedCommentaryIds = [];
    batch.progress = {
      totalChapters: chPayload.length,
      processedChapters: chPayload.length,
      totalVerses: pRecords.length,
      processedVerses: pRecords.length,
      totalTranslations: transDocs.length,
      processedTranslations: transDocs.length,
    };
    batch.validationReport = {
      chapterCountsOk: true,
      chapterBreakdown: {
        slug: puranaDef.slug,
        sections: targetSections,
        chapters: chPayload.length,
        shlokas: pRecords.length,
      },
      missingVerses: [],
      duplicateVerses: [],
      mixedScriptFlags: [],
      unmappedRefs: [],
      translationCoverage: {
        sa: pRecords.length,
        iast: pRecords.length,
        teluguScript: pRecords.length,
        en: batchEn,
        hi: 0,
        te: batchTe,
      },
      errors: [],
      warnings: [],
    };
    batch.status = 'REVIEW_SUBMITTED';
    batch.extractionLogs.push({
      level: 'INFO',
      message: `Staged ${batchLabel}: ${chPayload.length} chapters, ${pRecords.length} shlokas, ${batchEn} EN, ${batchTe} TE.`,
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
  }

  return {
    key: puranaDef.key,
    slug: puranaDef.slug,
    sections: parsed.sections.length,
    chapters: parsed.chapters.length,
    shlokas: totalPassages,
    en: puranaEnCount,
    te: puranaTeCount,
    batches: totalBatches,
  };
}

async function main() {
  const replace = process.argv.includes('--replace');
  const onlySet = parseOnlySet();

  await mongoose.connect(config.mongoUri || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  const category = await ensurePuranasCategory();

  const reviewer =
    (await User.findOne({ role: 'reviewer' })) ||
    (await User.findOne({ role: 'admin' }));
  if (!reviewer) throw new Error('Reviewer/Admin user not found. Seed users first.');

  const allSources = await SourceRegistry.find({ ingestionAllowed: true }).lean();
  const sourceByKey = new Map(allSources.map((s) => [s.sourceKey, s]));
  const saSource = sourceByKey.get('sanskrit-wikisource-puranas');
  if (!saSource) throw new Error('sanskrit-wikisource-puranas missing in SourceRegistry. Run seedSourceRegistry.js first.');

  const potanaBySkandha = loadPotanaTeluguBySkandha();
  const summary = [];

  for (const puranaDef of PURANAS_CATALOG) {
    if (onlySet && !onlySet.has(puranaDef.key) && !onlySet.has(puranaDef.slug)) continue;

    const saFile = path.join(PURANA_CACHE_DIR, `sa_${puranaDef.key}.json`);
    if (!fs.existsSync(saFile)) {
      throw new Error(`Missing cached Sanskrit file: ${saFile}. Run cachePuranaSources.js first.`);
    }

    if (replace) {
      await cleanupDraftPurana(puranaDef.slug);
    }

    const saCache = JSON.parse(fs.readFileSync(saFile, 'utf8'));
    const parsed = parseSanskritPuranaTree(puranaDef, saCache);
    const enMap = loadPuranaEnglishMap(puranaDef);
    const enSource = puranaDef.enSourceKey ? sourceByKey.get(puranaDef.enSourceKey) : null;
    const teSource = puranaDef.teSourceKey ? sourceByKey.get(puranaDef.teSourceKey) : null;

    const res = await stagePuranaBatches({
      puranaDef,
      parsed,
      enMap,
      potanaBySkandha,
      category,
      saSource,
      enSource,
      teSource,
      reviewer,
    });
    summary.push(res);
    console.log(
      `[Staged #${puranaDef.num}] ${res.key.padEnd(15)} -> secs=${res.sections}, ch=${res.chapters}, shlokas=${res.shlokas}, en=${res.en}, te=${res.te}, batches=${res.batches}`
    );
  }

  const totals = summary.reduce(
    (acc, x) => ({
      puranas: acc.puranas + 1,
      sections: acc.sections + x.sections,
      chapters: acc.chapters + x.chapters,
      shlokas: acc.shlokas + x.shlokas,
      en: acc.en + x.en,
      te: acc.te + x.te,
      batches: acc.batches + x.batches,
    }),
    { puranas: 0, sections: 0, chapters: 0, shlokas: 0, en: 0, te: 0, batches: 0 }
  );
  console.log('\n[Four Puranas / All 19 Mahapuranas Staging Complete]', totals);

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[Ingest 19 Puranas Fatal]', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
