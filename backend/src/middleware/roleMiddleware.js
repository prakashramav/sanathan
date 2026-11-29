const { errorResponse } = require('../utils/response');

const roleHierarchy = {
  guest: 0,
  user: 10,
  premium_user: 20,
  translator: 30,
  reviewer: 40,
  editor: 50,
  admin: 90,
  super_admin: 100,
};

const requireRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required', 401, 'UNAUTHORIZED');
    }

    const userRole = req.user.role || 'user';
    const hasRole = allowedRoles.includes(userRole);
    const isSuperAdmin = userRole === 'super_admin';

    if (!hasRole && !isSuperAdmin) {
      return errorResponse(
        res,
        'You do not have the required permissions to access this resource.',
        403,
        'FORBIDDEN'
      );
    }

    next();
  };
};

const requireMinRoleLevel = (minLevelName) => {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required', 401, 'UNAUTHORIZED');
    }

    const userLevel = roleHierarchy[req.user.role] || 0;
    const requiredLevel = roleHierarchy[minLevelName] || 0;

    if (userLevel < requiredLevel) {
      return errorResponse(res, 'Insufficient permission level', 403, 'FORBIDDEN');
    }

    next();
  };
};

module.exports = { requireRoles, requireMinRoleLevel };
