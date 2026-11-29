const { Passage, Translation, Commentary, AudioRecording, ContentVersion, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const getPassagesByChapter = async (req, res, next) => {
  try {
    const { chapterId } = req.params;
    const { lang } = req.query; // optional preferred translation filter

    const passages = await Passage.find({ chapterId, status: 'PUBLISHED' })
      .populate('editionId', 'name editor publisher publicationYear copyrightStatus spdxLicenseId license verificationStatus')
      .sort({ passageNumber: 1 });
    const passageIds = passages.map(p => p._id);
    const canonicalVerseIds = passages.map(p => p.canonicalVerseId).filter(Boolean);
    const editionIds = [...new Set(passages.map(p => (p.editionId?._id || p.editionId)?.toString()).filter(Boolean))];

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

    const [translations, commentaries, audioList] = await Promise.all([
      Translation.find(translationQuery),
      Commentary.find({ passageId: { $in: passageIds }, status: 'PUBLISHED' }),
      AudioRecording.find({ passageId: { $in: passageIds } }),
    ]);

    const passageByCanonicalId = new Map();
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

    translations.forEach(t => {
      const directPid = t.passageId?.toString();
      if (directPid && passageIds.some((id) => id.toString() === directPid)) {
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
    commentaries.forEach(c => {
      if (!commentariesMap[c.passageId]) commentariesMap[c.passageId] = [];
      commentariesMap[c.passageId].push(c);
    });

    const audioMap = {};
    audioList.forEach(a => {
      audioMap[a.passageId] = a;
    });

    const enhancedPassages = passages.map(p => {
      const pObj = p.toObject();
      pObj.translations = translationsMap[p._id] || [];
      pObj.commentaries = commentariesMap[p._id] || [];
      pObj.audio = audioMap[p._id] || null;
      return pObj;
    });

    return successResponse(res, { passages: enhancedPassages }, 'Passages retrieved successfully.');
  } catch (error) {
    next(error);
  }
};

const getPassageById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const passage = await Passage.findById(id)
      .populate('chapterId')
      .populate('scriptureId')
      .populate('editionId');

    if (!passage) {
      return errorResponse(res, 'Passage not found.', 404, 'PASSAGE_NOT_FOUND');
    }

    const [translations, commentaries, audio] = await Promise.all([
      Translation.find({ passageId: passage._id, status: 'PUBLISHED' }),
      Commentary.find({ passageId: passage._id, status: 'PUBLISHED' }),
      AudioRecording.findOne({ passageId: passage._id }),
    ]);

    return successResponse(
      res,
      {
        passage,
        translations,
        commentaries,
        audio,
      },
      'Passage details retrieved.'
    );
  } catch (error) {
    next(error);
  }
};

const getDailyShloka = async (req, res, next) => {
  try {
    // Pick an authenticated verse (e.g. BG 2.47 or rotate based on day of year)
    const dayOfYear = Math.floor((new Date() - new Date(new Date().getFullYear(), 0, 0)) / 1000 / 60 / 60 / 24);
    const count = await Passage.countDocuments({ status: 'PUBLISHED' });
    
    let passage = null;
    if (count > 0) {
      const skipIndex = dayOfYear % count;
      passage = await Passage.findOne({ status: 'PUBLISHED' })
        .skip(skipIndex)
        .populate('scriptureId', 'title transliteratedTitle slug')
        .populate('chapterId', 'chapterNumber title transliteratedTitle')
        .populate('editionId', 'name publisher publicationYear copyrightStatus spdxLicenseId license');
    }

    if (!passage) {
      // Fallback to first available passage
      passage = await Passage.findOne({ status: 'PUBLISHED' })
        .populate('scriptureId', 'title transliteratedTitle slug')
        .populate('chapterId', 'chapterNumber title transliteratedTitle')
        .populate('editionId', 'name publisher publicationYear copyrightStatus spdxLicenseId license');
    }

    if (!passage) {
      return successResponse(res, { shloka: null }, 'No published shlokas available yet.');
    }

    const [translations, commentaries, audio] = await Promise.all([
      Translation.find({ passageId: passage._id, status: 'PUBLISHED' }),
      Commentary.find({ passageId: passage._id, status: 'PUBLISHED' }),
      AudioRecording.findOne({ passageId: passage._id }),
    ]);

    return successResponse(
      res,
      {
        shloka: {
          ...passage.toObject(),
          translations,
          commentaries,
          audio,
        },
      },
      'Daily Shloka retrieved.'
    );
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

    return successResponse(res, { passage }, 'Passage updated successfully.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPassagesByChapter,
  getPassageById,
  getDailyShloka,
  createPassage,
  updatePassage,
};
