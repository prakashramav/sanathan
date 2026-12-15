#!/usr/bin/env node
/**
 * Crash-safe atomic MongoDB snapshot & SHA-256 checksum verifier.
 * Uses pure Node streaming + gzip so it works identically on Windows/Linux without external mongodump.
 *
 * Usage:
 *   node scripts/backupDatabase.js               # Backs up user, subscription, payment, and catalog collections
 *   node scripts/backupDatabase.js --full        # Includes multi-million-row corpus collections
 *   node scripts/backupDatabase.js --verify <dir>
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const mongoose = require('mongoose');
const config = require('../src/config/env');

const CRITICAL_COLLECTIONS = [
  'users',
  'subscriptions',
  'payments',
  'readingprogresses',
  'useraitranslations',
  'bookmarks',
  'bookmarkcollections',
  'personalnotes',
  'plans',
  'readingplans',
  'auditlogs',
  'scripturecategories',
  'scriptures',
  'editions',
  'sections',
  'chapters',
  'sourceregistries',
  'ingestionbatches',
  'ai_translations_cache',
];

const CORPUS_COLLECTIONS = [
  'passages',
  'translations',
  'commentaries',
  'contentversions',
  'contentreviews',
  'audiorecordings',
];

async function exportCollectionToGzipNdjson(db, collectionName, outPath) {
  const tmpPath = `${outPath}.tmp`;
  const hash = crypto.createHash('sha256');
  const gzip = zlib.createGzip({ level: 6 });
  const outStream = fs.createWriteStream(tmpPath);
  const { Readable } = require('stream');
  let count = 0;

  const cursor = db.collection(collectionName).find({}).batchSize(100);

  async function* docLines() {
    for await (const doc of cursor) {
      count += 1;
      const buf = Buffer.from(`${JSON.stringify(doc)}\n`, 'utf8');
      hash.update(buf);
      yield buf;
    }
  }

  try {
    await pipeline(Readable.from(docLines()), gzip, outStream);
    fs.renameSync(tmpPath, outPath);
    return {
      collection: collectionName,
      file: path.basename(outPath),
      count,
      bytes: fs.statSync(outPath).size,
      ndjsonSha256: hash.digest('hex'),
    };
  } finally {
    await cursor.close().catch(() => {});
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  }
}

async function verifyBackupDir(targetDir) {
  const manifestPath = path.join(targetDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest not found in ${targetDir}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const verified = [];

  for (const item of manifest.collections || []) {
    const filePath = path.join(targetDir, item.file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing backup archive file: ${filePath}`);
    }
    const hash = crypto.createHash('sha256');
    let count = 0;
    const gunzip = zlib.createGunzip();
    const readStream = fs.createReadStream(filePath);

    await new Promise((resolve, reject) => {
      gunzip.on('data', (chunk) => {
        hash.update(chunk);
        for (let i = 0; i < chunk.length; i += 1) {
          if (chunk[i] === 0x0a) count += 1;
        }
      });
      gunzip.on('end', () => {
        resolve();
      });
      gunzip.on('error', reject);
      readStream.on('error', reject);
      readStream.pipe(gunzip);
    });

    const actualSha = hash.digest('hex');
    if (actualSha !== item.ndjsonSha256 || count !== item.count) {
      throw new Error(
        `Checksum or count mismatch for ${item.collection}: expected (${item.count}, ${item.ndjsonSha256}), got (${count}, ${actualSha})`
      );
    }
    verified.push({ collection: item.collection, count, ok: true });
  }

  return { ok: true, backupDir: targetDir, collections: verified };
}

function pruneOldBackups(rootDir, keepLatest = 7) {
  if (!fs.existsSync(rootDir)) return 0;
  const dirs = fs
    .readdirSync(rootDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}/.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();

  let pruned = 0;
  for (const oldDir of dirs.slice(keepLatest)) {
    fs.rmSync(path.join(rootDir, oldDir), { recursive: true, force: true });
    pruned += 1;
  }
  return pruned;
}

async function runBackup({
  mongodbUri = config.mongodbUri,
  backupRoot = path.resolve(__dirname, '../../backups'),
  includeFullCorpus = false,
  keepLatest = 7,
} = {}) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotDir = path.join(backupRoot, stamp);
  fs.mkdirSync(snapshotDir, { recursive: true });

  const ownConnection = mongoose.connection.readyState !== 1;
  if (ownConnection) {
    await mongoose.connect(mongodbUri, { serverSelectionTimeoutMS: 5000 });
  }

  try {
    const db = mongoose.connection.db;
    const existingNames = new Set((await db.listCollections().toArray()).map((c) => c.name));
    const targetList = includeFullCorpus
      ? [...CRITICAL_COLLECTIONS, ...CORPUS_COLLECTIONS]
      : CRITICAL_COLLECTIONS;

    const results = [];
    for (const colName of targetList) {
      if (!existingNames.has(colName)) continue;
      const outPath = path.join(snapshotDir, `${colName}.ndjson.gz`);
      results.push(await exportCollectionToGzipNdjson(db, colName, outPath));
    }

    const manifest = {
      createdAt: new Date().toISOString(),
      database: db.databaseName,
      includeFullCorpus,
      collections: results,
    };
    const manifestTmp = path.join(snapshotDir, 'manifest.json.tmp');
    const manifestPath = path.join(snapshotDir, 'manifest.json');
    fs.writeFileSync(manifestTmp, JSON.stringify(manifest, null, 2));
    fs.renameSync(manifestTmp, manifestPath);

    const pruned = pruneOldBackups(backupRoot, keepLatest);
    return { snapshotDir, manifest, pruned };
  } catch (err) {
    fs.rmSync(snapshotDir, { recursive: true, force: true });
    throw err;
  } finally {
    if (ownConnection) {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const verifyIdx = args.indexOf('--verify');
  if (verifyIdx !== -1 && args[verifyIdx + 1]) {
    verifyBackupDir(path.resolve(args[verifyIdx + 1]))
      .then((res) => {
        console.log('[Backup Verify OK]', JSON.stringify(res));
        process.exit(0);
      })
      .catch((err) => {
        console.error('[Backup Verify FAILED]', err.message);
        process.exit(1);
      });
  } else {
    const includeFullCorpus = args.includes('--full');
    runBackup({ includeFullCorpus })
      .then(({ snapshotDir, manifest, pruned }) => {
        console.log(
          `[Backup Complete] ${snapshotDir} (${manifest.collections.length} collections archived, ${pruned} stale snapshots pruned).`
        );
        process.exit(0);
      })
      .catch((err) => {
        console.error('[Backup FAILED]', err.message);
        process.exit(1);
      });
  }
}

module.exports = {
  CRITICAL_COLLECTIONS,
  CORPUS_COLLECTIONS,
  runBackup,
  verifyBackupDir,
  pruneOldBackups,
};
