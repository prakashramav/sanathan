const express = require('express');
const router = express.Router();
const searchController = require('../controllers/searchController');
const { searchLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validatorMiddleware');
const { searchQuerySchema, suggestionsQuerySchema } = require('../validators/searchValidators');

router.get('/', searchLimiter, validate(searchQuerySchema, 'query'), searchController.search);
router.get('/suggestions', searchLimiter, validate(suggestionsQuerySchema, 'query'), searchController.getSuggestions);

module.exports = router;
