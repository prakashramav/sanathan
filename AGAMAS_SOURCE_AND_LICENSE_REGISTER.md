# All Canonical Āgamas & Tantras — Source & License Register

This register records every source audited, approved, staged, or excluded for the canonical **Agamas** (`आगमाः`) rollout spanning all four classical Āgamic lineages: **Śaiva Āgamas (Śaiva Siddhānta & Pāśupata)**, **Kāśmīra Śaiva Āgamas (Trika, Spanda & Pratyabhijñā)**, **Vaiṣṇava Āgamas (Pāñcarātra & Vaikhānasa)**, and **Śākta Āgamas / Tantras**.

All `47` Āgama batches are staged strictly in `DRAFT` / `IN_REVIEW` (`IngestionBatch.status = 'REVIEW_SUBMITTED'`, `ContentReview.status = 'PENDING'`) awaiting manual CMS approval in `/admin/ingestion`. **Zero records are auto-published (`0` published Scriptures, Editions, Passages, or Translations).**

---

## 1. Copyright & Clean-Text Policy

1. **Sanskrit Canon (`sa`)**: All `47` verified clean canonical treatises are staged `100%` in clean UTF-8 Devanagari from `sa.wikisource.org` (`CC-BY-SA-4.0`, strictly audited to contain **zero** Muktabodha `BY-NC 4.0` or `GRETIL` headers/links), totaling `14` Sections, `1,320` Chapters, and `107,860` Passages, with deterministic **IAST transliteration** (`transliteration`) and **Telugu-script Sanskrit** (`teluguScript`) on `100%` (`107,860 / 107,860`, `0` missing) of passages.
2. **Verified Pre-1929 Public Domain English (`en`, `CC-PD-Mark`)**: Authentic, verse-aligned pre-1929 (`<= 1928`) English translations by deceased (`>65y`) translators (`174` spans total) are staged where clean digital scans exist:
   - *Śiva Sūtras* (`shiva-sutras`): **P. T. Srinivasa Iyengar** (`1912`, Allahabad; d. `1931`, `CC-PD-Mark`) — `78` aligned spans
   - *Paramārthasāra* (`paramarthasara`): **Lionel David Barnett** (`1910`, *JRAS* pp. 707–747; d. `1960`, `CC-PD-Mark`) — `74` aligned spans across `105` Āryā kārikās
   - *Karpūrādi Stotra (Kālī Tantra Hymn)* (`karpuradi-stotra`): **Arthur Avalon / Sir John Woodroffe** (`1922`; d. `1936`, `CC-PD-Mark`) — `22` / `22` verse-aligned spans
3. **Excluded Non-Commercial (`excluded-agamas-bync-noncommercial`, `ingestionAllowed: false`)**:
   - **Muktabodha `CC BY-NC 4.0` Texts**: `sa.wikisource.org` pages carrying explicit Muktabodha Indological Research Institute `CC BY-NC 4.0` / `muktalib7.com` restrictions (*Kāmikāgama*, *Mahānirvāṇa Tantra*, *Kulārṇava Tantra*, *Tripurā Rahasya*, *Ṣaṭcakra Nirūpaṇa*, *Sarvajñānottara*, *Makuṭāgama*, *Parātriṃśikā Vivaraṇa*, *Niśvāsakārikā*, *Tārā Tantra*, *Sarvollāsa*, *Pheṭkāriṇī*, *Nirvāṇa Tantra*, *Puraścaryārṇava*, etc.) are **strictly excluded** per platform `commercialUseAllowed: true` policy.
   - **GRETIL Reference-Only Texts**: *Tantrasāra* (`gretil.sub.uni-goettingen.de`) is excluded.
   - **Deduplication & Clean-Text Exclusions**: `भृगुसंहिता` duplicates `प्रकीर्णाऽधिकारः` of *Vaikhānasa Bhṛgu Saṃhitā* (`vaikhanasa-bhrigu-samhita`); `किरणतन्त्रम्` mixes Roman critical apparatus transcribed into Devanagari; `गुह्यसमाजतन्त्रम्` is Buddhist Vajrayāna; `कालोत्तरम्` (*Trayodaśaśatika Kālottara*) is chosen cleanly over the incomplete-suffix `कालोत्तरम्-शिवागमः`; and `हयशीर्षपञ्चरात्रम्` mixes commentary quotes from architectural nibandhas.
4. **Hindi (`hi = 0`) & Telugu (`te = 0`) Prose Exclusions (`excluded-agamas-hi-te-ocr-policy`)**:
   - `hi.wikisource.org` holds `0` Āgama canons; pre-1929 Archive Hindi candidates (*Śaiva Sarvasva 1890*, *Kaivalya Śāstra 1923*, *Bṛhat Śābara Tantra 1898*) are essays or corrupted vernacular mantra tracts rather than canonical Āgama translations; and `dli.ernet.476449` (*Tantrarāja Tantra 1926*) is mis-tagged Sanskrit text.
   - `te.wikisource.org` holds only a 3.5 KB *Tantra Darśanamu* overview and an 87-byte empty upload request for *Vāmakeśvara Tantra*, while `in.ernet.dli.2015.394714` (*Kāmakaḷa 1927*) is a devotional Radha-Krishna play rather than Śrīvidyā Āgama. `100%` of passages provide clean `teluguScript` (Sanskrit in Telugu script) and IAST.

---

## 2. Canonical Treatises & Approved Sources (`47` Treatises across 4 Traditions)

### 2.1 Tradition Breakdown

| Tradition | Count | Passages (`sa` + `IAST` + `teScript`) | `en` Spans |
|---|---:|---:|---:|
| **Śaiva Siddhānta & Pāśupata Āgamas** | `7` | `21,290` | `0` |
| **Kāśmīra Śaiva Āgamas (Trika, Spanda, Pratyabhijñā)** | `11` | `11,738` | `152` |
| **Vaiṣṇava Āgamas (Pāñcarātra & Vaikhānasa + *Āgama Prāmāṇyam*)** | `17` | `64,193` | `0` |
| **Śākta Āgamas / Tantras** | `12` | `10,639` | `22` |
| **Total Staged Corpus** | **`47`** | **`107,860`** | **`174`** |

### 2.2 Verified Pre-1929 Public Domain English Editions (`en`, `CC-PD-Mark`)

| `sourceKey` | Covered Treatise | Translator & Edition | Archive.org Identifier | Staged Spans |
|---|---|---|---|---:|
| `iyengar-1912-shivasutras-en` | *Śiva Sūtras* (`3` Unmeṣas) | P. T. Srinivasa Iyengar (`1912`, Allahabad) | `zpgm-shiva-sutra-vimarshini-p.-t.-shrinivas-iyengar` | `78` |
| `barnett-1910-paramarthasara-en` | *Paramārthasāra* (`105` Kārikās) | Lionel David Barnett (`1910`, *JRAS*) | `in.ernet.dli.2015.70557` | `74` |
| `avalon-1922-karpuradi-en` | *Karpūrādi Stotra* (`22` Verses) | Arthur Avalon / Sir John Woodroffe (`1922`) | `karpuradistotram00vimauoft` | `22` |

---

## 3. Staged Corpus Register (`REVIEW_SUBMITTED` / `DRAFT` Only)

| # | Tradition | Treatise (`slug`) | Staged Batch Code | Sections | Chapters | Passages (`sa`/`IAST`/`teScript`) | `en` | `hi` / `te` |
|---:|---|---|---|---:|---:|---:|---:|---:|
| 1 | Śaiva Āgama | *Aṃśumat-Kāśyapāgama* (`amshumat-kashyapagama`) | `AGM-AKAG-8DFC` | 0 | 97 | 4,174 | 0 | 0 / 0 |
| 2 | Śaiva Āgama | *Acintyaviśvasādākhya* (`achintya-vishvasadakhya`) | `AGM-ACVS-40DE` | 0 | 73 | 6,601 | 0 | 0 / 0 |
| 3 | Śaiva Āgama | *Suprabhedāgama* (`suprabhedagama`) | `AGM-SPBA-1D10` | 0 | 72 | 4,612 | 0 | 0 / 0 |
| 4 | Śaiva Āgama | *Mṛgendrāgama* (`mrigendra-agama`) | `AGM-MRGA-04B1` | 0 | 15 | 648 | 0 | 0 / 0 |
| 5 | Śaiva Āgama | *Kālottarāgama* (`kalottara-agama`) | `AGM-KLTA-EB5F` | 0 | 97 | 2,769 | 0 | 0 / 0 |
| 6 | Śaiva Āgama | *Candrajñānāgama* (`chandrajnana-agama`) | `AGM-CJNA-CFDB` | 3 | 31 | 2,320 | 0 | 0 / 0 |
| 7 | Śaiva Āgama | *Pāśupata Sūtras* (`pashupata-sutras`) | `AGM-PSPS-0316` | 0 | 5 | 166 | 0 | 0 / 0 |
| 8 | Kāśmīra Śaiva | *Śiva Sūtras* (`shiva-sutras`) | `AGM-SHVS-AE65` | 0 | 3 | 78 | 78 | 0 / 0 |
| 9 | Kāśmīra Śaiva | *Spandakārikā* (`spanda-karika`) | `AGM-SPND-71AA` | 0 | 3 | 54 | 0 | 0 / 0 |
| 10 | Kāśmīra Śaiva | *Vijñāna Bhairava Tantra* (`vijnana-bhairava`) | `AGM-VJNB-522E` | 0 | 1 | 164 | 0 | 0 / 0 |
| 11 | Kāśmīra Śaiva | *Svacchanda Tantra* (`svachhanda-tantra`) | `AGM-SVCH-7A47` | 0 | 15 | 3,689 | 0 | 0 / 0 |
| 12 | Kāśmīra Śaiva | *Mālinīvijayottara Tantra* (`malinivijayottara-tantra`) | `AGM-MLNV-22E5` | 0 | 23 | 1,246 | 0 | 0 / 0 |
| 13 | Kāśmīra Śaiva | *Tantrāloka* (`tantraloka`) | `AGM-TRLK-3885` | 0 | 37 | 5,862 | 0 | 0 / 0 |
| 14 | Kāśmīra Śaiva | *Paramārthasāra* (`paramarthasara`) | `AGM-PMRS-F78A` | 0 | 1 | 105 | 74 | 0 / 0 |
| 15 | Kāśmīra Śaiva | *Īśvarapratyabhijñākārikā* (`ishvara-pratyabhijna-karika`) | `AGM-ISPK-88C8` | 4 | 14 | 211 | 0 | 0 / 0 |
| 16 | Kāśmīra Śaiva | *Pratyabhijñāhṛdayam* (`pratyabhijnahrdayam`) | `AGM-PRTH-6721` | 0 | 1 | 20 | 0 | 0 / 0 |
| 17 | Kāśmīra Śaiva | *Mahānayaprakāśa* (`mahanaya-prakasha`) | `AGM-MHNP-4091` | 0 | 16 | 282 | 0 | 0 / 0 |
| 18 | Kāśmīra Śaiva | *Ajaḍapramātṛsiddhi* (`ajadapramatrisiddhi`) | `AGM-AJDP-2CB7` | 0 | 1 | 27 | 0 | 0 / 0 |
| 19 | Vaiṣṇava Āgama | *Jayākhya Saṃhitā* (`jayakhya-samhita`) | `AGM-JYKH-92EC` | 0 | 33 | 4,661 | 0 | 0 / 0 |
| 20 | Vaiṣṇava Āgama | *Sāttvata Saṃhitā* (`sattvata-samhita`) | `AGM-STTV-0B8C` | 0 | 25 | 3,191 | 0 | 0 / 0 |
| 21 | Vaiṣṇava Āgama | *Ahirbudhnya Saṃhitā* (`ahirbudhnya-samhita`) | `AGM-AHRB-0513` | 0 | 61 | 3,973 | 0 | 0 / 0 |
| 22 | Vaiṣṇava Āgama | *Lakṣmī Tantra* (`lakshmi-tantra`) | `AGM-LKMT-4C2B` | 0 | 56 | 3,796 | 0 | 0 / 0 |
| 23 | Vaiṣṇava Āgama | *Padma Saṃhitā* (`padma-samhita`) | `AGM-PDMS-400B` | 4 | 82 | 9,406 | 0 | 0 / 0 |
| 24 | Vaiṣṇava Āgama | *Parameśvara Saṃhitā* (`parameshvara-samhita`) | `AGM-PRMS-A09F` | 0 | 26 | 8,305 | 0 | 0 / 0 |
| 25 | Vaiṣṇava Āgama | *Viṣṇu Saṃhitā* (`vishnu-samhita`) | `AGM-VSNS-B36E` | 0 | 30 | 2,652 | 0 | 0 / 0 |
| 26 | Vaiṣṇava Āgama | *Viśvaksena Saṃhitā* (`vishvaksena-samhita`) | `AGM-VSVK-90DC` | 0 | 39 | 3,883 | 0 | 0 / 0 |
| 27 | Vaiṣṇava Āgama | *Viśvāmitra Saṃhitā* (`vishvamitra-samhita`) | `AGM-VSMT-6564` | 0 | 27 | 2,543 | 0 | 0 / 0 |
| 28 | Vaiṣṇava Āgama | *Aniruddha Saṃhitā* (`aniruddha-samhita`) | `AGM-ANRD-3EC6` | 0 | 34 | 1,787 | 0 | 0 / 0 |
| 29 | Vaiṣṇava Āgama | *Puruṣottama Saṃhitā* (`purushottama-samhita`) | `AGM-PRST-60CC` | 0 | 33 | 1,609 | 0 | 0 / 0 |
| 30 | Vaiṣṇava Āgama | *Praśna Saṃhitā* (`prashna-samhita`) | `AGM-PRSN-4A00` | 0 | 53 | 5,663 | 0 | 0 / 0 |
| 31 | Vaiṣṇava Āgama | *Bhārgava Tantra* (`bhargava-tantra`) | `AGM-BHRG-B182` | 0 | 25 | 1,649 | 0 | 0 / 0 |
| 32 | Vaiṣṇava Āgama | *Paramapuruṣa Saṃhitā* (`paramapurusha-samhita`) | `AGM-PRMP-475B` | 0 | 10 | 857 | 0 | 0 / 0 |
| 33 | Vaiṣṇava Āgama | *Jñānāmṛtasāra Saṃhitā* (`jnanamritasara-samhita`) | `AGM-JNMR-30B2` | 0 | 15 | 1,008 | 0 | 0 / 0 |
| 34 | Vaiṣṇava Āgama | *Vaikhānasa Bhṛgu Saṃhitā* (`vaikhanasa-bhrigu-samhita`) | `AGM-VKBS-A1FD` | 3 | 123 | 8,991 | 0 | 0 / 0 |
| 35 | Vaiṣṇava Āgama | *Āgama Prāmāṇyam* (`agama-pramanya`) | `AGM-AGPR-0B4A` | 0 | 1 | 192 | 0 | 0 / 0 |
| 36 | Śākta Āgama | *Paraśurāma Kalpasūtra* (`parashurama-kalpasutra`) | `AGM-PRKS-28CE` | 0 | 10 | 414 | 0 | 0 / 0 |
| 37 | Śākta Āgama | *Kāmakalāvilāsa* (`kamakalavilasa`) | `AGM-KMKV-7D2D` | 0 | 1 | 55 | 0 | 0 / 0 |
| 38 | Śākta Āgama | *Kulacūḍāmaṇi Tantra* (`kulachudamani-tantra`) | `AGM-KLCD-13F9` | 0 | 7 | 442 | 0 | 0 / 0 |
| 39 | Śākta Āgama | *Jñānārṇava Tantra* (`jnanarnava-tantra`) | `AGM-JNRV-2E29` | 0 | 26 | 1,735 | 0 | 0 / 0 |
| 40 | Śākta Āgama | *Bṛhannīla Tantra* (`brihannila-tantra`) | `AGM-BRNL-4E14` | 0 | 24 | 2,882 | 0 | 0 / 0 |
| 41 | Śākta Āgama | *Gandharva Tantra* (`gandharva-tantra`) | `AGM-GNDV-D5D7` | 0 | 43 | 3,472 | 0 | 0 / 0 |
| 42 | Śākta Āgama | *Ṭoḍala Tantra* (`todala-tantra`) | `AGM-TDLT-4BCE` | 0 | 10 | 396 | 0 | 0 / 0 |
| 43 | Śākta Āgama | *Bhūtaśuddhi Tantra* (`bhutashuddhi-tantra`) | `AGM-BHTS-AA65` | 0 | 17 | 608 | 0 | 0 / 0 |
| 44 | Śākta Āgama | *Vīṇāśikha Tantra* (`vinashikha-tantra`) | `AGM-VNSK-DCB9` | 0 | 1 | 397 | 0 | 0 / 0 |
| 45 | Śākta Āgama | *Akulavīra Tantra* (`akulavira-tantra`) | `AGM-AKLV-D464` | 0 | 1 | 158 | 0 | 0 / 0 |
| 46 | Śākta Āgama | *Devīkālottara Āgama* (`devikalottara-agama`) | `AGM-DVKL-BCB1` | 0 | 1 | 85 | 0 | 0 / 0 |
| 47 | Śākta Āgama | *Karpūrādi Stotra* (`karpuradi-stotra`) | `AGM-KRPR-90DB` | 0 | 1 | 22 | 22 | 0 / 0 |
