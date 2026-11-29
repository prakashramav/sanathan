# All Classical Smṛtis — Source & License Register

This register records every source audited, approved, staged, or excluded for the canonical **Smritis** (`स्मृतयः`) rollout (**21 Non-Overlapping Classical Dharmaśāstra Treatises** spanning major metrical law codes, canonical Saṃhitās, and Upasmṛtis).

All Smṛti batches are staged strictly in `DRAFT` / `IN_REVIEW` (`IngestionBatch.status = 'REVIEW_SUBMITTED'`, `ContentReview.status = 'PENDING'`) awaiting manual CMS approval in `/admin/ingestion`. **Zero records are auto-published.**

---

## 1. Copyright & Clean-Text Policy

1. **Sanskrit Canon (`sa`)**: All `21` non-overlapping classical Smṛtis (`13,065` passages across `5` sections and `391` chapters) are ingested `100%` in clean UTF-8 Devanagari from `sa.wikisource.org` (`CC-BY-SA-4.0`), with deterministic **IAST transliteration** (`transliteration`) and **Telugu-script Sanskrit** (`teluguScript`) generated on every passage.
2. **Pre-1929 Public Domain English (`en`)**: Verified readable pre-1929 (`<= 1928`) English translations are ingested across **`14` of `21` treatises** (`10,952` aligned `en` spans) using worldwide public-domain (`CC-PD-Mark`) editions by Georg Bühler (`1886`, SBE Vol. XXV), Julius Jolly (`1880`, SBE Vol. VII; `1889`, SBE Vol. XXXIII), and Manmatha Nath Dutt (`1906–1908`, *The Dharma Śāstra or The Hindu Law Codes*, Vols. I–II & *Vyāsa Saṃhitā*).
3. **Post-1928 English Exclusions (`excluded-smritis-post1928-en-policy`)**:
   - *Kātyāyana Smṛti Sāroddhāra* (`katyayana-smriti`, P.V. Kane `1933`) is post-1928, and *Bṛhadyama*, *Laghuyama*, *Devala*, *Viśvāmitra*, *Kaśyapa*, and *Pulastya* lack verified clean pre-1929 EN scans. These `7` treatises are staged cleanly in **Sanskrit (`sa`) + IAST + Telugu-script (`teluguScript`)** only (`en = 0`).
4. **Deduplication & Corpus Accuracy Exclusions (`excluded-smritis-hi-te-ocr-policy`)**:
   - **Vedānga-Published Duplicates Excluded**: `sa.wikisource.org/गौतमस्मृतिः` and `sa.wikisource.org/वसिष्ठस्मृतिः` (`वासिष्ठधर्मशास्त्रम्`) are identical prose texts to `gautama-dharmasutra` and `vasishtha-dharmasutra` already published in `Vedangas -> Kalpa`. Contrastingly, `आपस्तम्बसंहिता` (`apastamba-samhita`) is a distinct `10`-chapter metrical prāyaścitta text and IS included cleanly.
   - **Misclassified / Redundant Pages Excluded**: `sa.wikisource.org/हारीतसंहिता` is the Ayurvedic medical Ātreya-Hārīta Saṃhitā (`[[वर्गः:आयुर्वेदः]]`), not Dharmaśāstra; `sa.wikisource.org/आङ्गिरसस्मृतिः` contains Mitra Miśra's *Vīramitrodaya Samayaprakāśa*; `दक्षसंहिता` duplicates `दक्षस्मृतिः`; and `बृहस्पति-स्मृतिः` duplicates `बृहस्पतिसंहिता`.
   - **Hindi (`hi = 0`) & Telugu (`te = 0`) Prose Omitted**: `te.wikisource.org/ధర్మశాస్త్రాలు` lists `17` Smṛti links that are all non-existent (`0/17` existing pages); `hi.wikisource.org` holds `0` Dharmaśāstra Smṛti canons; and pre-1929 Archive/DLI Hindi/Telugu scans (`in.ernet.dli.2015.343659` 1927, `483406` 1913, `342247` 1926, `343779`, `371280` Telugu 1902, `20260822_20260822_0837` Telugu 1917) suffer severe Indic OCR corruption. `100%` of passages provide clean `teluguScript` (Sanskrit in Telugu script) and IAST.

---

## 2. Canonical Treatises & Staged Batch Summary (`21` Treatises)

### 2.1 Sanskrit Canon (`sa`) — `sanskrit-wikisource-smritis` (`CC-BY-SA-4.0`, `ingestionAllowed: true`)

| # | Treatise (`slug`) | Tier | Sanskrit Wikisource Root | Batch Code | Sections | Chapters | Passages | EN Spans |
|---|---|---|---|---|---:|---:|---:|---:|
| 1 | **Manusmriti** (`manu-smriti`) | Major Dharmashastra | `मनुस्मृतिः` | `SMR-MNU-EDD8` | 0 | 12 | 2,688 | 2,688 |
| 2 | **Yajnavalkya Smriti** (`yajnavalkya-smriti`) | Major Dharmashastra | `याज्ञवल्क्यस्मृतिः` | `SMR-YJV-F911` | 3 | 44 | 1,011 | 1,011 |
| 3 | **Parashara Smriti** (`parashara-smriti`) | Major Dharmashastra | `पराशरस्मृतिः` | `SMR-PRS-3659` | 0 | 12 | 583 | 583 |
| 4 | **Narada Smriti** (`narada-smriti`) | Major Dharmashastra | `नारदस्मृतिः` | `SMR-NRD-DCD7` | 2 | 22 | 932 | 932 |
| 5 | **Brihaspati Smriti (Vyavahara)** (`brihaspati-smriti`) | Major Dharmashastra | `बृहस्पतिस्मृतिः/` | `SMR-BHS-2A7F` | 0 | 29 | 1,252 | 1,019 |
| 6 | **Vishnu Smriti** (`vishnu-smriti`) | Major Dharmashastra | `विष्णुस्मृतिः` | `SMR-VSN-4BD6` | 0 | 100 | 2,869 | 2,869 |
| 7 | **Katyayana Smriti (Saroddhara)** (`katyayana-smriti`) | Major Dharmashastra | `कात्यायनस्मृतिः` | `SMR-KTY-D823` | 0 | 79 | 976 | 0 |
| 8 | **Katyayana Samhita (Karmapradipa)** (`katyayana-samhita`) | Canonical Smriti | `कात्यायनसंहिता` | `SMR-KSM-428D` | 0 | 29 | 486 | 486 |
| 9 | **Apastamba Samhita** (`apastamba-samhita`) | Canonical Smriti | `आपस्तम्बसंहिता` | `SMR-APM-D57A` | 0 | 10 | 199 | 199 |
| 10 | **Sankha Samhita** (`sankha-samhita`) | Canonical Smriti | `शङ्खसंहिता` | `SMR-SHK-DBB3` | 0 | 18 | 327 | 327 |
| 11 | **Daksha Smriti** (`daksha-smriti`) | Canonical Smriti | `दक्षस्मृतिः` | `SMR-DKS-F293` | 0 | 7 | 209 | 209 |
| 12 | **Satatapa Samhita** (`satatapa-samhita`) | Canonical Smriti | `शातातपसंहिता` | `SMR-STT-D8CD` | 0 | 6 | 230 | 230 |
| 13 | **Vedavyasa Smriti** (`vedavyasa-smriti`) | Canonical Smriti | `वेदव्यासस्मृतिः` | `SMR-VVS-B45F` | 0 | 4 | 241 | 241 |
| 14 | **Brihaspati Samhita (Dana)** (`brihaspati-samhita`) | Canonical Smriti | `बृहस्पतिसंहिता` | `SMR-BSM-7780` | 0 | 1 | 80 | 80 |
| 15 | **Yama Smriti** (`yama-smriti`) | Canonical Smriti | `यमस्मृतिः` | `SMR-YMS-94C5` | 0 | 1 | 78 | 78 |
| 16 | **Brihadyama Smriti** (`brihadyama-smriti`) | Upasmriti | `बृहद्यमस्मृतिः` | `SMR-BYM-21D7` | 0 | 5 | 179 | 0 |
| 17 | **Laghuyama Smriti** (`laghuyama-smriti`) | Upasmriti | `लघुयमस्मृतिः` | `SMR-LYM-2DA6` | 0 | 1 | 98 | 0 |
| 18 | **Devala Smriti** (`devala-smriti`) | Upasmriti | `देवलस्मृतिः` | `SMR-DVL-B006` | 0 | 1 | 91 | 0 |
| 19 | **Vishvamitra Smriti** (`vishvamitra-smriti`) | Upasmriti | `विश्वामित्रस्मृतिः` | `SMR-VSM-89CD` | 0 | 8 | 494 | 0 |
| 20 | **Kashyapa Smriti** (`kashyapa-smriti`) | Upasmriti | `कश्यपस्मृतिः` | `SMR-KSP-9588` | 0 | 1 | 14 | 0 |
| 21 | **Pulastya Smriti** (`pulastya-smriti`) | Upasmriti | `पुलस्त्यस्मृतिः` | `SMR-PLS-3206` | 0 | 1 | 28 | 0 |
| **Total** | **21 Non-Overlapping Treatises** | **All Major & Minor Tiers** | **`sa.wikisource.org`** | **21 Batches (`REVIEW_SUBMITTED`)** | **5** | **391** | **13,065** | **10,952** |

### 2.2 Verified Pre-1929 Public Domain English Editions (`en`, `CC-PD-Mark`)

| `sourceKey` | Covered Treatises | Translator & Edition | Archive.org Identifier | Staged EN Spans |
|---|---|---|---|---:|
| `buhler-1886-manu-en` | *Manusmriti* (`12/12` Adhyayas) | Georg Buhler (`1886`, SBE Vol. XXV) | `lawsofmanu00bh` | `2,688` |
| `jolly-1880-vishnu-en` | *Vishnu Smriti* (`100/100` Adhyayas) | Julius Jolly (`1880`, SBE Vol. VII) | `india.history.resource.85789` | `2,869` |
| `jolly-1889-minor-lawbooks-en` | *Narada* (`22/22`) & *Brihaspati* (`29/29`) | Julius Jolly (`1889`, SBE Vol. XXXIII) | `minorlawbooks01joll` | `1,951` |
| `dutt-1906-dharmasastra-v1-en` | *Yajnavalkya*, *Katyayana Samhita*, *Apastamba*, *Daksha*, *Satatapa*, *Brihaspati Samhita*, *Yama* | Manmatha Nath Dutt (`1906–1908`, Vol. I) | `in.ernet.dli.2015.22169` | `2,293` |
| `dutt-1908-dharmasastra-v2-en` | *Parashara* (`12/12`), *Sankha* (`18/18`), *Vedavyasa* (`4/4`) | Manmatha Nath Dutt (`1907–1908`, Vol. II & Vyasa) | `in.ernet.dli.2015.213312`, `vyasa-smriti-m-n-dutt` | `1,151` |
| **Total** | **14 Treatises (`en`) / `7` SA-Only** | **Pre-1929 Public Domain (`<= 1928`)** | **6 Verified Archive Books** | **`10,952`** |
