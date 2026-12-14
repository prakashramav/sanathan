const rateLimit = require('express-rate-limit');

const isProduction = process.env.NODE_ENV === 'production';

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isProduction ? 1000 : 5000, // Generous reading & chapter browsing cap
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

module.exports = { apiLimiter, adminLimiter, authLimiter, aiReaderLimiter, searchLimiter };
