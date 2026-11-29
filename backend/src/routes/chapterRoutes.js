const express = require('express');
const router = express.Router();
const chapterController = require('../controllers/chapterController');

router.get('/scripture/:scriptureId', chapterController.getChaptersByScripture);
router.get('/:id', chapterController.getChapterById);

module.exports = router;
