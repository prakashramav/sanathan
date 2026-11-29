# SANATANA DHARMA – Complete Digital Scripture & Knowledge Platform

> *"Discover the Wisdom. Understand the Scriptures. Preserve the Knowledge."*  
> *"Ancient Wisdom. Timeless Knowledge. Accessible to Everyone."*

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-v20+-green.svg)](https://nodejs.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14+-black.svg)](https://nextjs.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas%20%2F%20Local-forestgreen.svg)](https://www.mongodb.com/)

---

## 1. Overview
**SANATANA DHARMA** is an authentic digital scripture library and educational platform engineered to preserve, study, explore, and access traditional Indian scriptures. It bridges ancient Sanskrit manuscripts with contemporary readers by providing authenticated, attributed translations in **Sanskrit**, **Telugu**, **Hindi**, and **English**.

### Key Highlights
- **Strict Content Authenticity**: No AI-hallucinated religious teachings or fabricated verses. All texts and translations cite documented editions, recensions, and verified translators.
- **Multilingual Scripture Reader**: Side-by-side or single-language reading across Sanskrit (Devanagari & IAST transliteration), Telugu, Hindi, and English.
- **Authentic Chanting & Audio**: Verse-by-verse and chapter-by-chapter audio recitations with adjustable playback speed.
- **Scholarly Hierarchy**: Support for diverse scripture structures (Mandala, Sukta, Kanda, Skandha, Parva, Adhyaya, Shloka, Sutra, Mantra).
- **Personalized Study Hub**: Reading progress, streaks, bookmarks with custom collections, personal reflective notes, and curated reading plans.
- **Editorial CMS & Workflow**: `DRAFT` ➔ `REVIEW` ➔ `APPROVED` ➔ `PUBLISHED` state machine with complete audit logs and version snapshots.
- **Freemium Subscriptions**: Integrated payment gateways (Razorpay for India, Stripe for International).

---

## 2. Project Architecture
```
sanatana-dharma/
├── frontend/             # Next.js App Router (React, Tailwind CSS, Lucide, Framer Motion)
│   ├── app/              # Public, Auth, Dashboard, and Admin CMS pages
│   ├── components/       # Reader, Layout, UI, and CMS components
│   ├── context/          # Auth and Reader state providers
│   ├── services/         # API client service abstraction
│   └── package.json
│
├── backend/              # Node.js + Express REST API
│   ├── src/
│   │   ├── config/       # Database & environment configurations
│   │   ├── models/       # 20 Mongoose schemas
│   │   ├── controllers/  # API endpoints handling logic
│   │   ├── routes/       # Express route definitions
│   │   ├── middleware/   # JWT Auth, RBAC, Validation, Error Handler
│   │   ├── services/     # Business logic & search indexing
│   │   ├── validators/   # Zod request validators
│   │   └── app.js        # Express application setup
│   ├── scripts/          # Authentic scripture seed scripts
│   ├── tests/            # Automated test suite (Jest/Supertest)
│   ├── server.js         # HTTP server entrypoint
│   └── package.json
│
├── documentation/        # Full technical documentation
│   ├── PRD.md            # Product Requirements Document
│   ├── ARCHITECTURE.md   # Architectural specifications
│   ├── DATABASE.md       # Complete 20-collection schema & relationships
│   ├── API.md            # REST API endpoints documentation
│   ├── CONTENT_GUIDELINES.md # Content authenticity & licensing policies
│   └── DEPLOYMENT.md     # Production deployment instructions
│
├── DEVELOPMENT_PROGRESS.md
├── docker-compose.yml
└── README.md
```

---

## 3. Quick Start (Local Development)

### Prerequisites
- Node.js >= 18.x
- MongoDB (Local instance or MongoDB Atlas URI)
- Optional: Redis

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env
npm run seed     # Seeds authentic verses from Bhagavad Gita, Isha Upanishad, Rigveda
npm run dev      # Starts API server on http://localhost:5000
```

### 2. Frontend Setup
```bash
cd ../frontend
npm install
cp .env.example .env.local
npm run dev      # Starts Next.js app on http://localhost:3000
```

### 3. Docker Compose Setup (One-Command Launch)
```bash
docker-compose up --build
```

---

## 4. Authentic Seed Data
The database seeds with authentic verses and accredited translations:
- **Bhagavad Gita**:
  - Chapter 1, Verse 1 (Dhritarashtra's opening query)
  - Chapter 2, Verse 47 (Karmanye Vadhikaraste...)
  - Chapter 4, Verses 7-8 (Yada Yada Hi Dharmasya...)
- **Isha Upanishad**:
  - Verse 1 (Ishavasyam Idam Sarvam...)
- **Rigveda Samhita**:
  - Mandala 3, Sukta 62, Mantra 10 (Gayatri Mantra)
- All seeds include exact Devanagari, IAST transliteration, authentic Telugu, Hindi, and English translations with documented sources (BORI Critical Edition, Gitapress, Max Müller).

---

## 5. Security & Verification
- Bcrypt password hashing & secure HttpOnly JWT cookies.
- Comprehensive RBAC enforcing permissions on all `/api/v1` routes.
- Input validation on all endpoints using Zod.
- Automated API test coverage with Supertest.
