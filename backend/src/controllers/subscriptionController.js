const crypto = require('crypto');
const config = require('../config/env');
const { Plan, Subscription, Payment, User, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const listPlans = async (req, res, next) => {
  try {
    let plans = await Plan.find({ isActive: true });
    if (!plans || plans.length === 0) {
      // Default defined plans
      plans = [
        {
          planId: 'free',
          name: 'Sadhaka (Free)',
          description: 'Explore authentic Sanskrit scriptures, multi-script Devanagari/Telugu/Hindi views, and core translations.',
          priceINR: 0,
          priceUSD: 0,
          interval: 'free',
          features: [
            'Access all published public-domain scriptures',
            'Devanagari, IAST, Telugu, Hindi & English translations',
            'Basic verse search and suggestions',
            'Personal bookmarks and reading progress',
            'Daily authenticated Shloka',
          ],
          isPopular: false,
        },
        {
          planId: 'monthly_pro',
          name: 'Jigyasu (Monthly Pro)',
          description: 'For dedicated spiritual practitioners, researchers, and Sanskrit scholars.',
          priceINR: 299,
          priceUSD: 4.99,
          interval: 'month',
          features: [
            'All Free tier features',
            'High-fidelity traditional audio recitations',
            'Full structured reading plans & study schedules',
            'Unlimited personal reflective notes with tagged collections',
            'Advanced morpho-syntactic search and word-by-word padavibhaga',
            'Ad-free uninterrupted scholarly reading',
          ],
          isPopular: true,
        },
        {
          planId: 'annual_pro',
          name: 'Acharya (Annual Pro)',
          description: 'Complete scripture access, preservation patron badge, and early access to newly digitized recensions.',
          priceINR: 2499,
          priceUSD: 39.99,
          interval: 'year',
          features: [
            'All Monthly Pro features',
            '2 Months Free with Annual Billing',
            'Offline reading and PDF export of critical notes',
            'Patron of Digital Scripture Preservation recognition',
            'Priority support for academic research inquiries',
          ],
          isPopular: false,
        },
      ];
    }
    return successResponse(res, { plans }, 'Subscription plans retrieved.');
  } catch (error) {
    next(error);
  }
};

const getSubscriptionStatus = async (req, res, next) => {
  try {
    const subscription = await Subscription.findOne({
      userId: req.user._id,
      status: 'active',
      currentPeriodEnd: { $gte: new Date() },
    });

    return successResponse(
      res,
      {
        isPremium: req.user.role === 'premium_user' || req.user.role === 'admin' || req.user.role === 'super_admin' || !!subscription,
        subscription: subscription || null,
      },
      'User subscription status retrieved.'
    );
  } catch (error) {
    next(error);
  }
};

const createCheckoutSession = async (req, res, next) => {
  try {
    const { planId, gateway = 'razorpay' } = req.body;

    if (planId === 'free') {
      return errorResponse(res, 'Free plan does not require checkout.', 400, 'INVALID_PLAN');
    }

    const orderId = `order_${gateway}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    // In production without external credentials, return mock session with clear instructions
    return successResponse(
      res,
      {
        orderId,
        amount: planId === 'annual_pro' ? 249900 : 29900,
        currency: 'INR',
        gateway,
        key: config.razorpay.keyId || 'rzp_test_placeholder',
        notes: {
          planId,
          userId: req.user._id.toString(),
        },
      },
      'Checkout session initialized.'
    );
  } catch (error) {
    next(error);
  }
};

const verifyRazorpayPayment = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, planId } = req.body;

    if (config.nodeEnv === 'production' && (!config.razorpay.keySecret || config.razorpay.keySecret === 'rzp_secret_placeholder')) {
      return errorResponse(res, 'Payment gateway signature verification is not configured.', 503, 'PAYMENT_NOT_CONFIGURED');
    }

    if (config.razorpay.keySecret && config.razorpay.keySecret !== 'rzp_secret_placeholder') {
      const generated_signature = crypto
        .createHmac('sha256', config.razorpay.keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      if (generated_signature !== razorpay_signature) {
        return errorResponse(res, 'Payment verification failed: Invalid signature.', 400, 'PAYMENT_VERIFICATION_FAILED');
      }
    }

    // Activate subscription
    const currentPeriodEnd = new Date();
    currentPeriodEnd.setMonth(currentPeriodEnd.getMonth() + (planId === 'annual_pro' ? 12 : 1));

    const subscription = await Subscription.create({
      userId: req.user._id,
      planId: planId || 'monthly_pro',
      gateway: 'razorpay',
      gatewaySubscriptionId: razorpay_payment_id || `pay_${Date.now()}`,
      status: 'active',
      currentPeriodEnd,
    });

    await Payment.create({
      userId: req.user._id,
      subscriptionId: subscription._id,
      amount: planId === 'annual_pro' ? 2499 : 299,
      currency: 'INR',
      gateway: 'razorpay',
      paymentId: razorpay_payment_id || `pay_${Date.now()}`,
      orderId: razorpay_order_id || `order_${Date.now()}`,
      status: 'captured',
    });

    await User.findByIdAndUpdate(req.user._id, { role: 'premium_user' });

    await AuditLog.create({
      userId: req.user._id,
      action: 'PAYMENT_SUCCESS_PREMIUM_ACTIVATED',
      targetEntity: 'Subscription',
      targetId: subscription._id,
      metadata: { planId, paymentId: razorpay_payment_id },
      ipAddress: req.ip || '',
    });

    return successResponse(res, { subscription }, 'Payment verified and Premium subscription activated!');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listPlans,
  getSubscriptionStatus,
  createCheckoutSession,
  verifyRazorpayPayment,
};
