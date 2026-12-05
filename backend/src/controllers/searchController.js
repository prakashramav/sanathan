const { Passage, Translation, Scripture, Chapter } = require('../models');
const { normalizeSanskritSearch, escapeRegex } = require('../utils/sanskritNormalizer');
const { successResponse } = require('../utils/response');
const { MAX_QUERY_LENGTH } = require('../validators/searchValidators');

const SMALL_CORPUS_THRESHOLD = 10000;
const SEARCH_QUERY_MAX_TIME_MS = 2500;

/**
 * Strips ASCII control characters, bounds length, and builds a literal case-insensitive RegExp
 * so user input can never introduce regex syntax errors or ReDoS backtracking.
 */
const sanitizeInputString = (raw) => {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, MAX_QUERY_LENGTH);
};

const hasSearchableCharacters = (text) => /[\p{L}\p{N}]/u.test(text || '');

const buildSafeRegex = (literalText) => {
  if (!literalText) return null;
  return new RegExp(escapeRegex(literalText), 'i');
};

const buildUpperPrefixRegex = (literalText) => {
  if (!literalText) return null;
  return new RegExp(`^${escapeRegex(literalText.toUpperCase())}`);
};

const looksLikeVerseReference = (text) => /\d/.test(text || '');

const isMissingTextIndexError = (err) =>
  err && (err.code === 27 || /text index required/i.test(String(err.message || '')));

const isTransientSearchLimitError = (err) =>
  isMissingTextIndexError(err) || (err && err.code === 50);

const rankScripturesByMatch = (scriptures, lowerQuery) => {
  const wordStartRegex = new RegExp(`(?:^|\\s|-)${escapeRegex(lowerQuery)}`, 'i');
  const getTier = (s) => {
    const title = (s.title || '').toLowerCase();
    const slug = (s.slug || '').toLowerCase();
    if (title === lowerQuery || slug === lowerQuery) return 0;
    if (title.startsWith(lowerQuery) || slug.startsWith(lowerQuery)) return 1;
    if (wordStartRegex.test(title) || wordStartRegex.test(s.transliteratedTitle || '')) return 2;
    return 3;
  };
  return [...scriptures].sort((a, b) => {
    const tierDiff = getTier(a) - getTier(b);
    if (tierDiff !== 0) return tierDiff;
    return (b.totalPassages || 0) - (a.totalPassages || 0);
  });
};

const search = async (req, res, next) => {
  try {
    const { q, lang, scriptureId, page = 1, limit = 15 } = req.query;
    const cleanQuery = sanitizeInputString(q);

    if (!cleanQuery || !hasSearchableCharacters(cleanQuery)) {
      return successResponse(
        res,
        { query: cleanQuery, results: [], scriptures: [], chapters: [], passages: [], translations: [] },
        cleanQuery ? 'No searchable characters in query' : 'Empty search query',
        200,
        { page, limit, total: 0 }
      );
    }

    const normalizedQuery = normalizeSanskritSearch(cleanQuery);
    const textSearchTerm = normalizedQuery || cleanQuery;
    const regexQuery = buildSafeRegex(cleanQuery);
    const normalizedRegex = buildSafeRegex(normalizedQuery);
    const isRefQuery = looksLikeVerseReference(cleanQuery);
    const refPrefixRegex = isRefQuery ? buildUpperPrefixRegex(cleanQuery) : null;
    const isCanonicalFormat = isRefQuery && /^[a-z]{2,5}\.\d/i.test(cleanQuery);
    const skip = (page - 1) * limit;

    // Estimate corpus scale in <1ms so unit-test / small DBs get full compound-substring fallback
    // while multi-million-document collections strictly stay on indexed queries.
    const [approxPassages, approxTranslations] = await Promise.all([
      Passage.estimatedDocumentCount(),
      Translation.estimatedDocumentCount(),
    ]);
    const isSmallPassageCorpus = approxPassages <= SMALL_CORPUS_THRESHOLD;
    const isSmallTranslationCorpus = approxTranslations <= SMALL_CORPUS_THRESHOLD;

    // 1. Search Scriptures (small catalog ~334 books, executes in a few milliseconds)
    const scripturePromise = scriptureId
      ? Promise.resolve([])
      : Scripture.find({
          status: 'PUBLISHED',
          $or: [
            { title: regexQuery },
            { transliteratedTitle: regexQuery },
            { sanskritTitle: regexQuery },
            { slug: regexQuery },
            { traditionalAuthor: regexQuery },
          ],
        })
          .select('title transliteratedTitle sanskritTitle slug traditionalAuthor totalChapters totalPassages description')
          .limit(30)
          .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
          .lean();

    // 2. Search Chapters cleanly via text index (with small-corpus / missing-index fallback)
    const chapterFilter = scriptureId ? { scriptureId } : {};
    const chapterPromise = Chapter.find(
      { ...chapterFilter, $text: { $search: cleanQuery } },
      { score: { $meta: 'textScore' } }
    )
      .sort({ score: { $meta: 'textScore' }, chapterNumber: 1 })
      .populate('scriptureId', 'title transliteratedTitle slug')
      .select('scriptureId chapterNumber title transliteratedTitle sanskritTitle passageCount')
      .limit(6)
      .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
      .lean()
      .catch((err) => {
        if (!isTransientSearchLimitError(err)) throw err;
        return Chapter.find({
          ...chapterFilter,
          $or: [
            { title: regexQuery },
            { transliteratedTitle: regexQuery },
            { sanskritTitle: regexQuery },
          ],
        })
          .populate('scriptureId', 'title transliteratedTitle slug')
          .select('scriptureId chapterNumber title transliteratedTitle sanskritTitle passageCount')
          .limit(6)
          .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
          .lean()
          .catch(() => []);
      });

    // 3. Indexed Passage Search: B-tree prefix reference lookup + $text normalizedSearch lookup
    const basePassageFilter = { status: 'PUBLISHED' };
    if (scriptureId) {
      basePassageFilter.scriptureId = scriptureId;
    }

    const prefixPromise =
      page === 1 && refPrefixRegex
        ? Passage.find({
            ...basePassageFilter,
            ...(isCanonicalFormat
              ? { canonicalVerseId: refPrefixRegex }
              : { displayReference: refPrefixRegex }),
          })
            .populate('scriptureId', 'title transliteratedTitle slug')
            .populate('chapterId', 'chapterNumber title')
            .limit(Math.min(limit, 8))
            .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
            .lean()
            .catch((err) => {
              if (!isTransientSearchLimitError(err)) throw err;
              return [];
            })
        : Promise.resolve([]);

    const textPassageFilter = {
      ...basePassageFilter,
      $text: { $search: textSearchTerm },
    };

    const textPassagesPromise = isRefQuery
      ? Promise.resolve([])
      : Passage.find(textPassageFilter, {
          score: { $meta: 'textScore' },
        })
          .sort({ score: { $meta: 'textScore' }, passageNumber: 1 })
          .populate('scriptureId', 'title transliteratedTitle slug')
          .populate('chapterId', 'chapterNumber title')
          .skip(skip)
          .limit(limit)
          .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
          .lean()
          .catch((err) => {
            if (!isTransientSearchLimitError(err)) throw err;
            return [];
          });

    const textCountPromise = isRefQuery
      ? Promise.resolve(0)
      : Passage.countDocuments(textPassageFilter)
          .maxTimeMS(1500)
          .catch(() => 0);

    // 4. Indexed Translation Search (with safe fallback on small corpora or missing text index)
    const baseTranslationFilter = { status: 'PUBLISHED' };
    if (lang) {
      baseTranslationFilter.language = lang;
    }

    const translationMatchPopulates = {
      path: 'passageId',
      match: scriptureId ? { scriptureId, status: 'PUBLISHED' } : { status: 'PUBLISHED' },
      populate: [
        { path: 'scriptureId', select: 'title transliteratedTitle slug' },
        { path: 'chapterId', select: 'chapterNumber title' },
      ],
    };

    const translationTextPromise = isRefQuery
      ? Promise.resolve([])
      : Translation.find(
          { ...baseTranslationFilter, $text: { $search: cleanQuery } },
          { score: { $meta: 'textScore' } }
        )
          .sort({ score: { $meta: 'textScore' } })
          .populate(translationMatchPopulates)
          .limit(12)
          .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
          .lean()
          .catch(async (err) => {
            if (!isTransientSearchLimitError(err)) throw err;
            if (!isSmallTranslationCorpus) return [];
            return Translation.find({ ...baseTranslationFilter, translatedText: regexQuery })
              .populate(translationMatchPopulates)
              .limit(10)
              .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
              .lean();
          });

    const [
      rawScriptures,
      chapters,
      prefixPassages,
      textPassages,
      textCount,
      rawTranslationMatches,
    ] = await Promise.all([
      scripturePromise,
      chapterPromise,
      prefixPromise,
      textPassagesPromise,
      textCountPromise,
      translationTextPromise,
    ]);

    const scriptureMatches = rankScripturesByMatch(rawScriptures, cleanQuery.toLowerCase()).slice(0, 8);

    // Merge deduplicated passages (reference matches first, then $text matches)
    const mergedMap = new Map();
    for (const p of [...prefixPassages, ...textPassages]) {
      if (p && p._id) {
        const key = String(p._id);
        if (!mergedMap.has(key)) mergedMap.set(key, p);
      }
    }

    // Small corpus compound-substring fallback (preserves Sanskrit sandhi matching e.g. karma -> BG 2.47)
    if (isSmallPassageCorpus && mergedMap.size < limit) {
      const passageOr = [
        { sanskritText: regexQuery },
        { transliteration: regexQuery },
        { displayReference: regexQuery },
      ];
      if (normalizedRegex) {
        passageOr.unshift({ normalizedSearch: normalizedRegex });
      }
      const existingIds = Array.from(mergedMap.keys());
      const subQuery = {
        ...basePassageFilter,
        ...(existingIds.length > 0 ? { _id: { $nin: existingIds } } : {}),
        $or: passageOr,
      };
      const subMatches = await Passage.find(subQuery)
        .populate('scriptureId', 'title transliteratedTitle slug')
        .populate('chapterId', 'chapterNumber title')
        .limit(limit - mergedMap.size)
        .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
        .lean();
      for (const p of subMatches) {
        if (p && p._id && !mergedMap.has(String(p._id))) {
          mergedMap.set(String(p._id), p);
        }
      }
    }

    // On large corpus: if user searched a Book/Scripture name (e.g. "Ramayana") and verse hits were sparse,
    // use indexed scriptureId lookup to also surface opening verses from the top matched book cleanly.
    if (!isSmallPassageCorpus && mergedMap.size < 4 && scriptureMatches.length > 0 && !scriptureId && page === 1) {
      const topBook = scriptureMatches[0];
      const bookVerses = await Passage.find({
        status: 'PUBLISHED',
        scriptureId: topBook._id,
      })
        .sort({ passageNumber: 1 })
        .populate('scriptureId', 'title transliteratedTitle slug')
        .populate('chapterId', 'chapterNumber title')
        .limit(Math.min(limit, 5))
        .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
        .lean();
      for (const p of bookVerses) {
        if (p && p._id && !mergedMap.has(String(p._id))) {
          mergedMap.set(String(p._id), p);
        }
      }
    }

    // Small corpus regex fallback for Translations if $text returned zero substring hits
    let translationMatches = rawTranslationMatches;
    if (isSmallTranslationCorpus && translationMatches.length === 0) {
      translationMatches = await Translation.find({
        ...baseTranslationFilter,
        translatedText: regexQuery,
      })
        .populate(translationMatchPopulates)
        .limit(10)
        .maxTimeMS(SEARCH_QUERY_MAX_TIME_MS)
        .lean();
    }

    const passages = Array.from(mergedMap.values()).slice(0, limit);
    const filteredTranslations = translationMatches.filter((t) => t.passageId !== null);
    const passageTotal = Math.max(textCount, passages.length);

    return successResponse(
      res,
      {
        query: cleanQuery,
        scriptures: scriptureMatches,
        chapters,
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
    if (cleanQuery.length < 2 || !hasSearchableCharacters(cleanQuery)) {
      return successResponse(res, { suggestions: [] });
    }

    const regex = buildSafeRegex(cleanQuery);
    const refPrefixRegex = looksLikeVerseReference(cleanQuery) ? buildUpperPrefixRegex(cleanQuery) : null;

    const [scriptures, refPassages] = await Promise.all([
      Scripture.find({
        status: 'PUBLISHED',
        $or: [
          { title: regex },
          { transliteratedTitle: regex },
          { sanskritTitle: regex },
          { slug: regex },
          { traditionalAuthor: regex },
        ],
      })
        .select('title transliteratedTitle sanskritTitle slug totalChapters totalPassages')
        .limit(20)
        .maxTimeMS(1500)
        .lean(),
      refPrefixRegex
        ? Passage.find({
            status: 'PUBLISHED',
            displayReference: refPrefixRegex,
          })
            .populate('scriptureId', 'title slug')
            .populate('chapterId', 'chapterNumber')
            .select('displayReference scriptureId chapterId passageNumber')
            .limit(3)
            .maxTimeMS(1500)
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const rankedScriptures = rankScripturesByMatch(scriptures, cleanQuery.toLowerCase()).slice(0, 5);

    const suggestions = [
      ...rankedScriptures.map((s) => ({
        type: 'scripture',
        label: s.transliteratedTitle && s.transliteratedTitle !== s.title
          ? `${s.title} (${s.transliteratedTitle})`
          : s.title,
        sanskritTitle: s.sanskritTitle || '',
        totalChapters: s.totalChapters || 0,
        slug: s.slug,
      })),
      ...refPassages
        .filter((p) => p.scriptureId?.slug)
        .map((p) => ({
          type: 'passage',
          label: `${p.displayReference} — ${p.scriptureId.title}`,
          slug: p.scriptureId.slug,
          chapterNumber: p.chapterId?.chapterNumber || 1,
          passageNumber: p.passageNumber || 1,
        })),
    ];

    return successResponse(res, { suggestions });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  search,
  getSuggestions,
};
