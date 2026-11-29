const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const models = require('../src/models');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function syncAllIndexes() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/sanatana_dharma';
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

  try {
    const summary = {};
    for (const [name, Model] of Object.entries(models)) {
      await Model.syncIndexes();
      const indexes = await Model.collection.indexes();
      summary[name] = indexes.map((idx) => ({
        name: idx.name,
        key: idx.key,
        unique: Boolean(idx.unique),
      }));
    }
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  syncAllIndexes().catch((err) => {
    console.error('[Sync Indexes Error]:', err);
    process.exit(1);
  });
}

module.exports = syncAllIndexes;
