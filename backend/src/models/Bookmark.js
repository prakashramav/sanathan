const mongoose = require('mongoose');

const bookmarkSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    passageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Passage',
      required: true,
      index: true,
    },
    collectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BookmarkCollection',
      default: null,
    },
    label: {
      type: String,
      default: 'Sacred Verse',
    },
    colorTag: {
      type: String,
      default: '#d97706', // Warm amber/saffron
    },
  },
  {
    timestamps: true,
  }
);

bookmarkSchema.index({ userId: 1, passageId: 1 }, { unique: true });
bookmarkSchema.index({ userId: 1, createdAt: -1 });
bookmarkSchema.index({ userId: 1, collectionId: 1, createdAt: -1 });

module.exports = mongoose.models.Bookmark || mongoose.model('Bookmark', bookmarkSchema);
