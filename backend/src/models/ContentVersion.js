const mongoose = require('mongoose');

const contentVersionSchema = new mongoose.Schema(
  {
    entityType: {
      type: String,
      enum: ['Passage', 'Translation', 'Edition', 'Scripture', 'Commentary', 'SourceRegistry', 'IngestionBatch'],
      required: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    versionNumber: {
      type: Number,
      required: true,
    },
    snapshotData: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    changeReason: {
      type: String,
      default: 'Scholarly correction or editorial update',
    },
  },
  {
    timestamps: true,
  }
);

contentVersionSchema.index({ entityType: 1, entityId: 1, versionNumber: 1 }, { unique: true });

module.exports = mongoose.models.ContentVersion || mongoose.model('ContentVersion', contentVersionSchema);
