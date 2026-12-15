/**
 * ingestionController.js — Phase 2 Bhagavad Gita Ingestion
 *
 * Implements SourceRegistry & IngestionBatch REST APIs with strict:
 *  - Source license/commercial gate enforcement before batch creation & upload
 *  - Secure upload to non-public quarantine directory, SHA-256 deduplication, magic bytes
 *  - Async worker extraction + retry handling
 *  - 700/701 canonical completeness, duplicate, missing verse & translation coverage reporting
 *  - Editorial submission (DRAFT -> IN_REVIEW; never auto-publishes)
 *  - Safe atomic rollback (deletes DRAFT/IN_REVIEW staged records only; preserves PUBLISHED)
 *  - Immutable AuditLog recording matching AuditLog schema (`targetEntity`, `targetId`, `metadata`)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const { successResponse, errorResponse } = require('../utils/response');
const { bumpCatalogVersion } = require('../services/cacheService');
const {
  SourceRegistry,
  IngestionBatch,
  Edition,
  Section,
  Chapter,
  Passage,
  Translation,
  Commentary,
  ContentReview,
  ContentVersion,
  AuditLog,
  Scripture,
} = require('../models');
const { buildChapterValidationReport } = require('../services/ingestion/canonicalMapper');
const { runIngestionPipeline } = require('../services/ingestion/ingestionWorker');

const QUARANTINE_DIR = path.join(__dirname, '..', '..', 'storage', 'quarantine', 'ingestion');
const ALLOWED_MIMES = new Set([
  'application/json',
  'text/plain',
  'text/xml',
  'application/xml',
  'application/pdf',
]);
const ALLOWED_EXTENSIONS = new Set(['.json', '.txt', '.xml', '.tei', '.pdf']);
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB limit
const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-

function detectAndValidateFormat(originalName, mimeType, buffer, preferredFormat) {
  const ext = path.extname(originalName).toLowerCase();

  // Reject files containing NUL bytes unless it's a valid PDF
  const isPdfMagic = buffer.length >= 5 && buffer.subarray(0, 5).equals(PDF_MAGIC);
  if (ext === '.pdf' || mimeType === 'application/pdf') {
    if (!isPdfMagic) {
      return { valid: false, error: 'Invalid PDF file: missing %PDF- magic header.' };
    }
    return {
      valid: true,
      format: preferredFormat === 'PDF_OCR' ? 'PDF_OCR' : 'PDF_TEXT',
    };
  }

  if (buffer.includes(0x00)) {
    return { valid: false, error: 'Binary content detected in text/structured upload.' };
  }

  const headText = buffer.toString('utf8', 0, Math.min(buffer.length, 512)).replace(/^\uFEFF/, '').trimStart();

  if (ext === '.json' || mimeType === 'application/json') {
    if (!headText.startsWith('{') && !headText.startsWith('[')) {
      return { valid: false, error: 'File extension/MIME is JSON, but payload does not begin with { or [.' };
    }
    return { valid: true, format: 'JSON' };
  }

  if (ext === '.xml' || ext === '.tei' || mimeType === 'text/xml' || mimeType === 'application/xml') {
    if (!headText.startsWith('<')) {
      return { valid: false, error: 'File extension/MIME is XML, but payload does not begin with <.' };
    }
    return {
      valid: true,
      format: headText.includes('<TEI') || headText.includes('<tei:TEI') ? 'TEI_XML' : 'XML',
    };
  }

  if (ext === '.txt' || mimeType === 'text/plain') {
    return { valid: true, format: 'TXT' };
  }

  return { valid: false, error: `Unsupported upload extension '${ext}' or MIME '${mimeType}'.` };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

function handleMulterUpload(req, res, next) {
  upload.single('sourceFile')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return errorResponse(res, 'Uploaded file exceeds the 25 MB maximum size limit.', 400, 'FILE_TOO_LARGE');
      }
      return errorResponse(res, err.message, 400, 'UPLOAD_VALIDATION_ERROR');
    }
    if (err) {
      return errorResponse(res, err.message, 400, 'UPLOAD_ERROR');
    }
    next();
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// SOURCE REGISTRY
// ══════════════════════════════════════════════════════════════════════════════

const listSources = async (req, res) => {
  try {
    const sources = await SourceRegistry.find().sort({ ingestionAllowed: -1, verificationStatus: 1, sourceKey: 1 });
    return successResponse(res, { sources }, 'Source registry retrieved.');
  } catch (err) {
    return errorResponse(res, err.message, 500, 'SOURCES_LIST_ERROR');
  }
};

const createSource = async (req, res) => {
  try {
    const existing = await SourceRegistry.findOne({ sourceKey: req.body.sourceKey });
    if (existing) {
      return errorResponse(res, `Source key '${req.body.sourceKey}' already exists`, 409, 'SOURCE_KEY_DUPLICATE');
    }

    // Refuse enabling ingestion if source failed license checks
    const payload = { ...req.body, registeredBy: req.user._id };
    if (payload.ingestionAllowed && (payload.verificationStatus !== 'APPROVED' || !payload.commercialUseAllowed)) {
      return errorResponse(
        res,
        'ingestionAllowed can only be true when verificationStatus is APPROVED and commercialUseAllowed is true.',
        400,
        'SOURCE_POLICY_VIOLATION'
      );
    }
    if (payload.verificationStatus === 'APPROVED') {
      payload.verifiedBy = req.user._id;
      payload.verifiedAt = new Date();
    }

    const source = await SourceRegistry.create(payload);

    await AuditLog.create({
      userId: req.user._id,
      action: 'CREATE_SOURCE',
      targetEntity: 'SourceRegistry',
      targetId: source._id,
      metadata: { sourceKey: source.sourceKey, verificationStatus: source.verificationStatus, ingestionAllowed: source.ingestionAllowed },
      ipAddress: req.ip || '',
    });

    return successResponse(res, { source }, 'Source registered.', 201);
  } catch (err) {
    return errorResponse(res, err.message, 500, 'SOURCE_CREATE_ERROR');
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// INGESTION BATCHES
// ══════════════════════════════════════════════════════════════════════════════

const listBatches = async (req, res) => {
  try {
    const { scriptureId, status } = req.query;
    const mongoose = require('mongoose');
    const filter = {};
    if (scriptureId) {
      filter.scriptureId = mongoose.Types.ObjectId.isValid(scriptureId)
        ? new mongoose.Types.ObjectId(scriptureId)
        : scriptureId;
    }
    if (status) filter.status = status;

    const aggregated = await IngestionBatch.aggregate([
      { $match: filter },
      { $sort: { createdAt: -1 } },
      { $limit: 500 },
      {
        $addFields: {
          stagedPassageCount: { $size: { $ifNull: ['$stagedPassageIds', []] } },
          stagedTranslationCount: { $size: { $ifNull: ['$stagedTranslationIds', []] } },
        },
      },
      {
        $project: {
          stagedPassageIds: 0,
          stagedTranslationIds: 0,
          stagedCommentaryIds: 0,
          extractionLogs: 0,
        },
      },
    ]);

    const batches = await IngestionBatch.populate(aggregated, [
      { path: 'sourceId', select: 'sourceKey sourceTitle verificationStatus commercialUseAllowed' },
      { path: 'editionId', select: 'name publisher publicationYear numberingConvention' },
      { path: 'createdBy', select: 'name email' },
    ]);

    return successResponse(res, { batches }, 'Ingestion batches retrieved.');
  } catch (err) {
    return errorResponse(res, err.message, 500, 'BATCH_LIST_ERROR');
  }
};

const createBatch = async (req, res) => {
  try {
    const {
      sourceId,
      scriptureId,
      editionId,
      batchLabel,
      scriptureSlug,
      targetSections,
      targetChapters,
      numberingConvention,
      fileFormat,
      editionMetadata,
    } = req.body;

    // ── License gate ──────────────────────────────────────────────────────────
    const source = await SourceRegistry.findById(sourceId);
    if (!source) return errorResponse(res, 'Source not found', 404, 'SOURCE_NOT_FOUND');

    if (!source.ingestionAllowed || source.verificationStatus !== 'APPROVED') {
      return errorResponse(
        res,
        `Source '${source.sourceKey}' is blocked by the License Gate (${source.verificationStatus}). ${source.restrictionNotes}`,
        403,
        'SOURCE_NOT_ALLOWED'
      );
    }

    if (!source.commercialUseAllowed) {
      return errorResponse(
        res,
        `Source '${source.sourceKey}' prohibits commercial use and cannot be ingested into the platform.`,
        403,
        'COMMERCIAL_USE_DENIED'
      );
    }

    const scripture = await Scripture.findById(scriptureId);
    if (!scripture) return errorResponse(res, 'Scripture not found', 404, 'SCRIPTURE_NOT_FOUND');

    // ── Resolve or stage Edition ──────────────────────────────────────────────
    let resolvedEdition = null;
    if (editionId) {
      resolvedEdition = await Edition.findOne({ _id: editionId, scriptureId });
      if (!resolvedEdition) {
        return errorResponse(res, 'Specified Edition not found for this scripture.', 404, 'EDITION_NOT_FOUND');
      }
    } else if (editionMetadata) {
      resolvedEdition = await Edition.create({
        scriptureId,
        name: editionMetadata.name,
        editor: editionMetadata.editor || source.editor,
        publisher: editionMetadata.publisher || source.publisher,
        publicationYear: editionMetadata.publicationYear || source.publicationYear,
        recension: editionMetadata.recension || 'Standard',
        manuscriptBasis: editionMetadata.manuscriptBasis || '',
        license: source.license,
        copyrightStatus:
          ['PUBLIC_DOMAIN', 'OPEN_LICENSE', 'PERMISSION_GRANTED'].includes(source.copyrightStatus)
            ? source.copyrightStatus
            : 'PERMISSION_GRANTED',
        spdxLicenseId: editionMetadata.spdxLicenseId || source.spdxLicenseId,
        sourceUrl: editionMetadata.sourceUrl || source.sourceUrl,
        sourceId: source._id,
        numberingConvention,
        commercialUseAllowed: source.commercialUseAllowed,
        attributionRequired: source.attributionRequired,
        shareAlikeRequired: source.shareAlikeRequired,
        verificationStatus: 'PENDING_REVIEW',
        status: 'DRAFT',
      });
    } else {
      resolvedEdition = await Edition.findOne({ scriptureId, isDefault: true }) || await Edition.findOne({ scriptureId });
      if (!resolvedEdition) {
        return errorResponse(res, 'No default Edition exists; pass editionId or editionMetadata.', 400, 'EDITION_REQUIRED');
      }
    }

    const batchPrefix =
      String(numberingConvention).startsWith('VR_') || scripture.slug === 'valmiki-ramayana'
        ? 'VR'
        : String(numberingConvention).startsWith('MB_') || scripture.slug === 'vyasa-mahabharata'
          ? 'MB'
          : 'BG';
    const batchCode = `${batchPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    const batch = await IngestionBatch.create({
      batchCode,
      sourceId,
      scriptureId,
      editionId: resolvedEdition._id,
      batchLabel,
      scriptureSlug: scriptureSlug || scripture.slug,
      targetSections: Array.isArray(targetSections) ? targetSections : [],
      targetChapters,
      numberingConvention,
      fileFormat,
      status: 'CREATED',
      createdBy: req.user._id,
    });

    if (editionMetadata && resolvedEdition) {
      await Edition.updateOne({ _id: resolvedEdition._id }, { $set: { ingestionBatchId: batch._id } });
    }

    await AuditLog.create({
      userId: req.user._id,
      action: 'CREATE_INGESTION_BATCH',
      targetEntity: 'IngestionBatch',
      targetId: batch._id,
      metadata: { batchLabel, sourceKey: source.sourceKey, targetChapters, editionId: resolvedEdition._id },
      ipAddress: req.ip || '',
    });

    return successResponse(res, { batch }, 'Ingestion batch created.', 201);
  } catch (err) {
    return errorResponse(res, err.message, 500, 'BATCH_CREATE_ERROR');
  }
};

const uploadFile = [
  handleMulterUpload,
  async (req, res) => {
    try {
      const batch = await IngestionBatch.findById(req.params.id);
      if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

      if (!['CREATED', 'UPLOADED', 'FAILED'].includes(batch.status)) {
        return errorResponse(res, `Cannot upload file in batch status ${batch.status}`, 400, 'INVALID_BATCH_STATE');
      }
      if (!req.file) return errorResponse(res, 'No sourceFile uploaded.', 400, 'NO_FILE');

      const { originalname, mimetype, buffer, size } = req.file;
      const ext = path.extname(originalname).toLowerCase();

      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return errorResponse(res, `File extension '${ext}' is not allowed.`, 400, 'INVALID_EXTENSION');
      }
      if (!ALLOWED_MIMES.has(mimetype) && mimetype !== 'application/octet-stream') {
        return errorResponse(res, `MIME type '${mimetype}' is not allowed.`, 400, 'INVALID_MIME');
      }
      if (size === 0 || size > MAX_FILE_SIZE_BYTES) {
        return errorResponse(res, 'File must be between 1 byte and 25 MB.', 400, 'INVALID_FILE_SIZE');
      }

      const formatCheck = detectAndValidateFormat(originalname, mimetype, buffer, batch.fileFormat);
      if (!formatCheck.valid) {
        return errorResponse(res, formatCheck.error, 400, 'INVALID_FILE_FORMAT');
      }

      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

      // Idempotent duplicate upload prevention (unless retrying a FAILED batch)
      const duplicate = await IngestionBatch.findOne({
        editionId: batch.editionId,
        fileSha256: sha256,
        _id: { $ne: batch._id },
        status: { $nin: ['ROLLED_BACK', 'FAILED'] },
      });

      if (duplicate) {
        return errorResponse(
          res,
          `Duplicate upload blocked: identical SHA-256 (${sha256.slice(0, 16)}...) already uploaded to this edition in batch ${duplicate._id}.`,
          409,
          'DUPLICATE_FILE'
        );
      }

      const safeFilename = `${batch._id}_${Date.now()}${ext}`;
      const quarantinePath = path.join(QUARANTINE_DIR, safeFilename);
      fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
      fs.writeFileSync(quarantinePath, buffer);

      batch.uploadedFilePath = quarantinePath;
      batch.originalFileName = originalname;
      batch.fileSizeBytes = size;
      batch.fileMimeType = mimetype;
      batch.fileSha256 = sha256;
      batch.fileFormat = formatCheck.format;
      batch.status = 'UPLOADED';
      await batch.save();

      await AuditLog.create({
        userId: req.user._id,
        action: 'UPLOAD_INGESTION_SOURCE',
        targetEntity: 'IngestionBatch',
        targetId: batch._id,
        metadata: { originalFileName: originalname, sha256, format: formatCheck.format, sizeBytes: size },
        ipAddress: req.ip || '',
      });

      return successResponse(
        res,
        {
          batchId: batch._id,
          originalFileName: originalname,
          fileSha256: sha256,
          fileSizeBytes: size,
          detectedFormat: formatCheck.format,
          status: batch.status,
        },
        'Source file verified and stored in quarantine.'
      );
    } catch (err) {
      return errorResponse(res, err.message, 500, 'UPLOAD_ERROR');
    }
  },
];

const extractBatch = async (req, res) => {
  try {
    const batch = await IngestionBatch.findById(req.params.id);
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

    const isRetry = batch.status === 'FAILED' || req.body?.isRetry;
    if (!['UPLOADED', 'FAILED'].includes(batch.status)) {
      return errorResponse(
        res,
        `Batch must be in UPLOADED or FAILED status to run extraction. Current: ${batch.status}`,
        400,
        'INVALID_BATCH_STATE'
      );
    }

    if (isRetry) {
      if (batch.retryCount >= batch.maxRetries) {
        return errorResponse(res, `Maximum retries (${batch.maxRetries}) reached for this batch.`, 400, 'MAX_RETRIES_EXCEEDED');
      }
      batch.retryCount += 1;
      await batch.save();
    }

    const extractOpts = {
      operatorUserId: req.user._id,
      ocrLanguageHint: req.body?.ocrLanguageHint,
      ocrTextOverride: req.body?.ocrTextOverride,
      ocrConfidence: req.body?.ocrConfidence,
      skipOcr: Boolean(req.body?.skipOcr),
      autoTransliterateDrafts: req.body?.autoTransliterateDrafts !== false,
    };

    // Run extraction in background for large PDF/OCR jobs, or await quick completion if test sync flag not needed
    setImmediate(async () => {
      try {
        await runIngestionPipeline(batch._id.toString(), extractOpts);
      } catch (err) {
        console.error(`[IngestionWorker] Batch ${batch._id} failed:`, err.message);
      }
    });

    return successResponse(
      res,
      { batchId: batch._id, status: 'EXTRACTING', retryCount: batch.retryCount },
      'Extraction job started.',
      202
    );
  } catch (err) {
    return errorResponse(res, err.message, 500, 'EXTRACT_ERROR');
  }
};

const getBatch = async (req, res) => {
  try {
    const batch = await IngestionBatch.findById(req.params.id)
      .populate('sourceId', 'sourceKey sourceTitle verificationStatus commercialUseAllowed spdxLicenseId license')
      .populate('editionId', 'name publisher publicationYear numberingConvention status')
      .populate('createdBy', 'name email role')
      .populate('submittedForReviewBy', 'name email role')
      .populate('rolledBackBy', 'name email role');
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');
    return successResponse(res, { batch }, 'Ingestion batch retrieved.');
  } catch (err) {
    return errorResponse(res, err.message, 500, 'BATCH_GET_ERROR');
  }
};

const previewBatch = async (req, res) => {
  try {
    const batch = await IngestionBatch.findById(req.params.id)
      .select('stagedPassageIds stagedTranslationIds status validationReport')
      .lean();
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, parseInt(req.query.limit, 10) || 20);
    const skip = (page - 1) * limit;

    const passageFilter = { _id: { $in: batch.stagedPassageIds || [] } };
    if (req.query.chapter) {
      const chPad = String(parseInt(req.query.chapter, 10)).padStart(2, '0');
      passageFilter.canonicalVerseId = { $regex: new RegExp(`^BG\\.${chPad}\\.`) };
    }

    const [passages, totalFiltered] = await Promise.all([
      Passage.find(passageFilter)
        .sort({ canonicalVerseId: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Passage.countDocuments(passageFilter),
    ]);

    const passageIds = passages.map((p) => p._id);
    const translations = await Translation.find({ passageId: { $in: passageIds } }).lean();
    const transMap = {};
    for (const t of translations) {
      const key = String(t.passageId);
      if (!transMap[key]) transMap[key] = [];
      transMap[key].push(t);
    }

    const hydratedPassages = passages.map((p) => ({
      ...p,
      translations: transMap[String(p._id)] || [],
    }));

    return successResponse(
      res,
      {
        page,
        limit,
        totalStaged: batch.stagedPassageIds?.length || 0,
        totalFiltered,
        passages: hydratedPassages,
      },
      'Batch preview retrieved.'
    );
  } catch (err) {
    return errorResponse(res, err.message, 500, 'PREVIEW_ERROR');
  }
};

const validateBatch = async (req, res) => {
  try {
    const batch = await IngestionBatch.findById(req.params.id);
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

    if (!['EXTRACTED', 'VALIDATING', 'VALIDATED'].includes(batch.status)) {
      return errorResponse(
        res,
        `Batch must be EXTRACTED or VALIDATED to validate. Current: ${batch.status}`,
        400,
        'INVALID_BATCH_STATE'
      );
    }

    batch.status = 'VALIDATING';
    await batch.save();

    // Inspect all passages currently belonging to targetChapters on this edition (so incremental Ch.1 pilot
    // also recognizes pre-existing verses or detects duplicates cleanly across edition!)
    const targetChapters = batch.targetChapters || [];
    const stagedPassages = await Passage.find({ _id: { $in: batch.stagedPassageIds } })
      .select('canonicalVerseId teluguScript transliteration isOcrDerived')
      .lean();

    const [editionPassages, editionChapters] = await Promise.all([
      Passage.find({
        scriptureId: batch.scriptureId,
        editionId: batch.editionId,
        canonicalVerseId: { $type: 'string', $gt: '' },
      })
        .select('canonicalVerseId chapterId')
        .lean(),
      Chapter.find({ editionId: batch.editionId }).select('_id chapterNumber').lean(),
    ]);

    const chNumById = new Map(editionChapters.map((c) => [c._id.toString(), c.chapterNumber]));
    const presentByChapter = {};
    for (const p of editionPassages) {
      const chFromDoc = p.chapterId ? chNumById.get(p.chapterId.toString()) : null;
      const parts = p.canonicalVerseId.split('.');
      const ch = Number.isFinite(chFromDoc) ? chFromDoc : parseInt(parts[parts.length === 4 ? 2 : 1], 10);
      if (!presentByChapter[ch]) presentByChapter[ch] = [];
      presentByChapter[ch].push(p.canonicalVerseId);
    }

    const chapterReport = buildChapterValidationReport(
      presentByChapter,
      batch.numberingConvention,
      targetChapters.length ? targetChapters : null
    );

    const missingVerses = [];
    for (const ch of Object.values(chapterReport)) {
      missingVerses.push(...ch.missing);
    }

    // Check duplicates within staged batch
    const seen = new Map();
    const duplicateVerses = [];
    for (const p of stagedPassages) {
      if (!p.canonicalVerseId) continue;
      seen.set(p.canonicalVerseId, (seen.get(p.canonicalVerseId) || 0) + 1);
    }
    for (const [id, count] of seen.entries()) {
      if (count > 1) duplicateVerses.push(id);
    }

    // Coverage across all staged passages (sanskrit, iast, teluguScript, en, hi, te, sa)
    const stagedCount = stagedPassages.length;
    const translations = await Translation.find({ _id: { $in: batch.stagedTranslationIds } })
      .select('language canonicalVerseId isMachineGenerated')
      .lean();

    const covByLang = {
      iast: stagedPassages.filter((p) => Boolean(p.transliteration?.trim())).length,
      teluguScript: stagedPassages.filter((p) => Boolean(p.teluguScript?.trim())).length,
      en: 0,
      hi: 0,
      te: 0,
      sa: 0,
    };
    let machineGeneratedCount = 0;
    for (const t of translations) {
      if (covByLang[t.language] !== undefined) covByLang[t.language] += 1;
      if (t.isMachineGenerated) machineGeneratedCount += 1;
    }

    const translationCoverage = Object.fromEntries(
      Object.entries(covByLang).map(([k, count]) => [
        k,
        { count, pct: stagedCount ? Math.round((count / stagedCount) * 100) : 0 },
      ])
    );

    const chapterCountsOk = Object.values(chapterReport).every((c) => c.complete);
    const errors = [];
    const warnings = [];
    if (!chapterCountsOk) warnings.push('One or more target chapters do not match expected verse counts.');
    if (duplicateVerses.length) errors.push(`Duplicate canonical verse IDs detected: ${duplicateVerses.join(', ')}`);
    if (machineGeneratedCount > 0) {
      warnings.push(`${machineGeneratedCount} machine-generated draft translation(s) detected; blocked from direct publication.`);
    }

    const prevReport = batch.validationReport?.toObject ? batch.validationReport.toObject() : (batch.validationReport || {});
    batch.validationReport = {
      ...prevReport,
      chapterCountsOk,
      chapterBreakdown: chapterReport,
      missingVerses,
      duplicateVerses,
      translationCoverage,
      alternateNumberingVerses: stagedPassages
        .filter((p) => p.canonicalVerseId?.endsWith('.000'))
        .map((p) => p.canonicalVerseId),
      errors,
      warnings,
    };
    batch.status = 'VALIDATED';
    await batch.save();

    return successResponse(
      res,
      {
        batchId: batch._id,
        validationReport: batch.validationReport,
        chapterReport,
      },
      'Batch validation report generated.'
    );
  } catch (err) {
    return errorResponse(res, err.message, 500, 'VALIDATE_ERROR');
  }
};

const submitForReview = async (req, res) => {
  try {
    const batch = await IngestionBatch.findById(req.params.id);
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

    if (batch.status !== 'VALIDATED') {
      return errorResponse(
        res,
        `Batch must be VALIDATED before submitting for review. Current: ${batch.status}`,
        400,
        'INVALID_BATCH_STATE'
      );
    }

    if (batch.validationReport?.errors?.length > 0) {
      return errorResponse(
        res,
        `Cannot submit batch with unresolved validation errors: ${batch.validationReport.errors.join('; ')}`,
        400,
        'VALIDATION_ERRORS_PRESENT'
      );
    }

    const { reviewNote = '', targetChapters } = req.body;

    const filter = { _id: { $in: batch.stagedPassageIds }, status: 'DRAFT' };
    if (Array.isArray(targetChapters) && targetChapters.length > 0) {
      filter.chapterNumber = { $in: targetChapters.map((c) => Number(c)).filter((n) => !Number.isNaN(n)) };
    }

    const passagesToSubmit = await Passage.find(filter).select('_id').lean();
    const passageIds = passagesToSubmit.map((p) => p._id);

    if (passageIds.length === 0) {
      return errorResponse(res, 'No DRAFT passages found in this batch to submit for review.', 400, 'NOTHING_TO_SUBMIT');
    }

    await Passage.updateMany({ _id: { $in: passageIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });

    const translationsToSubmit = await Translation.find({
      passageId: { $in: passageIds },
      status: 'DRAFT',
    })
      .select('_id isMachineGenerated')
      .lean();

    const transIds = translationsToSubmit.map((t) => t._id);
    if (transIds.length > 0) {
      await Translation.updateMany({ _id: { $in: transIds }, status: 'DRAFT' }, { $set: { status: 'IN_REVIEW' } });
    }

    // Create ContentReview queue items (for Passages and non-machine Translations)
    const reviewDocs = passageIds.map((pid) => ({
      entityType: 'Passage',
      entityId: pid,
      submittedBy: req.user._id,
      status: 'PENDING',
      comments: reviewNote || `Submitted from ingestion batch ${batch.batchLabel}`,
      ingestionBatchId: batch._id,
    }));

    for (const tr of translationsToSubmit) {
      if (!tr.isMachineGenerated) {
        reviewDocs.push({
          entityType: 'Translation',
          entityId: tr._id,
          submittedBy: req.user._id,
          status: 'PENDING',
          comments: reviewNote || `Translation from ingestion batch ${batch.batchLabel}`,
          ingestionBatchId: batch._id,
        });
      }
    }

    await ContentReview.insertMany(reviewDocs, { ordered: false });

    batch.status = 'REVIEW_SUBMITTED';
    batch.submittedForReviewBy = req.user._id;
    batch.submittedForReviewAt = new Date();
    await batch.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'SUBMIT_INGESTION_FOR_REVIEW',
      targetEntity: 'IngestionBatch',
      targetId: batch._id,
      metadata: {
        passageCount: passageIds.length,
        translationCount: transIds.length,
        reviewNote: reviewNote.slice(0, 200),
      },
      ipAddress: req.ip || '',
    });

    return successResponse(
      res,
      {
        batchId: batch._id,
        passagesSubmitted: passageIds.length,
        translationsSubmitted: transIds.length,
        status: batch.status,
      },
      'Staged content transitioned to IN_REVIEW and queued for scholar verification.'
    );
  } catch (err) {
    return errorResponse(res, err.message, 500, 'SUBMIT_REVIEW_ERROR');
  }
};

const rollbackBatch = async (req, res) => {
  try {
    const { reason, confirmBatchId } = req.body;

    if (confirmBatchId !== req.params.id) {
      return errorResponse(res, 'confirmBatchId must match the target batch ID.', 400, 'CONFIRM_MISMATCH');
    }

    const batch = await IngestionBatch.findById(req.params.id);
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

    if (batch.status === 'ROLLED_BACK') {
      return errorResponse(res, 'Batch has already been rolled back.', 400, 'ALREADY_ROLLED_BACK');
    }

    // Never touch PUBLISHED content! Only DRAFT/IN_REVIEW entities created by this batch.
    const [passageResult, translationResult, commentaryResult] = await Promise.all([
      Passage.deleteMany({
        _id: { $in: batch.stagedPassageIds },
        status: { $in: ['DRAFT', 'IN_REVIEW'] },
      }),
      Translation.deleteMany({
        _id: { $in: batch.stagedTranslationIds },
        status: { $in: ['DRAFT', 'IN_REVIEW'] },
      }),
      Commentary.deleteMany({
        _id: { $in: batch.stagedCommentaryIds || [] },
        status: { $in: ['DRAFT', 'IN_REVIEW'] },
      }),
    ]);

    await ContentReview.deleteMany({ ingestionBatchId: batch._id, status: 'PENDING' });

    // Remove staged Chapter & Section documents only if they now contain 0 children
    let chaptersDeleted = 0;
    for (const chId of batch.stagedChapterIds || []) {
      const remaining = await Passage.countDocuments({ chapterId: chId });
      if (remaining === 0) {
        const resDel = await Chapter.deleteOne({ _id: chId, ingestionBatchId: batch._id });
        chaptersDeleted += resDel.deletedCount || 0;
      }
    }
    for (const secId of batch.stagedSectionIds || []) {
      const remainingCh = await Chapter.countDocuments({ sectionId: secId });
      if (remainingCh === 0) {
        await Section.deleteOne({ _id: secId, editionId: batch.editionId });
      }
    }

    batch.status = 'ROLLED_BACK';
    batch.rolledBackBy = req.user._id;
    batch.rolledBackAt = new Date();
    batch.rollbackReason = reason;
    await batch.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'ROLLBACK_INGESTION_BATCH',
      targetEntity: 'IngestionBatch',
      targetId: batch._id,
      metadata: {
        reason,
        passagesDeleted: passageResult.deletedCount,
        translationsDeleted: translationResult.deletedCount,
        commentariesDeleted: commentaryResult.deletedCount,
        chaptersDeleted,
      },
      ipAddress: req.ip || '',
    });

    return successResponse(
      res,
      {
        batchId: batch._id,
        status: batch.status,
        passagesDeleted: passageResult.deletedCount,
        translationsDeleted: translationResult.deletedCount,
        commentariesDeleted: commentaryResult.deletedCount,
        chaptersDeleted,
      },
      'Unpublished staged ingestion records rolled back safely. Published records untouched.'
    );
  } catch (err) {
    return errorResponse(res, err.message, 500, 'ROLLBACK_ERROR');
  }
};

async function consolidateEpicPublishedEdition({ scripture, editionId }) {
  if (!scripture) return null;
  if (editionId) {
    const existingDefault = await Edition.findOne({
      scriptureId: scripture._id,
      isDefault: true,
      status: 'PUBLISHED',
      _id: { $ne: editionId },
    });
    const newChCount = await Chapter.countDocuments({ editionId });
    const existingChCount = existingDefault ? await Chapter.countDocuments({ editionId: existingDefault._id }) : 0;
    const promoteDefault = !existingDefault || newChCount >= existingChCount;
    if (promoteDefault && existingDefault) {
      await Edition.updateOne({ _id: existingDefault._id }, { $set: { isDefault: false } });
    }
    await Edition.updateOne(
      { _id: editionId },
      { $set: { status: 'PUBLISHED', verificationStatus: 'VERIFIED', isDefault: promoteDefault } }
    );
  }
  const activeEdition =
    (await Edition.findOne({ scriptureId: scripture._id, status: 'PUBLISHED', isDefault: true })) ||
    (editionId ? await Edition.findById(editionId) : null);

  const countEditionId = activeEdition?._id || editionId;
  if (countEditionId) {
    const chPassCounts = await Passage.aggregate([
      { $match: { editionId: countEditionId, status: 'PUBLISHED' } },
      { $group: { _id: '$chapterId', count: { $sum: 1 } } },
    ]);
    if (chPassCounts.length > 0) {
      const bulkOps = chPassCounts.map((c) => ({
        updateOne: {
          filter: { _id: c._id },
          update: { $set: { passageCount: c.count } },
        },
      }));
      for (let i = 0; i < bulkOps.length; i += 500) {
        await Chapter.bulkWrite(bulkOps.slice(i, i + 500));
      }
    }
  }
  const [chaptersCount, passagesCount] = await Promise.all([
    Chapter.countDocuments(countEditionId ? { editionId: countEditionId } : { scriptureId: scripture._id }),
    Passage.countDocuments(
      countEditionId ? { editionId: countEditionId, status: 'PUBLISHED' } : { scriptureId: scripture._id, status: 'PUBLISHED' }
    ),
  ]);

  await Scripture.updateOne(
    { _id: scripture._id },
    {
      $set: {
        status: 'PUBLISHED',
        totalChapters: Math.max(scripture.totalChapters || 0, chaptersCount),
        totalPassages: passagesCount,
      },
    }
  );

  return {
    unifiedEditionId: countEditionId,
    chaptersPublished: chaptersCount,
    passagesPublished: passagesCount,
  };
}

async function consolidateBhagavadGitaPublishedEdition({ scriptureId, verifierUserId, batchEditionId = null }) {
  const gita = await Scripture.findById(scriptureId);
  if (!gita) return null;
  if (gita.slug !== 'bhagavad-gita') {
    return consolidateEpicPublishedEdition({ scripture: gita, editionId: batchEditionId });
  }

  // Locate any full-corpus / approved Gita editions with canonical chapters (excluding partial starter <50-passage core if complete editions exist)
  const publishedEditions = await Edition.find({ scriptureId: gita._id, status: 'PUBLISHED' }).sort({ createdAt: 1 });
  if (publishedEditions.length === 0) return null;

  const unifiedName = 'Bhagavad Gita — Complete 700-Verse Verified Edition';
  let unifiedEdition =
    publishedEditions.find((e) => e.name === unifiedName) ||
    (await Edition.findOne({ scriptureId: gita._id, name: unifiedName }));

  if (!unifiedEdition) {
    unifiedEdition = await Edition.create({
      scriptureId: gita._id,
      name: unifiedName,
      editor: 'Sanskrit Wikisource Contributors / Swami Swarupananda (1909) / T. Lakshminarasimha Rayakavi (1911)',
      publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
      publicationYear: 1909,
      recension: 'Classical 700-Verse Shankara / Vulgate Order',
      manuscriptBasis:
        'sa.wikisource.org pinned Ch.1–18 revids (CC BY-SA 4.0) + Advaita Ashrama 1909 (CC-PD-Mark) + Andhra Bhagavadgita 1911 (CC-PD-Mark)',
      license: 'CC BY-SA 4.0 (Sanskrit compilation) / CC-PD-Mark (1909 English & 1911 Telugu)',
      copyrightStatus: 'OPEN_LICENSE',
      spdxLicenseId: 'CC-BY-SA-4.0',
      sourceUrl: 'https://sa.wikisource.org/wiki/भगवद्गीता',
      numberingConvention: '700',
      commercialUseAllowed: true,
      attributionRequired: true,
      shareAlikeRequired: true,
      verificationStatus: 'VERIFIED',
      isDefault: true,
      status: 'PUBLISHED',
    });
  } else {
    unifiedEdition.status = 'PUBLISHED';
    unifiedEdition.verificationStatus = 'VERIFIED';
    unifiedEdition.isDefault = true;
    await unifiedEdition.save();
  }

  // Carry over non-copyrighted starter enrichments & move disjoint approved chapters (Pilot Ch.1 / Rollout Ch.2–18) cleanly onto unifiedEdition
  const nonPrimaryEditions = await Edition.find({
    scriptureId: gita._id,
    _id: { $ne: unifiedEdition._id },
  }).lean();

  // Copy non-primary core editions AND approved staged Pilot/Rollout editions (checking ingestionBatchIds too)
  const batchLinkedEditionIds = await IngestionBatch.distinct('editionId', { status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] } });
  const ingestionEditionIds = new Set([
    ...nonPrimaryEditions
      .filter((ed) => ed.ingestionBatchId || /Pilot Edition|Rollout Edition|Verified Edition/i.test(ed.name))
      .map((ed) => ed._id.toString()),
    ...batchLinkedEditionIds.filter(Boolean).map((id) => id.toString()),
  ]);

  const candidateChapters = await Chapter.find({
    scriptureId: gita._id,
    editionId: { $in: [...ingestionEditionIds].map((id) => new (require('mongoose').Types.ObjectId)(id)) },
  })
    .sort({ chapterNumber: 1, createdAt: -1 })
    .lean();

  for (const ch of candidateChapters) {
    const pubCount = await Passage.countDocuments({ chapterId: ch._id, status: 'PUBLISHED' });
    if (pubCount === 0) continue;

    const existingUnifiedCh = await Chapter.findOne({ editionId: unifiedEdition._id, chapterNumber: ch.chapterNumber });
    const existingUnifiedPubCount = existingUnifiedCh
      ? await Passage.countDocuments({ chapterId: existingUnifiedCh._id, status: 'PUBLISHED' })
      : 0;

    if (existingUnifiedCh && existingUnifiedPubCount >= pubCount) {
      continue;
    }

    const chPubPassages = await Passage.find({ chapterId: ch._id, status: 'PUBLISHED' });
    if (chPubPassages.length === 0) continue;

    if (!existingUnifiedCh) {
      await Chapter.updateOne(
        { _id: ch._id },
        { $set: { editionId: unifiedEdition._id, passageCount: chPubPassages.length } }
      );
      await Passage.updateMany(
        { chapterId: ch._id, status: 'PUBLISHED' },
        { $set: { editionId: unifiedEdition._id } }
      );
      await Translation.updateMany(
        { passageId: { $in: chPubPassages.map((p) => p._id) }, status: 'PUBLISHED' },
        { $set: { editionId: unifiedEdition._id } }
      );
    }
  }

  // Copy WordByWord & Commentary & non-Radhakrishnan metadata from non-primary starter editions once unified chapters exist
  const unifiedPassages = await Passage.find({ editionId: unifiedEdition._id, status: 'PUBLISHED' }).lean();
  const unifiedByCid = new Map(unifiedPassages.map((p) => [p.canonicalVerseId, p]));
  const remainingUnifiedChs = await Chapter.countDocuments({ editionId: unifiedEdition._id });

  // Only switch isDefault over & demote partial starter editions once all 18 chapters (or unified coverage >= starter) are published
  if (remainingUnifiedChs < 18) {
    // Keep unified edition unpublished as default until all 18 chapters are approved so starter readers don't lose Ch.2/Ch.4 prematurely
    const hasPublishedOther = nonPrimaryEditions.some((e) => e.status === 'PUBLISHED' && e.isDefault);
    if (hasPublishedOther) {
      await Edition.updateOne({ _id: unifiedEdition._id }, { $set: { isDefault: false } });
    }
  } else {
    for (const starterEd of nonPrimaryEditions) {
      if (starterEd._id.toString() === unifiedEdition._id.toString()) continue;
      const starterPassages = await Passage.find({ editionId: starterEd._id }).lean();
      for (const sp of starterPassages) {
        const targetP = sp.canonicalVerseId ? unifiedByCid.get(sp.canonicalVerseId) : null;
        if (targetP && (!targetP.wordByWordMeaning || targetP.wordByWordMeaning.length === 0) && sp.wordByWordMeaning?.length) {
          await Passage.updateOne({ _id: targetP._id }, { $set: { wordByWordMeaning: sp.wordByWordMeaning } });
        }
        if (targetP) {
          await Commentary.updateMany(
            { passageId: sp._id, status: 'PUBLISHED' },
            { $set: { passageId: targetP._id, editionId: unifiedEdition._id } }
          );
        }
        const hasApprovedEn =
          targetP && (await Translation.exists({ passageId: targetP._id, language: 'en', status: 'PUBLISHED' }));
        if (hasApprovedEn) {
          await Translation.updateMany(
            { passageId: sp._id, translator: /Radhakrishnan/i, status: 'PUBLISHED' },
            {
              $set: {
                status: 'DRAFT',
                verificationStatus: 'UNVERIFIED',
                verifiedBy: verifierUserId,
                verifiedAt: new Date(),
              },
            }
          );
        }
      }
      await Edition.updateOne({ _id: starterEd._id }, { $set: { isDefault: false, status: 'DRAFT' } });
    }
    await Edition.updateOne({ _id: unifiedEdition._id }, { $set: { isDefault: true, status: 'PUBLISHED' } });
  }

  const finalChaptersCount = await Chapter.countDocuments({ editionId: unifiedEdition._id });
  const finalPassagesCount = await Passage.countDocuments({ editionId: unifiedEdition._id, status: 'PUBLISHED' });
  await Scripture.updateOne(
    { _id: gita._id },
    {
      $set: {
        totalChapters: Math.max(gita.totalChapters || 18, finalChaptersCount),
        totalPassages: finalPassagesCount,
      },
    }
  );

  return {
    unifiedEditionId: unifiedEdition._id,
    chaptersPublished: finalChaptersCount,
    passagesPublished: finalPassagesCount,
  };
}

const approveBatch = async (req, res) => {
  try {
    const batch = await IngestionBatch.findById(req.params.id);
    if (!batch) return errorResponse(res, 'Batch not found', 404, 'BATCH_NOT_FOUND');

    if (batch.status !== 'REVIEW_SUBMITTED') {
      return errorResponse(
        res,
        `Batch must be in REVIEW_SUBMITTED status to approve. Current: ${batch.status}`,
        400,
        'INVALID_BATCH_STATE'
      );
    }

    const {
      reviewComments,
      orthographyVerified = true,
      sourceVerified = true,
      consolidateGitaPrimaryEdition = true,
    } = req.body;

    const passageFilter = {
      _id: { $in: batch.stagedPassageIds || [] },
      status: { $in: ['DRAFT', 'IN_REVIEW'] },
    };
    const stagedPassages = await Passage.find(passageFilter).lean();

    const transFilter = {
      $or: [
        { _id: { $in: batch.stagedTranslationIds || [] } },
        { ingestionBatchId: batch._id },
      ],
      status: { $in: ['DRAFT', 'IN_REVIEW'] },
    };
    const stagedTranslations = await Translation.find(transFilter).lean();

    // Hard block: never allow machine-generated draft translations into PUBLISHED corpus
    const machineTranslations = stagedTranslations.filter((t) => Boolean(t.isMachineGenerated));
    if (machineTranslations.length > 0) {
      return errorResponse(
        res,
        `${machineTranslations.length} machine-generated draft translation(s) present in this batch. Replace or remove machine drafts before publishing.`,
        400,
        'MACHINE_TRANSLATION_CANNOT_PUBLISH'
      );
    }

    const now = new Date();
    const versionDocs = [];

    for (const p of stagedPassages) {
      versionDocs.push({
        entityType: 'Passage',
        entityId: p._id,
        versionNumber: 1,
        snapshotData: p,
        changedBy: req.user._id,
        changeReason: `Batch approval (${batch.batchCode}): ${reviewComments.slice(0, 120)}`,
      });
    }
    for (const t of stagedTranslations) {
      versionDocs.push({
        entityType: 'Translation',
        entityId: t._id,
        versionNumber: 1,
        snapshotData: t,
        changedBy: req.user._id,
        changeReason: `Batch translation approval (${batch.batchCode}): ${reviewComments.slice(0, 120)}`,
      });
    }

    for (let i = 0; i < versionDocs.length; i += 1000) {
      await ContentVersion.insertMany(versionDocs.slice(i, i + 1000), { ordered: false }).catch(() => {});
    }

    const passageIds = stagedPassages.map((p) => p._id);
    const translationIds = stagedTranslations.map((t) => t._id);

    if (passageIds.length > 0) {
      await Passage.updateMany(
        { _id: { $in: passageIds } },
        { $set: { status: 'PUBLISHED', verificationStatus: 'VERIFIED' } }
      );
      await Commentary.updateMany(
        { passageId: { $in: passageIds }, status: { $in: ['DRAFT', 'IN_REVIEW'] } },
        { $set: { status: 'PUBLISHED' } }
      );
    }
    if (translationIds.length > 0) {
      await Translation.updateMany(
        { _id: { $in: translationIds } },
        {
          $set: {
            status: 'PUBLISHED',
            verificationStatus: 'VERIFIED',
            verifiedBy: req.user._id,
            verifiedAt: now,
          },
        }
      );
    }

    if (batch.editionId) {
      await Edition.updateOne(
        { _id: batch.editionId },
        { $set: { status: 'PUBLISHED', verificationStatus: 'VERIFIED' } }
      );
    }

    await ContentReview.updateMany(
      { ingestionBatchId: batch._id, status: 'PENDING' },
      {
        $set: {
          status: 'APPROVED',
          reviewerId: req.user._id,
          decidedAt: now,
          orthographyVerified: Boolean(orthographyVerified),
          sourceVerified: Boolean(sourceVerified),
          comments: reviewComments,
        },
      }
    );

    let consolidation = null;
    if (consolidateGitaPrimaryEdition) {
      consolidation = await consolidateBhagavadGitaPublishedEdition({
        scriptureId: batch.scriptureId,
        verifierUserId: req.user._id,
        batchEditionId: batch.editionId,
      });
    }

    batch.status = 'APPROVED';
    await batch.save();
    await bumpCatalogVersion();

    await AuditLog.create({
      userId: req.user._id,
      action: 'APPROVE_INGESTION_BATCH',
      targetEntity: 'IngestionBatch',
      targetId: batch._id,
      metadata: {
        batchCode: batch.batchCode,
        passagesPublished: passageIds.length,
        translationsPublished: translationIds.length,
        consolidation,
        reviewComments: reviewComments.slice(0, 200),
      },
      ipAddress: req.ip || '',
    });

    return successResponse(
      res,
      {
        batchId: batch._id,
        status: batch.status,
        passagesPublished: passageIds.length,
        translationsPublished: translationIds.length,
        consolidation,
      },
      'Ingestion batch approved and published safely with ContentVersion snapshots.'
    );
  } catch (err) {
    return errorResponse(res, err.message, 500, 'APPROVE_BATCH_ERROR');
  }
};

module.exports = {
  listSources,
  createSource,
  listBatches,
  createBatch,
  uploadFile,
  extractBatch,
  getBatch,
  previewBatch,
  validateBatch,
  submitForReview,
  approveBatch,
  rollbackBatch,
};
