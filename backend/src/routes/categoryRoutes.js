const express = require('express');
const router = express.Router();
const categoryController = require('../controllers/categoryController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const { createCategorySchema } = require('../validators/scriptureValidators');

router.get('/', categoryController.listCategories);
router.get('/:slug', categoryController.getCategoryBySlug);
router.post('/', authenticate, requireRoles('admin', 'super_admin'), validate(createCategorySchema), categoryController.createCategory);

module.exports = router;
