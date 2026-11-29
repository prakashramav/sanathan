# DATABASE DESIGN & MONGOOSE SCHEMAS: SANATANA DHARMA

**Updated**: November 27, 2026 (Phase 2 SourceRegistry, IngestionBatch & Canonical Verse Additions)

## 1. Overview
The MongoDB data layer comprises **23 Mongoose collections** separating original Sanskrit canonical texts (`Scripture`, `Edition`, `Section`, `Chapter`, `Passage`), multilingual translations (`Translation`), traditional commentaries (`Commentary`), ingestion provenance (`SourceRegistry`, `IngestionBatch`), user study state (`Bookmark`, `BookmarkCollection`, `PersonalNote`, `ReadingProgress`), billing (`Plan`, `Subscription`, `Payment`), and editorial governance (`ContentReview`, `ContentVersion`, `AuditLog`).

---

## 2. Conceptual Entity Relationships

```mermaid
erDiagram
    ScriptureCategory ||--o{ Scripture : contains
    Scripture ||--o{ Edition : has
    Edition ||--o{ Section : partitions
    Section ||--o{ Chapter : contains
    Chapter ||--o{ Passage : comprises
    Passage ||--o{ Translation : translated_in
    Passage ||--o{ Commentary : commented_by
    Passage ||--o{ AudioRecording : recited_in
    User ||--o{ BookmarkCollection : organizes
    User ||--o{ Bookmark : saves
    BookmarkCollection ||--o{ Bookmark : groups
    User ||--o{ PersonalNote : records
    User ||--o{ ReadingProgress : tracks
    User ||--o{ Subscription : subscribes
    User ||--o{ Payment : makes
    User ||--o{ AuditLog : triggers
```

---

## 3. Collections & Key Schema Additions

### Core Corpus & Attribution Collections
1. **`ScriptureCategory`**: `name` (unique), `slug` (unique), `sanskritName`, `description`, `traditionalClassification`, `displayOrder`, `icon`, `isActive`.
2. **`Scripture`**: `title`, `transliteratedTitle`, `sanskritTitle`, `slug` (unique), `categoryId`, `description`, `traditionalAuthor`, `estimatedPeriod`, `structuralType`, `status` (`DRAFT | IN_REVIEW | APPROVED | PUBLISHED`), `totalChapters`, `totalPassages`, `coverImageUrl`, `isFeatured`, `displayOrder`.
3. **`Edition`**: Core attribution fields plus Phase 2 `sourceId`, `numberingConvention` (`700 | 701 | canonical | UNKNOWN`), `ingestionBatchId`, `commercialUseAllowed`, `attributionRequired`, `shareAlikeRequired`.
4. **`Section`**: `editionId`, `sectionType`, `sectionNumber`, `title`, `sanskritTitle`, `description`, `order`.
5. **`Chapter`**: Core fields plus Phase 2 `canonicalChapterCode` (`BG.01..BG.18`), `numberingConvention`, `colophonText`, `ingestionBatchId`.
6. **`Passage`**: Core fields plus Phase 2 `canonicalVerseId` (`BG.CC.VVV`), immutable `rawSourceText`, `originalSourceVerseNumber`, `isAlternateNumberingVerse`, `alternateReferences[]`, `variantRelationships[]`, `sourceId`, `ingestionBatchId`, `isOcrDerived`, `ocrConfidence`, `sourceChecksum`.
7. **`Translation`**: Core fields plus Phase 2 `canonicalVerseId`, `canonicalSpanIds[]`, `editionId`, `sourceId`, `ingestionBatchId`, `commercialUseAllowed`, `attributionRequired`, `shareAlikeRequired`, `permissionDocumentRef`, `isMachineGenerated` (validation blocks `APPROVED`/`PUBLISHED`), `contentChecksum`.
8. **`Commentary`**: `scriptureId`, `passageId`, `editionId`, `language` (`sa | en | hi | te`), `author`, `tradition`, `workTitle`, `commentaryText`, `publisher`, `publicationYear`, `copyrightStatus`, `spdxLicenseId`, `verificationStatus`, `status`.
9. **`AudioRecording`**: `passageId`, `chapterId`, `title`, `audioUrl`, `durationSeconds`, `reciter`, `tradition`, `attribution`, `license`, `isPremiumOnly`.
22. **`SourceRegistry`** *(Phase 2)*: `sourceKey` (unique), `sourceTitle`, `sourceType`, `editor`, `publisher`, `publicationYear`, `printedEditionReference`, `sourceUrl`, `digitalTranscriber`, `sourceRevision`, `license`, `spdxLicenseId`, `copyrightStatus`, `commercialUseAllowed`, `attributionRequired`, `shareAlikeRequired`, `permissionDocumentRef`, `verificationStatus`, `ingestionAllowed`, `restrictionNotes`, `requiredAttributionText`, `verifiedBy`, `verifiedAt`.
23. **`IngestionBatch`** *(Phase 2)*: `batchCode` (unique), `sourceId`, `scriptureId`, `editionId`, `batchLabel`, `targetChapters[]`, `numberingConvention`, `fileFormat` (`TXT | JSON | XML | TEI_XML | PDF_TEXT | PDF_OCR`), `uploadedFilePath`, `originalFileName`, `fileSizeBytes`, `fileMimeType`, `fileSha256`, `status`, `processingLock`, `lockedAt`, `retryCount`, `maxRetries`, `progress`, `stagedChapterIds[]`, `stagedPassageIds[]`, `stagedTranslationIds[]`, `stagedCommentaryIds[]`, `validationReport`, `extractionLogs[]`, `errorMessage`, `createdBy`, `submittedForReviewBy`, `rolledBackBy`, `rollbackReason`.

### Users, Study State & Billing
10. **`User`**: `name`, `email` (unique, lowercase), `passwordHash`, `role`, `isEmailVerified`, `avatarUrl`, `preferences`, `readingStreak` (`currentStreak`, `longestStreak`, `lastActiveDate`), `isActive`, `tokenVersion` (server-side JWT revocation counter).
11. **`Bookmark`**: `userId`, `passageId`, `collectionId`, `label`, `colorTag`.
12. **`BookmarkCollection`**: `userId`, `name`, `description`, `color`.
13. **`PersonalNote`**: `userId`, `passageId`, `noteText`, `isPrivate` (default `true`), `tags[]`.
14. **`ReadingProgress`**: `userId`, `scriptureId`, `lastChapterId`, `lastPassageId`, `completedPassages[]`, `percentCompleted`, `lastReadAt`.
15. **`ReadingPlan`**: `title`, `slug` (unique), `description`, `scriptureId`, `durationDays`, `difficulty`, `dailyPortions[]`, `isPremiumOnly`, `isActive`.
16. **`Plan`**: `planId` (unique), `name`, `description`, `priceINR`, `priceUSD`, `interval`, `features[]`, `isPopular`, `isActive`.
17. **`Subscription`**: `userId`, `planId`, `gateway`, `gatewaySubscriptionId`, `gatewayCustomerId`, `status`, `startDate`, `currentPeriodEnd`, `cancelAtPeriodEnd`.
18. **`Payment`**: `userId`, `subscriptionId`, `amount`, `currency`, `gateway`, `paymentId`, `orderId`, `status`, `receiptUrl`, `metadata`.

### Governance & Revision Control
19. **`ContentReview`**: `entityType` (`Passage | Translation | Edition | Scripture`), `entityId`, `submittedBy`, `reviewerId`, `status` (`PENDING | APPROVED | CHANGES_REQUESTED | REJECTED`), `comments`, `orthographyVerified`, `sourceVerified`, `decidedAt`.
20. **`ContentVersion`**: `entityType`, `entityId`, `versionNumber`, `snapshotData`, `changedBy`, `changeReason`.
21. **`AuditLog`**: `userId`, `action`, `targetEntity`, `targetId`, `metadata`, `ipAddress`, `createdAt`.

---

## 4. Verified Index Strategy (Task 7)

All indexes follow the Equality → Sort → Range (ESR) rule with redundant single-field prefix indexes eliminated and verified via `backend/tests/indexes.test.js` and `backend/scripts/syncIndexes.js`:

| Model | Active Non-`_id` Indexes | Primary Query Patterns Covered |
| :--- | :--- | :--- |
| **`Scripture`** | `{ slug: 1 }` (`unique`), `{ status: 1, displayOrder: 1, title: 1 }`, `{ status: 1, isFeatured: 1, displayOrder: 1 }`, `{ categoryId: 1, status: 1, displayOrder: 1, title: 1 }`, text index on `title`, `transliteratedTitle`, `sanskritTitle` | Catalog browse/pagination, homepage featured list, category page, slug lookup |
| **`Edition`** | `{ scriptureId: 1, status: 1 }`, `{ scriptureId: 1, isDefault: 1 }` | Published editions per scripture, ingestion default edition resolution |
| **`Chapter`** | `{ editionId: 1, chapterNumber: 1 }` (`unique`), `{ scriptureId: 1, chapterNumber: 1 }`, `{ sectionId: 1 }` | Ordered chapter lists per scripture, chapter ingestion uniqueness |
| **`Passage`** | `{ chapterId: 1, passageNumber: 1 }` (`unique`), `{ chapterId: 1, status: 1, passageNumber: 1 }`, `{ scriptureId: 1, status: 1, passageNumber: 1 }`, `{ scriptureId: 1, editionId: 1, canonicalVerseId: 1 }` (`unique`, partial non-empty string), `{ canonicalVerseId: 1, status: 1 }`, `{ ingestionBatchId: 1, status: 1 }`, `{ status: 1 }`, `{ verificationStatus: 1 }`, `{ displayReference: 1 }`, `{ editionId: 1 }`, `{ normalizedSearch: 1 }`, text index `{ normalizedSearch: 'text' }` | Chapter reader, `/scriptures/:slug/full`, canonical verse uniqueness per scripture+edition, batch staging/rollback, search |
| **`Translation`** | `{ passageId: 1, status: 1, language: 1 }`, `{ status: 1, language: 1 }`, `{ canonicalVerseId: 1, language: 1 }`, `{ passageId: 1, language: 1, contentChecksum: 1 }` (`unique`, partial non-empty string), `{ ingestionBatchId: 1, status: 1 }`, `{ verificationStatus: 1 }` | Passage translation lookup, idempotent checksum uniqueness, batch rollback |
| **`SourceRegistry`** | `{ sourceKey: 1 }` (`unique`), `{ ingestionAllowed: 1, verificationStatus: 1 }` | License gate lookup before batch creation/extraction |
| **`IngestionBatch`** | `{ batchCode: 1 }` (`unique`), `{ scriptureId: 1, status: 1, createdAt: -1 }`, `{ editionId: 1, fileSha256: 1 }` (partial non-empty), `{ processingLock: 1, lockedAt: 1 }` | Batch dashboard, duplicate upload detection, stale lock recovery |
| **`Commentary`** | `{ passageId: 1, status: 1, language: 1 }`, `{ scriptureId: 1, status: 1 }`, `{ verificationStatus: 1 }` | Passage & scripture commentary loading |
| **`ScriptureCategory`** | `{ name: 1 }` (`unique`), `{ slug: 1 }` (`unique`), `{ isActive: 1, displayOrder: 1, name: 1 }` | Active category list ordered by `displayOrder, name` |
| **`Bookmark`** | `{ userId: 1, passageId: 1 }` (`unique`), `{ userId: 1, createdAt: -1 }`, `{ userId: 1, collectionId: 1, createdAt: -1 }`, `{ passageId: 1 }` | Toggle uniqueness, dashboard sorted bookmarks, collection filter & cleanup |
| **`BookmarkCollection`** | `{ userId: 1, name: 1 }` (`unique`) | Unique per-user collections sorted by `name` |
| **`PersonalNote`** | `{ userId: 1, passageId: 1 }`, `{ userId: 1, updatedAt: -1 }`, `{ passageId: 1 }` | Per-passage upsert, dashboard chronological notes |
| **`ReadingProgress`** | `{ userId: 1, scriptureId: 1 }` (`unique`), `{ userId: 1, lastReadAt: -1 }`, `{ scriptureId: 1 }` | Per-scripture checkpoint upsert and recent reading feed |
| **`ContentReview`** | `{ status: 1, createdAt: -1 }`, `{ entityType: 1, entityId: 1 }` | Admin review queue sorted newest-first, target lookup |
| **`ContentVersion`** | `{ entityType: 1, entityId: 1, versionNumber: 1 }` (`unique`) | Immutable version snapshots per entity |
| **`AuditLog`** | `{ userId: 1 }`, `{ action: 1 }`, `{ createdAt: -1 }`, `{ targetEntity: 1, createdAt: -1 }` | Full admin audit log & reviewer editorial history |
| **`Subscription` / `Payment`** | `Subscription`: `{ userId: 1, status: 1, currentPeriodEnd: -1 }`; `Payment`: `{ userId: 1 }`, `{ paymentId: 1 }`, `{ orderId: 1 }`, `{ status: 1, createdAt: -1 }` | Active subscription check and admin recent captured payments |
| **`ReadingPlan` / `Plan` / `Section`** | `ReadingPlan`: `{ slug: 1 }` (`unique`), `{ isActive: 1 }`; `Plan`: `{ planId: 1 }` (`unique`), `{ isActive: 1 }`; `Section`: `{ editionId: 1, sectionNumber: 1 }` (`unique`) | Active plans catalog and hierarchical editions |
