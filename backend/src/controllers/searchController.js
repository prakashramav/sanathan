const { Passage, Translation, Scripture } = require('../models');
const { normalizeSanskritSearch, escapeRegex } = require('../utils/sanskritNormalizer');
const { successResponse } = require('../utils/response');
const { MAX_QUERY_LENGTH } = require('../validators/searchValidators');

/**
 * Strips ASCII control characters, bounds length, and builds a literal case-insensitive RegExp
 * so user input can never introduce regex syntax errors or ReDoS backtracking.
 */
const sanitizeInputString = (raw) => {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, MAX_QUERY_LENGTH);
};

const buildSafeRegex = (literalText) => {
  if (!literalText) return null;
  return new RegExp(escapeRegex(literalText), 'i');
};

const search = async (req, res, next) => {
  try {
    const { q, lang, scriptureId, page = 1, limit = 15 } = req.query;
    const cleanQuery = sanitizeInputString(q);

    if (!cleanQuery) {
      return successResponse(
        res,
        { results: [], scriptures: [], passages: [], translations: [] },
        'Empty search query',
        200,
        { page, limit, total: 0 }
      );
    }

    const normalizedQuery = normalizeSanskritSearch(cleanQuery);
    const regexQuery = buildSafeRegex(cleanQuery);
    const normalizedRegex = buildSafeRegex(normalizedQuery);

    // 1. Search Scriptures by Title
    const scriptureMatches = await Scripture.find({
      status: 'PUBLISHED',
      $or: [
        { title: regexQuery },
        { transliteratedTitle: regexQuery },
        { sanskritTitle: regexQuery },
      ],
    }).limit(5);

    // 2. Search Passages
    const passageOr = [
      { sanskritText: regexQuery },
      { transliteration: regexQuery },
      { displayReference: regexQuery },
    ];
    if (normalizedRegex) {
      passageOr.unshift({ normalizedSearch: normalizedRegex });
    }

    const passageQuery = {
      status: 'PUBLISHED',
      $or: passageOr,
    };

    if (scriptureId) {
      passageQuery.scriptureId = scriptureId;
    }

    const skip = (page - 1) * limit;
    const [passages, passageTotal] = await Promise.all([
      Passage.find(passageQuery)
        .populate('scriptureId', 'title transliteratedTitle slug')
        .populate('chapterId', 'chapterNumber title')
        .skip(skip)
        .limit(limit),
      Passage.countDocuments(passageQuery),
    ]);

    // 3. Search Translations if query might match English, Hindi, Telugu, or Sanskrit commentary
    const translationQuery = {
      status: 'PUBLISHED',
      translatedText: regexQuery,
    };
    if (lang) {
      translationQuery.language = lang;
    }

    const translationMatches = await Translation.find(translationQuery)
      .populate({
        path: 'passageId',
        match: scriptureId ? { scriptureId, status: 'PUBLISHED' } : { status: 'PUBLISHED' },
        populate: [
          { path: 'scriptureId', select: 'title transliteratedTitle slug' },
          { path: 'chapterId', select: 'chapterNumber title' },
        ],
      })
      .limit(10);

    const filteredTranslations = translationMatches.filter(t => t.passageId !== null);

    return successResponse(
      res,
      {
        query: cleanQuery,
        scriptures: scriptureMatches,
        passages,
        translations: filteredTranslations,
      },
      'Search results retrieved.',
      200,
      {
        page,
        limit,
        total: passageTotal,
      }
    );
  } catch (error) {
    next(error);
  }
};

const getSuggestions = async (req, res, next) => {
  try {
    const cleanQuery = sanitizeInputString(req.query.q);
    if (cleanQuery.length < 2) {
      return successResponse(res, { suggestions: [] });
    }

    const regex = buildSafeRegex(cleanQuery);
    const scriptures = await Scripture.find({
      status: 'PUBLISHED',
      $or: [{ title: regex }, { transliteratedTitle: regex }],
    })
      .select('title transliteratedTitle slug')
      .limit(5);

    const suggestions = scriptures.map(s => ({
      type: 'scripture',
      label: `${s.title} (${s.transliteratedTitle})`,
      slug: s.slug,
    }));

    return successResponse(res, { suggestions });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  search,
  getSuggestions,
};
