const express = require('express');
const router = express.Router();
const scriptureController = require('../controllers/scriptureController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const { createScriptureSchema } = require('../validators/scriptureValidators');

router.get('/', scriptureController.listScriptures);
router.get('/featured', scriptureController.getFeaturedScriptures);
router.get('/:slug', scriptureController.getScriptureBySlug);
router.get('/:slug/full', scriptureController.getFullScripture);
router.post('/', authenticate, requireRoles('editor', 'admin', 'super_admin'), validate(createScriptureSchema), scriptureController.createScripture);

module.exports = router;
