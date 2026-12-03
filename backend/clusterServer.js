const cluster = require('cluster');
const os = require('os');
const app = require('./src/app');
const config = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');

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
  cluster.on('exit', (worker, code, signal) => {
    if (!shuttingDown) {
      console.warn(
        `[Cluster] Worker #${worker.id} (pid=${worker.process.pid}) exited (${signal || code}). Respawning replacement...`
      );
      cluster.fork();
    }
  });

  const shutdownCluster = (sig) => {
    shuttingDown = true;
    console.log(`\n[Cluster] Received ${sig}. Shutting down workers...`);
    for (const id of Object.keys(cluster.workers)) {
      cluster.workers[id].process.kill(sig);
    }
    setTimeout(() => process.exit(0), 2500).unref();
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
    } catch (err) {
      console.error('[Cluster Worker] Startup error:', err);
      process.exit(1);
    }
  };

  const gracefulStop = async () => {
    if (server) {
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    } else {
      process.exit(0);
    }
  };

  process.on('SIGTERM', gracefulStop);
  process.on('SIGINT', gracefulStop);
  bootWorker();
}
