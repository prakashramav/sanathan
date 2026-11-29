# SANATANA DHARMA AI Architecture & RAG Specification

**Service Directory**: `/ai-service`  
**Framework**: Python 3 + FastAPI + **LlamaIndex (`llama-index-core`)** + **Qdrant (`llama-index-vector-stores-qdrant`)**  
**API Gateway Integration**: `/api/v1/ai/*` via Node.js/Express (`backend/src/routes/aiRoutes.js`)

---

## 1. Design Principles

1. **Zero Hallucination & Strict Corpus Grounding**:
   - Every response is anchored exclusively in verified `PUBLISHED` passages retrieved from MongoDB (with fallback to verified JSON source datasets in `/data/scriptures`).
   - Queries outside the corpus (or below relevance & lexical/phonetic overlap gates) return an explicit refusal in the user's chosen language (`en`, `te`, `hi`, `sa`): *"The available authenticated scriptures do not establish an answer to this question."*
2. **Clear Attribution Separation**:
   - **Direct Scripture Quotations**: Original Devanagari Sanskrit, IAST transliteration, Telugu script, meter, edition, publisher, publication year, and SPDX license (`CC-PD-Mark`).
   - **Authenticated Translations**: Scholarly translations tagged by language (`sa`, `te`, `hi`, `en`), translator, and attribution source.
   - **Traditional Commentaries**: Preserved in a dedicated MongoDB `Commentary` collection (`backend/src/models/Commentary.js`) separate from primary verse texts and translations.
   - **AI Synthesis**: Explicit source-grounded contextual synthesis generated via LlamaIndex `CustomLLM` (`google-genai` when `GOOGLE_API_KEY` is configured, or deterministic grounded synthesis offline).

---

## 2. Pipeline Architecture

```
MongoDB (`Scriptures`, `Editions`, `Chapters`, `Passages`, `Translations`, `Commentaries`)
   │
   ▼
LlamaIndex `TextNode` Parser (`Scripture > Chapter > Verse > Multilingual Metadata`)
   │
   ▼
`SanatanaLlamaEmbedding` (384-dim cross-script phonetic + n-gram dense vectors)
   │
   ▼
Qdrant Vector Store (`llama-index-vector-stores-qdrant` / `sanatana_scriptures`)
   │
   ▼
Hybrid Retriever + Phonetic/Indic-Digit Normalizer (`२.२०` <-> `2.20`, `ईशा` <-> `īśā` <-> `ఈశా`)
   │
   ▼
Out-of-Corpus Anti-Hallucination Gate ──(no overlap)──▶ Explicit Refusal Message
   │
   └──(grounded match)──▶ `AnswerGenerator` (4-layer structured JSON + localized Markdown)
```

---

## 3. Express Gateway Proxy & Security (`backend/src/routes/aiRoutes.js`)

- Rate limited via dedicated `aiLimiter` (`60` requests / `15` minutes per IP).
- Validates inputs cleanly prior to proxying.
- Sends internal `X-Service-Token` header (`AI_SERVICE_KEY`) and enforces 15s request timeout (`AbortController`).
- Returns `503 AI_SERVICE_UNAVAILABLE` if the Python FastAPI service is down — never fabricates or substitutes an invented scripture answer.

---

## 4. Verification & Evaluation

Run automated RAG, multilingual retrieval, commentary separation, out-of-corpus refusal, and FastAPI endpoint integration tests via:

```bash
cd ai-service
.venv\Scripts\pytest -v
```
