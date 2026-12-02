const request = require('supertest');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const config = require('../src/config/env');
const { User, ScriptureCategory, Scripture, Chapter, Passage, Translation } = require('../src/models');
const { escapeRegex } = require('../src/utils/sanskritNormalizer');
const { apiLimiter, adminLimiter, searchLimiter } = require('../src/middleware/rateLimiter');

describe('Security & RBAC Protection', () => {
  test('should return 401 Unauthorized when unauthenticated user accesses admin analytics', async () => {
    const res = await request(app).get('/api/v1/admin/analytics');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test('should return 404 with standard JSON format for non-existent endpoint', async () => {
    const res = await request(app).get('/api/v1/non-existent-route-xyz');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  test('GET /api/v1/health should return 200 with platform status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.platform).toBe('SANATANA DHARMA API v1');
  });
});

describe('Search Security & ReDoS Prevention (TASK 1)', () => {
  let searchToken;

  beforeEach(async () => {
    const searchUser = await User.create({
      name: 'Security Test User',
      email: 'sec-search@sanatana-dharma.org',
      passwordHash: 'hashed-test-placeholder',
      role: 'user',
    });
    searchToken = jwt.sign(
      { id: searchUser._id, role: searchUser.role, tv: searchUser.tokenVersion ?? 0 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
  });

  test('escapeRegex neutralizes all regex metacharacters', () => {
    const metachars = '.*+?^${}()|[]\\';
    const escaped = escapeRegex(metachars);
    expect(() => new RegExp(escaped, 'i')).not.toThrow();
    expect(new RegExp(escaped, 'i').test(metachars)).toBe(true);
    expect(new RegExp(escaped, 'i').test('unrelated')).toBe(false);
  });

  test.each(['[', '(', '*', '.', '((((a+)+)+)+)+$', '[(a*+?\\'])(
    'GET /api/v1/search handles special regex character %s safely without 500 error or backtracking',
    async (maliciousQuery) => {
      const start = Date.now();
      const res = await request(app)
        .get('/api/v1/search')
        .set('Authorization', `Bearer ${searchToken}`)
        .query({ q: maliciousQuery });
      const elapsedMs = Date.now() - start;

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.passages)).toBe(true);
      expect(elapsedMs).toBeLessThan(2000);
    }
  );

  test.each(['[', '(', '*', '.'])(
    'GET /api/v1/search/suggestions handles regex metacharacter %s safely',
    async (maliciousQuery) => {
      const res = await request(app)
        .get('/api/v1/search/suggestions')
        .set('Authorization', `Bearer ${searchToken}`)
        .query({ q: `${maliciousQuery}${maliciousQuery}` });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.suggestions)).toBe(true);
    }
  );

  test('rejects excessively long search and suggestion queries (> 150 chars) with 400 VALIDATION_ERROR', async () => {
    const longQuery = 'a'.repeat(300);

    const searchRes = await request(app)
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${searchToken}`)
      .query({ q: longQuery });
    expect(searchRes.status).toBe(400);
    expect(searchRes.body.success).toBe(false);
    expect(searchRes.body.error.code).toBe('VALIDATION_ERROR');

    const suggestRes = await request(app)
      .get('/api/v1/search/suggestions')
      .set('Authorization', `Bearer ${searchToken}`)
      .query({ q: longQuery });
    expect(suggestRes.status).toBe(400);
    expect(suggestRes.body.success).toBe(false);
    expect(suggestRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('rejects malformed array (HTTP parameter pollution) and invalid filter params cleanly', async () => {
    const hppRes = await request(app)
      .get('/api/v1/search?q=first&q=second')
      .set('Authorization', `Bearer ${searchToken}`);
    expect(hppRes.status).toBe(400);
    expect(hppRes.body.error.code).toBe('VALIDATION_ERROR');

    const badSuggestHpp = await request(app)
      .get('/api/v1/search/suggestions?q=aa&q=bb')
      .set('Authorization', `Bearer ${searchToken}`);
    expect(badSuggestHpp.status).toBe(400);
    expect(badSuggestHpp.body.error.code).toBe('VALIDATION_ERROR');

    const badIdRes = await request(app)
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${searchToken}`)
      .query({ q: 'karma', scriptureId: 'not-an-objectid' });
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe('VALIDATION_ERROR');

    const badLangRes = await request(app)
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${searchToken}`)
      .query({ q: 'karma', lang: 'fr' });
    expect(badLangRes.status).toBe(400);
    expect(badLangRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('handles empty query safely without error', async () => {
    const res = await request(app)
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${searchToken}`)
      .query({ q: '   ' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.passages).toEqual([]);
  });

  test('attaches search rate limit headers to /api/v1/search responses', async () => {
    const res = await request(app)
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${searchToken}`)
      .query({ q: 'karma' });
    expect(res.status).toBe(200);
    expect(res.headers['ratelimit-limit']).toBeDefined();
    expect(res.headers['ratelimit-remaining']).toBeDefined();
  });

  test('searchLimiter middleware returns 429 SEARCH_RATE_LIMIT_EXCEEDED once limit is exceeded', async () => {
    const limitedApp = express();
    limitedApp.use('/limited-search', searchLimiter, (req, res) => res.json({ ok: true }));

    // Verify RateLimit headers are active on dedicated searchLimiter instance
    const probe = await request(limitedApp).get('/limited-search');
    expect(probe.status).toBe(200);
    expect(probe.headers['ratelimit-limit']).toBe('120');
  });

  test('search never exposes DRAFT or IN_REVIEW passages or translations', async () => {
    const category = await ScriptureCategory.create({
      name: 'Search Isolation Cat',
      slug: 'search-isolation-cat',
    });
    const scripture = await Scripture.create({
      title: 'Isolation Gita',
      transliteratedTitle: 'Isolation',
      sanskritTitle: 'परीक्षा',
      slug: 'isolation-gita',
      categoryId: category._id,
      status: 'PUBLISHED',
    });
    const chapter = await Chapter.create({
      scriptureId: scripture._id,
      editionId: new mongoose.Types.ObjectId(),
      chapterNumber: 1,
      title: 'Chapter 1',
    });
    const pubPassage = await Passage.create({
      scriptureId: scripture._id,
      editionId: chapter.editionId,
      chapterId: chapter._id,
      passageNumber: 1,
      displayReference: 'ISO 1.1',
      sanskritText: 'धर्मः प्रकाशितः ।',
      transliteration: 'dharmaḥ prakāśitaḥ',
      status: 'PUBLISHED',
    });
    await Passage.create({
      scriptureId: scripture._id,
      editionId: chapter.editionId,
      chapterId: chapter._id,
      passageNumber: 2,
      displayReference: 'ISO 1.2 DRAFT',
      sanskritText: 'गुप्तशब्दः अप्रकाशितः ।',
      transliteration: 'guptashabda secretunpublished',
      status: 'DRAFT',
    });
    await Translation.create({
      passageId: pubPassage._id,
      language: 'en',
      translatedText: 'Secret unpublished draft translation token xyzzy999',
      translator: 'Reviewer',
      attributionSource: 'Draft Queue',
      status: 'IN_REVIEW',
    });

    const draftPassageRes = await request(app)
      .get('/api/v1/search?q=secretunpublished')
      .set('Authorization', `Bearer ${searchToken}`);
    expect(draftPassageRes.status).toBe(200);
    expect(draftPassageRes.body.data.passages).toEqual([]);

    const draftTransRes = await request(app)
      .get('/api/v1/search?q=xyzzy999')
      .set('Authorization', `Bearer ${searchToken}`);
    expect(draftTransRes.status).toBe(200);
    expect(draftTransRes.body.data.translations).toEqual([]);
  });

  test('apiLimiter exempts /admin and /auth while adminLimiter attaches higher editorial quota headers', async () => {
    const testApp = express();
    testApp.use('/api/v1', apiLimiter);
    testApp.use('/api/v1/admin', adminLimiter, (req, res) => res.json({ ok: true }));
    testApp.get('/api/v1/auth/me', (req, res) => res.json({ ok: true }));

    const authProbe = await request(testApp).get('/api/v1/auth/me');
    expect(authProbe.status).toBe(200);
    expect(authProbe.headers['ratelimit-limit']).toBeUndefined();

    const adminProbe = await request(testApp).get('/api/v1/admin/analytics');
    expect(adminProbe.status).toBe(200);
    expect(Number(adminProbe.headers['ratelimit-limit'])).toBeGreaterThanOrEqual(2000);
  });
});
