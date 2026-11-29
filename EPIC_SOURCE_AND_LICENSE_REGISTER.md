# EPIC SOURCE CATALOG & LICENSE REGISTER
## Valmiki Ramayana (`valmiki-ramayana`) & Vyasa Mahabharata (`vyasa-mahabharata`)

**Audit Date**: November 29, 2026  
**Scope**: Legal, technical, and textual verification across Sanskrit (`sa`), English (`en`), Telugu (`te`), and Hindi (`hi`) sources prior to multi-epic schema migration and controlled ingestion pilots.  
**Core Governance Rule**: Never auto-publish; never republish GRETIL, Sanskrit Documents, IIT Kanpur Heritage, Gita Press, or unverified post-1928 copyrights; never mask OCR errors or missing translations with synthetic content.

---

## 1. Source Registry Matrix

### 1.1 Sanskrit Base Texts (`sa`)

| Source Key | Scripture | Source URL / Archive ID | License / Legal Basis | Coverage & Quality | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sanskrit-wikisource-valmiki-ramayana` | Valmiki Ramayana | `https://sa.wikisource.org/wiki/वाल्मीकिरामायणम्` | `CC-BY-SA-4.0` (commercial allowed with attribution & Share-Alike; audio provenance links open Dyuganga project) | All 7 Kandas (`Bala 81`, `Ayodhya 123`, `Aranya 79`, `Kishkindha 71`, `Sundara 72`, `Yuddha 132`, `Uttara 114` pages; ~645+ Sargas cleanly parsed Devanagari Unicode) | **APPROVED** (IN_REVIEW pilot first) |
| `sanskrit-wikisource-mahabharata` | Vyasa Mahabharata | `https://sa.wikisource.org/wiki/महाभारतम्` | `CC-BY-SA-4.0` (Chitrashala/Nilakantha traditional Vulgate Devanagari with Tippana notes; non-GRETIL) | All 18 Parvas indexed (~2,350 pages across Adi through Svargarohana; mixed table/`<poem>` layouts per Parva) | **APPROVED** (IN_REVIEW pilot first) |
| `gretil-bori-epics` | Ramayana & Mahabharata (BORI) | `https://gretil.sub.uni-goettingen.de/` | GRETIL reference-only restriction; commercial redistribution explicitly excluded | Complete BORI Roman/Devanagari | **REJECTED** |
| `iitk-valmiki-ramayana` | Valmiki Ramayana | `https://www.valmiki.iitk.ac.in/` | IIT Kanpur Heritage institutional/non-commercial portal terms without written API redistribution clearance | 6 Kandas + Telugu/English | **REJECTED** (`CONDITIONAL`) |
| `sanskrit-documents-epics` | Ramayana & Mahabharata | `https://sanskritdocuments.org/` | Commercial redistribution prohibited without permission | Devanagari / ITX | **REJECTED** |

---

### 1.2 English Translations (`en`)

| Source Key | Scripture | Translator / Edition | Source / Archive ID | License | Coverage & Quality | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `dutt-1891-valmiki-ramayana-en` | Valmiki Ramayana | Manmatha Nath Dutt (1891–1894, Calcutta) | Archive.org (`in.ernet.dli.2015.217228` etc.) | `CC-PD-Mark` (pre-1929 US & India PD) | All 7 Kandas complete English prose (`SECTION I` per Sarga; requires pre-1900 OCR cleanup in `IN_REVIEW`) | **APPROVED** (IN_REVIEW) |
| `griffith-1870-valmiki-ramayana-en` | Valmiki Ramayana | Ralph T. H. Griffith (1870–1874 / 1895; d. 1906) | `https://en.wikisource.org/wiki/The_Ramayana` | `CC-PD-Mark` (pre-1929 US & >100y post-mortem PD) | Proofread Wikisource English verse (`Books I–VI`, 276 pages; omits Book VII Uttara Kanda) | **APPROVED** (IN_REVIEW) |
| `ganguli-1883-mahabharata-en` | Vyasa Mahabharata | Kisari Mohan Ganguli (1883–1896; d. 1908) | `https://en.wikisource.org/wiki/The_Mahabharat` / `archive.org/details/mahatxt_202008` (`mahatxt.zip`) | `CC-PD-Mark` (pre-1929 US & India PD) | All 18 Parvas complete English prose (`maha01.txt`–`maha18.txt`, ~2,100+ KMG sections; clean Sacred-Texts/DP plain text) | **APPROVED** (IN_REVIEW) |

---

### 1.3 Telugu Sources (`te`) — Strict Copyright & Quality Findings

| Source Key | Scripture | Edition / Origin | Legal & Quality Findings | Status |
| :--- | :--- | :--- | :--- | :--- |
| `te-wikisource-gitapress-ramayana` | Valmiki Ramayana | `https://te.wikisource.org/wiki/వాల్మీకి_రామాయణము` | Source section explicitly cites IIT Kanpur (`valmiki.iitk.ac.in`) and **Gita Press (2019)** for Bala Kanda Telugu translation | **REJECTED** |
| `te-wikisource-sansdocs-mahabharata` | Vyasa Mahabharata | `https://te.wikisource.org/wiki/వ్యాస_మహాభారతము` | Mirrors `sanskritdocuments.org` BORI electronic text rendered in Telugu script (`te` script, NOT Telugu translation) | **REJECTED** |
| `te-subbarao-andhra-valmiki` | Valmiki Ramayana | Vavilakolanu Subba Rao (`1863–1939`, *Andhra Valmiki Ramayanamu Mandaram*), Archive.org `01.balakandam1` | Legal India PD (`1939 + 60 = 2000`; check post-1929 US print year if needed), but 2015 DLI Telugu OCR contains heavy glyph corruption (`ు పము`) and follows *padya-mandaram* prose commentary format | **CONDITIONAL** (Manual Telugu proofread / clean Unicode transcription required before publish) |
| `te-gopinatha-1916-ramayana` | Valmiki Ramayana | Gopinatham Venkata Kavi (`1820–1892`; 1916 ed., `in.ernet.dli.2015.333123`) | Unambiguously global Public Domain (`1916`), but 1916 print is a Telugu transcreation *kavyam* whose DLI OCR layer contains heavy glyph noise | **CONDITIONAL** (Needs proofread Telugu text alignment) |
| `te-kavitraya-andhra-mahabharata` | Vyasa / Andhra Mahabharatam | Kavitraya (Nannaya 11th c., Tikkana 13th c., Errapragada 14th c.), `te.wikisource.org` (`ఆ భా ...`) / Archive `in.ernet.dli.2015.372900` (`1905`) / `tel_b_*` | **Important Catch**: Wikisource pages embed **Viswanatha Satyanarayana (d. 1976)** commentary; Archive `tel_b_*` scans contain corrupted Telugu OCR and Vavilla `1905–1915` encodes Kavitraya *Asvasam* poetry (not 1:1 Vyasa *Adhyaya* prose). Hold Telugu prose empty while serving 100% deterministic `teluguScript` Sanskrit | **CONDITIONAL** (Telugu prose held pending licensed/clean Sanskrit-aligned edition) |

---

### 1.4 Hindi Sources (`hi`) — Strict Copyright & OCR Findings

| Source Key | Scripture | Translator / Edition | Source / Archive ID | License & OCR Audit | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `gitapress-epics-hindi-telugu` | Ramayana & Mahabharata | Gita Press Gorakhpur (Chaturvedi / Ramnarayan Datta Shastri Pandeya) | Gita Press print / scans | Active Indian/US copyrights (**REJECTED**) | **REJECTED** |
| `shastri-1926-valmiki-ramayana-hi` | Valmiki Ramayana | Pt. Chandra Shekhara Shastri (Sasta Sahitya Pustakamala, Benares, **1926**) | `archive.org/details/bqWd_srimad-valmiki-ramayana-bala-kanda-with-hindi-trans.-by-pt.-chandra-shekara-shas` | Explicitly marked `CC0 1.0` (`1926` pre-1929 US PD; check India author death year for commercial export). Bala Kanda Devanagari OCR preserves verse numbers (`॥ ६७ ॥`) with moderate OCR noise | **APPROVED** (OCR-flagged `IN_REVIEW` pilot) |
| `mishra-1903-valmiki-ramayana-hi` | Valmiki Ramayana (All 7 Kandas) | Pt. Jwala Prasad Mishra (`d. 1916`, *Piyushadhara Bhasha Tika*, **1903**) | `archive.org/details/nasv-valmiki-ramayana-by-valmiki-bhasha-tika-jwala-pras` (Khemraj Shrikrishnadas, Mumbai) | Marked `CC0 1.0`, published 1903, author d. 1916 (>100y Indian & US PD). Complete Sanskrit + verse-numbered Hindi across all 7 Kandas (`4.95 MB`, `41,868` `॥N॥` tags) | **APPROVED** (OCR-flagged `IN_REVIEW` all-Kanda Hindi) |
| `dharma-1927-dp-sharma-ramayana-hi` | Valmiki Ramayana | Chaturvedi Dwarka Prasad Sharma (Ramnarayan Lal, Allahabad, **1927**, Vols 1–10) | `archive.org/details/shrimad-valmiki-ramayan-skt-hindi-dp-sharma-vol-01-bala-kanda-1927` | Published **1927** (US pre-1929 PD; author death year unverified under India Sec. 22 life+60 rule). Cleaner OCR than 1926 across all 10 volumes | **CONDITIONAL** (India post-mortem verification / review before commercial release) |
| `gangaprasad-1910-mahabharata-drona-hi` | Vyasa Mahabharata | Pt. Ganga Prasad Shastri (1910 Drona) | Archive.org `in.ernet.dli.2015.345466` (Drona **1910**, `2.48 MB`, verse-numbered `॥N॥`), `lopy-mahabharata-udyogaparva...` | Pre-1929 volumes (`1909`, `1910`) are US PD with legible Devanagari OCR; later 1935/1941 volumes excluded pending author death date verification | **APPROVED** (Pre-1929 Drona 1910 OCR-flagged `IN_REVIEW`) |
| `naval-kishore-1926-mahabharata-hi` | Vyasa Mahabharata | Munshi Naval Kishore Press / Pt. Kalicharan Gaur / Kunjavihari Lalji / Kesari Das Seth (**1852–1927**) | Archive.org `MahabharatHindiBhishmaParva1926NavalKishorePress`, `ytuG` (Bhishma `1926`), `in.ernet.dli.2015.483388` / `343753` (Adi `1912`/`1922`), `483387` (Sabha `1922`), `gScH` (Van `1927`), `MahabharatKarnaParvaNavalKishorePress` / `483389` (Karna `1913`), `343769` (Shalya `1889`), `321960` / `545957` (Shanti `1912`), `540886` (Ashvamedha `1852`), `483386` (Ashramavasika–Svargarohana `1889`) | `CC0-1.0` / pre-1929 Public Domain Lucknow & Lahore imprints with legible Hindi OCR layers | **APPROVED** (OCR-flagged `IN_REVIEW` drafts) |
| `sharma-1913-mahabharata-hi` | Vyasa Mahabharata (Virata & Udyoga) | Pt. Ramswarup Sharma (Moradabad Sanatanadharma Pataka, **1913–1928**) | Archive.org `in.ernet.dli.2015.400095` (Virata **1913**, `1.71 MB`), `in.ernet.dli.2015.540928` (Udyoga **1928**, `5.44 MB`) | Pre-1929 Public Domain prints with verse-numbered `॥N॥` Devanagari OCR | **APPROVED** (OCR-flagged `IN_REVIEW` drafts) |
| `malviya-1924-mahabharata-hi` | Vyasa Mahabharata (Sauptika & Stri) | Pt. Mahavir Prasad Malviya Vaidya "Veer" (**1924**) | Archive.org `in.ernet.dli.2015.483052` (*Hindi Mahabharat*, **1924**, `2.95 MB`) | Pre-1929 Public Domain Hindi prose digest with legible Sauptika & Stri Parva sections | **APPROVED** (OCR-flagged `IN_REVIEW` drafts) |

---

## 2. Canonical Identifier & Hierarchy Extension Design

To support multi-Kanda and multi-Parva Itihasas cleanly alongside flat chapter scriptures (`BG.CC.VVV`):

| Scripture | `slug` | `structuralType` | Level 1 (`Section`) | Level 2 (`Chapter`) | Level 3 (`Passage`) | Canonical ID Format |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bhagavad Gita** | `bhagavad-gita` | `ChapterVerse` | — | Adhyaya (`1–18`) | Shloka | `BG.CC.VVV` (`BG.02.047`) |
| **Valmiki Ramayana** | `valmiki-ramayana` | `KandaSargaShloka` | Kanda (`1–7`) | Sarga (`localChapterNumber`, unique global `chapterNumber`) | Shloka | `VR.KK.SSS.VVV` (`VR.01.001.001`) |
| **Vyasa Mahabharata** | `vyasa-mahabharata` | `KandaSargaShloka` / `ParvaAdhyayaShloka` (`Custom`) | Parva (`1–18`) | Adhyaya (`localChapterNumber`, unique global `chapterNumber`) | Shloka | `MB.PP.AAA.VVV` (`MB.01.001.001`) |

### Non-OOM Reader Requirement
- Previously `ChapterReaderPage` fetched `GET /api/v1/scriptures/:slug/full` (entire scripture JSON) to display a single chapter.
- Updated `ChapterReaderPage` fetches:
  1. `GET /api/v1/scriptures/:slug` -> lightweight metadata, `sections` (7 Kandas / 18 Parvas), and `chapters` headers (no verse payloads), plus
  2. `GET /api/v1/passages/chapter/:chapterId` -> only that single Sarga or Adhyaya's verses and multilingual translations.
- This keeps API responses <200 KB per chapter even when all ~24,000 Ramayana or ~85,000 Mahabharata verses are loaded.
