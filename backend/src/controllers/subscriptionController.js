const crypto = require('crypto');
const config = require('../config/env');
const { Plan, Subscription, Payment, User, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');
const { PLAN_CATALOG, getPlanById, resolveUserEntitlement } = require('../utils/entitlements');

const listPlans = async (req, res, next) => {
  try {
    let plans = await Plan.find({ isActive: true });
    if (!plans || plans.length === 0) {
      plans = PLAN_CATALOG;
    }
    return successResponse(res, { plans }, 'Subscription plans retrieved.');
  } catch (error) {
    next(error);
  }
};

const getSubscriptionStatus = async (req, res, next) => {
  try {
    const entitlement = await resolveUserEntitlement(req.user);

    return successResponse(
      res,
      {
        isPremium: entitlement.isPro,
        entitlement,
        subscription: entitlement.subscription,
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

    const plan = getPlanById(planId);
    if (!plan || plan.interval === 'free') {
      return errorResponse(res, 'Unsupported subscription plan selected.', 400, 'INVALID_PLAN');
    }

    const orderId = `order_${gateway}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    // In production without external credentials, return mock session with clear instructions
    return successResponse(
      res,
      {
        orderId,
        amount: Math.round(plan.priceINR * 100),
        amountUSD: plan.priceUSD,
        currency: 'INR',
        gateway,
        key: config.razorpay.keyId || 'rzp_test_placeholder',
        notes: {
          planId: plan.planId,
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

    const resolvedPlan = getPlanById(planId || 'monthly_pro');
    if (!resolvedPlan || resolvedPlan.interval === 'free') {
      return errorResponse(res, 'Unsupported subscription plan selected.', 400, 'INVALID_PLAN');
    }

    const resolvedPaymentId = String(razorpay_payment_id || `pay_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`).trim();
    const resolvedOrderId = String(razorpay_order_id || `order_${Date.now()}`).trim();

    // Idempotent guard: prevent duplicate subscriptions/payments when user double-clicks or gateway retries
    const existingPayment = await Payment.findOne({ gateway: 'razorpay', paymentId: resolvedPaymentId }).lean();
    if (existingPayment) {
      const existingSubscription = existingPayment.subscriptionId
        ? await Subscription.findById(existingPayment.subscriptionId)
        : await Subscription.findOne({ userId: req.user._id, status: 'active' }).sort({ currentPeriodEnd: -1 });

      if (existingPayment.userId && String(existingPayment.userId) !== String(req.user._id)) {
        return errorResponse(res, 'Payment record belongs to a different account.', 409, 'PAYMENT_CONFLICT');
      }
      if (req.user.role === 'user' || req.user.role === 'guest') {
        await User.findByIdAndUpdate(req.user._id, { role: 'premium_user' });
      }
      return successResponse(
        res,
        { subscription: existingSubscription, idempotent: true },
        'Payment already verified and Premium subscription is active!'
      );
    }

    // Activate subscription
    const currentPeriodEnd = new Date();
    currentPeriodEnd.setMonth(currentPeriodEnd.getMonth() + (resolvedPlan.planId === 'annual_pro' ? 12 : 1));

    const subscription = await Subscription.create({
      userId: req.user._id,
      planId: resolvedPlan.planId,
      gateway: 'razorpay',
      gatewaySubscriptionId: resolvedPaymentId,
      status: 'active',
      currentPeriodEnd,
    });

    try {
      await Payment.create({
        userId: req.user._id,
        subscriptionId: subscription._id,
        amount: resolvedPlan.priceINR,
        currency: 'INR',
        gateway: 'razorpay',
        paymentId: resolvedPaymentId,
        orderId: resolvedOrderId,
        status: 'captured',
      });
    } catch (payErr) {
      if (payErr && payErr.code === 11000) {
        // Concurrent identical payment verification won the race; clean up redundant subscription
        await Subscription.findByIdAndDelete(subscription._id).catch(() => {});
        const winnerPayment = await Payment.findOne({ gateway: 'razorpay', paymentId: resolvedPaymentId }).lean();
        const winnerSub = winnerPayment?.subscriptionId
          ? await Subscription.findById(winnerPayment.subscriptionId)
          : null;
        return successResponse(
          res,
          { subscription: winnerSub || subscription, idempotent: true },
          'Payment already verified and Premium subscription is active!'
        );
      }
      throw payErr;
    }

    if (req.user.role === 'user' || req.user.role === 'guest') {
      await User.findByIdAndUpdate(req.user._id, { role: 'premium_user' });
    }

    await AuditLog.create({
      userId: req.user._id,
      action: 'PAYMENT_SUCCESS_PREMIUM_ACTIVATED',
      targetEntity: 'Subscription',
      targetId: subscription._id,
      metadata: { planId, paymentId: resolvedPaymentId },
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
