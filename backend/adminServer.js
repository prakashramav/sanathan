const adminApp = require('./src/adminApp');
const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');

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
  } catch (error) {
    console.error('Fatal Admin server startup error:', error);
    process.exit(1);
  }
};

const handleShutdown = async (signal) => {
  console.log(`\nReceived ${signal}. Gracefully shutting down SANATANA DHARMA Admin API...`);
  if (server) {
    server.close(async () => {
      console.log('Admin HTTP server closed.');
      await disconnectDB();
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

if (require.main === module) {
  startAdminServer();
}

module.exports = { startAdminServer };
