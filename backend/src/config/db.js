const mongoose = require('mongoose');
const config = require('./env');

let isConnected = false;
let mongoMemoryInstance = null;

const connectDB = async () => {
  if (isConnected) {
    return mongoose.connection;
  }

  // 1. Try external / configured MongoDB URI
  try {
    const conn = await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: 2000,
    });
    isConnected = true;
    console.log(`[MongoDB] Connected successfully to ${conn.connection.host}/${conn.connection.name}`);
    return conn.connection;
  } catch (error) {
    console.log(`[MongoDB Notice] Local/Atlas MongoDB at ${config.mongodbUri} not detected (${error.message}).`);
  }

  // 2. Embedded in-memory MongoDB fallback
  try {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    console.log('[MongoDB] Starting embedded in-memory MongoDB instance for seamless zero-setup execution...');
    mongoMemoryInstance = await MongoMemoryServer.create();
    const uri = mongoMemoryInstance.getUri();
    const conn = await mongoose.connect(uri);
    isConnected = true;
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

const disconnectDB = async () => {
  if (isConnected) {
    await mongoose.disconnect();
    isConnected = false;
    if (mongoMemoryInstance) {
      await mongoMemoryInstance.stop();
    }
    console.log('[MongoDB] Disconnected.');
  }
};

module.exports = { connectDB, disconnectDB, isConnected: () => isConnected };
