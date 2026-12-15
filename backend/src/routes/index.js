const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const categoryRoutes = require('./categoryRoutes');
const scriptureRoutes = require('./scriptureRoutes');
const chapterRoutes = require('./chapterRoutes');
const passageRoutes = require('./passageRoutes');
const translationRoutes = require('./translationRoutes');
const searchRoutes = require('./searchRoutes');
const userRoutes = require('./userRoutes');
const subscriptionRoutes = require('./subscriptionRoutes');
const adminRoutes = require('./adminRoutes');
const ingestionRoutes = require('./ingestionRoutes');
const aiRoutes = require('./aiRoutes');
const { authenticate } = require('../middleware/authMiddleware');
const { adminLimiter } = require('../middleware/rateLimiter');
const { getDbHealth } = require('../config/db');
const { getCacheHealth } = require('../services/cacheService');
const { getMemoryTelemetry } = require('../utils/serverLifecycle');

router.use('/auth', authRoutes);
router.use('/categories', authenticate, categoryRoutes);
router.use('/scriptures', authenticate, scriptureRoutes);
router.use('/chapters', authenticate, chapterRoutes);
router.use('/passages', authenticate, passageRoutes);
router.use('/translations', authenticate, translationRoutes);
router.use('/search', authenticate, searchRoutes);
router.use('/user', userRoutes);
router.use('/subscriptions', subscriptionRoutes);
router.use('/admin', adminLimiter, adminRoutes);
router.use('/admin', adminLimiter, ingestionRoutes);
router.use('/ai', aiRoutes);

router.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    pid: process.pid,
    workerRole: process.env.SERVER_ROLE || 'public-api',
    platform: 'SANATANA DHARMA API v1',
    memory: getMemoryTelemetry(),
  });
});

router.get('/health/ready', async (req, res) => {
  const [db, cache] = await Promise.all([getDbHealth(), getCacheHealth()]);
  const ready = Boolean(db.connected && db.pingOk);
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    timestamp: new Date().toISOString(),
    pid: process.pid,
    workerRole: process.env.SERVER_ROLE || 'public-api',
    db,
    cache,
    memory: getMemoryTelemetry(),
  });
});

module.exports = router;
