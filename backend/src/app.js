const apiRoutes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimiter');
const createBaseExpressApp = require('./utils/createBaseExpressApp');

const app = createBaseExpressApp({
  serviceName: 'SANATANA DHARMA API',
  mountRoutes: (expressApp) => {
    expressApp.use('/api/v1', apiLimiter);
    expressApp.use('/api/v1', apiRoutes);
  },
});

module.exports = app;
