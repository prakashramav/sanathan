const mongoose = require('mongoose');

const readingProgressSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    scriptureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scripture',
      required: true,
      index: true,
    },
    lastChapterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chapter',
      required: true,
    },
    lastPassageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Passage',
      required: false,
    },
    completedPassages: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Passage',
      },
    ],
    completedChapters: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Chapter',
      },
    ],
    percentCompleted: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    lastReadAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

readingProgressSchema.index({ userId: 1, scriptureId: 1 }, { unique: true });
readingProgressSchema.index({ userId: 1, lastReadAt: -1 });

module.exports = mongoose.models.ReadingProgress || mongoose.model('ReadingProgress', readingProgressSchema);
