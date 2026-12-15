const mongoose = require('mongoose');
const config = require('./env');

let isConnected = false;
let isMemoryFallback = false;
let mongoMemoryInstance = null;
let listenersBound = false;

function bindConnectionListeners() {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('connected', () => {
    isConnected = true;
  });

  mongoose.connection.on('disconnected', () => {
    isConnected = false;
    console.warn('[MongoDB] Connection lost. Mongoose will attempt automatic reconnection.');
  });

  mongoose.connection.on('reconnected', () => {
    isConnected = true;
    console.log('[MongoDB] Connection restored cleanly.');
  });

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB Error]:', err.message);
  });
}

const connectDB = async () => {
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  bindConnectionListeners();
  const isProduction = config.nodeEnv === 'production';

  // 1. Try external / configured MongoDB URI with bounded pool sizing & majority write durability
  try {
    const conn = await mongoose.connect(config.mongodbUri, {
      maxPoolSize: config.dbMaxPoolSize,
      minPoolSize: Math.min(config.dbMinPoolSize, config.dbMaxPoolSize),
      maxIdleTimeMS: 30000,
      serverSelectionTimeoutMS: isProduction ? 10000 : 2000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
      retryWrites: true,
      w: 'majority',
    });
    isConnected = true;
    isMemoryFallback = false;
    console.log(`[MongoDB] Connected successfully to ${conn.connection.host}/${conn.connection.name}`);
    return conn.connection;
  } catch (error) {
    if (!config.allowMemoryDbFallback) {
      console.error(
        `[MongoDB FATAL] Refusing ephemeral in-memory database fallback in ${config.nodeEnv} mode: ${error.message}`
      );
      throw error;
    }
    console.log(`[MongoDB Notice] Local/Atlas MongoDB at ${config.mongodbUri} not detected (${error.message}).`);
  }

  // 2. Embedded in-memory MongoDB fallback (strictly disabled in production to prevent data loss)
  try {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    console.log('[MongoDB] Starting embedded in-memory MongoDB instance for local development...');
    mongoMemoryInstance = await MongoMemoryServer.create();
    const uri = mongoMemoryInstance.getUri();
    const conn = await mongoose.connect(uri);
    isConnected = true;
    isMemoryFallback = true;
    console.log(`[MongoDB] Embedded MongoDB ready at ${uri}`);

    // Auto-seed authentic scriptures
    try {
      const { Passage } = require('../models');
      const count = await Passage.countDocuments();
      if (count === 0) {
        console.log('[MongoDB] Auto-seeding authentic scriptures into database...');
        const runSeed = require('../../scripts/seedDataFunc');
        await runSeed();
      }
    } catch (seedErr) {
      console.warn('[MongoDB] Auto-seed notice:', seedErr.message);
    }

    return conn.connection;
  } catch (memErr) {
    console.warn(`[MongoDB Warning] Could not start embedded database: ${memErr.message}`);
    return null;
  }
};

const getDbHealth = async () => {
  const readyState = mongoose.connection.readyState;
  const connected = readyState === 1;
  let pingOk = false;

  if (connected && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping();
      pingOk = true;
    } catch {
      pingOk = false;
    }
  }

  return {
    readyState,
    connected,
    pingOk,
    isMemoryFallback,
    host: mongoose.connection.host || null,
    name: mongoose.connection.name || null,
  };
};

const disconnectDB = async () => {
  if (isConnected || mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    isConnected = false;
    if (mongoMemoryInstance) {
      await mongoMemoryInstance.stop();
      mongoMemoryInstance = null;
    }
    isMemoryFallback = false;
    console.log('[MongoDB] Disconnected.');
  }
};

module.exports = {
  connectDB,
  disconnectDB,
  getDbHealth,
  isConnected: () => isConnected && mongoose.connection.readyState === 1,
};
