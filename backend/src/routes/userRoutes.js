const express = require('express');
const router = express.Router();
const userInteractionController = require('../controllers/userInteractionController');
const { authenticate } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validatorMiddleware');
const {
  idParamSchema,
  bookmarkSchema,
  updateBookmarkSchema,
  bookmarkCollectionSchema,
  personalNoteSchema,
  updateNoteSchema,
  updateProgressSchema,
} = require('../validators/userInteractionValidators');

// Bookmarks
router.get('/bookmarks', authenticate, userInteractionController.getBookmarks);
router.post('/bookmarks', authenticate, validate(bookmarkSchema), userInteractionController.toggleBookmark);
router.patch('/bookmarks/:id', authenticate, validate(idParamSchema, 'params'), validate(updateBookmarkSchema), userInteractionController.updateBookmark);

// Bookmark Collections
router.get('/collections', authenticate, userInteractionController.getBookmarkCollections);
router.post('/collections', authenticate, validate(bookmarkCollectionSchema), userInteractionController.createBookmarkCollection);
router.delete('/collections/:id', authenticate, validate(idParamSchema, 'params'), userInteractionController.deleteBookmarkCollection);

// Notes
router.get('/notes', authenticate, userInteractionController.getNotes);
router.post('/notes', authenticate, validate(personalNoteSchema), userInteractionController.saveNote);
router.put('/notes/:id', authenticate, validate(idParamSchema, 'params'), validate(updateNoteSchema), userInteractionController.updateNote);
router.patch('/notes/:id', authenticate, validate(idParamSchema, 'params'), validate(updateNoteSchema), userInteractionController.updateNote);
router.delete('/notes/:id', authenticate, validate(idParamSchema, 'params'), userInteractionController.deleteNote);

// Reading Progress
router.get('/progress', authenticate, userInteractionController.getReadingProgress);
router.post('/progress', authenticate, validate(updateProgressSchema), userInteractionController.updateReadingProgress);

// Reading Plans
router.get('/reading-plans', authenticate, userInteractionController.listReadingPlans);

module.exports = router;
