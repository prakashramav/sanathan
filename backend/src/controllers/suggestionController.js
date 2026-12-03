const { BookSuggestion, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const createSuggestion = async (req, res, next) => {
  try {
    const {
      bookTitle,
      authorOrTradition,
      preferredLanguage,
      category,
      sourceLinkOrEdition,
      reason,
      submitterName,
      submitterEmail,
    } = req.body;

    const suggestion = await BookSuggestion.create({
      userId: req.user ? req.user._id : null,
      submitterName: req.user?.name || submitterName || 'Anonymous Reader',
      submitterEmail: req.user?.email || submitterEmail || '',
      bookTitle,
      authorOrTradition: authorOrTradition || '',
      preferredLanguage: preferredLanguage || 'en',
      category: category || 'Sacred Scripture',
      sourceLinkOrEdition: sourceLinkOrEdition || '',
      reason: reason || '',
      status: 'NEW',
    });

    return successResponse(
      res,
      { suggestion },
      'Thank you! Your scripture/book suggestion has been submitted to the Admin team.',
      201
    );
  } catch (error) {
    next(error);
  }
};

const listMySuggestions = async (req, res, next) => {
  try {
    const suggestions = await BookSuggestion.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    return successResponse(res, { suggestions }, 'Your book suggestions retrieved.');
  } catch (error) {
    next(error);
  }
};

const listAdminSuggestions = async (req, res, next) => {
  try {
    const status = req.query.status || 'ALL';
    const page = Number(req.query.page) || 1;
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const skip = (page - 1) * limit;

    const query = status === 'ALL' ? {} : { status };

    const [suggestions, total, statusBuckets] = await Promise.all([
      BookSuggestion.find(query)
        .populate('userId', 'name email role')
        .populate('reviewedBy', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      BookSuggestion.countDocuments(query),
      BookSuggestion.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const countsByStatus = {
      NEW: 0,
      UNDER_REVIEW: 0,
      PLANNED: 0,
      ADDED: 0,
      DECLINED: 0,
      total: 0,
    };
    for (const bucket of statusBuckets) {
      if (bucket._id && bucket._id in countsByStatus) {
        countsByStatus[bucket._id] = bucket.count;
        countsByStatus.total += bucket.count;
      }
    }

    return successResponse(
      res,
      {
        suggestions,
        total,
        page,
        countsByStatus,
      },
      'Reader book suggestions retrieved.'
    );
  } catch (error) {
    next(error);
  }
};

const updateAdminSuggestion = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body;

    const suggestion = await BookSuggestion.findByIdAndUpdate(
      id,
      {
        status,
        ...(adminNotes !== undefined ? { adminNotes } : {}),
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      },
      { new: true }
    )
      .populate('userId', 'name email role')
      .populate('reviewedBy', 'name email role');

    if (!suggestion) {
      return errorResponse(res, 'Book suggestion not found.', 404, 'SUGGESTION_NOT_FOUND');
    }

    await AuditLog.create({
      userId: req.user._id,
      action: 'BOOK_SUGGESTION_UPDATED',
      targetEntity: 'BookSuggestion',
      targetId: suggestion._id,
      metadata: {
        bookTitle: suggestion.bookTitle,
        status,
        adminNotes: suggestion.adminNotes,
      },
      ipAddress: req.ip || '',
    });

    return successResponse(res, { suggestion }, 'Book suggestion status updated.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createSuggestion,
  listMySuggestions,
  listAdminSuggestions,
  updateAdminSuggestion,
};
