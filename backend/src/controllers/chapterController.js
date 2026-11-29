const { Chapter } = require('../models');
const { resolveActivePublishedChapters } = require('./scriptureController');
const { successResponse, errorResponse } = require('../utils/response');

const getChaptersByScripture = async (req, res, next) => {
  try {
    const { scriptureId } = req.params;
    const { chapters } = await resolveActivePublishedChapters(scriptureId, req.query.editionId);
    return successResponse(res, { chapters }, 'Chapters retrieved.');
  } catch (error) {
    next(error);
  }
};

const getChapterById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const chapter = await Chapter.findById(id).populate('scriptureId', 'title transliteratedTitle sanskritTitle slug');

    if (!chapter) {
      return errorResponse(res, 'Chapter not found.', 404, 'CHAPTER_NOT_FOUND');
    }

    return successResponse(res, { chapter }, 'Chapter details retrieved.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getChaptersByScripture,
  getChapterById,
};
