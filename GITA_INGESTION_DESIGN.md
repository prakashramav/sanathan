# BHAGAVAD GITA INGESTION SYSTEM DESIGN (`GITA_INGESTION_DESIGN.md`)

**Phase**: Phase 2 — Architecture, Extraction, Sanskrit NLP & Editorial Pipeline  
**Date**: November 27, 2026

---

## 1. End-to-End Pipeline Architecture

Every imported file flows through an auditable, non-destructive staging pipeline. **No automated extraction, parser, or OCR pass may publish verses or translations directly (`status` is strictly `'DRAFT'` or `'IN_REVIEW'`).**

```
[Admin / Editor Upload]
   │  (Select approved SourceRegistry + Edition metadata + Convention 700/701)
   ▼
[License & File Validation Gate]
   │  - SourceRegistry check (verificationStatus=APPROVED, ingestionAllowed=true)
   │  - Extension + MIME + magic-byte verify; <= 25 MB limit
   │  - SHA-256 hash stored on IngestionBatch (duplicate/idempotency guard)
   ▼
[Async Background IngestionWorker (MongoDB-Backed State Machine)]
   │  - Format Extractors: TXT | JSON | XML | TEI-XML | PDF-Text | PDF-OCR
   │  - Raw content checksummed & stored untouched in `rawSourceText`
   │  - Sanskrit Processor: NFC preservation, Devanagari/IAST/Telugu checks, danda & boundaries
   │  - Canonical Mapper: `BG.CC.VVV` (700 vs 701 Chapter 13 explicit offset/preservation)
   ▼
[Idempotent Staging into Draft Collections]
   │  - Upserts staged Chapter / Passage / Translation records with status='DRAFT'
   │  - Attaches `ingestionBatchId`, `sourceId`, `verificationStatus='PENDING_REVIEW'`
   ▼
[Validation & Diff Preview (/admin/ingestion)]
   │  - Chapter count check (18 chapters), per-chapter canonical check (47,72,...,34/35,...,78)
   │  - Duplicate canonical ID check, missing verse report, translation coverage check
   ▼
[Submit to Editorial Review (ContentReview + AuditLog)]
   │  - Reviewer compares Sanskrit + translations side-by-side (/admin & /admin/ingestion)
   │  - Approve -> transitions to PUBLISHED & creates AuditLog
   │  - Reject / Request Changes / Rollback -> deletes unpublished drafts or returns to DRAFT
```

### Worker Queue Decision (Task 3 Infrastructure Evaluation)
- **Observation**: Although `docker-compose.yml` defines a `redis:7-alpine` container, `backend/package.json` contains zero Redis/BullMQ clients and production/local runs operate directly against Node.js + MongoDB (including `mongodb-memory-server` fallback in tests).
- **Decision**: Implement a **MongoDB-backed `IngestionBatch` state machine + Node asynchronous background worker (`IngestionWorker` / `worker_threads` or async job runner with lock fields `processingLockId`, `lockedAt`, `retryCount`)**, keeping extraction cleanly decoupled behind an `enqueueBatchExtraction(batchId)` interface. Do **not** add Redis/BullMQ unless multi-replica distributed worker scaling is required in a later phase.

---

## 2. File Handling & Format Extractors (Task 3)

### Allowed Formats & Validation Rules
| Format | Allowed Extensions & MIME | Library / Parser Strategy | Safety / OCR Policy |
| :--- | :--- | :--- | :--- |
| **Plain Text** | `.txt` (`text/plain`) | UTF-8 BOM strip, line/chapter regex & Devanagari/IAST boundary scanner | Preserve raw text verbatim |
| **JSON** | `.json` (`application/json`) | Strict Zod structural validation (compatible with `data/scriptures/*.json` schema or verse arrays) | Reject oversized nested depth |
| **XML** | `.xml` (`application/xml`, `text/xml`) | Safe non-XXE XML parser (`fast-xml-parser` with entity expansion disabled) | Prevents XXE / Billion Laughs |
| **TEI-XML** | `.xml`, `.tei` | TEI namespace mapper reading `<div type="adhyaya" n="1">`, `<lg n="1">`, `<l>`, `<note>` | Preserves `<app>` / `<rdg>` apparatus variants |
| **Text PDF** | `.pdf` (`application/pdf`) | Magic-byte `%PDF-` check + text layer extractor (`pdf-parse` / `pdfjs-dist`) | Verify non-empty Devanagari/IAST Unicode text; flag low yield |
| **OCR PDF** | `.pdf` (scanned raster pages) | Page raster + Tesseract `san` + `eng` OCR adapter (isolated worker step) | Marked `isOcrDerived: true`, forced `status: 'DRAFT'`, minimum manual double-verification before approval |

### Security Controls on Upload
- `multer` memory/quarantine disk storage outside Next.js static `public/` directories (`/backend/storage/quarantine/ingestion/`), randomized UUID filename on disk (never trusting client filename).
- Verify file size `<= 25 MB`, magic bytes matching extension, and compute `SHA-256` digest immediately before storing batch.
- Reject identical `SHA-256` re-uploads for the same `(editionId, targetScope)` unless explicitly marked as a retry of a failed batch.

---

## 3. Sanskrit Text Processing & Orthography Validation (Task 4)

1. **Immutability Guarantee**: Store untouched extracted UTF-8 snippet in `Passage.rawSourceText`. Never overwrite `rawSourceText` with search normalization.
2. **Unicode Normalization Separation**:
   - Store canonical display text in **Unicode NFC** (`sanskritText`), ensuring Devanagari *matras*, *candrabindu*, *anusvara* (`ं`), *visarga* (`ः`), *avagraha* (`ऽ`), and *halanta* (`्`) compose deterministically without altering reading semantics.
   - Generate search indexing key (`normalizedSearch`) via existing `backend/src/utils/sanskritNormalizer.js` ONLY into `normalizedSearch`.
3. **Orthography & Script Purity Validators**:
   - **Devanagari Gate**: Ensure `sanskritText` contains Devanagari block (`\u0900-\u097F`) and **reject/flag foreign Indic script contamination** (such as Telugu `\u0C00-\u0C7F` or Tamil/Kannada mixed into Devanagari, catching defects like the existing `ईशावास्योपनिषత్` typo).
   - **IAST Preservation**: Validate balanced diacritics (`ā ī ū ṛ ṝ ḷ ḹ ṃ ṁ ḥ ṅ ñ ṭ ḍ ṇ ś ṣ`) and prevent ASCII lossy stripping inside `Passage.transliteration`.
   - **Telugu-Script Sanskrit Separation**: Validate `\u0C00-\u0C7F` inside `Passage.teluguScript` cleanly and ensure Telugu prose meanings never populate `Passage.teluguScript` (prose translations belong exclusively in `Translation` with `language: 'te'`).
   - **Danda / Double-Danda Handling**: Recognize both Devanagari dandas (`।`, `॥`), ASCII transliteration pipes (`|`, `||`), and Indic/Devanagari verse numerals (`॥ १-४७ ॥`, `॥ २.४७ ॥`) for boundary detection while preserving original punctuation marks verbatim in `rawSourceText` and `sanskritText`.

---

## 4. Multilingual Translation Import (Task 6)

- Translations (`en`, `hi`, `te`, `sa`) and Commentaries/Word-by-Word (`Commentary`) are imported as independent batches or aligned translation payloads keyed to **`canonicalVerseId` (`BG.02.047`)**.
- Mandatory fields verified per record before persisting:
  - `language`, `translator`, `translationType`, `attributionSource`, `publicationYear`, `copyrightStatus`, `spdxLicenseId`, `commercialUseAllowed`, `attributionRequired`, `shareAlikeRequired`, `isMachineGenerated`.
- Machine-generated translations (`isMachineGenerated: true`) cannot pass `submit-review` for publication and are rejected if attempting transition to `APPROVED`/`PUBLISHED`.

---

## 5. Admin Ingestion UI (`/admin/ingestion`, Task 8 & Task 9)

Built under the existing Heritage UI design (`max-w-6xl`, Ivory/Parchment cards, Saffron/Antique Gold accents, `Navbar` CMS navigation):
- **Role Permissions**:
  - Upload, configure edition, extract, validate, trigger rollback, and submit to review: `editor`, `admin`, `super_admin`.
  - Final peer approval / rejection / request-changes: `reviewer`, `admin`, `super_admin` (reusing existing `POST /api/v1/admin/reviews/:reviewId/decide` + comparison drawer).
- **UI Panels**:
  1. **Source & License Selector**: Displays verified sources from `SourceRegistry` with visual gate badges (`APPROVED`, `CC-PD-Mark`, `Commercial OK` vs `BLOCKED — Reference Only`), preventing upload until an approved source is selected.
  2. **Batch Creation & Upload Zone**: Select Target Chapter Scope (`Pilot: Chapter 1` or multi-chapter/full book), numbering convention (`700` vs `701`), file format, edition metadata, and file upload.
  3. **Live Processing Progress & Extraction Logs**: Polls `GET /api/v1/admin/ingestion/:id` showing status (`CREATED -> UPLOADED -> EXTRACTING -> VALIDATED -> IN_REVIEW`), timestamped logs, SHA-256 hash, and error diagnostics.
  4. **Validation Reports**:
     - Chapter Verse Count Matrix (`Actual vs Expected` per chapter against 700 or 701 spec).
     - Missing Verse Report (`BG.01.003–BG.01.046` style compressed ranges).
     - Duplicate Verse & Variant Conflict Report (including 701 Ch. 13 `BG.13.000` handling).
     - Translation & Attribution Coverage Matrix (`sa` Devanagari, `IAST`, `te` script, `te`, `hi`, `en` translations).
  5. **Side-by-Side Preview & Rollback**: Inspect raw source text vs normalized Sanskrit/IAST/translations, submit batch to `IN_REVIEW`, or execute safe one-click **Rollback** (`POST /api/v1/admin/ingestion/:id/rollback`) deleting all unpublished `DRAFT` records linked to that `ingestionBatchId` while preserving existing `PUBLISHED` data and writing an `AuditLog`.

---

## 6. API Endpoints Specification (Task 10)

All routes sit under `/api/v1/admin/ingestion`, protected by `authenticate` and role guards (`requireRoles('editor', 'admin', 'super_admin')` for ingestion actions; `GET` preview/inspection also accessible to `'reviewer'`):

| Method & Path | Role Required | Purpose |
| :--- | :--- | :--- |
| `GET /api/v1/admin/sources` | `reviewer`, `editor`, `admin`, `super_admin` | List registered sources & live licensing gate statuses |
| `POST /api/v1/admin/sources` | `admin`, `super_admin` | Register/verify a `SourceRegistry` entry (audited in `AuditLog`) |
| `GET /api/v1/admin/ingestion/batches` | `reviewer`, `editor`, `admin`, `super_admin` | List ingestion batch history with pagination & status filter |
| `POST /api/v1/admin/ingestion/batches` | `editor`, `admin`, `super_admin` | Create new ingestion batch after validating `SourceRegistry` license gate |
| `POST /api/v1/admin/ingestion/:id/upload` | `editor`, `admin`, `super_admin` | Multipart upload, size/magic-byte validation, SHA-256 hashing |
| `POST /api/v1/admin/ingestion/:id/extract` | `editor`, `admin`, `super_admin` | Enqueue/run format parser, Sanskrit validator & canonical mapper into `DRAFT` records |
| `GET /api/v1/admin/ingestion/:id` | `reviewer`, `editor`, `admin`, `super_admin` | Fetch batch status, SHA-256, chapter metrics, error & extraction logs |
| `GET /api/v1/admin/ingestion/:id/preview` | `reviewer`, `editor`, `admin`, `super_admin` | Paginated preview of extracted raw text, parsed Devanagari/IAST/Telugu, and translations |
| `POST /api/v1/admin/ingestion/:id/validate` | `editor`, `admin`, `super_admin` | Run 700/701 canonical completeness, duplicate, orthography, & translation coverage validation |
| `POST /api/v1/admin/ingestion/:id/submit-review` | `editor`, `admin`, `super_admin` | Create `ContentReview` records & transition staged drafts from `DRAFT` to `IN_REVIEW` |
| `POST /api/v1/admin/ingestion/:id/rollback` | `editor`, `admin`, `super_admin` | Delete all unpublished (`DRAFT`/`IN_REVIEW`) Passages/Translations/Reviews tagged with `:id` (never touches `PUBLISHED`) and write `AuditLog` |

---

## 7. Phased Execution & Pilot Plan (Task 12)

1. **Approval Gate (Current Step)**: User reviews & approves `GITA_SOURCE_CATALOG.md`, `GITA_LICENSE_REGISTER.md`, `GITA_NUMBERING_MAPPING.md`, `GITA_INGESTION_DESIGN.md`, and `SCHEMA_MIGRATION_PROPOSAL.md`.
2. **Schema Migration & Source Registry**: Add `SourceRegistry`, `IngestionBatch`, additive fields, backfill existing 10 Gita passages with `BG.CC.VVV` canonical IDs, and enforce strict Zod validators.
3. **Core Infrastructure & Parsers**: Implement upload security, SHA-256 hashing, async `IngestionWorker`, TXT/JSON/XML/TEI-XML/PDF extractors, Sanskrit orthography validator, and `700/701` mapper.
4. **Chapter 1 Controlled Pilot**: Register authorized Public Domain source (e.g., pre-1929 Swami Swarupananda / Anandashrama Chapter 1), ingest **all 47 verses (`BG.01.001–BG.01.047`)** into `DRAFT`, inspect in `/admin/ingestion`, compare line-by-line against printed source, submit to `IN_REVIEW`, and verify idempotency + rollback before approving Chapter 1.
5. **Translations & Full 18-Chapter Rollout**: Once Chapter 1 pilot passes editorial & QA verification, ingest Chapters 2–18 (`700` canonical verses), attach verified English/Telugu/Hindi translations per approved license registry, complete peer review in Admin CMS, re-index Qdrant RAG embeddings cleanly, and publish only approved items.
