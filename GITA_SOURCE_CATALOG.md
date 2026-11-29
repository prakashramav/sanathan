# BHAGAVAD GITA SOURCE CATALOG (`GITA_SOURCE_CATALOG.md`)

**Phase**: Phase 2 — Bhagavad Gita Data Acquisition & Ingestion Planning  
**Date**: November 27, 2026  
**Corpus Target**: Complete 18 Chapters (700 Canonical Verses + Explicit 701-Verse Alternative Mapping)  
**Policy**: Zero fabricated content, strict source separation, pre-ingestion legal/license gating

---

## 1. Existing Repository & Corpus Baseline (Verified)

Inspection of the existing SANATANA DHARMA codebase and live MongoDB database (`localhost:27017/sanatana_dharma`) shows:
- **Existing Seed File**: `data/scriptures/bhagavad-gita-core.json` + `backend/scripts/seedDataFunc.js`
- **Populated Bhagavad Gita Passages**: **10 / 700** (`BG 1.1`, `BG 1.2`, `BG 1.47`, `BG 2.11`, `BG 2.20`, `BG 2.47`, `BG 2.48`, `BG 2.71`, `BG 4.7`, `BG 4.8`), all preserving original Devanagari, IAST, Telugu script, and `en`/`te`/`hi` translations.
- **Database Schema & Seeding Discrepancies Found**:
  1. `seedDataFunc.js` creates 18 `Chapter` metadata documents (`totalPassages: 700`), yet assigns `passageCount: 35` to Chapter 13 (summing to **701** across chapters instead of **700**). Live `localhost/sanatana_dharma` currently contains only 3 `Chapter` documents (Chapters 1, 2, 4).
  2. Live `localhost/sanatana_dharma` lacks `sourceCitation` on 8/10 Gita passages and lacks `copyrightStatus`/`spdxLicenseId` on older pre-refactor `Translation` records, while `bhagavad-gita-core.json` omits per-translation publication years/copyright metadata and mixes 20th-century copyrighted works with a `1945 PUBLIC_DOMAIN` edition stamp.

---

## 2. Evaluated Source Catalog

### Source 1: Sanskrit Wikisource — श्रीमद्भगवद्गीता
- **Source Slug**: `sanskrit-wikisource-gita`
- **Source Title**: *श्रीमद्भगवद्गीता (Bhagavad Gītā — Sanskrit Wikisource)*
- **Source URL**: `https://sa.wikisource.org/wiki/भगवद्गीता`
- **Printed Base Edition Cited**: Varies by page/chapter; commonly based on standard traditional Vulgate / Gita Press or Nirnaya Sagar text editions (requires chapter-by-chapter verification against proofread Wikimedia scan index when available).
- **Editor / Maintainer**: Wikimedia Sanskrit Wikisource Community Contributors
- **Publisher**: Wikimedia Foundation
- **Publication Year / Source Revision**: Continuous wiki revisions (must capture exact `oldid` / revision timestamp at extraction time)
- **Supported Layers**: Sanskrit Devanagari (full 18 chapters); chapter segmentation & speaker lines. Does not supply verified Telugu/Hindi/English translations on `sa.wikisource.org` (sister subdomains `te.wikisource.org`, `hi.wikisource.org`, `en.wikisource.org` host separate works requiring individual public-domain verification).
- **License**: **CC BY-SA 4.0** (Wikimedia text & editorial formatting; underlying classical Sanskrit text is ancient public domain).
- **Conditions & Risks**:
  - Crowd-edited pages may contain orthographic typos, danda inconsistencies, or mixed recensions unless tied to proofread `Page:` scans.
  - Requires **attribution** and **Share-Alike (`CC BY-SA 4.0`)** propagation on any adapted digital file/markup derived from Wikisource unless independently re-transcribed directly from a verified public-domain printed edition.
- **Recommended Disposition**: **APPROVED WITH CONDITIONS (Project Owner Sign-Off 2026-11-27)** — Approved for Sanskrit Devanagari Ch. 1–18 ingestion into `IN_REVIEW` with pinned per-chapter `revid` (`oldid`) provenance, `CC BY-SA 4.0` attribution, and Share-Alike (`shareAlikeRequired: true`) tracking.

---

### Source 2: GRETIL — Göttingen Register of Electronic Texts in Indian Languages
- **Source Slug**: `gretil-bori-gita`
- **Source Title**: *Bhagavadgītā (Muneo Tokunaga / John Smith Electronic Text based on BORI Critical Edition)*
- **Source URL**: `https://gretil.sub.uni-goettingen.de/` (Mahabharata / Bhagavadgita GRETIL archive)
- **Printed Base Edition**: Bhandarkar Oriental Research Institute (BORI) Critical Edition of the Mahābhārata (Bhīṣmaparva, S. K. Belvalkar, Poona)
- **Editor**: V. S. Sukthankar / S. K. Belvalkar (printed BORI critical text)
- **Publisher**: Bhandarkar Oriental Research Institute (print); Georg-August-Universität Göttingen (GRETIL host)
- **Digital Transcriber**: Muneo Tokunaga (original electronic input), revised by John Smith
- **Source Format**: Plain text (`IAST` / Harvard-Kyoto ASCII) with explicit header notice
- **License / Reuse Notice**: Explicitly states **"THIS GRETIL TEXT FILE IS FOR REFERENCE PURPOSES ONLY!"**, **"ANY COMMERCIAL USE IS EXPLICITLY EXCLUDED"**, and **"COPYRIGHT AND TERMS OF USAGE AS FOR SOURCE FILE"**.
- **Conditions & Risks**:
  - Even though the ancient Sanskrit epic is public domain, the specific electronic file, critical apparatus alignment, and input revision on GRETIL explicitly disallow automatic republication and all commercial use.
- **Recommended Disposition**: **REJECTED FOR AUTOMATED INGESTION / REPUBLISHING** (Permitted strictly for internal human scholarly cross-checking and verse-count validation in accordance with reference-only terms; source registry must enforce `ingestionAllowed: false`).

---

### Source 3: Heritage IIT Kanpur — Gita Supersite (`gitasupersite.iitk.ac.in`)
- **Source Slug**: `iitk-gitasupersite`
- **Source Title**: *Srimad Bhagavadgita Supersite (IIT Kanpur Digital Heritage Archive)*
- **Source URL**: `https://gitasupersite.iitk.ac.in/`
- **Printed Editions / Commentaries Aggregated**: Multiple root editions, traditional Sanskrit commentaries (Shankara, Ramanuja, Madhva, Sridhara, Anandagiri, Nilakantha, etc.), plus 20th-century Hindi and English translations (e.g., Swami Chinmayananda, Swami Ramsukhdas, Swami Sivananda, Gambhirananda, Tejomayananda, etc.).
- **Publisher**: Indian Institute of Technology Kanpur (HSS Grantha / Heritage initiative)
- **License**: **HCAL-1.0 (Heritage Content Licence)** on the Supersite portal/API, plus underlying third-party copyrights held by individual translation/commentary publishers (e.g., Chinmaya Mission, Gita Press, Advaita Ashrama).
- **Conditions & Risks**:
  - Custom institutional licence (`HCAL-1.0`) terms, rate/scraping constraints, and API redistribution clauses require formal institutional review.
  - Most embedded modern Hindi/English translations are still under active publisher copyright and **must not** be scraped or ingested automatically.
- **Recommended Disposition**: **HELD / BLOCKED PENDING WRITTEN PERMISSION & HCAL-1.0 CLEARANCE** (`ingestionAllowed: false` until formal institutional API agreement and individual publisher permissions are uploaded to `permissionDocument`).

---

### Source 4: Sanskrit Documents (`sanskritdocuments.org`)
- **Source Slug**: `sanskrit-documents-gita`
- **Source Title**: *śrīmadbhagavadgītā (ITX / Devanagari / PDF Volunteer Compilations)*
- **Source URL**: `https://sanskritdocuments.org/`
- **Digital Transcribers**: SanskritDocuments Volunteer Contributors (proofread community transcriptions)
- **License / Terms of Use**: Permitted for **personal, educational, and academic research**; explicitly **prohibits commercial use, promotional reposting, or redistribution without explicit permission**.
- **Conditions & Risks**:
  - SANATANA DHARMA includes commercial subscription tiers (`Jigyasu Monthly Pro`, `Acharya Annual Pro`). Using non-commercial-restricted transcriptions on a commercial platform without explicit permission violates their terms.
- **Recommended Disposition**: **BLOCKED UNLESS EXPLICIT WRITTEN PERMISSION SECURED** (`commercialUseAllowed: false`, `ingestionAllowed: false` unless maintainers grant written redistribution permission stored in `SourceRegistry.permissionDocument`).

---

### Source 5: Authorized Public-Domain Printed Editions (Controlled Digitization / Verification)
To cleanly power both open study and subscription tiers without copyright ambiguity, verified historical editions clearly in the Public Domain should be preferred, recorded **separately** for Sanskrit text vs. each translation:

| Edition / Work | Author / Editor / Translator | Publisher & Original Pub. Year | Language / Script | Legal Basis & Audit Notes | Recommended Disposition |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Swami Swarupananda — *Srimad-Bhagavad-Gita*** | Swami Swarupananda (1871–1906) | Advaita Ashrama, Mayavati (`1909` 1st ed.; verified `1916` 2nd ed. scan on Archive.org) | English + Devanagari root | Translator died 1906; 1909/1916 publications are pre-1929 US PD & >60 yrs post-mortem under Indian law (`1906 + 60 = 1966`). **Requires verification of exact public-domain scan vs. later revised Advaita Ashrama reprints.** | **RECOMMENDED AUTHORIZED CANDIDATE** (English + 700-verse structure cross-check) |
| **Kashinath Trimbak Telang — *The Bhagavadgîtâ*** (SBE Vol. 8) | K. T. Telang (1850–1893) | Clarendon Press / Oxford (`1882`, Sacred Books of the East Vol. 8) | English prose | Author died 1893; published 1882. Unambiguously `PUBLIC_DOMAIN` worldwide (`CC-PD-Mark`). | **APPROVED AUTHORIZED CANDIDATE** (English scholarly prose) |
| **Edwin Arnold — *The Song Celestial*** | Sir Edwin Arnold (1832–1904) | Trübner & Co., London (`1885`) | English verse | Author died 1904; published 1885. Unambiguously `PUBLIC_DOMAIN`. Useful as secondary poetic translation, not primary literal study translation. | **APPROVED SECONDARY CANDIDATE** |
| **Annie Besant & Bhagavan Das — *The Bhagavad Gita*** | Annie Besant (1847–1933) & Bhagavan Das (1869–1958) | Theosophical Publishing House (`1905` / `1926`) | Sanskrit + English | Check author death (`1958 + 60 = 2018` India; verify 1905/1926 editions pre-1929 US PD vs later revisions). | **VERIFY SPECIFIC EDITION SCAN** |
| **Sanskrit Text from Verified Pre-1929 Scan (e.g. Anandashrama / Nirnaya Sagar / 1909 Swarupananda / Śāṅkarabhāṣya text)** | Classical Vulgate / Advaita Ashrama 1909 / Anandashrama Press (`1896–1915`) | Anandashrama Press / Nirnaya Sagar Press / Advaita Ashrama | Sanskrit Devanagari | Clean 700-verse Devanagari base scan verified in Public Domain; IAST and Telugu-script Sanskrit deterministically transliterated from verified Unicode NFC Devanagari & scholar-reviewed! | **RECOMMENDED BASE SANSKRIT TEXT** (with scan SHA-256 & page citations) |
| **Taduri Lakshminarasimha Rayakavi — *Andhra Bhagavadgita (ఆంధ్ర భగవద్గీత)*** (`1911`) | T. L. Rayakavi (1856–1936) | 1911 Print (`ఆంధ్ర భగవద్గీత.djvu` on `te.wikisource.org`) | Telugu (`te`) | Author died 1936 (`>60 yrs` India PD) & 1911 pub. (`CC-PD-Mark`); proofread Unicode covering all 700 shlokas | **APPROVED AUTHORIZED SOURCE** |
| **Lakshman Narayan Garde — *Saral Geeta (सरल गीता)*** (`1912`) | L. N. Garde (1889–1960) | Hindi Granth-Prakashak Samiti, Kashi (`1912`, Archive.org `in.ernet.dli.2015.404397`) | Hindi (`hi`) | Author died 1960 (`>60 yrs` India PD since 2021) & 1912 pub. (`CC-PD-Mark`); DjVu OCR layer requires proofread in `IN_REVIEW` | **APPROVED OCR DRAFT SOURCE** |
| **Classical Sanskrit Tika (`श्रीधरस्वामिव्याख्या` / `नीलकण्ठ` / `रामानुज` / `शङ्कर`)** | Traditional Acharyas via `sa.wikisource.org` | Sanskrit Wikisource (`CC BY-SA 4.0`, pinned `revid`s) | Sanskrit Tika (`sa`) | Classical commentary preserved under `CC BY-SA 4.0` attribution (`684/700` verses covered on Wikisource) | **APPROVED AUTHORIZED SOURCE** |
| **Dr. S. Radhakrishnan — *The Bhagavadgita*** (`1948`) | Dr. S. Radhakrishnan (1888–1975) | George Allen & Unwin (`1948`) | English | **IN COPYRIGHT in India until 2036** (`1975 + 60`). Previously mistagged `CC-PD-Mark` in seed JSON! | **HOLD / DO NOT EXPAND** (flag existing seeded excerpts for replacement or publisher license) |
| **Gita Press Gorakhpur Hindi (*Sadhaka Sanjeevani* / *Tattvavivechani*) & Telugu** | Swami Ramsukhdas (1904–2005), Jayadayal Goyandka (1885–1965), Gita Press Editorial | Gita Press, Gorakhpur | Hindi / Telugu | Works by Goyandka (d. 1965 -> expires 2026 in India?) & Ramsukhdas (d. 2005 -> protected until 2066 in India!), plus Gita Press publisher policies require written permission. | **BLOCKED PENDING PERMISSION / REPLACE WITH OPEN/PD SOURCE** |

---

### Source 6: Independently Commissioned Translations & Deterministic Transliteration
- **Source Slug**: `sanatana-commissioned-translations`
- **Scope Required to Achieve Clean 100% Telugu & Hindi & Modern Literal Coverage**:
  - **Telugu Translation (`te`)**: Most clean 20th-century Telugu Gita translations (e.g., Gita Press Telugu, Ramakrishna Math Telugu, modern commentary authors) remain copyrighted or unverified. Two compliant paths:
    1. Digitize a verified Public Domain Telugu translation whose translator died >60 years ago (e.g., pre-1960 Andhra/Madras printed public-domain edition verified on Internet Archive / DLI with scanned proof pages), **OR**
    2. Commission/license an original scholarly Telugu translation (and Hindi translation) under explicit written contributor agreement (`CC BY 4.0`, `CC0 1.0`, or `PERMISSION_GRANTED` for SANATANA DHARMA commercial + non-commercial distribution).
  - **Hindi Translation (`hi`)**: Same requirement — audit a verified public-domain Hindi edition (pre-1960 death + pre-1930 publication verified, e.g., early pre-1929 Khadi Boli public domain edition) OR commission an independently licensed Hindi translation.
  - **Telugu-Script Sanskrit (`Passage.teluguScript`) & IAST (`Passage.transliteration`)**:
    - Because IAST and Telugu-script Sanskrit are direct phonetic script representations (*lipi* conversions) of the verified Sanskrit Devanagari source text (`Passage.sanskritText`) rather than creative translations, generating initial drafts from verified Devanagari via rule-based Akshara/Unicode transliteration (preserving *halanta*, *anusvara*, *visarga*, *avagraha*, and *danda* punctuation) and submitting every verse to **human Sanskrit-Telugu scholar review (`IN_REVIEW` -> `APPROVED`)** provides clean, copyright-unencumbered IAST and Telugu-script Sanskrit across all 700 verses!

---

## 3. Approved Phase 2 Acquisition Decisions (Project Owner Sign-Off 2026-11-27)

1. **Chapter 1 Controlled Pilot**: Hold the staged Chapter 1 Pilot (`47` verses in `IN_REVIEW`) untouched for human inspection and editorial approval in `/admin` / `/admin/ingestion` rather than auto-publishing.
2. **Base Sanskrit Text (Chapters 2–18)**: **APPROVED** — Use **Sanskrit Wikisource (`sanskrit-wikisource-gita`, `CC BY-SA 4.0`)** with pinned chapter `revid` (`oldid`) provenance and `shareAlikeRequired: true`, computing normalized NFC Devanagari plus deterministic IAST and Telugu-script Sanskrit drafts staged in `IN_REVIEW`.
3. **English Translation (Chapters 2–18 + Copyright Replacement)**: **APPROVED** — Use **Swami Swarupananda (`1909/1916`, `CC-PD-Mark` Public Domain)** across Chapters 2–18 in `IN_REVIEW`, and stage clean `CC-PD-Mark` replacements in `IN_REVIEW` for the 4 seeded copyrighted Dr. S. Radhakrishnan (`1948`) snippets (`BG 1.1`, `1.47`, `2.48`, `4.7`).
4. **Hindi & Telugu Translations**: **HELD** — Do not bulk-import copyrighted Gita Press editions or machine translations (`isMachineGenerated: true` remains blocked from publication); hold `hi`/`te` prose until licensed or verified public-domain prose sources are supplied.
