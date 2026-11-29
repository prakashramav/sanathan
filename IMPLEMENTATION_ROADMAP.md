# IMPLEMENTATION ROADMAP: SANATANA DHARMA & AI RAG SERVICE

**Roadmap Version**: 2.0  
**Target Architecture**: Next.js 14 Frontend + Node.js/Express Backend + Python FastAPI AI Service + Qdrant Vector Store

---

## Phase 1: Technical Audit & Repository Hardening (Current Phase)
- [x] Complete technical audit of existing frontend, backend, models, and tests.
- [x] Content verification report and scripture inventory.
- [x] Comprehensive security audit (ReDoS, Auth, Payment security).
- [ ] Fix critical security vulnerabilities:
  - Add regex escaping in `searchController.js` to prevent ReDoS and 500 errors on special characters.
  - Enforce `Authorization: Bearer <token>` header in `frontend/services/api.js` alongside cookies.
  - Add `api.put` and `api.delete` methods in `api.js`.
- [ ] Connect frontend dashboard and admin CMS to real backend REST endpoints:
  - Replace static `bookmarks` and `notes` arrays in `app/dashboard/page.js` with API calls.
  - Replace static `pendingReviews` in `app/admin/page.js` with real review approval actions.

---

## Phase 2: Scripture Data Integrity & Full Book Ingestion
- [ ] Complete the **Isha Upanishad** dataset (ingest remaining verses 9–14, 16–17) with verified Sanskrit, IAST, Telugu, Hindi, and English translations.
- [ ] Ingest full Bhagavad Gita Chapter 1 and Chapter 2 complete verse sets using `scripts/ingest-book.js`.
- [ ] Add standardized SPDX licensing metadata, manuscript basis, and editor citations for every scripture edition.
- [ ] Expand automated test coverage:
  - Add tests for bookmarks, personal notes, and reading progress (`/api/v1/user/*`).
  - Add tests for full scripture retrieval (`/api/v1/scriptures/:slug/full`).
  - Add tests for admin review decision state machine.

---

## Phase 3: SANATANA DHARMA AI Service (Python FastAPI + RAG)
- [ ] **Architecture Selection**:
  - Framework: **LlamaIndex** (specialized for hierarchical, source-grounded document indexing).
  - API Framework: **Python FastAPI** with asynchronous endpoints.
  - Vector Store: **Qdrant** (Dockerized & local/cloud ready).
  - Embedding Model: Multilingual semantic embeddings (`sentence-transformers/paraphrase-multilingual-mpnet-base-v2` or BGE-M3) supporting Sanskrit, Telugu, Hindi, and English.
- [ ] **Data Ingestion Pipeline**:
  - Connect Python AI service to MongoDB scripture collections (`Scriptures`, `Chapters`, `Passages`, `Translations`).
  - Create structured nodes: `[Scripture > Chapter > Verse > Language]`.
  - Index Devanagari, IAST, Telugu, Hindi, and English chunks with rich metadata (scripture, chapter, verse, translator, source edition).
- [ ] **RAG Engine Implementation**:
  - Strict Source-Grounded Prompting: Mandate that every claim cite the exact scripture reference (e.g. `[BG 2.47]`) and translator attribution.
  - Out-of-Corpus Guardrail: Explicitly output *"The available scriptures do not establish an answer to this query"* when similarity threshold is not met.

---

## Phase 4: Core AI Capabilities & Endpoints
- [ ] `POST /ai/chat`: Multilingual conversational scripture queries.
- [ ] `POST /ai/explain-verse`: In-depth word-by-word padavibhaga and contextual philosophical explanation for any specified verse.
- [ ] `POST /ai/semantic-search`: Natural language concept search (e.g. *"What do the scriptures say about dealing with grief?"*).
- [ ] `POST /ai/cross-compare`: Compare perspectives between scriptures (e.g. *Karma Yoga in Gita vs Action in Isha Upanishad*).
- [ ] Language-specific assistants: Telugu Scripture Assistant, Hindi Scripture Assistant, English Scholar Assistant.

---

## Phase 5: Frontend AI Integration
- [ ] Add interactive AI Assistant Modal / Floating Drawer in the Next.js application.
- [ ] Display verified scripture citation cards beneath AI responses with direct deep-links to the Chapter Reader.
- [ ] Provide language selector inside the AI chat interface (English, Telugu, Hindi, Sanskrit).
- [ ] Add copy, share, and bookmark actions to AI-generated explanations.
- [ ] Ensure full mobile-responsive heritage design matching ivory/saffron palette.

---

## Phase 6: Evaluation, QA & Production Deployment
- [ ] Automated RAG evaluation: Retrieval Recall@K, Citation Accuracy, and Hallucination Evaluation.
- [ ] End-to-end integration tests between Next.js, Express backend, and Python FastAPI AI service.
- [ ] Rate limiting and API key authentication between Node backend and Python AI service.
- [ ] Docker Compose update: Add `qdrant` and `ai-service` containers.
- [ ] Production documentation and deployment guide.
