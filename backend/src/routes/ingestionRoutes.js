/**
 * ingestionRoutes.js — Phase 2 Bhagavad Gita Ingestion
 *
 * Mounts under /api/v1/admin via routes/index.js.
 * Reuses authenticate + requireMinRoleLevel + validate middleware.
 */
'use strict';

const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/authMiddleware');
const { requireMinRoleLevel, requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');

const {
  batchIdParamSchema,
  createBatchSchema,
  extractBatchSchema,
  validateBatchSchema,
  submitReviewSchema,
  rollbackSchema,
  approveBatchSchema,
  createSourceSchema,
} = require('../validators/ingestionValidators');

const {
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
} = require('../controllers/ingestionController');

router.use(authenticate);

// ── Source Registry ───────────────────────────────────────────────────────────
router.get('/sources', requireMinRoleLevel('reviewer'), listSources);
router.post('/sources', requireMinRoleLevel('admin'), validate(createSourceSchema), createSource);

// ── Ingestion Batches ─────────────────────────────────────────────────────────
router.get('/ingestion/batches', requireMinRoleLevel('reviewer'), listBatches);
router.post('/ingestion/batches', requireMinRoleLevel('editor'), validate(createBatchSchema), createBatch);

router.post('/ingestion/:id/upload', requireMinRoleLevel('editor'), validate(batchIdParamSchema, 'params'), ...uploadFile);
router.post('/ingestion/:id/extract', requireMinRoleLevel('editor'), validate(batchIdParamSchema, 'params'), validate(extractBatchSchema), extractBatch);

router.get('/ingestion/:id', requireMinRoleLevel('reviewer'), validate(batchIdParamSchema, 'params'), getBatch);
router.get('/ingestion/:id/preview', requireMinRoleLevel('reviewer'), validate(batchIdParamSchema, 'params'), previewBatch);

router.post('/ingestion/:id/validate', requireMinRoleLevel('editor'), validate(batchIdParamSchema, 'params'), validate(validateBatchSchema), validateBatch);
router.post('/ingestion/:id/submit-review', requireMinRoleLevel('editor'), validate(batchIdParamSchema, 'params'), validate(submitReviewSchema), submitForReview);
router.post('/ingestion/:id/approve-batch', requireRoles('reviewer', 'admin', 'super_admin'), validate(batchIdParamSchema, 'params'), validate(approveBatchSchema), approveBatch);
router.post('/ingestion/:id/rollback', requireMinRoleLevel('editor'), validate(batchIdParamSchema, 'params'), validate(rollbackSchema), rollbackBatch);

module.exports = router;
