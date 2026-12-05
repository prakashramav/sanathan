const request = require('supertest');
const app = require('../src/app');
const adminApp = require('../src/adminApp');
const runSeed = require('../scripts/seedDataFunc');

describe('Dedicated Admin Server, User Counts & Removed Service Isolation', () => {
  beforeEach(async () => {
    await runSeed();
  }, 30000);

  test('Dedicated Admin Server isolates admin control-plane routes and reports user counts + serverMeta', async () => {
    const adminHealth = await request(adminApp).get('/api/v1/health');
    expect(adminHealth.status).toBe(200);
    expect(adminHealth.body.role).toBe('admin-server');

    // Public reader routes must NOT be exposed on dedicated Admin Server
    const blockedPublicOnAdmin = await request(adminApp).get('/api/v1/scriptures');
    expect(blockedPublicOnAdmin.status).toBe(404);

    // Admin signs in and queries analytics from the dedicated Admin Server
    const adminLogin = await request(adminApp)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanatana-dharma.org', password: 'Admin@Sanatana2026' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.token;

    const analyticsRes = await request(adminApp)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.serverMeta.role).toBe('admin-server');
    expect(analyticsRes.body.data.metrics.totalUsers).toBeGreaterThanOrEqual(3);
    expect(analyticsRes.body.data.metrics.standardUsers).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.data.metrics.adminUsers).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.data.metrics.activeUsers7d).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.data.metrics.openBookSuggestions).toBeUndefined();
    expect(analyticsRes.body.data.metrics.totalBookSuggestions).toBeUndefined();
  });

  test('Removed endpoints (daily shloka, RAG AI chat/compare/search/reindex, and suggestions) are no longer exposed', async () => {
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanatana-dharma.org', password: 'Admin@Sanatana2026' });
    const adminToken = adminLogin.body.data.token;

    const removedEndpoints = [
      ['get', '/api/v1/passages/daily/shloka'],
      ['post', '/api/v1/ai/chat'],
      ['get', '/api/v1/ai/semantic-search?q=karma'],
      ['get', '/api/v1/ai/cross-compare?theme=karma'],
      ['post', '/api/v1/ai/reindex'],
      ['get', '/api/v1/suggestions/mine'],
      ['post', '/api/v1/suggestions'],
    ];

    for (const [method, url] of removedEndpoints) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(404);
    }

    const removedAdminSug = await request(adminApp)
      .get('/api/v1/admin/suggestions')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(removedAdminSug.status).toBe(404);
  });
});
