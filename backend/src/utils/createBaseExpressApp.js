const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const config = require('../config/env');
const errorHandler = require('../middleware/errorHandler');
const { errorResponse } = require('./response');

function shouldCompressResponse(req, res) {
  if (req.headers['x-no-compression']) return false;
  if (req.path.startsWith('/api/v1/ai/tts')) return false;
  const contentType = String(res.getHeader('Content-Type') || '').toLowerCase();
  if (contentType.startsWith('audio/') || contentType.includes('text/event-stream')) {
    return false;
  }
  return compression.filter(req, res);
}

function buildAllowedOrigins() {
  const devOrigins =
    config.nodeEnv !== 'production'
      ? [
          'http://localhost:3000',
          'http://localhost:3001',
          'http://127.0.0.1:3000',
          'http://127.0.0.1:3001',
        ]
      : [];

  return new Set([
    config.clientUrl,
    ...(Array.isArray(config.corsAllowedOrigins) ? config.corsAllowedOrigins : []),
    ...devOrigins,
  ]);
}

function createBaseExpressApp({ serviceName = 'SANATANA DHARMA API', mountRoutes } = {}) {
  const app = express();
  const allowedOrigins = buildAllowedOrigins();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(compression({ threshold: 1024, filter: shouldCompressResponse }));

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
        } else {
          const corsError = new Error('Origin not allowed by CORS policy');
          corsError.statusCode = 403;
          corsError.code = 'CORS_ORIGIN_DENIED';
          callback(corsError);
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      exposedHeaders: ['X-TTS-Voice', 'X-TTS-Engine'],
    })
  );

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(cookieParser(config.cookieSecret));

  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  if (typeof mountRoutes === 'function') {
    mountRoutes(app);
  }

  app.get('/', (req, res) => {
    res.json({
      name: serviceName,
      tagline: 'Discover the Wisdom. Understand the Scriptures. Preserve the Knowledge.',
      version: '1.0.0',
      documentation: '/api/v1/health',
    });
  });

  app.use((req, res) => {
    errorResponse(res, `Endpoint not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND');
  });

  app.use(errorHandler);
  return app;
}

module.exports = createBaseExpressApp;
