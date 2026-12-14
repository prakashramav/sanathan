const { User, Subscription } = require('../models');

const FREE_DAILY_AI_TRANSLATION_LIMIT = 3;
const PRO_ROLES = new Set(['premium_user', 'admin', 'super_admin']);

const PLAN_CATALOG = [
  {
    planId: 'free',
    name: 'Sadhaka (Free)',
    description:
      'Read all published public-domain scriptures with multi-script viewing and 3 AI shloka translations per day.',
    priceINR: 0,
    priceUSD: 0,
    interval: 'free',
    features: [
      'Access to all 352 published sacred books',
      'Instant 10-script reader (Devanagari, IAST, Telugu, Tamil, Kannada & more)',
      '3 AI shloka translations & explanations per day',
      'Personal bookmarks & automatic reading checkpoint progress',
      'Sanskrit shloka chanting not included (upgrade to Pro)',
    ],
    isPopular: false,
  },
  {
    planId: 'monthly_pro',
    name: 'Jigyasu (Monthly Pro)',
    description:
      'Complete access to all 352 sacred books, unlimited Vāgdhenu Sanskrit shloka chanting, and unlimited high-accuracy AI translations.',
    priceINR: 299,
    priceUSD: 4.99,
    interval: 'month',
    features: [
      'All books access across all 352 published scriptures',
      'Unlimited Vāgdhenu meter-aware Sanskrit shloka chanting',
      'Unlimited high-accuracy AI Clear Meaning & Explanation in 21 languages',
      'Automatic chapter translation in your chosen language with priority reliability',
      'Full structured reading plans, study sanctuary, bookmarks & notes',
    ],
    isPopular: true,
  },
  {
    planId: 'annual_pro',
    name: 'Acharya (Annual Pro)',
    description:
      'Full year of all 352 books, Vāgdhenu shloka chanting, unlimited high-accuracy AI translations, and 30% annual savings.',
    priceINR: 2499,
    priceUSD: 39.99,
    interval: 'year',
    features: [
      'All Monthly Pro features included for a full year',
      'Save 30% vs Monthly Pro (₹2,499 / year or $39.99 USD)',
      'Unlimited Vāgdhenu Sanskrit chanting & unlimited AI translations',
      'Patron of Digital Scripture Preservation recognition',
      'Priority support & early access to newly digitized recensions',
    ],
    isPopular: false,
  },
];

function getPlanById(planId) {
  return PLAN_CATALOG.find((p) => p.planId === planId) || null;
}

function getDailyQuotaDateKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function buildAiTranslationQuotaKey({
  passageId,
  reference,
  displayReference,
  sanskritText,
  targetLanguage,
} = {}) {
  const lang = String(targetLanguage || 'en').trim().toLowerCase();
  const rawId =
    passageId ||
    reference ||
    displayReference ||
    (typeof sanskritText === 'string' ? sanskritText.trim().slice(0, 80) : '');
  const cleanId = String(rawId || 'unknown').trim();
  return `${cleanId}:${lang}`.slice(0, 180);
}

async function resolveUserEntitlement(user) {
  const todayKey = getDailyQuotaDateKey();
  if (!user || !user._id) {
    return {
      isPro: false,
      tier: 'free',
      planId: 'free',
      allBooksAccess: true,
      chantAllowed: false,
      dailyAiLimit: FREE_DAILY_AI_TRANSLATION_LIMIT,
      dailyAiUsed: 0,
      dailyAiRemaining: FREE_DAILY_AI_TRANSLATION_LIMIT,
      quotaDateKey: todayKey,
      subscription: null,
    };
  }

  const now = new Date();
  const activeSub = await Subscription.findOne({
    userId: user._id,
    status: 'active',
    currentPeriodEnd: { $gte: now },
  }).sort({ currentPeriodEnd: -1 });

  let isPro = false;
  let planId = 'free';

  if (activeSub) {
    isPro = true;
    planId = activeSub.planId || 'monthly_pro';
  } else if (user.role === 'admin' || user.role === 'super_admin') {
    isPro = true;
    planId = 'admin';
  } else if (user.role === 'premium_user') {
    const hasExpiredOrPastSub = await Subscription.exists({ userId: user._id });
    if (!hasExpiredOrPastSub) {
      isPro = true;
      planId = 'pro';
    }
  }

  const usage = user.aiTranslationUsage || {};
  const rawUsed = usage.dateKey === todayKey ? Number(usage.count) || 0 : 0;
  const dailyAiUsed = Math.min(FREE_DAILY_AI_TRANSLATION_LIMIT, Math.max(0, rawUsed));
  const dailyAiRemaining = Math.max(0, FREE_DAILY_AI_TRANSLATION_LIMIT - dailyAiUsed);

  return {
    isPro,
    tier: isPro ? 'pro' : 'free',
    planId,
    allBooksAccess: true,
    chantAllowed: isPro,
    dailyAiLimit: isPro ? null : FREE_DAILY_AI_TRANSLATION_LIMIT,
    dailyAiUsed: isPro ? 0 : dailyAiUsed,
    dailyAiRemaining: isPro ? null : dailyAiRemaining,
    quotaDateKey: todayKey,
    subscription: activeSub || null,
  };
}

function buildQuotaPayload(entitlementOrCounts) {
  if (entitlementOrCounts?.isPro) {
    return {
      isPro: true,
      limit: null,
      used: 0,
      remaining: null,
      quotaDateKey: entitlementOrCounts.quotaDateKey || getDailyQuotaDateKey(),
    };
  }
  const limit = FREE_DAILY_AI_TRANSLATION_LIMIT;
  const used = Math.min(limit, Math.max(0, Number(entitlementOrCounts?.used ?? entitlementOrCounts?.dailyAiUsed) || 0));
  const remaining = Math.max(0, limit - used);
  return {
    isPro: false,
    limit,
    used,
    remaining,
    quotaDateKey: entitlementOrCounts?.quotaDateKey || getDailyQuotaDateKey(),
  };
}

async function resetStaleUsageIfNeeded(userId, todayKey) {
  await User.updateOne(
    {
      _id: userId,
      'aiTranslationUsage.dateKey': { $ne: todayKey },
    },
    {
      $set: {
        'aiTranslationUsage.dateKey': todayKey,
        'aiTranslationUsage.count': 0,
        'aiTranslationUsage.verseKeys': [],
      },
    }
  );
}

async function reserveFreeAiTranslationSlots(userId, rawKeys = [], todayKey = getDailyQuotaDateKey()) {
  const uniqueKeys = Array.from(new Set((Array.isArray(rawKeys) ? rawKeys : [rawKeys]).map(String).filter(Boolean)));
  await resetStaleUsageIfNeeded(userId, todayKey);

  const currentUser = await User.findById(userId).select('aiTranslationUsage');
  const existingKeys = new Set(
    currentUser?.aiTranslationUsage?.dateKey === todayKey
      ? currentUser.aiTranslationUsage.verseKeys || []
      : []
  );
  const currentCount =
    currentUser?.aiTranslationUsage?.dateKey === todayKey
      ? Math.max(0, Number(currentUser.aiTranslationUsage.count) || 0)
      : 0;

  const newKeys = uniqueKeys.filter((k) => !existingKeys.has(k));
  if (newKeys.length === 0) {
    const used = Math.min(FREE_DAILY_AI_TRANSLATION_LIMIT, currentCount);
    return {
      allowed: true,
      newlyReservedKeys: [],
      limit: FREE_DAILY_AI_TRANSLATION_LIMIT,
      used,
      remaining: Math.max(0, FREE_DAILY_AI_TRANSLATION_LIMIT - used),
      quotaDateKey: todayKey,
    };
  }

  if (currentCount + newKeys.length > FREE_DAILY_AI_TRANSLATION_LIMIT) {
    const used = Math.min(FREE_DAILY_AI_TRANSLATION_LIMIT, currentCount);
    return {
      allowed: false,
      newlyReservedKeys: [],
      limit: FREE_DAILY_AI_TRANSLATION_LIMIT,
      used,
      remaining: Math.max(0, FREE_DAILY_AI_TRANSLATION_LIMIT - used),
      quotaDateKey: todayKey,
    };
  }

  const updated = await User.findOneAndUpdate(
    {
      _id: userId,
      'aiTranslationUsage.dateKey': todayKey,
      'aiTranslationUsage.count': { $lte: FREE_DAILY_AI_TRANSLATION_LIMIT - newKeys.length },
      'aiTranslationUsage.verseKeys': { $nin: newKeys },
    },
    {
      $inc: { 'aiTranslationUsage.count': newKeys.length },
      $addToSet: { 'aiTranslationUsage.verseKeys': { $each: newKeys } },
    },
    { new: true }
  );

  if (!updated) {
    const latestUser = await User.findById(userId).select('aiTranslationUsage');
    const latestKeys = new Set(latestUser?.aiTranslationUsage?.verseKeys || []);
    const allPresent = newKeys.every((k) => latestKeys.has(k));
    const latestCount = Math.max(0, Number(latestUser?.aiTranslationUsage?.count) || 0);
    const used = Math.min(FREE_DAILY_AI_TRANSLATION_LIMIT, latestCount);
    return {
      allowed: allPresent,
      newlyReservedKeys: [],
      limit: FREE_DAILY_AI_TRANSLATION_LIMIT,
      used,
      remaining: Math.max(0, FREE_DAILY_AI_TRANSLATION_LIMIT - used),
      quotaDateKey: todayKey,
    };
  }

  const used = Math.min(FREE_DAILY_AI_TRANSLATION_LIMIT, Math.max(0, Number(updated.aiTranslationUsage?.count) || 0));
  return {
    allowed: true,
    newlyReservedKeys: newKeys,
    limit: FREE_DAILY_AI_TRANSLATION_LIMIT,
    used,
    remaining: Math.max(0, FREE_DAILY_AI_TRANSLATION_LIMIT - used),
    quotaDateKey: todayKey,
  };
}

async function releaseFreeAiTranslationSlots(userId, keysToRelease = [], todayKey = getDailyQuotaDateKey()) {
  const cleanKeys = Array.from(new Set((Array.isArray(keysToRelease) ? keysToRelease : [keysToRelease]).map(String).filter(Boolean)));
  if (cleanKeys.length === 0) return;

  const user = await User.findById(userId).select('aiTranslationUsage');
  if (!user || user.aiTranslationUsage?.dateKey !== todayKey) return;

  const existing = Array.isArray(user.aiTranslationUsage.verseKeys) ? user.aiTranslationUsage.verseKeys : [];
  const releaseSet = new Set(cleanKeys);
  const remainingKeys = existing.filter((k) => !releaseSet.has(k));
  const releasedCount = existing.length - remainingKeys.length;
  if (releasedCount <= 0) return;

  const nextCount = Math.max(0, (Number(user.aiTranslationUsage.count) || 0) - releasedCount);
  await User.updateOne(
    { _id: userId, 'aiTranslationUsage.dateKey': todayKey },
    {
      $set: {
        'aiTranslationUsage.count': nextCount,
        'aiTranslationUsage.verseKeys': remainingKeys,
      },
    }
  );
}

module.exports = {
  FREE_DAILY_AI_TRANSLATION_LIMIT,
  PRO_ROLES,
  PLAN_CATALOG,
  getPlanById,
  getDailyQuotaDateKey,
  buildAiTranslationQuotaKey,
  resolveUserEntitlement,
  buildQuotaPayload,
  reserveFreeAiTranslationSlots,
  releaseFreeAiTranslationSlots,
};
