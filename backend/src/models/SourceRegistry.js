/**
 * SourceRegistry — Phase 2 Bhagavad Gita Ingestion
 *
 * Tracks every external source that may feed ingestion batches.
 * No ingestion batch may reference a source whose ingestionAllowed === false.
 *
 * Supports Wikisource, GRETIL, Heritage IIT Kanpur, Sanskrit Documents,
 * authorized publisher editions, public-domain scans, and commissioned works.
 */
const mongoose = require('mongoose');

const sourceRegistrySchema = new mongoose.Schema(
  {
    sourceKey: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    sourceTitle: {
      type: String,
      required: true,
      trim: true,
    },
    sourceType: {
      type: String,
      enum: [
        'WIKISOURCE',
        'GRETIL',
        'IITK_HERITAGE',
        'SANSKRIT_DOCUMENTS',
        'AUTHORIZED_PUBLISHER',
        'COMMISSIONED',
        'PUBLIC_DOMAIN_SCAN',
        'PRINTED_EDITION',
        'DIGITAL_TRANSCRIPTION',
        'MANUSCRIPT',
        'UNKNOWN',
      ],
      default: 'PRINTED_EDITION',
    },

    // Publication metadata
    editor: { type: String, default: '' },
    publisher: { type: String, default: '' },
    publicationYear: { type: Number, default: null },
    printedEditionReference: { type: String, default: '' },

    // Digital provenance
    sourceUrl: { type: String, default: '' },
    digitalTranscriber: { type: String, default: '' },
    sourceRevision: { type: String, default: '' },

    // License & rights
    license: { type: String, default: '' },
    spdxLicenseId: { type: String, default: 'NONE' },
    copyrightStatus: {
      type: String,
      enum: [
        'PUBLIC_DOMAIN',
        'OPEN_LICENSE',
        'PERMISSION_GRANTED',
        'NON_COMMERCIAL',
        'RESTRICTED',
        'COPYRIGHTED',
      ],
      default: 'RESTRICTED',
    },
    commercialUseAllowed: {
      type: Boolean,
      required: true,
      default: false,
    },
    attributionRequired: {
      type: Boolean,
      default: true,
    },
    shareAlikeRequired: {
      type: Boolean,
      default: false,
    },
    permissionDocumentRef: { type: String, default: '' },

    // Gate control
    verificationStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'CONDITIONAL'],
      default: 'PENDING',
    },
    ingestionAllowed: {
      type: Boolean,
      default: false,
    },
    restrictionNotes: { type: String, default: '' },
    auditReason: { type: String, default: '' },
    requiredAttributionText: { type: String, default: '' },

    // Verification & Registration audit
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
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
  },
  {
    timestamps: true,
  }
);

sourceRegistrySchema.index({ sourceKey: 1 }, { unique: true });
sourceRegistrySchema.index({ ingestionAllowed: 1, verificationStatus: 1 });

module.exports = mongoose.models.SourceRegistry || mongoose.model('SourceRegistry', sourceRegistrySchema);
