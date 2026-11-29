const mongoose = require('mongoose');

const editionSchema = new mongoose.Schema(
  {
    scriptureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scripture',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    editor: {
      type: String,
      default: 'Traditional Scholarly Committee',
    },
    publisher: {
      type: String,
      default: 'Public Domain / Classical Publication',
    },
    publicationYear: {
      type: Number,
    },
    recension: {
      type: String,
      default: 'Standard Vulgate',
    },
    manuscriptBasis: {
      type: String,
      default: '',
    },
    license: {
      type: String,
      default: 'Public Domain / Scholarly Preservation',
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
    },
    sourceUrl: {
      type: String,
      default: '',
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'],
      default: 'PUBLISHED',
    },

    // ── Phase 2: Ingestion provenance ─────────────────────────────────────────
    sourceId: {
      // Link to SourceRegistry entry that supplied this edition's text
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SourceRegistry',
      default: null,
    },
    numberingConvention: {
      // Scripture verse numbering convention used for this edition
      type: String,
      enum: ['700', '701', 'canonical', 'VR_VULGATE', 'VR_BORI', 'MB_VULGATE', 'MB_BORI', 'STANDARD', 'UNKNOWN'],
      default: 'UNKNOWN',
    },
    ingestionBatchId: {
      // The batch that created this edition record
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
  },
  {
    timestamps: true,
  }
);

editionSchema.index({ scriptureId: 1, status: 1 });
editionSchema.index({ scriptureId: 1, isDefault: 1 });

module.exports = mongoose.models.Edition || mongoose.model('Edition', editionSchema);
