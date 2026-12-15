const {
  User,
  Scripture,
  Edition,
  Passage,
  Translation,
  Commentary,
  ContentReview,
  ContentVersion,
  AuditLog,
  Payment,
  ReadingProgress,
} = require('../models');
const config = require('../config/env');
const { successResponse, errorResponse } = require('../utils/response');
const { bumpCatalogVersion } = require('../services/cacheService');

const EDITORIAL_ENTITIES = ['Passage', 'Translation', 'Edition', 'Scripture', 'Commentary', 'IngestionBatch', 'SourceRegistry'];
const FULL_ADMIN_ROLES = new Set(['admin', 'super_admin']);

const LANGUAGE_LABELS = {
  sa: 'Sanskrit',
  te: 'Telugu (తెలుగు)',
  hi: 'Hindi (हिन्दी)',
  en: 'English',
};

function isFullAdmin(user) {
  return Boolean(user && FULL_ADMIN_ROLES.has(user.role));
}

async function hydrateReviewEntities(reviews) {
  if (!Array.isArray(reviews) || reviews.length === 0) return [];

  const groupedIds = {
    Translation: [],
    Passage: [],
    Edition: [],
    Scripture: [],
  };

  for (const review of reviews) {
    if (groupedIds[review.entityType] && review.entityId) {
      groupedIds[review.entityType].push(review.entityId);
    }
  }

  const [translations, passages, editions, scriptures] = await Promise.all([
    groupedIds.Translation.length
      ? Translation.find({ _id: { $in: groupedIds.Translation } })
          .populate({
            path: 'passageId',
            select: 'displayReference sanskritText scriptureId',
            populate: { path: 'scriptureId', select: 'title slug' },
          })
          .lean()
      : [],
    groupedIds.Passage.length
      ? Passage.find({ _id: { $in: groupedIds.Passage } })
          .populate('scriptureId', 'title slug')
          .populate('chapterId', 'chapterNumber title')
          .populate('editionId', 'name publisher')
          .lean()
      : [],
    groupedIds.Edition.length
      ? Edition.find({ _id: { $in: groupedIds.Edition } })
          .populate('scriptureId', 'title slug')
          .lean()
      : [],
    groupedIds.Scripture.length
      ? Scripture.find({ _id: { $in: groupedIds.Scripture } }).lean()
      : [],
  ]);

  const entityMap = new Map();

  for (const t of translations) {
    entityMap.set(`Translation:${t._id.toString()}`, {
      reference: t.canonicalVerseId || t.passageId?.displayReference || 'Passage Translation',
      title: t.passageId?.scriptureId?.title || 'Translation Submission',
      language: LANGUAGE_LABELS[t.language] || t.language,
      authorOrTranslator: t.translator || 'Unattributed',
      sourceAttribution: t.attributionSource || t.license || '',
      previewText: t.translatedText || '',
      rawSourceText: t.passageId?.sanskritText || '',
      canonicalVerseId: t.canonicalVerseId || '',
      isMachineGenerated: Boolean(t.isMachineGenerated),
      copyrightStatus: t.copyrightStatus || '',
      entityStatus: t.status,
    });
  }

  for (const p of passages) {
    entityMap.set(`Passage:${p._id.toString()}`, {
      reference: p.canonicalVerseId ? `${p.displayReference} (${p.canonicalVerseId})` : (p.displayReference || `Verse ${p.passageNumber}`),
      title: p.scriptureId?.title || 'Scripture Passage',
      language: 'Sanskrit Devanagari / IAST',
      authorOrTranslator: p.editionId?.name || 'Editorial Digitization',
      sourceAttribution: p.sourceCitation || p.editionId?.publisher || '',
      previewText: p.sanskritText || '',
      rawSourceText: p.rawSourceText || '',
      transliteration: p.transliteration || '',
      teluguScript: p.teluguScript || '',
      canonicalVerseId: p.canonicalVerseId || '',
      originalSourceVerseNumber: p.originalSourceVerseNumber || '',
      isOcrDerived: Boolean(p.isOcrDerived),
      entityStatus: p.status,
    });
  }

  for (const e of editions) {
    entityMap.set(`Edition:${e._id.toString()}`, {
      reference: e.name,
      title: e.scriptureId?.title || 'Critical Edition',
      language: 'Sanskrit Editorial Metadata',
      authorOrTranslator: e.editor || 'Traditional Scholarly Committee',
      sourceAttribution: `${e.publisher || ''}${e.publicationYear ? ` (${e.publicationYear})` : ''}`.trim(),
      previewText: e.manuscriptBasis || e.recension || '',
      entityStatus: e.status,
    });
  }

  for (const s of scriptures) {
    entityMap.set(`Scripture:${s._id.toString()}`, {
      reference: s.slug,
      title: s.title,
      language: 'Sanskrit Corpus Metadata',
      authorOrTranslator: s.traditionalAuthor || 'Traditional',
      sourceAttribution: s.estimatedPeriod || '',
      previewText: s.description || s.sanskritTitle || '',
      entityStatus: s.status,
    });
  }

  return reviews.map((review) => {
    const plain = typeof review.toObject === 'function' ? review.toObject() : review;
    const key = `${plain.entityType}:${plain.entityId?.toString()}`;
    return {
      ...plain,
      entitySummary: entityMap.get(key) || null,
    };
  });
}

const getAdminAnalytics = async (req, res, next) => {
  try {
    const adminAccess = isFullAdmin(req.user);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalScriptures,
      totalPassages,
      totalTranslations,
      pendingReviews,
      totalUsers,
      premiumUsers,
      standardUsers,
      editorialUsers,
      adminUsers,
      activeUsers7d,
      newUsers7d,
      recentPayments,
      recentAuditLogs,
    ] = await Promise.all([
      Scripture.countDocuments({ status: 'PUBLISHED' }),
      Passage.countDocuments({ status: 'PUBLISHED' }),
      Translation.countDocuments({ status: 'PUBLISHED' }),
      ContentReview.countDocuments({ status: 'PENDING' }),
      adminAccess ? User.countDocuments() : Promise.resolve(undefined),
      adminAccess
        ? User.countDocuments({ role: { $in: ['premium_user', 'admin', 'super_admin'] } })
        : Promise.resolve(undefined),
      adminAccess ? User.countDocuments({ role: 'user' }) : Promise.resolve(undefined),
      adminAccess ? User.countDocuments({ role: { $in: ['reviewer', 'editor'] } }) : Promise.resolve(undefined),
      adminAccess ? User.countDocuments({ role: { $in: ['admin', 'super_admin'] } }) : Promise.resolve(undefined),
      adminAccess
        ? ReadingProgress.distinct('userId', { lastReadAt: { $gte: sevenDaysAgo } }).then((activeReaderIds) =>
            User.countDocuments({
              $or: [
                ...(activeReaderIds.length > 0 ? [{ _id: { $in: activeReaderIds } }] : []),
                { updatedAt: { $gte: sevenDaysAgo } },
              ],
            })
          )
        : Promise.resolve(undefined),
      adminAccess ? User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }) : Promise.resolve(undefined),
      adminAccess
        ? Payment.find({ status: 'captured' }).sort({ createdAt: -1 }).limit(5).populate('userId', 'name email')
        : Promise.resolve([]),
      AuditLog.find(adminAccess ? {} : { targetEntity: { $in: EDITORIAL_ENTITIES } })
        .sort({ createdAt: -1 })
        .limit(15)
        .populate('userId', 'name email role'),
    ]);

    const metrics = {
      totalScriptures,
      totalPassages,
      totalTranslations,
      pendingReviews,
      ...(adminAccess
        ? {
            totalUsers,
            premiumUsers,
            standardUsers,
            editorialUsers,
            adminUsers,
            activeUsers7d,
            newUsers7d,
          }
        : {}),
    };

    const serverMeta = req.serverMeta || {
      role: process.env.SERVER_ROLE || 'public-api',
      port: Number(process.env.SERVER_PORT_ACTIVE || config.port),
      pid: process.pid,
    };

    return successResponse(
      res,
      {
        metrics,
        serverMeta,
        recentPayments,
        recentAuditLogs,
      },
      'Admin analytics retrieved.'
    );
  } catch (error) {
    next(error);
  }
};

const listPendingReviews = async (req, res, next) => {
  try {
    const status = req.query.status || 'PENDING';
    const page = Number(req.query.page) || 1;
    const limit = Math.min(Number(req.query.limit) || 100, 200);
    const skip = (page - 1) * limit;
    const query = status === 'ALL' ? {} : { status };

    const [rawReviews, total] = await Promise.all([
      ContentReview.find(query)
        .populate('submittedBy', 'name email role')
        .populate('reviewerId', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ContentReview.countDocuments(query),
    ]);

    const reviews = await hydrateReviewEntities(rawReviews);

    return successResponse(res, { reviews }, 'Content reviews retrieved.', 200, {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    next(error);
  }
};

const decideReview = async (req, res, next) => {
  try {
    const { reviewId } = req.params;
    const { decision, comments, orthographyVerified, sourceVerified } = req.body;

    const review = await ContentReview.findById(reviewId);
    if (!review) {
      return errorResponse(res, 'Review task not found.', 404, 'NOT_FOUND');
    }

    if (review.status !== 'PENDING') {
      return errorResponse(
        res,
        `Review task has already been decided (${review.status}).`,
        409,
        'REVIEW_ALREADY_DECIDED'
      );
    }

    // Never allow machine-generated translations to be approved/published
    if (decision === 'APPROVED' && review.entityType === 'Translation') {
      const targetTr = await Translation.findById(review.entityId).select('isMachineGenerated').lean();
      if (targetTr?.isMachineGenerated) {
        return errorResponse(
          res,
          'Machine-generated translations cannot be published into the authentic corpus. Replace with a scholar-authored translation first.',
          400,
          'MACHINE_TRANSLATION_CANNOT_PUBLISH'
        );
      }
    }

    // Create ContentVersion snapshot before editorial decision mutation
    if (['Passage', 'Translation', 'Edition', 'Scripture', 'Commentary'].includes(review.entityType)) {
      const ModelMap = { Passage, Translation, Edition, Scripture, Commentary };
      const TargetModel = ModelMap[review.entityType];
      const existingEntity = TargetModel ? await TargetModel.findById(review.entityId).lean() : null;
      if (existingEntity) {
        const versionCount = await ContentVersion.countDocuments({
          entityType: review.entityType,
          entityId: review.entityId,
        });
        await ContentVersion.create({
          entityType: review.entityType,
          entityId: review.entityId,
          versionNumber: versionCount + 1,
          snapshotData: existingEntity,
          changedBy: req.user._id,
          changeReason: `Editorial review ${decision}${comments ? `: ${comments.slice(0, 120)}` : ''}`,
        });
      }
    }

    review.status = decision;
    if (comments) {
      review.comments = comments;
    }
    if (typeof orthographyVerified === 'boolean') {
      review.orthographyVerified = orthographyVerified;
    }
    if (typeof sourceVerified === 'boolean') {
      review.sourceVerified = sourceVerified;
    }
    review.reviewerId = req.user._id;
    review.decidedAt = new Date();
    await review.save();

    if (decision === 'APPROVED') {
      if (review.entityType === 'Passage') {
        await Passage.findByIdAndUpdate(review.entityId, {
          status: 'PUBLISHED',
          verificationStatus: 'VERIFIED',
        });
      } else if (review.entityType === 'Translation') {
        await Translation.findByIdAndUpdate(review.entityId, {
          status: 'PUBLISHED',
          verificationStatus: 'VERIFIED',
          verifiedBy: req.user._id,
          verifiedAt: new Date(),
        });
      } else if (review.entityType === 'Edition') {
        await Edition.findByIdAndUpdate(review.entityId, {
          status: 'PUBLISHED',
          verificationStatus: 'VERIFIED',
        });
      } else if (review.entityType === 'Scripture') {
        await Scripture.findByIdAndUpdate(review.entityId, { status: 'PUBLISHED' });
      }
    } else if (decision === 'REJECTED' || decision === 'CHANGES_REQUESTED') {
      const targetVerification = decision === 'REJECTED' ? 'UNVERIFIED' : 'PENDING_REVIEW';
      if (review.entityType === 'Passage') {
        await Passage.findByIdAndUpdate(review.entityId, {
          status: 'DRAFT',
          verificationStatus: targetVerification,
        });
      } else if (review.entityType === 'Translation') {
        await Translation.findByIdAndUpdate(review.entityId, {
          status: 'DRAFT',
          verificationStatus: targetVerification,
        });
      } else if (review.entityType === 'Edition') {
        await Edition.findByIdAndUpdate(review.entityId, {
          status: 'DRAFT',
          verificationStatus: targetVerification,
        });
      } else if (review.entityType === 'Scripture') {
        await Scripture.findByIdAndUpdate(review.entityId, { status: 'DRAFT' });
      }
    }

    const auditLog = await AuditLog.create({
      userId: req.user._id,
      action: `REVIEW_${decision}`,
      targetEntity: review.entityType,
      targetId: review.entityId,
      metadata: {
        reviewId: review._id,
        decision,
        comments: comments || '',
        reviewerRole: req.user.role,
      },
      ipAddress: req.ip || '',
    });

    await review.populate('submittedBy', 'name email role');
    await review.populate('reviewerId', 'name email role');
    await bumpCatalogVersion();

    return successResponse(res, { review, auditLog }, `Review marked as ${decision}.`);
  } catch (error) {
    next(error);
  }
};

const listAuditLogs = async (req, res, next) => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const [logs, total] = await Promise.all([
      AuditLog.find()
        .populate('userId', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      AuditLog.countDocuments(),
    ]);

    return successResponse(res, { logs }, 'Audit logs retrieved.', 200, {
      page,
      limit,
      total,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAdminAnalytics,
  listPendingReviews,
  decideReview,
  listAuditLogs,
};
