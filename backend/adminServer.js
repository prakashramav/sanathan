const adminApp = require('./src/adminApp');
const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const { closeCacheConnections } = require('./src/services/cacheService');
const { configureHttpServerTimeouts, attachProcessLifecycle } = require('./src/utils/serverLifecycle');

let server;

const startAdminServer = async () => {
  try {
    process.env.SERVER_ROLE = 'admin-server';
    process.env.SERVER_PORT_ACTIVE = String(config.adminPort);
    await connectDB();

    server = adminApp.listen(config.adminPort, () => {
      console.log('====================================================');
      console.log('🛡️  SANATANA DHARMA Dedicated Admin API Service Running');
      console.log(`   Port: ${config.adminPort}`);
      console.log(`   PID: ${process.pid}`);
      console.log(`   Environment: ${config.nodeEnv}`);
      console.log(`   Admin API: http://localhost:${config.adminPort}/api/v1/admin`);
      console.log('====================================================');
    });
    configureHttpServerTimeouts(server);
  } catch (error) {
    console.error('Fatal Admin server startup error:', error);
    process.exit(1);
  }
};

attachProcessLifecycle({
  serviceName: 'SANATANA DHARMA ADMIN API',
  getServer: () => server,
  onShutdown: async () => {
    await closeCacheConnections();
    await disconnectDB();
  },
});

if (require.main === module) {
  startAdminServer();
}

module.exports = { startAdminServer };
