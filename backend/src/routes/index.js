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
const { adminLimiter } = require('../middleware/rateLimiter');

router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/scriptures', scriptureRoutes);
router.use('/chapters', chapterRoutes);
router.use('/passages', passageRoutes);
router.use('/translations', translationRoutes);
router.use('/search', searchRoutes);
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
    platform: 'SANATANA DHARMA API v1',
  });
});

module.exports = router;
