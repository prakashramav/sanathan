const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const config = require('../src/config/env');
const { User, AuditLog } = require('../src/models');
const { normalizeSanskritSearch } = require('../src/utils/sanskritNormalizer');

describe('Sanskrit Normalizer Utility', () => {
  test('correctly normalizes IAST diacritics to ASCII search representation', () => {
    const input = 'karmaṇyevādhikāraste mā phaleṣu kadācana';
    const output = normalizeSanskritSearch(input);
    expect(output).toBe('karmanyevadhikaraste ma phalesu kadacana');
  });

  test('strips punctuation and dandas', () => {
    const input = 'धृतराष्ट्र उवाच । धर्मक्षेत्रे कुरुक्षेत्रे ॥ १-१ ॥';
    const output = normalizeSanskritSearch(input);
    expect(output).not.toContain('।');
    expect(output).not.toContain('॥');
  });
});

describe('Authentication, Cookies, CORS, Revocation & RBAC (/api/v1)', () => {
  test('should register a new user with HttpOnly cookie and hashed password omitted', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Sadhaka Ramesh',
        email: 'ramesh@example.com',
        password: 'SecurePassword123!',
        preferredLanguage: 'te',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('ramesh@example.com');
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const setCookieHeader = res.headers['set-cookie'];
    expect(Array.isArray(setCookieHeader)).toBe(true);
    const jwtCookie = setCookieHeader.find((c) => c.startsWith('jwt='));
    expect(jwtCookie).toBeDefined();
    expect(jwtCookie).toContain('HttpOnly');
    expect(jwtCookie).toContain('Path=/');
    expect(jwtCookie).toContain('SameSite=Lax');
  });

  test('should reject registration with invalid email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Invalid Email User',
        email: 'not-an-email',
        password: 'Short',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('should support case-insensitive login, HttpOnly cookie authentication, and reject invalid passwords', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Sanskrit Learner',
        email: 'Learner@Example.com',
        password: 'ValidPassword123!',
      });

    const wrongRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'learner@example.com',
        password: 'WrongPassword!',
      });
    expect(wrongRes.status).toBe(401);

    const agent = request.agent(app);
    const correctRes = await agent
      .post('/api/v1/auth/login')
      .send({
        email: 'LEARNER@example.com',
        password: 'ValidPassword123!',
      });
    expect(correctRes.status).toBe(200);
    expect(correctRes.body.data.token).toBeDefined();

    // Subsequent authenticated request relies strictly on HttpOnly cookie without Bearer header
    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('learner@example.com');
  });

  test('logout clears HttpOnly cookie and revokes active tokens server-side', async () => {
    const agent = request.agent(app);
    const regRes = await agent
      .post('/api/v1/auth/register')
      .send({
        name: 'Revocation Tester',
        email: 'revoke@example.com',
        password: 'ValidPassword123!',
      });

    expect(regRes.status).toBe(201);
    const issuedBearerToken = regRes.body.data.token;
    const rawCookieHeader = regRes.headers['set-cookie'][0].split(';')[0];

    const logoutRes = await agent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(200);
    const clearedCookie = logoutRes.headers['set-cookie']?.find((c) => c.startsWith('jwt='));
    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toMatch(/Expires=Thu, 01 Jan 1970/);

    // Both cookie-authenticated agent and stolen Bearer/Cookie replay must be rejected with TOKEN_REVOKED
    const afterLogoutAgent = await agent.get('/api/v1/auth/me');
    expect(afterLogoutAgent.status).toBe(401);

    const replayBearer = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${issuedBearerToken}`);
    expect(replayBearer.status).toBe(401);
    expect(replayBearer.body.error.code).toBe('TOKEN_REVOKED');

    const replayCookie = await request(app)
      .get('/api/v1/user/bookmarks')
      .set('Cookie', rawCookieHeader);
    expect(replayCookie.status).toBe(401);
    expect(replayCookie.body.error.code).toBe('TOKEN_REVOKED');

    const logoutAudit = await AuditLog.findOne({ action: 'USER_LOGOUT' });
    expect(logoutAudit).not.toBeNull();
  });

  test('rejects expired tokens and deactivated user accounts', async () => {
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Expiry User',
        email: 'expiry@example.com',
        password: 'ValidPassword123!',
      });

    const userId = regRes.body.data.user.id;
    const expiredToken = jwt.sign(
      { id: userId, role: 'user', tv: 0 },
      config.jwtSecret,
      { expiresIn: '-10s' }
    );

    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');

    await User.findByIdAndUpdate(userId, { isActive: false });

    const deactivatedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'expiry@example.com',
        password: 'ValidPassword123!',
      });
    expect(deactivatedLogin.status).toBe(403);
    expect(deactivatedLogin.body.error.code).toBe('ACCOUNT_DEACTIVATED');

    const deactivatedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${regRes.body.data.token}`);
    expect(deactivatedMe.status).toBe(401);
    expect(deactivatedMe.body.error.code).toBe('INVALID_USER');
  });

  test('CORS allows configured frontend origins with credentials and blocks untrusted origins', async () => {
    const allowedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3000');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const blockedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted-attacker.example');
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.code).toBe('CORS_ORIGIN_DENIED');
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('enforces authentication and RBAC across protected user, editorial, and admin routes', async () => {
    const unauthEndpoints = [
      ['get', '/api/v1/auth/me'],
      ['put', '/api/v1/auth/profile'],
      ['get', '/api/v1/user/bookmarks'],
      ['get', '/api/v1/user/notes'],
      ['get', '/api/v1/user/reading-plans'],
      ['get', '/api/v1/subscriptions/plans'],
      ['get', '/api/v1/subscriptions/status'],
      ['get', '/api/v1/admin/reviews'],
      ['get', '/api/v1/categories'],
      ['get', '/api/v1/scriptures'],
      ['get', '/api/v1/scriptures/featured'],
      ['get', '/api/v1/scriptures/bhagavad-gita'],
      ['get', '/api/v1/scriptures/bhagavad-gita/full'],
      ['get', '/api/v1/chapters/scripture/000000000000000000000001'],
      ['get', '/api/v1/passages/daily/shloka'],
      ['get', '/api/v1/translations/passage/000000000000000000000001'],
      ['get', '/api/v1/search?q=karma'],
      ['get', '/api/v1/search/suggestions?q=ka'],
      ['get', '/api/v1/ai/languages'],
      ['get', '/api/v1/ai/tts/voices'],
      ['get', '/api/v1/ai/tts?text=om'],
      ['post', '/api/v1/ai/chat'],
      ['post', '/api/v1/ai/translate-passage'],
      ['post', '/api/v1/ai/reindex'],
    ];

    for (const [method, url] of unauthEndpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
    }

    const userReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Standard Sadhaka',
        email: 'sadhaka@example.com',
        password: 'ValidPassword123!',
      });
    const userToken = userReg.body.data.token;

    const forbiddenForStandardUser = [
      ['get', '/api/v1/admin/analytics'],
      ['get', '/api/v1/admin/reviews'],
      ['post', '/api/v1/ai/reindex'],
      ['post', '/api/v1/scriptures'],
      ['post', '/api/v1/translations'],
    ];

    for (const [method, url] of forbiddenForStandardUser) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${userToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    // PUT /api/v1/auth/profile updates preferences safely without allowing role escalation
    const profileUpdate = await request(app)
      .put('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Sadhaka Updated',
        role: 'super_admin',
        preferences: { preferredLanguage: 'ta', scriptPreference: 'tamil', fontSize: 20 },
      });
    expect(profileUpdate.status).toBe(200);
    expect(profileUpdate.body.data.user.name).toBe('Sadhaka Updated');
    expect(profileUpdate.body.data.user.role).toBe('user');
    expect(profileUpdate.body.data.user.preferences.preferredLanguage).toBe('ta');
    expect(profileUpdate.body.data.user.preferences.scriptPreference).toBe('tamil');

    // Registration accepts any of the 21 supported Indian languages and 10 scripts
    const indicReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Kannada Reader',
        email: 'kannada@example.com',
        password: 'ValidPassword123!',
        preferredLanguage: 'kn',
        scriptPreference: 'kannada',
      });
    expect(indicReg.status).toBe(201);
    expect(indicReg.body.data.user.preferences.preferredLanguage).toBe('kn');
    expect(indicReg.body.data.user.preferences.scriptPreference).toBe('kannada');

    // CORS preflight OPTIONS check with allowed frontend origin
    const preflightRes = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST');
    expect([200, 204]).toContain(preflightRes.status);
    expect(preflightRes.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(preflightRes.headers['access-control-allow-credentials']).toBe('true');
  });
});
