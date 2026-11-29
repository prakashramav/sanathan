# CONTENT VERIFICATION REPORT: SANATANA DHARMA SCRIPTURES

**Verification Date**: November 27, 2026  
**Audit Tooling**: `backend/src/services/scriptureAuditService.js` & `backend/scripts/verifyScriptureData.js`  
**Verified Sources Inspected**:
- Live MongoDB database (`localhost:27017/sanatana_dharma`)
- Canonical seed initializer (`backend/scripts/seedDataFunc.js`)
- Seed JSON corpora (`data/scriptures/bhagavad-gita-core.json`, `data/scriptures/isha-upanishad.json`, `data/scriptures/rigveda-samhita.json`)

> **Zero-Fabrication Notice**: No missing verses, translations, or commentaries were generated during this audit. All counts below reflect exact queries against the existing database and seed files.

---

## 1. Executive Summary & Live vs. Seed Inventory

### 1.1 Scripture Completeness Matrix

| Scripture | Category | Canonical Chapters | Canonical Verses | Live DB Chapters | Seed (`seedDataFunc`) Chapters | Seeded Passages | Missing Passages | Verification Summary |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Bhagavad Gita** (`bhagavad-gita`) | Itihasas | 18 | 700 | 3 (Ch. 1, 2, 4) | 18 (headers) | **10** (1.43%) | **690** | Partial seed; Chapters 3 & 5–18 have 0 verses |
| **Isha Upanishad** (`isha-upanishad`) | Upanishads | 1 | 18 | 1 (Ch. 1) | 1 (Ch. 1) | **18** (100%) | **0** | All 18 mantras complete (`Isha Up. 1–18`) |
| **Rigveda Samhita** (`rigveda-samhita`) | Vedic Literature | 10 Mandalas | 10,552 | 1 (Mandala 3) | 1 (Mandala 3) | **1** (0.01%) | **10,551** | Representative Gayatri Mantra (`RV 3.62.10`) only |

### 1.2 Global Totals Observed

| Collection | Live MongoDB (`localhost/sanatana_dharma`) | Fresh `runSeed()` (`seedDataFunc.js`) |
| :--- | :---: | :---: |
| Categories | 3 | 5 |
| Scriptures | 3 | 3 |
| Editions | 3 | 3 |
| Chapters | 5 | 20 |
| Passages | 29 | 29 |
| Translations (`en`, `te`, `hi`) | 87 (29 per language; `sa`: 0) | 87 (29 per language; `sa`: 0) |
| Commentaries | 5 | 5 |
| Audio Recordings | 0 | 2 |
| Reading Plans | 0 | 1 |

---

## 2. Verse-by-Verse Completeness & Script Verification

### 2.1 Bhagavad Gita (`bhagavad-gita`)
- **Chapters & Verses Present (10 / 700)**:
  - **Chapter 1** (*Arjuna Vishada Yoga*): **3 / 47** verses (`BG 1.1`, `BG 1.2`, `BG 1.47`) — **44 missing** (`1.3–1.46`).
  - **Chapter 2** (*Sankhya Yoga*): **5 / 72** verses (`BG 2.11`, `BG 2.20`, `BG 2.47`, `BG 2.48`, `BG 2.71`) — **67 missing** (`2.1–2.10`, `2.12–2.19`, `2.21–2.46`, `2.49–2.70`, `2.72`).
  - **Chapter 4** (*Jnana Karma Sannyasa Yoga*): **2 / 42** verses (`BG 4.7`, `BG 4.8`) — **40 missing** (`4.1–4.6`, `4.9–4.42`).
  - **Chapters 3 & 5–18**: **0 / 539** verses across 15 chapters (note: live MongoDB also lacks `Chapter` metadata records for Chapters `3` and `5–18`, whereas `seedDataFunc.js` seeds all 18 chapter headers).
- **Sanskrit, IAST, & Telugu Script**: **10 / 10** seeded passages contain non-empty Devanagari (`sanskritText`), IAST (`transliteration`), and Telugu script (`teluguScript`).
- **Translations (`en`, `te`, `hi`)**: **10 / 10** seeded passages contain all three translation languages (`0` missing translations). No Sanskrit (`sa`) `Translation` records exist.
- **Word-by-Word (`wordByWordMeaning`)**: Present on 4 verses (`BG 1.1`, `BG 2.20`, `BG 2.47`, `BG 4.7`); **missing on 6 / 10** seeded verses (`BG 1.2`, `BG 1.47`, `BG 2.11`, `BG 2.48`, `BG 2.71`, `BG 4.8`).
- **Commentaries**: Present on 2 verses (`BG 2.20`, `BG 2.47`, totaling 3 commentary records); **missing on 8 / 10** seeded verses.

### 2.2 Isha Upanishad (`isha-upanishad`)
- **Mantras Present**: **18 / 18** (`Isha Up. 1` through `Isha Up. 18` — **complete**).
- **Sanskrit, IAST, & Telugu Script**: **18 / 18** passages contain Devanagari (`sanskritText`), IAST (`transliteration`), and Telugu script (`teluguScript`).
- **Translations (`en`, `te`, `hi`)**: **18 / 18** mantras contain English, Telugu, and Hindi translations (`54` records; `0` missing translations).
- **Word-by-Word (`wordByWordMeaning`)**: Present on `Isha Up. 1` only; **missing on 17 / 18** mantras (`Isha Up. 2–18`).
- **Commentaries**: Present on `Isha Up. 1` (`Adi Shankaracharya`, translated by Swami Gambhirananda); **missing on 17 / 18** mantras (`Isha Up. 2–18`).
- **Seed Orthography Defect**: In `backend/scripts/seedDataFunc.js` (line 266), `Chapter.sanskritTitle` for Isha Upanishad reads `'ईशावास्योपनिषత్ सम्पूर्णम्'`, mixing Telugu Unicode characters (`షత్`) inside Devanagari text (the JSON source `data/scriptures/isha-upanishad.json` contains clean Devanagari `'ईशावास्योपनिषद् सम्पूर्णम्'`).

### 2.3 Rigveda Samhita (`rigveda-samhita`)
- **Mandalas & Mantras Present**: **1 / 10 Mandalas** (`Mandala 3` header only; Mandalas `1–2` and `4–10` absent) and **1 / 10,552 mantras** (`RV 3.62.10` — Gayatri Mantra; **10,551 mantras missing**).
- **Content Quality on `RV 3.62.10`**: Complete Devanagari, IAST, Telugu script, word-by-word padavibhaga, Sāyaṇa Bhāṣya commentary (`1`), and `en`/`te`/`hi` translations.

---

## 3. Edition Attribution & Translation Licensing Findings

### 3.1 Edition Records Verified
All three scriptures have linked `Edition` records with `name`, `editor`, `publisher`, `publicationYear`, `copyrightStatus: PUBLIC_DOMAIN`, `spdxLicenseId: CC-PD-Mark`, and `verificationStatus: VERIFIED`:
1. **Bhagavad Gita**: *Bhandarkar Oriental Research Institute (BORI) Critical Edition Standard Text* (Pandit S. D. Satavalekar & BORI Editorial Board, 1945).
2. **Isha Upanishad**: *Shukla Yajurveda Kanva Recension Standard Edition* — Live DB lists editor `"Traditional Vedic Scholars Council"` / `"Public Domain Vedic Scripture Archives"` (`1879`); `isha-upanishad.json` lists `"Traditional Vedic Scholars Council / F. Max Müller"` / `"Oxford University Press / Anandashrama Sanskrit Series"` (`1879`).
3. **Rigveda Samhita**: Live DB lists `"Shakalya Shakha Standard Vedic Recension"` / `"Vedic Research Council"` / `"Vedic Heritage Foundation"` (`1890`); `rigveda-samhita.json` lists `"Shakala Shakha Standard Samhita Text"` / `"F. Max Müller & Theodor Aufrecht"` / `"Vedic Heritage Foundation / Chowkhamba Sanskrit Series"` (`1890`).

### 3.2 Attribution & Licensing Gaps Discovered

1. **Stale Pre-Refactor Metadata in Live MongoDB (`localhost/sanatana_dharma`)**:
   - **27 / 29 Passages** in live MongoDB (`BG 1.1`, `1.2`, `1.47`, `2.11`, `2.20`, `2.47`, `2.48`, `2.71`, all `Isha Up. 1–18`, and `RV 3.62.10`) have an empty `sourceCitation` field.
   - Pre-refactor `Translation` documents in live MongoDB have `copyrightStatus` and `spdxLicenseId` unset (`UNSET (NO-SPDX)`), whereas `backend/scripts/seedDataFunc.js` sets these fields on fresh seeds. Because `scripts/ingest-book.js` skips updating pre-existing `Passage` and `Translation` documents (`if (!passage)` / `if (!existsT)`), running incremental ingestion did not backfill missing `sourceCitation` or licensing fields.
2. **Edition-Level Copyright Inheritance onto Modern Translations & Commentaries**:
   - None of the seed JSON files (`bhagavad-gita-core.json`, `isha-upanishad.json`, `rigveda-samhita.json`) specify per-translation `publicationYear`, `copyrightStatus`, or `spdxLicenseId`.
   - `seedDataFunc.js` and `scripts/ingest-book.js` default every `Translation` to `copyrightStatus: "PUBLIC_DOMAIN"`, `spdxLicenseId: "CC-PD-Mark"`, and the parent `Edition`'s `publicationYear` (`1879`, `1890`, or `1945`).
   - Attributed works include 20th-century publications and institutional editions whose public-domain status varies by jurisdiction and author term rather than matching the 19th-century Sanskrit text edition, including:
     - Dr. S. Radhakrishnan (*The Bhagavadgita*, 1948; *The Principal Upanisads*)
     - Swami Nikhilananda (*The Upanishads*, Harper & Brothers, 1949)
     - Swami Gambhirananda (*Bhagavad Gita with Sankara Bhashya*; *Eight Upanishads*, Advaita Ashrama)
     - Sri Aurobindo (*Isha Upanishad*, Sri Aurobindo Ashram)
     - Gita Press Gorakhpur & Sri Ramakrishna Math Telugu/Hindi translations
     - Swami Ramsukhdas (*Sādhaka Sañjīvanī Commentary*, tagged `publicationYear: 1985` with `copyrightStatus: PUBLIC_DOMAIN` / `CC-PD-Mark` in `bhagavad-gita-core.json`)
   - **Action Required**: Do not assume blanket `CC-PD-Mark` public-domain clearance for post-1920s translations and commentaries; obtain explicit copyright verification or publisher permissions (`PERMISSION_GRANTED` / open-license replacement such as Swami Swarupananda 1909, F. Max Müller 1879, Ralph T.H. Griffith 1896) prior to public production launch.

---

## 4. Recommended Next Data Actions (Non-Fabricated)

1. Run `backend/scripts/seedDataFunc.js` (or update `scripts/ingest-book.js` to backfill `sourceCitation`, `copyrightStatus`, `spdxLicenseId`, and `Chapter` summaries idempotently) after backing up any live user records in `localhost/sanatana_dharma`.
2. Fix the mixed Devanagari/Telugu typo in `backend/scripts/seedDataFunc.js` line 266 (`ईशावास्योपनिषత్` -> `ईशावास्योपनिषद्`).
3. Ingest complete verified texts for Bhagavad Gita Chapters 1–18 (remaining 690 verses) and additional Upanishads / Rigveda Suktas via verified open-license datasets and peer review.
4. Expand `wordByWordMeaning` (missing on 23/29 seeded passages) and separate `Commentary` records (missing on 25/29 seeded passages), and audit every translation's `copyrightStatus` and `spdxLicenseId` individually.

---

## 5. Phase 2 Pilot Execution Status (November 27, 2026)

- **Schema & Canonical Backfill**: All 10 pre-existing Bhagavad Gita verses in live `localhost/sanatana_dharma` now carry `BG.CC.VVV` canonical IDs, immutable `rawSourceText`, and SHA-256 `sourceChecksum`; `seedDataFunc.js` & `scriptureAuditService.js` Chapter 13 canonical count (`34`) and Isha Upanishad mixed-script Devanagari typo (`ईशावास्योपनिषद्`) are fixed cleanly without reseeding production.
- **Source Registry (`10` records seeded)**: Explicitly blocks GRETIL (`REJECTED`), Sanskrit Documents (`REJECTED`), IIT Kanpur (`CONDITIONAL`), Radhakrishnan 1948 (`REJECTED`), and Gita Press (`REJECTED`).
- **Chapter 1 Controlled Pilot (`backend/scripts/pilotChapter1.js`)**:
  - Staged **47 / 47** verses (`BG.01.001–BG.01.047`) on an isolated Pilot `Edition` (`status: 'DRAFT'`) with verses & translations placed strictly in **`IN_REVIEW`** inside `ContentReview`.
  - Sanskrit Devanagari sourced from Sanskrit Wikisource (`sa.wikisource.org/wiki/भगवद्गीता/अर्जुनविषादयोगः`, pinned `revid=343151`, `CC-BY-SA-4.0`); deterministic draft IAST & Telugu-script Sanskrit staged for human orthography review.
  - English translations (`47 / 47`) aligned from Swami Swarupananda's 1909 Advaita Ashrama Public Domain edition (`archive.org/details/in.ernet.dli.2015.237563`), preserving grouped verse spans (`1.4–6`, `1.21–22`, `1.24–25`, `1.28–29`, `1.32–34`, `1.38–39`).
  - Live public catalog remains unchanged (`10` published Gita passages) pending human editorial approval and user sign-off on Chapters 2–18 bulk source licensing (`CC BY-SA 4.0` vs print scan) & Telugu/Hindi translation sourcing.

---

## 6. Phase 2 Chapters 2–18 Rollout Verification Status (November 27, 2026)

- **Owner Approvals Applied (`2026-11-27`)**:
  - **A1 (Chapter 1 Pilot)**: Preserved untouched (`47/47` verses in `IN_REVIEW`, Batch `BG-1795794186722-9O8Y`) for human review before publishing.
  - **A2 (Sanskrit Base Ch. 2–18)**: Approved **Sanskrit Wikisource (`CC-BY-SA-4.0`)** in `SourceRegistry`, `GITA_LICENSE_REGISTER.md`, and `GITA_SOURCE_CATALOG.md` with pinned per-chapter `revid` (`oldid`) provenance across all 17 chapters (`pageid 165–181`).
  - **A3 (English + Radhakrishnan Replacement)**: Approved **Swami Swarupananda (`1909/1916`, `CC-PD-Mark`)** for Chapters 2–18 and staged **4 Public Domain replacement candidates** (`IN_REVIEW`) against core `PUBLISHED` `Dr. S. Radhakrishnan (1948)` passages (`BG.01.001`, `BG.01.047`, `BG.02.048`, `BG.04.007`) without mutating live published records.
  - **A4 (Hindi & Telugu Hold)**: Held `hi` and `te` prose translations at `0` (copyrighted Gita Press & unreviewed machine translations strictly excluded).
- **Chapters 2–18 Rollout Batch (`backend/scripts/ingestGitaChapters2To18.js`)**:
  - Staged **653 / 653** verses (`BG.02.001–BG.18.078`) into dedicated Rollout `Edition` (`status: 'DRAFT'`) and transitioned all staged verses & English translations strictly to **`IN_REVIEW`** (`Batch ID: 6b09ac66439209372378f834`, `REVIEW_SUBMITTED`, `704` total `PENDING` items in `ContentReview`).
  - Combined canonical validation across Chapter 1 Pilot + Chapters 2–18 Rollout passes **700 / 700 (`100%`)** across all 18 chapters (`[47, 72, 43, 42, 29, 47, 30, 28, 34, 42, 55, 20, 34, 27, 20, 24, 28, 78]`), **0 missing verses**, **0 mixed-script anomalies**.
  - **Chapter 13 Regression Fix**: Updated `canonicalMapper.js` (`CH13_ARJUNA_OPENING_RE`) so Krishna's `BG.13.019` (*प्रकृतिं पुरुषं चैव विद्ध्यनादी उभावपि*) is no longer misclassified as the 701-verse opening verse `BG.13.000`, while retaining explicit `BG.13.000` support for genuine 701-verse `प्रकृतिं पुरुषं चैव क्षेत्रं क्षेत्रज्ञमेव च` openings.
  - **Automated Verification (`verifyScriptureData.js` & Test Suites)**: `0` missing English translations across all 700 Gita verses (`714` total Gita `en` translations); `backend` Jest (`6/6` suites, `50/50` tests passed); `frontend` Node helpers (`20/20` passed) & React UI Jest (`3/3` suites, `8/8` tests passed).

---

## 7. Multilingual Public Domain Staging & Reader Duplicate Fix (November 29, 2026)

- **Reader Chapter Scoping Fix (`scriptureController.js` & `chapterController.js`)**: Scoped `Chapter` lookups via `resolveActivePublishedChapters` so unapproved `DRAFT` editions (`Pilot Ch.1` & `Rollout Ch.2–18`) never appear as duplicate `(0 Verses)` entries alongside published chapters on `/scriptures/bhagavad-gita` or `/scriptures/bhagavad-gita/chapter/:chapterNum`.
- **Multilingual Alignment Into `IN_REVIEW` (`stageMultilingualGitaTranslations.js`)**:
  - **Telugu (`te`)**: Aligned **700 / 700** proofread Unicode verses from *ఆంధ్ర భగవద్గీత* (Taduri Lakshminarasimha Rayakavi 1856–1936, `1911` print via `te.wikisource.org`, `CC-PD-Mark`).
  - **Sanskrit Classical Tika (`sa`)**: Aligned **684 / 700** classic Sanskrit verse commentaries (*Sridhara Swami Subodhini* / *Nilakantha* / *Dhanapati* / *Ramanuja* / *Shankara* via `sa.wikisource.org`, `CC-BY-SA-4.0`); `16` verses lacking commentary blocks on Wikisource (`2.59–2.72`, `13.1` commentary gap, `18.78`) remain blank cleanly without fabrication.
  - **Hindi (`hi`)**: Aligned **605 / 700** OCR-derived Hindi verses from *सरल गीता / Saral Geeta* (Lakshman Narayan Garde 1889–1960, `1912` Kashi print via Archive.org `in.ernet.dli.2015.404397`, `CC-PD-Mark`, strictly tagged `[1912 OCR ड्राफ्ट — प्रूफरीडिंग अपेक्षित]` in `IN_REVIEW`); `95` verses with illegible OCR numerals require human entry/cleanup before publish.
- **Human-Triggered Batch Approval Gate (`POST /api/v1/admin/ingestion/:id/approve-batch`)**: Added strict `reviewer`/`admin`/`super_admin` (`403` for `editor`/`user`) batch approval & unified 18-chapter edition consolidation in `ingestionController.js` and `/admin/ingestion` Step D UI. All `700` newly staged verses and `2,700+` staged translations remain strictly in `IN_REVIEW` awaiting human review.

---

## 8. Phase 3 Epic Architecture & Controlled Pilots — Valmiki Ramayana & Vyasa Mahabharata (November 29, 2026)

- **Source & License Audit ([EPIC_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/EPIC_SOURCE_AND_LICENSE_REGISTER.md))**: Registered `11` epic source entries in `SourceRegistry` (`23` total active entries). Approved **Sanskrit Wikisource** (`CC BY-SA 4.0`), **Ralph T. H. Griffith 1870** & **M. N. Dutt 1891** (Ramayana English, `CC-PD-Mark`), **Kisari Mohan Ganguli 1883–1896** (Mahabharata English, `CC-PD-Mark`), and **Benares 1926 Hindi** (`CC0-1.0` / Archive.org OCR drafts). Explicitly **rejected** `te.wikisource.org` Gita Press (`2019`) & IITK-attributed Telugu Ramayana plus `sanskritdocuments.org` BORI Telugu-script Sanskrit mirror (`te-wikisource-sansdocs-mahabharata`), and deferred modern **Viswanatha Satyanarayana (`1976`)** copyright-encumbered notes (`te-kavitraya-andhra-mahabharata`) & noisy `2015` DLI Telugu OCR (`te-gopinatha-1916-ramayana`).
- **3-Level Epic Architecture (`Section -> Chapter -> Passage`, non-OOM)**:
  - Extended `Edition`, `Chapter`, `Passage`, `IngestionBatch`, `sanskritValidator.js`, `canonicalMapper.js` (`VR.KK.SSS.VVV` / `MB.PP.AAA.VVV`, 7 Kandas & 18 Parvas in `EPIC_STRUCTURES`), `extractJson.js`, `ingestionWorker.js`, and `ingestionController.js` (`submitForReview`, `validateBatch`, `rollbackBatch`, chunked `ContentVersion` inserts, `consolidateEpicPublishedEdition`).
  - Upgraded `scriptureController.js` and frontend `[slug]/page.js` + `[slug]/chapter/[chapterNum]/page.js` so large epics load lightweight section/chapter indices plus single-chapter `/passages/chapter/:chapterId` payloads instead of `/full`.
- **Controlled Pilot Staging Into `IN_REVIEW` (Never Auto-Published)**:
  - **Valmiki Ramayana (`backend/scripts/ingestValmikiRamayana.js`)**: Staged `Scripture` (`valmiki-ramayana`, `DRAFT`), Pilot `Edition` (`DRAFT`), `7 / 7` Kanda `Section` outlines, and **100 / 100** shlokas (`VR.01.001.001–VR.01.001.100`) from Bala Kanda Sarga 1 (*Samkshepa Ramayana*) with deterministic **IAST** (`100`) + **Telugu-script Sanskrit** (`100`, `teluguScript`), **Griffith 1870 English** (`100` grouped span entries), and **57 Pt. Chandra Shekara Shastri 1926 Hindi OCR drafts** (strictly prefixed `[1926 OCR ड्राफ्ट — प्रूफरीडिंग अपेक्षित]`; noisy column-garbled segments honestly omitted). Batch `VR-1795902587809-G80T` is queued in `REVIEW_SUBMITTED` / `IN_REVIEW`.
  - **Vyasa Mahabharata (`backend/scripts/ingestVyasaMahabharata.js`)**: Staged `Scripture` (`vyasa-mahabharata`, `DRAFT`), Pilot `Edition` (`DRAFT`), `18 / 18` Parva `Section` outlines, and **300** shlokas (`MB.01.001.001–MB.01.001.301`, with Vulgate combined `182–183` & speaker cues preserved) from Adi Parva Adhyaya 1 (*Anukramanika Parva*) with deterministic **IAST** (`300`) + **Telugu-script Sanskrit** (`300`, `teluguScript`), **64 Nilakantha Chaturdhara Sanskrit Tippana** notes (`Commentary` in `IN_REVIEW`), and **300 Kisari Mohan Ganguli 1883 English** grouped prose alignments. Batch `MB-1795902609014-A0QN` (`6b0b4c913ac481a2d69fb1fe`) is queued in `REVIEW_SUBMITTED` / `IN_REVIEW`; Adi Parva Hindi & Telugu prose are honestly held at `0` pending clean Public Domain source clearance.

---

## 9. Complete 7-Kanda Valmiki Ramayana Rollout Staging (`IN_REVIEW`, November 29, 2026)

- **Added Public Domain Source (`mishra-1903-valmiki-ramayana-hi`)**: Registered Pandit Jwala Prasad Mishra (`d. 1916`) *Piyushadhara Bhasha Tika* (`1903` Khemraj Shrikrishnadas Mumbai, `CC0-1.0`) covering Kandas 1–4, 6, and 7, paired with Pt. Chandra Shekara Shastri (`1926`, `CC0-1.0`) for Kanda 5 (*Sundara Kanda*) (`24` total active `SourceRegistry` entries).
- **Full 7-Kanda Ingestion ([ingestValmikiRamayanaAll7.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestValmikiRamayanaAll7.js))**: Staged unified Rollout `Edition` (`DRAFT`, `VR_VULGATE`) with `7` Kanda `Section` docs, **`645` Sargas (`Chapters`)**, and **`23,844` Shlokas (`Passages`, `IN_REVIEW`)** into 7 per-Kanda batches (`VR-K01` through `VR-K07`, all `REVIEW_SUBMITTED`):
  - **Kanda 1 (Bala Kanda, `VR-K01-1795905374754-G9D4`)**: `77` Sargas | `2,269` shlokas | EN covered: `2,198` | HI matched: `1,538`
  - **Kanda 2 (Ayodhya Kanda, `VR-K02-1795905376178-TGI5`)**: `119` Sargas | `4,340` shlokas | EN covered: `4,040` | HI matched: `2,665`
  - **Kanda 3 (Aranya Kanda, `VR-K03-1795905378245-CNYF`)**: `75` Sargas | `2,465` shlokas | EN covered: `2,279` | HI matched: `1,651`
  - **Kanda 4 (Kishkindha Kanda, `VR-K04-1795905379487-66PL`)**: `67` Sargas | `2,462` shlokas | EN covered: `1,941` | HI matched: `1,488`
  - **Kanda 5 (Sundara Kanda, `VR-K05-1795905380640-J6O7`)**: `68` Sargas | `2,865` shlokas | EN covered: `2,541` | HI matched: `1,002`
  - **Kanda 6 (Yuddha Kanda, `VR-K06-1795905381950-NVBU`)**: `128` Sargas | `5,874` shlokas | EN covered: `5,186` | HI matched: `3,088`
  - **Kanda 7 (Uttara Kanda, `VR-K07-1795905384651-U58P`)**: `111` Sargas | `3,569` shlokas | EN covered: `2,973` | HI matched: `2,291`
- **Combined Totals (`valmiki-ramayana` Full Edition)**: **`23,844`** Sanskrit shlokas + IAST + Telugu-script Sanskrit (`teluguScript`), **`21,158`** shlokas covered by M. N. Dutt `1891–1894` (`CC-PD-Mark`) English spans, **`13,723`** 1903/1926 Hindi (`CC0-1.0`) OCR drafts, and **`0`** Telugu prose (`te` held until clean/licensed Telugu prose is supplied).
- **Performance & Span Upgrades**: Added `canonicalSpanIds` resolution in `passageController.js` (`Translation` index on `editionId, status, canonicalSpanIds`), lightweight `listBatches` count aggregation in `ingestionController.js` (`stagedPassageCount`/`stagedTranslationCount`), and default edition upgrade handling in `consolidateEpicPublishedEdition`.

---

## 10. Complete 18-Parva Vyasa Mahabharata Rollout Staging (`IN_REVIEW`, November 29, 2026)

- **Verified Legal & Archive Inventory ([EPIC_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/EPIC_SOURCE_AND_LICENSE_REGISTER.md))**:
  - **Sanskrit (`sa`) + Nilakantha Tippana (`sa`)**: Cached all 18 Parvas cleanly via batched `sa.wikisource.org` API queries (`CC-BY-SA-4.0`); updated [mahabharataParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/mahabharataParser.js) to handle `<table>` rows, `<poem>` blocks (`P-A-V`, `\tN`, `||N||`, `॥N॥`, Devanagari tags), Nilakantha *Bhāratabhāvadīpa* Tippana notes, and empty stub filtering (`महाभारतम्-12-शांतिपर्व-290`).
  - **English (`en`)**: Cached complete 18-Parva Kisari Mohan Ganguli translation (`archive.org/details/mahatxt_202008`, `mahatxt.zip` -> `maha01.txt`–`maha18.txt`, `CC-PD-Mark`).
  - **Hindi (`hi`)**: Registered & cached verified pre-1929 / `CC0-1.0` Public Domain Archive.org/DLI scans across all 18 Parvas (`1852`–`1928` Naval Kishore Press / Kalicharan Sharma / Kunjavihari Lalji / Lala Ramditta Lal / Pt. Ramswarup Sharma / Pt. Ganga Prasad Shastri `1910` Drona / Pt. Mahavir Prasad Malviya `1924`; total `27` active `SourceRegistry` entries). Strictly bounded multi-work volumes (splitting P13 Anushasana & P14 Ashvamedhika cleanly away from attached catalogs and Harivamsa).
  - **Telugu (`te`)**: `Passage.teluguScript` is **100% deterministically populated (`96,541 / 96,541`)**; Telugu prose translations (`te`) remain cleanly held at **`0`** after verifying Archive.org `tel_b_*` scans contain unusable OCR corruption, Vavilla `1905–1915` preserves Kavitraya *Asvasam* poetry rather than Sanskrit Adhyayas, and Wikisource uploads bundle modern Viswanatha Satyanarayana (`1976`) notes.
- **Full 18-Parva Staging ([ingestVyasaMahabharataAll18.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestVyasaMahabharataAll18.js))**: Staged unified Draft `Edition` (`Vyasa Mahabharata — Complete 18-Parva Multilingual Edition`, `status: 'DRAFT'`, `isDefault: false`) with **`18` Parvas**, **`2,310` non-empty Adhyayas (`emptyChapters: 0`)**, **`96,541` Sanskrit Shlokas + IAST + Telugu-script Sanskrit (`IN_REVIEW`)**, **`12,587` Nilakantha Tippana commentaries (`IN_REVIEW`)**, **`41,695` KMG English (`en`) spans**, and **`61,843` Pre-1929/CC0 Hindi (`hi`) OCR spans** across 18 `REVIEW_SUBMITTED` batches (`18` `PENDING` `ContentReview` tasks):
  - `MB-P01-029A` **Adi Parva**: `260` Adhyayas | `10,996` shlokas | `4,415` EN | `10,089` HI | `1,256` Tippana
  - `MB-P02-044E` **Sabha Parva**: `103` Adhyayas | `4,372` shlokas | `1,628` EN | `1,280` HI | `174` Tippana
  - `MB-P03-7BE1` **Aranyaka (Vana) Parva**: `315` Adhyayas | `12,231` shlokas | `5,036` EN | `7,265` HI | `2,362` Tippana
  - `MB-P04-9758` **Virata Parva**: `78` Adhyayas | `3,496` shlokas | `1,183` EN | `3,496` HI | `90` Tippana
  - `MB-P05-6E06` **Udyoga Parva**: `196` Adhyayas | `6,712` shlokas | `3,015` EN | `6,712` HI | `1,133` Tippana
  - `MB-P06-04B8` **Bhishma Parva**: `122` Adhyayas | `5,920` shlokas | `2,476` EN | `3,217` HI | `446` Tippana
  - `MB-P07-20D5` **Drona Parva**: `203` Adhyayas | `10,068` shlokas | `4,266` EN | `8,066` HI | `929` Tippana
  - `MB-P08-65AD` **Karna Parva**: `100` Adhyayas | `5,008` shlokas | `2,454` EN | `2,609` HI | `450` Tippana
  - `MB-P09-79D5` **Shalya Parva**: `66` Adhyayas | `3,685` shlokas | `1,655` EN | `3,196` HI | `244` Tippana
  - `MB-P10-39C1` **Sauptika Parva**: `18` Adhyayas | `816` shlokas | `400` EN | `150` HI | `96` Tippana
  - `MB-P11-0479` **Stri Parva**: `27` Adhyayas | `839` shlokas | `395` EN | `85` HI | `142` Tippana
  - `MB-P12-16D2` **Shanti Parva**: `371` Adhyayas | `14,849` shlokas | `6,660` EN | `7,854` HI | `3,465` Tippana
  - `MB-P13-F193` **Anushasana Parva**: `274` Adhyayas | `11,156` shlokas | `5,509` EN | `4,926` HI | `1,392` Tippana
  - `MB-P14-5879` **Ashvamedhika Parva**: `118` Adhyayas | `4,546` shlokas | `1,629` EN | `1,982` HI | `228` Tippana
  - `MB-P15-BBA1` **Ashramavasika Parva**: `41` Adhyayas | `1,098` shlokas | `558` EN | `534` HI | `88` Tippana
  - `MB-P16-8589` **Mausala Parva**: `9` Adhyayas | `301` shlokas | `172` EN | `136` HI | `38` Tippana
  - `MB-P17-5031` **Mahaprasthanika Parva**: `3` Adhyayas | `111` shlokas | `66` EN | `65` HI | `22` Tippana
  - `MB-P18-2CC5` **Svargarohana Parva**: `6` Adhyayas | `337` shlokas | `178` EN | `181` HI | `32` Tippana
- **Backend & Frontend Label Fixes**: Updated `approveBatch` in `backend/src/controllers/ingestionController.js` to transition staged `Commentary` records (`Nilakantha Tippana`) from `IN_REVIEW` -> `PUBLISHED` on batch approval, and extracted shared `getEpicUnitLabels` (`Parva -> Adhyayas / Read Adhyaya`, `Kanda -> Sargas / Read Sarga`) across the reader overview and chapter view without showing `0 Verses`.

---

## 11. 13 Principal Upanishads Staging (`IN_REVIEW`, November 29, 2026)

- **Source & License Audit ([UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md))**: Registered `8` Upanishad entries in `SourceRegistry` (`35` total active entries across the platform). Preserved already-live **`isha-upanishad` (`PUBLISHED`, `1` chapter, `18` mantras)** untouched and cleared **Sanskrit Wikisource** (`CC-BY-SA-4.0`), **R. E. Hume `1921` *The Thirteen Principal Upanishads*** (`CC-PD-Mark`), **F. Max Müller SBE Vols. 1 & 15 `1879–1884`** (`CC-PD-Mark`), and verified Pre-1929 Public Domain Hindi OCR editions (**Pt. Aryamuni `1922`**, **Pt. Rajaram `1913–1924`**, **Pt. Bhimsen Sharma `1909–1920`**). Rejected active-copyright **Cherla Ganapati Sastri (`d. 1996`)** Telugu Upanishad uploads and unattributed `te.wikisource` stubs (`"జై గురుదేవ్"`), holding new Telugu prose (`te`) cleanly at `0` while populating `100%` deterministic **`teluguScript`**.
- **Complete 12-Upanishad Staging ([ingestPrincipalUpanishads.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestPrincipalUpanishads.js) & [upanishadParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/upanishadParser.js))**: Staged `12` `DRAFT` Scriptures & `DRAFT` Editions with **`90` Chapters**, **`1,804` `Mantra` Passages (`IN_REVIEW`)**, **`1,804` IAST & Telugu-script Sanskrit (`100%`)**, **`1,804` Hume `1921` English (`en`)**, **`1,670` Pre-1929 Hindi (`hi`) OCR spans**, and **`14` Adi Shankaracharya Taittiriya Bhashya (`sa`) commentaries** into `12` `REVIEW_SUBMITTED` batches and `12` `PENDING` `ContentReview` queues:
  - `UP-KENA-20261129-837` **Kena Upanishad**: `4` Khandas | `35` mantras | `35` EN | `35` HI | `0` TE prose | `35` TE-script
  - `UP-KATHA-20261129-457` **Katha Upanishad**: `6` Vallis | `119` mantras | `119` EN | `119` HI | `0` TE prose | `119` TE-script
  - `UP-PRAS-20261129-413` **Prashna Upanishad**: `6` Prashnas | `66` mantras | `66` EN | `66` HI | `0` TE prose | `66` TE-script
  - `UP-MUND-20261129-510` **Mundaka Upanishad**: `6` Khandas | `65` mantras | `65` EN | `65` HI | `0` TE prose | `65` TE-script
  - `UP-MAND-20261129-439` **Mandukya Upanishad**: `1` Chapter | `12` mantras | `12` EN | `12` HI | `0` TE prose | `12` TE-script
  - `UP-TAIT-20261129-422` **Taittiriya Upanishad**: `31` Anuvakas | `47` mantras | `47` EN | `47` HI | `0` TE prose | `14` Adi Shankaracharya Bhashya (`sa`)
  - `UP-AITA-20261129-425` **Aitareya Upanishad**: `5` Khandas/Adhyayas | `33` mantras | `33` EN | `33` HI | `0` TE prose | `33` TE-script
  - `UP-CHAN-20261129-274` **Chandogya Upanishad**: `8` Adhyayas | `630` mantras | `630` EN | `630` HI | `0` TE prose | `630` TE-script
  - `UP-BRIH-20261129-513` **Brihadaranyaka Upanishad**: `6` Adhyayas | `549` mantras | `549` EN | `549` HI | `0` TE prose | `549` TE-script
  - `UP-SHVET-20261129-446` **Shvetashvatara Upanishad**: `6` Adhyayas | `114` mantras | `114` EN | `114` HI | `0` TE prose | `114` TE-script
  - `UP-KAUSH-20261129-980` **Kaushitaki Upanishad**: `4` Adhyayas | `51` mantras | `51` EN | `0` HI | `0` TE prose | `51` TE-script
  - `UP-MAITR-20261129-190` **Maitrayani Upanishad**: `7` Prapathakas | `83` mantras | `83` EN | `0` HI | `0` TE prose | `83` TE-script
- **Library Catalog Pagination Upgrade**: Increased `listScriptures` default pagination `limit` from `20` -> `50` in `backend/src/controllers/scriptureController.js` and updated `frontend/app/scriptures/page.js` to request `/scriptures?limit=100` so approving all 13 Principal Upanishads plus core/epic scriptures displays without page-1 truncation.

---

## 12. Complete 108 Muktika Canon Upanishads Staging (`IN_REVIEW`, November 29, 2026)

- **Catalog & Legal Audit ([muktikaCatalog.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/muktikaCatalog.js), [UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md))**:
  - Resolved and cached all **95 remaining Minor Muktika Upanishads** (`#11` *Brahma Upanishad* through `#108` *Muktika Upanishad*, excluding the `13` Principal Upanishads) from `sa.wikisource.org` (`CC-BY-SA-4.0`) via [cacheMuktikaUpanishads.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/cacheMuktikaUpanishads.js) (`95 / 95` cached, `0` missing).
  - Registered `narayanasvami-1914-thirty-minor-upanishads-en` (**K. Narayanasvami Aiyar `1914`, *Thirty Minor Upanishads*, Adyar**, `CC-PD-Mark`, `36` total `SourceRegistry` entries) covering **30** Muktika Upanishads in verified Public Domain English (`en`).
  - Excluded modern copyrighted or unattributed sources: Swami Madhavananda *Minor Upanishads* (`1992 © All Rights Reserved`), Brahmachari Vishnu / Shankarlal Kaushalya (`1931` Hindi), Pt. Rajaram's `1924` thematic *Shikshopanishad* extract anthology, and `te.wikisource.org` active-copyright/unattributed uploads (`11` pages total). Hindi prose (`hi`) and Telugu prose (`te`) on the 95 Minor Upanishads remain cleanly at `0` while `100%` deterministic `teluguScript` and IAST are populated on every mantra.
- **Parser & Shared Ingestion Helper ([muktikaParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/muktikaParser.js), [upanishadIngestHelper.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/upanishadIngestHelper.js), [ingestMuktikaUpanishads.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestMuktikaUpanishads.js))**:
  - Extracted shared `upanishadIngestHelper.js` reused cleanly by both `ingestPrincipalUpanishads.js` and `ingestMuktikaUpanishads.js`.
  - Handled `<blockquote...>` Shruti extraction (*Narayana Upanishad*), OCR commentary marker stripping (*Advayataraka Upanishad*), prose fallback units, and clean Narayanasvami `1914` header/footnote filtering (`0` dry-run errors, `0` unmapped Devanagari characters).
  - Staged all **95 Muktika Upanishads** strictly in `DRAFT` / `IN_REVIEW` (`REVIEW_SUBMITTED`): **`134` Chapters**, **`7,463` `Mantra` Passages**, **`7,463` IAST & Telugu-script Sanskrit (`100%`)**, **`928` Narayanasvami `1914` English spans across `30` Upanishads**, **`0` HI / TE prose**, **`95` `PENDING` `ContentReview` tasks**.
- **Verified Live MongoDB Totals Across All `108` Muktika Upanishads**:
  - `totalUpanishadsInCategory: 108` (`13` Principal `PUBLISHED` including preserved seeded `isha-upanishad` `1/18` + `95` Muktika `DRAFT`).
  - `totalChapters: 225` (`1` Isha + `90` Principal + `134` Muktika) | `totalPassages: 9,285` (`18` Isha + `1,804` Principal + `7,463` Muktika).
  - `missingSa: 0` | `missingIast: 0` | `missingTeScript: 0` (`100%` `teluguScript` coverage across all `9,285` mantras).
  - Non-Isha staged/published translations: **`2,732` EN** (`1,804` Hume `1921` + `928` Narayanasvami `1914`), **`1,670` HI** (Pre-1929 Principal OCR), **`14` Adi Shankaracharya Taittiriya Bhashya (`sa`)**, **`0` TE prose**.
- **Catalog & CMS Batch Pagination Upgrades**:
  - Updated `listScriptures` default `limit` (`50` -> `150`) in `backend/src/controllers/scriptureController.js` (with matching test update in `backend/tests/scriptures.test.js`), `listBatches` `$limit` (`50` -> `200`) in `backend/src/controllers/ingestionController.js` so all `95` pending Muktika batches appear on `/admin/ingestion`, and `/scriptures?limit=200` in `frontend/app/scriptures/page.js`.

---

## 13. Complete Four Vedas Rollout Staging (`IN_REVIEW`, November 29, 2026)

- **Source & Legal Audit ([VEDAS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/VEDAS_SOURCE_AND_LICENSE_REGISTER.md))**:
  - Registered `7` Vedic entries in `SourceRegistry` (`43` total active entries across the platform): `sanskrit-wikisource-vedas` (`CC-BY-SA-4.0`), `griffith-1889-1899-vedas-en` (`CC-PD-Mark`), `keith-1914-taittiriya-samhita-en` (`CC-PD-Mark`), `whitney-1905-atharvaveda-en` (`CC-PD-Mark`), `dayananda-1870-1883-vedabhashya-hi` (`CC-PD-Mark`, `d. 1883`), `kshemakaran-1916-atharvaveda-hi` (`CC-PD-Mark`), and excluded `te-mallayyasastri-andhravedamulu` (`1940` post-1929 / heavy OCR noise; `ingestionAllowed: false`). Verified that `te.wikisource.org` Veda pages contain only Sanskrit text in Telugu script, while `te` prose remains cleanly at `0` and `teluguScript` + IAST are populated **100%** deterministically.
- **Caching, Parsing & Staging ([cacheVedaSources.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/cacheVedaSources.js), [vedaParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/vedaParser.js), [vedaCatalog.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/vedaCatalog.js), [ingestFourVedas.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestFourVedas.js))**:
  - Cached all 4 Vedic Samhitas (`1,028` Rigveda Suktas, `40` Shukla Yajurveda Adhyayas, `44` Krishna Taittiriya Prapathakas, `1` Samaveda Kauthuma complete, `1` Atharvaveda Shaunaka `20`-Kanda complete), resolved all `1,028` Griffith Rigveda Suktas on `en.wikisource` (including `<pages />` `Page:` namespace expansion for the 4 transcluded hymns), Archive Griffith `1895–1917` (White Yajurveda, Samaveda, Atharvaveda Books 1–20), Keith `1914` Taittiriya Pt. 1–2, typed & Archive Dayananda Hindi (`1870–1883`), and Kshemakaran pre-1929 Atharvaveda Hindi (`1916–1919`).
  - Staged **`17` `REVIEW_SUBMITTED` batches** (`17` `PENDING` `ContentReview` queues) totaling **`40` Sections**, **`1,898` Chapters**, **`22,959` Mantras** (`missingTeScript: 0`, `missingIast: 0`, `dupCanonicalIds: 0`), **`21,460` English (`en`) spans**, **`8,074` Verified Pre-1929 Hindi (`hi`) spans**, and **`0` Telugu prose (`te`)**, while preserving live seeded `rigveda-samhita` starter (`1` chapter, `1` passage `RV 3.62.10`) untouched:
    - **Rigveda Samhita (`rigveda-samhita`)**: `10` Mandala batches (`RV-M01-6189`..`RV-M10-48DA`) -> `10` Mandalas, `1,028` Suktas, `10,463` mantras, `10,126` EN, `5,921` HI (`M1–M7`).
    - **Yajurveda Samhita (`yajurveda-samhita`)**: `2` batches (`YV-SHUKLA-8685` `40` Adhyayas / `1,835` mantras / `1,737` EN / `1,403` HI; `YV-KRISHNA-06C8` `7` Kandas / `44` Prapathakas / `3,158` mantras / `3,158` Keith EN).
    - **Samaveda Samhita (`samaveda-samhita`)**: `1` batch (`SV-ALL-3697`) -> `2` Parts, `13` Prapathakas, `1,875` mantras, `1,875` Griffith EN, `0` HI.
    - **Atharvaveda Samhita (`atharvaveda-samhita`)**: `4` Kanda-group batches (`AV-K01-05-6B1A`..`AV-K16-20-28F0`) -> `20` Kandas, `773` Suktas, `5,628` mantras, `4,564` Griffith EN, `750` Kshemakaran HI.
- **UI & Pagination Updates**:
  - Updated [scriptureLabels.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/utils/scriptureLabels.js) and [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/scriptures/[slug]/page.js) so `Mandala` renders `Mandalas & Suktas` / `Read Sukta` and `Book` renders `Kandas & Suktas` / `Read Sukta` without affecting Ramayana `Kanda -> Sarga` or Mahabharata `Parva -> Adhyaya`; increased `listBatches` `$limit` (`200` -> `250`) in `ingestionController.js` (`153` total DB batches) and CMS scripture selector (`/scriptures?limit=200`) in [admin/ingestion/page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/admin/ingestion/page.js).

---

## 14. Complete 19 Mahapuranas Rollout Staging (`IN_REVIEW`, November 29, 2026)

- **Source & Legal Audit ([PURANAS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/PURANAS_SOURCE_AND_LICENSE_REGISTER.md))**:
  - Registered `10` Purana entries in [seedSourceRegistry.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/seedSourceRegistry.js) (`53` total active entries across the platform): `sanskrit-wikisource-puranas` (`CC-BY-SA-4.0` across all `18` canonical Mahapuranas + companion *Vayu Purana*), `7` verified readable pre-1929 English translations (`wilson-dutt-1896-vishnu-purana-en`, `subbarau-1928-bhagavata-purana-en`, `pargiter-1904-markandeya-purana-en`, `dutt-1903-agni-purana-en`, `sbh-1920-brahmavaivarta-purana-en`, `sbh-1916-matsya-purana-en`, `dutt-1908-garuda-purana-en`), `potana-te-bhagavatam` (15th-c. Bammera Potana *Andhra Maha Bhagavatam*, `te.wikisource.org`), and hard exclusion policy `excluded-puranas-post1929-policy` (`ingestionAllowed: false` blocking copyrighted MLBD AITM `1970–2003` EN, Gita Press HI, unattributed `te.wikisource` modern prose, and garbled DLI OCR scans).
- **Caching, Parsing & Staging ([cachePuranaSources.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/cachePuranaSources.js), [puranaCatalog.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/puranaCatalog.js), [puranaParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/puranaParser.js), [puranaTranslationsParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/puranaTranslationsParser.js), [ingestAll19Puranas.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestAll19Puranas.js))**:
  - Cached all `19` Sanskrit Mahapuranas (`8,895+` pages incl. `2,836`-page *Skanda Purana* & bundled `137`-Adhyaya *Markandeya Purana* with all `13` *Devi Mahatmyam* chapters `81–93`), `10` Archive pre-1929 readable English text volumes across `7` Puranas, and all `12` Skandhas (`949` pages) of Bammera Potana's *Andhra Maha Bhagavatam*.
  - Staged **`35` `REVIEW_SUBMITTED` batches** (`35` `PENDING` `ContentReview` queues) strictly in `DRAFT` / `IN_REVIEW` under `Puranas` category (`slug: 'puranas'`) totaling **`19` Puranas**, **`85` Sections**, **`6,610` Chapters**, **`555,485` Shlokas** (`missingTeScript: 0`, `missingIast: 0`, `dupCanonicalIds: 0`), **`35,397` Verified Pre-1929 English (`en`) spans**, **`12,980` Bammera Potana Telugu (`te`) spans**, and **`0` Hindi (`hi`)**, with zero auto-publishing.
- **UI, Pagination & Regression Tests**:
  - Updated [scriptureLabels.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/utils/scriptureLabels.js) (`Skandha` -> *Skandhas & Adhyayas*, `Volume` -> *Samhitas & Adhyayas*, `Part` -> *Parts & Adhyayas*, `Read Adhyaya`), bumped `listBatches` `$limit` (`250` -> `300`) in [ingestionController.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/src/controllers/ingestionController.js#L186) (`188` total DB batches), and added Purana promotion & label regression tests in [ingestion.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/ingestion.test.js) and [epics.ui.test.jsx](file:///C:/Users/arjun/Desktop/Sanathan/frontend/tests/epics.ui.test.jsx).

---

## 15. Complete All Four Upavedas Rollout Staging (`IN_REVIEW`, November 29, 2026)

- **Source & Legal Audit ([UPAVEDAS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/UPAVEDAS_SOURCE_AND_LICENSE_REGISTER.md))**:
  - Registered `5` Upaveda entries in [seedSourceRegistry.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/seedSourceRegistry.js) (`58` total active entries across the platform): `sanskrit-wikisource-upavedas` (`CC-BY-SA-4.0` across all `11` canonical treatises spanning Ayurveda, Dhanurveda, Gandharvaveda, and Arthashastra/Sthapatyaveda), `3` verified readable pre-1929 English editions (`bhishagratna-1907-sushruta-en`, `coomaraswamy-1917-abhinaya-darpana-en`, `en-wikisource-shamasastry-arthashastra`), and `excluded-upavedas-post1929-policy` (`ingestionAllowed: false` blocking post-1929 copyrighted works, misdated scans, unattributed paraphrases, and corrupted DLI OCR).
  - Left Hindi (`hi = 0`) and Telugu (`te = 0`) translation spans empty per strict copyright/OCR policy while generating `100%` IAST (`transliteration`) and Telugu-script Sanskrit (`teluguScript`) across all passages.
- **Caching, Parsing & Staging ([cacheUpavedaSources.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/cacheUpavedaSources.js), [upavedaCatalog.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/upavedaCatalog.js), [upavedaParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/upavedaParser.js), [upavedaTranslationsParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/upavedaTranslationsParser.js), [ingestAllUpavedas.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestAllUpavedas.js))**:
  - Upserted `Upavedas` category (`slug: 'upavedas'`, `traditionalClassification: 'Upaveda'`, `displayOrder: 6`) and staged **`11` `REVIEW_SUBMITTED` batches** (`11` `PENDING` `ContentReview` queues) strictly in `DRAFT` / `IN_REVIEW` (`autoPublishedCount: 0`):
    - **Ayurveda** (*Rigveda / Atharvaveda*): **Sushruta Samhita** (`6` Sthanas, `186` Adhyayas, `8,297` passages, `8,137` Bhishagratna `1907–1916` EN spans across `185/186` chs); **Ashtanga Hridaya** (`6` Sthanas, `120` Adhyayas, `7,916` passages).
    - **Dhanurveda** (*Yajurveda*): **Vasishtha Dhanurveda Samhita** (`4` Padas, `273` passages); **Sadashiva Dhanurveda** (`1` chapter, `238` passages).
    - **Gandharvaveda** (*Samaveda*): **Bharata Natyashastra** (`34` populated chapters `1–30, 33, 35–37`, `4,507` passages); **Sangita Ratnakara** (`8` chapters, `4,660` passages); **Abhinaya Darpana** (`1` chapter, `341` passages, `341` Coomaraswamy & Duggirala `1917` EN spans).
    - **Arthashastra & Sthapatyaveda** (*Atharvaveda*): **Kautilya Arthashastra** (`15` Adhikaranas / Books, `150` Adhyayas, `5,421` Sutras, `3,371` Shamasastry `1915` EN spans across `150/150` chs); **Manasara Shilpashastra** (`70` Adhyayas, `5,238` passages); **Mayamata Vastushastra** (`36` Adhyayas, `3,315` passages); **Samarangana Sutradhara** (`83` Adhyayas, `7,776` passages).
  - **Verified Live MongoDB Upaveda Totals**: `11` Scriptures (`DRAFT`), `11` Editions (`DRAFT`), `27` Sections, `693` Chapters (`0` empty chapters), **`47,982` Passages** (`IN_REVIEW`, `missingSa: 0`, `missingIast: 0`, `missingTeScript: 0`), **`11,849` EN translations** (`IN_REVIEW`), `0` HI, `0` TE, `199` total platform `IngestionBatch` records (`<= 300` limit), `145` total platform `Scripture` records (`<= 150` limit, `134` existing `PUBLISHED` untouched).
- **UI Labels & Test Suite Verification**:
  - Updated [scriptureLabels.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/utils/scriptureLabels.js), [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/scriptures/[slug]/page.js), and [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/scriptures/[slug]/chapter/[chapterNum]/page.js) so *Kautilya Arthashastra* renders `Adhikaranas & Adhyayas` / `Read Adhyaya` while preserving `Kandas & Suktas` for *Atharvaveda*.
  - Added Upavedas regression suites in [ingestion.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/ingestion.test.js) and [epics.ui.test.jsx](file:///C:/Users/arjun/Desktop/Sanathan/frontend/tests/epics.ui.test.jsx).
  - **Latest Test Runs**: Backend Jest `6 passed suites / 59 passed tests` (`0` failed); Frontend Node tests `20 passed / 0 failed` + Frontend Jest `4 passed suites / 15 passed tests` (`0` failed).

---

## 16. All Six Vedangas Ingestion (Canonical Corpus — Staged for CMS Review)

- **Scope & Governance**:
  - Ingested the canonical **All Six Vedangas** corpus (`21` treatises across **Siksha** [4], **Chandas** [1], **Vyakarana** [1], **Nirukta** [1], **Kalpa** [13: 6 Grihyasutras, 4 Dharmasutras, 3 Sulbasutras], and **Jyotisha** [1]) via [vedangaCatalog.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/vedangaCatalog.js), [cacheVedangaSources.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/cacheVedangaSources.js), [vedangaParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/vedangaParser.js), [vedangaTranslationsParser.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/lib/vedangaTranslationsParser.js), and [ingestAllVedangas.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/ingestAllVedangas.js).
  - Registered `6` curated Vedanga source/policy entries in [seedSourceRegistry.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/scripts/seedSourceRegistry.js) (`created: 6, updated: 58, skipped: 0, total: 64`) and documented provenance/exclusions in [VEDANGAS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/VEDANGAS_SOURCE_AND_LICENSE_REGISTER.md).
  - Strictly staged as **DRAFT / IN_REVIEW** (`autoPublishedCount: 0`); no existing published scriptures (`145` `PUBLISHED`) were modified.
- **Language & License Compliance**:
  - **Sanskrit / IAST / Telugu Script**: `100%` UTF-8 Devanagari (`sanskritText`), deterministic `transliteration` (IAST), and `teluguScript` sourced from Sanskrit Wikisource (`CC-BY-SA-4.0`) across all `21` treatises.
  - **English (`en`)**: Verified pre-1929 (`<= 1928`) public-domain translations aligned across **`12` treatises** (`13,547` passages: *Panini Ashtadhyayi* [S.C. Vasu `1891–1898`], all `6` Grihyasutras [Oldenberg `1886–1892`, SBE Vols. 29–30], all `4` Dharmasutras [Buhler `1879–1882`, SBE Vols. 2 & 14], and *Baudhayana Sulbasutra* [Thibaut `1875`, JASB]). Post-1928 EN editions excluded.
  - **Hindi (`hi`) & Telugu (`te`) Prose**: Kept strictly empty (`0` HI, `0` TE) to exclude copyrighted modern works, unattributed commentaries, and OCR-corrupted scans.
- **Verified Live MongoDB & Platform Totals**:
  - **Vedangas Category**: `{ slug: "vedangas", name: "Vedangas", traditionalClassification: "Vedanga", displayOrder: 7 }`.
  - **Vedanga Corpus Totals**: `21` Scriptures (`DRAFT`), `21` Editions (`DRAFT`), `32` Sections, `368` Chapters (`0` empty chapters), **`15,723` Passages** (`IN_REVIEW`, `missingSa: 0`, `missingIast: 0`, `missingTeScript: 0`), **`13,547` EN translations** (`IN_REVIEW`), `21/21` `IngestionBatch` (`REVIEW_SUBMITTED`), `21` `ContentReview` (`PENDING`).
  - **Platform Totals**: `166` total `Scripture` records (`145` `PUBLISHED`, `21` `DRAFT`), `220` total `IngestionBatch` records, `64` `SourceRegistry` records.
- **API Pagination, UI Labels & Verification**:
  - Updated default pagination in [scriptureController.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/src/controllers/scriptureController.js) (`limit = 200`), catalog fetches in [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/scriptures/page.js) and [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/admin/ingestion/page.js) (`limit=250`), and chapter/section labels in [scriptureLabels.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/utils/scriptureLabels.js) (`paraskara-grihyasutra` -> `Kandas & Kandikas`, `panini-ashtadhyayi` -> `Adhyayas & Padas`).
  - Added regression tests in [scriptures.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/scriptures.test.js), [ingestion.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/ingestion.test.js), and [epics.ui.test.jsx](file:///C:/Users/arjun/Desktop/Sanathan/frontend/tests/epics.ui.test.jsx).
  - **Latest Test Runs & Live Probes**: Backend Jest `6 passed suites / 6 total`, `60 passed tests / 60 total` (`0` failed); Frontend Node tests `20 passed / 0 failed / 0 skipped` + Frontend Jest `4 passed suites / 4 total`, `16 passed tests / 16 total` (`0` failed); live HTTP checks passed on `:5000/api/v1/health`, `:5000/api/v1/categories` (`vedangas` present), and `:3000/` (`HTTP/1.1 200 OK`).

## 17. All Six Darshanas (*Ṣaḍ-Darśana Classical Corpus*) Staging & Verification

- **Corpus Scope & Strictly Clean Public Domain Policy**:
  - Staged **`11` canonical treatises** (`darshanas` category `षड्दर्शनानि`, `displayOrder: 5`, slugs `nyaya-sutras`..`sarvadarsana-samgraha`) covering all six orthodox Āstika schools (*Nyāya*, *Vaiśeṣika*, *Sāṅkhya*, *Yoga*, *Pūrva Mīmāṃsā*, *Vedānta*), three classical school primers (*Tarkasaṅgraha*, *Arthasaṅgraha*, *Vedāntasāra*), and *Sarvadarśanasaṅgraha*, across **`31` sections**, **`140` chapters** (`0` empty chapters), **`7,020` `IN_REVIEW` passages** (`100%` UTF-8 Devanagari Sanskrit + deterministic IAST `transliteration` + `teluguScript`), and **`6,517` pre-1929 public-domain English (`en`) translation spans** across **`10` treatises**.
  - **Batch Staging (`DRAFT` / `IN_REVIEW`)**: Executed `node scripts/ingestAllDarshanas.js --replace`, creating `11` `REVIEW_SUBMITTED` batches (`DRS-NYS-A723`, `DRS-VSS-2289`, `DRS-SNS-7AF9`, `DRS-SNK-89E0`, `DRS-PYS-85F3`, `DRS-PMS-D7CF`, `DRS-BRS-813A`, `DRS-TKS-9635`, `DRS-ARS-2CFF`, `DRS-VDS-BEA1`, `DRS-SDS-AF4B`) and `11` `PENDING` `ContentReview` records. Total DB inventory rose to `177` Scriptures and `231` IngestionBatches (`0` Darshana records auto-published; `0` missing Sanskrit, IAST, or `teluguScript` fields).
  - **Exclusions & Provenance Register**: Documented all `10` verified pre-1929 EN editions and policy exclusions (`hi = 0`, `te = 0`, *Arthasaṅgraha* EN `0` via `thibaut-1882-arthasangraha-en` set to `CONDITIONAL / ingestionAllowed: false`, *Sarvadarśanasaṅgraha* Ch. `1–15` Cowell & Gough `1882` excluding Ch. `16`) in [DARSHANAS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/DARSHANAS_SOURCE_AND_LICENSE_REGISTER.md).
- **Validator Fix, UI Labels & Regression Tests**:
  - Updated [sanskritValidator.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/src/utils/sanskritValidator.js) (`TELUGU_PROSE_HINT_RE`) to remove Sanskrit homographs (`ద్వారా`, `కాని`) so authentic Sanskrit transliterated into `teluguScript` passes purity checks without false positives.
  - Updated [scriptureLabels.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/utils/scriptureLabels.js) (`sectionType === 'Part'`) so `nyaya-sutras` & `vaisheshika-sutras` display `Adhyayas & Ahnikas` / `Read Ahnika`, and `purva-mimamsa-sutras` & `brahma-sutras` display `Adhyayas & Padas` / `Read Pada`.
  - Added Darshana regression tests to [ingestion.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/ingestion.test.js) and [epics.ui.test.jsx](file:///C:/Users/arjun/Desktop/Sanathan/frontend/tests/epics.ui.test.jsx).
  - **Latest Test Runs & Live Probes**: Backend Jest `6 passed suites / 6 total`, `61 passed tests / 61 total` (`0` failed); Frontend Node tests `20 passed / 0 failed / 0 skipped` + Frontend Jest `4 passed suites / 4 total`, `17 passed tests / 17 total` (`0` failed); live HTTP probes returned `200` on `:5000/api/v1/health`, `:5000/api/v1/categories` (`darshanas` present), and `:3000/`.

## 18. All Classical Smritis (*Dharmaśāstra Corpus*) Staging & Verification

- **Corpus Scope & Strictly Clean Public Domain Policy**:
  - Staged **`21` non-overlapping canonical treatises** (`smritis` category `स्मृतयः`, `displayOrder: 8`, `traditionalClassification: 'Smriti'`, slugs `manu-smriti`..`pulastya-smriti`) covering all major Dharmaśāstras (*Manu*, *Yājñavalkya*, *Parāśara*, *Nārada*, *Bṛhaspati Vyavahāra*, *Viṣṇu*, *Kātyāyana Sāroddhāra*), canonical metrical Saṃhitās (*Kātyāyana*, *Āpastamba*, *Śāṅkha*, *Dakṣa*, *Śātātapa*, *Vedavyāsa*, *Bṛhaspati Dāna*, *Yama*), and Upasmṛtis (*Bṛhadyama*, *Laghuyama*, *Devala*, *Viśvāmitra*, *Kaśyapa*, *Pulastya*) across **`5` sections**, **`391` chapters** (`0` empty chapters), **`13,065` `IN_REVIEW` passages** (`100%` UTF-8 Devanagari Sanskrit + deterministic IAST `transliteration` + `teluguScript`), and **`10,952` pre-1929 public-domain English (`en`) translation spans** across **`14` treatises** (Bühler `1886`, Jolly `1880` & `1889`, M.N. Dutt `1906–1908`).
  - **Batch Staging (`DRAFT` / `IN_REVIEW`)**: Executed `node scripts/ingestAllSmritis.js --replace`, creating `21` `REVIEW_SUBMITTED` batches (`SMR-MNU-EDD8`..`SMR-PLS-3206`) and `21` `PENDING` `ContentReview` records. Total DB inventory rose to `198` Scriptures and `252` IngestionBatches (`0` Smriti records auto-published; `0` missing Sanskrit, IAST, or `teluguScript` fields).
  - **Exclusions & Deduplication**: Excluded *Gautama* & *Vasiṣṭha* Dharmasūtras (already published in `Vedangas -> Kalpa`), Ayurvedic `हारीतसंहिता`, mislabeled `आङ्गिरसस्मृतिः`, redundant pages (`दक्षसंहिता`, `बृहस्पति-स्मृतिः`), corrupted DLI Hindi/Telugu scans, empty `te.wikisource.org/ధర్మశాస్త్రాలు` redlinks (`0/17` existing), and post-1928 EN reconstructions (*Kātyāyana Sāroddhāra*, *Devala*, Upasmṛtis). Full details recorded in [SMRITIS_SOURCE_AND_LICENSE_REGISTER.md](file:///C:/Users/arjun/Desktop/Sanathan/SMRITIS_SOURCE_AND_LICENSE_REGISTER.md).
- **Pagination Headroom, UI Labels & Regression Tests**:
  - Updated pagination limits in [scriptureController.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/src/controllers/scriptureController.js) (`limit = 300`), [ingestionController.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/src/controllers/ingestionController.js) (`$limit: 500`), [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/scriptures/page.js) (`limit=300`), and [page.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/app/admin/ingestion/page.js) (`limit=300`), and updated default pagination test expectation in [scriptures.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/scriptures.test.js).
  - Updated [scriptureLabels.js](file:///C:/Users/arjun/Desktop/Sanathan/frontend/utils/scriptureLabels.js) (`sectionType === 'Part'`) so `yajnavalkya-smriti` displays `Adhyayas & Prakaranas` / `Read Prakarana` and `narada-smriti` displays `Parts & Titles` / `Read Title`.
  - Added Smriti parser, gate, promotion, and UI label regression tests to [ingestion.test.js](file:///C:/Users/arjun/Desktop/Sanathan/backend/tests/ingestion.test.js) and [epics.ui.test.jsx](file:///C:/Users/arjun/Desktop/Sanathan/frontend/tests/epics.ui.test.jsx).
  - **Latest Test Runs & Live Probes**: Backend Jest `6 passed suites / 6 total`, `62 passed tests / 62 total` (`0` failed); Frontend Node tests `20 passed / 0 failed / 0 skipped` + Frontend Jest `4 passed suites / 4 total`, `18 passed tests / 18 total` (`0` failed); restarted Express backend daemon (`task-6650`) and verified HTTP `200` on `:5000/api/v1/health`, `:5000/api/v1/categories` (`smritis` present), and `:3000/`.


