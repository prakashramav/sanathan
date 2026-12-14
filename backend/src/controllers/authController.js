const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { User, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');
const { extractTokenFromRequest } = require('../middleware/authMiddleware');
const { resolveUserEntitlement } = require('../utils/entitlements');

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function parseDurationMs(duration) {
  if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
    return duration;
  }
  if (typeof duration !== 'string') {
    return SEVEN_DAYS_MS;
  }
  const match = duration.trim().match(/^(\d+)\s*(ms|s|m|h|d)$/i);
  if (!match) {
    return SEVEN_DAYS_MS;
  }
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

function getBaseCookieOptions() {
  return {
    httpOnly: true,
    path: '/',
    secure: Boolean(config.cookieSecure),
    sameSite: config.cookieSameSite || 'lax',
  };
}

const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      role: user.role,
      tv: user.tokenVersion ?? 0,
    },
    config.jwtSecret,
    {
      expiresIn: config.jwtExpiresIn,
    }
  );
};

async function serializeAuthUser(user) {
  const plain = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  const entitlement = await resolveUserEntitlement(user);
  return {
    _id: plain._id,
    id: plain._id,
    name: plain.name,
    email: plain.email,
    role: plain.role,
    preferences: plain.preferences,
    entitlement,
  };
}

const sendTokenResponse = async (user, statusCode, res, message = 'Success') => {
  const token = generateToken(user);
  const maxAgeMs = parseDurationMs(config.jwtExpiresIn);

  res.cookie('jwt', token, {
    ...getBaseCookieOptions(),
    maxAge: maxAgeMs,
    expires: new Date(Date.now() + maxAgeMs),
  });

  const userPayload = await serializeAuthUser(user);

  return successResponse(
    res,
    {
      user: userPayload,
      token,
    },
    message,
    statusCode
  );
};

const register = async (req, res, next) => {
  try {
    const { name, email, password, preferredLanguage, scriptPreference } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return errorResponse(res, 'An account with this email address already exists.', 409, 'USER_EXISTS');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const user = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'user',
      preferences: {
        preferredLanguage: preferredLanguage || 'en',
        scriptPreference: scriptPreference || 'devanagari',
      },
    });

    await AuditLog.create({
      userId: user._id,
      action: 'USER_REGISTER',
      targetEntity: 'User',
      targetId: user._id,
      ipAddress: req.ip || '',
    });

    return await sendTokenResponse(user, 201, res, 'Account created successfully.');
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.trim().toLowerCase();
    const { password } = req.body;

    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      return errorResponse(res, 'Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return errorResponse(res, 'Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (!user.isActive) {
      return errorResponse(res, 'This account has been deactivated.', 403, 'ACCOUNT_DEACTIVATED');
    }

    return await sendTokenResponse(user, 200, res, 'Signed in successfully.');
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res) => {
  try {
    const token = extractTokenFromRequest(req);
    if (token) {
      const decoded = jwt.verify(token, config.jwtSecret);
      if (decoded?.id) {
        await User.updateOne({ _id: decoded.id }, { $inc: { tokenVersion: 1 } });
        await AuditLog.create({
          userId: decoded.id,
          action: 'USER_LOGOUT',
          targetEntity: 'User',
          targetId: decoded.id,
          ipAddress: req.ip || '',
        });
      }
    }
  } catch {
    // Even if token is expired or malformed, still clear the client cookie cleanly
  }

  res.clearCookie('jwt', getBaseCookieOptions());
  return successResponse(res, {}, 'Logged out successfully.');
};

const getMe = async (req, res, next) => {
  try {
    const userPayload = await serializeAuthUser(req.user);
    return successResponse(res, { user: userPayload }, 'Current user profile retrieved.');
  } catch (error) {
    next(error);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const { name, avatarUrl, preferences } = req.body;
    const user = await User.findById(req.user._id);

    if (!user) {
      return errorResponse(res, 'User not found.', 404, 'NOT_FOUND');
    }

    if (name) user.name = name;
    if (avatarUrl !== undefined) user.avatarUrl = avatarUrl;
    if (preferences) {
      user.preferences = { ...user.preferences.toObject(), ...preferences };
    }

    await user.save();
    const userPayload = await serializeAuthUser(user);
    return successResponse(res, { user: userPayload }, 'Profile updated successfully.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  logout,
  getMe,
  updateProfile,
  getBaseCookieOptions,
  parseDurationMs,
};
