const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { User } = require('../models');
const { errorResponse } = require('../utils/response');

function extractTokenFromRequest(req) {
  if (req.cookies && req.cookies.jwt && req.cookies.jwt !== 'none') {
    return req.cookies.jwt;
  }
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    const bearer = req.headers.authorization.split(' ')[1];
    if (bearer && bearer !== 'none') {
      return bearer;
    }
  }
  return null;
}

async function resolveAuthenticatedUser(token) {
  const decoded = jwt.verify(token, config.jwtSecret);
  const user = await User.findById(decoded.id).select('-passwordHash');

  if (!user || !user.isActive) {
    return {
      user: null,
      error: {
        status: 401,
        code: 'INVALID_USER',
        message: 'Account not found or has been deactivated.',
      },
    };
  }

  const currentTokenVersion = user.tokenVersion ?? 0;
  if (typeof decoded.tv !== 'number' || decoded.tv !== currentTokenVersion) {
    return {
      user: null,
      error: {
        status: 401,
        code: 'TOKEN_REVOKED',
        message: 'Session has been logged out or revoked. Please log in again.',
      },
    };
  }

  return { user, error: null };
}

const authenticate = async (req, res, next) => {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      return errorResponse(res, 'Authentication required. Please log in.', 401, 'UNAUTHORIZED');
    }

    const { user, error } = await resolveAuthenticatedUser(token);
    if (error) {
      return errorResponse(res, error.message, error.status, error.code);
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return errorResponse(res, 'Session token expired. Please log in again.', 401, 'TOKEN_EXPIRED');
    }
    return errorResponse(res, 'Invalid authentication token.', 401, 'INVALID_TOKEN');
  }
};

const optionalAuthenticate = async (req, res, next) => {
  try {
    const token = extractTokenFromRequest(req);
    if (token) {
      const { user } = await resolveAuthenticatedUser(token);
      if (user) {
        req.user = user;
      }
    }
  } catch {
    // Ignore invalid/expired optional tokens cleanly
  }
  next();
};

module.exports = {
  authenticate,
  optionalAuthenticate,
  extractTokenFromRequest,
};
