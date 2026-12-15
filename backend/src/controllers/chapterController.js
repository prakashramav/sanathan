const { Chapter } = require('../models');
const { resolveActivePublishedChapters } = require('./scriptureController');
const { successResponse, errorResponse } = require('../utils/response');
const { buildCatalogCacheKey, cacheAside } = require('../services/cacheService');

const getChaptersByScripture = async (req, res, next) => {
  try {
    const { scriptureId } = req.params;
    const editionKey = req.query.editionId || 'default';
    const cacheKey = await buildCatalogCacheKey(`chapters:${scriptureId}:${editionKey}`);
    const chapters = await cacheAside(cacheKey, 180, async () => {
      const resolved = await resolveActivePublishedChapters(scriptureId, req.query.editionId);
      return resolved.chapters;
    });
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return successResponse(res, { chapters }, 'Chapters retrieved.');
  } catch (error) {
    next(error);
  }
};

const getChapterById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const cacheKey = await buildCatalogCacheKey(`chapter:${id}`);
    const chapter = await cacheAside(cacheKey, 180, async () =>
      Chapter.findById(id).populate('scriptureId', 'title transliteratedTitle sanskritTitle slug').lean()
    );

    if (!chapter) {
      return errorResponse(res, 'Chapter not found.', 404, 'CHAPTER_NOT_FOUND');
    }

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return successResponse(res, { chapter }, 'Chapter details retrieved.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getChaptersByScripture,
  getChapterById,
};
