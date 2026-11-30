# REMAINING CANON SOURCE CATALOG & LICENSE REGISTER
## Complete Remaining Canonical Treatises Across 8 Traditions (78 Verified Books)

**Audit Date**: December 1, 2026  
**Scope**: Provenance, strict Pre-1929 / Life+60y worldwide Public Domain or open-license clearance, and multi-script readiness across all **78 remaining canonical Sanskrit treatises** grouped cleanly across **3 existing categories** (`vedic-literature`, `vedangas`, `upavedas`) and **5 new categories** (`vedanta-prakaranas`, `classical-gitas`, `bhakti-niti`, `stotras`, `mahakavyas`), bringing total registered catalog categories to `15` and scriptures to `334` (`256` live `PUBLISHED` untouched + `78` newly staged `DRAFT`).  
**Core Governance Rule**: Raise default `GET /api/v1/scriptures` limit from `300` -> `500` so all `334` scriptures stay discoverable without pagination truncation; stage all `78` books strictly in `DRAFT` / `IN_REVIEW` (`IngestionBatch.status = REVIEW_SUBMITTED`, `ContentReview.status = PENDING`, `0` auto-published entities); exclude `GRETIL` / `Muktabodha` / `BY-NC` sources (*Gopatha Brāhmaṇa*, *Yoga Sūtra* `BY-NC` subpages), unproofread `pagequality level<=2` Wiki scans (`te:సుభాషితము.pdf`), post-1928 copyright works (`hi:पंचतन्त्र` 1952, `te:వివేకచూడామణి` 1995, Bulusu's modern *Uttara Nīti Candrika*), and garbled DLI Devanagari/English OCR while populating `100%` deterministic IAST (`transliteration`) and Telugu-script Sanskrit (`teluguScript`) across all `102,777` passages.

---

## 1. Source Registry Matrix (`18` Newly Seeded + Existing PD Mahabharata Source)

### 1.1 Sanskrit Base Texts (`sa`)
| Source Key | Coverage | Source URL | License | Status |
| :--- | :--- | :--- | :--- | :--- |
| `sanskrit-wikisource-remaining-canon` | All `78` remaining canonical treatises (`77` Sections where hierarchical, `1,543` Chapters/Adhyayas/Prakaranas/Sargas, `102,777` Passages with `100%` `sanskritText`, `transliteration` IAST, and `teluguScript`; includes proofread transcluded pages via MediaWiki parse on *Saundarya Laharī*, *Śiva Mahimna Stotram*, and *Ārṣeya Brāhmaṇa*) | `https://sa.wikisource.org/` | `CC-BY-SA-4.0` | **APPROVED** (`IN_REVIEW`) |

### 1.2 English Translations (`en` — Verified Pre-1929 / Explicit PD Release)
| Source Key | Translator & Year | Coverage & Archive / Wiki Ref | License | Status |
| :--- | :--- | :--- | :--- | :--- |
| `eggeling-1882-satapatha-en` | Julius Eggeling (`1882–1900`, d. `1918`) | **Satapatha Brahmana** Kandas 1–14 (`SBE 12, 26, 41, 43, 44`; `satapathabrhma01eggeuoft`, `satapathabrahman02egge`, `satapathabrahman03egge`, `satapathabrahman04egge`, `in.ernet.dli.2015.21584`, `6,098` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `keith-1920-rigveda-brahmanas-en` | Arthur Berriedale Keith (`1920`, d. `1944`) | **Aitareya Brahmana** (`317` spans) & **Kausitaki Brahmana** (`519` spans) (`HOS Vol. 25`, `in.ernet.dli.2015.84867`) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `vasu-1906-siddhanta-kaumudi-en` | Srisa Chandra Vasu (`1906`, d. `1918`) | **Vaiyakarana Siddhanta Kaumudi** (`siddhantakaumudi0001sris`, `0002sris`, `3,516` spans across `69` Prakaranas) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `kaviratna-1890-charaka-en` | Avinash Chandra Kaviratna (`1890–1912`, d. `1915`) | **Charaka Samhita** (`BIUSante_47357`, `3,492` spans across `49` Chapters) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `sarkar-1914-sukraniti-en` | Benoy Kumar Sarkar (`1914`, SBH Vol. 13) | **Sukraniti** (`in.ernet.dli.2015.69043`, clean text replacing noisy DLI scan, `1,199` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `burgess-1860-surya-siddhanta-en` | Rev. Ebenezer Burgess (`1860`, d. `1870`) | **Surya Siddhanta** (`in.ernet.dli.2015.96668`, `1,002` spans across `14` Adhikaras) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `iyer-1884-brihat-samhita-en` | N. Chidambaram Iyer (`1884`) | **Brihat Samhita** (`bihatsahitvarah00iyergoog` Google Books clean scan, `2,792` spans across `106` chapters) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `madhavananda-1921-vivekachudamani-en` | Swami Madhavananda (`1921`, d. `1965`) | **Vivekachudamani** (`vivekachudamanio00sankrich`, `563` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `pancham-sinh-1915-hathayoga-en` | Pancham Sinh (`1915`, SBH Vol. 15) | **Hatha Yoga Pradipika** (`hathayogapradipi0000panc`, `421` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `sbh-1914-hatha-yoga-triad-en` | Srisa Chandra Vasu (`1914`, SBH Vol. 15) | **Gheranda Samhita** (`in.ernet.dli.2015.36514`, `324` spans) & **Shiva Samhita** (`sacredbooksofthehindusvol15sivasamhitawithsanskrittextscvasu1914_202002`, `515` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `richards-1994-ashtavakra-pd-en` | John Richards (`1994` explicit PD release) | **Ashtavakra Gita** (`en.wikisource.org/wiki/Ashtavakra_Gita`, `299` spans across `20` Prakaranas) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `sturdy-cowell-bhakti-sutras-en` | E. T. Sturdy (`1896`) & E. B. Cowell (`1878`, d. `1903`) | **Narada Bhakti Sutras** (`nradastraaninqu00sturgoog`, `84` spans) & **Sandilya Bhakti Sutras** (`aphorismsilyawi00svapgoog`, `100` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `arnold-1875-gitagovinda-hitopadesha-en` | Sir Edwin Arnold (`1875` / `1861`, d. `1904`) | **Gita Govinda** (*The Indian Song of Songs*, `indiansongofsong00jayarich`, `262` spans across `11` Sargas) & **Hitopadesha** (*Book of Good Counsels*, `bookgoodcounsel01arnogoog`, `345` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `wortham-1886-bhartrihari-satakas-en` | Biscoe Hale Wortham (`1886`) | **Nitisataka (Bhartrihari)** (`satakasofbhartri00bharuoft` sliced strictly to *Niti Sataka*, `109` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `ryder-1925-panchatantra-kalidasa-en` | Arthur W. Ryder (`1925` / `1912`, d. `1938`) | **Panchatantra** (`in.ernet.dli.2015.37110`, `296` spans) & **Meghaduta** (`kalidasatranslat00kali` *Cloud-Messenger*, `123` spans) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |
| `ganguli-1883-mahabharata-en` | Kisari Mohan Ganguli (`1883–1896`, d. `1908`) | **Vidura Niti** (Existing verified KMG Udyoga Parva Sections `XXXIII–XL` from `mahatxt/maha05.txt`, `504` spans across `8` chapters) | `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`) |

### 1.3 Proofread Telugu & Hindi Translations (`te` & `hi`)
| Source Key | Translator & Year | Legal & Technical Audit Finding | License | Status |
| :--- | :--- | :--- | :--- | :--- |
| `chinnayasuri-1853-nitichandrika-te` | **Paravastu Chinnaya Suri (`1853`, d. `1862`)** | Verified `te.wikisource.org` `నీతిచంద్రిక/నీతిచంద్రిక` (`12,154` chars of clean proofread Grandhika Telugu prose; excludes modern continuations; honestly aligned as `114` spans across Tantra 2 opening & Tantra 1 closing) | `CC-BY-SA-4.0` / `CC-PD-Mark` | **APPROVED** (`IN_REVIEW`, `Interpretive`) |
| `dwivedi-1915-kalidasa-hi` | **Acharya Mahavir Prasad Dwivedi (`1915`, d. `1938`)** | Strictly filtered to `hi.wikisource.org` `pagequality level="3"/"4"` across `रघुवंश.djvu` (`350` proofread pgs skipping `भूमिका`, `1,760` HI spans across all `19` Sargas) & `मेघदूत का हिन्दी-गद्य में भावार्थ-बोधक अनुवाद.djvu` (`123` HI spans across Purva & Uttara Megha) | `CC-BY-SA-4.0` / `PD-India` | **APPROVED** (`IN_REVIEW`, `Interpretive`) |

### 1.4 Excluded Candidates & Provenance Controls
| Source Key | Excluded Material | Rejection Reason | Status |
| :--- | :--- | :--- | :--- |
| `excluded-remaining-canon-copyright-nc` | *Gopatha Brāhmaṇa* (`GRETIL` notice on `sa.wikisource`), modern Hindi *Pañcatantra* (`1952`, translator d. `2009`), Telugu *Vivekacūḍāmaṇi* (`1995`), Bulusu's modern *Uttara Nīti Candrika*, unproofread `level<=2` Telugu `సుభాషితము.pdf`, noisy DLI scans (`in.ernet.dli.2015.242127`, `brihatsamhita...1884_478_p` replaced with clean scans `2015.69043` and `bihatsahitvarah00iyergoog`) | Fails `GRETIL` / `BY-NC` exclusion, India `life+60y` / pre-1929 PD threshold, proofread `level>=3` Wiki standard, or OCR clarity standard | **EXCLUDED** (`ingestionAllowed: false`) |

---

## 2. Complete 78-Book Staged Matrix (`DRAFT` / `IN_REVIEW`, `0` Auto-Published)

### Totals Across All 8 Groups
- **New Books Staged**: **`78`** (`DRAFT`, `Edition.status = DRAFT`, `IngestionBatch.status = REVIEW_SUBMITTED`, `ContentReview.status = PENDING`)
- **Total Chapters / Units**: **`1,543`** (`0` empty chapters)
- **Total Passages (`SA` + `IAST` + `teluguScript`)**: **`102,777`** (`100%` UTF-8 Devanagari purity, `100%` IAST, `100%` `teluguScript`, `0` PUA/`\uFFFD`)
- **Verified Translation Spans (`IN_REVIEW`)**: **`22,880` EN** + **`114` TE** + **`1,883` HI** = **`24,877` Translation Spans**
- **Live Platform Totals**: **`334` Total Scriptures** (`256` `PUBLISHED` untouched + `78` `DRAFT` staged), **`15` Categories** (`limit = 500`)

### Per-Book Staging Breakdown

| # | Category (`slug`) | Book (`slug`) | Sections | Chapters | Passages | EN | TE | HI | Staged Batch (`REVIEW_SUBMITTED`) |
| ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| 1 | `vedic-literature` | `satapatha-brahmana` | 14 | 98 | 6098 | 6098 | 0 | 0 | `RCN-STPB-A7B5` |
| 2 | `vedic-literature` | `aitareya-brahmana` | 8 | 8 | 317 | 317 | 0 | 0 | `RCN-AITB-5CE2` |
| 3 | `vedic-literature` | `kausitaki-brahmana` | 0 | 30 | 519 | 519 | 0 | 0 | `RCN-KSTB-9300` |
| 4 | `vedic-literature` | `taittiriya-brahmana` | 3 | 25 | 1960 | 0 | 0 | 0 | `RCN-TTBR-2ECA` |
| 5 | `vedic-literature` | `tandya-mahabrahmana` | 0 | 7 | 144 | 0 | 0 | 0 | `RCN-TNDM-40E7` |
| 6 | `vedic-literature` | `sadvimsa-brahmana` | 0 | 6 | 549 | 0 | 0 | 0 | `RCN-SDVB-F441` |
| 7 | `vedic-literature` | `arseya-brahmana` | 0 | 9 | 1502 | 0 | 0 | 0 | `RCN-ARSB-B307` |
| 8 | `vedic-literature` | `samavidhana-brahmana` | 0 | 3 | 311 | 0 | 0 | 0 | `RCN-SMVB-8620` |
| 9 | `vedic-literature` | `jaiminiya-brahmana` | 3 | 19 | 184 | 0 | 0 | 0 | `RCN-JMLB-4358` |
| 10 | `vedic-literature` | `aitareya-aranyaka` | 5 | 19 | 112 | 0 | 0 | 0 | `RCN-AITA-41E4` |
| 11 | `vedic-literature` | `taittiriya-aranyaka` | 0 | 7 | 269 | 0 | 0 | 0 | `RCN-TTAR-B1FA` |
| 12 | `vedangas` | `asvalayana-srautasutra` | 0 | 26 | 382 | 0 | 0 | 0 | `RCN-ASVS-31FF` |
| 13 | `vedangas` | `apastamba-srautasutra` | 0 | 24 | 8001 | 0 | 0 | 0 | `RCN-APSS-0164` |
| 14 | `vedangas` | `katyayana-srautasutra` | 0 | 26 | 242 | 0 | 0 | 0 | `RCN-KTYS-33A1` |
| 15 | `vedangas` | `baudhayana-srautasutra` | 0 | 29 | 947 | 0 | 0 | 0 | `RCN-BDSS-007A` |
| 16 | `vedangas` | `sankhayana-srautasutra` | 0 | 18 | 5425 | 0 | 0 | 0 | `RCN-SKSS-32E0` |
| 17 | `vedangas` | `drahyayana-srautasutra` | 0 | 31 | 246 | 0 | 0 | 0 | `RCN-DRSS-17A3` |
| 18 | `vedangas` | `bharadvaja-srautasutra` | 0 | 17 | 389 | 0 | 0 | 0 | `RCN-BHSS-C592` |
| 19 | `vedangas` | `manava-srautasutra` | 0 | 13 | 592 | 0 | 0 | 0 | `RCN-MNSS-3B24` |
| 20 | `vedangas` | `vaikhanasa-srautasutra` | 0 | 1 | 19 | 0 | 0 | 0 | `RCN-VKSS-842F` |
| 21 | `vedangas` | `hiranyakesi-srautasutra` | 0 | 29 | 5429 | 0 | 0 | 0 | `RCN-HKSS-BD47` |
| 22 | `vedangas` | `vaitana-srautasutra` | 0 | 5 | 96 | 0 | 0 | 0 | `RCN-VTSS-6605` |
| 23 | `vedangas` | `arseya-kalpa` | 0 | 12 | 1815 | 0 | 0 | 0 | `RCN-ARSK-B2EB` |
| 24 | `vedangas` | `atharvaveda-pratisakhya` | 0 | 11 | 11 | 0 | 0 | 0 | `RCN-AVPR-5661` |
| 25 | `vedangas` | `patanjali-mahabhashya` | 8 | 32 | 4801 | 0 | 0 | 0 | `RCN-PTMB-6326` |
| 26 | `vedangas` | `siddhanta-kaumudi` | 0 | 69 | 3516 | 3516 | 0 | 0 | `RCN-SDKM-433F` |
| 27 | `upavedas` | `charaka-samhita` | 7 | 49 | 3492 | 3492 | 0 | 0 | `RCN-CHRK-E3B7` |
| 28 | `upavedas` | `madhava-nidana` | 0 | 69 | 1564 | 0 | 0 | 0 | `RCN-MDND-BAFE` |
| 29 | `upavedas` | `sarngadhara-samhita` | 4 | 34 | 2477 | 0 | 0 | 0 | `RCN-SRNG-AB98` |
| 30 | `upavedas` | `bhavaprakasha` | 5 | 113 | 10340 | 0 | 0 | 0 | `RCN-BHVP-3C35` |
| 31 | `upavedas` | `kasyapa-samhita-ayurveda` | 7 | 35 | 2521 | 0 | 0 | 0 | `RCN-KSYA-2C10` |
| 32 | `upavedas` | `bhela-samhita` | 8 | 96 | 2898 | 0 | 0 | 0 | `RCN-BHLS-B145` |
| 33 | `upavedas` | `ashtanga-sangraha` | 6 | 148 | 12137 | 0 | 0 | 0 | `RCN-ASTS-F6EF` |
| 34 | `upavedas` | `sukraniti` | 0 | 6 | 1199 | 1199 | 0 | 0 | `RCN-SKRN-E69A` |
| 35 | `upavedas` | `surya-siddhanta` | 0 | 14 | 1002 | 1002 | 0 | 0 | `RCN-SRSD-5712` |
| 36 | `upavedas` | `brihat-samhita` | 0 | 106 | 2792 | 2792 | 0 | 0 | `RCN-BRSM-C02D` |
| 37 | `vedanta-prakaranas` | `vivekachudamani` | 0 | 1 | 563 | 563 | 0 | 0 | `RCN-VVCM-715B` |
| 38 | `vedanta-prakaranas` | `atmabodha` | 0 | 1 | 67 | 0 | 0 | 0 | `RCN-ATMB-326E` |
| 39 | `vedanta-prakaranas` | `tattvabodha` | 0 | 1 | 144 | 0 | 0 | 0 | `RCN-TTVB-A0FE` |
| 40 | `vedanta-prakaranas` | `aparokshanubhuti` | 0 | 1 | 143 | 0 | 0 | 0 | `RCN-APRX-AEF0` |
| 41 | `vedanta-prakaranas` | `drig-drishya-viveka` | 0 | 1 | 47 | 0 | 0 | 0 | `RCN-DDVK-2AD6` |
| 42 | `vedanta-prakaranas` | `upadesasahasri` | 0 | 1 | 117 | 0 | 0 | 0 | `RCN-UPSH-14F8` |
| 43 | `vedanta-prakaranas` | `nirvana-shatkam` | 0 | 1 | 6 | 0 | 0 | 0 | `RCN-NRVS-1E20` |
| 44 | `vedanta-prakaranas` | `gaudapada-karika` | 0 | 4 | 216 | 0 | 0 | 0 | `RCN-GDPK-EF14` |
| 45 | `vedanta-prakaranas` | `panchadasi` | 0 | 15 | 1570 | 0 | 0 | 0 | `RCN-PNCD-F8EE` |
| 46 | `vedanta-prakaranas` | `vedanta-paribhasha` | 0 | 8 | 52 | 0 | 0 | 0 | `RCN-VDPB-AC96` |
| 47 | `vedanta-prakaranas` | `naishkarmya-siddhi` | 0 | 4 | 420 | 0 | 0 | 0 | `RCN-NKMS-504B` |
| 48 | `vedanta-prakaranas` | `hatha-yoga-pradipika` | 0 | 5 | 421 | 421 | 0 | 0 | `RCN-HYPR-4ED7` |
| 49 | `vedanta-prakaranas` | `gheranda-samhita` | 0 | 7 | 340 | 324 | 0 | 0 | `RCN-GHRN-A80C` |
| 50 | `vedanta-prakaranas` | `shiva-samhita` | 0 | 5 | 515 | 515 | 0 | 0 | `RCN-SVSM-4ACE` |
| 51 | `classical-gitas` | `ashtavakra-gita` | 0 | 20 | 299 | 299 | 0 | 0 | `RCN-ASVG-0839` |
| 52 | `classical-gitas` | `avadhuta-gita` | 0 | 8 | 280 | 0 | 0 | 0 | `RCN-AVDG-AE0E` |
| 53 | `classical-gitas` | `guru-gita` | 0 | 3 | 355 | 0 | 0 | 0 | `RCN-GRGT-FF8D` |
| 54 | `classical-gitas` | `uddhava-gita` | 0 | 29 | 1368 | 0 | 0 | 0 | `RCN-UDVG-F56F` |
| 55 | `classical-gitas` | `hamsa-gita` | 0 | 1 | 46 | 0 | 0 | 0 | `RCN-HMSG-DB38` |
| 56 | `classical-gitas` | `pandava-gita` | 0 | 1 | 30 | 0 | 0 | 0 | `RCN-PNDG-C37A` |
| 57 | `bhakti-niti` | `narada-bhakti-sutra` | 0 | 1 | 84 | 84 | 0 | 0 | `RCN-NRBS-2535` |
| 58 | `bhakti-niti` | `sandilya-bhakti-sutra` | 0 | 1 | 100 | 100 | 0 | 0 | `RCN-SNBS-0665` |
| 59 | `bhakti-niti` | `gita-govinda` | 0 | 12 | 285 | 262 | 0 | 0 | `RCN-GTGV-E687` |
| 60 | `bhakti-niti` | `mukundamala` | 0 | 1 | 42 | 0 | 0 | 0 | `RCN-MKDM-EB38` |
| 61 | `bhakti-niti` | `chanakya-niti` | 0 | 15 | 300 | 0 | 0 | 0 | `RCN-CNKN-B6B0` |
| 62 | `bhakti-niti` | `vidura-niti` | 0 | 8 | 536 | 504 | 0 | 0 | `RCN-VDRN-24D4` |
| 63 | `bhakti-niti` | `niti-shataka` | 0 | 1 | 109 | 109 | 0 | 0 | `RCN-NTST-A8D6` |
| 64 | `bhakti-niti` | `sringara-shataka` | 0 | 1 | 102 | 0 | 0 | 0 | `RCN-SRGS-9790` |
| 65 | `bhakti-niti` | `panchatantra` | 5 | 25 | 2706 | 296 | 114 | 0 | `RCN-PNCT-517D` |
| 66 | `bhakti-niti` | `hitopadesha` | 4 | 23 | 678 | 345 | 0 | 0 | `RCN-HTPD-5542` |
| 67 | `stotras` | `vishnu-sahasranama` | 0 | 11 | 203 | 0 | 0 | 0 | `RCN-VSHN-F898` |
| 68 | `stotras` | `lalita-sahasranama` | 0 | 2 | 476 | 0 | 0 | 0 | `RCN-LLTS-9B46` |
| 69 | `stotras` | `saundarya-lahari` | 0 | 1 | 99 | 0 | 0 | 0 | `RCN-SNDL-B263` |
| 70 | `stotras` | `bhaja-govindam` | 0 | 1 | 34 | 0 | 0 | 0 | `RCN-BJGV-AD2C` |
| 71 | `stotras` | `aditya-hridayam` | 0 | 1 | 32 | 0 | 0 | 0 | `RCN-ADHR-8C48` |
| 72 | `stotras` | `shiva-mahimna-stotram` | 0 | 1 | 39 | 0 | 0 | 0 | `RCN-SHVM-3F1F` |
| 73 | `stotras` | `shiva-tandava-stotram` | 0 | 1 | 17 | 0 | 0 | 0 | `RCN-SHTN-601E` |
| 74 | `mahakavyas` | `raghuvamsha` | 0 | 19 | 1760 | 0 | 0 | 1760 | `RCN-RGVM-6686` |
| 75 | `mahakavyas` | `kumarasambhava` | 0 | 17 | 1055 | 0 | 0 | 0 | `RCN-KMRS-27A9` |
| 76 | `mahakavyas` | `meghaduta` | 0 | 2 | 123 | 123 | 0 | 123 | `RCN-MGDT-85F2` |
| 77 | `mahakavyas` | `kiratarjuniya` | 0 | 18 | 1058 | 0 | 0 | 0 | `RCN-KRTJ-BD8D` |
| 78 | `mahakavyas` | `sisupalavadha` | 0 | 20 | 1642 | 0 | 0 | 0 | `RCN-SSPV-19DB` |
| **Totals** | **8 Groups (`5` New Categories)** | **All `78` Remaining Books (`DRAFT`)** | **`77`** | **`1,543`** | **`102,777`** | **`22,880`** | **`114`** | **`1,883`** | **`78` Batches (`PENDING`)** |
