# Śaḍ-Darśana Classical Corpus — Source & License Register

This register records every source audited, approved, staged, or excluded for the canonical **Darshanas** (`षड्दर्शनानि`) rollout (**11 Treatises** across all six orthodox Āstika schools — **Nyāya**, **Vaiśeṣika**, **Sāṅkhya**, **Yoga**, **Pūrva Mīmāṃsā**, and **Vedānta** — plus **3** Classical School Primers and the pan-philosophical compendium **Sarvadarśanasaṅgraha**).

All Darshana batches are staged strictly in `DRAFT` / `IN_REVIEW` (`IngestionBatch.status = 'REVIEW_SUBMITTED'`, `ContentReview.status = 'PENDING'`) awaiting manual CMS approval in `/admin/ingestion`. **Zero records are auto-published.**

---

## 1. Copyright & Clean-Text Policy

1. **Sanskrit Canon (`sa`)**: All `11` canonical treatises (`7,020` passages across `31` sections and `140` chapters) are ingested `100%` in clean UTF-8 Devanagari from `sa.wikisource.org` (`CC-BY-SA-4.0`), with deterministic **IAST transliteration** (`transliteration`) and **Telugu-script Sanskrit** (`teluguScript`) generated on every passage.
2. **Pre-1929 Public Domain English (`en`)**: Verified readable pre-1929 (`<= 1928`) English translations are ingested across **`10` of `11` treatises** (`6,517` aligned `en` spans) using worldwide public-domain (`CC-PD-Mark`) editions by Satis Chandra Vidyabhusana (`1913`), Nandalal Sinha (`1915`, `1923`), James R. Ballantyne (`1876`, `1885`), Charles Johnston (`1912`), Mohan Lal Sandal (`1923–1925`), George Thibaut (`1890–1896`), Major G.A. Jacob (`1888`), and E.B. Cowell & A.E. Gough (`1882`).
3. **Arthasaṅgraha English (`thibaut-1882-arthasangraha-en` -> `CONDITIONAL`, `ingestionAllowed: false`)**: Archive DLI `1882` Thibaut scans (`344899`, `486806`, `541601`) contain `0` Latin characters (Sanskrit-only), while Sukthankar (`1931`) and Gajendragadkar (`1934`) fall after `1928`. `en` spans are omitted (`0`) for `arthasangraha`.
4. **Sarvadarśanasaṅgraha Chapters (`1–15` of `16`)**: Cowell & Gough (`1882`) translated Chapters `1–15` (`Cārvāka` through `Pātañjala`, yielding `1,234` aligned `en` spans); Chapter `16` (*Śāṅkara-darśana*) was omitted in the `1882` edition.
5. **Hindi (`hi`) & Telugu (`te`) Translation Policy (`hi = 0`, `te = 0`)**:
   - `0` Hindi or Telugu prose translations were imported, while `100%` of passages provide clean `teluguScript` (Sanskrit in Telugu script) and IAST.
   - Blocked under `excluded-darshanas-ocr-policy`:
     - **Telugu**: `te.wikisource.org/సర్వదర్శన సంగ్రహం` is Sanskrit mūla written in Telugu script (`సర్వదర్శన సంగ్రహం - తెలుగు అనువాదం` redirects back to it), and Archive DLI `1908`/`1922` Telugu scans suffer severe OCR corruption.
     - **Hindi**: `hi.wikisource.org` holds only a single narrative essay (`वैशेषिक दर्शन`, Ganganatha Jha `1921`), and pre-1929 Archive/IGNCA Hindi scans (`wg961`, `wg166`, `b30094653`, `428362`, `540234`, `343160`) suffer heavy Devanagari OCR corruption.

---

## 2. Canonical Treatises & Staged Batch Summary (`11` Treatises)

### 2.1 Sanskrit Canon (`sa`) — `sanskrit-wikisource-darshanas` (`CC-BY-SA-4.0`, `ingestionAllowed: true`)

| # | Treatise (`slug`) | School / Tier | Sanskrit Wikisource Root | Batch Code | Sections | Chapters | Passages | EN Spans |
|---|---|---|---|---|---:|---:|---:|---:|
| 1 | **Nyaya Sutras** (`nyaya-sutras`) | Nyaya / Core Sutra | `न्यायसूत्राणि` | `DRS-NYS-A723` | 5 | 10 | 530 | 530 |
| 2 | **Vaisheshika Sutras** (`vaisheshika-sutras`) | Vaisheshika / Core Sutra | `वैशेषिकसूत्रम्` | `DRS-VSS-2289` | 10 | 20 | 369 | 369 |
| 3 | **Sankhya Sutras (Samkhyapravacana)** (`sankhya-sutras`) | Sankhya / Core Sutra | `सांख्यदर्शनम्` | `DRS-SNS-7AF9` | 0 | 6 | 534 | 534 |
| 4 | **Sankhya Karika** (`sankhya-karika`) | Sankhya / Core Classical Karika | `सांख्यकारिका` | `DRS-SNK-89E0` | 0 | 1 | 72 | 72 |
| 5 | **Yoga Sutras of Patanjali** (`yoga-sutras`) | Yoga / Core Sutra | `योगसूत्रम्` | `DRS-PYS-85F3` | 0 | 4 | 195 | 195 |
| 6 | **Purva Mimamsa Sutras** (`purva-mimamsa-sutras`) | Purva Mimamsa / Core Sutra | `मीमांसासूत्राणि` | `DRS-PMS-D7CF` | 12 | 60 | 2,723 | 2,723 |
| 7 | **Brahma Sutras (Vedanta Sutras)** (`brahma-sutras`) | Vedanta (Uttara Mimamsa) / Core Sutra | `वेदान्तदर्शनम्` | `DRS-BRS-813A` | 4 | 16 | 556 | 556 |
| 8 | **Tarkasangraha** (`tarkasangraha`) | Nyaya-Vaisheshika / Classical Primer | `तर्कसंग्रहः` | `DRS-TKS-9635` | 0 | 1 | 63 | 63 |
| 9 | **Arthasangraha** (`arthasangraha`) | Purva Mimamsa / Classical Primer | `अर्थसंग्रहः` | `DRS-ARS-2CFF` | 0 | 5 | 191 | 0 |
| 10 | **Vedantasara** (`vedantasara`) | Vedanta (Advaita) / Classical Primer | `वेदान्तसारः` | `DRS-VDS-BEA1` | 0 | 1 | 241 | 241 |
| 11 | **Sarvadarshanasamgraha** (`sarvadarsana-samgraha`) | All Darshanas / Classical Compendium | `सर्वदर्शनसंग्रहः` | `DRS-SDS-AF4B` | 0 | 16 | 1,546 | 1,234 |
| **Total** | **11 Treatises** | **6 Orthodox Schools + Primers + Compendium** | **`sa.wikisource.org`** | **11 Batches (`REVIEW_SUBMITTED`)** | **31** | **140** | **7,020** | **6,517** |

### 2.2 Verified Pre-1929 Public Domain English Editions (`en`, `CC-PD-Mark`)

| `sourceKey` | Covered Treatise | Translator & Edition | Archive.org / Wikisource Identifier | Staged EN Spans |
|---|---|---|---|---:|
| `vidyabhusana-1913-nyaya-en` | *Nyaya Sutras* (`10/10` Ahnikas) | Satis Chandra Vidyabhusana (`1913`, SBH Vol. VIII) | `TheNyayaSutrasOfGotama` | `530` |
| `sinha-1923-vaisheshika-en` | *Vaisheshika Sutras* (`20/20` Ahnikas) | Nandalal Sinha (`1923`, SBH Vol. VI) | `thevaiasesikasut00kanauoft` | `369` |
| `ballantyne-1885-sankhya-en` | *Sankhya Sutras* (`6/6` Adhyayas) | James R. Ballantyne (`1885`, Trubner Oriental Series) | `sankhyaaphorisms032069mbp` | `534` |
| `sinha-1915-sankhya-en` | *Sankhya Karika* (`72/72` Karikas) | Nandalal Sinha (`1915`, SBH Vol. XI) | `thesamkhyaphilos00sinhuoft` | `72` |
| `johnston-1912-yogasutras-en` | *Yoga Sutras of Patanjali* (`4/4` Padas) | Charles Johnston (`1912`) | `en.wikisource.org/Yoga Sutras/Book I..IV` | `195` |
| `sandal-1923-mimamsa-en` | *Purva Mimamsa Sutras* (`60/60` Padas) | Mohan Lal Sandal (`1923–1925`, SBH Vol. XXVII) | `mimamsasutra00jaimuoft` | `2,723` |
| `thibaut-1890-brahmasutras-en` | *Brahma Sutras* (`16/16` Padas) | George Thibaut (`1890–1896`, SBE Vols. 34 & 38) | `vedntasutrastr01bdar`, `vedntasutrastr02bdar` | `556` |
| `ballantyne-1876-tarkasangraha-en` | *Tarkasangraha* (`1/1` chapter) | James R. Ballantyne (`1876`) | `tarkasangrahaofa00annaiala` | `63` |
| `jacob-1888-vedantasara-en` | *Vedantasara* (`1/1` chapter) | Major G. A. Jacob (`1888`, Trubner Oriental Series) | `amanualofhindu00jacouoft` | `241` |
| `cowell-1882-sarvadarsana-en` | *Sarvadarshanasamgraha* (`15/16` chapters) | E. B. Cowell & A. E. Gough (`1882`, Trubner Oriental Series) | `thesarvadarsanas00madhuoft` | `1,234` |
| **Total** | **10 Treatises (`en`), `arthasangraha` (`0`)** | **Pre-1929 Public Domain (`<= 1928`)** | **10 Archive Books + 4 Wikisource Padas** | **`6,517`** |
