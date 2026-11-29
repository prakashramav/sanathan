# SECURITY & PRIVACY AUDIT: SANATANA DHARMA PLATFORM

**Initial Audit Date**: November 24, 2026  
**Stabilization Update Date**: November 27, 2026  
**Scope**: Express REST API (`backend`), Next.js 14 Frontend (`frontend`), MongoDB Mongoose Layer, and AI Gateway

---

## 1. Security Findings & Remediation Status

| Finding ID | Title | Risk Level | CWE / OWASP | Current Status | Verification Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Search Regex Injection & ReDoS (`searchController.js`) | **High** | CWE-1333 / OWASP API8 | ✅ **Resolved** | `escapeRegex` + `sanitizeInputString` + `searchValidators.js` tested with `[`, `(`, `*`, `.`, `((((a+)+)+)+)+$`, >150-char queries, HPP arrays, and draft isolation (`tests/security.test.js`) |
| **SEC-02** | Frontend Token Storage & Session Sync (`services/api.js`, `AuthContext.js`) | **Medium** | CWE-287 / CWE-922 | ✅ **Resolved** | Zero `localStorage` tokens or cached auth profiles; `credentials: 'include'` used uniformly; `subscribeUnauthorized` clears expired/revoked sessions immediately (`tests/auth.test.mjs`, `tests/api.test.mjs`) |
| **SEC-03** | Logout Cookie Clearing & Missing Token Revocation (`authController.js`, `authMiddleware.js`) | **High** | CWE-613 / OWASP API2 | ✅ **Resolved** | Added `User.tokenVersion` (`tv` JWT claim), `USER_LOGOUT` invalidating active tokens server-side (`401 TOKEN_REVOKED`), and attribute-matched `res.clearCookie('jwt', ...)` (`tests/auth.test.js`) |
| **SEC-04** | Permissive Non-Production CORS With Credentials (`app.js`) | **Medium** | CWE-346 / OWASP API8 | ✅ **Resolved** | Removed `NODE_ENV !== 'production'` wildcard bypass; restricted CORS strictly to configured `allowedOrigins` Set (`403 CORS_ORIGIN_DENIED` on untrusted origins) (`tests/auth.test.js`) |
| **SEC-05** | Rate Limiting on Search, Auth & AI Endpoints (`rateLimiter.js`) | **Medium** | CWE-770 / OWASP API4 | ✅ **Mitigated** | Dedicated `searchLimiter` (120 req/5 min), `authLimiter` (20 req/15 min), `aiLimiter` (60 req/15 min), and `apiLimiter` (300 req/15 min) active |
| **SEC-06** | Input Validation, ObjectId Checks & Draft Leakage | **Medium** | CWE-20 / CWE-639 | ✅ **Resolved** | Zod validators across Auth, Search, User interactions (`objectIdString`), and Admin decisions; `role` escalation blocked on `PUT /auth/profile`; unpublished `DRAFT`/`IN_REVIEW` items excluded from public search & reader APIs (`tests/auth.test.js`, `tests/features.test.js`) |
| **SEC-07** | Admin & Reviewer RBAC Boundary (`adminRoutes.js`, `adminController.js`) | **High** | CWE-285 / OWASP API5 | ✅ **Resolved** | Standard users blocked (`403 FORBIDDEN`); `reviewer`/`editor` restricted from `totalUsers`, `recentPayments`, and `/admin/audit-logs` (`403`); duplicate review decisions rejected (`409 REVIEW_ALREADY_DECIDED`) (`tests/features.test.js`) |
| **SEC-08** | Payment Signature Bypass in Non-Production (`subscriptionController.js`) | **Medium** | CWE-347 / OWASP API2 | ⚠️ **Open in Dev** | Production enforces `503 PAYMENT_NOT_CONFIGURED` if Razorpay secret is placeholder/unset; non-production skips HMAC check when `RAZORPAY_KEY_SECRET` is empty (`subscriptionController.js:125-138`) |
| **SEC-09** | Development Secret Fallbacks (`config/env.js`) | **Medium** | CWE-798 / CWE-321 | ⚠️ **Deployment Action** | `env.js` provides development fallbacks for `JWT_SECRET`, `COOKIE_SECRET`, and `AI_SERVICE_KEY`; production deployment must override all secrets via environment variables |

---

## 2. Implemented Controls Detail

### 2.1 Authentication, Cookies, & Revocation
- **Cookie Security**: `res.cookie('jwt', token, ...)` sets `httpOnly: true`, `path: '/'`, `sameSite` (`lax` in local development/test, `none` with `secure: true` in cross-site HTTPS production, configurable via `COOKIE_SAMESITE` / `COOKIE_SECURE`), with `maxAge`/`expires` synchronized to `JWT_EXPIRES_IN`.
- **Token Revocation**: `User.tokenVersion` increments on `POST /api/v1/auth/logout`. Both `authenticate` and `optionalAuthenticate` verify `decoded.tv === user.tokenVersion` and reject deactivated (`isActive: false`) or logged-out accounts across both `Cookie` and `Authorization: Bearer` paths.
- **No Frontend Token Storage**: `frontend/services/api.js` does not read/write `localStorage` tokens, relying on HttpOnly cookies (`credentials: 'include'`). Note: because `sameSite: 'lax'` is cookie-based, deploying frontend and API across unrelated registrable domains requires `COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, and HTTPS. Adding explicit CSRF double-submit or custom header validation remains recommended for heightened defense-in-depth if third-party cross-site POST risk grows.

### 2.2 Authorization & Privilege Separation
- `PUT /api/v1/auth/profile` uses Zod `updateProfileSchema` (allowlisting only `name`, `avatarUrl`, `preferences`), ignoring any injected `role`, `isActive`, or `tokenVersion` fields.
- User resources (`/user/bookmarks`, `/user/collections`, `/user/notes`, `/user/progress`) scope all reads, updates, and deletes strictly by `{ userId: req.user._id }` and verify target ownership of `collectionId`.
- Editorial CMS routes validate `:reviewId` ObjectIds, enforce comment requirements on `REJECTED` / `CHANGES_REQUESTED`, and restrict `/admin/audit-logs` and payment analytics strictly to `admin` / `super_admin`.

### 2.3 Security Headers & Error Hygiene
- `helmet()` security HTTP headers enabled globally.
- `errorHandler.js` omits stack traces and internal exception details on `5xx` responses when `NODE_ENV=production`, while preserving structured `4xx` validation/auth/CORS JSON responses (`error.code`, `error.message`).
- No API keys or secrets are bundled into Next.js `NEXT_PUBLIC_*` frontend code; AI service communication uses the server-to-server `X-Service-Token` header via Express proxy (`aiRoutes.js`).
