/**
 * ingestionValidators.js — Phase 2 Bhagavad Gita Ingestion
 *
 * Zod schemas for all /admin/sources and /admin/ingestion/* endpoints.
 */
'use strict';

const { z } = require('zod');

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId format');

const createBatchSchema = z.object({
  sourceId: objectIdString,
  scriptureId: objectIdString,
  editionId: objectIdString.optional(),
  batchLabel: z.string().min(3).max(120).trim(),
  scriptureSlug: z.string().max(80).trim().optional(),
  targetSections: z.array(z.number().int().min(1).max(30)).optional(),
  targetChapters: z.array(z.number().int().min(1).max(3000)).min(1).max(3000),
  numberingConvention: z.enum(['700', '701', 'VR_VULGATE', 'VR_BORI', 'MB_VULGATE', 'MB_BORI', 'STANDARD']).default('700'),
  fileFormat: z.enum(['TXT', 'JSON', 'XML', 'TEI_XML', 'PDF_TEXT', 'PDF_OCR']),
  editionMetadata: z
    .object({
      name: z.string().min(2).max(200).trim(),
      editor: z.string().max(200).trim().optional(),
      publisher: z.string().max(200).trim().optional(),
      publicationYear: z.number().int().min(1000).max(2100).optional(),
      recension: z.string().max(100).optional(),
      manuscriptBasis: z.string().max(500).optional(),
      spdxLicenseId: z.string().max(80).optional(),
      sourceUrl: z.string().url().optional().or(z.literal('')),
    })
    .optional(),
});

const batchIdParamSchema = z.object({
  id: objectIdString,
});

const extractBatchSchema = z.object({
  ocrLanguageHint: z.enum(['sa', 'te', 'hi', 'en']).optional(),
  ocrTextOverride: z.string().max(2000000).optional(), // allows vetted pre-OCR text for OCR-assisted scanned PDFs
  ocrConfidence: z.number().min(0).max(1).optional(),
  skipOcr: z.boolean().default(false),
  autoTransliterateDrafts: z.boolean().default(true),
  isRetry: z.boolean().default(false),
});

const validateBatchSchema = z.object({
  strict: z.boolean().default(false),
});

const submitReviewSchema = z.object({
  reviewNote: z.string().max(2000).trim().default(''),
  targetChapters: z.array(z.number().int().min(1).max(3000)).optional(),
});

const rollbackSchema = z.object({
  reason: z.string().min(5).max(500).trim(),
  confirmBatchId: objectIdString,
});

const approveBatchSchema = z.object({
  confirmApprove: z.literal(true, {
    errorMap: () => ({ message: 'confirmApprove must be true to verify editorial approval.' }),
  }),
  reviewComments: z.string().min(5, 'Enter an editorial approval comment (min 5 characters).').max(2000).trim(),
  orthographyVerified: z.boolean().default(true),
  sourceVerified: z.boolean().default(true),
  consolidateGitaPrimaryEdition: z.boolean().default(true),
});

const createSourceSchema = z.object({
  sourceKey: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9_-]+$/, 'sourceKey must be lowercase alphanumeric with hyphens/underscores'),
  sourceTitle: z.string().min(5).max(300).trim(),
  sourceType: z
    .enum([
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
    ])
    .default('PRINTED_EDITION'),
  editor: z.string().max(200).trim().default(''),
  publisher: z.string().max(200).trim().default(''),
  publicationYear: z.number().int().min(1000).max(2100).nullable().optional(),
  printedEditionReference: z.string().max(500).trim().default(''),
  sourceUrl: z.string().url().optional().or(z.literal('')),
  digitalTranscriber: z.string().max(200).trim().default(''),
  sourceRevision: z.string().max(100).trim().default(''),
  license: z.string().max(200).trim().default(''),
  spdxLicenseId: z.string().max(80).trim().default('NONE'),
  copyrightStatus: z
    .enum([
      'PUBLIC_DOMAIN',
      'OPEN_LICENSE',
      'PERMISSION_GRANTED',
      'NON_COMMERCIAL',
      'RESTRICTED',
      'COPYRIGHTED',
    ])
    .default('RESTRICTED'),
  commercialUseAllowed: z.boolean(),
  attributionRequired: z.boolean().default(true),
  shareAlikeRequired: z.boolean().default(false),
  permissionDocumentRef: z.string().max(500).trim().default(''),
  verificationStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'CONDITIONAL']).default('PENDING'),
  ingestionAllowed: z.boolean().default(false),
  restrictionNotes: z.string().max(2000).trim().default(''),
  auditReason: z.string().max(2000).trim().default(''),
  requiredAttributionText: z.string().max(500).trim().default(''),
});

module.exports = {
  batchIdParamSchema,
  createBatchSchema,
  extractBatchSchema,
  validateBatchSchema,
  submitReviewSchema,
  rollbackSchema,
  approveBatchSchema,
  createSourceSchema,
};
