const mongoose = require('mongoose');

const userAiTranslationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    quotaKey: {
      type: String,
      required: true,
      trim: true,
    },
    passageId: {
      type: String,
      required: true,
      trim: true,
    },
    chapterId: {
      type: String,
      default: '',
      trim: true,
    },
    displayReference: {
      type: String,
      default: '',
      trim: true,
    },
    language: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    languageName: {
      type: String,
      default: '',
    },
    nativeName: {
      type: String,
      default: '',
    },
    translatedText: {
      type: String,
      required: true,
    },
    explanation: {
      type: String,
      default: '',
    },
    isAiGenerated: {
      type: Boolean,
      default: true,
    },
    sourceType: {
      type: String,
      default: 'AI_TRANSLATION',
    },
    engine: {
      type: String,
      default: '',
    },
    translator: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

userAiTranslationSchema.index({ userId: 1, quotaKey: 1 }, { unique: true });
userAiTranslationSchema.index({ userId: 1, language: 1, passageId: 1 });
userAiTranslationSchema.index({ userId: 1, language: 1, chapterId: 1 });

module.exports =
  mongoose.models.UserAiTranslation || mongoose.model('UserAiTranslation', userAiTranslationSchema);
