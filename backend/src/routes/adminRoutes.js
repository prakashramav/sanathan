const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const {
  reviewIdParamSchema,
  reviewListQuerySchema,
  decideReviewSchema,
  auditLogQuerySchema,
} = require('../validators/adminValidators');

router.use(authenticate);
router.use(requireRoles('reviewer', 'editor', 'admin', 'super_admin'));

router.get('/analytics', adminController.getAdminAnalytics);
router.get('/reviews', validate(reviewListQuerySchema, 'query'), adminController.listPendingReviews);
router.post(
  '/reviews/:reviewId/decide',
  validate(reviewIdParamSchema, 'params'),
  validate(decideReviewSchema),
  adminController.decideReview
);
router.get(
  '/audit-logs',
  requireRoles('admin', 'super_admin'),
  validate(auditLogQuerySchema, 'query'),
  adminController.listAuditLogs
);

module.exports = router;
