const express = require('express');
const router = express.Router();
const config = require('../config/env');
const { optionalAuthenticate, authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { aiLimiter } = require('../middleware/rateLimiter');
const { errorResponse } = require('../utils/response');

async function proxyToAi(req, res, path, method = 'GET', body = null) {
  try {
    const url = new URL(path, config.aiServiceUrl);
    if (method === 'GET' && req.query) {
      Object.entries(req.query).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          url.searchParams.append(key, String(val));
        }
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const options = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Token': config.aiServiceKey,
      },
      signal: controller.signal,
    };
    if (body && (method === 'POST' || method === 'PUT')) {
      options.body = JSON.stringify(body);
    }

    const aiRes = await fetch(url.toString(), options);
    clearTimeout(timeout);

    const data = await aiRes.json();
    return res.status(aiRes.status).json(data);
  } catch (err) {
    console.warn(`[AI Proxy Notice] Unavailable at ${path}:`, err.message);
    return errorResponse(
      res,
      'Sanatana Dharma AI service is temporarily unavailable. Please verify that the Python FastAPI service is running.',
      503,
      'AI_SERVICE_UNAVAILABLE'
    );
  }
}

router.post('/chat', optionalAuthenticate, aiLimiter, (req, res) => {
  if (!req.body || !req.body.message || typeof req.body.message !== 'string' || req.body.message.trim().length < 2) {
    return errorResponse(res, 'A valid question message (minimum 2 characters) is required.', 400, 'INVALID_AI_QUERY');
  }
  return proxyToAi(req, res, '/ai/chat', 'POST', req.body);
});

router.get('/explain-verse', optionalAuthenticate, aiLimiter, (req, res) => {
  if (!req.query.ref || typeof req.query.ref !== 'string') {
    return errorResponse(res, 'Query parameter "ref" (e.g., BG 2.47) is required.', 400, 'INVALID_VERSE_REF');
  }
  return proxyToAi(req, res, '/ai/explain-verse', 'GET');
});

router.get('/semantic-search', optionalAuthenticate, aiLimiter, (req, res) => {
  if (!req.query.q || typeof req.query.q !== 'string' || req.query.q.trim().length < 2) {
    return errorResponse(res, 'Query parameter "q" (minimum 2 characters) is required.', 400, 'INVALID_SEMANTIC_QUERY');
  }
  return proxyToAi(req, res, '/ai/semantic-search', 'GET');
});

router.get('/cross-compare', optionalAuthenticate, aiLimiter, (req, res) => {
  if (!req.query.theme || typeof req.query.theme !== 'string' || req.query.theme.trim().length < 2) {
    return errorResponse(res, 'Query parameter "theme" (minimum 2 characters) is required.', 400, 'INVALID_COMPARE_THEME');
  }
  return proxyToAi(req, res, '/ai/cross-compare', 'GET');
});

router.post('/reindex', authenticate, requireRoles('admin', 'super_admin'), (req, res) => {
  return proxyToAi(req, res, '/ai/reindex', 'POST');
});

router.get('/health', (req, res) => {
  return proxyToAi(req, res, '/ai/health', 'GET');
});

module.exports = router;
