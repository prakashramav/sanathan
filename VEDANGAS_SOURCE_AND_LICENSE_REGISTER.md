# All Six Vedangas — Source & License Register

This register records every source audited, approved, staged, or excluded for the canonical **Vedangas** rollout (**21 Treatises** across all six classical limbs: **Śikṣā**, **Chandas**, **Vyākaraṇa**, **Nirukta**, **Kalpa**, and **Jyotiṣa**).

All Vedanga batches are staged strictly in `DRAFT` / `IN_REVIEW` (`IngestionBatch.status = 'REVIEW_SUBMITTED'`, `ContentReview.status = 'PENDING'`) awaiting manual CMS approval in `/admin/ingestion`. **Zero records are auto-published.**

---

## 1. Copyright & Clean-Text Policy

1. **Sanskrit Canon (`sa`)**: All `21` canonical treatises are ingested `100%` in clean UTF-8 Devanagari from `sa.wikisource.org` (`CC-BY-SA-4.0`), with deterministic **IAST transliteration** (`transliteration`) and **Telugu-script Sanskrit** (`teluguScript`) generated on every passage.
2. **Pre-1929 Public Domain English (`en`)**: Verified readable pre-1929 (`<= 1928`) English translations are ingested across **`12` treatises** (`13,547` aligned `en` spans) using worldwide public-domain editions by Srīśa Chandra Vasu (`1891–1898`), Hermann Oldenberg (`1886–1892`), Georg Bühler (`1879–1882`), and George Thibaut (`1875`).
3. **Hindi (`hi`) & Telugu (`te`) Translation Policy**:
   - `0` Hindi or Telugu prose translations were imported (`hi = 0`, `te = 0`), while `100%` of passages provide clean `teluguScript` (Sanskrit in Telugu script) and IAST.
   - `hi.wikisource.org` holds `0` Vedanga canons; `sa.wikisource.org/अष्टाध्यायी हिन्दी व्याख्या सहितम्` attributes modern `hindugranth.co.in (बीएम शुक्लः)` with blank year/license metadata; `te.wikisource.org` hosts only modern copyrighted texts (e.g., Pullela Sriramachandrudu); and pre-1929 DLI Hindi/Telugu scans (`in.ernet.dli.2015.473429`, `273620`, `372836`, `372790`, `20260425_20260425_0201`) either suffer from severe Devanagari/Telugu OCR corruption (``, misrecognized syllables) or contain only Sanskrit mūla in Telugu script.
   - Post-1928 English works (*Manmohan Ghosh 1938 Pāṇinīya Śikṣā*, *R. Shamasastry 1936 Vedāṅga Jyotiṣa*, *Sarup 1942/1967 Nirukta reprint*) are likewise blocked under `excluded-vedangas-post1929-policy`.

---

## 2. Canonical Treatises & Approved `SourceRegistry` Entries (`6` Vedanga Entries / `64` Total)

### 2.1 Sanskrit Canon (`sa`) — `sanskrit-wikisource-vedangas` (`CC-BY-SA-4.0`, `ingestionAllowed: true`)

| # | Treatise (`slug`) | Vedanga Branch (Veda) | Sanskrit Wikisource Root | Sections | Chapters | Passages | Passage Type |
|---|---|---|---|---:|---:|---:|---|
| 1 | **Paniniya Siksha** (`paniniya-shiksha`) | Siksha (All Vedas) | `पाणिनीयशिक्षा` | 0 | 11 | 63 | `Shloka` |
| 2 | **Yajnavalkya Siksha** (`yajnavalkya-shiksha`) | Siksha (Shukla Yajurveda) | `याज्ञवल्क्यशिक्षा` | 0 | 1 | 117 | `Shloka` |
| 3 | **Naradiya Siksha** (`naradiya-shiksha`) | Siksha (Samaveda) | `नारदीयशिक्षा` | 2 | 16 | 255 | `Shloka` |
| 4 | **Rgveda Pratisakhya** (`rgveda-pratishakhya`) | Siksha (Rigveda) | `ऋग्वेदप्रातिशाख्यम्` | 3 | 18 | 364 | `Shloka` |
| 5 | **Pingala Chandahshastra** (`pingala-chandahshastra`) | Chandas (All Vedas) | `पिङ्गलछन्दःसूत्रम्` | 0 | 8 | 285 | `Sutra` |
| 6 | **Panini Ashtadhyayi** (`panini-ashtadhyayi`) | Vyakarana (All Vedas) | `अष्टाध्यायी` (`8` Adhyayas / `32` Padas) | 8 | 32 | 3,979 | `Sutra` |
| 7 | **Yaska Nighantu & Nirukta** (`yaska-nirukta`) | Nirukta (All Vedas) | `निघण्टुशास्त्रम्` (`5`) + `निरुक्तशास्त्रम्` (`13`) | 2 | 18 | 454 | `Shloka` |
| 8 | **Ashvalayana Grihyasutra** (`ashvalayana-grihyasutra`) | Kalpa — Grihya (Rigveda) | `आश्वलायनगृह्यसूत्रम्` | 0 | 4 | 728 | `Sutra` |
| 9 | **Sankhayana Grihyasutra** (`sankhayana-grihyasutra`) | Kalpa — Grihya (Rigveda) | `शाङ्खायनगृह्यसूत्रम्` | 0 | 6 | 887 | `Sutra` |
| 10 | **Paraskara Grihyasutra** (`paraskara-grihyasutra`) | Kalpa — Grihya (Shukla Yajurveda) | `पारस्करगृह्यसूत्रम्` | 3 | 48 | 723 | `Sutra` |
| 11 | **Gobhila Grihyasutra** (`gobhila-grihyasutra`) | Kalpa — Grihya (Samaveda) | `गोभिलगृह्यसूत्रम्` | 0 | 4 | 1,091 | `Sutra` |
| 12 | **Khadira Grihyasutra** (`khadira-grihyasutra`) | Kalpa — Grihya (Samaveda) | `खादिरगृह्यसूत्रम्` | 0 | 18 | 540 | `Sutra` |
| 13 | **Apastamba Grihyasutra** (`apastamba-grihyasutra`) | Kalpa — Grihya (Krishna Yajurveda) | `आपस्तम्बगृह्यसूत्रम्` | 8 | 22 | 419 | `Sutra` |
| 14 | **Apastamba Dharmasutra** (`apastamba-dharmasutra`) | Kalpa — Dharma (Krishna Yajurveda) | `कल्पः/धर्मसूत्राणि/आपस्तम्भ-धर्मसूत्राणि` | 2 | 20 | 1,364 | `Sutra` |
| 15 | **Gautama Dharmasutra** (`gautama-dharmasutra`) | Kalpa — Dharma (Samaveda) | `गौतमधर्मसूत्रम्` | 0 | 28 | 1,016 | `Sutra` |
| 16 | **Baudhayana Dharmasutra** (`baudhayana-dharmasutra`) | Kalpa — Dharma (Krishna Yajurveda) | `बौधायनधर्मसूत्रम्` | 4 | 39 | 1,649 | `Sutra` |
| 17 | **Vasishtha Dharmasutra** (`vasishtha-dharmasutra`) | Kalpa — Dharma (Rigveda) | `वासिष्ठधर्मशास्त्रम्` | 0 | 30 | 1,018 | `Sutra` |
| 18 | **Baudhayana Sulbasutra** (`baudhayana-sulbasutra`) | Kalpa — Sulba (Krishna Yajurveda) | `बौधायनशुल्बसूत्रम्` | 0 | 21 | 281 | `Sutra` |
| 19 | **Apastamba Sulbasutra** (`apastamba-sulbasutra`) | Kalpa — Sulba (Krishna Yajurveda) | `कल्पः/शुल्बसूत्राणि/आपस्तम्बशुल्बसूत्राणि` | 0 | 21 | 300 | `Sutra` |
| 20 | **Katyayana Sulbasutra** (`katyayana-sulbasutra`) | Kalpa — Sulba (Shukla Yajurveda) | `कात्यायनशुल्बसूत्रम्` | 0 | 1 | 106 | `Sutra` |
| 21 | **Vedanga Jyotisha (Arca & Yajusa)** (`vedanga-jyotisha`) | Jyotisha (Rig & Yajur Veda) | `वेदाङ्गज्योतिषम्` | 0 | 2 | 84 | `Shloka` |
| **Total** | **21 Treatises** | **All 6 Vedangas** | **`sa.wikisource.org`** | **32** | **368** | **15,723** | `100%` SA + IAST + TE-Script |

### 2.2 Verified Pre-1929 Public Domain English Translations (`en`, `CC-PD-Mark`)

| `sourceKey` | Covered Treatises | Translator & Year | Archive Identifiers | Staged EN Spans |
|---|---|---|---|---:|
| `vasu-1891-ashtadhyayi-en` | *Panini Ashtadhyayi* (`32/32` Padas) | Rai Bahadur Srisa Chandra Vasu (`1891–1898`) | `wg1038` – `wg1045` (Vols. I–VIII) | `3,979` |
| `oldenberg-1886-grihyasutras-en` | *Ashvalayana*, *Sankhayana*, *Paraskara*, *Khadira*, *Gobhila*, *Apastamba Grihyasutras* | Hermann Oldenberg (`1886–1892`, SBE Vols. 29 & 30) | `grihyasutrasrule01olde`, `grihyasutrasrule02olde` | `4,352` |
| `buhler-1879-dharmasutras-en` | *Apastamba*, *Gautama*, *Baudhayana*, *Vasishtha Dharmasutras* | Georg Buhler (`1879–1882`, SBE Vols. 2 & 14) | `pt1sacredlawsof02bhuoft`, `pt2sacredlawsof14bhuoft` | `4,935` |
| `thibaut-1875-sulvasutras-en` | *Baudhayana Sulbasutra* (`21/21` sections) | George Thibaut (`1875`, JASB) | `ulvastras00ktgoog` | `281` |
| **Total** | **12 Treatises** | **Pre-1929 Public Domain (`<= 1928`)** | **13 Unique Archive Books** | **`13,547`** |
