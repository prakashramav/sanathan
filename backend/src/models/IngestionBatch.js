/**
 * IngestionBatch — Phase 2 Bhagavad Gita Ingestion
 *
 * Represents a single import run: one source file → one edition → staged drafts.
 *
 * State machine:
 *   CREATED → UPLOADING → UPLOADED → EXTRACTING → EXTRACTED
 *           → VALIDATING → VALIDATED → REVIEW_SUBMITTED
 *           → ROLLED_BACK | FAILED
 */
const mongoose = require('mongoose');

const extractionLogEntrySchema = new mongoose.Schema(
  {
    level: { type: String, enum: ['INFO', 'WARN', 'ERROR'], default: 'INFO' },
    message: { type: String, required: true },
    context: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false, timestamps: { createdAt: 'at', updatedAt: false } }
);

const ingestionBatchSchema = new mongoose.Schema(
  {
    batchCode: {
      type: String,
      trim: true,
      default: () => `BG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SourceRegistry',
      required: true,
    },
    scriptureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scripture',
      required: true,
    },
    editionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Edition',
      default: null,
    },

    batchLabel: {
      type: String,
      required: true,
      trim: true,
    },
    scriptureSlug: {
      type: String,
      default: '',
      trim: true,
    },
    targetSections: {
      type: [Number],
      default: [],
    },
    targetChapters: {
      type: [Number],
      default: [],
    },
    numberingConvention: {
      type: String,
      enum: ['700', '701', 'VR_VULGATE', 'VR_BORI', 'MB_VULGATE', 'MB_BORI', 'STANDARD'],
      default: '700',
    },
    fileFormat: {
      type: String,
      enum: ['TXT', 'JSON', 'XML', 'TEI_XML', 'PDF_TEXT', 'PDF_OCR'],
      required: true,
    },

    // Upload provenance
    uploadedFilePath: { type: String, default: '' },
    originalFileName: { type: String, default: '' },
    fileSizeBytes: { type: Number, default: 0 },
    fileMimeType: { type: String, default: '' },
    fileSha256: { type: String, default: '' },

    // State machine & locking
    status: {
      type: String,
      enum: [
        'CREATED',
        'UPLOADING',
        'UPLOADED',
        'EXTRACTING',
        'EXTRACTED',
        'VALIDATING',
        'VALIDATED',
        'REVIEW_SUBMITTED',
        'APPROVED',
        'ROLLED_BACK',
        'FAILED',
      ],
      default: 'CREATED',
    },
    processingLock: {
      type: Boolean,
      default: false,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    retryCount: {
      type: Number,
      default: 0,
    },
    maxRetries: {
      type: Number,
      default: 3,
    },
    lastErrorAt: {
      type: Date,
      default: null,
    },

    // Progress tracking
    progress: {
      totalChapters: { type: Number, default: 0 },
      processedChapters: { type: Number, default: 0 },
      totalVerses: { type: Number, default: 0 },
      processedVerses: { type: Number, default: 0 },
      totalTranslations: { type: Number, default: 0 },
      processedTranslations: { type: Number, default: 0 },
    },

    // Staged entities (for atomic rollback of unpublished content)
    stagedSectionIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    stagedChapterIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    stagedPassageIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    stagedTranslationIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    stagedCommentaryIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },

    // Validation report
    validationReport: {
      chapterCountsOk: { type: Boolean, default: false },
      chapterBreakdown: { type: mongoose.Schema.Types.Mixed, default: {} },
      missingVerses: { type: [String], default: [] },
      duplicateVerses: { type: [String], default: [] },
      mixedScriptFlags: { type: [String], default: [] },
      unmappedRefs: { type: [String], default: [] },
      translationCoverage: { type: mongoose.Schema.Types.Mixed, default: {} },
      alternateNumberingVerses: { type: [String], default: [] },
      errors: { type: [String], default: [] },
      warnings: { type: [String], default: [] },
    },

    extractionLogs: {
      type: [extractionLogEntrySchema],
      default: [],
    },

    errorMessage: { type: String, default: '' },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    submittedForReviewBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    submittedForReviewAt: {
      type: Date,
      default: null,
    },
    rolledBackBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rolledBackAt: {
      type: Date,
      default: null,
    },
    rollbackReason: { type: String, default: '' },
  },
  {
    timestamps: true,
  }
);

ingestionBatchSchema.index({ batchCode: 1 }, { unique: true });
ingestionBatchSchema.index({ scriptureId: 1, status: 1, createdAt: -1 });
ingestionBatchSchema.index(
  { editionId: 1, fileSha256: 1 },
  { partialFilterExpression: { fileSha256: { $type: 'string', $gt: '' } } }
);
ingestionBatchSchema.index({ processingLock: 1, lockedAt: 1 });

module.exports = mongoose.models.IngestionBatch || mongoose.model('IngestionBatch', ingestionBatchSchema);
