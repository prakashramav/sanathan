from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient

from app.main import app
from app.services.translator import translator, normalize_language_code, _sanitize_archaic_english
from app.services.tts_service import clean_text_for_speech, sanitize_rate, tts_service, UnsupportedVoiceError

client = TestClient(app)


def test_supported_indian_languages_endpoint():
    res = client.get("/ai/languages")
    assert res.status_code == 200
    langs = res.json()["data"]
    codes = {item["code"] for item in langs}
    for expected in ["hi", "te", "ta", "kn", "ml", "bn", "mr", "gu", "or", "pa", "ur", "ne", "sa", "en"]:
        assert expected in codes
    assert normalize_language_code("Tamil") == "ta"
    assert normalize_language_code("oriya") == "or"
    cleaned = _sanitize_archaic_english("Agni, the chosen Priest, God, minister of sacrifice, The Hotar.")
    assert "minister of sacrifice" not in cleaned.lower()
    assert "invoker of the divine" in cleaned.lower()


def test_curated_translation_returned_without_ai_override():
    # BG 2.47 already has curated English & Hindi/Telugu translations in seed/DB
    res = client.post(
        "/ai/translate-passage",
        json={"reference": "BG 2.47", "targetLanguage": "en"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["language"] == "en"
    assert data["isAiGenerated"] is False
    assert data["sourceType"] == "CURATED_CORPUS"
    assert len(data["translatedText"]) > 10


def test_ai_translation_and_memory_cache():
    translator._memory_cache.clear()
    with patch.object(translator, "_explain_english_with_ollama", return_value=None), patch.object(
        translator,
        "_translate_via_mymemory",
        return_value="உன் கடமையில் மட்டுமே உனக்கு உரிமை உண்டு.",
    ) as mock_tx:
        res1 = client.post(
            "/ai/translate-passage",
            json={
                "passageId": "synthetic-bg-test-id",
                "displayReference": "Synthetic 1.1",
                "sourceText": "You have a right to perform your prescribed duty only.",
                "sourceLanguage": "en",
                "targetLanguage": "ta",
            },
        )
        assert res1.status_code == 200
        d1 = res1.json()["data"]
        assert d1["isAiGenerated"] is True
        assert d1["language"] == "ta"
        assert d1["languageName"] == "Tamil"
        assert "உரிமை" in d1["translatedText"]
        assert mock_tx.call_count == 1

        # Second call for same key should hit cache cleanly without invoking translator again
        res2 = client.post(
            "/ai/translate-passage",
            json={
                "passageId": "synthetic-bg-test-id",
                "displayReference": "Synthetic 1.1",
                "sourceText": "You have a right to perform your prescribed duty only.",
                "sourceLanguage": "en",
                "targetLanguage": "ta",
            },
        )
        assert res2.status_code == 200
        assert res2.json()["data"]["cached"] is True
        assert mock_tx.call_count == 1

    # Verify direct Gemini JSON meaning + explanation path when Gemini client is active
    fake_gemini = MagicMock()
    translator._memory_cache.clear()
    with patch.object(translator, "_gemini_client", fake_gemini), patch.object(
        translator,
        "_explain_with_gemini",
        return_value=("నేను అగ్నిదేవుని స్తుతిస్తున్నాను.", "ఈ మంత్రంలో అగ్నిని జ్ఞానజ్యోతిగా స్తుతిస్తారు."),
    ) as mock_gem:
        res_gem = client.post(
            "/ai/translate-passage",
            json={
                "passageId": "synthetic-rv111-id",
                "displayReference": "RV 1.1.1",
                "sanskritText": "ॐ अग्निमीळे पुरोहितं यज्ञस्य देवमृत्विजम्",
                "targetLanguage": "te",
                "forceAi": True,
            },
        )
        assert res_gem.status_code == 200
        dg = res_gem.json()["data"]
        assert "స్తుతిస్తున్నాను" in dg["translatedText"]
        assert "జ్ఞానజ్యోతిగా" in dg["explanation"]
        assert mock_gem.call_count == 1

        # Repeat forceAi call hits cache rather than consuming API quota again
        res_gem2 = client.post(
            "/ai/translate-passage",
            json={
                "passageId": "synthetic-rv111-id",
                "displayReference": "RV 1.1.1",
                "sanskritText": "ॐ अग्निमीळे पुरोहितं यज्ञस्य देवमृत्विजम्",
                "targetLanguage": "te",
                "forceAi": True,
            },
        )
        assert res_gem2.status_code == 200
        assert res_gem2.json()["data"]["cached"] is True
        assert mock_gem.call_count == 1


def test_tts_helpers_and_endpoints():
    assert clean_text_for_speech("कर्मण्येवाधिकारस्ते । मा फलेषु कदाचन ॥ २-४७ ॥") == "कर्मण्येवाधिकारस्ते , मा फलेषु कदाचन ."
    assert sanitize_rate("1.25") == "+25%"
    assert sanitize_rate("0.75") == "-25%"
    assert sanitize_rate("+100%") == "+60%"

    assert tts_service.resolve_voice("te", "male") == "te-IN-MohanNeural"
    assert tts_service.resolve_voice("sa", "female") == "hi-IN-SwaraNeural"

    try:
        tts_service.resolve_voice("pa", "male")
        assert False, "Expected UnsupportedVoiceError for pa"
    except UnsupportedVoiceError:
        pass

    # Unsupported server neural voice returns 422 so frontend uses browser SpeechSynthesis
    res_unsupported = client.get("/ai/tts", params={"text": "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ", "lang": "pa"})
    assert res_unsupported.status_code == 422

    # Mock edge_tts.Communicate streaming for offline endpoint verification
    class FakeCommunicate:
        def __init__(self, text, voice, rate="+0%", pitch="+0Hz"):
            self.voice = voice

        async def stream(self):
            yield {"type": "audio", "data": b"ID3-FAKE-MP3-BYTES"}

    tts_service._audio_cache.clear()
    with patch("app.services.tts_service.edge_tts.Communicate", side_effect=FakeCommunicate):
        res_ok = client.get("/ai/tts", params={"text": "कर्मण्येवाधिकारस्ते", "lang": "sa", "rate": "1.0"})
        assert res_ok.status_code == 200
        assert res_ok.headers["content-type"].startswith("audio/mpeg")
        assert res_ok.content == b"ID3-FAKE-MP3-BYTES"
        assert res_ok.headers["x-tts-voice"] == "hi-IN-MadhurNeural"

    voices_res = client.get("/ai/tts/voices")
    assert voices_res.status_code == 200
    assert "te" in voices_res.json()["data"]["neuralVoices"]
    assert "customVoiceReady" not in voices_res.json()["data"]
    assert "defaultVoiceMode" not in voices_res.json()["data"]


def test_batch_translation_uses_thinking_budget_zero_and_caches():
    import json
    from unittest.mock import patch, MagicMock
    from app.db.mongo import mongo_repo

    translator._memory_cache.clear()
    fake_gemini = MagicMock()
    captured_configs = []

    def fake_generate_content(**kwargs):
        captured_configs.append(kwargs.get("config"))
        payload = {
            "items": [
                {
                    "id": "batch-v1",
                    "meaning": "మొదటి శ్లోకార్థం.",
                    "explanation": "ధర్మక్షేత్రమైన కురుక్షేత్రంలో జరిగిన సంభాషణ ప్రారంభం.",
                },
                {
                    "id": "batch-v2",
                    "meaning": "రెండవ శ్లోకార్థం.",
                    "explanation": "సంజయుడు పాండవ సైన్యాన్ని చూసి దుర్యోధనుని చర్యను వివరించాడు.",
                },
            ]
        }
        resp = MagicMock()
        resp.text = json.dumps(payload, ensure_ascii=False)
        return resp

    fake_gemini.models.generate_content.side_effect = fake_generate_content

    with patch.object(translator, "_gemini_client", fake_gemini), patch.object(
        mongo_repo, "get_passages_by_ids_bulk", return_value={}
    ), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", return_value={}
    ), patch.object(
        mongo_repo, "save_cached_ai_translations_bulk"
    ):
        res1 = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": True,
                "items": [
                    {
                        "passageId": "batch-v1",
                        "displayReference": "BG 1.1",
                        "sanskritText": "धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः",
                    },
                    {
                        "passageId": "batch-v2",
                        "displayReference": "BG 1.2",
                        "sanskritText": "दृष्ट्वा तु पाण्डवानीकं व्यूढं दुर्योधनस्तदा",
                    },
                ],
            },
        )
        assert res1.status_code == 200
        body1 = res1.json()["data"]
        assert len(body1) == 2
        assert body1[0]["passageId"] == "batch-v1"
        assert "మొదటి శ్లోకార్థం" in body1[0]["translatedText"]
        assert body1[1]["passageId"] == "batch-v2"
        assert "రెండవ శ్లోకార్థం" in body1[1]["translatedText"]

        # Single batched Gemini call for both verses with low-latency JSON + thinking_budget=0 config
        assert fake_gemini.models.generate_content.call_count == 1
        assert len(captured_configs) == 1
        cfg = captured_configs[0]
        assert cfg is not None
        assert getattr(cfg, "response_mime_type", None) == "application/json"
        assert getattr(getattr(cfg, "thinking_config", None), "thinking_budget", None) == 0

        # Repeat batch hits memory cache without triggering another Gemini call
        res2 = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": True,
                "items": [
                    {"passageId": "batch-v1", "sanskritText": "धर्मक्षेत्रे"},
                    {"passageId": "batch-v2", "sanskritText": "दृष्ट्वा"},
                ],
            },
        )
        assert res2.status_code == 200
        assert all(item["cached"] is True for item in res2.json()["data"])
        assert fake_gemini.models.generate_content.call_count == 1


def test_script_normalization_deterministic_temperature_and_graceful_503():
    from unittest.mock import patch
    from app.services.translator import normalize_indic_script_text

    # Repairs mixed Bengali/Devanagari/Tamil tokens injected inside Telugu text
    assert normalize_indic_script_text("జీవించడమే শ্রেయస్కరమని అర్జునుడు", "te") == "జీవించడమే శ్రేయస్కరమని అర్జునుడు"
    assert normalize_indic_script_text("అలౌकिक తత్త్వాన్ని లౌకீக విషయాలలో", "te") == "అలౌకిక తత్త్వాన్ని లౌకీక విషయాలలో"
    assert normalize_indic_script_text("ఒప్పొழుదు", "te") == "ఒప్పొళుదు"
    assert normalize_indic_script_text("మంత్రం\u25cc", "te") == "మంత్రం"

    # Gemini config uses temperature=0.0 for identical meanings across revisits
    cfg = translator._gemini_json_config()
    if cfg is not None:
        assert getattr(cfg, "temperature", None) == 0.0

    # Rate-limited fallback failure returns clean 503 rather than crashing with 500
    translator._memory_cache.clear()
    with patch.object(translator, "_gemini_client", None), patch.object(
        translator, "_explain_english_with_ollama", return_value=None
    ), patch.object(
        translator, "_translate_via_mymemory", return_value=None
    ), patch.object(
        translator, "_translate_with_deep_translator", return_value=""
    ):
        busy_res = client.post(
            "/ai/translate-passage",
            json={
                "passageId": "synthetic-busy-1",
                "displayReference": "BG 2.72",
                "sanskritText": "एषा ब्राह्मी स्थितिः पार्थ",
                "targetLanguage": "te",
                "forceAi": True,
            },
        )
        assert busy_res.status_code == 503
