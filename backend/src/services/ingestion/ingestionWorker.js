/**
 * ingestionWorker.js — Phase 2 Ingestion Orchestrator
 *
 * Executes: file read -> format extraction -> Sanskrit NFC & orthography checks
 *   -> canonical BG.CC.VVV mapping (700/701) -> idempotent DRAFT upsert.
 *
 * Non-negotiable invariants:
 *  - Every extracted Passage and Translation enters strictly as status='DRAFT'.
 *  - Machine-generated translations (isMachineGenerated=true) may NEVER enter PUBLISHED.
 *  - Existing PUBLISHED passages/translations are NEVER overwritten.
 *  - `rawSourceText` is stored immutable as extracted from source.
 */
'use strict';

const fs = require('fs');

const {
  normalizeUnicodeNFC,
  validateDevanagariPurity,
  validateIAST,
  validateTeluguScript,
  devanagariToIAST,
  devanagariToTeluguScript,
  computeVerseChecksum,
  computeTranslationChecksum,
  buildCanonicalChapterCode,
  buildEpicCanonicalChapterCode,
} = require('../../utils/sanskritValidator');

const {
  EPIC_STRUCTURES,
  isGitaConvention,
  epicPrefixForConvention,
  mapVerses,
  mapEpicVerses,
  validateMappedCount,
  VERSE_COUNTS_700,
} = require('./canonicalMapper');
const { extractFromJson } = require('./extractJson');
const { extractFromTxt } = require('./extractTxt');
const { extractFromXml } = require('./extractXml');
const { extractFromPdf } = require('./extractPdf');

const {
  IngestionBatch,
  SourceRegistry,
  Passage,
  Translation,
  Commentary,
  Chapter,
  Section,
  Edition,
} = require('../../models');

const GITA_CHAPTER_TITLES = {
  1: { title: 'Arjuna Vishada Yoga', trans: 'Arjunaviṣādayogaḥ', sa: 'अर्जुनविषादयोगः' },
  2: { title: 'Sankhya Yoga', trans: 'Sāṅkhyayogaḥ', sa: 'साङ्ख्ययोगः' },
  3: { title: 'Karma Yoga', trans: 'Karmayogaḥ', sa: 'कर्मयोगः' },
  4: { title: 'Jnana Karma Sannyasa Yoga', trans: 'Jñānakarmasannyāsayogaḥ', sa: 'ज्ञानकर्मसंन्यासयोगः' },
  5: { title: 'Karma Sannyasa Yoga', trans: 'Karmasannyāsayogaḥ', sa: 'कर्मसंन्यासयोगः' },
  6: { title: 'Dhyana Yoga', trans: 'Ātmasaṁyamayogaḥ', sa: 'आत्मसंयमयोगः' },
  7: { title: 'Jnana Vijnana Yoga', trans: 'Jñānavijñānayogaḥ', sa: 'ज्ञानविज्ञानयोगः' },
  8: { title: 'Akshara Brahma Yoga', trans: 'Akṣarabrahmayogaḥ', sa: 'अक्षरब्रह्मयोगः' },
  9: { title: 'Raja Vidya Raja Guhya Yoga', trans: 'Rājavidyārājaguhyayogaḥ', sa: 'राजविद्याराजगुह्ययोगः' },
  10: { title: 'Vibhuti Yoga', trans: 'Vibhūtiyogaḥ', sa: 'विभूतियोगः' },
  11: { title: 'Vishvarupa Darshana Yoga', trans: 'Viśvarūpadarśanayogaḥ', sa: 'विश्वरूपदर्शनयोगः' },
  12: { title: 'Bhakti Yoga', trans: 'Bhaktiyogaḥ', sa: 'भक्तियोगः' },
  13: { title: 'Kshetra Kshetrajna Vibhaga Yoga', trans: 'Kṣetrakṣetrajñavibhāgayogaḥ', sa: 'क्षेत्रक्षेत्रज्ञविभागयोगः' },
  14: { title: 'Gunatraya Vibhaga Yoga', trans: 'Guṇatrayavibhāgayogaḥ', sa: 'गुणत्रयविभागयोगः' },
  15: { title: 'Purushottama Yoga', trans: 'Puruṣottamayogaḥ', sa: 'पुरुषोत्तमयोगः' },
  16: { title: 'Daivasura Sampad Vibhaga Yoga', trans: 'Daivāsurasampadvibhāgayogaḥ', sa: 'दैवासुरसम्पद्विभागयोगः' },
  17: { title: 'Shraddhatraya Vibhaga Yoga', trans: 'Śraddhātrayavibhāgayogaḥ', sa: 'श्रद्धात्रयविभागयोगः' },
  18: { title: 'Moksha Sannyasa Yoga', trans: 'Mokṣasannyāsayogaḥ', sa: 'मोक्षसंन्यासयोगः' },
};

function log(batch, level, message, context = null) {
  batch.extractionLogs.push({ level, message, context, at: new Date() });
}

async function resolveOrStageSection(batch, sectionNum, stagedSectionIds) {
  if (!sectionNum || isGitaConvention(batch.numberingConvention)) return null;
  const prefix = epicPrefixForConvention(batch.numberingConvention);
  const struct = EPIC_STRUCTURES[prefix];
  const secMeta = struct?.sections?.find((s) => s.number === sectionNum) || {
    number: sectionNum,
    title: `${struct?.sectionType || 'Part'} ${sectionNum}`,
    sanskritTitle: '',
    transliteratedTitle: '',
  };

  let sectionRecord = await Section.findOne({ editionId: batch.editionId, sectionNumber: sectionNum });
  if (!sectionRecord) {
    sectionRecord = await Section.create({
      editionId: batch.editionId,
      sectionType: struct?.sectionType || 'Part',
      sectionNumber: sectionNum,
      title: secMeta.title,
      sanskritTitle: secMeta.sanskritTitle || '',
      order: sectionNum,
    });
    stagedSectionIds.push(sectionRecord._id);
  }
  return sectionRecord;
}

async function resolveOrStageChapter(batch, chNum, meta, stagedChapterIds, sectionRecord = null) {
  let chapterRecord = await Chapter.findOne({
    editionId: batch.editionId,
    chapterNumber: chNum,
  });

  if (!chapterRecord) {
    const isGita = isGitaConvention(batch.numberingConvention);
    const prefix = epicPrefixForConvention(batch.numberingConvention);
    const sectionNumber = sectionRecord?.sectionNumber ?? meta?.sectionNumber ?? null;
    const localChapterNumber = meta?.localChapterNumber ?? (isGita ? null : chNum);
    const fallbackMeta = isGita
      ? GITA_CHAPTER_TITLES[chNum] || { title: `Chapter ${chNum}`, trans: '', sa: '' }
      : { title: `${prefix === 'VR' ? 'Sarga' : 'Adhyaya'} ${localChapterNumber || chNum}`, trans: '', sa: '' };
    const expectedCount = isGita
      ? batch.numberingConvention === '701' && chNum === 13
        ? VERSE_COUNTS_700[chNum - 1] + 1
        : VERSE_COUNTS_700[chNum - 1] || 0
      : meta?.expectedCount || 0;
    const canonicalCode = isGita
      ? buildCanonicalChapterCode(chNum)
      : buildEpicCanonicalChapterCode(prefix, sectionNumber || 1, localChapterNumber || chNum);

    chapterRecord = await Chapter.create({
      scriptureId: batch.scriptureId,
      editionId: batch.editionId,
      sectionId: sectionRecord?._id || null,
      sectionNumber,
      localChapterNumber,
      chapterNumber: chNum,
      canonicalChapterCode: meta?.canonicalChapterCode || canonicalCode,
      numberingConvention: batch.numberingConvention,
      title: meta?.title || fallbackMeta.title,
      transliteratedTitle: meta?.transliteratedTitle || fallbackMeta.trans,
      sanskritTitle: meta?.sanskritTitle || fallbackMeta.sa,
      summary: meta?.summary || '',
      colophonText: meta?.colophonText || '',
      passageCount: expectedCount,
      order: chNum,
      ingestionBatchId: batch._id,
    });
    stagedChapterIds.push(chapterRecord._id);
    log(batch, 'INFO', `Created staged Chapter ${chNum} (${chapterRecord.canonicalChapterCode}) for edition`);
  } else if (meta?.colophonText && !chapterRecord.colophonText) {
    await Chapter.updateOne({ _id: chapterRecord._id }, { $set: { colophonText: meta.colophonText } });
  }

  return chapterRecord;
}

async function runIngestionPipeline(batchId, options = {}) {
  const {
    ocrLanguageHint = 'sa',
    ocrTextOverride = '',
    ocrConfidence = null,
    skipOcr = false,
    autoTransliterateDrafts = true,
  } = options;

  const batch = await IngestionBatch.findById(batchId);
  if (!batch) throw new Error(`IngestionBatch ${batchId} not found`);

  if (batch.processingLock) {
    const staleThresholdMs = 30 * 60 * 1000;
    const lockAge = batch.lockedAt ? Date.now() - new Date(batch.lockedAt).getTime() : 0;
    if (lockAge < staleThresholdMs) {
      throw new Error(`Batch ${batchId} is already being processed`);
    }
    log(batch, 'WARN', 'Recovered stale processing lock (>30 min)');
  }

  const source = await SourceRegistry.findById(batch.sourceId);
  if (!source || !source.ingestionAllowed || source.verificationStatus !== 'APPROVED') {
    throw new Error('Source is not approved for ingestion');
  }

  batch.processingLock = true;
  batch.lockedAt = new Date();
  batch.status = 'EXTRACTING';
  batch.errorMessage = '';
  batch.progress = {
    totalChapters: batch.targetChapters?.length || 0,
    processedChapters: 0,
    totalVerses: 0,
    processedVerses: 0,
    totalTranslations: 0,
    processedTranslations: 0,
  };
  await batch.save();

  try {
    if (!batch.uploadedFilePath || !fs.existsSync(batch.uploadedFilePath)) {
      throw new Error('Uploaded source file not found in quarantine storage');
    }

    const buffer = fs.readFileSync(batch.uploadedFilePath);
    log(batch, 'INFO', `Reading quarantined file: ${batch.originalFileName} (${buffer.length} bytes)`);

    // ── Extract by format ──────────────────────────────────────────────────
    const defaultTargetChapter = batch.targetChapters?.[0] || 1;
    let extractionResult;

    if (batch.fileFormat === 'JSON') {
      extractionResult = extractFromJson(buffer);
    } else if (batch.fileFormat === 'TXT') {
      extractionResult = extractFromTxt(buffer, 'utf8', defaultTargetChapter);
    } else if (batch.fileFormat === 'XML' || batch.fileFormat === 'TEI_XML') {
      extractionResult = extractFromXml(buffer);
    } else if (batch.fileFormat === 'PDF_TEXT' || batch.fileFormat === 'PDF_OCR') {
      extractionResult = await extractFromPdf(buffer, {
        fileFormat: batch.fileFormat,
        defaultTargetChapter,
        ocrLanguageHint,
        ocrTextOverride,
        ocrConfidence,
        skipOcr,
      });
    } else {
      throw new Error(`Unsupported fileFormat: ${batch.fileFormat}`);
    }

    (extractionResult.errors || []).forEach((e) => log(batch, 'ERROR', e));
    (extractionResult.warnings || []).forEach((w) => log(batch, 'WARN', w));

    if (extractionResult.errors && extractionResult.errors.length > 0) {
      throw new Error(`Extraction failed: ${extractionResult.errors.join('; ')}`);
    }

    const edition = await Edition.findById(batch.editionId);
    if (!edition) throw new Error('Target Edition not found for this batch');

    // Restrict extracted chapters to requested batch.targetChapters (if specified)
    const allowedChapters = new Set(batch.targetChapters || []);
    const allExtractedChapters = Object.keys(extractionResult.chapters).map(Number).sort((a, b) => a - b);
    const chapterNums = allowedChapters.size > 0
      ? allExtractedChapters.filter((ch) => allowedChapters.has(ch))
      : allExtractedChapters;

    if (chapterNums.length === 0) {
      throw new Error(`No extracted chapters matched targetChapters [${[...allowedChapters].join(', ')}]`);
    }

    batch.progress.totalChapters = chapterNums.length;

    const stagedSectionIds = [...(batch.stagedSectionIds || [])];
    const stagedChapterIds = [...(batch.stagedChapterIds || [])];
    const stagedPassageIds = [];
    const stagedTranslationIds = [];
    const stagedCommentaryIds = [];
    const mixedScriptFlags = [];
    let totalVerses = 0;
    let processedVerses = 0;
    let processedTranslations = 0;

    for (const chNum of chapterNums) {
      const verseBlocks = extractionResult.chapters[chNum];
      if (!verseBlocks || !verseBlocks.length) {
        log(batch, 'WARN', `Chapter ${chNum}: 0 verses extracted`);
        continue;
      }

      const chMeta = extractionResult.chapterMetadata?.[chNum] || {};
      const isGita = isGitaConvention(batch.numberingConvention);
      const epicPrefix = epicPrefixForConvention(batch.numberingConvention);
      const secNum = isGita ? null : (chMeta.sectionNumber || batch.targetSections?.[0] || 1);
      const locChNum = isGita ? null : (chMeta.localChapterNumber || chNum);
      const sectionRecord = await resolveOrStageSection(batch, secNum, stagedSectionIds);

      const mappedVerses = isGita
        ? mapVerses(chNum, verseBlocks, batch.numberingConvention)
        : mapEpicVerses(epicPrefix, secNum, locChNum, verseBlocks);
      const countCheck = validateMappedCount(chNum, mappedVerses, batch.numberingConvention);

      if (!countCheck.ok) {
        log(
          batch,
          'WARN',
          `Chapter ${chNum}: expected ${countCheck.expected} verses (${batch.numberingConvention}), mapped ${countCheck.actual}`
        );
      }

      totalVerses += mappedVerses.length;

      const chapterRecord = await resolveOrStageChapter(
        batch,
        chNum,
        { ...chMeta, expectedCount: mappedVerses.length, sectionNumber: secNum, localChapterNumber: locChNum },
        stagedChapterIds,
        sectionRecord
      );

      for (const mv of mappedVerses) {
        const rawSourceText = String(mv.raw ?? mv.bodyText ?? mv.sanskritText ?? '');
        const sanskritText = normalizeUnicodeNFC(mv.sanskritText || mv.bodyText || rawSourceText);

        let transliteration = normalizeUnicodeNFC(mv.transliteration || '');
        if (!transliteration && autoTransliterateDrafts && sanskritText) {
          transliteration = devanagariToIAST(sanskritText);
        }

        let teluguScript = normalizeUnicodeNFC(mv.teluguScript || '');
        if (!teluguScript && autoTransliterateDrafts && sanskritText) {
          teluguScript = devanagariToTeluguScript(sanskritText);
        }

        const devValidation = validateDevanagariPurity(sanskritText, 'sanskritText');
        if (!devValidation.valid) {
          devValidation.issues.forEach((issue) => {
            mixedScriptFlags.push(`${mv.canonicalVerseId}: ${issue}`);
            log(batch, 'WARN', `${mv.canonicalVerseId}: ${issue}`);
          });
        }

        const iastValidation = validateIAST(transliteration, 'transliteration');
        if (iastValidation.issues.length) {
          iastValidation.issues.forEach((issue) => log(batch, 'WARN', `${mv.canonicalVerseId}: ${issue}`));
        }

        const telValidation = validateTeluguScript(teluguScript, 'teluguScript');
        if (!telValidation.valid) {
          telValidation.issues.forEach((issue) => {
            mixedScriptFlags.push(`${mv.canonicalVerseId}: ${issue}`);
            log(batch, 'WARN', `${mv.canonicalVerseId}: ${issue}`);
          });
        }

        const checksum = computeVerseChecksum(mv.canonicalVerseId, rawSourceText);
        const lastSegment = Number(mv.canonicalVerseId.split('.').pop());
        const passageNum = Number.isInteger(mv.canonicalVerseNumber)
          ? mv.canonicalVerseNumber
          : lastSegment;

        const existingPassage = await Passage.findOne({
          scriptureId: batch.scriptureId,
          editionId: batch.editionId,
          canonicalVerseId: mv.canonicalVerseId,
        });

        let targetPassageId = null;

        if (existingPassage) {
          targetPassageId = existingPassage._id;
          if (existingPassage.status === 'PUBLISHED') {
            log(batch, 'INFO', `${mv.canonicalVerseId}: PUBLISHED passage preserved untouched`);
          } else if (existingPassage.sourceChecksum === checksum) {
            log(batch, 'INFO', `${mv.canonicalVerseId}: unchanged DRAFT passage skipped (idempotent)`);
            stagedPassageIds.push(existingPassage._id);
          } else {
            await Passage.updateOne(
              { _id: existingPassage._id },
              {
                $set: {
                  sanskritText,
                  transliteration,
                  teluguScript,
                  sourceChecksum: checksum,
                  ingestionBatchId: batch._id,
                  sourceId: batch.sourceId,
                  originalSourceVerseNumber: mv.originalSourceVerseNumber,
                  isAlternateNumberingVerse: Boolean(mv.isAlternateNumberingVerse),
                  alternateReferences: mv.alternateReferences || [],
                  variantRelationships: mv.variantRelationships || [],
                  isOcrDerived: Boolean(mv.isOcrDerived || batch.fileFormat === 'PDF_OCR'),
                  ocrConfidence: mv.ocrConfidence ?? null,
                  wordByWordMeaning: mv.wordByWordMeaning?.length ? mv.wordByWordMeaning : existingPassage.wordByWordMeaning,
                },
              }
            );
            stagedPassageIds.push(existingPassage._id);
            log(batch, 'INFO', `${mv.canonicalVerseId}: updated existing DRAFT passage`);
          }
        } else {
          const displayNum = Number.isInteger(mv.canonicalVerseNumber)
            ? mv.canonicalVerseNumber
            : Number(mv.canonicalVerseId.split('.').pop());
          const defaultDisplayRef = isGita
            ? `BG ${chNum}.${displayNum}`
            : `${epicPrefix} ${secNum}.${locChNum}.${displayNum}`;
          const createdPassage = await Passage.create({
            scriptureId: batch.scriptureId,
            editionId: batch.editionId,
            chapterId: chapterRecord._id,
            sectionNumber: secNum,
            localChapterNumber: locChNum,
            passageNumber: passageNum,
            displayReference: mv.displayReference || defaultDisplayRef,
            passageType: 'Shloka',
            sanskritText,
            transliteration: transliteration || rawSourceText,
            teluguScript,
            rawSourceText,
            canonicalVerseId: mv.canonicalVerseId,
            originalSourceVerseNumber: mv.originalSourceVerseNumber,
            isAlternateNumberingVerse: Boolean(mv.isAlternateNumberingVerse),
            alternateReferences: mv.alternateReferences || [],
            variantRelationships: mv.variantRelationships || [],
            sourceCitation: source.requiredAttributionText || source.sourceTitle,
            sourceId: batch.sourceId,
            ingestionBatchId: batch._id,
            sourceChecksum: checksum,
            isOcrDerived: Boolean(mv.isOcrDerived || batch.fileFormat === 'PDF_OCR'),
            ocrConfidence: mv.ocrConfidence ?? null,
            wordByWordMeaning: Array.isArray(mv.wordByWordMeaning) ? mv.wordByWordMeaning : [],
            variants: Array.isArray(mv.variants) ? mv.variants : [],
            status: 'DRAFT',
            verificationStatus: 'PENDING_REVIEW',
          });
          targetPassageId = createdPassage._id;
          stagedPassageIds.push(createdPassage._id);
          log(batch, 'INFO', `${mv.canonicalVerseId}: staged as DRAFT`);
        }

        // ── Translations ────────────────────────────────────────────────────
        const trList = Array.isArray(mv.translations) ? mv.translations : [];
        for (const tr of trList) {
          const lang = tr.language;
          const cleanText = normalizeUnicodeNFC(tr.translatedText || '');
          if (!['en', 'hi', 'te', 'sa'].includes(lang) || !cleanText) continue;

          const translatorName = tr.isMachineGenerated
            ? 'Machine-Assisted Draft (Unverified)'
            : (tr.translator || source.editor || 'Editorial Attribution Pending');

          const tChecksum = computeTranslationChecksum(
            mv.canonicalVerseId,
            lang,
            translatorName,
            cleanText
          );

          const existingTrans = await Translation.findOne({
            passageId: targetPassageId,
            language: lang,
            contentChecksum: tChecksum,
          });

          if (existingTrans) {
            if (existingTrans.status !== 'PUBLISHED') {
              stagedTranslationIds.push(existingTrans._id);
            }
            continue;
          }

          const createdTrans = await Translation.create({
            passageId: targetPassageId,
            language: lang,
            translatedText: cleanText,
            translationType: tr.translationType || (lang === 'sa' ? 'WordByWord' : 'Scholarly'),
            translator: translatorName,
            attributionSource: tr.attributionSource || source.requiredAttributionText || source.sourceTitle,
            publicationYear: tr.publicationYear ?? source.publicationYear ?? null,
            license: source.license || 'Public Domain / Registered Source',
            copyrightStatus:
              tr.copyrightStatus ||
              (['PUBLIC_DOMAIN', 'OPEN_LICENSE', 'PERMISSION_GRANTED'].includes(source.copyrightStatus)
                ? source.copyrightStatus
                : 'PERMISSION_GRANTED'),
            spdxLicenseId: tr.spdxLicenseId || source.spdxLicenseId || 'NONE',
            commercialUseAllowed: tr.commercialUseAllowed ?? Boolean(source.commercialUseAllowed),
            attributionRequired: tr.attributionRequired ?? Boolean(source.attributionRequired),
            shareAlikeRequired: tr.shareAlikeRequired ?? Boolean(source.shareAlikeRequired),
            permissionDocumentRef: tr.permissionDocumentRef || source.permissionDocumentRef || '',
            canonicalVerseId: mv.canonicalVerseId,
            canonicalSpanIds: Array.isArray(tr.canonicalSpanIds) ? tr.canonicalSpanIds : [],
            editionId: batch.editionId,
            sourceId: batch.sourceId,
            ingestionBatchId: batch._id,
            isMachineGenerated: Boolean(tr.isMachineGenerated),
            contentChecksum: tChecksum,
            status: 'DRAFT',
            verificationStatus: 'PENDING_REVIEW',
          });
          stagedTranslationIds.push(createdTrans._id);
          processedTranslations += 1;
        }

        // ── Optional Commentaries (excluded for Vyasa Mahabharata) ──────────
        const commList = batch.scriptureSlug === 'vyasa-mahabharata'
          ? []
          : (Array.isArray(mv.commentaries) ? mv.commentaries : []);
        for (const c of commList) {
          if (!c.commentaryText || !c.language || !c.author || !c.workTitle) continue;
          const createdComm = await Commentary.create({
            scriptureId: batch.scriptureId,
            passageId: targetPassageId,
            editionId: batch.editionId,
            language: c.language,
            author: c.author,
            tradition: c.tradition || 'Sanatana Tradition',
            workTitle: c.workTitle,
            commentaryText: normalizeUnicodeNFC(c.commentaryText),
            publisher: c.publisher || source.publisher,
            publicationYear: c.publicationYear ?? source.publicationYear ?? null,
            copyrightStatus: c.copyrightStatus || 'PUBLIC_DOMAIN',
            spdxLicenseId: c.spdxLicenseId || source.spdxLicenseId || 'CC-PD-Mark',
            verificationStatus: 'PENDING_REVIEW',
            status: 'DRAFT',
          });
          stagedCommentaryIds.push(createdComm._id);
        }

        processedVerses += 1;
      }

      batch.progress.processedChapters += 1;
    }

    batch.stagedSectionIds = [...new Set(stagedSectionIds.map(String))];
    batch.stagedChapterIds = [...new Set(stagedChapterIds.map(String))];
    batch.stagedPassageIds = [...new Set(stagedPassageIds.map(String))];
    batch.stagedTranslationIds = [...new Set(stagedTranslationIds.map(String))];
    batch.stagedCommentaryIds = [...new Set(stagedCommentaryIds.map(String))];
    batch.progress.totalVerses = totalVerses;
    batch.progress.processedVerses = processedVerses;
    batch.progress.totalTranslations = processedTranslations;
    batch.progress.processedTranslations = processedTranslations;
    batch.validationReport = {
      ...(batch.validationReport?.toObject ? batch.validationReport.toObject() : batch.validationReport),
      mixedScriptFlags,
    };
    batch.status = 'EXTRACTED';
    batch.processingLock = false;
    batch.lockedAt = null;

    log(
      batch,
      'INFO',
      `Extraction finished: ${processedVerses} verses, ${processedTranslations} translations staged as DRAFT.`
    );
    await batch.save();
    return batch;
  } catch (err) {
    batch.status = 'FAILED';
    batch.processingLock = false;
    batch.lockedAt = null;
    batch.lastErrorAt = new Date();
    batch.errorMessage = err.message;
    log(batch, 'ERROR', `Pipeline error: ${err.message}`);
    await batch.save();
    throw err;
  }
}

module.exports = { runIngestionPipeline };
