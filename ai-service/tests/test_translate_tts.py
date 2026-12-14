from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient

from app.main import app
from app.services.translator import translator, normalize_language_code, _sanitize_archaic_english
from app.services.tts_service import (
    clean_text_for_speech,
    tts_service,
    UnsupportedVoiceError,
    VagdhenuUnavailableError,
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
    with patch.object(translator, "_gemini_client", None), patch.object(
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
        assert "disclaimer" not in d1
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

    # Non-Sanskrit languages (AI explanations / translations / commentaries) return 422 — Vāgdhenu Sanskrit chanting only
    for non_sa_lang in ("te", "hi", "ta", "en", "pa"):
        res_unsupported = client.get("/ai/tts", params={"text": "Sample text", "lang": non_sa_lang})
        assert res_unsupported.status_code == 422

    # Language metadata excludes Microsoft Neural TTS voices; only Sanskrit is voice-enabled via Vāgdhenu
    langs_res = client.get("/ai/languages")
    assert langs_res.status_code == 200
    by_code = {item["code"]: item for item in langs_res.json()["data"]}
    assert by_code["sa"]["voiceSupported"] is True
    assert by_code["sa"]["recommendedVoice"] == "Vāgdhenu Chant"
    assert by_code["te"]["voiceSupported"] is False
    assert by_code["te"]["recommendedVoice"] is None
    assert by_code["en"]["voiceSupported"] is False
    for item in langs_res.json()["data"]:
        assert "neural" not in (item.get("recommendedVoice") or "").lower()

    voices_res = client.get("/ai/tts/voices")
    assert voices_res.status_code == 200
    voice_data = voices_res.json()["data"]
    assert voice_data["supportedLanguages"] == ["sa"]
    assert voice_data["vagdhenu"]["voice"] == "vagdhenu-chant"
    assert "neuralVoices" not in voice_data
    assert "browserLocales" not in voice_data
    assert "customVoiceReady" not in voice_data
    assert "defaultVoiceMode" not in voice_data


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


def test_batch_zero_cost_fallback_packs_multiple_verses():
    from unittest.mock import patch
    from app.db.mongo import mongo_repo

    translator._memory_cache.clear()
    translator._gemini_cooldown_until = 0.0
    translator._dt_cooldown_until = 0.0
    translator._mymemory_cooldown_until = 0.0
    with patch.object(translator, "_gemini_client", None), patch.object(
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
        # Packed into 1 GoogleTranslator request without per-verse LLM stalls
        assert mock_dt.call_count == 1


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


def test_vagdhenu_disk_cache_remote_and_unavailable_status(tmp_path):
    import asyncio
    import time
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

        # 2. Non-Sanskrit AI meanings / explanations are rejected cleanly with 422 (no Neural fallback)
        te_res = client.get("/ai/tts", params={"text": "ఈ శ్లోకములో", "lang": "te"})
        assert te_res.status_code == 422

        # 3. Configured remote Vāgdhenu endpoint synthesizes and persists WAV to cache (and forwards priority)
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
            assert mock_remote.call_args.kwargs.get("priority") == "high"
            assert vagdhenu_client.get_cached_audio(uncached_shloka) is not None

        low_pri_shloka = "अन्तःकरणप्रवृत्तेश्च सर्वत्रापि निरूपणात्"
        with patch.object(
            vagdhenu_client,
            "_call_remote_synthesize",
            new=AsyncMock(return_value=(fake_wav, "audio/wav", "vagdhenu-chant")),
        ) as mock_low_remote:
            low_res = client.get("/ai/tts", params={"text": low_pri_shloka, "lang": "sa", "priority": "low"})
            assert low_res.status_code == 200
            assert mock_low_remote.call_args.kwargs.get("priority") == "low"

        # 4. Remote Vāgdhenu failure trips cooldown and returns 503 cleanly (no Marathi/Edge Neural fallback)
        unavailable_shloka = "यदा यदा हि धर्मस्य ग्लानिर्भवति भारत"
        with patch.object(
            vagdhenu_client,
            "_call_remote_synthesize",
            new=AsyncMock(side_effect=RuntimeError("Vāgdhenu server offline")),
        ):
            unavail_res = client.get("/ai/tts", params={"text": unavailable_shloka, "lang": "sa"})
            assert unavail_res.status_code == 503
            assert vagdhenu_client._cooldown_until > 0

        voices_res = client.get("/ai/tts/voices")
        assert voices_res.status_code == 200
        v_meta = voices_res.json()["data"]["vagdhenu"]
        assert v_meta["configured"] is True
        assert v_meta["cachedChants"] >= 2

        # 5. Prewarm endpoint deduplicates cached verses, skips non-sa requests, and warms uncached Sanskrit cleanly
        vagdhenu_client._cooldown_until = 0.0
        with patch.object(
            vagdhenu_client,
            "_call_remote_synthesize",
            new=AsyncMock(return_value=(fake_wav, "audio/wav", "vagdhenu-chant")),
        ):
            with TestClient(app) as life_client:
                non_sa_pw = life_client.post(
                    "/ai/tts/prewarm",
                    json={"lang": "te", "items": [{"text": "అర్థం"}]},
                )
                assert non_sa_pw.status_code == 200
                assert non_sa_pw.json()["data"]["queued"] == 0

                pw_res = life_client.post(
                    "/ai/tts/prewarm",
                    json={
                        "lang": "sa",
                        "items": [
                            {"text": uncached_shloka},  # already cached
                            {"text": "योगस्थः कुरु कर्माणि सङ्गं त्यक्त्वा धनञ्जय"},
                            {"text": "योगस्थः कुरु कर्माणि सङ्गं त्यक्त्वा धनञ्जय"},  # duplicate
                        ],
                    },
                )
                assert pw_res.status_code == 200
                pw_data = pw_res.json()["data"]
                assert pw_data["alreadyCached"] == 1
                assert pw_data["queued"] == 1
                assert pw_data["total"] == 2
                deadline = time.monotonic() + 2.0
                while time.monotonic() < deadline:
                    if vagdhenu_client.get_cached_audio("योगस्थः कुरु कर्माणि सङ्गं त्यक्त्वा धनञ्जय") is not None:
                        break
                    time.sleep(0.05)
                assert vagdhenu_client.get_cached_audio("योगस्थः कुरु कर्माणि सङ्गं त्यक्त्वा धनञ्जय") is not None

        # 6. Preemption error never trips Vagdhenu cooldown for user clicks
        from app.services.vagdhenu_client import _PreemptedRemoteError

        vagdhenu_client._cooldown_until = 0.0
        with patch.object(
            vagdhenu_client,
            "_call_remote_synthesize",
            new=AsyncMock(side_effect=_PreemptedRemoteError("preempted")),
        ):
            try:
                asyncio.run(
                    vagdhenu_client.synthesize_sanskrit("तमेवं विद्वानमृत इह भवति", priority=False)
                )
            except _PreemptedRemoteError:
                pass
            assert vagdhenu_client._cooldown_until == 0.0
    finally:
        asyncio.run(vagdhenu_client.stop_prewarm_worker())
        vagdhenu_client.audio_dir_setting = prev_dir
        vagdhenu_client.base_url = prev_url
        vagdhenu_client._cooldown_until = prev_cooldown


def test_pro_tier_context_ordering_json_recovery_and_subbatch_retry():
    import json
    from unittest.mock import patch, MagicMock
    from app.db.mongo import mongo_repo
    from app.services.translator import _extract_json_pair, _extract_batch_json_pairs

    # 1. Context places primary meaning & stored scholar translation ahead of long secondary metadata
    ctx = translator._build_rich_scholar_context(
        passage={
            "scripture": "Bhagavad Gita",
            "chapterTitle": "Sankhya Yoga",
            "transliteration": "a" * 300,
            "wordByWordMeaning": [{"word": "karmaṇi", "englishMeaning": "in prescribed duty"}],
            "translations": [{"language": "en", "translator": "Swami", "translatedText": "Perform duty without attachment."}],
        },
        resolved_ref="BG 2.47",
        resolved_sanskrit="कर्मण्येवाधिकारस्ते",
        anchor_text="Your right is to action alone.",
        src_dt="en",
    )
    assert ctx.startswith("Primary Meaning Reference:")
    assert ctx.index("Word Meanings:") < ctx.index("IAST:")

    # 2. Tolerant JSON recovery extracts structured meanings cleanly
    pair = _extract_json_pair('Here is the JSON:\n{"meaning": "Clear meaning.", "explanation": "Simple explanation."}\nThanks!')
    assert pair == ("Clear meaning.", "Simple explanation.")
    partial = _extract_batch_json_pairs('[{"id": "p1", "meaning": "Meaning 1", "explanation": "Exp 1"}, {"id": "p2", ')
    assert partial["p1"] == ("Meaning 1", "Exp 1")

    # 3. Pro tier retries any dropped batch items cleanly in sub-batches without leaving partial holes
    translator._memory_cache.clear()
    translator._gemini_cooldown_until = 0.0
    fake_gemini = MagicMock()
    calls = []

    def partial_then_recover(**kwargs):
        calls.append(kwargs)
        resp = MagicMock()
        if len(calls) == 1:
            resp.text = json.dumps({"items": [{"id": "pro-1", "meaning": "Meaning One", "explanation": "Expl One"}]})
        else:
            resp.text = json.dumps({"meaning": "Meaning Two", "explanation": "Expl Two"})
        return resp

    fake_gemini.models.generate_content.side_effect = partial_then_recover

    with patch.object(translator, "_gemini_client", fake_gemini), patch.object(
        mongo_repo, "get_passages_by_ids_bulk", return_value={}
    ), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", return_value={}
    ), patch.object(
        mongo_repo, "save_cached_ai_translations_bulk"
    ):
        res = client.post(
            "/ai/translate-batch",
            json={
                "targetLanguage": "te",
                "forceAi": True,
                "tier": "pro",
                "items": [
                    {"passageId": "pro-1", "sanskritText": "कर्मण्येवाधिकारस्ते"},
                    {"passageId": "pro-2", "sanskritText": "योगस्थः कुरु कर्माणि"},
                ],
            },
        )
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 2
        assert {item["passageId"] for item in data} == {"pro-1", "pro-2"}
        assert len(calls) == 2

