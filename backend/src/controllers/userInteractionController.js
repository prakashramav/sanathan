const { Bookmark, BookmarkCollection, PersonalNote, ReadingProgress, ReadingPlan, Passage, User, Scripture } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const PASSAGE_POPULATE = {
  path: 'passageId',
  select: 'passageNumber displayReference sanskritText transliteration scriptureId chapterId',
  populate: [
    { path: 'scriptureId', select: 'title transliteratedTitle slug' },
    { path: 'chapterId', select: 'chapterNumber title' },
  ],
};

const COLLECTION_SELECT = 'name description color';

async function ensureUserCollectionExists(userId, collectionId) {
  if (!collectionId) return null;
  return BookmarkCollection.findOne({ _id: collectionId, userId }).select('_id');
}

// Bookmarks
const getBookmarks = async (req, res, next) => {
  try {
    const query = { userId: req.user._id };
    if (req.query.collectionId === 'none') {
      query.collectionId = null;
    } else if (req.query.collectionId && /^[a-f\d]{24}$/i.test(String(req.query.collectionId))) {
      query.collectionId = req.query.collectionId;
    }

    const bookmarks = await Bookmark.find(query)
      .populate(PASSAGE_POPULATE)
      .populate('collectionId', COLLECTION_SELECT)
      .sort({ createdAt: -1 });

    return successResponse(res, { bookmarks }, 'Bookmarks retrieved.');
  } catch (error) {
    next(error);
  }
};

const toggleBookmark = async (req, res, next) => {
  try {
    const { passageId, collectionId, label, colorTag } = req.body;
    const existing = await Bookmark.findOne({ userId: req.user._id, passageId });

    if (existing) {
      await Bookmark.findByIdAndDelete(existing._id);
      return successResponse(res, { bookmarked: false, removedBookmarkId: existing._id }, 'Bookmark removed.');
    }

    const passageExists = await Passage.exists({ _id: passageId });
    if (!passageExists) {
      return errorResponse(res, 'Referenced passage was not found.', 404, 'PASSAGE_NOT_FOUND');
    }

    if (collectionId) {
      const ownedCollection = await ensureUserCollectionExists(req.user._id, collectionId);
      if (!ownedCollection) {
        return errorResponse(res, 'Bookmark collection not found.', 404, 'COLLECTION_NOT_FOUND');
      }
    }

    const created = await Bookmark.create({
      userId: req.user._id,
      passageId,
      collectionId: collectionId || null,
      label: label || 'Sacred Verse',
      colorTag: colorTag || '#d97706',
    });

    const bookmark = await Bookmark.findById(created._id)
      .populate(PASSAGE_POPULATE)
      .populate('collectionId', COLLECTION_SELECT);

    return successResponse(res, { bookmarked: true, bookmark }, 'Verse bookmarked.', 201);
  } catch (error) {
    next(error);
  }
};

const updateBookmark = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { collectionId, label, colorTag } = req.body;

    if (collectionId) {
      const ownedCollection = await ensureUserCollectionExists(req.user._id, collectionId);
      if (!ownedCollection) {
        return errorResponse(res, 'Bookmark collection not found.', 404, 'COLLECTION_NOT_FOUND');
      }
    }

    const updates = {};
    if (collectionId !== undefined) updates.collectionId = collectionId;
    if (label !== undefined) updates.label = label;
    if (colorTag !== undefined) updates.colorTag = colorTag;

    const bookmark = await Bookmark.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      updates,
      { new: true, runValidators: true }
    )
      .populate(PASSAGE_POPULATE)
      .populate('collectionId', COLLECTION_SELECT);

    if (!bookmark) {
      return errorResponse(res, 'Bookmark not found.', 404, 'BOOKMARK_NOT_FOUND');
    }

    return successResponse(res, { bookmark }, 'Bookmark updated.');
  } catch (error) {
    next(error);
  }
};

// Bookmark Collections
const getBookmarkCollections = async (req, res, next) => {
  try {
    const collections = await BookmarkCollection.find({ userId: req.user._id }).sort({ name: 1 });
    return successResponse(res, { collections }, 'Bookmark collections retrieved.');
  } catch (error) {
    next(error);
  }
};

const createBookmarkCollection = async (req, res, next) => {
  try {
    const { name, description, color } = req.body;
    const existing = await BookmarkCollection.findOne({ userId: req.user._id, name });
    if (existing) {
      return errorResponse(res, 'A collection with this name already exists.', 409, 'COLLECTION_EXISTS');
    }

    const collection = await BookmarkCollection.create({
      userId: req.user._id,
      name,
      description: description || '',
      color: color || '#8B1E24',
    });

    return successResponse(res, { collection }, 'Bookmark collection created.', 201);
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(res, 'A collection with this name already exists.', 409, 'COLLECTION_EXISTS');
    }
    next(error);
  }
};

const deleteBookmarkCollection = async (req, res, next) => {
  try {
    const { id } = req.params;
    const deleted = await BookmarkCollection.findOneAndDelete({ _id: id, userId: req.user._id });

    if (!deleted) {
      return errorResponse(res, 'Bookmark collection not found.', 404, 'COLLECTION_NOT_FOUND');
    }

    await Bookmark.updateMany(
      { userId: req.user._id, collectionId: id },
      { $set: { collectionId: null } }
    );

    return successResponse(res, { deletedId: id }, 'Bookmark collection deleted.');
  } catch (error) {
    next(error);
  }
};

// Personal Notes
const getNotes = async (req, res, next) => {
  try {
    const notes = await PersonalNote.find({ userId: req.user._id })
      .populate(PASSAGE_POPULATE)
      .sort({ updatedAt: -1 });

    return successResponse(res, { notes }, 'Personal notes retrieved.');
  } catch (error) {
    next(error);
  }
};

const saveNote = async (req, res, next) => {
  try {
    const { passageId, noteText, isPrivate, tags } = req.body;

    const passageExists = await Passage.exists({ _id: passageId });
    if (!passageExists) {
      return errorResponse(res, 'Referenced passage was not found.', 404, 'PASSAGE_NOT_FOUND');
    }

    const note = await PersonalNote.findOneAndUpdate(
      { userId: req.user._id, passageId },
      { noteText, isPrivate: isPrivate ?? true, tags: tags || [] },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    ).populate(PASSAGE_POPULATE);

    return successResponse(res, { note }, 'Personal note saved.');
  } catch (error) {
    next(error);
  }
};

const updateNote = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { noteText, isPrivate, tags } = req.body;

    const updates = {};
    if (noteText !== undefined) updates.noteText = noteText;
    if (isPrivate !== undefined) updates.isPrivate = isPrivate;
    if (tags !== undefined) updates.tags = tags;

    const note = await PersonalNote.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      updates,
      { new: true, runValidators: true }
    ).populate(PASSAGE_POPULATE);

    if (!note) {
      return errorResponse(res, 'Personal note not found.', 404, 'NOTE_NOT_FOUND');
    }

    return successResponse(res, { note }, 'Personal note updated.');
  } catch (error) {
    next(error);
  }
};

const deleteNote = async (req, res, next) => {
  try {
    const { id } = req.params;
    const deleted = await PersonalNote.findOneAndDelete({ _id: id, userId: req.user._id });
    if (!deleted) {
      return errorResponse(res, 'Personal note not found.', 404, 'NOTE_NOT_FOUND');
    }
    return successResponse(res, { deletedId: id }, 'Note deleted.');
  } catch (error) {
    next(error);
  }
};

// Reading Progress & Streak
const getReadingProgress = async (req, res, next) => {
  try {
    const progressList = await ReadingProgress.find({ userId: req.user._id })
      .populate('scriptureId', 'title transliteratedTitle slug coverImageUrl totalChapters')
      .populate('lastChapterId', 'chapterNumber title')
      .populate('lastPassageId', 'passageNumber displayReference')
      .sort({ lastReadAt: -1 });

    const user = await User.findById(req.user._id).select('readingStreak');
    const streak = user?.readingStreak || {
      currentStreak: 0,
      longestStreak: 0,
      lastActiveDate: null,
    };

    return successResponse(res, { progress: progressList, streak }, 'Reading progress retrieved.');
  } catch (error) {
    next(error);
  }
};

const updateReadingProgress = async (req, res, next) => {
  try {
    const {
      scriptureId,
      chapterId,
      passageId,
      passageIds,
      completed = true,
      markChapterComplete,
      percentCompleted,
    } = req.body;

    const targetPassageIds = Array.from(
      new Set([...(Array.isArray(passageIds) ? passageIds : []), ...(passageId ? [passageId] : [])].filter(Boolean))
    );
    const lastPassage = passageId || targetPassageIds[targetPassageIds.length - 1] || null;

    let progress;
    if (completed !== false) {
      const setFields = {
        lastChapterId: chapterId,
        lastReadAt: new Date(),
      };
      if (lastPassage) {
        setFields.lastPassageId = lastPassage;
      }
      if (percentCompleted !== undefined) {
        setFields.percentCompleted = percentCompleted;
      }

      const addToSetFields = {};
      if (targetPassageIds.length > 0) {
        addToSetFields.completedPassages = { $each: targetPassageIds };
      }
      if (markChapterComplete === true) {
        addToSetFields.completedChapters = chapterId;
      }

      const updateQuery = { $set: setFields };
      if (Object.keys(addToSetFields).length > 0) {
        updateQuery.$addToSet = addToSetFields;
      }

      progress = await ReadingProgress.findOneAndUpdate(
        { userId: req.user._id, scriptureId },
        updateQuery,
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
    } else {
      const pullFields = {};
      if (targetPassageIds.length > 0) {
        pullFields.completedPassages = { $in: targetPassageIds };
      }
      if (markChapterComplete === false || (markChapterComplete === undefined && targetPassageIds.length > 0)) {
        pullFields.completedChapters = chapterId;
      }

      const updateQuery = {
        $set: {
          lastReadAt: new Date(),
          ...(percentCompleted !== undefined ? { percentCompleted } : {}),
        },
        ...(Object.keys(pullFields).length > 0 ? { $pull: pullFields } : {}),
      };

      progress = await ReadingProgress.findOneAndUpdate(
        { userId: req.user._id, scriptureId },
        updateQuery,
        { new: true }
      );
    }

    if (progress && percentCompleted === undefined) {
      const scripture = await Scripture.findById(scriptureId).select('totalPassages totalChapters');
      let computedPercent = progress.percentCompleted || 0;
      if (scripture?.totalPassages > 0) {
        computedPercent = Math.min(100, Math.round((progress.completedPassages.length / scripture.totalPassages) * 100));
      } else if (scripture?.totalChapters > 0 && Array.isArray(progress.completedChapters)) {
        computedPercent = Math.min(100, Math.round((progress.completedChapters.length / scripture.totalChapters) * 100));
      }
      if (computedPercent !== progress.percentCompleted) {
        progress.percentCompleted = computedPercent;
        await progress.save();
      }
    }

    if (progress) {
      await progress.populate([
        { path: 'scriptureId', select: 'title transliteratedTitle slug coverImageUrl totalChapters' },
        { path: 'lastChapterId', select: 'chapterNumber title' },
        { path: 'lastPassageId', select: 'passageNumber displayReference' },
      ]);
    }

    // Update daily reading streak when actively marking verses or chapters read
    const user = await User.findById(req.user._id);
    if (!user.readingStreak) {
      user.readingStreak = { currentStreak: 0, longestStreak: 0, lastActiveDate: null };
    }

    let streakUpdated = false;
    if (completed !== false) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const lastActive = user.readingStreak.lastActiveDate ? new Date(user.readingStreak.lastActiveDate) : null;
      if (lastActive) lastActive.setHours(0, 0, 0, 0);

      if (!lastActive) {
        user.readingStreak.currentStreak = 1;
        user.readingStreak.longestStreak = 1;
        user.readingStreak.lastActiveDate = new Date();
        streakUpdated = true;
      } else {
        const diffDays = Math.round((today - lastActive) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          user.readingStreak.currentStreak += 1;
          if (user.readingStreak.currentStreak > user.readingStreak.longestStreak) {
            user.readingStreak.longestStreak = user.readingStreak.currentStreak;
          }
          user.readingStreak.lastActiveDate = new Date();
          streakUpdated = true;
        } else if (diffDays > 1) {
          user.readingStreak.currentStreak = 1;
          user.readingStreak.lastActiveDate = new Date();
          streakUpdated = true;
        }
      }
    }

    if (streakUpdated) {
      await user.save();
    }

    return successResponse(res, { progress, streak: user.readingStreak }, 'Reading checkpoint updated.');
  } catch (error) {
    next(error);
  }
};

// Reading Plans
const listReadingPlans = async (req, res, next) => {
  try {
    const plans = await ReadingPlan.find({ isActive: true }).populate('scriptureId', 'title transliteratedTitle slug');
    return successResponse(res, { plans }, 'Reading plans retrieved.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getBookmarks,
  toggleBookmark,
  updateBookmark,
  getBookmarkCollections,
  createBookmarkCollection,
  deleteBookmarkCollection,
  getNotes,
  saveNote,
  updateNote,
  deleteNote,
  getReadingProgress,
  updateReadingProgress,
  listReadingPlans,
};
