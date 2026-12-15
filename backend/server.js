const app = require('./src/app');
const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const { closeCacheConnections } = require('./src/services/cacheService');
const { configureHttpServerTimeouts, attachProcessLifecycle } = require('./src/utils/serverLifecycle');

let server;

const startServer = async () => {
  try {
    // Attempt database connection
    await connectDB();

    server = app.listen(config.port, () => {
      console.log(`====================================================`);
      console.log(`🕉️  SANATANA DHARMA API Service Running`);
      console.log(`   Port: ${config.port}`);
      console.log(`   Environment: ${config.nodeEnv}`);
      console.log(`   API Endpoint: http://localhost:${config.port}/api/v1`);
      console.log(`====================================================`);
    });
    configureHttpServerTimeouts(server);
  } catch (error) {
    console.error('Fatal server startup error:', error);
    process.exit(1);
  }
};

attachProcessLifecycle({
  serviceName: 'SANATANA DHARMA API',
  getServer: () => server,
  onShutdown: async () => {
    await closeCacheConnections();
    await disconnectDB();
  },
});

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
