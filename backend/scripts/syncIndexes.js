#!/usr/bin/env node
'use strict';

const mongoose = require('mongoose');
const config = require('../src/config/env');
const models = require('../src/models');

async function syncAllIndexes() {
  const ownConnection = mongoose.connection.readyState !== 1;
  if (ownConnection) {
    await mongoose.connect(config.mongodbUri, { serverSelectionTimeoutMS: 5000 });
  }

  try {
    const synced = [];
    for (const [name, Model] of Object.entries(models)) {
      await Model.createIndexes();
      synced.push(name);
    }

    const db = mongoose.connection.db;
    await db.collection('ai_translations_cache').createIndex(
      { passageId: 1, language: 1 },
      { unique: true, background: true }
    );
    synced.push('ai_translations_cache');
    return synced;
  } finally {
    if (ownConnection) {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

if (require.main === module) {
  syncAllIndexes()
    .then((synced) => {
      console.log(`[Indexes Synced] Verified ${synced.length} collections cleanly.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Indexes Sync FAILED]', err.message);
      process.exit(1);
    });
}

module.exports = { syncAllIndexes };
