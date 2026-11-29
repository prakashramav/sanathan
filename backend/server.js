const app = require('./src/app');
const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');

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
  } catch (error) {
    console.error('Fatal server startup error:', error);
    process.exit(1);
  }
};

const handleShutdown = async (signal) => {
  console.log(`\nReceived ${signal}. Gracefully shutting down SANATANA DHARMA API...`);
  if (server) {
    server.close(async () => {
      console.log('HTTP server closed.');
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
  startServer();
}

module.exports = { app, startServer };
