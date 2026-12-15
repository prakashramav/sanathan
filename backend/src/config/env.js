const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const parseOrigins = (raw) =>
  typeof raw === 'string'
    ? raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

const cookieSameSite =
  process.env.COOKIE_SAMESITE || (isProduction ? 'none' : 'lax');
const cookieSecure =
  process.env.COOKIE_SECURE !== undefined
    ? process.env.COOKIE_SECURE === 'true'
    : isProduction || cookieSameSite === 'none';

const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  adminPort: parseInt(process.env.ADMIN_PORT || '5001', 10),
  clusterWorkers: parseInt(process.env.CLUSTER_WORKERS || '0', 10),
  nodeEnv,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
  corsAllowedOrigins: parseOrigins(process.env.CORS_ORIGINS),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/sanatana_dharma',
  redisUrl: (process.env.REDIS_URL || '').trim(),
  allowMemoryDbFallback: process.env.ALLOW_MEMORY_DB_FALLBACK === 'true' || !isProduction,
  dbMaxPoolSize: Math.max(5, parseInt(process.env.DB_MAX_POOL_SIZE || '20', 10) || 20),
  dbMinPoolSize: Math.max(1, parseInt(process.env.DB_MIN_POOL_SIZE || '2', 10) || 2),
  cacheMaxEntries: Math.max(50, parseInt(process.env.CACHE_MAX_ENTRIES || '500', 10) || 500),
  cacheMaxBytes: Math.max(1024 * 1024, parseInt(process.env.CACHE_MAX_BYTES || String(32 * 1024 * 1024), 10) || 32 * 1024 * 1024),
  serverKeepAliveTimeoutMs: parseInt(process.env.SERVER_KEEPALIVE_TIMEOUT_MS || '65000', 10) || 65000,
  serverHeadersTimeoutMs: parseInt(process.env.SERVER_HEADERS_TIMEOUT_MS || '66000', 10) || 66000,
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_key_sanatana_dharma_jwt_secure_key_32',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieSecret: process.env.COOKIE_SECRET || 'dev_secret_cookie_parser_key_2026',
  cookieSecure,
  cookieSameSite,
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  },
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
  aiServiceKey: process.env.AI_SERVICE_KEY || 'dev_internal_ai_service_key_2026',
};

module.exports = config;
