const { Scripture, Passage, Translation, Commentary, AudioRecording, ContentVersion, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');
const { buildCatalogCacheKey, bumpCatalogVersion, cacheAside } = require('../services/cacheService');

const getPassagesByChapter = async (req, res, next) => {
  try {
    const { chapterId } = req.params;
    const { lang } = req.query; // optional preferred translation filter
    const cacheKey = await buildCatalogCacheKey(`passages:ch:${chapterId}:lang:${lang || 'all'}`);

    const enhancedPassages = await cacheAside(cacheKey, 180, async () => {
      const passages = await Passage.find({ chapterId, status: 'PUBLISHED' })
        .populate('editionId', 'name editor publisher publicationYear copyrightStatus spdxLicenseId license verificationStatus')
        .sort({ passageNumber: 1 })
        .lean();
      const passageIds = passages.map((p) => p._id);
      const canonicalVerseIds = passages.map((p) => p.canonicalVerseId).filter(Boolean);
      const editionIds = [...new Set(passages.map((p) => (p.editionId?._id || p.editionId)?.toString()).filter(Boolean))];

      // Fetch all published translations (direct passageId OR span coverage via canonicalSpanIds), commentaries, and audio
      const orClauses = [{ passageId: { $in: passageIds } }];
      if (canonicalVerseIds.length && editionIds.length) {
        orClauses.push({ editionId: { $in: editionIds }, canonicalSpanIds: { $in: canonicalVerseIds } });
      }
      const translationQuery = {
        $or: orClauses,
        status: 'PUBLISHED',
      };
      if (lang) {
        translationQuery.language = lang;
      }

      const [translations, commentaries, audioList, scriptureDoc] = await Promise.all([
        Translation.find(translationQuery).lean(),
        Commentary.find({ passageId: { $in: passageIds }, status: 'PUBLISHED' }).lean(),
        AudioRecording.find({ passageId: { $in: passageIds } }).lean(),
        passages[0]?.scriptureId
          ? Scripture.findById(passages[0].scriptureId).select('slug').lean()
          : Promise.resolve(null),
      ]);

      const omitTraditionalCommentaries = scriptureDoc?.slug === 'vyasa-mahabharata';

      const passageByCanonicalId = new Map();
      const passageIdSet = new Set(passageIds.map((id) => id.toString()));
      for (const p of passages) {
        if (p.canonicalVerseId) passageByCanonicalId.set(p.canonicalVerseId, p._id.toString());
      }

      // Group translations, commentaries, and audio by passageId (expanding span translations onto member passages)
      const translationsMap = {};
      const addTranslation = (pidStr, t) => {
        if (!translationsMap[pidStr]) translationsMap[pidStr] = [];
        if (!translationsMap[pidStr].some((existing) => existing._id.toString() === t._id.toString())) {
          translationsMap[pidStr].push(t);
        }
      };

      translations.forEach((t) => {
        const directPid = t.passageId?.toString();
        if (directPid && passageIdSet.has(directPid)) {
          addTranslation(directPid, t);
        }
        if (Array.isArray(t.canonicalSpanIds) && t.canonicalSpanIds.length > 0) {
          for (const cid of t.canonicalSpanIds) {
            const mappedPid = passageByCanonicalId.get(cid);
            if (mappedPid) addTranslation(mappedPid, t);
          }
        }
      });

      const commentariesMap = {};
      if (!omitTraditionalCommentaries) {
        commentaries.forEach((c) => {
          const cid = String(c.passageId);
          if (!commentariesMap[cid]) commentariesMap[cid] = [];
          commentariesMap[cid].push(c);
        });
      }

      const audioMap = {};
      audioList.forEach((a) => {
        audioMap[String(a.passageId)] = a;
      });

      return passages.map((p) => ({
        ...p,
        translations: translationsMap[String(p._id)] || [],
        commentaries: commentariesMap[String(p._id)] || [],
        audio: audioMap[String(p._id)] || null,
      }));
    });

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return successResponse(res, { passages: enhancedPassages }, 'Passages retrieved successfully.');
  } catch (error) {
    next(error);
  }
};

const getPassageById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const cacheKey = await buildCatalogCacheKey(`passage:id:${id}`);
    const payload = await cacheAside(cacheKey, 180, async () => {
      const passage = await Passage.findById(id)
        .populate('chapterId')
        .populate('scriptureId')
        .populate('editionId')
        .lean();

      if (!passage) return null;

      const omitTraditionalCommentaries = passage.scriptureId?.slug === 'vyasa-mahabharata';
      const [translations, commentaries, audio] = await Promise.all([
        Translation.find({ passageId: passage._id, status: 'PUBLISHED' }).lean(),
        omitTraditionalCommentaries
          ? Promise.resolve([])
          : Commentary.find({ passageId: passage._id, status: 'PUBLISHED' }).lean(),
        AudioRecording.findOne({ passageId: passage._id }).lean(),
      ]);

      return { passage, translations, commentaries, audio };
    });

    if (!payload) {
      return errorResponse(res, 'Passage not found.', 404, 'PASSAGE_NOT_FOUND');
    }

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return successResponse(res, payload, 'Passage details retrieved.');
  } catch (error) {
    next(error);
  }
};

const createPassage = async (req, res, next) => {
  try {
    const passage = await Passage.create(req.body);

    await AuditLog.create({
      userId: req.user._id,
      action: 'CREATE_PASSAGE',
      targetEntity: 'Passage',
      targetId: passage._id,
      metadata: { displayReference: passage.displayReference },
      ipAddress: req.ip || '',
    });

    await bumpCatalogVersion();
    return successResponse(res, { passage }, 'Passage created successfully.', 201);
  } catch (error) {
    next(error);
  }
};

const updatePassage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const passage = await Passage.findById(id);

    if (!passage) {
      return errorResponse(res, 'Passage not found.', 404, 'PASSAGE_NOT_FOUND');
    }

    // Save version snapshot before update
    const currentVersions = await ContentVersion.countDocuments({ entityType: 'Passage', entityId: passage._id });
    await ContentVersion.create({
      entityType: 'Passage',
      entityId: passage._id,
      versionNumber: currentVersions + 1,
      snapshotData: passage.toObject(),
      changedBy: req.user._id,
      changeReason: req.body.changeReason || 'Editorial update',
    });

    Object.assign(passage, req.body);
    await passage.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'UPDATE_PASSAGE',
      targetEntity: 'Passage',
      targetId: passage._id,
      ipAddress: req.ip || '',
    });

    await bumpCatalogVersion();
    return successResponse(res, { passage }, 'Passage updated successfully.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPassagesByChapter,
  getPassageById,
  createPassage,
  updatePassage,
};
