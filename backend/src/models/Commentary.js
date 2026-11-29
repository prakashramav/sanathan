const mongoose = require('mongoose');

const commentarySchema = new mongoose.Schema(
  {
    scriptureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scripture',
      required: true,
    },
    passageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Passage',
      required: true,
    },
    editionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Edition',
      default: null,
    },
    language: {
      type: String,
      enum: ['sa', 'en', 'hi', 'te'],
      required: true,
    },
    author: {
      type: String,
      required: [true, 'Commentator attribution is mandatory'],
      trim: true,
    },
    tradition: {
      type: String,
      default: 'Advaita Vedanta',
      trim: true,
    },
    workTitle: {
      type: String,
      required: [true, 'Commentary work title is mandatory'],
      trim: true,
    },
    commentaryText: {
      type: String,
      required: [true, 'Commentary text is mandatory'],
      trim: true,
    },
    publisher: {
      type: String,
      default: 'Public Domain / Classical Archive',
      trim: true,
    },
    publicationYear: {
      type: Number,
      default: null,
    },
    copyrightStatus: {
      type: String,
      enum: ['PUBLIC_DOMAIN', 'OPEN_LICENSE', 'EDUCATIONAL_FAIR_USE', 'PERMISSION_GRANTED'],
      default: 'PUBLIC_DOMAIN',
    },
    spdxLicenseId: {
      type: String,
      default: 'CC-PD-Mark',
    },
    verificationStatus: {
      type: String,
      enum: ['VERIFIED', 'PENDING_REVIEW', 'UNVERIFIED'],
      default: 'VERIFIED',
      index: true,
    },
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'],
      default: 'PUBLISHED',
    },
  },
  {
    timestamps: true,
  }
);

commentarySchema.index({ passageId: 1, status: 1, language: 1 });
commentarySchema.index({ scriptureId: 1, status: 1 });

module.exports = mongoose.models.Commentary || mongoose.model('Commentary', commentarySchema);
