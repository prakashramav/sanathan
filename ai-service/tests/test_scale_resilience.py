from concurrent.futures import ThreadPoolExecutor
import os
import tempfile
import time
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.services.translator import translator
from app.services.vagdhenu_client import VagdhenuClient

client = TestClient(app)


def test_internal_service_token_middleware_returns_clean_403():
    prev_req = settings.require_service_token
    prev_key = settings.ai_service_key
    try:
        settings.require_service_token = True
        settings.ai_service_key = "test-secret-100k"

        # Health probe remains open for Nginx/Docker readiness checks
        health_res = client.get("/ai/health")
        assert health_res.status_code == 200

        # Unauthorized request gets crisp 403 JSON instead of unhandled Starlette 500
        denied_res = client.get("/ai/languages")
        assert denied_res.status_code == 403
        assert denied_res.json()["success"] is False

        ok_res = client.get("/ai/languages", headers={"X-Service-Token": "test-secret-100k"})
        assert ok_res.status_code == 200
    finally:
        settings.require_service_token = prev_req
        settings.ai_service_key = prev_key


def test_translator_singleflight_coalesces_concurrent_misses():
    translator._memory_cache.clear()
    calls = 0

    def slow_mymemory(text, src, target_meta):
        nonlocal calls
        calls += 1
        time.sleep(0.08)
        return "कर्म करने में ही तेरा अधिकार है।"

    with patch.object(translator, "_gemini_client", None), patch.object(
        translator, "_translate_via_mymemory", side_effect=slow_mymemory
    ):
        def worker(_idx):
            return translator.translate_passage(
                target_language="hi",
                passage_id="singleflight-test-bg-2-47",
                display_reference="BG 2.47",
                source_text="You have a right to perform your prescribed action alone.",
                source_language="en",
                force_ai=False,
            )

        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(worker, range(8)))

    assert calls == 1
    assert len(results) == 8
    for item in results:
        assert "अधिकार" in item["translatedText"]


def test_vagdhenu_disk_cache_lru_eviction_prevents_disk_full():
    with tempfile.TemporaryDirectory() as tmpdir:
        vclient = VagdhenuClient(
            base_url="",
            audio_dir=tmpdir,
            max_cache_bytes=1700,
        )

        # Fake valid >64 byte WAV payloads (RIFF header + silent bytes, 700 bytes each)
        wav1 = b"RIFF" + b"\x00\x00\x00\x00" + b"WAVE" + b"A" * 688
        wav2 = b"RIFF" + b"\x00\x00\x00\x00" + b"WAVE" + b"B" * 688
        wav3 = b"RIFF" + b"\x00\x00\x00\x00" + b"WAVE" + b"C" * 688

        p1 = vclient.save_cached_audio("अग्निमीळे पुरोहितं प्रथमं", wav1)
        time.sleep(0.02)
        p2 = vclient.save_cached_audio("ईशा वास्यमिदं सर्वं द्वितीयं", wav2)
        assert p1 is not None and p2 is not None

        # Promote p1 as hot via cache read so p2 becomes LRU
        time.sleep(0.02)
        hit = vclient.get_cached_audio("अग्निमीळे पुरोहितं प्रथमं")
        assert hit is not None
        assert hit[0] == wav1

        # Saving wav3 pushes total (2100 B) > 1700 B cap -> evicts LRU entry (p2) down to 1400 B (<= 85% target 1445 B)
        time.sleep(0.02)
        p3 = vclient.save_cached_audio("कर्मण्येवाधिकारस्ते तृतीयं", wav3)
        assert p3 is not None
        assert vclient.get_cached_audio("अग्निमीळे पुरोहितं प्रथमं") is not None
        assert vclient.get_cached_audio("ईशा वास्यमिदं सर्वं द्वितीयं") is None
        assert vclient.get_cached_audio("कर्मण्येवाधिकारस्ते तृतीयं") is not None

        # Evicted item (p2) was removed so total cache stays bounded below cap
        total_bytes = sum(
            os.path.getsize(os.path.join(tmpdir, name))
            for name in os.listdir(tmpdir)
            if os.path.isfile(os.path.join(tmpdir, name))
        )
        assert total_bytes <= 1700


def test_translate_batch_rejects_oversized_payload():
    oversized = [{"passageId": f"id-{i}", "sanskritText": "ॐ"} for i in range(51)]
    res = client.post(
        "/ai/translate-batch",
        json={"targetLanguage": "hi", "items": oversized},
    )
    assert res.status_code == 422
