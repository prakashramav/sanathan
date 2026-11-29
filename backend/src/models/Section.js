const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema(
  {
    editionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Edition',
      required: true,
    },
    sectionType: {
      type: String,
      enum: ['Kanda', 'Skandha', 'Mandala', 'Parva', 'Ashtaka', 'Part', 'Book', 'Volume'],
      default: 'Part',
    },
    sectionNumber: {
      type: Number,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    sanskritTitle: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

sectionSchema.index({ editionId: 1, sectionNumber: 1 }, { unique: true });

module.exports = mongoose.models.Section || mongoose.model('Section', sectionSchema);
