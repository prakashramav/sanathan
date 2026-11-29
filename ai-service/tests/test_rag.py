from fastapi.testclient import TestClient
from app.main import app
from app.services.normalizer import normalize_sanskrit, devanagari_telugu_phonetic_fold
from app.services.embeddings import embedder
from app.services.retriever import retriever
from app.services.generator import generator

client = TestClient(app)


def test_sanskrit_and_indic_normalizer():
    raw = "कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ।॥ २-४७ ॥"
    norm = normalize_sanskrit(raw)
    assert "कर्मण्येवाधिकारस्ते" in norm
    assert "।" not in norm
    assert "॥" not in norm
    assert "2" in norm

    folded = devanagari_telugu_phonetic_fold("ईशा वास्यमिदं")
    assert "isa" in folded
    tel_folded = devanagari_telugu_phonetic_fold("ఈశా వాస్యమిదం")
    assert "isa" in tel_folded


def test_llama_embedding_determinism():
    v1 = embedder.embed_text("karmaṇyevādhikāraste mā phaleṣu kadācana")
    v2 = embedder.embed_text("karmaṇyevādhikāraste mā phaleṣu kadācana")
    assert len(v1) == embedder.dimension
    assert v1 == v2
    assert any(x != 0.0 for x in v1)


def test_retriever_indexing_and_multilingual_recall():
    count = retriever.index_scriptures()
    assert count >= 27  # 18 Isha + 8 Gita + 1 Rigveda

    # IAST transliterated query
    res_iast = retriever.search_passages("karmanye vadhikaraste", limit=3)
    assert len(res_iast) > 0
    assert res_iast[0]["passage"]["displayReference"] == "BG 2.47"

    # Telugu script query
    res_te = retriever.search_passages("ఈశావాస్యోపనిషత్తు మొదటి మంత్రం", limit=3)
    assert len(res_te) > 0
    assert any("Isha Up." in r["passage"]["displayReference"] for r in res_te)

    # Hindi Devanagari query with Indic digits
    res_hi = retriever.search_passages("गीता २.२० आत्मा", limit=3)
    assert len(res_hi) > 0
    assert res_hi[0]["passage"]["displayReference"] == "BG 2.20"


def test_strict_grounding_and_commentary_separation():
    res = generator.generate_chat_response("What is the meaning of Nishkama Karma?", language="en")
    assert res["grounded"] is True
    assert any(c in res["citations"] for c in ["BG 2.47", "BG 2.48"])
    assert "कर्म" in res["answer"]
    # Verify distinct structural sections
    assert len(res["directQuotations"]) == 1
    assert len(res["translations"]) >= 1
    assert len(res["commentaries"]) >= 1
    assert "Direct Scripture Quotation" in res["answer"]
    assert "Authenticated Translation" in res["answer"]
    assert "Traditional Commentary" in res["answer"]
    assert "AI-Generated Educational Synthesis" in res["answer"]


def test_out_of_corpus_hallucination_refusal():
    res = generator.generate_chat_response("What is the speed of light in Einstein general relativity?", language="en")
    assert res["grounded"] is False
    assert res["citations"] == []
    assert "do not establish an answer" in res["answer"]

    res_te = generator.generate_chat_response("Explain quantum computing qubits", language="te")
    assert res_te["grounded"] is False
    assert "సమాధానం లేదు" in res_te["answer"]


def test_fastapi_endpoints_end_to_end():
    h = client.get("/ai/health")
    assert h.status_code == 200
    assert h.json()["status"] == "healthy"

    chat = client.post("/ai/chat", json={"message": "Explain Gayatri Mantra RV 3.62.10", "language": "en"})
    assert chat.status_code == 200
    body = chat.json()
    assert body["data"]["grounded"] is True
    assert "RV 3.62.10" in body["data"]["citations"]

    exp = client.get("/ai/explain-verse", params={"ref": "BG 2.47", "language": "en"})
    assert exp.status_code == 200
    exp_data = exp.json()["data"]
    assert exp_data["found"] is True
    assert exp_data["padavibhagaStatus"] == "AUTHENTIC_VERIFIED"
    assert len(exp_data["wordByWordMeaning"]) >= 4

    exp_missing_pada = client.get("/ai/explain-verse", params={"ref": "Isha Up. 12", "language": "en"})
    assert exp_missing_pada.status_code == 200
    assert exp_missing_pada.json()["data"]["padavibhagaStatus"] == "NOT_YET_DIGITIZED"

    sem = client.get("/ai/semantic-search", params={"q": "Gayatri"})
    assert sem.status_code == 200
    assert sem.json()["data"]["total"] >= 1
    assert sem.json()["data"]["results"][0]["passage"]["displayReference"] == "RV 3.62.10"

    comp = client.get("/ai/cross-compare", params={"theme": "karma", "language": "en"})
    assert comp.status_code == 200
    comp_data = comp.json()["data"]
    assert comp_data["grounded"] is True
    assert len(comp_data["scripturesCovered"]) >= 2
