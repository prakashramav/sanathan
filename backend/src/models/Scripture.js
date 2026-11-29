const mongoose = require('mongoose');

const scriptureSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Scripture title is required'],
      trim: true,
    },
    transliteratedTitle: {
      type: String,
      required: true,
      trim: true,
    },
    sanskritTitle: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScriptureCategory',
      required: true,
    },
    description: {
      type: String,
      default: '',
    },
    traditionalAuthor: {
      type: String,
      default: 'Traditional / Revealed',
    },
    estimatedPeriod: {
      type: String,
      default: 'Ancient',
    },
    structuralType: {
      type: String,
      enum: ['ChapterVerse', 'MandalaSuktaMantra', 'KandaSargaShloka', 'SkandhaAdhyayaShloka', 'SutraPada', 'Custom'],
      default: 'ChapterVerse',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'],
      default: 'DRAFT',
    },
    totalChapters: {
      type: Number,
      default: 0,
    },
    totalPassages: {
      type: Number,
      default: 0,
    },
    coverImageUrl: {
      type: String,
      default: '',
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

scriptureSchema.index({ status: 1, displayOrder: 1, title: 1 });
scriptureSchema.index({ status: 1, isFeatured: 1, displayOrder: 1 });
scriptureSchema.index({ categoryId: 1, status: 1, displayOrder: 1, title: 1 });
scriptureSchema.index({ title: 'text', transliteratedTitle: 'text', sanskritTitle: 'text' });

module.exports = mongoose.models.Scripture || mongoose.model('Scripture', scriptureSchema);
