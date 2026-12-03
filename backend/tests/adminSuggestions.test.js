const request = require('supertest');
const app = require('../src/app');
const adminApp = require('../src/adminApp');
const runSeed = require('../scripts/seedDataFunc');

describe('Dedicated Admin Server, User Counts & Book Suggestions Lifecycle', () => {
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
    expect(analyticsRes.body.data.metrics.openBookSuggestions).toBe(0);
  });

  test('Reader submits book suggestions on Public API and Admin reads & updates them on Dedicated Admin Server', async () => {
    // 1. Registered reader submits a book suggestion on Public API
    const userLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@sanatana-dharma.org', password: 'User@Sanatana2026' });
    const userToken = userLogin.body.data.token;

    const createRes = await request(app)
      .post('/api/v1/suggestions')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        bookTitle: 'Vivekachudamani',
        authorOrTradition: 'Adi Shankaracharya',
        preferredLanguage: 'te',
        category: 'Darshana / Vedanta',
        sourceLinkOrEdition: 'Gita Press Gorakhpur Edition',
        reason: 'Requested Telugu meaning and commentary alongside Sanskrit.',
      });

    expect(createRes.status).toBe(201);
    const suggestionId = createRes.body.data.suggestion._id;
    expect(createRes.body.data.suggestion.status).toBe('NEW');
    expect(createRes.body.data.suggestion.submitterEmail).toBe('user@sanatana-dharma.org');

    // Reader can view their own submitted suggestions
    const mineRes = await request(app)
      .get('/api/v1/suggestions/mine')
      .set('Authorization', `Bearer ${userToken}`);
    expect(mineRes.status).toBe(200);
    expect(mineRes.body.data.suggestions.length).toBe(1);
    expect(mineRes.body.data.suggestions[0].bookTitle).toBe('Vivekachudamani');

    // Non-admin user cannot view or update admin suggestions inbox
    const blockedInbox = await request(adminApp)
      .get('/api/v1/admin/suggestions')
      .set('Authorization', `Bearer ${userToken}`);
    expect(blockedInbox.status).toBe(403);

    // 2. Admin reads & updates book suggestion via Dedicated Admin Server
    const adminLogin = await request(adminApp)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanatana-dharma.org', password: 'Admin@Sanatana2026' });
    const adminToken = adminLogin.body.data.token;

    const listRes = await request(adminApp)
      .get('/api/v1/admin/suggestions?status=NEW')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.suggestions.length).toBe(1);
    expect(listRes.body.data.countsByStatus.NEW).toBe(1);

    const updateRes = await request(adminApp)
      .patch(`/api/v1/admin/suggestions/${suggestionId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'PLANNED',
        adminNotes: 'Queued for Advaita Vedanta corpus ingestion.',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.suggestion.status).toBe('PLANNED');
    expect(updateRes.body.data.suggestion.adminNotes).toBe('Queued for Advaita Vedanta corpus ingestion.');
  });
});
