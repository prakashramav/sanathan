# BHAGAVAD GITA LICENSE REGISTER (`GITA_LICENSE_REGISTER.md`)

**Phase**: Phase 2 — Legal & Provenance Gate Register  
**Date**: November 27, 2026  
**Platform Business Model Note**: SANATANA DHARMA operates paid Pro subscriptions (`Jigyasu`, `Acharya`) alongside free public access; therefore **commercial-use compatibility is mandatory** for any newly ingested public library corpus.

---

## 1. Non-Negotiable Licensing Rules

1. **No Implicit Reuse from Public Domain Roots**: The Bhagavad Gita Sanskrit poem itself is millennia old (`PUBLIC_DOMAIN`), but modern digital encodings (TEI-XML markup, sandhi splits, critical footnotes, repository files) carry separate copyright/terms of use.
2. **No License Leakage from GitHub Software Licenses**: An MIT/Apache/GPL `LICENSE` file in a third-party GitHub repository covers **only** software code written by the repository author unless embedded texts explicitly carry compatible open content declarations.
3. **Strict Layer Separation**: Every `Passage` (Sanskrit root), `Edition`, `Translation` (`te`, `hi`, `en`, `sa`), and `Commentary` tracks independent provenance (`sourceId`), copyright status, commercial permission, attribution, and share-alike obligations.
4. **Automated Pre-Ingestion Gate**: The backend `POST /api/v1/admin/ingestion/batches` and `:id/upload` routes MUST reject any source whose `SourceRegistry` record fails license checks (`verificationStatus !== 'APPROVED'`, `ingestionAllowed !== true`, `commercialUseAllowed === false` when platform commercial mode is enabled, or missing required `permissionDocumentRef` for non-PD works).

---

## 2. Source License & Gate Register Matrix

| Registry Key | Source Name | License / Terms Declared | Copyright Status Enum | SPDX ID | Commercial Use (`commercialUseAllowed`) | Attribution Required | Share-Alike Required (`shareAlikeRequired`) | Permission Document Required | Ingestion Gate Status | Enforcement Rule |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `gretil-bori-gita` | GRETIL Bhagavadgita Electronic Text | *"Reference purposes only; commercial use explicitly excluded; copyright as for source file"* | `RESTRICTED` | `NONE` (Proprietary / Academic Reference Only) | ❌ `false` | ✅ `true` | N/A | Required (Never granted) | 🚫 **BLOCKED** | Hard-reject upload & extraction; reference verification only |
| `sanskrit-documents-gita` | Sanskrit Documents (`sanskritdocuments.org`) | *"Personal/educational only; no commercial redistribution or website promotion without permission"* | `NON_COMMERCIAL` | `NONE` | ❌ `false` | ✅ `true` | ❌ `false` | Maintainer written license | 🚫 **BLOCKED** (unless `permissionDocumentRef` verified) | Reject unless signed maintainer permission attached |
| `iitk-gitasupersite` | Heritage IIT Kanpur Gita Supersite | **HCAL-1.0** + Third-party publisher copyrights (Chinmaya, Advaita Ashrama, Gita Press, etc.) | `RESTRICTED` | `NONE` (Custom `HCAL-1.0`) | ⚠️ Unclear / Restricted | ✅ `true` | Unverified | IITK written API/corpus agreement + per-translator releases | 🚫 **BLOCKED PENDING CLEARANCE** | Reject automated scraping & bulk ingestion until cleared |
| `sanskrit-wikisource-gita` | Sanskrit Wikisource (`sa.wikisource.org`) | Wikimedia **CC BY-SA 4.0** (over PD root text) | `OPEN_LICENSE` | `CC-BY-SA-4.0` | ✅ `true` | ✅ `true` | ✅ `true` (Copyleft) | Pin chapter `revid`/`oldid` + `CC BY-SA 4.0` attribution | ✅ **APPROVED** | Approved by project owner (2026-11-27) with pinned chapter `revid`s (`oldid`), `CC BY-SA 4.0` attribution, and Share-Alike compliance |
| `swarupananda-1909-gita` | Swami Swarupananda *Srimad-Bhagavad-Gita* (Advaita Ashrama, 1909/1916 scan) | Pre-1929 US PD & Author d. 1906 (>60 yrs India PD) | `PUBLIC_DOMAIN` | `CC-PD-Mark` | ✅ `true` | ✅ `true` (Scholarly) | ❌ `false` | Scan provenance URL + publication year check (`<= 1922`) | ✅ **APPROVED CANDIDATE** | Verify exact early scan matches pre-copyright printing (no modern notes/forewords) |
| `rayakavi-1911-andhra-gita` | Taduri Lakshminarasimha Rayakavi *ఆంధ్ర భగవద్గీత* (1911; proofread on `te.wikisource.org`) | Author d. 1936 (>60 yrs India PD) & pub. 1911 (pre-1929 US PD) | `PUBLIC_DOMAIN` | `CC-PD-Mark` | ✅ `true` | ✅ `true` (Scholarly) | ❌ `false` | `te.wikisource.org` pinned `revid`s (`569637–569708`) over `ఆంధ్ర భగవద్గీత.djvu (1911)` | ✅ **APPROVED** | Proofread Unicode Telugu covering 700/700 verses staged in `IN_REVIEW` |
| `garde-1912-saral-geeta-hindi` | Lakshman Narayan Garde *सरल गीता / Saral Geeta* (Hindi Granth-Prakashak Samiti, Kashi, 1912) | Author d. 1960 (>60 yrs India PD since 2021) & pub. 1912 (pre-1929 US PD) | `PUBLIC_DOMAIN` | `CC-PD-Mark` | ✅ `true` | ✅ `true` (Scholarly) | ❌ `false` | Archive.org `in.ernet.dli.2015.404397` OCR metadata | ⚠️ **APPROVED AS OCR DRAFT ONLY** | Stage strictly in `IN_REVIEW` with OCR proofreading flag (`no auto-publish`) |
| `telang-1882-sbe-gita` | K. T. Telang *The Bhagavadgîtâ* (SBE Vol. 8, Oxford, 1882) | Published 1882; author d. 1893 | `PUBLIC_DOMAIN` | `CC-PD-Mark` | ✅ `true` | ✅ `true` (Scholarly) | ❌ `false` | Archive scan provenance URL | ✅ **APPROVED** | Verified Public Domain English translation |
| `anandashrama-sanskrit-1901` | Classical Sanskrit Gita Scan (Anandashrama / Nirnaya Sagar pre-1925) | Published pre-1925; classical text PD | `PUBLIC_DOMAIN` | `CC-PD-Mark` | ✅ `true` | ✅ `true` (Edition credit) | ❌ `false` | Scan provenance URL + SHA-256 | ✅ **APPROVED CANDIDATE** | Primary source for 700-verse Sanskrit Devanagari extraction |
| `radhakrishnan-1948-gita` | Dr. S. Radhakrishnan *The Bhagavadgita* (1948) | Author died `1975` -> Copyright active in India until `2036` | `COPYRIGHTED` | `NONE` | ❌ `false` | ✅ `true` | ❌ `false` | Publisher / Estate written license | 🚫 **BLOCKED / AUDIT EXISTING** | Must not expand; remove or replace 4 seeded snippets unless licensed |
| `gitapress-hindi-telugu` | Gita Press Hindi / Telugu (*Sadhaka Sanjeevani*, *Tattvavivechani*) | Modern author terms (e.g. Ramsukhdas d. 2005) & publisher copyright | `COPYRIGHTED` | `NONE` | ❌ `false` | ✅ `true` | ❌ `false` | Written publisher agreement | 🚫 **BLOCKED / AUDIT EXISTING** | Must not ingest bulk chapters; replace seeded snippets unless Gita Press grants license |
| `sanatana-commissioned-te-hi` | Independently Commissioned Telugu & Hindi Translations | Work-for-hire / Contributor Open License (`CC BY 4.0` or `CC0 1.0`) | `PERMISSION_GRANTED` / `OPEN_LICENSE` | `CC-BY-4.0` / `CC0-1.0` | ✅ `true` | ✅ `true` | ❌ `false` | Signed contributor/commission contract ref | ✅ **APPROVED WHEN EXECUTED** | Target long-term compliant solution for Telugu & Hindi |

---

## 3. Required `SourceRegistry` Governance Fields

Every approved source registered in MongoDB (`SourceRegistry`) must contain:
- `slug` (unique identifier matching matrix key)
- `sourceTitle`, `sourceUrl`, `printedEdition`, `editor`, `publisher`, `publicationYear`
- `digitalTranscriber`, `sourceRevision` (URL revision / commit SHA / Internet Archive identifier)
- `licenseName`, `spdxLicenseId`, `copyrightStatus` (`PUBLIC_DOMAIN`, `OPEN_LICENSE`, `PERMISSION_GRANTED`, `NON_COMMERCIAL`, `RESTRICTED`, `COPYRIGHTED`)
- `commercialUseAllowed` (`Boolean`)
- `attributionRequired` (`Boolean`) & `requiredAttributionText` (`String`)
- `shareAlikeRequired` (`Boolean`)
- `permissionDocumentRef` (`String` — archive URL, signed contract ID, or internal verification memo)
- `verificationStatus` (`PENDING_REVIEW`, `APPROVED`, `REJECTED`, `SUSPENDED`)
- `ingestionAllowed` (`Boolean`, derived/gated by legal review — **cannot be `true` unless `verificationStatus === 'APPROVED'` AND (`commercialUseAllowed === true` OR explicit non-commercial exemption approved)**)
- `verifiedBy` (`ObjectId` ref `User`), `verifiedAt` (`Date`)

---

## 4. Machine Translation Rule (Task 6 Compliance)
- Automated/LLM/NMT outputs (e.g., Google Translate, IndicTrans2, GPT/Gemini generated Telugu/Hindi/English renderings) are **prohibited** from claiming scholarly human attribution or entering `PUBLISHED` status.
- If ever staged for internal scholar assistance under a separately authorized batch flag, records must carry `isMachineGenerated: true`, `translator: 'Machine-Assisted Draft (Unverified)'`, `status: 'DRAFT'`, and be blocked by backend validation from publication (`PUBLISHED` transition rejected unless human-authored translation replaces it).
