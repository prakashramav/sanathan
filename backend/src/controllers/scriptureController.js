const { Scripture, Edition, Section, Chapter, Passage, Translation, Commentary } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');
const { buildCatalogCacheKey, bumpCatalogVersion, cacheAside } = require('../services/cacheService');

const MAX_FULL_SCRIPTURE_PASSAGES = 5000;

const listScriptures = async (req, res, next) => {
  try {
    const category = req.query.category || '';
    const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 500));
    const skip = (pageNum - 1) * limitNum;

    const cacheKey = await buildCatalogCacheKey(`scriptures:list:${category || 'all'}:p${pageNum}:l${limitNum}`);
    const payload = await cacheAside(cacheKey, 180, async () => {
      const query = { status: 'PUBLISHED' };
      if (category) {
        query.categoryId = category;
      }

      const [scriptures, total] = await Promise.all([
        Scripture.find(query)
          .populate('categoryId', 'name slug traditionalClassification')
          .sort({ displayOrder: 1, title: 1 })
          .skip(skip)
          .limit(limitNum)
          .lean(),
        Scripture.countDocuments(query),
      ]);

      return { scriptures, total };
    });

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return successResponse(
      res,
      { scriptures: payload.scriptures },
      'Scriptures retrieved successfully.',
      200,
      {
        page: pageNum,
        limit: limitNum,
        total: payload.total,
        totalPages: Math.ceil(payload.total / limitNum),
      }
    );
  } catch (error) {
    next(error);
  }
};

const getFeaturedScriptures = async (req, res, next) => {
  try {
    const cacheKey = await buildCatalogCacheKey('scriptures:featured');
    const featured = await cacheAside(cacheKey, 300, async () =>
      Scripture.find({ status: 'PUBLISHED', isFeatured: true })
        .populate('categoryId', 'name slug')
        .sort({ displayOrder: 1 })
        .limit(6)
        .lean()
    );

    res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
    return successResponse(res, { scriptures: featured }, 'Featured scriptures retrieved.');
  } catch (error) {
    next(error);
  }
};

async function resolveActivePublishedChapters(scriptureId, requestedEditionId = null) {
  const [publishedEditions, unpublishedEditionIds] = await Promise.all([
    Edition.find({ scriptureId, status: 'PUBLISHED' }).sort({ isDefault: -1, createdAt: 1 }).lean(),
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
    Chapter.find(chapterQuery).sort({ order: 1, chapterNumber: 1 }).lean(),
    chosenEdition ? Section.find({ editionId: chosenEdition._id }).sort({ order: 1, sectionNumber: 1 }).lean() : [],
  ]);
  return { editions: publishedEditions, sections, chapters };
}

const getScriptureBySlug = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const editionKey = req.query.editionId || 'default';
    const cacheKey = await buildCatalogCacheKey(`scripture:slug:${slug}:ed:${editionKey}`);
    const payload = await cacheAside(cacheKey, 180, async () => {
      const scripture = await Scripture.findOne({ slug, status: 'PUBLISHED' }).populate('categoryId').lean();
      if (!scripture) return null;
      const { editions, sections, chapters } = await resolveActivePublishedChapters(scripture._id, req.query.editionId);
      return { scripture, editions, sections, chapters };
    });

    if (!payload) {
      return errorResponse(res, 'Scripture not found.', 404, 'SCRIPTURE_NOT_FOUND');
    }

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return successResponse(res, payload, 'Scripture details retrieved.');
  } catch (error) {
    next(error);
  }
};

// Retrieve complete scripture with bounded memory safety (O(P + C) grouping)
const getFullScripture = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const scripture = await Scripture.findOne({ slug, status: 'PUBLISHED' }).populate('categoryId').lean();

    if (!scripture) {
      return errorResponse(res, 'Scripture not found.', 404, 'SCRIPTURE_NOT_FOUND');
    }

    const { editions, sections, chapters } = await resolveActivePublishedChapters(scripture._id, req.query.editionId);
    const chapterIds = chapters.map((c) => c._id);

    const passages = await Passage.find({ chapterId: { $in: chapterIds }, status: 'PUBLISHED' })
      .populate('editionId', 'name editor publisher publicationYear copyrightStatus spdxLicenseId license verificationStatus')
      .sort({ chapterId: 1, passageNumber: 1 })
      .limit(MAX_FULL_SCRIPTURE_PASSAGES)
      .lean();
    const passageIds = passages.map((p) => p._id);

    const [translations, commentaries] = await Promise.all([
      Translation.find({ passageId: { $in: passageIds }, status: 'PUBLISHED' }).lean(),
      slug === 'vyasa-mahabharata'
        ? Promise.resolve([])
        : Commentary.find({ passageId: { $in: passageIds }, status: 'PUBLISHED' }).lean(),
    ]);

    const translationsMap = new Map();
    for (const t of translations) {
      const key = String(t.passageId);
      if (!translationsMap.has(key)) translationsMap.set(key, []);
      translationsMap.get(key).push(t);
    }

    const commentariesMap = new Map();
    for (const c of commentaries) {
      const key = String(c.passageId);
      if (!commentariesMap.has(key)) commentariesMap.set(key, []);
      commentariesMap.get(key).push(c);
    }

    const passagesByChapter = new Map();
    for (const p of passages) {
      const chKey = String(p.chapterId);
      if (!passagesByChapter.has(chKey)) passagesByChapter.set(chKey, []);
      passagesByChapter.get(chKey).push({
        ...p,
        translations: translationsMap.get(String(p._id)) || [],
        commentaries: commentariesMap.get(String(p._id)) || [],
      });
    }

    const bookTree = chapters.map((ch) => ({
      ...ch,
      passages: passagesByChapter.get(String(ch._id)) || [],
    }));

    return successResponse(
      res,
      {
        scripture,
        editions,
        sections,
        totalChapters: chapters.length,
        totalPassages: passages.length,
        truncated: passages.length >= MAX_FULL_SCRIPTURE_PASSAGES,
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
    await bumpCatalogVersion();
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
