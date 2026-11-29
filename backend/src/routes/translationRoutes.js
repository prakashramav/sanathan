const express = require('express');
const router = express.Router();
const translationController = require('../controllers/translationController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const { createTranslationSchema } = require('../validators/translationValidators');

router.get('/passage/:passageId', translationController.getTranslationsByPassage);
router.post('/', authenticate, requireRoles('translator', 'reviewer', 'editor', 'admin', 'super_admin'), validate(createTranslationSchema), translationController.createTranslation);

module.exports = router;
