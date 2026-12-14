import test from 'node:test';
import assert from 'node:assert/strict';
import { api, subscribeUnauthorized } from '../services/api.js';
import {
  deriveAuthFlags,
  isSessionInvalidationEvent,
  isPublicGuestRoute,
  sanitizeRedirectPath,
} from '../utils/authHelpers.js';

function mockFetchResponse(status, ok, body) {
  global.fetch = async () => ({
    status,
    ok,
    headers: {
      get(name) {
        return name.toLowerCase() === 'content-type' ? 'application/json' : null;
      },
    },
    async json() {
      return body;
    },
  });
}

test('deriveAuthFlags accurately maps premium, editorial reviewer, and admin permissions', () => {
  assert.deepEqual(deriveAuthFlags(null), { isPremium: false, isAdmin: false, isReviewer: false });
  assert.deepEqual(deriveAuthFlags({ role: 'user' }), { isPremium: false, isAdmin: false, isReviewer: false });
  assert.deepEqual(deriveAuthFlags({ role: 'reviewer' }), { isPremium: false, isAdmin: false, isReviewer: true });
  assert.deepEqual(deriveAuthFlags({ role: 'premium_user' }), { isPremium: true, isAdmin: false, isReviewer: false });
  assert.deepEqual(deriveAuthFlags({ role: 'admin' }), { isPremium: true, isAdmin: true, isReviewer: true });
  assert.deepEqual(deriveAuthFlags({ role: 'premium_user', entitlement: { isPro: false } }), {
    isPremium: false,
    isAdmin: false,
    isReviewer: false,
  });
  assert.deepEqual(deriveAuthFlags({ role: 'user', entitlement: { isPro: true } }), {
    isPremium: true,
    isAdmin: false,
    isReviewer: false,
  });
});

test('isSessionInvalidationEvent distinguishes expired/revoked tokens from anonymous 401 probes', () => {
  assert.equal(isSessionInvalidationEvent({ status: 401, code: 'UNAUTHORIZED' }, false), false);
  assert.equal(isSessionInvalidationEvent({ status: 401, code: 'TOKEN_EXPIRED' }, false), true);
  assert.equal(isSessionInvalidationEvent({ status: 401, code: 'TOKEN_REVOKED' }, false), true);
  assert.equal(isSessionInvalidationEvent({ status: 401, code: 'UNAUTHORIZED' }, true), true);
});

test('subscribeUnauthorized fires on protected 401 responses but skips /auth/login and /auth/register', async () => {
  const received = [];
  const unsubscribe = subscribeUnauthorized((ev) => received.push(ev));

  mockFetchResponse(401, false, {
    success: false,
    error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
  });
  await api.post('/auth/login', { email: 'user@example.com', password: 'wrong' });
  assert.equal(received.length, 0);

  mockFetchResponse(401, false, {
    success: false,
    error: { code: 'TOKEN_REVOKED', message: 'Session has been logged out or revoked.' },
  });
  await api.get('/user/bookmarks');
  assert.equal(received.length, 1);
  assert.equal(received[0].code, 'TOKEN_REVOKED');
  assert.equal(received[0].endpoint, '/user/bookmarks');

  unsubscribe();
});

test('isPublicGuestRoute and sanitizeRedirectPath enforce landing/auth-only guest surface safely', () => {
  assert.equal(isPublicGuestRoute('/'), true);
  assert.equal(isPublicGuestRoute('/auth/login'), true);
  assert.equal(isPublicGuestRoute('/auth/register'), true);
  assert.equal(isPublicGuestRoute('/auth/login/'), true);

  assert.equal(isPublicGuestRoute('/scriptures'), false);
  assert.equal(isPublicGuestRoute('/scriptures/bhagavad-gita'), false);
  assert.equal(isPublicGuestRoute('/search'), false);
  assert.equal(isPublicGuestRoute('/dashboard'), false);
  assert.equal(isPublicGuestRoute('/about'), false);

  assert.equal(sanitizeRedirectPath('/scriptures/rigveda-samhita/chapter/1'), '/scriptures/rigveda-samhita/chapter/1');
  assert.equal(sanitizeRedirectPath('//evil.example/phish'), '/dashboard');
  assert.equal(sanitizeRedirectPath('https://evil.example'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/auth/login'), '/dashboard');
});
