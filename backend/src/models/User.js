const mongoose = require('mongoose');
const { SUPPORTED_LANGUAGES, SUPPORTED_SCRIPTS } = require('../config/languages');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
    },
    role: {
      type: String,
      enum: ['guest', 'user', 'premium_user', 'translator', 'reviewer', 'editor', 'admin', 'super_admin'],
      default: 'user',
      index: true,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    verificationToken: String,
    resetPasswordToken: String,
    resetPasswordExpires: Date,
    avatarUrl: {
      type: String,
      default: '',
    },
    preferences: {
      preferredLanguage: {
        type: String,
        enum: SUPPORTED_LANGUAGES,
        default: 'en',
      },
      scriptPreference: {
        type: String,
        enum: SUPPORTED_SCRIPTS,
        default: 'devanagari',
      },
      theme: {
        type: String,
        enum: ['light', 'dark', 'parchment'],
        default: 'parchment',
      },
      fontSize: {
        type: Number,
        default: 18,
        min: 14,
        max: 32,
      },
      lineHeight: {
        type: Number,
        default: 1.8,
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    aiTranslationUsage: {
      dateKey: {
        type: String,
        default: '',
      },
      count: {
        type: Number,
        default: 0,
        min: 0,
      },
      verseKeys: {
        type: [String],
        default: [],
      },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  delete obj.verificationToken;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpires;
  delete obj.tokenVersion;
  if (obj.aiTranslationUsage) {
    delete obj.aiTranslationUsage.verseKeys;
  }
  return obj;
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
