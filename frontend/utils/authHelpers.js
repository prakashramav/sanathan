/**
 * Pure authentication role & session helpers shared between AuthContext and unit tests.
 */

export const EDITORIAL_ROLES = ['reviewer', 'editor', 'admin', 'super_admin'];
export const ADMIN_ROLES = ['admin', 'super_admin'];
export const PREMIUM_ROLES = ['premium_user', 'admin', 'super_admin'];
export const SESSION_INVALIDATION_CODES = new Set([
  'TOKEN_EXPIRED',
  'TOKEN_REVOKED',
  'INVALID_TOKEN',
  'INVALID_USER',
]);

export function deriveAuthFlags(user) {
  const role = user?.role || null;
  return {
    isPremium: Boolean(role && PREMIUM_ROLES.includes(role)),
    isAdmin: Boolean(role && ADMIN_ROLES.includes(role)),
    isReviewer: Boolean(role && EDITORIAL_ROLES.includes(role)),
  };
}

export function isSessionInvalidationEvent(event, hadActiveUser = false) {
  if (!event || event.status !== 401) return false;
  if (SESSION_INVALIDATION_CODES.has(event.code)) return true;
  return Boolean(hadActiveUser);
}
