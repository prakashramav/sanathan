# DEVELOPMENT PROGRESS: SANATANA DHARMA

**Platform Phase**: Phase 2 — Bhagavad Gita Ingestion Architecture, Pipeline & Chapter 1 Controlled Pilot Implemented  
**Architecture**: Next.js 14 (App Router) + Node.js/Express (`/api/v1`) + MongoDB Mongoose (23 schemas) + Python FastAPI AI Service (`LlamaIndex` + `Qdrant`)  
**Last Verified**: November 27, 2026

---

## 1. Completed Modules & Stabilization Milestones

### Core Architecture & RAG AI Subsystem
- [x] Express REST API (`/api/v1`) with Helmet headers, CORS origin allowlist, rate limiters (`apiLimiter`, `authLimiter`, `searchLimiter`, `aiLimiter`), Zod validation, and centralized error handling.
- [x] **21 Mongoose Schemas** (`backend/src/models/`), including separate `Commentary` collection and attribution/licensing metadata (`copyrightStatus`, `spdxLicenseId`, `verificationStatus`).
- [x] Full scripture retrieval endpoint (`GET /api/v1/scriptures/:slug/full`), full-book ingestion script (`scripts/ingest-book.js`), and Sanskrit normalizer (`backend/src/utils/sanskritNormalizer.js`).
- [x] **Python FastAPI RAG Service (`/ai-service`)**: Sanskrit/Indic normalization, LlamaIndex vector indexing & Qdrant storage, grounded chat/explanation/semantic-search/cross-compare endpoints, ungrounded refusal handling, and Express proxy gateway (`/api/v1/ai/*`) with frontend AI drawer & `/ai` page.
- [x] **Next.js 14 Heritage Frontend (`/frontend`)**: 19 App Router pages with `AuthContext`, `ReaderContext`, multilingual verse reader, audio bar, live search, AI assistant, dashboard, and admin CMS.

### Phase 1 Stabilization (Tasks 1–9 Completed November 27, 2026)
- [x] **Task 1 — Search Security**: Fixed unescaped regex injection / ReDoS (`sanitizeInputString` + `escapeRegex`), added Zod `searchValidators.js` (150-char cap, HPP blocking, ObjectId & lang checks), attached `searchLimiter` (120 req/5 min), and enforced `status: 'PUBLISHED'` filtering.
- [x] **Task 2 — Frontend API Client (`frontend/services/api.js`)**: Standardized `get`, `post`, `put`, `patch`, `delete` with `credentials: 'include'`, `AbortController` timeouts, uniform error normalization (`extractApiError`), and removal of silent `FALLBACK_DATA` masking and `localStorage` token storage.
- [x] **Task 3 — User Study Dashboard**: Added backend bookmark collection CRUD + bookmark assignment (`PATCH /user/bookmarks/:id`) and note update (`PUT`/`PATCH /user/notes/:id`), and replaced static demo dashboard data with live `/user/*` fetches, collection filtering, note CRUD, real progress percentages, reading plans, and non-hardcoded streak counters.
- [x] **Task 4 — Admin CMS**: Added `adminValidators.js`, entity hydration (`entitySummary`), double-decision conflict checks (`409 REVIEW_ALREADY_DECIDED`), role-scoped analytics, and replaced static CMS demo reviews and `window.alert()` dialogs with live review queue filtering, comment capture, verification toggles, auto-refresh, and live audit logs.
- [x] **Task 5 — Authentication & Session Security**: Added server-side JWT revocation via `User.tokenVersion` on `POST /auth/logout`, synchronized HttpOnly cookie flags/expiration with `JWT_EXPIRES_IN`, blocked deactivated accounts (`403`), enforced explicit CORS origin allowlist (`403`), removed `localStorage` `sanatana_user` stale state caching, and wired `subscribeUnauthorized()` so expired/revoked `401` sessions clear client state cleanly.
- [x] **Task 6 — Scripture Data Verification**: Built `scriptureAuditService.js` + `verifyScriptureData.js` and documented live MongoDB vs seed completeness, missing Bhagavad Gita (`10/700`) and Rigveda (`1/10552`) verses, complete Isha Upanishad (`18/18`), and licensing/citation gaps in `CONTENT_VERIFICATION_REPORT.md` without fabricating missing content.
- [x] **Task 7 — Database Performance**: Audited all controller queries, added ESR compound indexes for scripture/status/chapter/translation/bookmark/note/review/audit queries, removed redundant prefix indexes, added `syncIndexes.js`, and added `IXSCAN` explain-plan assertions.
- [x] **Task 8 — Expanded Automated Testing**: Expanded backend integration tests and added Jest + React Testing Library UI component tests for Dashboard and Admin CMS (`dashboard.ui.test.jsx`, `admin.ui.test.jsx`).
- [x] **Task 9 — Documentation Alignment**: Updated `PLATFORM_AUDIT.md`, `SECURITY_AUDIT.md`, `documentation/API.md`, `documentation/DATABASE.md`, and `DEVELOPMENT_PROGRESS.md`.

### Phase 2 — Bhagavad Gita Acquisition & Ingestion System (Implemented November 27, 2026)
- [x] **Planning & Governance Docs**: Created `GITA_SOURCE_CATALOG.md`, `GITA_LICENSE_REGISTER.md`, `GITA_NUMBERING_MAPPING.md`, `GITA_INGESTION_DESIGN.md`, and `SCHEMA_MIGRATION_PROPOSAL.md`.
- [x] **Schema Migration & Backfill**: Added `SourceRegistry` & `IngestionBatch` collections, extended `Edition`, `Chapter`, `Passage`, `Translation`, `ContentReview`, and `ContentVersion` with canonical IDs (`BG.CC.VVV`), immutable `rawSourceText`, alternate 701-verse lineage, and partial-unique idempotency indexes; non-destructively backfilled live `localhost/sanatana_dharma` Gita records via `backend/scripts/migrateGitaCanonicalIds.js` and seeded `SourceRegistry` via `backend/scripts/seedSourceRegistry.js`.
- [x] **Sanskrit NLP & 6-Format Extractors**: Built `sanskritValidator.js` (Unicode NFC, Devanagari purity, IAST diacritic check, Telugu-script separation, danda/double-danda & chapter colophon splitting, deterministic Devanagari→IAST/Telugu lipi conversion), `canonicalMapper.js` (700/701 Chapter 13 `BG.13.000` handling), `translationAligner.js`, and extractors for `JSON`, `TXT`, `XML`/`TEI-XML` (`fast-xml-parser`, XXE hardened), and `PDF_TEXT`/`PDF_OCR` (`pdf-parse` v2 + Tesseract hook tagging `isOcrDerived: true`).
- [x] **Ingestion APIs & Machine Translation Guard**: Implemented `/api/v1/admin/sources` and `/api/v1/admin/ingestion/*` (`batches`, `upload`, `extract`, `validate`, `preview`, `submit-review`, `rollback`) with Multer 25 MB quarantine uploads, SHA-256 dedupe, retry handling, ContentVersion snapshots on editorial approval, and strict `MACHINE_TRANSLATION_CANNOT_PUBLISH` guards.
- [x] **Admin Ingestion UI (`/admin/ingestion`)**: Built Heritage-styled ingestion workbench (`frontend/app/admin/ingestion/page.js`) with Source Registry license badges, batch creation, quarantine upload, live polling, validation metrics, missing/duplicate reports, translation coverage, side-by-side preview, review submission, and rollback; updated `/admin` review cards for raw Sanskrit comparison.
- [x] **Chapter 1 Controlled Pilot**: Executed `backend/scripts/pilotChapter1.js` staging all **47 verses (`BG.01.001–BG.01.047`)** in `IN_REVIEW` on an isolated Pilot `Edition` (Sanskrit Wikisource `revid=343151` + Swami Swarupananda 1909 Public Domain English from Archive.org `in.ernet.dli.2015.237563`), leaving live `PUBLISHED` passages untouched (`10` Gita published verses) and Chapters 2–18 held for user source/license sign-off.

---

## 2. Verified Test & Build Status

- **Backend Integration, Security & Ingestion (`npm test --prefix backend`, outside sandbox for `mongodb-memory-server`)**:
  - **6 test suites passed, 50 tests passed, 0 failed** (`tests/security.test.js`, `tests/auth.test.js`, `tests/scriptures.test.js`, `tests/features.test.js`, `tests/indexes.test.js`, `tests/ingestion.test.js`).
- **Frontend Helper & API Client Tests (`npm run test:helpers --prefix frontend`)**:
  - **20 tests passed, 0 failed** (`tests/api.test.mjs`, `tests/auth.test.mjs`, `tests/dashboard.test.mjs`, `tests/admin.test.mjs`, `tests/ingestion.test.mjs`).
- **Frontend React UI Tests (`npm run test:ui --prefix frontend`)**:
  - **3 test suites passed, 8 tests passed, 0 failed** (`tests/dashboard.ui.test.jsx`, `tests/admin.ui.test.jsx`, `tests/ingestion.ui.test.jsx`).
- **Frontend Production Build (`npm run build --prefix frontend`)**:
  - **20/20 App Router routes compiled cleanly** (including `/admin/ingestion`).

---

## 3. Chapters 1–18 Multilingual Staged Rollout & Editorial Gate (November 29, 2026)
1. **Reader Duplicate Fix**: Fixed `scriptureController.js` & `chapterController.js` (`resolveActivePublishedChapters`) so unapproved `DRAFT` chapters no longer leak into `/scriptures/bhagavad-gita` or `/scriptures/bhagavad-gita/chapter/1` dropdowns as `(0 Verses)` duplicates.
2. **All-4-Language Public Domain Staging (`IN_REVIEW`)**: Alongside **Sanskrit Devanagari / IAST / Telugu Script (`700/700`)** and **English (`Swami Swarupananda 1909`, `700/700`)**, staged **Telugu (`1911 Andhra Bhagavadgita`, `700/700`)**, **Sanskrit Tika (`sa.wikisource.org`, `684/700`)**, and **Hindi OCR Drafts (`Saral Geeta 1912`, `605/700`)** across all 18 chapters strictly into `IN_REVIEW` (`2,780` total translations across corpus).
3. **Human Editorial Approval & Unified Publish**: Added `POST /api/v1/admin/ingestion/:id/approve-batch` (`reviewer`/`admin`/`super_admin` only; blocks `editor` self-approval & `isMachineGenerated`) + `/admin/ingestion` Step D UI to publish reviewed batches cleanly into a single `700`-verse primary Edition and re-index Qdrant RAG vectors afterwards.
