# PLATFORM AUDIT REPORT: SANATANA DHARMA PLATFORM

**Original Audit Date**: November 24, 2026  
**Stabilization Update Date**: November 27, 2026  
**Target Repository**: `SANATANA DHARMA` (Next.js 14 + Node.js/Express + MongoDB Mongoose + FastAPI RAG Service)

---

## 1. Executive Summary
SANATANA DHARMA is a modular platform comprising:
- **Backend REST API (`/backend`)**: Node.js/Express `/api/v1` with **21 Mongoose schemas**, Zod validation, rate limiters, JWT HttpOnly cookie + token-version revocation authentication, and role-based access control.
- **Frontend Web App (`/frontend`)**: Next.js 14 App Router (`19` compiled routes) with a traditional heritage UI, multilingual scripture reader, user study dashboard, editorial CMS, and AI assistant drawer/page.
- **AI RAG Microservice (`/ai-service`)**: Separate Python FastAPI service (`LlamaIndex` + `Qdrant`) proxied via `/api/v1/ai/*`.

Phase 1 Stabilization (Tasks 1–8) resolved the critical security vulnerabilities, API client fallback gaps, dashboard/admin static demo data, authentication session staleness, and database index redundancies identified in the initial November 24 audit. Remaining open gaps are explicitly tracked in Section 4.

---

## 2. Component-by-Component Technical Status

### 2.1 Frontend (`/frontend`)

| Component / Page | Status | Post-Stabilization Findings | Severity |
| :--- | :--- | :--- | :--- |
| **API Client (`services/api.js`)** | ✅ Hardened | Unified `GET`, `POST`, `PUT`, `PATCH`, `DELETE` via `request()`, `credentials: 'include'`, AbortController timeouts, structured errors via `extractApiError`, `subscribeUnauthorized` hook for global `401` handling, zero `localStorage` token storage, and zero silent mock fallbacks. | Resolved |
| **Auth Context (`context/AuthContext.js`)** | ✅ Hardened | Relies exclusively on server-verified HttpOnly cookie sessions (`/auth/me`), removes legacy `localStorage` keys (`sanatana_token`, `sanatana_user`), clears `user` and flags `sessionExpired` on `401`/revocation/expiry, and exposes `isPremium`, `isAdmin`, `isReviewer`. | Resolved |
| **User Dashboard (`app/dashboard/page.js`)** | ✅ Live Backend | Replaced all demo arrays (`b-1`, `n-1`, hardcoded `3 Days`, hardcoded reading plans) with live `/user/bookmarks`, `/user/collections`, `/user/notes`, `/user/progress`, and `/user/reading-plans`, including bookmark collection management and personal notes CRUD. | Resolved |
| **Admin CMS (`app/admin/page.js`)** | ✅ Live Backend | Replaced static review/audit arrays and `window.alert()` with live `/admin/analytics`, `/admin/reviews?status=...`, `POST /admin/reviews/:reviewId/decide`, inline reviewer comment capture, verification toggles, automatic queue refresh, and `/admin/audit-logs`. | Resolved |
| **Chapter Reader (`app/scriptures/[slug]/chapter/[chapterNum]`)** | ✅ Functional | Supports Devanagari, IAST, Telugu, Hindi, and English views, word-by-word padavibhaga, separate commentaries, and audio bar; display completeness depends on seeded corpus scope (see `CONTENT_VERIFICATION_REPORT.md`). | Verified |
| **Search Page (`app/search/page.js`)** | ✅ Functional | Fetches `/search` with explicit loading and error recovery; no silent fallback data. | Verified |
| **Pricing Page (`app/pricing/page.js`)** | ⚠️ Partial | Initializes `/subscriptions/checkout`; full Razorpay live checkout / Stripe redirect requires configured merchant keys (`503` guard in production when unset). | **Medium** |
| **Contact Page (`app/contact/page.js`)** | ⚠️ UI-Only Form | Form updates local React state only and does not submit to a backend endpoint yet. | **Low** |

---

### 2.2 Backend (`/backend`)

| Module / Route | Status | Post-Stabilization Findings | Severity |
| :--- | :--- | :--- | :--- |
| **Search Controller (`controllers/searchController.js`)** | ✅ Secured | Uses `sanitizeInputString()` + `escapeRegex()` on literal regex construction, Zod query validation (`MAX_QUERY_LENGTH = 150`, HPP array blocking, ObjectId validation), `searchLimiter` (120 req/5 min), and strict `status: 'PUBLISHED'` isolation across passages and populated translations. | Resolved |
| **Authentication & CORS (`app.js`, `authController.js`, `authMiddleware.js`)** | ✅ Hardened | Aligned HttpOnly cookie expiration with `JWT_EXPIRES_IN`, added server-side `tokenVersion` revocation on `POST /auth/logout` (rejecting replayed cookies/Bearer tokens with `401 TOKEN_REVOKED`), blocked inactive users (`403 ACCOUNT_DEACTIVATED`), normalized email casing, and restricted CORS to an explicit `allowedOrigins` Set (`403 CORS_ORIGIN_DENIED` outside allowlist). | Resolved |
| **User Study API (`routes/userRoutes.js`)** | ✅ Complete | Supports bookmark toggle, bookmark collection CRUD + bookmark assignment (`PATCH /bookmarks/:id`), personal note upsert/edit (`PUT`/`PATCH`)/delete with user ownership checks, reading progress, streak updates, and reading plans. | Resolved |
| **Admin Governance API (`routes/adminRoutes.js`)** | ✅ Hardened | Enforces Zod param/body validation (`comments` required on `REJECTED` / `CHANGES_REQUESTED`), prevents double decisions (`409 REVIEW_ALREADY_DECIDED`), hydrates target entity previews (`entitySummary`), scopes analytics for reviewers vs admins, and protects `/audit-logs` (`admin` / `super_admin` only). | Resolved |
| **Auth Routes (`routes/authRoutes.js`)** | ⚠️ Gap | Password recovery routes (`POST /forgot-password`, `POST /reset-password`) are not yet implemented. | **Medium** |
| **Full Scripture API (`controllers/scriptureController.js`)** | ✅ Verified | `GET /api/v1/scriptures/:slug/full` returns ordered chapters, published passages, editions, translations, and commentaries; draft passages are excluded. | Verified |

---

### 2.3 Database & Models (`/backend/src/models`)

- **21 Mongoose Schemas**: Original 20 schemas plus `Commentary` (separating traditional commentaries cleanly from source text and translations).
- **Task 7 Index Audit**: Added ESR compound indexes across `Scripture`, `Edition`, `Chapter`, `Passage`, `Translation`, `Commentary`, `ScriptureCategory`, `Bookmark`, `PersonalNote`, `ReadingProgress`, `ContentReview`, `AuditLog`, `Subscription`, `Payment`, `ReadingPlan`, and `Plan`. Eliminated redundant single-field prefix indexes and verified `IXSCAN` query plans via `backend/tests/indexes.test.js` and `backend/scripts/syncIndexes.js`.

---

### 2.4 Automated Test Coverage

| Layer | Runner / Command | Verified Count | Scope & Conditions |
| :--- | :--- | :---: | :--- |
| **Backend API & DB** | `npm test --prefix backend` (outside sandbox for `mongodb-memory-server`) | **5 suites, 43 tests** | Search security, auth/cookies/revocation/CORS/RBAC, full scripture API, bookmarks/collections, notes, streaks, admin CMS, index query plans |
| **Frontend Helpers & API Client** | `npm run test:helpers --prefix frontend` (`node --test`) | **16 tests** | API client (`credentials: 'include'`, timeouts, no mock fallbacks, `401` subscriber), dashboard/admin/auth pure logic |
| **Frontend React UI** | `npm run test:ui --prefix frontend` (`jest` + RTL) | **2 suites, 6 tests** | Rendered DOM + interaction tests for `UserDashboardPage` and `AdminCmsPage` with mocked `AuthContext`, `next/link`, and `api` |
| **AI Service** | `ai-service\.venv\Scripts\pytest ai-service -v` | **6 tests** | Normalizer, deterministic embeddings, retriever recall, grounding/commentary separation, refusal when ungrounded, FastAPI endpoints |
| **Frontend Build** | `npm run build --prefix frontend` | **19/19 routes** | Static prerender and dynamic App Router compilation verified |

---

## 3. Scripture Data Completeness Status (Verified via `verifyScriptureData.js`)

See [CONTENT_VERIFICATION_REPORT.md](./CONTENT_VERIFICATION_REPORT.md) for the complete verse-by-verse and licensing breakdown:
1. **Isha Upanishad**: **18 / 18** mantras complete (Sanskrit, IAST, Telugu script, `en`/`te`/`hi` translations; `wordByWordMeaning` and `Commentary` on Mantra 1 only).
2. **Bhagavad Gita**: **10 / 700** verses seeded (`1.1`, `1.2`, `1.47`, `2.11`, `2.20`, `2.47`, `2.48`, `2.71`, `4.7`, `4.8`; **690 missing** across Ch. 1–18).
3. **Rigveda Samhita**: **1 / 10,552** mantras seeded (`RV 3.62.10` Gayatri Mantra only).
4. **Live MongoDB Sync**: Current `localhost/sanatana_dharma` database holds legacy pre-refactor records (`sourceCitation` missing on 27/29 passages, legacy `Translation` docs missing `copyrightStatus`/`spdxLicenseId`, `0` audio/reading-plan docs, `3` BG chapter docs) and requires controlled re-seeding or backfill migration after backup.

---

## 4. Remaining Open Issues
1. Complete corpus digitization (remaining 690 Bhagavad Gita verses, additional Upanishads, Rigveda Hymns) and `wordByWordMeaning` / `Commentary` expansion.
2. Legal/licensing audit for 20th-century translations & commentaries currently inheriting `PUBLIC_DOMAIN` / `CC-PD-Mark` from Sanskrit base editions.
3. Fix mixed Telugu/Devanagari typo in `backend/scripts/seedDataFunc.js` (`Chapter.sanskritTitle` for Isha Upanishad) and backfill live MongoDB metadata.
4. Implement password reset (`POST /auth/forgot-password`, `POST /auth/reset-password`), backend `/contact` persistence, and live production payment gateway secrets/webhooks.
