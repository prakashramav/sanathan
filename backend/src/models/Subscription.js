const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    planId: {
      type: String,
      required: true,
    },
    gateway: {
      type: String,
      enum: ['razorpay', 'stripe', 'manual', 'promo'],
      required: true,
    },
    gatewaySubscriptionId: {
      type: String,
      default: '',
    },
    gatewayCustomerId: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'canceled', 'past_due', 'expired', 'incomplete'],
      default: 'active',
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    currentPeriodEnd: {
      type: Date,
      required: true,
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

subscriptionSchema.index({ userId: 1, status: 1, currentPeriodEnd: -1 });

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
