const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const suggestionController = require('../controllers/suggestionController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const {
  reviewIdParamSchema,
  reviewListQuerySchema,
  decideReviewSchema,
  auditLogQuerySchema,
} = require('../validators/adminValidators');
const {
  suggestionIdParamSchema,
  adminSuggestionListQuerySchema,
  updateSuggestionStatusSchema,
} = require('../validators/suggestionValidators');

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
  '/suggestions',
  validate(adminSuggestionListQuerySchema, 'query'),
  suggestionController.listAdminSuggestions
);
router.patch(
  '/suggestions/:id',
  requireRoles('admin', 'super_admin'),
  validate(suggestionIdParamSchema, 'params'),
  validate(updateSuggestionStatusSchema),
  suggestionController.updateAdminSuggestion
);
router.get(
  '/audit-logs',
  requireRoles('admin', 'super_admin'),
  validate(auditLogQuerySchema, 'query'),
  adminController.listAuditLogs
);

module.exports = router;
