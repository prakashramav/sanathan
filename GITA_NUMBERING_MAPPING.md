# BHAGAVAD GITA CANONICAL VERSE NUMBERING & MAPPING SPECIFICATION (`GITA_NUMBERING_MAPPING.md`)

**Phase**: Phase 2 — Canonical Verse Identification & Edition Reconciliation  
**Date**: November 27, 2026

---

## 1. Canonical Identifier Format

All Bhagavad Gita verses MUST resolve to a deterministic canonical identifier:

```
BG.<CHAPTER_2_DIGITS>.<VERSE_3_DIGITS>
```

Examples:
- `BG.01.001` (Chapter 1, Verse 1)
- `BG.01.002` (Chapter 1, Verse 2)
- `BG.02.047` (Chapter 2, Verse 47)
- `BG.18.078` (Chapter 18, Verse 78)

Display reference (`displayReference`) continues rendering human-readable citations (`"BG 2.47"`) while `canonicalVerseId` (`"BG.02.047"`) acts as the machine-enforced canonical join key across RAG indexing, cross-edition variant linking, and idempotent ingestion.

---

## 2. Canonical 700-Verse Structure vs. Current Repository State

### Expected Chapter Counts (700-Verse Convention — Adi Shankara / BORI Standard)
`47, 72, 43, 42, 29, 47, 30, 28, 34, 42, 55, 20, 34, 27, 20, 24, 28, 78` = **700 Canonical Verses**

| Chapter | Traditional Chapter Title | 700-Verse Count | 701-Verse Count | Current `seedDataFunc` Value | Existing Seeded Passages | Canonical IDs Already Present |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| `01` | Arjuna Vishada Yoga | 47 | 47 | 47 | 3 | `BG.01.001`, `BG.01.002`, `BG.01.047` |
| `02` | Sankhya Yoga | 72 | 72 | 72 | 5 | `BG.02.011`, `BG.02.020`, `BG.02.047`, `BG.02.048`, `BG.02.071` |
| `03` | Karma Yoga | 43 | 43 | 43 | 0 | — |
| `04` | Jnana Karma Sannyasa Yoga | 42 | 42 | 42 | 2 | `BG.04.007`, `BG.04.008` |
| `05` | Karma Sannyasa Yoga | 29 | 29 | 29 | 0 | — |
| `06` | Atmasanyama / Dhyana Yoga | 47 | 47 | 47 | 0 | — |
| `07` | Jnana Vijnana Yoga | 30 | 30 | 30 | 0 | — |
| `08` | Akshara Brahma Yoga | 28 | 28 | 28 | 0 | — |
| `09` | Raja Vidya Raja Guhya Yoga | 34 | 34 | 34 | 0 | — |
| `10` | Vibhuti Yoga | 42 | 42 | 42 | 0 | — |
| `11` | Vishvarupa Darshana Yoga | 55 | 55 | 55 | 0 | — |
| `12` | Bhakti Yoga | 20 | 20 | 20 | 0 | — |
| **`13`** | **Kshetra Kshetrajna Vibhaga Yoga** | **34** | **35** | **35 ⚠️** | 0 | **Discrepancy detected — see §3** |
| `14` | Gunatraya Vibhaga Yoga | 27 | 27 | 27 | 0 | — |
| `15` | Purushottama Yoga | 20 | 20 | 20 | 0 | — |
| `16` | Daivasura Sampad Vibhaga Yoga | 24 | 24 | 24 | 0 | — |
| `17` | Shraddhatraya Vibhaga Yoga | 28 | 28 | 28 | 0 | — |
| `18` | Moksha Sannyasa Yoga | 78 | 78 | 78 | 0 | — |
| **Total** | **18 Chapters** | **700** | **701** | **701 sum (`totalPassages: 700`)** | **10** | **690 missing in 700-verse edition** |

> **Audit Finding Fixed by Mapping Rules**: `backend/scripts/seedDataFunc.js` (line 232) and `backend/src/services/scriptureAuditService.js` (line 28) previously hardcoded Chapter 13 as `35` while declaring `totalPassages: 700` on `Scripture` (`47+...+35+...+78 = 701`). Phase 2 migration aligns the 700-verse convention (`Ch. 13 = 34`) explicitly with `Edition.numberingConvention: '700'`.

---

## 3. Handling the Alternative 701-Verse Numbering (Chapter 13)

### Origin of the 700 vs. 701 Variance
In *Adhyāya 13* (*Kṣetra-Kṣetrajña-Vibhāga-Yoga*), certain recensions and printed Vulgate editions include an opening question spoken by Arjuna before *idaṁ śarīraṁ kaunteya...*:

> **अर्जुन उवाच ।**  
> प्रकृतिं पुरुषं चैव क्षेत्रं क्षेत्रज्ञमेव च ।  
> एतद्वेदितुमिच्छामि ज्ञानं ज्ञेयं च केशव ॥  
> *(arjuna uvāca: prakṛtiṁ puruṣaṁ caiva kṣetraṁ kṣetrajñam eva ca | etad veditum icchāmi jñānaṁ jñeyaṁ ca keśava ||)*

- **700-Verse Editions** (Adi Shankara *Gītā Bhāṣya*, Advaita Ashrama Swami Swarupananda 1909, BORI Critical Edition): Omit this verse as a separate numbered shloka; *idaṁ śarīraṁ kaunteya...* is numbered **13.1**, ending at **13.34**.
- **701-Verse Editions** (certain Vulgate, Ramanuja-tradition prints, or regional editions): Number Arjuna's verse as **13.1**, shifting *idaṁ śarīraṁ...* to **13.2** through **13.35**.

### Non-Destructive Preservation & Mapping Rules (Task 5)
Under **NO circumstances** may ingestion silently drop, overwrite, or merge Arjuna's verse (`13.1` in a 701-verse source) or silently offset verses without recording provenance.

1. **Edition-Level Convention Flag**:
   Every Gita `Edition` declares `numberingConvention: '700' | '701'`.
2. **Canonical Target IDs for 700-Verse vs. 701-Verse Sources**:
   - **When source uses `'700'` convention**:
     - Source `13.1` (*idaṁ śarīraṁ...*) -> `canonicalVerseId: 'BG.13.001'`, `passageNumber: 1`.
     - Source `13.34` -> `canonicalVerseId: 'BG.13.034'`, `passageNumber: 34`.
   - **When source uses `'701'` convention (Chapter 13 has 35 verses)**:
     - Check opening line of source verse `13.1` via textual signature normalization (`prakṛtiṁ puruṣaṁ caiva` / `प्रकृतिं पुरुषं चैव`):
       - **Arjuna's opening verse** (`sourceVerseNumber: '13.1'`) is preserved intact as an **alternate-numbering canonical passage**:
         - `canonicalVerseId`: **`BG.13.000`** (`passageNumber: 0` in 700-aligned view, or stored under its own 701 `editionId` with `passageNumber: 1`)
         - `isAlternateNumberingVerse: true`
         - `originalSourceVerseNumber`: `'13.1'`
         - `alternateReferences`: `[{ editionConvention: '701', reference: 'BG 13.1', verseNumber: 1 }]`
         - `variantRelationships`: `[{ targetCanonicalId: 'BG.13.001', relationType: 'PRECEDES_UNNUMBERED_OPENING', note: 'Present in 701-verse tradition; omitted by Shankara and BORI 700-verse convention' }]`
       - **Source verses `13.2` through `13.35`** keep `originalSourceVerseNumber: '13.2'..'13.35'` AND map deterministically (`sourceVerse - 1`) to canonical targets **`BG.13.001` through `BG.13.034`**, recording `alternateReferences: [{ editionConvention: '701', reference: 'BG 13.N', verseNumber: N }]`!
3. **Reader & Citation Lookup Behavior**:
   - Querying canonical `BG.13.001` or `"BG 13.1"` in the 700-verse primary edition returns *idaṁ śarīraṁ kaunteya...* plus any linked variant notice noting the 701-verse Arjuna preface (`BG.13.000`) when available.
   - Querying translations aligned from a 701-verse translator (`13.2` -> `BG.13.001`) aligns by **`canonicalVerseId`** rather than raw offset chapter verse numbers, preventing off-by-one translation mismatches across Chapter 13!

---

## 4. Special Structural Cases Across Editions

| Structural Edge Case | Occurrence in Bhagavad Gita | Handling Rule |
| :--- | :--- | :--- |
| **Speaker Prose Lines (`uvāca`)** | e.g., `धृतराष्ट्र उवाच ।` (1.1), `सञ्जय उवाच ।` (1.2, 1.47, 2.1, 18.74), `अर्जुन उवाca ।`, `श्रीभगवानुवाच ।` | Preserved inline at top of `rawSourceText` & `sanskritText` (and optionally `speaker` metadata) of the verse they introduce; **never** assigned an independent verse number. |
| **Chapter Colophons (`iti śrīmadbhagavadgītāsu...`)** | Appears at the end of every chapter (`ॐ तत्सदिति श्रीमद्भगवद्गीतासूपनिषत्सु...`) | Extracted into `Chapter.colophonText` (raw & normalized) on the `Chapter` record; rejected if misparsed as an extra verse (`48` instead of `47`). |
| **Opening / Closing Invocation (`dhyāna-śloka`, `gītā-māhātmya`)** | Sometimes prefixed before Chapter 1 or appended after Chapter 18 in Gita Press / PDF prints | Isolated during boundary parsing into Edition/Frontmatter metadata (`ignoreAsCanonicalVerse` or dedicated frontmatter); blocked from inflating chapter verse counts beyond canonical totals. |
| **Half-Verse / Multi-Verse Pāda Breaks (`॥ २-४२ ॥` / combined `2.42–43` prose translations)** | Common in interpretive translations & PDF OCR line wraps | Each canonical Sanskrit verse preserves its own `Passage`; combined translations store `canonicalSpanIds: ['BG.02.042', 'BG.02.043']` so alignment warnings are surfaced to reviewers rather than silently duplicating or skipping verses. |
