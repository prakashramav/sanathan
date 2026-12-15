const { ScriptureCategory, Scripture } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');
const { buildCatalogCacheKey, bumpCatalogVersion, cacheAside } = require('../services/cacheService');

const listCategories = async (req, res, next) => {
  try {
    const cacheKey = await buildCatalogCacheKey('categories:active');
    const categories = await cacheAside(cacheKey, 300, async () =>
      ScriptureCategory.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).lean()
    );
    res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
    return successResponse(res, { categories }, 'Scripture categories retrieved.');
  } catch (error) {
    next(error);
  }
};

const getCategoryBySlug = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const cacheKey = await buildCatalogCacheKey(`category:${slug}`);
    const cached = await cacheAside(cacheKey, 300, async () => {
      const category = await ScriptureCategory.findOne({ slug, isActive: true }).lean();
      if (!category) return null;
      const scriptures = await Scripture.find({ categoryId: category._id, status: 'PUBLISHED' })
        .sort({ displayOrder: 1, title: 1 })
        .lean();
      return { category, scriptures };
    });

    if (!cached) {
      return errorResponse(res, 'Scripture category not found.', 404, 'CATEGORY_NOT_FOUND');
    }

    res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
    return successResponse(res, cached, 'Category details retrieved.');
  } catch (error) {
    next(error);
  }
};

const createCategory = async (req, res, next) => {
  try {
    const category = await ScriptureCategory.create(req.body);
    await bumpCatalogVersion();
    return successResponse(res, { category }, 'Category created successfully.', 201);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listCategories,
  getCategoryBySlug,
  createCategory,
};
