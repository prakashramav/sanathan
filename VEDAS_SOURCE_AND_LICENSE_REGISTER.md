# VEDAS SOURCE CATALOG & LICENSE REGISTER
## Complete Four Vedas Canon (Rigveda, Yajurveda [Shukla & Krishna], Samaveda, Atharvaveda)

**Audit Date**: November 29, 2026  
**Scope**: Provenance, strict Pre-1929 worldwide Public Domain / open-license clearance, and multi-script readiness across **all Four Vedas** (`Rigveda Samhita`, `Yajurveda Samhita [Shukla Vajasaneyi + Krishna Taittiriya]`, `Samaveda Samhita [Kauthuma]`, and `Atharvaveda Samhita [Shaunaka]`) in Sanskrit (`sa`), English (`en`), Hindi (`hi`), and Telugu (`te`).  
**Core Governance Rule**: Preserve existing live seeded `rigveda-samhita` sample (`RV 3.62.10` Gayatri Mantra, `PUBLISHED`); stage all Four Vedas strictly in `DRAFT` / `IN_REVIEW` (`REVIEW_SUBMITTED`) without auto-publishing; exclude active-copyright, unverified-death-date, or post-1929 (`1940` *Andhra Vedamulu*, `1981–1989` *Samula Srimadandhra Rigveda*, unverified *Jaidev Sharma*) sources while populating `100%` deterministic `transliteration` (IAST) and `Passage.teluguScript`.

---

## 1. Source Registry Matrix

### 1.1 Sanskrit Base Texts (`sa`)
| Source Key | Coverage | Source URL | License | Status |
| :--- | :--- | :--- | :--- | :--- |
| `sanskrit-wikisource-vedas` | All Four Vedas: **Rigveda** (`10` Mandalas, `1,028` Suktas), **Shukla Yajurveda Vajasaneyi** (`40` Adhyayas), **Krishna Yajurveda Taittiriya** (`7` Kandas, `44` Prapathakas), **Samaveda Kauthuma** (`Purvarchika + Uttararchika`), **Atharvaveda Shaunaka** (`20` Kandas, `773` Sukta divisions) | `https://sa.wikisource.org/wiki/वेदाः` | `CC-BY-SA-4.0` | **APPROVED** (`IN_REVIEW`) |

### 1.2 English Translations (`en`)
| Source Key | Translator & Year | Coverage & Archive / Wikisource Ref | License | Status |
| :--- | :--- | :--- | :--- | :--- |
| `griffith-1889-1899-vedas-en` | Ralph Thomas Hotchkin Griffith (`1826–1906`, **1889–1899**) | **Rigveda** (`en.wikisource.org/wiki/The_Hymns_of_the_Rigveda`, `1,028` human-proofread Suktas + `Page:` namespace), **Shukla Yajurveda** (`textswhiteyajur01grifgoog`, `1899`), **Samaveda** (`hymnsofsmaveda00grifiala`, `1907`), **Atharvaveda** (`hymnsatharvaved00unkngoog` + `in.ernet.dli.2015.214601`, `1895/1917`, all `20` Kandas) | `CC-PD-Mark` (d. `1906`, `>119y` p.m.a.) | **APPROVED** (`IN_REVIEW`) |
| `keith-1914-taittiriya-samhita-en` | Arthur Berriedale Keith (`1879–1944`, **1914**) | **Krishna Yajurveda Taittiriya Samhita** all `7` Kandas (`in.ernet.dli.2015.121099` Pt.1 & `2015.121100` Pt.2, Harvard Oriental Series `18–19`) | `CC-PD-Mark` (pre-1929 US & d. `1944`, `>80y` p.m.a.) | **APPROVED** (`IN_REVIEW`) |
| `whitney-1905-atharvaveda-en` | William Dwight Whitney (`1827–1894`, **1905**) | Registered reference edition (`en.wikisource.org/wiki/Atharva-Veda_Samhita`; Griffith `1895/1917` used for complete `20`-Kanda runtime coverage) | `CC-PD-Mark` | **APPROVED** (Reference) |

### 1.3 Hindi Translations (`hi` — Strict Pre-1929 Public Domain)
| Source Key | Translator & Year | Coverage & Source | Legal Status | Status |
| :--- | :--- | :--- | :--- | :--- |
| `dayananda-1870-1883-vedabhashya-hi` | Maharshi Dayananda Saraswati (`1824–1883`) | **Yajurveda** (all `40` Adhyayas: typed Unicode `sa.wikisource` for `291` mantras + `maharshikrit-yaju-bhashya-complete` `1883` DLI OCR) & **Rigveda Mandalas 1–7** (`sa.wikisource` typed Unicode Mandala 1 + `rishikrit-rigved-bhashya-comp` `1870` Archive OCR). Dayananda passed away in `1883` before completing Rigveda 8–10. | `CC-PD-Mark` (`d. 1883`, `143y` p.m.a.) | **APPROVED** (`IN_REVIEW`) |
| `kshemakaran-1916-atharvaveda-hi` | Pt. Kshemakaran Das Trivedi (b. `1848`; **1916–1919** scans) | **Atharvaveda** Kandas `7, 9, 10, 11, 19` (`in.ernet.dli.2015.345693`, `344203`, `344201`, `344199`, `344200`). Modern `1973/1977` reprints excluded. | `CC-PD-Mark` (pre-1929) | **APPROVED** (`IN_REVIEW`) |
| *(Excluded Hindi Items)* | Pt. Jaidev Sharma Vidyalankar (`1928–1930` / unverified death date, distinct from MDU scholar active `1986`); Shripad Damodar Satavalekar (`d. 1968`) | Unverified or post-1966 death date (`1968 + 60 = 2028`) | Excluded under strict global PD rule | **EXCLUDED** |

### 1.4 Telugu Sources (`te`)
| Source Key | Edition / Origin | Legal & Technical Audit Finding | Status |
| :--- | :--- | :--- | :--- |
| `te.wikisource.org` Veda Pages | `ఋగ్వేదము`, `శుక్ల యజుర్వేదము`, `సామవేదము` | Pages contain only **Sanskrit mantras written in Telugu script**, zero Telugu prose translation (`అగ్నిమ్ ఈళే పురోహితం...`) | **SCRIPT ONLY** (covered deterministically by `teluguScript`) |
| `te-mallayyasastri-andhravedamulu` | Bankupalle Mallayya Sastri (`1876–1947`), *Andhra Vedamulu* (`1940`, DLI `2015.328826`, `2015.328815`) | Published `1940` (post-1929 US URAA restoration window despite Indian PD since `2008`) and exhibits severe DLI Telugu OCR corruption; `te` prose held cleanly at `0` | **CONDITIONAL** (`ingestionAllowed: false`) |
| *Samula Srimadandhra Rigveda Samhita* | Venkata Narasimha Sastry (`1981–1989`) | Active Indian & US copyright | **REJECTED** |
| Deterministic `Passage.teluguScript` | All newly staged Four Vedas mantras (`SA + IAST + teluguScript`) | Deterministic phonetic Devanagari-to-Telugu conversion populated **100%** on every Vedic mantra | **POPULATED (`100%`)** |

---

## 2. Complete Four Vedas Staged Ingestion Breakdown

| Veda (`Slug`) | Governance State | Sections | Chapters / Units | Mantras (`SA` / `IAST` / `teluguScript`) | Verified `en` | Verified `hi` | `te` Prose | Staged Batches |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Rigveda Starter** (`rigveda-samhita` `Shakalya` Default) | `PUBLISHED` (preserved untouched) | `0` | `1` | `1` (`RV 3.62.10`) | `1` | `1` | `1` | `—` |
| **Rigveda Full Draft** (`rigveda-samhita` 10-Mandala Edition) | `DRAFT` / `IN_REVIEW` | `10` Mandalas | `1,028` Suktas | `10,463` (`100%`) | `10,126` (Griffith `1896`) | `5,921` (Dayananda `1870` M1–M7) | `0` | `10` (`RV-M01..M10`) |
| **Yajurveda Samhita** (`yajurveda-samhita`: Shukla + Krishna) | `DRAFT` / `IN_REVIEW` | `8` (`1` Shukla + `7` Kandas) | `84` (`40` Adhyayas + `44` Prapathakas) | `4,993` (`100%`) | `4,895` (`1,737` Griffith + `3,158` Keith `1914`) | `1,403` (Dayananda `1883` Shukla) | `0` | `2` (`YV-SHUKLA`, `YV-KRISHNA`) |
| **Samaveda Samhita** (`samaveda-samhita`: Kauthuma) | `DRAFT` / `IN_REVIEW` | `2` Parts | `13` Prapathakas | `1,875` (`100%`) | `1,875` (Griffith `1907`) | `0` | `0` | `1` (`SV-ALL`) |
| **Atharvaveda Samhita** (`atharvaveda-samhita`: Shaunaka) | `DRAFT` / `IN_REVIEW` | `20` Kandas | `773` Suktas | `5,628` (`100%`) | `4,564` (Griffith `1895–1917`) | `750` (Kshemakaran `1916–1919` K7,9,10,11,19) | `0` | `4` (`AV-K01-05..K16-20`) |
| **Total Newly Staged Four Vedas** | **`REVIEW_SUBMITTED` (`PENDING`)** | **`40` Sections** | **`1,898` Chapters** | **`22,959` (`100%`)** | **`21,460`** | **`8,074`** | **`0`** | **`17` Batches** |
