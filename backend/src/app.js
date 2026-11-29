const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const config = require('./config/env');
const apiRoutes = require('./routes');
const errorHandler = require('./middleware/errorHandler');
const { apiLimiter } = require('./middleware/rateLimiter');
const { errorResponse } = require('./utils/response');

const app = express();

// Security HTTP headers
app.use(helmet());

// CORS configuration
const devOrigins =
  config.nodeEnv !== 'production'
    ? [
        'http://localhost:3000',
        'http://localhost:3001',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:3001',
      ]
    : [];

const allowedOrigins = new Set([
  config.clientUrl,
  ...(Array.isArray(config.corsAllowedOrigins) ? config.corsAllowedOrigins : []),
  ...devOrigins,
]);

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
  })
);

// Body parsers and cookie parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser(config.cookieSecret));

// Request logging (omit in test mode)
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Rate limiting on public API
app.use('/api/v1', apiLimiter);

// API v1 routes
app.use('/api/v1', apiRoutes);

// Root route
app.get('/', (req, res) => {
  res.json({
    name: 'SANATANA DHARMA API',
    tagline: 'Discover the Wisdom. Understand the Scriptures. Preserve the Knowledge.',
    version: '1.0.0',
    documentation: '/api/v1/health',
  });
});

// 404 Catch-all handler
app.use((req, res) => {
  errorResponse(res, `Endpoint not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND');
});

// Central error handler
app.use(errorHandler);

module.exports = app;
