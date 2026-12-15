const config = require('../config/env');

function configureHttpServerTimeouts(server) {
  if (!server) return;
  // Exceed typical reverse-proxy keepalive (60s) to avoid Nginx 502 race conditions
  server.keepAliveTimeout = config.serverKeepAliveTimeoutMs;
  server.headersTimeout = config.serverHeadersTimeoutMs;
  server.requestTimeout = 90000;
}

function getMemoryTelemetry() {
  const usage = process.memoryUsage();
  return {
    rssMB: Number((usage.rss / 1048576).toFixed(1)),
    heapUsedMB: Number((usage.heapUsed / 1048576).toFixed(1)),
    heapTotalMB: Number((usage.heapTotal / 1048576).toFixed(1)),
  };
}

function attachProcessLifecycle({ serviceName = 'SANATANA DHARMA API', getServer, onShutdown }) {
  let shuttingDown = false;

  const gracefulExit = async (reason, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[${serviceName}] Received ${reason}. Draining active connections...`);

    const forceTimer = setTimeout(() => {
      console.error(`[${serviceName}] Forced exit after shutdown timeout.`);
      process.exit(exitCode || 1);
    }, 10000);
    forceTimer.unref();

    try {
      const srv = typeof getServer === 'function' ? getServer() : null;
      if (srv && typeof srv.close === 'function') {
        await new Promise((resolve) => srv.close(() => resolve()));
      }
      if (typeof onShutdown === 'function') {
        await onShutdown();
      }
      clearTimeout(forceTimer);
      process.exit(exitCode);
    } catch (err) {
      console.error(`[${serviceName}] Shutdown cleanup error:`, err.message);
      clearTimeout(forceTimer);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => gracefulExit('SIGTERM', 0));
  process.on('SIGINT', () => gracefulExit('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    console.error(`[${serviceName}] Unhandled Promise Rejection:`, reason);
  });
  process.on('uncaughtException', (err) => {
    console.error(`[${serviceName}] Fatal Uncaught Exception:`, err);
    gracefulExit('uncaughtException', 1);
  });
}

module.exports = {
  configureHttpServerTimeouts,
  getMemoryTelemetry,
  attachProcessLifecycle,
};
