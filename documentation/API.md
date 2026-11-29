# REST API SPECIFICATION: SANATANA DHARMA (`/api/v1`)

**Verified Against Backend Routes**: November 27, 2026

## 1. Authentication, Credentials & Response Contract

- All endpoints return JSON payloads.
- Protected endpoints require a valid JWT supplied via either:
  - HttpOnly `jwt` cookie (used by the Next.js frontend with `credentials: 'include'`), or
  - `Authorization: Bearer <token>` header.
- Rejected cross-origin browser requests outside the configured allowlist return `403 CORS_ORIGIN_DENIED`.

### Standard Success Response
```json
{
  "success": true,
  "message": "Operation successful",
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 100
  }
}
```

### Standard Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Descriptive error message",
    "details": []
  }
}
```

---

## 2. Implemented API Routes (`/api/v1`)

### Health
- `GET /api/v1/health`: Returns service health, uptime, and timestamp.

### Authentication (`/api/v1/auth`)
Rate limit: `authLimiter` (20 requests / 15 min per IP) on `/register` and `/login`.
- `POST /auth/register`: Validate `{ name, email, password, preferredLanguage? }`, hash password with bcrypt, set HttpOnly `jwt` cookie, return `{ user, token }`.
- `POST /auth/login`: Case-insensitive email lookup, verify password & `isActive`, set HttpOnly `jwt` cookie, return `{ user, token }`.
- `POST /auth/logout`: Increment `User.tokenVersion` (revoking issued JWTs server-side), write `USER_LOGOUT` `AuditLog`, and clear the `jwt` cookie.
- `GET /auth/me` *(Authenticated)*: Return `{ user }`.
- `PUT /auth/profile` *(Authenticated)*: Update allowlisted profile fields `{ name?, avatarUrl?, preferences? }`.
- *(Note: Password reset routes `/forgot-password` and `/reset-password` are not yet implemented.)*

### Scripture Categories (`/api/v1/categories`)
- `GET /categories`: List active `ScriptureCategory` items sorted by `displayOrder, name`.
- `GET /categories/:slug`: Return active category and published scriptures in that category.
- `POST /categories` *(Admin / Super Admin)*: Create scripture category.

### Scriptures (`/api/v1/scriptures`)
- `GET /scriptures`: List published scriptures (`?category=<categoryId>&page=1&limit=20`).
- `GET /scriptures/featured`: List up to 6 featured published scriptures.
- `GET /scriptures/:slug`: Retrieve single published scripture with published editions and chapters.
- `GET /scriptures/:slug/full`: Retrieve complete hierarchical book structure (`chapters[]` with ordered published `passages[]`, `translations[]`, `commentaries[]`, and `editions[]`).
- `POST /scriptures` *(Editor / Admin / Super Admin)*: Create scripture document.

### Chapters (`/api/v1/chapters`)
- `GET /chapters/scripture/:scriptureId`: List chapters for a scripture ordered by `chapterNumber`.
- `GET /chapters/:id`: Retrieve single chapter with populated scripture metadata.

### Passages (`/api/v1/passages`)
- `GET /passages/chapter/:chapterId`: List published passages ordered by `passageNumber`, hydrated with published `translations` (optional `?lang=te|hi|en|sa`), published `commentaries`, and `audio`.
- `GET /passages/daily/shloka`: Deterministic daily published verse with translations, commentaries, and audio.
- `GET /passages/:id`: Single passage with populated scripture/chapter/edition plus published translations, commentaries, and audio.
- `POST /passages` *(Editor / Admin / Super Admin)*: Create passage.
- `PUT /passages/:id` *(Editor / Admin / Super Admin)*: Update passage and snapshot prior version in `ContentVersion`.

### Translations (`/api/v1/translations`)
- `GET /translations/passage/:passageId`: List published translations for a passage.
- `POST /translations` *(Translator / Reviewer / Editor / Admin / Super Admin)*: Submit translation with attribution metadata. Enforces `400 MACHINE_TRANSLATION_CANNOT_PUBLISH` if `isMachineGenerated: true` attempts `APPROVED` or `PUBLISHED` status.

### Multilingual Search (`/api/v1/search`)
Rate limit: `searchLimiter` (120 requests / 5 min per IP). Query params validated with Zod (`q` max 150 chars, non-array string).
- `GET /search`: Search published scriptures, passages (via `normalizedSearch`, Devanagari, IAST, `displayReference`), and published translations (`?q=...&lang=te|hi|en|sa&scriptureId=<24-hex>&page=1&limit=15`). Draft/in-review passages and translations are excluded.
- `GET /search/suggestions`: Autocomplete scripture title suggestions (`?q=...`, min 2 non-space chars).

### User Study Endpoints (`/api/v1/user`)
- `GET /user/bookmarks` *(Authenticated)*: List user bookmarks (optional `?collectionId=<id>|none`), populating `passageId` and `collectionId`.
- `POST /user/bookmarks` *(Authenticated)*: Toggle bookmark (`{ passageId, collectionId?, label?, colorTag? }`); validates passage and user-owned collection existence.
- `PATCH /user/bookmarks/:id` *(Authenticated)*: Update bookmark `{ collectionId?, label?, colorTag? }` owned by current user.
- `GET /user/collections` *(Authenticated)*: List user bookmark collections sorted by `name`.
- `POST /user/collections` *(Authenticated)*: Create bookmark collection `{ name, description?, color? }` (`409 COLLECTION_EXISTS` on duplicate name).
- `DELETE /user/collections/:id` *(Authenticated)*: Delete user collection and clear `collectionId: null` on affected bookmarks.
- `GET /user/notes` *(Authenticated)*: List user's personal notes ordered by `updatedAt` descending.
- `POST /user/notes` *(Authenticated)*: Upsert personal note for `{ passageId, noteText, isPrivate?, tags? }`, returning populated passage details.
- `PUT /user/notes/:id` & `PATCH /user/notes/:id` *(Authenticated)*: Update user-owned note `{ noteText?, isPrivate?, tags? }`.
- `DELETE /user/notes/:id` *(Authenticated)*: Delete user-owned note (`404 NOTE_NOT_FOUND` if missing or owned by another user).
- `GET /user/progress` *(Authenticated)*: Retrieve reading checkpoints and `{ currentStreak, longestStreak, lastActiveDate }`.
- `POST /user/progress` *(Authenticated)*: Update reading checkpoint `{ scriptureId, chapterId, passageId, percentCompleted? }` and advance daily streak.
- `GET /user/reading-plans` *(Public)*: List active reading plans.

### Subscriptions & Payments (`/api/v1/subscriptions`)
- `GET /subscriptions/plans`: List active subscription plans.
- `GET /subscriptions/status` *(Authenticated)*: Check user's active subscription / premium status.
- `POST /subscriptions/checkout` *(Authenticated)*: Initialize Razorpay checkout order payload.
- `POST /subscriptions/verify/razorpay` *(Authenticated)*: Verify Razorpay HMAC signature (enforced `503` in production if secret unconfigured) and activate subscription + `premium_user` role.

### Admin CMS & Editorial Governance (`/api/v1/admin`)
All `/admin/*` endpoints require authentication + `reviewer`, `editor`, `admin`, or `super_admin` (`403 FORBIDDEN` for standard/premium users).
- `GET /admin/analytics`: Published counts & `pendingReviews` metrics plus recent audit logs. Fields `totalUsers`, `premiumUsers`, `recentPayments`, and non-editorial audit logs are omitted for `reviewer` and `editor` roles.
- `GET /admin/reviews` *(Query `?status=PENDING|APPROVED|REJECTED|CHANGES_REQUESTED|ALL&page=1&limit=100`)*: Paginated content review queue with populated submitter/reviewer and hydrated `entitySummary`.
- `POST /admin/reviews/:reviewId/decide`: Submit `{ decision: 'APPROVED'|'REJECTED'|'CHANGES_REQUESTED', comments?, orthographyVerified?, sourceVerified? }`. Comments are mandatory for `REJECTED` and `CHANGES_REQUESTED`. Returns `409 REVIEW_ALREADY_DECIDED` if not `PENDING`, blocks `APPROVED` on translations where `isMachineGenerated === true` (`400 MACHINE_TRANSLATION_CANNOT_PUBLISH`), creates a `ContentVersion` snapshot before mutating status, transitions approved targets to `PUBLISHED` (`DRAFT` otherwise), and creates an immutable `AuditLog`.
- `GET /admin/audit-logs` *(Admin / Super Admin only; `?page=1&limit=20`)*: Paginated system audit log history (`403` for reviewers/editors).

### Bhagavad Gita Data Ingestion & Source Registry (`/api/v1/admin`) *(Phase 2)*
- `GET /admin/sources` *(Reviewer / Editor / Admin / Super Admin)*: List `SourceRegistry` records with commercial-use, license, attribution, share-alike, and gate approval statuses (`ingestionAllowed`).
- `POST /admin/sources` *(Admin / Super Admin)*: Register a source record; blocks `ingestionAllowed: true` unless `verificationStatus === 'APPROVED'` and `commercialUseAllowed === true`. Writes `CREATE_SOURCE` audit log.
- `GET /admin/ingestion/batches` *(Reviewer / Editor / Admin / Super Admin)*: List ingestion batch runs filtered by `scriptureId` / `status`.
- `POST /admin/ingestion/batches` *(Editor / Admin / Super Admin)*: Create an `IngestionBatch` after validating that `SourceRegistry.ingestionAllowed === true`, `verificationStatus === 'APPROVED'`, and `commercialUseAllowed === true` (`403 SOURCE_NOT_ALLOWED` / `COMMERCIAL_USE_DENIED` otherwise). Resolves or stages a `DRAFT` `Edition`.
- `POST /admin/ingestion/:id/upload` *(Editor / Admin / Super Admin)*: Multipart `sourceFile` upload (`<= 25 MB`; `.json`, `.txt`, `.xml`, `.tei`, `.pdf`) stored in non-public `backend/storage/quarantine/ingestion/`, with MIME, extension, `%PDF-`/binary magic-byte checks, SHA-256 digest computation, and duplicate SHA-256 rejection per edition (`409 DUPLICATE_FILE`).
- `POST /admin/ingestion/:id/extract` *(Editor / Admin / Super Admin)*: Launch async background extraction pipeline (`202 Accepted`) supporting `JSON`, `TXT`, `XML`, `TEI_XML` (XXE-hardened), `PDF_TEXT`, and `PDF_OCR` (strictly tagged `isOcrDerived: true` and `DRAFT`), Sanskrit NFC preservation, deterministic draft IAST & Telugu-script lipi conversion, and `BG.CC.VVV` (`700`/`701`) canonical mapping. Supports retry handling on `FAILED` batches up to `maxRetries: 3`.
- `GET /admin/ingestion/:id` *(Reviewer+)*: Fetch batch status, progress counters, SHA-256 checksum, validation report, and extraction/orthography logs.
- `GET /admin/ingestion/:id/preview` *(Reviewer+)*: Paginated side-by-side preview of immutable `rawSourceText`, normalized Sanskrit/IAST/Telugu script, alternate 701 references, and aligned translations.
- `POST /admin/ingestion/:id/validate` *(Editor+)*: Run 700/701 chapter count checks, missing canonical verse detection, duplicate canonical ID check, mixed-script inspection, and translation coverage reporting.
- `POST /admin/ingestion/:id/submit-review` *(Editor+)*: Transition staged `DRAFT` passages/translations to `IN_REVIEW` and queue `ContentReview` records (never auto-publishes).
- `POST /admin/ingestion/:id/approve-batch` *(Reviewer / Admin / Super Admin only; `403` for Editor/User)*: Human editorial sign-off endpoint (`confirmApprove: true`, `reviewComments`); blocks any batch containing `isMachineGenerated: true` translations, creates immutable `ContentVersion` snapshots, transitions reviewed verses & translations to `PUBLISHED` (`VERIFIED`), and optionally consolidates approved Bhagavad Gita batches into a single canonical `700`-verse primary `Edition` (retiring replaced `1948` Radhakrishnan excerpts).
- `POST /admin/ingestion/:id/rollback` *(Editor+)*: Atomically delete unpublished (`DRAFT`/`IN_REVIEW`) Passages, Translations, Commentaries, empty staged Chapters, and pending `ContentReview` records tagged with `:id` while preserving all `PUBLISHED` entities intact and writing `ROLLBACK_INGESTION_BATCH` to `AuditLog`.

### AI Gateway (`/api/v1/ai`)
Proxies server-to-server to the Python FastAPI RAG service (`aiLimiter`: 60 requests / 15 min; returns `503 AI_SERVICE_UNAVAILABLE` if offline without fabricating answers).
- `POST /ai/chat`: Source-grounded Q&A (`{ message, language?, scriptureSlug? }`).
- `GET /ai/explain-verse`: Verse commentary & explanation (`?ref=...&language=...`).
- `GET /ai/semantic-search`: Multilingual semantic retrieval (`?q=...`).
- `GET /ai/cross-compare`: Cross-scripture thematic comparison (`?theme=...`).
- `POST /ai/reindex` *(Admin / Super Admin only)*: Trigger vector index refresh in Qdrant.
- `GET /ai/health`: AI microservice readiness probe.
