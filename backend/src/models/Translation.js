const mongoose = require('mongoose');

const translationSchema = new mongoose.Schema(
  {
    passageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Passage',
      required: true,
    },
    language: {
      type: String,
      enum: ['te', 'hi', 'en', 'sa'],
      required: true,
    },
    translatedText: {
      type: String,
      required: [true, 'Translated text is mandatory'],
      trim: true,
    },
    translationType: {
      type: String,
      enum: ['Literal', 'Interpretive', 'Scholarly', 'WordByWord'],
      default: 'Literal',
    },
    translator: {
      type: String,
      required: [true, 'Translator attribution is required'],
      trim: true,
    },
    attributionSource: {
      type: String,
      required: [true, 'Attribution source or publication must be documented'],
      trim: true,
    },
    license: {
      type: String,
      default: 'Public Domain / Creative Commons',
    },
    publicationYear: {
      type: Number,
      default: null,
    },
    copyrightStatus: {
      type: String,
      enum: ['PUBLIC_DOMAIN', 'OPEN_LICENSE', 'EDUCATIONAL_FAIR_USE', 'PERMISSION_GRANTED'],
      default: 'PUBLIC_DOMAIN',
    },
    spdxLicenseId: {
      type: String,
      default: 'CC-PD-Mark',
    },
    verificationStatus: {
      type: String,
      enum: ['VERIFIED', 'PENDING_REVIEW', 'UNVERIFIED'],
      default: 'VERIFIED',
      index: true,
    },
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'],
      default: 'PUBLISHED',
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },

    // ── Phase 2: Canonical linking & ingestion provenance ─────────────────────
    canonicalVerseId: {
      // Mirror of Passage.canonicalVerseId for direct queries
      type: String,
      default: '',
      trim: true,
    },
    canonicalSpanIds: {
      // Explicit span when a prose translation combines consecutive verses (e.g. BG.02.042-43)
      type: [String],
      default: [],
    },
    editionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Edition',
      default: null,
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SourceRegistry',
      default: null,
    },
    ingestionBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IngestionBatch',
      default: null,
    },
    commercialUseAllowed: {
      type: Boolean,
      default: null,
    },
    attributionRequired: {
      type: Boolean,
      default: true,
    },
    shareAlikeRequired: {
      type: Boolean,
      default: false,
    },
    permissionDocumentRef: {
      type: String,
      default: '',
    },
    isMachineGenerated: {
      // If true: may NEVER be transitioned to PUBLISHED by any automated process
      type: Boolean,
      default: false,
    },
    contentChecksum: {
      // SHA-256 of (canonicalVerseId + language + translatedText) for idempotency
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

translationSchema.pre('validate', function (next) {
  if (this.isMachineGenerated && ['APPROVED', 'PUBLISHED'].includes(this.status)) {
    return next(
      new Error('Machine-generated translations cannot be approved or published in the authentic corpus.')
    );
  }
  return next();
});

translationSchema.index({ passageId: 1, status: 1, language: 1 });
translationSchema.index({ status: 1, language: 1 });
translationSchema.index(
  { translatedText: 'text' },
  { default_language: 'none', language_override: 'textSearchLanguage' }
);
// Phase 2: canonical verse ID + content checksum indexes
translationSchema.index({ canonicalVerseId: 1, language: 1 });
translationSchema.index({ editionId: 1, status: 1, canonicalSpanIds: 1 });
translationSchema.index({ ingestionBatchId: 1, status: 1 });
translationSchema.index(
  { passageId: 1, language: 1, contentChecksum: 1 },
  {
    unique: true,
    partialFilterExpression: { contentChecksum: { $type: 'string', $gt: '' } },
  }
);

module.exports = mongoose.models.Translation || mongoose.model('Translation', translationSchema);
