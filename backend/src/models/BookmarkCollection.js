const mongoose = require('mongoose');

const bookmarkCollectionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    color: {
      type: String,
      default: '#d97706',
    },
  },
  {
    timestamps: true,
  }
);

bookmarkCollectionSchema.index({ userId: 1, name: 1 }, { unique: true });

module.exports = mongoose.models.BookmarkCollection || mongoose.model('BookmarkCollection', bookmarkCollectionSchema);
