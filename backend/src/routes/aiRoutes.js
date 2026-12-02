const express = require('express');
const router = express.Router();
const config = require('../config/env');
const { authenticate } = require('../middleware/authMiddleware');
const { requireRoles } = require('../middleware/roleMiddleware');
const { aiLimiter, aiReaderLimiter } = require('../middleware/rateLimiter');
const { errorResponse } = require('../utils/response');

async function proxyToAi(req, res, path, method = 'GET', body = null, timeoutMs = 20000) {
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
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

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

async function proxyBinaryToAi(req, res, path, timeoutMs = 80000) {
  try {
    const url = new URL(path, config.aiServiceUrl);
    if (req.query) {
      Object.entries(req.query).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          url.searchParams.append(key, String(val));
        }
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    const aiRes = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'X-Service-Token': config.aiServiceKey,
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!aiRes.ok) {
      const errBody = await aiRes.text();
      try {
        return res.status(aiRes.status).json(JSON.parse(errBody));
      } catch {
        return errorResponse(res, errBody || 'Audio synthesis failed.', aiRes.status, 'TTS_FAILED');
      }
    }

    const buffer = Buffer.from(await aiRes.arrayBuffer());
    const contentType = aiRes.headers.get('content-type') || 'audio/mpeg';
    const voiceHeader = aiRes.headers.get('x-tts-voice');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', aiRes.headers.get('cache-control') || 'public, max-age=86400');
    if (voiceHeader) {
      res.setHeader('X-TTS-Voice', voiceHeader);
    }
    return res.status(200).send(buffer);
  } catch (err) {
    console.warn(`[AI Audio Proxy Notice] Unavailable at ${path}:`, err.message);
    return errorResponse(
      res,
      'Neural speech synthesis service is temporarily unavailable.',
      503,
      'AI_SERVICE_UNAVAILABLE'
    );
  }
}

router.get('/health', (req, res) => {
  return proxyToAi(req, res, '/ai/health', 'GET');
});

// Require signed-in user for all scripture AI chat, explanation, semantic search, translation, and TTS endpoints
router.use(authenticate);

router.post('/chat', aiLimiter, (req, res) => {
  if (!req.body || !req.body.message || typeof req.body.message !== 'string' || req.body.message.trim().length < 2) {
    return errorResponse(res, 'A valid question message (minimum 2 characters) is required.', 400, 'INVALID_AI_QUERY');
  }
  return proxyToAi(req, res, '/ai/chat', 'POST', req.body);
});

router.get('/semantic-search', aiLimiter, (req, res) => {
  if (!req.query.q || typeof req.query.q !== 'string' || req.query.q.trim().length < 2) {
    return errorResponse(res, 'Query parameter "q" (minimum 2 characters) is required.', 400, 'INVALID_SEMANTIC_QUERY');
  }
  return proxyToAi(req, res, '/ai/semantic-search', 'GET');
});

router.get('/cross-compare', aiLimiter, (req, res) => {
  if (!req.query.theme || typeof req.query.theme !== 'string' || req.query.theme.trim().length < 2) {
    return errorResponse(res, 'Query parameter "theme" (minimum 2 characters) is required.', 400, 'INVALID_COMPARE_THEME');
  }
  return proxyToAi(req, res, '/ai/cross-compare', 'GET');
});

router.post('/reindex', requireRoles('admin', 'super_admin'), (req, res) => {
  return proxyToAi(req, res, '/ai/reindex', 'POST');
});

router.get('/languages', (req, res) => {
  return proxyToAi(req, res, '/ai/languages', 'GET');
});

router.post('/translate-passage', aiReaderLimiter, (req, res) => {
  if (!req.body || !req.body.targetLanguage || typeof req.body.targetLanguage !== 'string') {
    return errorResponse(res, 'Parameter "targetLanguage" (e.g., hi, te, ta, kn, ml, bn) is required.', 400, 'INVALID_TARGET_LANGUAGE');
  }
  return proxyToAi(req, res, '/ai/translate-passage', 'POST', req.body, 60000);
});

router.post('/translate-batch', aiReaderLimiter, (req, res) => {
  if (!req.body || !req.body.targetLanguage || !Array.isArray(req.body.items)) {
    return errorResponse(res, 'Parameters "targetLanguage" and "items" array are required.', 400, 'INVALID_BATCH_TRANSLATE');
  }
  return proxyToAi(req, res, '/ai/translate-batch', 'POST', req.body, 60000);
});

router.get('/tts/voices', (req, res) => {
  return proxyToAi(req, res, '/ai/tts/voices', 'GET');
});

router.get('/tts', aiReaderLimiter, (req, res) => {
  if (!req.query.text || typeof req.query.text !== 'string' || !req.query.text.trim()) {
    return errorResponse(res, 'Query parameter "text" is required for speech playback.', 400, 'INVALID_TTS_TEXT');
  }
  return proxyBinaryToAi(req, res, '/ai/tts');
});

module.exports = router;
