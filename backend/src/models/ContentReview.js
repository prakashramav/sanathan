const mongoose = require('mongoose');

const contentReviewSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: ['Passage', 'Translation', 'Edition', 'Scripture', 'Commentary', 'IngestionBatch'],
      required: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED'],
      default: 'PENDING',
    },
    comments: {
      type: String,
      default: '',
    },
    orthographyVerified: {
      type: Boolean,
      default: false,
    },
    sourceVerified: {
      type: Boolean,
      default: false,
    },
    decidedAt: {
      type: Date,
      default: null,
    },

    // Phase 2: link review records back to the ingestion batch
    ingestionBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IngestionBatch',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

contentReviewSchema.index({ status: 1, createdAt: -1 });
contentReviewSchema.index({ entityType: 1, entityId: 1 });
contentReviewSchema.index({ ingestionBatchId: 1, status: 1 });

module.exports = mongoose.models.ContentReview || mongoose.model('ContentReview', contentReviewSchema);
