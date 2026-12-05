from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient

from app.main import app
from app.services.translator import translator, normalize_language_code, _sanitize_archaic_english
from app.services.tts_service import (
    clean_text_for_speech,
    sanitize_rate,
    resolve_prosody,
    tts_service,
    UnsupportedVoiceError,
)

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
    assert "ओम्," in clean_text_for_speech("ॐ अग्निमीळे\u0951 पुरोहितम्\u0952 ॥ १ ॥", lang="sa")
    assert "\u0951" not in clean_text_for_speech("ॐ अग्निमीळे\u0951 पुरोहितम्\u0952 ॥ १ ॥", lang="sa")
    assert sanitize_rate("1.25") == "+25%"
    assert sanitize_rate("0.75") == "-25%"
    assert sanitize_rate("+100%") == "+60%"
    assert resolve_prosody("sa", "male", "1.0") == ("-8%", "-4Hz")
    assert resolve_prosody("sa", "female", "1.0") == ("-8%", "-2Hz")
    assert resolve_prosody("te", "male", "1.0") == ("+0%", "+0Hz")

    assert tts_service.resolve_voice("te", "male") == "te-IN-MohanNeural"
    assert tts_service.resolve_voice("sa", "male") == "mr-IN-ManoharNeural"
    assert tts_service.resolve_voice("sa", "female") == "mr-IN-AarohiNeural"

    try:
        tts_service.resolve_voice("pa", "male")
        assert False, "Expected UnsupportedVoiceError for pa"
    except UnsupportedVoiceError:
        pass

    # Unsupported server neural voice returns 422 so frontend uses browser SpeechSynthesis
    res_unsupported = client.get("/ai/tts", params={"text": "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ", "lang": "pa"})
    assert res_unsupported.status_code == 422

    # Mock edge_tts.Communicate streaming for offline multi-chunk streaming + cache verification
    captured_calls = []

    class FakeCommunicate:
        def __init__(self, text, voice, rate="+0%", pitch="+0Hz"):
            self.voice = voice
            captured_calls.append((text, voice, rate, pitch))

        async def stream(self):
            yield {"type": "audio", "data": b"ID3-CHUNK1-"}
            yield {"type": "audio", "data": b"FAKE-MP3-BYTES"}

    tts_service._audio_cache.clear()
    tts_service._inflight.clear()
    with patch("app.services.tts_service.edge_tts.Communicate", side_effect=FakeCommunicate):
        res_ok = client.get("/ai/tts", params={"text": "कर्मण्येवाधिकारस्ते", "lang": "sa", "rate": "1.0"})
        assert res_ok.status_code == 200
        assert res_ok.headers["content-type"].startswith("audio/mpeg")
        assert res_ok.content == b"ID3-CHUNK1-FAKE-MP3-BYTES"
        assert res_ok.headers["x-tts-voice"] == "mr-IN-ManoharNeural"
        assert captured_calls == [("कर्मण्येवाधिकारस्ते", "mr-IN-ManoharNeural", "-8%", "-4Hz")]

        # Second identical request hits warm memory cache without re-opening Edge TTS
        res_cached = client.get("/ai/tts", params={"text": "कर्मण्येवाधिकारस्ते", "lang": "sa", "rate": "1.0"})
        assert res_cached.status_code == 200
        assert res_cached.content == b"ID3-CHUNK1-FAKE-MP3-BYTES"
        assert len(captured_calls) == 1

    voices_res = client.get("/ai/tts/voices")
    assert voices_res.status_code == 200
    assert "te" in voices_res.json()["data"]["neuralVoices"]
    assert voices_res.json()["data"]["neuralVoices"]["sa"]["male"] == "mr-IN-ManoharNeural"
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


def test_batch_summary_mode_translates_concisely_and_caches_in_mongo():
    import json
    from unittest.mock import patch, MagicMock
    from app.db.mongo import mongo_repo

    translator._memory_cache.clear()
    fake_gemini = MagicMock()

    def fake_generate_summary(**kwargs):
        resp = MagicMock()
        resp.text = json.dumps({
            "items": [
                {
                    "id": "chapter-summary:mb-ch-1",
                    "meaning": "1. ఆదిలో మంగళాచరణం. 2. నైమిశారణ్యంలో శౌనకాదుల వద్దకు సౌతి రాక.",
                    "explanation": "",
                }
            ]
        }, ensure_ascii=False)
        return resp

    fake_gemini.models.generate_content.side_effect = fake_generate_summary

    with patch.object(translator, "_gemini_client", fake_gemini), patch.object(
        mongo_repo, "get_passages_by_ids_bulk", return_value={}
    ), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", return_value={}
    ), patch.object(
        mongo_repo, "save_cached_ai_translations_bulk"
    ) as mock_save:
        res = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": False,
                "mode": "summary",
                "items": [
                    {
                        "passageId": "chapter-summary:mb-ch-1",
                        "displayReference": "Adi Parva — Adhyaya 1",
                        "sanskritText": "आदौ मङ्गलाचरणं।। 1 ।। नैमिशारण्ये शौनकादीन्प्रति सौतेरागमनम्।। 2 ।।",
                        "sourceText": "आदौ मङ्गलाचरणं।। 1 ।। नैमिशारण्ये शौनकादीन्प्रति सौतेरागमनम्।। 2 ।।",
                        "sourceLanguage": "sa",
                    }
                ],
            },
        )
        assert res.status_code == 200
        items = res.json()["data"]
        assert len(items) == 1
        assert items[0]["passageId"] == "chapter-summary:mb-ch-1"
        assert "నైమిశారణ్యం" in items[0]["translatedText"]
        assert items[0]["explanation"] == ""
        assert items[0]["cacheVersion"] == "v3_summary"
        assert mock_save.call_count == 1
        saved_entries = mock_save.call_args[0][0]
        assert saved_entries[0]["passageId"] == "chapter-summary:mb-ch-1"
        assert saved_entries[0]["cacheVersion"] == "v3_summary"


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


def test_batch_zero_cost_fallback_packs_multiple_verses_without_ollama_stall():
    from unittest.mock import patch
    from app.db.mongo import mongo_repo

    translator._memory_cache.clear()
    translator._gemini_cooldown_until = 0.0
    translator._dt_cooldown_until = 0.0
    translator._mymemory_cooldown_until = 0.0
    with patch.object(translator, "_gemini_client", None), patch.object(
        translator, "_explain_english_with_ollama"
    ) as mock_ollama, patch.object(
        translator, "_translate_with_deep_translator", return_value="తెలుగు మొదటి శ్లోకం\nతెలుగు రెండవ శ్లోకం"
    ) as mock_dt, patch.object(
        mongo_repo, "get_passages_by_ids_bulk", return_value={}
    ), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", return_value={}
    ):
        res = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": False,
                "items": [
                    {"passageId": "fast-1", "displayReference": "SUS 1.8.1", "sanskritText": "अथातः शस्त्रावचारणीयम्"},
                    {"passageId": "fast-2", "displayReference": "SUS 1.8.2", "sanskritText": "यथोवाच भगवान् धन्वन्तरिः"},
                ],
            },
        )
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 2
        assert data[0]["translatedText"] == "తెలుగు మొదటి శ్లోకం"
        assert data[1]["translatedText"] == "తెలుగు రెండవ శ్లోకం"
        # Packed into 1 GoogleTranslator request without calling slow CPU Ollama
        assert mock_dt.call_count == 1
        assert mock_ollama.call_count == 0


def test_batch_503_lite_fallback_and_busy_status_when_all_providers_fail():
    import json
    from unittest.mock import patch, MagicMock
    from app.db.mongo import mongo_repo

    translator._memory_cache.clear()
    translator._gemini_cooldown_until = 0.0
    translator._dt_cooldown_until = 0.0
    translator._mymemory_cooldown_until = 0.0

    called_models = []
    fake_gemini = MagicMock()

    def gemini_503_then_lite(**kwargs):
        called_models.append(kwargs.get("model"))
        if len(called_models) == 1:
            raise RuntimeError("503 UNAVAILABLE")
        resp = MagicMock()
        resp.text = json.dumps({
            "items": [
                {"id": "fb-1", "meaning": "తెలుగు అర్థం.", "explanation": "సరళమైన వివరణ."}
            ]
        }, ensure_ascii=False)
        return resp

    fake_gemini.models.generate_content.side_effect = gemini_503_then_lite

    with patch.object(translator, "_gemini_client", fake_gemini), patch.object(
        mongo_repo, "get_passages_by_ids_bulk", return_value={}
    ), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", return_value={}
    ), patch.object(
        mongo_repo, "save_cached_ai_translations_bulk"
    ):
        ok_res = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": True,
                "items": [{"passageId": "fb-1", "displayReference": "SUS 1.8.1", "sanskritText": "अथातः शस्त्रावचारणीयम्"}],
            },
        )
        assert ok_res.status_code == 200
        assert called_models == ["gemini-2.5-flash", "gemini-2.5-flash-lite"]
        assert "తెలుగు అర్థం" in ok_res.json()["data"][0]["translatedText"]

    translator._memory_cache.clear()
    translator._gemini_cooldown_until = 0.0
    translator._dt_cooldown_until = 0.0
    translator._mymemory_cooldown_until = 0.0
    with patch.object(translator, "_gemini_client", None), patch.object(
        translator, "_translate_with_deep_translator", return_value=""
    ), patch.object(
        translator, "_translate_via_mymemory", return_value=None
    ), patch.object(
        mongo_repo, "get_passages_by_ids_bulk", return_value={}
    ), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", return_value={}
    ):
        busy_batch_res = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": True,
                "items": [
                    {"passageId": "busy-b1", "sanskritText": "अथातः शस्त्रावचारणीयम्"},
                    {"passageId": "busy-b2", "sanskritText": "यथोवाच भगवान् धन्वन्तरिः"},
                ],
            },
        )
        assert busy_batch_res.status_code == 503


def test_vagdhenu_disk_cache_remote_and_neural_fallback(tmp_path):
    from unittest.mock import AsyncMock
    from app.services.vagdhenu_client import vagdhenu_client, canonical_chant_key

    fake_wav = b"RIFF\x48\x00\x00\x00WAVEfmt " + b"\x00" * 80
    prev_dir = vagdhenu_client.audio_dir_setting
    prev_url = vagdhenu_client.base_url
    prev_cooldown = vagdhenu_client._cooldown_until

    try:
        vagdhenu_client.audio_dir_setting = str(tmp_path)
        vagdhenu_client.base_url = ""
        vagdhenu_client._cooldown_until = 0.0

        # 1. Disk cache hit for Sanskrit returns WAV audio with X-TTS-Engine: vagdhenu
        shloka_full = "अथातः शस्त्रावचारणीयम् ॥ ८-१ ॥"
        saved_path = vagdhenu_client.save_cached_audio(shloka_full, fake_wav, "sushruta.wav")
        assert saved_path is not None and saved_path.is_file()
        assert canonical_chant_key("अथातः शस्त्रावचारणीयम्") == canonical_chant_key(shloka_full)

        cached_res = client.get("/ai/tts", params={"text": "अथातः शस्त्रावचारणीयम्", "lang": "sa"})
        assert cached_res.status_code == 200
        assert cached_res.headers["content-type"].startswith("audio/wav")
        assert cached_res.headers["x-tts-engine"] == "vagdhenu"
        assert cached_res.headers["x-tts-voice"] == "vagdhenu-chant"
        assert "max-age=86400" in cached_res.headers["cache-control"]
        assert cached_res.content == fake_wav

        # 2. Non-Sanskrit AI meanings bypass Vāgdhenu completely and use regional Indian edge_tts
        with patch.object(
            tts_service,
            "stream_mp3_with_first_chunk",
            new=AsyncMock(return_value=(b"ID3-TELUGU-MP3", None, "te-IN-MohanNeural")),
        ) as mock_edge:
            te_res = client.get("/ai/tts", params={"text": "ఈ శ్లోకములో", "lang": "te"})
            assert te_res.status_code == 200
            assert te_res.headers["content-type"].startswith("audio/mpeg")
            assert te_res.headers["x-tts-engine"] == "edge-tts"
            assert te_res.headers["x-tts-voice"] == "te-IN-MohanNeural"
            assert mock_edge.await_count == 1

        # 3. Configured remote Vāgdhenu endpoint synthesizes and persists WAV to cache
        vagdhenu_client.base_url = "https://mock-vagdhenu.example"
        uncached_shloka = "धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः"
        with patch.object(
            vagdhenu_client,
            "_call_remote_synthesize",
            new=AsyncMock(return_value=(fake_wav, "audio/wav", "vagdhenu-chant")),
        ) as mock_remote:
            remote_res = client.get("/ai/tts", params={"text": uncached_shloka, "lang": "sa"})
            assert remote_res.status_code == 200
            assert remote_res.headers["x-tts-engine"] == "vagdhenu"
            assert mock_remote.await_count == 1
            assert vagdhenu_client.get_cached_audio(uncached_shloka) is not None

        # 4. Remote Vāgdhenu failure trips cooldown and falls back seamlessly to mr-IN-ManoharNeural
        fallback_shloka = "यदा यदा हि धर्मस्य ग्लानिर्भवति भारत"
        with patch.object(
            vagdhenu_client,
            "_call_remote_synthesize",
            new=AsyncMock(side_effect=RuntimeError("ZeroGPU quota exceeded")),
        ), patch.object(
            tts_service,
            "stream_mp3_with_first_chunk",
            new=AsyncMock(return_value=(b"ID3-SANSKRIT-FALLBACK", None, "mr-IN-ManoharNeural")),
        ):
            fb_res = client.get("/ai/tts", params={"text": fallback_shloka, "lang": "sa"})
            assert fb_res.status_code == 200
            assert fb_res.headers["x-tts-engine"] == "edge-tts"
            assert fb_res.headers["x-tts-voice"] == "mr-IN-ManoharNeural"
            assert fb_res.headers["cache-control"] == "no-store"
            assert vagdhenu_client._cooldown_until > 0

        voices_res = client.get("/ai/tts/voices")
        assert voices_res.status_code == 200
        v_meta = voices_res.json()["data"]["vagdhenu"]
        assert v_meta["configured"] is True
        assert v_meta["cachedChants"] >= 2
    finally:
        vagdhenu_client.audio_dir_setting = prev_dir
        vagdhenu_client.base_url = prev_url
        vagdhenu_client._cooldown_until = prev_cooldown

