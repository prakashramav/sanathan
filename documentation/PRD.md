# PRD: SANATANA DHARMA – Digital Scripture Library and Knowledge Platform

## 1. Executive Summary
**SANATANA DHARMA** is a world-class, authentic, digital scripture library and educational platform designed to preserve, study, explore, and access traditional Indian scriptures. It provides original Sanskrit texts with authenticated translations in **Sanskrit**, **Telugu**, **Hindi**, and **English**.

### Mission Statement
*"Discover the Wisdom. Understand the Scriptures. Preserve the Knowledge."*
*"Ancient Wisdom. Timeless Knowledge. Accessible to Everyone."*

### Core Principles
1. **Authenticity First**: Zero AI-hallucinated religious teachings or fabricated verses. All Sanskrit texts and translations cite documented editions, recensions, manuscripts, and verified scholarly translators.
2. **Structural Fidelity**: Respects unique scripture structures (Mandalas, Suktas, Kandas, Skandhas, Adhyayas, Padas, Shlokas, Sutras, Mantras).
3. **Multilingual Access**: Side-by-side or single-view reading across Sanskrit (Devanagari & IAST), Telugu, Hindi, and English.
4. **Scholarly & Devotional Value**: Serving students, researchers, Sanskrit learners, spiritual seekers, and international readers.

---

## 2. Target Audience
- **Sanskrit Learners & Academics**: Word-by-word structural reading, grammatical clarity, recension variants, IAST transliteration.
- **Spiritual Seekers & Daily Readers**: Daily Shloka, clean distraction-free reading, audio recitations, personal bookmarks, notes, and reading plans.
- **Researchers & Scholars**: Cross-edition comparisons, audit logs, citation references, publisher and folio records.
- **Multilingual Diaspora**: Native script translations in Telugu, Hindi, and English alongside Devanagari.

---

## 3. Core Feature Requirements

### 3.1 Public Website & Discovery
- **Hero & Search**: Multilingual keyword and verse lookup (Sanskrit Devanagari, IAST, English, Telugu, Hindi).
- **Scripture Classification**: Vedic Literature (Samhitas, Brahmanas, Aranyakas, Upanishads), Puranas (18 Mahapuranas, Upapuranas), Itihasas (Ramayana, Mahabharata, Bhagavad Gita), Darshanas (6 Classical Orthodox Schools), and Shastras/Sutras.
- **Daily Shloka**: Authentic daily verse with Sanskrit meter, IAST, Telugu, Hindi, and English translations, plus contextual reflection.

### 3.2 Scripture Reading Experience
- **Multilingual Side-by-Side & Single View**: Sanskrit Devanagari, IAST transliteration, Telugu script, Hindi script, English.
- **Typographic Comfort**: Font size adjustment (A-/A+), line-height tuning, dark/light/parchment theme modes.
- **Audio Recitation**: Verse-by-verse recitation with authenticated chanting artists and speed controls.
- **Study Tools**: One-click verse copying, shareable deep links, bookmarks with custom tags, personal reflective notes.

### 3.3 User Management & Personalization
- **Authentication**: JWT with secure HttpOnly cookies, password hashing (bcrypt), email verification & password reset flows.
- **Role-Based Access Control (RBAC)**:
  - `guest`: Read public domain scriptures, basic search.
  - `user`: Bookmarks, notes, reading history, reading streaks, progress tracking.
  - `premium_user`: Advanced search, offline caching access, full reading plans, licensed audio collections.
  - `translator`: Translation submission, draft updates, versioning.
  - `reviewer`: Translation review, Sanskrit verification, editorial approvals.
  - `editor` / `admin`: Scripture/edition hierarchy management, user role assignment.
  - `super_admin`: Full system control, audit log inspection, billing oversight.

### 3.4 Editorial & CMS Workflow
- **Workflow State Machine**: `DRAFT` ➔ `IN_REVIEW` ➔ `APPROVED` ➔ `PUBLISHED` (with `REJECTED` / `ARCHIVED`).
- **Audit Logging**: Every edition change, verse amendment, or translation update creates an immutable audit log entry.
- **Source Attribution**: Mandatory edition citations (editor, publication year, publisher, folio/page, license).

### 3.5 Monetization (Freemium)
- **Free Tier**: Complete access to core public domain scriptures, basic search, bookmarks, reading progress.
- **Premium Tier**: Unlocked audio recitations, advanced comparative reading modes, curated reading plans, premium notes export.
- **Payment Gateways**: Razorpay (India: UPI, Cards, Netbanking) and Stripe (International).

---

## 4. Non-Functional Requirements
- **Performance**: First Contentful Paint (FCP) < 1.2s, API response time < 100ms for cached verses.
- **Accessibility**: WCAG 2.1 AA compliant colors (ivory, saffron, gold, charcoal), keyboard navigation.
- **Security**: NoSQL injection protection, CORS lockdown, rate limiting on auth and search endpoints, XSS sanitization.
- **Reliability**: Graceful degradations when external services (Redis, Payment Gateways) are disconnected.
