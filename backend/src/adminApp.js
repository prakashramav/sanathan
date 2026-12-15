const express = require('express');
const config = require('./config/env');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const ingestionRoutes = require('./routes/ingestionRoutes');
const { adminLimiter } = require('./middleware/rateLimiter');
const createBaseExpressApp = require('./utils/createBaseExpressApp');
const { getDbHealth } = require('./config/db');
const { getCacheHealth } = require('./services/cacheService');
const { getMemoryTelemetry } = require('./utils/serverLifecycle');

const adminRouter = express.Router();

adminRouter.use('/auth', authRoutes);
adminRouter.use('/admin', adminLimiter, adminRoutes);
adminRouter.use('/admin', adminLimiter, ingestionRoutes);

adminRouter.get('/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    role: 'admin-server',
    port: config.adminPort,
    pid: process.pid,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    platform: 'SANATANA DHARMA ADMIN API v1',
    memory: getMemoryTelemetry(),
  });
});

adminRouter.get('/health/ready', async (req, res) => {
  const [db, cache] = await Promise.all([getDbHealth(), getCacheHealth()]);
  const ready = Boolean(db.connected && db.pingOk);
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    role: 'admin-server',
    pid: process.pid,
    db,
    cache,
    memory: getMemoryTelemetry(),
  });
});

const adminApp = createBaseExpressApp({
  serviceName: 'SANATANA DHARMA ADMIN API',
  mountRoutes: (expressApp) => {
    expressApp.use('/api/v1', (req, res, next) => {
      req.serverMeta = {
        role: 'admin-server',
        port: config.adminPort,
        pid: process.pid,
      };
      next();
    });
    expressApp.use('/api/v1', adminRouter);
  },
});

module.exports = adminApp;
