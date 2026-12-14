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

export const PUBLIC_GUEST_ROUTES = ['/', '/auth/login', '/auth/register'];

export function isPublicGuestRoute(pathname) {
  if (!pathname || typeof pathname !== 'string') return false;
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return PUBLIC_GUEST_ROUTES.includes(normalized);
}

export function sanitizeRedirectPath(nextPath, fallback = '/dashboard') {
  if (!nextPath || typeof nextPath !== 'string') return fallback;
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  if (trimmed.startsWith('/auth/')) return fallback;
  return trimmed;
}

export function deriveAuthFlags(user) {
  const role = user?.role || null;
  const hasEntitlement = user?.entitlement?.isPro !== undefined;
  const isProByRole = Boolean(role && PREMIUM_ROLES.includes(role));
  return {
    isPremium: hasEntitlement ? Boolean(user.entitlement.isPro) : isProByRole,
    isAdmin: Boolean(role && ADMIN_ROLES.includes(role)),
    isReviewer: Boolean(role && EDITORIAL_ROLES.includes(role)),
  };
}

export function isSessionInvalidationEvent(event, hadActiveUser = false) {
  if (!event || event.status !== 401) return false;
  if (SESSION_INVALIDATION_CODES.has(event.code)) return true;
  return Boolean(hadActiveUser);
}
