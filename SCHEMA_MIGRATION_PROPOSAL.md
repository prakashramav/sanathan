# SCHEMA MIGRATION PROPOSAL: PHASE 2 BHAGAVAD GITA INGESTION (`SCHEMA_MIGRATION_PROPOSAL.md`)

**Phase**: Phase 2 — Database Schema & Index Migration Plan  
**Status**: **PROPOSED — Awaiting Approval Before Schema Modification (Task 1)**  
**Existing Collections**: 21 (`User`, `ScriptureCategory`, `Scripture`, `Edition`, `Section`, `Chapter`, `Passage`, `Translation`, `Commentary`, `AudioRecording`, `Bookmark`, `BookmarkCollection`, `PersonalNote`, `ReadingProgress`, `ReadingPlan`, `Plan`, `Subscription`, `Payment`, `ContentReview`, `ContentVersion`, `AuditLog`)

---

## 1. Compatibility & Non-Destructive Principles

1. **Preserve All Working Collections & IDs**: Existing user `Bookmark`, `PersonalNote`, and `ReadingProgress` documents reference `Passage._id` and `Chapter._id`. Migrations MUST preserve existing `_id` values and backfill metadata in place.
2. **Reuse Existing Governance Models**: Reuse `ContentReview`, `ContentVersion`, `AuditLog`, `Scripture`, `Edition`, `Section`, `Chapter`, `Passage`, `Translation`, and `Commentary`.
3. **Add Only Justified New Models**: Add `SourceRegistry` (explicit upstream source & license gating) and `IngestionBatch` (SHA-256 upload tracking, async job state machine, validation report, and safe rollback of unpublished drafts).

---

## 2. New Mongoose Models Proposed

### A. `SourceRegistry` (`backend/src/models/SourceRegistry.js`)
Tracks authorized & rejected external scripture/translation sources so automated ingestion cannot pull unverified or non-commercial data.

| Field | Type | Required / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `slug` | `String` | required, unique, lowercase | Canonical source key (`sanskrit-wikisource-gita`, `gretil-bori-gita`, `swarupananda-1909-gita`) |
| `sourceType` | `Enum` | `'WIKISOURCE' \| 'GRETIL' \| 'IITK_HERITAGE' \| 'SANSKRIT_DOCUMENTS' \| 'AUTHORIZED_PUBLISHER' \| 'COMMISSIONED' \| 'PUBLIC_DOMAIN_SCAN'` | Categorizes upstream source rules |
| `sourceTitle` | `String` | required | Human-readable source name |
| `sourceUrl` | `String` | `''` | Exact upstream URL or Internet Archive URL |
| `printedEdition` | `String` | `''` | Printed base volume / critical edition title |
| `editor` | `String` | `''` | Critical editor name(s) |
| `publisher` | `String` | `''` | Print or digital publisher |
| `publicationYear` | `Number` | `null` | Print/release year |
| `digitalTranscriber` | `String` | `''` | Transcriber or digitization team |
| `sourceRevision` | `String` | `''` | Wiki `oldid`, file date, or archive checksum |
| `license` | `String` | required | Human-readable license title |
| `spdxLicenseId` | `String` | `'NONE'` | SPDX code (`CC-PD-Mark`, `CC-BY-SA-4.0`, `CC-BY-4.0`, `NONE`) |
| `copyrightStatus` | `Enum` | `'PUBLIC_DOMAIN' \| 'OPEN_LICENSE' \| 'PERMISSION_GRANTED' \| 'NON_COMMERCIAL' \| 'RESTRICTED' \| 'COPYRIGHTED'` | Machine-evaluated legal category |
| `commercialUseAllowed` | `Boolean` | default `false` | Gate for commercial deployment |
| `attributionRequired` | `Boolean` | default `true` | Attribution enforcement flag |
| `requiredAttributionText` | `String` | `''` | Exact required credit string |
| `shareAlikeRequired` | `Boolean` | default `false` | Copyleft flag (`CC-BY-SA-4.0`) |
| `permissionDocumentRef` | `String` | `''` | Reference ID / path to signed contract or scan verification memo |
| `verificationStatus` | `Enum` | default `'PENDING_REVIEW'` (`PENDING_REVIEW \| APPROVED \| REJECTED \| SUSPENDED`) | Editorial legal approval state |
| `ingestionAllowed` | `Boolean` | default `false` | Explicit boolean gate; must be `true` to create ingestion batches |
| `restrictionNotes` | `String` | `''` | Audit rationale (e.g., GRETIL reference-only restriction) |
| `verifiedBy` | `ObjectId` (ref `User`) | `null` | Admin/legal reviewer |
| `verifiedAt` | `Date` | `null` | Approval timestamp |

**Indexes on `SourceRegistry`**:
- `{ slug: 1 }` (`unique: true`)
- `{ verificationStatus: 1, ingestionAllowed: 1 }`

---

### B. `IngestionBatch` (`backend/src/models/IngestionBatch.js`)
Manages asynchronous extraction, validation reports, idempotent replay, and safe rollback of unpublished imports.

| Field | Type | Default / Constraints | Purpose |
| :--- | :--- | :--- | :--- |
| `batchCode` | `String` | required, unique | Human-readable batch ID (`GITA-CH01-20261127-001`) |
| `scriptureId` | `ObjectId` (ref `Scripture`) | required | Target scripture (`bhagavad-gita`) |
| `editionId` | `ObjectId` (ref `Edition`) | required | Target edition receiving staged drafts |
| `sourceId` | `ObjectId` (ref `SourceRegistry`) | required | Licensed upstream source validated at creation |
| `createdBy` | `ObjectId` (ref `User`) | required | Admin/editor who initiated batch |
| `targetScope` | `Object` | `{ chapters: [Number], numberingConvention: '700' \| '701', contentKind: 'SANSKRIT' \| 'TRANSLATION' \| 'COMBINED', language?: 'sa'\|'te'\|'hi'\|'en' }` | Scope & verse convention |
| `sourceFile` | `Object` | `{ originalName, storedPath, mimeType, fileFormat, sizeBytes, sha256Hash }` | Provenance & file verification record |
| `status` | `Enum` | `'CREATED' \| 'UPLOADED' \| 'QUEUED' \| 'EXTRACTING' \| 'EXTRACTED' \| 'VALIDATING' \| 'VALIDATED' \| 'IN_REVIEW' \| 'APPROVED' \| 'REJECTED' \| 'FAILED' \| 'ROLLED_BACK'` | Full pipeline state machine |
| `progress` | `Object` | `{ currentStep, totalChaptersDetected, parsedChapters, parsedVerses, parsedTranslations, percent }` | Polled by `/admin/ingestion` UI |
| `validationReport` | `Object` | `{ passed, expectedTotal, actualTotal, chapterBreakdown[], missingCanonicalIds[], duplicateRefs[], unmappedRefs[], mixedScriptFlags[], translationCoverage }` | Generated by `:id/validate` |
| `stagedEntityIds` | `Object` | `{ chapters: [ObjectId], passages: [ObjectId], translations: [ObjectId], commentaries: [ObjectId], reviews: [ObjectId] }` | Tracks created `DRAFT`/`IN_REVIEW` items for atomic rollback |
| `extractionLogs` | `Array` | `[{ level: 'info'\|'warn'\|'error', step, message, timestamp }]` | Bounded diagnostic trail |
| `errorSummary` | `String` | `''` | Failure message if extraction errors out |
| `retryCount` | `Number` | default `0` | Retry counter |
| `processingLock` | `Object` | `{ lockedAt: Date, workerId: String }` | Prevents concurrent double-execution on same batch |
| `rolledBackAt` / `rolledBackBy` | `Date` / `ObjectId` | `null` | Audit link when unpublished drafts rolled back |

**Indexes on `IngestionBatch`**:
- `{ batchCode: 1 }` (`unique: true`)
- `{ scriptureId: 1, createdAt: -1 }`
- `{ status: 1, createdAt: -1 }`
- `{ 'sourceFile.sha256Hash': 1, editionId: 1 }`

---

## 3. Non-Breaking Additions to Existing Schemas

### 3.1 `Edition` (`backend/src/models/Edition.js`)
- **Add**:
  - `sourceId`: `{ type: ObjectId, ref: 'SourceRegistry', default: null }`
  - `numberingConvention`: `{ type: String, enum: ['700', '701', 'canonical'], default: '700' }`
  - `ingestionBatchId`: `{ type: ObjectId, ref: 'IngestionBatch', default: null }`
  - `commercialUseAllowed`, `attributionRequired`, `shareAlikeRequired` (`Boolean` defaults matching verified PD policy)

### 3.2 `Chapter` (`backend/src/models/Chapter.js`)
- **Add**:
  - `canonicalChapterCode`: `{ type: String, default: '' }` (e.g. `'BG.01'`, indexed with `scriptureId`)
  - `numberingConvention`: `{ type: String, enum: ['700', '701', 'canonical'], default: '700' }`
  - `colophonText`: `{ type: String, default: '' }` (captures *iti śrīmadbhagavadgītāsu...* without polluting verses)
  - `ingestionBatchId`: `{ type: ObjectId, ref: 'IngestionBatch', default: null }`
- **Seed Data Correction**: Align Bhagavad Gita Chapter 13 `passageCount: 34` for `'700'` convention editions (`seedDataFunc.js` line 232 & `scriptureAuditService.js`).

### 3.3 `Passage` (`backend/src/models/Passage.js`)
- **Add**:
  - `canonicalVerseId`: `{ type: String, trim: true }` (e.g. `'BG.02.047'`, `'BG.13.000'` for 701 Ch.13 opening verse)
  - `rawSourceText`: `{ type: String, default: '' }` (immutable raw uploaded/OCR extraction text)
  - `originalSourceVerseNumber`: `{ type: String, default: '' }` (exact verse number string from source file, e.g. `'13.2'` when mapped to `'BG.13.001'`)
  - `isAlternateNumberingVerse`: `{ type: Boolean, default: false }`
  - `alternateReferences`: `[{ editionConvention: String, reference: String, verseNumber: Number }]`
  - `variantRelationships`: `[{ targetCanonicalId: String, relationType: String, note: String }]`
  - `sourceId`: `{ type: ObjectId, ref: 'SourceRegistry', default: null }`
  - `ingestionBatchId`: `{ type: ObjectId, ref: 'IngestionBatch', default: null }`
  - `isOcrDerived`: `{ type: Boolean, default: false }`
  - `ocrConfidence`: `{ type: Number, default: null, min: 0, max: 100 }`
  - `sourceChecksum`: `{ type: String, default: '' }` (SHA-256 of normalized `(canonicalVerseId + sanskritText)`)
- **Indexes Proposed on `Passage`**:
  - `{ scriptureId: 1, editionId: 1, canonicalVerseId: 1 }` (`unique: true`, `partialFilterExpression: { canonicalVerseId: { $type: 'string', $gt: '' } }`) — enforces unique canonical verse per scripture+edition without breaking legacy records prior to backfill!
  - `{ canonicalVerseId: 1, status: 1 }` — fast cross-edition lookup and translation alignment.
  - `{ ingestionBatchId: 1, status: 1 }` — fast batch preview, validation, submit-review, and rollback of unpublished drafts.

### 3.4 `Translation` (`backend/src/models/Translation.js`)
- **Add**:
  - `canonicalVerseId`: `{ type: String, trim: true }` (mirrors linked passage `canonicalVerseId`, e.g. `'BG.02.047'`)
  - `canonicalSpanIds`: `[String]` (explicit mapping when a source translation combines two half-verses/shlokas)
  - `editionId`: `{ type: ObjectId, ref: 'Edition', default: null }`
  - `sourceId`: `{ type: ObjectId, ref: 'SourceRegistry', default: null }`
  - `ingestionBatchId`: `{ type: ObjectId, ref: 'IngestionBatch', default: null }`
  - `commercialUseAllowed`: `{ type: Boolean, default: false }`
  - `attributionRequired`: `{ type: Boolean, default: true }`
  - `shareAlikeRequired`: `{ type: Boolean, default: false }`
  - `permissionDocumentRef`: `{ type: String, default: '' }`
  - `isMachineGenerated`: `{ type: Boolean, default: false }` (blocked from `PUBLISHED` status in validator & controller)
  - `contentChecksum`: `{ type: String, default: '' }` (SHA-256 of normalized text + translator + language for idempotency)
- **Indexes Proposed on `Translation`**:
  - `{ passageId: 1, language: 1, contentChecksum: 1 }` (`unique: true`, `partialFilterExpression: { contentChecksum: { $type: 'string', $gt: '' } }`) — guarantees repeated ingestion cannot insert duplicate identical translations.
  - `{ ingestionBatchId: 1, status: 1 }` — batch preview & safe rollback.

### 3.5 `ContentReview` & `ContentVersion`
- **`ContentReview` (`backend/src/models/ContentReview.js`)**:
  - Extend `entityType` enum to include `'Commentary'` and `'IngestionBatch'`.
  - Add `ingestionBatchId`: `{ type: ObjectId, ref: 'IngestionBatch', default: null }`.
  - Add index `{ ingestionBatchId: 1, status: 1 }`.
- **`ContentVersion` (`backend/src/models/ContentVersion.js`)**:
  - Extend `entityType` enum to include `'Commentary'` and `'SourceRegistry'`.

---

## 4. Safe Migration & Backfill Sequence (Zero Downtime / Zero Data Loss)

1. **Pre-Migration Backup**: Snapshot existing `localhost/sanatana_dharma` MongoDB collections (`mongodump` or JSON export) prior to running migration.
2. **Phase A — Additive Schema Deployment**: Deploy `SourceRegistry`, `IngestionBatch`, and additive optional fields onto `Edition`, `Chapter`, `Passage`, `Translation`, `ContentReview`, and `ContentVersion`.
3. **Phase B — Non-Destructive Backfill Script (`backend/scripts/migrateGitaCanonicalIds.js`)**:
   - Backfill `canonicalChapterCode` (`'BG.01'..'BG.18'`) onto existing Gita `Chapter` documents without altering `_id` values.
   - Backfill `canonicalVerseId` (`BG.01.001`, `BG.01.002`, `BG.01.047`, `BG.02.011`, `BG.02.020`, `BG.02.047`, `BG.02.048`, `BG.02.071`, `BG.04.007`, `BG.04.008`), `rawSourceText`, and `sourceChecksum` onto existing 10 Gita `Passage` documents (preserving bookmarks, notes, and reading progress intact).
   - Backfill `contentChecksum` and `canonicalVerseId` onto existing `Translation` documents and flag unverified modern translations cleanly without falsely auto-granting commercial PD flags.
   - Sync new partial-unique and batch compound indexes (`syncIndexes()`).
4. **Phase C — Verification Gate**: Verify all existing backend tests (`43/43`) and live reader/dashboard/admin routes continue working 100% before executing the **Chapter 1 Controlled Pilot**.
