const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';
const ADMIN_API_BASE_URL = process.env.NEXT_PUBLIC_ADMIN_API_URL || API_BASE_URL;
const DEFAULT_TIMEOUT_MS = 15000;

function resolveBaseUrl(endpoint = '') {
  return endpoint.startsWith('/admin') ? ADMIN_API_BASE_URL : API_BASE_URL;
}

const unauthorizedListeners = new Set();

export function subscribeUnauthorized(listener) {
  if (typeof listener !== 'function') return () => {};
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function isCredentialSubmissionEndpoint(endpoint = '') {
  return endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register');
}

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function getAdminApiBaseUrl() {
  return ADMIN_API_BASE_URL;
}

export function extractApiError(response, fallbackMessage = 'An unexpected error occurred.') {
  if (!response) return fallbackMessage;
  if (typeof response === 'string') return response;
  return response.error?.message || response.message || fallbackMessage;
}

function buildErrorResponse(status, code, message, details = null, data = null) {
  return {
    success: false,
    status,
    data,
    error: {
      code,
      message,
      details,
    },
  };
}

async function request(method, endpoint, data = undefined, options = {}) {
  const { headers: customHeaders = {}, timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, keepalive = false } = options;

  const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
  const headers = isFormData
    ? { ...customHeaders }
    : { 'Content-Type': 'application/json', ...customHeaders };

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const forwardAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      return buildErrorResponse(0, 'REQUEST_ABORTED', 'Request was aborted.');
    }
    externalSignal.addEventListener('abort', forwardAbort, { once: true });
  }

  const fetchOptions = {
    method,
    headers,
    credentials: 'include',
    signal: controller.signal,
    ...(keepalive ? { keepalive: true } : {}),
  };

  if (data !== undefined && method !== 'GET' && method !== 'HEAD') {
    fetchOptions.body = isFormData ? data : JSON.stringify(data);
  }

  try {
    const res = await fetch(`${resolveBaseUrl(endpoint)}${endpoint}`, fetchOptions);
    const contentType = res.headers?.get?.('content-type') || '';

    let payload = null;
    if (res.status !== 204) {
      if (contentType.includes('application/json')) {
        payload = await res.json().catch(() => null);
      } else {
        const text = await res.text().catch(() => '');
        if (text) {
          try {
            payload = JSON.parse(text);
          } catch {
            payload = { message: text };
          }
        }
      }
    }

    if (!res.ok) {
      const normalized = buildErrorResponse(
        res.status,
        payload?.error?.code || `HTTP_${res.status}`,
        payload?.error?.message || payload?.message || `Request failed with status ${res.status}.`,
        payload?.error?.details || null,
        payload?.data || null
      );

      if (res.status === 401 && !isCredentialSubmissionEndpoint(endpoint)) {
        const event = {
          status: 401,
          code: normalized.error.code,
          message: normalized.error.message,
          endpoint,
        };
        unauthorizedListeners.forEach((listener) => {
          try {
            listener(event);
          } catch {
            // Do not allow UI subscribers to break API error return values
          }
        });
      }

      return normalized;
    }

    if (payload && typeof payload === 'object' && 'success' in payload) {
      return {
        ...payload,
        status: res.status,
      };
    }

    return {
      success: true,
      status: res.status,
      data: payload,
      message: 'Success',
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      return buildErrorResponse(
        0,
        timedOut ? 'REQUEST_TIMEOUT' : 'REQUEST_ABORTED',
        timedOut ? 'Request timed out while waiting for the server.' : 'Request was cancelled.'
      );
    }

    return buildErrorResponse(
      0,
      'NETWORK_ERROR',
      err?.message || 'Unable to connect to the backend service.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', forwardAbort);
    }
  }
}

export const api = {
  get(endpoint, options) {
    return request('GET', endpoint, undefined, options);
  },

  post(endpoint, data, options) {
    return request('POST', endpoint, data, options);
  },

  put(endpoint, data, options) {
    return request('PUT', endpoint, data, options);
  },

  patch(endpoint, data, options) {
    return request('PATCH', endpoint, data, options);
  },

  delete(endpoint, options) {
    return request('DELETE', endpoint, undefined, options);
  },
};
