const { Scripture, Edition, Section, Chapter, Passage, Translation, Commentary } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const listScriptures = async (req, res, next) => {
  try {
    const { category, page = 1, limit = 500 } = req.query;
    const query = { status: 'PUBLISHED' };

    if (category) {
      query.categoryId = category;
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const [scriptures, total] = await Promise.all([
      Scripture.find(query)
        .populate('categoryId', 'name slug traditionalClassification')
        .sort({ displayOrder: 1, title: 1 })
        .skip(skip)
        .limit(parseInt(limit, 10)),
      Scripture.countDocuments(query),
    ]);

    return successResponse(
      res,
      { scriptures },
      'Scriptures retrieved successfully.',
      200,
      {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total,
        totalPages: Math.ceil(total / limit),
      }
    );
  } catch (error) {
    next(error);
  }
};

const getFeaturedScriptures = async (req, res, next) => {
  try {
    const featured = await Scripture.find({ status: 'PUBLISHED', isFeatured: true })
      .populate('categoryId', 'name slug')
      .sort({ displayOrder: 1 })
      .limit(6);

    return successResponse(res, { scriptures: featured }, 'Featured scriptures retrieved.');
  } catch (error) {
    next(error);
  }
};

async function resolveActivePublishedChapters(scriptureId, requestedEditionId = null) {
  const [publishedEditions, unpublishedEditionIds] = await Promise.all([
    Edition.find({ scriptureId, status: 'PUBLISHED' }).sort({ isDefault: -1, createdAt: 1 }),
    Edition.find({ scriptureId, status: { $ne: 'PUBLISHED' } }).distinct('_id'),
  ]);

  let chapterQuery = { scriptureId };
  let chosenEdition = null;
  if (publishedEditions.length > 0) {
    chosenEdition =
      (requestedEditionId && publishedEditions.find((e) => e._id.toString() === String(requestedEditionId))) ||
      publishedEditions.find((e) => e.isDefault) ||
      publishedEditions[0];
    chapterQuery = { scriptureId, editionId: chosenEdition._id };
  } else if (unpublishedEditionIds.length > 0) {
    // Preserve unit-test fixtures that create Chapters without an Edition doc while still hiding DRAFT/ARCHIVED chapters
    chapterQuery = { scriptureId, editionId: { $nin: unpublishedEditionIds } };
  }

  const [chapters, sections] = await Promise.all([
    Chapter.find(chapterQuery).sort({ order: 1, chapterNumber: 1 }),
    chosenEdition ? Section.find({ editionId: chosenEdition._id }).sort({ order: 1, sectionNumber: 1 }) : [],
  ]);
  return { editions: publishedEditions, sections, chapters };
}

const getScriptureBySlug = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const scripture = await Scripture.findOne({ slug, status: 'PUBLISHED' }).populate('categoryId');

    if (!scripture) {
      return errorResponse(res, 'Scripture not found.', 404, 'SCRIPTURE_NOT_FOUND');
    }

    const { editions, sections, chapters } = await resolveActivePublishedChapters(scripture._id, req.query.editionId);

    return successResponse(
      res,
      {
        scripture,
        editions,
        sections,
        chapters,
      },
      'Scripture details retrieved.'
    );
  } catch (error) {
    next(error);
  }
};

// Retrieve complete scripture with all chapters and all passages from start to finish
const getFullScripture = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const scripture = await Scripture.findOne({ slug, status: 'PUBLISHED' }).populate('categoryId');

    if (!scripture) {
      return errorResponse(res, 'Scripture not found.', 404, 'SCRIPTURE_NOT_FOUND');
    }

    const { editions, sections, chapters } = await resolveActivePublishedChapters(scripture._id, req.query.editionId);
    const chapterIds = chapters.map(c => c._id);

    const passages = await Passage.find({ chapterId: { $in: chapterIds }, status: 'PUBLISHED' })
      .populate('editionId', 'name editor publisher publicationYear copyrightStatus spdxLicenseId license verificationStatus')
      .sort({ chapterId: 1, passageNumber: 1 });
    const passageIds = passages.map(p => p._id);

    const [translations, commentaries] = await Promise.all([
      Translation.find({ passageId: { $in: passageIds }, status: 'PUBLISHED' }),
      slug === 'vyasa-mahabharata'
        ? Promise.resolve([])
        : Commentary.find({ passageId: { $in: passageIds }, status: 'PUBLISHED' }),
    ]);

    const translationsMap = {};
    translations.forEach(t => {
      if (!translationsMap[t.passageId]) translationsMap[t.passageId] = [];
      translationsMap[t.passageId].push(t);
    });

    const commentariesMap = {};
    commentaries.forEach(c => {
      if (!commentariesMap[c.passageId]) commentariesMap[c.passageId] = [];
      commentariesMap[c.passageId].push(c);
    });

    // Structure book sequentially from starting to ending
    const bookTree = chapters.map(ch => {
      const chPassages = passages
        .filter(p => p.chapterId.toString() === ch._id.toString())
        .map(p => {
          const pObj = p.toObject();
          pObj.translations = translationsMap[p._id] || [];
          pObj.commentaries = commentariesMap[p._id] || [];
          return pObj;
        });

      return {
        ...ch.toObject(),
        passages: chPassages,
      };
    });

    return successResponse(
      res,
      {
        scripture,
        editions,
        sections,
        totalChapters: chapters.length,
        totalPassages: passages.length,
        chapters: bookTree,
      },
      `Complete text of ${scripture.title} from starting to ending retrieved.`
    );
  } catch (error) {
    next(error);
  }
};

const createScripture = async (req, res, next) => {
  try {
    const scripture = await Scripture.create(req.body);
    return successResponse(res, { scripture }, 'Scripture created successfully.', 201);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listScriptures,
  getFeaturedScriptures,
  getScriptureBySlug,
  getFullScripture,
  createScripture,
  resolveActivePublishedChapters,
};
