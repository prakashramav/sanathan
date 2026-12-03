const mongoose = require('mongoose');

const BOOK_SUGGESTION_STATUSES = ['NEW', 'UNDER_REVIEW', 'PLANNED', 'ADDED', 'DECLINED'];

const bookSuggestionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    submitterName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: 'Reader',
    },
    submitterEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 160,
      default: '',
    },
    bookTitle: {
      type: String,
      required: [true, 'Suggested book or scripture title is required'],
      trim: true,
      maxlength: 160,
    },
    authorOrTradition: {
      type: String,
      trim: true,
      maxlength: 140,
      default: '',
    },
    preferredLanguage: {
      type: String,
      trim: true,
      maxlength: 40,
      default: 'en',
    },
    category: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'Sacred Scripture',
    },
    sourceLinkOrEdition: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    status: {
      type: String,
      enum: BOOK_SUGGESTION_STATUSES,
      default: 'NEW',
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

bookSuggestionSchema.index({ status: 1, createdAt: -1 });
bookSuggestionSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.models.BookSuggestion || mongoose.model('BookSuggestion', bookSuggestionSchema);
module.exports.BOOK_SUGGESTION_STATUSES = BOOK_SUGGESTION_STATUSES;
