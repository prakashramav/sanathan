const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../src/app');
const config = require('../src/config/env');
const { User, ScriptureCategory, Scripture, Chapter, Passage, Subscription, Payment, ReadingProgress } = require('../src/models');
const {
  BoundedLruCache,
  singleflight,
  bumpCatalogVersion,
  clearL1Cache,
} = require('../src/services/cacheService');
const { runBackup, verifyBackupDir, pruneOldBackups } = require('../scripts/backupDatabase');

describe('100k Scale Architecture & Data Crash Prevention', () => {
  test('BoundedLruCache enforces maxEntries and maxBytes limits without unbounded heap growth', () => {
    const cache = new BoundedLruCache({ maxEntries: 3, maxBytes: 120 * 1024 });
    cache.set('k1', { text: 'a'.repeat(100) }, 60);
    cache.set('k2', { text: 'b'.repeat(100) }, 60);
    cache.set('k3', { text: 'c'.repeat(100) }, 60);
    // Access k1 so k2 becomes least-recently-used
    expect(cache.get('k1')).toEqual({ text: 'a'.repeat(100) });
    cache.set('k4', { text: 'd'.repeat(100) }, 60);

    expect(cache.get('k2')).toBeNull();
    expect(cache.get('k1')).not.toBeNull();
    expect(cache.get('k3')).not.toBeNull();
    expect(cache.get('k4')).not.toBeNull();
    expect(cache.stats().entries).toBe(3);

    // Oversized item (> maxBytes) should not blow up or evict everything
    expect(cache.set('huge', { text: 'x'.repeat(200 * 1024) }, 60)).toBe(false);
    expect(cache.stats().entries).toBe(3);
  });

  test('singleflight deduplicates concurrent cold-cache fetches into 1 upstream call', async () => {
    let calls = 0;
    const sharedFetch = () =>
      singleflight('chapter:cold:1', async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return { verses: [1, 2, 3] };
      });

    const results = await Promise.all(Array.from({ length: 12 }, () => sharedFetch()));
    expect(calls).toBe(1);
    results.forEach((r) => expect(r).toEqual({ verses: [1, 2, 3] }));
  });

  test('GET /api/v1/health/ready reports MongoDB & cache readiness accurately', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.db.connected).toBe(true);
    expect(res.body.db.pingOk).toBe(true);
    expect(res.body.cache).toBeDefined();
    expect(res.body.memory.heapUsedMB).toBeGreaterThan(0);
  });

  test('catalog caching returns consistent data and invalidates on admin/catalog writes', async () => {
    clearL1Cache();
    const user = await User.create({
      name: 'Reader Cache Test',
      email: 'cache-reader@sanatana-dharma.org',
      passwordHash: 'hash',
      role: 'admin',
    });
    const token = jwt.sign(
      { id: user._id, role: user.role, tv: user.tokenVersion ?? 0 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    const catA = await ScriptureCategory.create({ name: 'Vedas Cache', slug: 'vedas-cache', displayOrder: 1 });
    const firstList = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`);
    expect(firstList.status).toBe(200);
    expect(firstList.headers['cache-control']).toContain('public');
    expect(firstList.body.data.categories.some((c) => c.slug === 'vedas-cache')).toBe(true);

    // Direct DB mutation without cache invalidation serves L1 hit until bumpCatalogVersion is called
    await ScriptureCategory.create({ name: 'Upanishads Cache', slug: 'upanishads-cache', displayOrder: 2 });
    const staleCached = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`);
    expect(staleCached.body.data.categories.some((c) => c.slug === 'upanishads-cache')).toBe(false);

    await bumpCatalogVersion();
    const freshAfterBump = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`);
    expect(freshAfterBump.body.data.categories.some((c) => c.slug === 'upanishads-cache')).toBe(true);
    expect(catA._id).toBeDefined();
  });

  test('verifyRazorpayPayment is strictly idempotent under double-clicks and concurrent retries', async () => {
    const user = await User.create({
      name: 'Payment Idempotency User',
      email: 'pay-idem@sanatana-dharma.org',
      passwordHash: 'hash',
      role: 'user',
    });
    const token = jwt.sign(
      { id: user._id, role: user.role, tv: user.tokenVersion ?? 0 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    const payload = {
      razorpay_order_id: 'order_idem_100k',
      razorpay_payment_id: 'pay_idem_100k_unique',
      razorpay_signature: 'sig_dev_test',
      planId: 'monthly_pro',
    };

    const [r1, r2, r3] = await Promise.all([
      request(app).post('/api/v1/subscriptions/verify/razorpay').set('Authorization', `Bearer ${token}`).send(payload),
      request(app).post('/api/v1/subscriptions/verify/razorpay').set('Authorization', `Bearer ${token}`).send(payload),
      request(app).post('/api/v1/subscriptions/verify/razorpay').set('Authorization', `Bearer ${token}`).send(payload),
    ]);

    expect([r1.status, r2.status, r3.status]).toEqual([200, 200, 200]);

    const subCount = await Subscription.countDocuments({ userId: user._id, status: 'active' });
    const payCount = await Payment.countDocuments({ paymentId: 'pay_idem_100k_unique' });
    expect(subCount).toBe(1);
    expect(payCount).toBe(1);
  });

  test('concurrent first-time updateReadingProgress requests avoid E11000/VersionError crashes', async () => {
    const user = await User.create({
      name: 'Progress Race User',
      email: 'progress-race@sanatana-dharma.org',
      passwordHash: 'hash',
      role: 'user',
    });
    const token = jwt.sign(
      { id: user._id, role: user.role, tv: user.tokenVersion ?? 0 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
    const cat = await ScriptureCategory.create({ name: 'Race Cat', slug: 'race-cat' });
    const scripture = await Scripture.create({
      title: 'Race Gita',
      transliteratedTitle: 'Race Gita',
      sanskritTitle: 'गीता',
      slug: 'race-gita',
      categoryId: cat._id,
      totalPassages: 4,
      totalChapters: 1,
      status: 'PUBLISHED',
    });
    const editionId = new mongoose.Types.ObjectId();
    const ch = await Chapter.create({
      scriptureId: scripture._id,
      editionId,
      chapterNumber: 1,
      title: 'Ch 1',
    });
    const [p1, p2] = await Promise.all([
      Passage.create({
        scriptureId: scripture._id,
        editionId,
        chapterId: ch._id,
        passageNumber: 1,
        sanskritText: 'धर्मक्षेत्रे',
        transliteration: 'dharmakshetre',
        status: 'PUBLISHED',
      }),
      Passage.create({
        scriptureId: scripture._id,
        editionId,
        chapterId: ch._id,
        passageNumber: 2,
        sanskritText: 'कुरुक्षेत्रे',
        transliteration: 'kurukshetre',
        status: 'PUBLISHED',
      }),
    ]);

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/v1/user/progress')
        .set('Authorization', `Bearer ${token}`)
        .send({ scriptureId: String(scripture._id), chapterId: String(ch._id), passageId: String(p1._id), completed: true }),
      request(app)
        .post('/api/v1/user/progress')
        .set('Authorization', `Bearer ${token}`)
        .send({ scriptureId: String(scripture._id), chapterId: String(ch._id), passageId: String(p2._id), completed: true }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const saved = await ReadingProgress.findOne({ userId: user._id, scriptureId: scripture._id }).lean();
    expect(saved.completedPassages.length).toBe(2);
    expect(saved.percentCompleted).toBe(50);
  });

  test('backupDatabase creates verifiable SHA-256 gzip snapshots and detects tampering', async () => {
    await User.create({
      name: 'Backup Verify श्रीकृष्ण संस्कृत User',
      email: 'backup-verify@sanatana-dharma.org',
      passwordHash: 'hash',
      role: 'user',
    });

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sanathan-backup-'));
    try {
      const { snapshotDir, manifest } = await runBackup({ backupRoot: tmpRoot, keepLatest: 2 });
      expect(fs.existsSync(path.join(snapshotDir, 'manifest.json'))).toBe(true);
      expect(manifest.collections.some((c) => c.collection === 'users' && c.count >= 1)).toBe(true);

      const verified = await verifyBackupDir(snapshotDir);
      expect(verified.ok).toBe(true);

      // Simulate archive corruption and confirm verifyBackupDir catches it cleanly
      const usersArchive = path.join(snapshotDir, 'users.ndjson.gz');
      fs.writeFileSync(usersArchive, Buffer.from('corrupted-data'));
      await expect(verifyBackupDir(snapshotDir)).rejects.toThrow();

      // Verify retention pruning keeps only N snapshots
      fs.mkdirSync(path.join(tmpRoot, '2026-01-01T00-00-00-000Z'));
      fs.mkdirSync(path.join(tmpRoot, '2026-02-01T00-00-00-000Z'));
      const pruned = pruneOldBackups(tmpRoot, 2);
      expect(pruned).toBeGreaterThanOrEqual(1);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test('production env guard disables silent ephemeral in-memory DB fallback', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevAllow = process.env.ALLOW_MEMORY_DB_FALLBACK;
    jest.resetModules();
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.ALLOW_MEMORY_DB_FALLBACK;
      const prodEnv = require('../src/config/env');
      expect(prodEnv.allowMemoryDbFallback).toBe(false);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevAllow !== undefined) {
        process.env.ALLOW_MEMORY_DB_FALLBACK = prevAllow;
      } else {
        delete process.env.ALLOW_MEMORY_DB_FALLBACK;
      }
      jest.resetModules();
    }
  });
});
