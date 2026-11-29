const mongoose = require('mongoose');

const readingPlanSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
    },
    description: {
      type: String,
      required: true,
    },
    scriptureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scripture',
      required: true,
    },
    durationDays: {
      type: Number,
      required: true,
    },
    difficulty: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Advanced', 'Scholarly'],
      default: 'Beginner',
    },
    dailyPortions: [
      {
        day: { type: Number, required: true },
        title: String,
        description: String,
        chapterNumber: Number,
        fromPassageNumber: Number,
        toPassageNumber: Number,
      },
    ],
    isPremiumOnly: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.models.ReadingPlan || mongoose.model('ReadingPlan', readingPlanSchema);
