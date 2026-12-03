const express = require('express');
const config = require('./config/env');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const ingestionRoutes = require('./routes/ingestionRoutes');
const { adminLimiter } = require('./middleware/rateLimiter');
const createBaseExpressApp = require('./utils/createBaseExpressApp');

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
