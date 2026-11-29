const express = require('express');
const router = express.Router();
const passageController = require('../controllers/passageController');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const { createPassageSchema, updatePassageSchema } = require('../validators/passageValidators');

router.get('/chapter/:chapterId', passageController.getPassagesByChapter);
router.get('/daily/shloka', passageController.getDailyShloka);
router.get('/:id', passageController.getPassageById);
router.post('/', authenticate, requireRoles('editor', 'admin', 'super_admin'), validate(createPassageSchema), passageController.createPassage);
router.put('/:id', authenticate, requireRoles('editor', 'admin', 'super_admin'), validate(updatePassageSchema), passageController.updatePassage);

module.exports = router;
