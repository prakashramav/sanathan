const express = require('express');
const router = express.Router();
const suggestionController = require('../controllers/suggestionController');
const { authenticate, optionalAuthenticate } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const { createSuggestionSchema } = require('../validators/suggestionValidators');

router.post('/', optionalAuthenticate, validate(createSuggestionSchema), suggestionController.createSuggestion);
router.get('/mine', authenticate, suggestionController.listMySuggestions);

module.exports = router;
