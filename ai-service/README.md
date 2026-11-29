# SANATANA DHARMA AI Service (`ai-service`)

Independent Python FastAPI microservice implementing **Source-Grounded Retrieval-Augmented Generation (RAG)** over verified scriptures using **LlamaIndex** and **Qdrant**.

## Architecture

1. **Repository (`app/db/mongo.py`)**: Extracts verified `PUBLISHED` passages, editions (`copyrightStatus`, `spdxLicenseId`, `publisher`, `publicationYear`), multilingual translations (`sa`, `te`, `hi`, `en`), word-by-word `padavibhaga`, and separate `Commentary` records from MongoDB (with fallback to verified JSON datasets in `/data/scriptures`).
2. **Normalizer & Cross-Script Embedding (`app/services/normalizer.py`, `app/services/embeddings.py`)**: Abugida-aware phonetic folding (Devanagari & Telugu script -> Latin syllables, Indic digits `०-९`/`౦-౯` -> ASCII digits) wrapped in a LlamaIndex `BaseEmbedding` subclass (`SanatanaLlamaEmbedding`).
3. **Vector Index (`app/db/vector_store.py`, `app/services/retriever.py`)**: Uses LlamaIndex `TextNode`, `StorageContext`, `VectorStoreIndex`, and `llama-index-vector-stores-qdrant` (`QdrantVectorStore`) with hybrid dense + lexical re-ranking and an anti-hallucination out-of-corpus gate.
4. **Grounded Synthesizer (`app/services/generator.py`)**: Uses a LlamaIndex `CustomLLM` (`SanatanaGroundedLLM`, backed by `google-genai` when `GOOGLE_API_KEY` is configured or a deterministic zero-hallucination synthesizer when offline). Strictly separates:
   - Direct Scripture Quotations
   - Authenticated Translations
   - Traditional Commentaries (*Bhāṣya*)
   - AI-Generated Source-Grounded Explanation

## Endpoints (`/ai/*`)

- `GET /ai/health`: Service & Qdrant status.
- `POST /ai/reindex`: Rebuild LlamaIndex + Qdrant index from MongoDB.
- `POST /ai/chat`: Conversational multilingual Q&A (`en`, `te`, `hi`, `sa`).
- `GET /ai/explain-verse?ref=BG 2.47&language=en`: Verse details, padavibhaga, translations, commentaries, and attribution.
- `GET /ai/semantic-search?q=...&limit=5`: Concept vector search across scriptures.
- `GET /ai/cross-compare?theme=...&language=en`: Cross-scripture comparison (Bhagavad Gita, Isha Upanishad, Rigveda).

## Running & Testing Locally

```bash
cd ai-service
.venv\Scripts\pytest -v
.venv\Scripts\uvicorn app.main:app --host 0.0.0.0 --port 8000
```
