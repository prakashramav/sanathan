const cluster = require('cluster');
const os = require('os');
const app = require('./src/app');
const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');
const { closeCacheConnections } = require('./src/services/cacheService');
const { configureHttpServerTimeouts, attachProcessLifecycle } = require('./src/utils/serverLifecycle');

const requestedWorkers =
  config.clusterWorkers > 0
    ? config.clusterWorkers
    : Math.max(2, Math.min(4, os.cpus().length || 2));

if (cluster.isPrimary) {
  cluster.schedulingPolicy = cluster.SCHED_RR;
  console.log('====================================================');
  console.log('⚖️  SANATANA DHARMA Load-Balanced API Cluster Master');
  console.log(`   Listening Port: ${config.port}`);
  console.log(`   Worker Pool Size: ${requestedWorkers}`);
  console.log('====================================================');

  for (let i = 0; i < requestedWorkers; i += 1) {
    cluster.fork({ WORKER_INDEX: String(i + 1) });
  }

  let shuttingDown = false;
  const recentExits = [];
  cluster.on('exit', (worker, code, signal) => {
    if (shuttingDown) return;
    const now = Date.now();
    recentExits.push(now);
    while (recentExits.length > 0 && now - recentExits[0] > 60000) {
      recentExits.shift();
    }
    const backoffMs = Math.min(15000, Math.max(500, (recentExits.length - 1) * 1500));
    console.warn(
      `[Cluster] Worker #${worker.id} (pid=${worker.process.pid}) exited (${signal || code}). Respawning in ${backoffMs}ms...`
    );
    setTimeout(() => {
      if (!shuttingDown) {
        cluster.fork({ WORKER_INDEX: String(worker.id) });
      }
    }, backoffMs);
  });

  const shutdownCluster = (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[Cluster] Received ${sig}. Shutting down workers...`);
    for (const id of Object.keys(cluster.workers)) {
      cluster.workers[id].process.kill(sig);
    }
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdownCluster('SIGTERM'));
  process.on('SIGINT', () => shutdownCluster('SIGINT'));
} else {
  let server;
  process.env.SERVER_ROLE = 'balanced-public-worker';
  process.env.SERVER_PORT_ACTIVE = String(config.port);

  const bootWorker = async () => {
    try {
      await connectDB();
      server = app.listen(config.port, () => {
        console.log(
          `[Worker ${process.env.WORKER_INDEX || cluster.worker.id}] PID ${process.pid} serving http://localhost:${config.port}/api/v1`
        );
      });
      configureHttpServerTimeouts(server);
    } catch (err) {
      console.error('[Cluster Worker] Startup error:', err);
      process.exit(1);
    }
  };

  attachProcessLifecycle({
    serviceName: `Cluster Worker ${process.env.WORKER_INDEX || cluster.worker.id}`,
    getServer: () => server,
    onShutdown: async () => {
      await closeCacheConnections();
      await disconnectDB();
    },
  });
  bootWorker();
}
