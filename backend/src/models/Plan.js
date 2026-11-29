const mongoose = require('mongoose');

const planSchema = new mongoose.Schema(
  {
    planId: {
      type: String,
      required: true,
      unique: true,
    },
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: '',
    },
    priceINR: {
      type: Number,
      required: true,
      default: 0,
    },
    priceUSD: {
      type: Number,
      required: true,
      default: 0,
    },
    interval: {
      type: String,
      enum: ['month', 'year', 'lifetime', 'free'],
      default: 'month',
    },
    features: [String],
    isPopular: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.models.Plan || mongoose.model('Plan', planSchema);
