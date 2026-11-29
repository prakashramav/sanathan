const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { auditScriptureDatabase } = require('../src/services/scriptureAuditService');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/sanatana_dharma';
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

  try {
    const report = await auditScriptureDatabase();
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[Verify Scripture Data Error]:', err);
    process.exit(1);
  });
}

module.exports = main;
