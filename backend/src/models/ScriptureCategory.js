const mongoose = require('mongoose');

const scriptureCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Category name is required'],
      trim: true,
      unique: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },
    sanskritName: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    traditionalClassification: {
      type: String,
      enum: ['Shruti', 'Smriti', 'Purana', 'Upapurana', 'Itihasa', 'Darshana', 'Upaveda', 'Vedanga', 'Agama', 'Prakarana', 'Gita', 'Bhakti', 'Niti', 'Stotra', 'Kavya', 'Other'],
      default: 'Shruti',
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    icon: {
      type: String,
      default: 'book-open',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

scriptureCategorySchema.index({ isActive: 1, displayOrder: 1, name: 1 });

module.exports = mongoose.models.ScriptureCategory || mongoose.model('ScriptureCategory', scriptureCategorySchema);
