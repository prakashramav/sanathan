import test from 'node:test';
import assert from 'node:assert/strict';
import { api, extractApiError } from '../services/api.js';

function createMockFetch({ status = 200, ok = true, body = { success: true, data: {} }, contentType = 'application/json', throwError = null }) {
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    if (throwError) throw throwError;
    return {
      status,
      ok,
      headers: {
        get(name) {
          return name.toLowerCase() === 'content-type' ? contentType : null;
        },
      },
      async json() {
        if (typeof body === 'string') throw new SyntaxError('Unexpected token');
        return body;
      },
      async text() {
        return typeof body === 'string' ? body : JSON.stringify(body);
      },
    };
  };
  return calls;
}

test('api.get sends credentials: include without reading localStorage token and returns JSON payload', async () => {
  const calls = createMockFetch({
    status: 200,
    ok: true,
    body: { success: true, data: { categories: [{ name: 'Itihasas' }] } },
  });

  const res = await api.get('/categories');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.credentials, 'include');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(res.success, true);
  assert.equal(res.data.categories[0].name, 'Itihasas');
});

test('api.post, put, patch, and delete serialize payloads and include credentials cleanly', async () => {
  const calls = createMockFetch({ status: 200, ok: true, body: { success: true, data: { updated: true } } });

  await api.post('/user/notes', { noteText: 'New' });
  await api.put('/auth/profile', { name: 'Updated' });
  await api.patch('/user/notes/1', { noteText: 'Patched' });
  await api.delete('/user/notes/1');

  assert.deepEqual(
    calls.map((c) => c.options.method),
    ['POST', 'PUT', 'PATCH', 'DELETE']
  );
  assert.equal(calls[2].options.body, JSON.stringify({ noteText: 'Patched' }));
  assert.equal(calls[3].options.body, undefined);
  for (const call of calls) {
    assert.equal(call.options.credentials, 'include');
  }
});

test('api.get NEVER silently returns mock fallback data on HTTP 500 or network error', async () => {
  createMockFetch({
    status: 500,
    ok: false,
    body: { success: false, error: { code: 'DB_DOWN', message: 'Database unavailable' } },
  });

  const httpErr = await api.get('/scriptures');
  assert.equal(httpErr.success, false);
  assert.equal(httpErr.status, 500);
  assert.equal(httpErr.data, null);
  assert.equal(httpErr.error.code, 'DB_DOWN');
  assert.equal(extractApiError(httpErr), 'Database unavailable');

  createMockFetch({ throwError: new Error('ECONNREFUSED') });
  const netErr = await api.get('/categories');
  assert.equal(netErr.success, false);
  assert.equal(netErr.status, 0);
  assert.equal(netErr.error.code, 'NETWORK_ERROR');
  assert.match(netErr.error.message, /ECONNREFUSED/);
});

test('api handles non-JSON error responses safely without crashing', async () => {
  createMockFetch({
    status: 502,
    ok: false,
    contentType: 'text/html',
    body: 'Bad Gateway',
  });

  const res = await api.get('/scriptures/bhagavad-gita');
  assert.equal(res.success, false);
  assert.equal(res.status, 502);
  assert.equal(res.error.message, 'Bad Gateway');
});

test('api handles AbortError and request timeouts via AbortController cleanly', async () => {
  const abortErr = new Error('The operation was aborted');
  abortErr.name = 'AbortError';
  createMockFetch({ throwError: abortErr });

  const abortedRes = await api.get('/search?q=karma');
  assert.equal(abortedRes.success, false);
  assert.equal(abortedRes.error.code, 'REQUEST_ABORTED');

  global.fetch = (_url, options) =>
    new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const err = new Error('Timed out');
        err.name = 'AbortError';
        reject(err);
      });
    });

  const timedOutRes = await api.get('/search?q=karma', { timeoutMs: 25 });
  assert.equal(timedOutRes.success, false);
  assert.equal(timedOutRes.error.code, 'REQUEST_TIMEOUT');
});
