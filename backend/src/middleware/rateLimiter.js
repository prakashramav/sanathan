const { rateLimit, MemoryStore } = require('express-rate-limit');
const { getReadyRedisClient } = require('../services/cacheService');

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Shared Redis-backed express-rate-limit store across cluster workers & containers,
 * failing open smoothly to a per-worker MemoryStore when Redis is unavailable.
 */
class HybridRateLimitStore {
  constructor(prefix = 'sd:rl:') {
    this.prefix = prefix;
    this.localFallback = new MemoryStore();
    this.windowMs = 15 * 60 * 1000;
  }

  init(options) {
    this.windowMs = options.windowMs || this.windowMs;
    if (typeof this.localFallback.init === 'function') {
      this.localFallback.init(options);
    }
  }

  async increment(key) {
    const redis = getReadyRedisClient();
    if (!redis) {
      return this.localFallback.increment(key);
    }

    const fullKey = `${this.prefix}${key}`;
    try {
      const results = await redis
        .multi()
        .incr(fullKey)
        .pttl(fullKey)
        .exec();

      const totalHits = Number(results?.[0]?.[1]) || 1;
      let ttlMs = Number(results?.[1]?.[1]);
      if (!Number.isFinite(ttlMs) || ttlMs < 0) {
        await redis.pexpire(fullKey, this.windowMs);
        ttlMs = this.windowMs;
      }

      return {
        totalHits,
        resetTime: new Date(Date.now() + ttlMs),
      };
    } catch {
      return this.localFallback.increment(key);
    }
  }

  async decrement(key) {
    const redis = getReadyRedisClient();
    if (!redis) {
      return this.localFallback.decrement(key);
    }
    try {
      await redis.decr(`${this.prefix}${key}`);
    } catch {
      return this.localFallback.decrement(key);
    }
  }

  async resetKey(key) {
    const redis = getReadyRedisClient();
    if (!redis) {
      return this.localFallback.resetKey(key);
    }
    try {
      await redis.del(`${this.prefix}${key}`);
    } catch {
      return this.localFallback.resetKey(key);
    }
  }
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isProduction ? 1000 : 5000, // Generous reading & chapter browsing cap
  store: new HybridRateLimitStore('sd:rl:api:'),
  // Dedicated /admin, /auth, /ai, and /search limiters govern their own routes without double-counting
  skip: (req) =>
    req.path.startsWith('/admin') ||
    req.path.startsWith('/auth') ||
    req.path.startsWith('/ai') ||
    req.path.startsWith('/search'),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this IP, please try again after 15 minutes.',
    },
  },
});

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProduction ? 2000 : 10000, // Allow bulk editorial reviews & batch operations
  store: new HybridRateLimitStore('sd:rl:admin:'),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'ADMIN_RATE_LIMIT_EXCEEDED',
      message: 'Too many editorial admin requests from this IP. Please slow down briefly.',
    },
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProduction ? 20 : 100, // Protect login/register in production without blocking local dev retries
  store: new HybridRateLimitStore('sd:rl:auth:'),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts. Please try again after 15 minutes.',
    },
  },
});

const aiReaderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProduction ? 360 : 1200, // Support chapter-wide verse auto-translation & voice narration smoothly
  store: new HybridRateLimitStore('sd:rl:ai:'),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'AI_RATE_LIMIT_EXCEEDED',
      message: 'Too many translation or audio requests. Please pause briefly and try again.',
    },
  },
});

const searchLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 120, // Limit each IP to 120 search requests per 5-minute window
  store: new HybridRateLimitStore('sd:rl:search:'),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'SEARCH_RATE_LIMIT_EXCEEDED',
      message: 'Too many search requests from this IP. Please slow down and try again shortly.',
    },
  },
});

module.exports = {
  HybridRateLimitStore,
  apiLimiter,
  adminLimiter,
  authLimiter,
  aiReaderLimiter,
  searchLimiter,
};
