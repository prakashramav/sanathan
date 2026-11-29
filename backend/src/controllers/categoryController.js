const { ScriptureCategory, Scripture } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const listCategories = async (req, res, next) => {
  try {
    const categories = await ScriptureCategory.find({ isActive: true }).sort({ displayOrder: 1, name: 1 });
    return successResponse(res, { categories }, 'Scripture categories retrieved.');
  } catch (error) {
    next(error);
  }
};

const getCategoryBySlug = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const category = await ScriptureCategory.findOne({ slug, isActive: true });

    if (!category) {
      return errorResponse(res, 'Scripture category not found.', 404, 'CATEGORY_NOT_FOUND');
    }

    const scriptures = await Scripture.find({ categoryId: category._id, status: 'PUBLISHED' }).sort({ displayOrder: 1, title: 1 });

    return successResponse(res, { category, scriptures }, 'Category details retrieved.');
  } catch (error) {
    next(error);
  }
};

const createCategory = async (req, res, next) => {
  try {
    const category = await ScriptureCategory.create(req.body);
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
