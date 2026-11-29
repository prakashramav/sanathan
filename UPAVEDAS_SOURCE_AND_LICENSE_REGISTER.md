# All Four Upavedas — Source & License Register

This register records every source audited, approved, staged, or excluded for the canonical **Upavedas** rollout (`11` treatises across **Ayurveda**, **Dhanurveda**, **Gandharvaveda**, and **Arthashastra / Sthapatyaveda**).

All Upaveda batches are staged strictly in `DRAFT` / `IN_REVIEW` (`IngestionBatch.status = 'REVIEW_SUBMITTED'`, `ContentReview.status = 'PENDING'`) for manual editorial approval in `/admin/ingestion`. **Zero records are auto-published.**

---

## 1. Copyright & Clean-Text Policy

1. **Sanskrit Canon (`sa`)**: All `11` canonical treatises are ingested `100%` in clean UTF-8 Devanagari from `sa.wikisource.org` (`CC-BY-SA-4.0`), with deterministic **IAST transliteration** (`transliteration`) and **Telugu-script Sanskrit** (`teluguScript`) generated across every passage.
2. **Pre-1929 Public Domain English (`en`)**: Verified readable pre-1929 (`<= 1928`) English translations are ingested ONLY where authentic non-corrupted digital editions exist (`3` treatises: *Sushruta Samhita*, *Abhinaya Darpana*, *Kautilya Arthashastra*).
3. **Hindi (`hi`) & Telugu (`te`) Translation Policy**:
   - `0` unattributed/moderately copyrighted/corrupted Hindi or Telugu translations were imported (`hi = 0`, `te = 0` translation spans).
   - Every treatise has `0` Hindi prose pages on `hi.wikisource.org`, unattributed `मयमतस्य हिन्दी व्याख्या`, post-1929 (`1948–2014`) copyrighted Telugu books on `te.wikisource.org` (*Andhra Natyasastram*, *Sangeeta Sarvartha Sara Sangrahamu*, *Brihad Vimana Sastra*), misdated modern reprints (e.g., `in.ernet.dli.2015.394973`), or heavily garbled pre-1929 DLI OCR scans.
   - `sourceKey: excluded-upavedas-post1929-policy` (`ingestionAllowed: false`) is registered in `SourceRegistry` to permanently block those sources.

---

## 2. Canonical Treatises & Approved `SourceRegistry` Entries (`5` Upaveda Entries / `58` Total)

### 2.1 Sanskrit Canon (`sa`) — `sanskrit-wikisource-upavedas` (`CC-BY-SA-4.0`, `ingestionAllowed: true`)

| # | Treatise (`slug`) | Upaveda Branch (Linked Veda) | Sanskrit Wikisource Root | Sections | Chapters | Passages | Passage Type |
|---|---|---|---|---:|---:|---:|---|
| 1 | **Sushruta Samhita** (`sushruta-samhita`) | Ayurveda (*Rigveda / Atharvaveda*) | `सुश्रुतसंहिता` (`6` Sthanas) | 6 | 186 | 8,297 | `Shloka` |
| 2 | **Ashtanga Hridaya** (`ashtanga-hridaya`) | Ayurveda (*Rigveda / Atharvaveda*) | `अष्टाङ्गहृदयम्` (`6` Sthanas) | 6 | 120 | 7,916 | `Shloka` |
| 3 | **Vasishtha Dhanurveda Samhita** (`vasishtha-dhanurveda`) | Dhanurveda (*Yajurveda*) | `वसिष्ठधनुर्वेदसंहिता` (`4` Padas) | 0 | 4 | 273 | `Shloka` |
| 4 | **Sadashiva Dhanurveda** (`sadashiva-dhanurveda`) | Dhanurveda (*Yajurveda*) | `धनुर्वेदः` | 0 | 1 | 238 | `Shloka` |
| 5 | **Bharata Natyashastra** (`bharata-natyashastra`) | Gandharvaveda (*Samaveda*) | `नाट्यशास्त्रम्` (`1–30, 33, 35–37`; `31/32/34` stubs excluded) | 0 | 34 | 4,507 | `Shloka` |
| 6 | **Sangita Ratnakara** (`sangita-ratnakara`) | Gandharvaveda (*Samaveda*) | `सङ्गीतरत्नाकरः` (`7` Adhyayas + Parishishta) | 0 | 8 | 4,660 | `Shloka` |
| 7 | **Abhinaya Darpana** (`abhinaya-darpana`) | Gandharvaveda (*Samaveda*) | `अभिनयदर्पणम्` | 0 | 1 | 341 | `Shloka` |
| 8 | **Kautilya Arthashastra** (`kautilya-arthashastra`) | Arthashastra / Sthapatyaveda (*Atharvaveda*) | `अर्थशास्त्रम्` (`15` Adhikaranas) | 15 | 150 | 5,421 | `Sutra` |
| 9 | **Manasara Shilpashastra** (`manasara-shilpashastra`) | Arthashastra / Sthapatyaveda (*Atharvaveda*) | `मानसारम्` | 0 | 70 | 5,238 | `Shloka` |
| 10 | **Mayamata Vastushastra** (`mayamata-vastushastra`) | Arthashastra / Sthapatyaveda (*Atharvaveda*) | `मयमतम्` | 0 | 36 | 3,315 | `Shloka` |
| 11 | **Samarangana Sutradhara** (`samarangana-sutradhara`) | Arthashastra / Sthapatyaveda (*Atharvaveda*) | `समराङ्गणसूत्रधार` | 0 | 83 | 7,776 | `Shloka` |
| **Total** | **11 Treatises** | **All 4 Upavedas** | **`sa.wikisource.org`** | **27** | **693** | **47,982** | `100%` SA + IAST + TE-Script |

> **Editorial Scope Note on *Charaka Samhita***: *Charaka Samhita* is intentionally omitted from this rollout because `sa.wikisource.org/चरकसंहिता` lacks most of Sutra/Nidana/Vimana and redirects Chikitsa to Sharira, while `आयुर्वेददीपिकाव्याख्यासमेता` conflates unproofread commentary OCR and GRETIL hosts only selected chapters.

### 2.2 Verified Pre-1929 Public Domain English Translations (`en`, `CC-PD-Mark`)

| `sourceKey` | Treatise | Translator & Year | Repository / Identifiers | Chapters Matched | Staged EN Spans |
|---|---|---|---|---:|---:|
| `bhishagratna-1907-sushruta-en` | *Sushruta Samhita* | Kaviraj Kunjalal Bhishagratna (`1907–1916`) | Archive.org `b24758619_0001`, `b24758619_0002`, `b24758619_0003` (3 Vols) | `185 / 186` | `8,137` |
| `coomaraswamy-1917-abhinaya-darpana-en` | *Abhinaya Darpana* | Ananda K. Coomaraswamy & Duggirala Gopalakrishnayya (`1917`) | Archive.org `cu31924012568535` (*The Mirror of Gesture*, Harvard Univ. Press) | `1 / 1` | `341` |
| `en-wikisource-shamasastry-arthashastra` | *Kautilya Arthashastra* | R. Shamasastry (`1915`) | `en.wikisource.org` (`Arthashastra/Book I` – `Book XV`) | `150 / 150` | `3,371` |
| **Total** | **3 Treatises** | **Pre-1929 Public Domain (`<= 1928`)** | **Verified Clean Full Texts** | **`336 / 337`** | **`11,849`** |

### 2.3 Excluded / Blocked Sources (`excluded-upavedas-post1929-policy`, `ingestionAllowed: false`)

- Post-1929 / copyrighted modern Telugu & English editions on `te.wikisource.org` (`1948–2014`) and commercial print houses.
- Misdated post-1980s re-bound scans uploaded under early years (e.g., `in.ernet.dli.2015.394973`).
- Unattributed Hindi paraphrases (`मयमतस्य हिन्दी व्याख्या`) and unreadable pre-1929 DLI OCR scans.
- Treatises without complete clean Sanskrit Wikisource canons (*Charaka Samhita* / *Bharata Natyashastra* stub chapters `31, 32, 34`).
