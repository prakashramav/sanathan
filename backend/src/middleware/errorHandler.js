const { errorResponse } = require('../utils/response');

const errorHandler = (err, req, res, next) => {
  console.error(`[Error] ${req.method} ${req.url}:`, err.stack || err.message);

  if (err.name === 'ValidationError') {
    const details = Object.keys(err.errors).map(field => ({
      field,
      message: err.errors[field].message,
    }));
    return errorResponse(res, 'Database validation error', 400, 'DB_VALIDATION_ERROR', details);
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return errorResponse(res, `Duplicate value entered for ${field}`, 409, 'DUPLICATE_KEY_ERROR');
  }

  if (err.name === 'CastError') {
    return errorResponse(res, `Invalid resource identifier: ${err.value}`, 400, 'INVALID_ID');
  }

  const status = err.statusCode || 500;

  // Never leak internal server exception details on 5xx responses in production
  const message =
    process.env.NODE_ENV === 'production' && status >= 500
      ? 'An unexpected internal server error occurred.'
      : err.message || 'Internal Server Error';

  return errorResponse(res, message, status, err.code || 'INTERNAL_SERVER_ERROR');
};

module.exports = errorHandler;
