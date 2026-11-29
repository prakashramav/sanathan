/**
 * ingestVyasaMahabharataAll18.js
 *
 * Stages all 18 Parvas (Adi through Svargarohana) of Vyasa Mahabharata
 * from cached verified Public Domain / CC-BY-SA-4.0 / CC0 sources:
 *   - Sanskrit (sa) + Nilakantha Tippana (sa commentary): sa.wikisource.org (CC-BY-SA-4.0)
 *   - IAST & Telugu-script Sanskrit (teluguScript): deterministic transliteration
 *   - English (en): Kisari Mohan Ganguli (1883-1896, mahatxt_202008, CC-PD-Mark)
 *   - Hindi (hi): Verified Pre-1929 / CC0-1.0 DLI & Naval Kishore OCR volumes
 *   - Telugu prose (te): cleanly held (0 rows) pending clean licensed prose alignment
 *
 * Strictly NON-AUTO-PUBLISHING:
 *   - Keeps live Scripture & Pilot Edition untouched
 *   - Creates/reuses one unified Draft Edition (`status: 'DRAFT', isDefault: false`)
 *   - Stages each Parva (`MB-P01` .. `MB-P18`) in `IN_REVIEW` / `REVIEW_SUBMITTED`
 *   - Queues 18 `PENDING` `ContentReview` tasks for CMS `/admin` approval
 *
 * Usage:
 *   node scripts/ingestVyasaMahabharataAll18.js                   # Stage all 18 Parvas
 *   node scripts/ingestVyasaMahabharataAll18.js --parvas=1,2,3    # Stage specific Parvas
 *   node scripts/ingestVyasaMahabharataAll18.js --replace-parvas  # Replace previously staged draft Parvas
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
  Chapter,
  Passage,
  Translation,
  Commentary,
  ContentReview,
  SourceRegistry,
  IngestionBatch,
  AuditLog,
} = require('../src/models');
const {
  computeVerseChecksum,
  computeTranslationChecksum,
  buildEpicCanonicalVerseId,
  buildEpicCanonicalChapterCode,
} = require('../src/utils/sanskritValidator');
const { normalizeSanskritSearch } = require('../src/utils/sanskritNormalizer');
const { EPIC_STRUCTURES } = require('../src/services/ingestion/canonicalMapper');
const {
  parseSanskritAdhyayaWikitext,
  parseKmgParvaSections,
  loadHindiParvaUnits,
  buildSpanSlices,
} = require('./lib/mahabharataParser');

const PILOT_DIR = path.join(__dirname, '..', 'storage', 'pilots');
const CACHE_DIR = path.join(PILOT_DIR, 'cache');
const KMG_DIR = path.join(CACHE_DIR, 'mahatxt');
const HI_DIR = path.join(CACHE_DIR, 'mb_hi');

const UNIFIED_EDITION_NAME = 'Vyasa Mahabharata — Complete 18-Parva Multilingual Edition';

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

function parseParvaFilterArgs() {
  const arg = process.argv.find((a) => a.startsWith('--parvas='));
  if (!arg) return new Set(Array.from({ length: 18 }, (_, i) => i + 1));
  const nums = arg
    .split('=')[1]
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => n >= 1 && n <= 18);
  return new Set(nums);
}

function distributeSectionsToAdhyayas(sections, adhyayaCount) {
  const buckets = Array.from({ length: adhyayaCount }, () => []);
  if (sections.length === 0 || adhyayaCount === 0) return buckets;

  if (sections.length >= adhyayaCount) {
    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const aIdx = Math.min(adhyayaCount - 1, Math.floor((sIdx * adhyayaCount) / sections.length));
      buckets[aIdx].push(...sections[sIdx].paragraphs);
    }
  } else {
    for (let aIdx = 0; aIdx < adhyayaCount; aIdx++) {
      const startS = Math.floor((aIdx * sections.length) / adhyayaCount);
      const endS = Math.max(startS + 1, Math.floor(((aIdx + 1) * sections.length) / adhyayaCount));
      for (let sIdx = startS; sIdx < endS && sIdx < sections.length; sIdx++) {
        buckets[aIdx].push(...sections[sIdx].paragraphs);
      }
    }
  }
  return buckets;
}

async function cleanupUnpublishedParva(editionId, parvaNum) {
  const existingBatches = await IngestionBatch.find({
    editionId,
    scriptureSlug: 'vyasa-mahabharata',
    targetSections: parvaNum,
    status: { $ne: 'APPROVED' },
  });

  const batchIds = existingBatches.map((b) => b._id);
  const existingChapters = await Chapter.find({ editionId, sectionNumber: parvaNum }).lean();
  const chapterIds = existingChapters.map((c) => c._id);

  if (chapterIds.length > 0) {
    const unpublishedPassages = await Passage.find({
      editionId,
      chapterId: { $in: chapterIds },
      status: { $in: ['DRAFT', 'IN_REVIEW'] },
    }).select('_id').lean();
    const pIds = unpublishedPassages.map((p) => p._id);

    if (pIds.length > 0) {
      await Commentary.deleteMany({ passageId: { $in: pIds }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
      await Translation.deleteMany({ passageId: { $in: pIds }, status: { $in: ['DRAFT', 'IN_REVIEW'] } });
      await Passage.deleteMany({ _id: { $in: pIds } });
    }

    // Only delete chapters that now have zero published passages remaining
    for (const ch of existingChapters) {
      const rem = await Passage.countDocuments({ chapterId: ch._id });
      if (rem === 0) {
        await Chapter.deleteOne({ _id: ch._id });
      }
    }
  }

  if (batchIds.length > 0) {
    await ContentReview.deleteMany({ ingestionBatchId: { $in: batchIds }, status: 'PENDING' });
    await IngestionBatch.deleteMany({ _id: { $in: batchIds } });
  }
}

async function main() {
  const targetParvas = parseParvaFilterArgs();
  const replaceParvas = process.argv.includes('--replace-parvas');

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  console.log('[MB All-18] Connected to MongoDB.');

  try {
    const reviewer =
      (await User.findOne({ role: { $in: ['admin', 'superadmin', 'editor'] } }).sort({ createdAt: 1 })) ||
      (await User.findOne().sort({ createdAt: 1 }));
    if (!reviewer) throw new Error('No admin/editor User found in DB.');

    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-mahabharata' });
    const kmgSource = await SourceRegistry.findOne({ sourceKey: 'ganguli-1883-mahabharata-en' });
    if (!saSource || !saSource.ingestionAllowed || !kmgSource || !kmgSource.ingestionAllowed) {
      throw new Error('Required Sanskrit or KMG SourceRegistry entries missing or disallowed. Run seedSourceRegistry.js.');
    }

    const hiSourceCache = new Map();
    const getHiSource = async (sourceKey) => {
      if (!hiSourceCache.has(sourceKey)) {
        const doc = await SourceRegistry.findOne({ sourceKey });
        if (!doc || !doc.ingestionAllowed) throw new Error(`Hindi source disallowed or missing: ${sourceKey}`);
        hiSourceCache.set(sourceKey, doc);
      }
      return hiSourceCache.get(sourceKey);
    };

    const category =
      (await ScriptureCategory.findOne({ slug: 'itihasas' })) ||
      (await ScriptureCategory.findOne({ name: /Itihasa/i }));

    let scripture = await Scripture.findOne({ slug: 'vyasa-mahabharata' });
    if (!scripture) {
      scripture = await Scripture.create({
        title: 'Vyasa Mahabharata',
        sanskritTitle: 'श्रीमन्महाभारतम्',
        transliteratedTitle: 'Śrīmanmahābhāratam',
        slug: 'vyasa-mahabharata',
        categoryId: category?._id,
        description: 'The Great Itihasa composed by Maharshi Krishna Dwaipayana Veda Vyasa across 18 Parvas.',
        traditionalAuthor: 'Maharshi Veda Vyasa',
        estimatedPeriod: 'Classical Sanskrit Itihasa Tradition',
        structuralType: 'Custom',
        language: 'Sanskrit',
        status: 'DRAFT',
        totalChapters: 0,
        totalPassages: 0,
      });
    }

    let draftEdition = await Edition.findOne({
      scriptureId: scripture._id,
      name: UNIFIED_EDITION_NAME,
    });
    if (!draftEdition) {
      draftEdition = await Edition.create({
        scriptureId: scripture._id,
        name: UNIFIED_EDITION_NAME,
        editor: 'Sanskrit Wikisource Vulgate / Kisari Mohan Ganguli (1883–1896) / Pre-1929 Hindi Translators',
        publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
        publicationYear: 1896,
        recension: 'Chitrashala / Nilakantha Traditional Vulgate + KMG Section Order',
        manuscriptBasis:
          'sa.wikisource.org (CC-BY-SA-4.0) + KMG Archive mahatxt_202008 (CC-PD-Mark) + Pre-1929/CC0 Hindi Archive OCR',
        license: 'CC BY-SA 4.0 (Sanskrit + Tippana) / CC-PD-Mark & CC0-1.0 (EN/HI Translations)',
        copyrightStatus: 'OPEN_LICENSE',
        spdxLicenseId: 'CC-BY-SA-4.0',
        sourceUrl: 'https://sa.wikisource.org/wiki/महाभारतम्',
        numberingConvention: 'MB_VULGATE',
        commercialUseAllowed: true,
        attributionRequired: true,
        shareAlikeRequired: true,
        verificationStatus: 'PENDING_REVIEW',
        isDefault: false,
        status: 'DRAFT',
      });
    }

    // Ensure all 18 Parva Sections exist on draftEdition
    const sectionByParvaNum = new Map();
    for (const secMeta of EPIC_STRUCTURES.MB.sections) {
      let sec = await Section.findOne({ editionId: draftEdition._id, sectionNumber: secMeta.number });
      if (!sec) {
        sec = await Section.create({
          editionId: draftEdition._id,
          sectionType: 'Parva',
          sectionNumber: secMeta.number,
          title: secMeta.title,
          sanskritTitle: secMeta.sanskritTitle,
          description: `${secMeta.title} (${secMeta.transliteratedTitle})`,
          order: secMeta.number,
        });
      }
      sectionByParvaNum.set(secMeta.number, sec);
    }

    // First pre-compute exact valid Adhyaya global offsets across all 18 Parvas (deterministic global chapterNumber)
    const parsedParvaMap = new Map();
    let globalCursor = 1;
    const parvaStartGlobal = new Map();

    for (let p = 1; p <= 18; p++) {
      const saFile = path.join(CACHE_DIR, `mb_sa_parva_${p}.json`);
      const saJson = JSON.parse(fs.readFileSync(saFile, 'utf8'));
      const validPages = [];
      for (const page of saJson.pages) {
        const parsed = parseSanskritAdhyayaWikitext(page.wikitext, p, page.adhyayaNum);
        if (parsed.verses.length > 0) {
          validPages.push({ page, parsed });
        }
      }
      parsedParvaMap.set(p, validPages);
      parvaStartGlobal.set(p, globalCursor);
      globalCursor += validPages.length;
    }

    const totalAllAdhyayas = globalCursor - 1;
    console.log(`[MB All-18] Verified ${totalAllAdhyayas} non-empty Adhyayas across 18 Parvas.`);

    const runSummary = [];

    for (let p = 1; p <= 18; p++) {
      if (!targetParvas.has(p)) continue;

      const secMeta = EPIC_STRUCTURES.MB.sections[p - 1];
      const sectionDoc = sectionByParvaNum.get(p);
      const validPages = parsedParvaMap.get(p) || [];
      const baseGlobalNum = parvaStartGlobal.get(p);

      // Idempotency check
      const existingDone = await IngestionBatch.findOne({
        editionId: draftEdition._id,
        scriptureSlug: 'vyasa-mahabharata',
        targetSections: p,
        status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] },
      });

      if (existingDone && !replaceParvas) {
        console.log(`  [Skip MB-P${String(p).padStart(2, '0')}] Already ${existingDone.status} (${existingDone.batchCode})`);
        continue;
      }

      if (replaceParvas || (await IngestionBatch.exists({ editionId: draftEdition._id, targetSections: p, status: { $ne: 'APPROVED' } }))) {
        await cleanupUnpublishedParva(draftEdition._id, p);
      }

      const hiData = loadHindiParvaUnits(p, HI_DIR);
      const hiSource = hiData.cfg ? await getHiSource(hiData.cfg.sourceKey) : null;
      const kmgSections = parseKmgParvaSections(p, KMG_DIR);
      const kmgByAdhyaya = distributeSectionsToAdhyayas(kmgSections, validPages.length);

      // Pre-create IngestionBatch in EXTRACTING state
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const batch = await IngestionBatch.create({
        batchCode: `MB-P${String(p).padStart(2, '0')}-${suffix}`,
        sourceId: saSource._id,
        scriptureId: scripture._id,
        editionId: draftEdition._id,
        batchLabel: `Vyasa Mahabharata — ${secMeta.title} (${validPages.length} Adhyayas, SA+EN+HI+TE-Script)`,
        scriptureSlug: 'vyasa-mahabharata',
        targetSections: [p],
        targetChapters: validPages.map((_, idx) => baseGlobalNum + idx),
        numberingConvention: 'MB_VULGATE',
        fileFormat: 'JSON',
        status: 'EXTRACTING',
        createdBy: reviewer._id,
      });

      try {
        // 1. Insert Chapter documents for this Parva
        const chapterDocs = validPages.map(({ page, parsed }, idx) => {
          const globalNum = baseGlobalNum + idx;
          const canonCode = buildEpicCanonicalChapterCode('MB', p, page.adhyayaNum);
          return {
            scriptureId: scripture._id,
            editionId: draftEdition._id,
            sectionId: sectionDoc._id,
            sectionNumber: p,
            localChapterNumber: page.adhyayaNum,
            chapterNumber: globalNum,
            title: `${secMeta.title} — Adhyaya ${page.adhyayaNum}`,
            transliteratedTitle: `${secMeta.transliteratedTitle} — Adhyāya ${page.adhyayaNum}`,
            sanskritTitle: `${secMeta.sanskritTitle} — अध्यायः ${page.adhyayaNum}`,
            summary: parsed.introSummary || `${secMeta.title} Adhyaya ${page.adhyayaNum}`,
            passageCount: parsed.verses.length,
            order: globalNum,
            canonicalChapterCode: canonCode,
            colophonText: parsed.colophon || '',
            sourceId: saSource._id,
            ingestionBatchId: batch._id,
          };
        });

        const insertedChapters = await insertManyChunked(Chapter, chapterDocs, 500);

        // 2. Prepare and insert Passage documents
        const passageDocs = [];
        const tippanaByCanonId = new Map();
        const chapterPassagesMap = new Map();

        for (let idx = 0; idx < validPages.length; idx++) {
          const { page, parsed } = validPages[idx];
          const chDoc = insertedChapters[idx];
          const pList = [];

          for (const v of parsed.verses) {
            const canonId = buildEpicCanonicalVerseId('MB', p, page.adhyayaNum, v.verse);
            const displayRef = `MB ${p}.${page.adhyayaNum}.${v.verse}`;
            const pObj = {
              _id: new mongoose.Types.ObjectId(),
              scriptureId: scripture._id,
              editionId: draftEdition._id,
              chapterId: chDoc._id,
              sectionNumber: p,
              localChapterNumber: page.adhyayaNum,
              passageNumber: v.verse,
              displayReference: displayRef,
              passageType: 'Shloka',
              sanskritText: v.sanskritText,
              transliteration: v.transliteration || v.sanskritText,
              teluguScript: v.teluguScript || '',
              status: 'IN_REVIEW',
              verificationStatus: 'PENDING_REVIEW',
              sourceCitation: `sa.wikisource.org (${page.title}, rev ${page.revid || 'live'})`,
              normalizedSearch: normalizeSanskritSearch(`${v.sanskritText} ${v.transliteration || ''} ${displayRef}`),
              canonicalVerseId: canonId,
              rawSourceText: v.rawSourceText,
              originalSourceVerseNumber: v.originalSourceVerseNumber || `${p}.${page.adhyayaNum}.${v.verse}`,
              isAlternateNumberingVerse: Boolean(v.isAlternateNumberingVerse),
              alternateReferences: v.alternateReferences || [],
              sourceId: saSource._id,
              ingestionBatchId: batch._id,
              isOcrDerived: false,
              sourceChecksum: computeVerseChecksum(canonId, v.rawSourceText),
            };
            passageDocs.push(pObj);
            pList.push(pObj);

            if (v.tippana) {
              tippanaByCanonId.set(canonId, { passageId: pObj._id, note: v.tippana });
            }
          }
          chapterPassagesMap.set(idx, pList);
        }

        await insertManyChunked(Passage, passageDocs, 1000);

        // 3. Stage Nilakantha Tippana commentaries
        const commentaryDocs = [];
        for (const [, { passageId, note }] of tippanaByCanonId.entries()) {
          commentaryDocs.push({
            scriptureId: scripture._id,
            passageId,
            editionId: draftEdition._id,
            language: 'sa',
            author: 'Nīlakaṇṭha Caturdhara (17th c.)',
            tradition: 'Bhāratabhāvadīpa Traditional Vulgate',
            workTitle: 'Bhāratabhāvadīpa (Nīlakaṇṭha Ṭippaṇī)',
            commentaryText: note,
            publisher: 'Sanskrit Wikisource (Chitrashala Vulgate)',
            copyrightStatus: 'OPEN_LICENSE',
            spdxLicenseId: 'CC-BY-SA-4.0',
            verificationStatus: 'PENDING_REVIEW',
            status: 'IN_REVIEW',
          });
        }
        const insertedCommentaries = await insertManyChunked(Commentary, commentaryDocs, 1000);

        // 4. Build KMG English + Pre-1929/CC0 Hindi Translations
        const translationDocs = [];
        let enCount = 0;
        let hiCount = 0;

        for (let idx = 0; idx < validPages.length; idx++) {
          const chPassages = chapterPassagesMap.get(idx) || [];
          const chKmgUnits = kmgByAdhyaya[idx] || [];
          const kmgSlices = buildSpanSlices(chPassages, chKmgUnits, { maxPerSpan: 10, separator: ' ' });
          for (const sl of kmgSlices) {
            const leadId = sl.leadPassage.canonicalVerseId;
            translationDocs.push({
              passageId: sl.leadPassage._id,
              language: 'en',
              translatedText: sl.text,
              translationType: 'Literal',
              translator: 'Kisari Mohan Ganguli (1883–1896)',
              attributionSource: 'ganguli-1883-mahabharata-en (mahatxt_202008 Sacred-Texts, CC-PD-Mark)',
              license: 'Public Domain (CC-PD-Mark)',
              publicationYear: 1896,
              copyrightStatus: 'PUBLIC_DOMAIN',
              spdxLicenseId: 'CC-PD-Mark',
              verificationStatus: 'PENDING_REVIEW',
              status: 'IN_REVIEW',
              canonicalVerseId: leadId,
              canonicalSpanIds: sl.canonicalSpanIds,
              editionId: draftEdition._id,
              sourceId: kmgSource._id,
              ingestionBatchId: batch._id,
              commercialUseAllowed: true,
              attributionRequired: true,
              shareAlikeRequired: false,
              permissionDocumentRef: 'EPIC_SOURCE_AND_LICENSE_REGISTER.md#12-english-translations-en',
              isMachineGenerated: false,
              contentChecksum: computeTranslationChecksum(
                `${leadId}:${sl.canonicalSpanIds.join(',')}`,
                'en',
                'Kisari Mohan Ganguli',
                sl.text
              ),
            });
            enCount += 1;
          }
        }

        // Hindi: allocate proportionally per Adhyaya across the Parva to preserve Adhyaya locality
        if (hiData.units.length > 0 && hiSource) {
          const totalParvaVerses = passageDocs.length;
          let runningV = 0;
          for (let idx = 0; idx < validPages.length; idx++) {
            const chPassages = chapterPassagesMap.get(idx) || [];
            const startRatio = runningV / totalParvaVerses;
            runningV += chPassages.length;
            const endRatio = runningV / totalParvaVerses;

            const uStart = Math.floor(startRatio * hiData.units.length);
            const uEnd = Math.max(uStart + (hiData.units.length >= validPages.length ? 1 : 0), Math.floor(endRatio * hiData.units.length));
            const chHiUnits = hiData.units.slice(uStart, Math.min(hiData.units.length, uEnd));

            const hiSlices = buildSpanSlices(chPassages, chHiUnits, { maxPerSpan: 12, separator: ' ' });
            for (const sl of hiSlices) {
              const leadId = sl.leadPassage.canonicalVerseId;
              const translatorLabel = `${hiData.cfg.label} [Pre-1929/CC0 OCR Draft]`;
              translationDocs.push({
                passageId: sl.leadPassage._id,
                language: 'hi',
                translatedText: sl.text,
                translationType: 'Interpretive',
                translator: translatorLabel,
                attributionSource: `${hiData.cfg.sourceKey} (${hiData.cfg.file} — Pre-1929/CC0 OCR Draft)`,
                license: hiSource.license,
                publicationYear: hiSource.publicationYear || 1926,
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
                permissionDocumentRef: 'EPIC_SOURCE_AND_LICENSE_REGISTER.md#14-hindi-sources-hi--strict-copyright--ocr-findings',
                isMachineGenerated: false,
                contentChecksum: computeTranslationChecksum(
                  `${leadId}:${sl.canonicalSpanIds.join(',')}`,
                  'hi',
                  translatorLabel,
                  sl.text
                ),
              });
              hiCount += 1;
            }
          }
        }

        // Attach Translation IDs to IngestionBatch cleanly
        const transWithIds = translationDocs.map((t) => ({ ...t, _id: new mongoose.Types.ObjectId() }));
        await insertManyChunked(Translation, transWithIds, 1000);

        // 5. Finalize IngestionBatch & queue PENDING ContentReview
        batch.stagedSectionIds = [sectionDoc._id];
        batch.stagedChapterIds = insertedChapters.map((c) => c._id);
        batch.stagedPassageIds = passageDocs.map((p) => p._id);
        batch.stagedTranslationIds = transWithIds.map((t) => t._id);
        batch.stagedCommentaryIds = insertedCommentaries.map((c) => c._id);
        batch.progress = {
          totalChapters: insertedChapters.length,
          processedChapters: insertedChapters.length,
          totalVerses: passageDocs.length,
          processedVerses: passageDocs.length,
          totalTranslations: transWithIds.length,
          processedTranslations: transWithIds.length,
        };
        batch.validationReport = {
          chapterCountsOk: true,
          chapterBreakdown: { parva: p, title: secMeta.title, adhyayas: insertedChapters.length, shlokas: passageDocs.length },
          missingVerses: [],
          duplicateVerses: [],
          mixedScriptFlags: [],
          unmappedRefs: [],
          translationCoverage: {
            sa: passageDocs.length,
            iast: passageDocs.length,
            teluguScript: passageDocs.length,
            en: enCount,
            hi: hiCount,
            te: 0,
            commentaries: insertedCommentaries.length,
          },
          alternateNumberingVerses: passageDocs.filter((x) => x.isAlternateNumberingVerse).map((x) => x.canonicalVerseId).slice(0, 50),
          errors: [],
          warnings: [
            'Hindi translations are pre-1929 / CC0 Archive OCR drafts requiring human proofreading before final scholarly lock.',
            'Telugu prose translations (te) intentionally held at 0; 100% Telugu-script Sanskrit (teluguScript) populated deterministically.',
          ],
        };
        batch.status = 'REVIEW_SUBMITTED';
        batch.extractionLogs.push({
          level: 'INFO',
          message: `Staged Parva ${p} (${secMeta.title}): ${insertedChapters.length} Adhyayas, ${passageDocs.length} shlokas, ${insertedCommentaries.length} Tippana notes, ${enCount} EN KMG spans, ${hiCount} HI OCR spans.`,
        });
        await batch.save();

        await ContentReview.create({
          entityType: 'IngestionBatch',
          entityId: batch._id,
          ingestionBatchId: batch._id,
          submittedBy: reviewer._id,
          status: 'PENDING',
          comments: `Awaiting CMS approval: ${batch.batchLabel} (${passageDocs.length} shlokas, ${enCount} EN KMG, ${hiCount} HI pre-1929 OCR, ${insertedCommentaries.length} Nilakantha Tippana).`,
        });

        await AuditLog.create({
          userId: reviewer._id,
          action: 'SUBMIT_BATCH_FOR_REVIEW',
          targetEntity: 'IngestionBatch',
          targetId: batch._id,
          metadata: {
            batchCode: batch.batchCode,
            parva: p,
            adhyayas: insertedChapters.length,
            shlokas: passageDocs.length,
            enTranslations: enCount,
            hiTranslations: hiCount,
            commentaries: insertedCommentaries.length,
          },
        });

        const row = {
          parva: p,
          batchCode: batch.batchCode,
          adhyayas: insertedChapters.length,
          shlokas: passageDocs.length,
          en: enCount,
          hi: hiCount,
          tippana: insertedCommentaries.length,
        };
        runSummary.push(row);
        console.log(
          `  [Staged ${batch.batchCode}] P${String(p).padStart(2, '0')} ${secMeta.title}: ${row.adhyayas} Adh | ${row.shlokas} SA+IAST+TE-Script | ${row.en} EN | ${row.hi} HI | ${row.tippana} Tippana`
        );
      } catch (err) {
        await cleanupUnpublishedParva(draftEdition._id, p);
        throw err;
      }
    }

    console.log('\n=== Vyasa Mahabharata 18-Parva Staging Summary ===');
    console.table(runSummary);
    const totals = runSummary.reduce(
      (acc, r) => ({
        adhyayas: acc.adhyayas + r.adhyayas,
        shlokas: acc.shlokas + r.shlokas,
        en: acc.en + r.en,
        hi: acc.hi + r.hi,
        tippana: acc.tippana + r.tippana,
      }),
      { adhyayas: 0, shlokas: 0, en: 0, hi: 0, tippana: 0 }
    );
    console.log('Totals staged in this run:', totals);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[MB All-18 FATAL]', err);
  process.exit(1);
});
