const mongoose = require('mongoose');

const audioRecordingSchema = new mongoose.Schema(
  {
    passageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Passage',
      default: null,
      index: true,
    },
    chapterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chapter',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    audioUrl: {
      type: String,
      required: true,
    },
    durationSeconds: {
      type: Number,
      required: true,
    },
    reciter: {
      type: String,
      required: true,
    },
    tradition: {
      type: String,
      default: 'Traditional Vedic & Classical Recitation',
    },
    attribution: {
      type: String,
      required: true,
    },
    license: {
      type: String,
      default: 'Authorized Preservation Recording',
    },
    isPremiumOnly: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.models.AudioRecording || mongoose.model('AudioRecording', audioRecordingSchema);
