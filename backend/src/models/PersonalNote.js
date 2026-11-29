const mongoose = require('mongoose');

const personalNoteSchema = new mongoose.Schema(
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
    noteText: {
      type: String,
      required: true,
      trim: true,
    },
    isPrivate: {
      type: Boolean,
      default: true,
    },
    tags: [String],
  },
  {
    timestamps: true,
  }
);

personalNoteSchema.index({ userId: 1, passageId: 1 });
personalNoteSchema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.models.PersonalNote || mongoose.model('PersonalNote', personalNoteSchema);
