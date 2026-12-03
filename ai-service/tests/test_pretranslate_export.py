import json
from types import SimpleNamespace
from unittest.mock import patch

from bson import ObjectId

from scripts.pretranslate_and_export import (
    parse_chapter_filter,
    parse_target_languages,
    run_pipeline,
)


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, *args, **kwargs):
        return self

    def __iter__(self):
        return iter(self._docs)


class _FakeCollection:
    def __init__(self, docs):
        self._docs = docs

    def find(self, query=None):
        query = query or {}
        matched = []
        for d in self._docs:
            ok = True
            for k, v in query.items():
                val = d.get(k)
                if isinstance(v, dict):
                    if "$in" in v and val not in v["$in"]:
                        ok = False
                        break
                    if "$ne" in v and val == v["$ne"]:
                        ok = False
                        break
                    if "$nin" in v and val in v["$nin"]:
                        ok = False
                        break
                elif val != v:
                    ok = False
                    break
            if ok:
                matched.append(d)
        return _FakeCursor(matched)


class _FakeDb:
    def __init__(self, scriptures, chapters, passages, editions=None, sections=None, translations=None, commentaries=None):
        self.scriptures = _FakeCollection(scriptures)
        self.chapters = _FakeCollection(chapters)
        self.passages = _FakeCollection(passages)
        self.editions = _FakeCollection(editions or [])
        self.sections = _FakeCollection(sections or [])
        self.translations = _FakeCollection(translations or [])
        self.commentaries = _FakeCollection(commentaries or [])


def test_parsers_and_offline_pretranslate_export_cycle(tmp_path):
    assert parse_target_languages("te, Hindi") == ["te", "hi"]
    assert len(parse_target_languages("all")) == 21
    assert parse_chapter_filter("1,3-5") == {1, 3, 4, 5}

    sc_id = ObjectId()
    ch_id = ObjectId()
    p1_id = ObjectId()
    p2_id = ObjectId()

    fake_db = _FakeDb(
        scriptures=[
            {"_id": sc_id, "slug": "bhagavad-gita", "title": "Bhagavad Gita", "status": "PUBLISHED", "displayOrder": 1}
        ],
        chapters=[
            {"_id": ch_id, "scriptureId": sc_id, "chapterNumber": 1, "title": "Arjuna Vishada Yoga"}
        ],
        passages=[
            {
                "_id": p1_id,
                "scriptureId": sc_id,
                "chapterId": ch_id,
                "passageNumber": 1,
                "displayReference": "BG 1.1",
                "sanskritText": "धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः",
                "status": "PUBLISHED",
            },
            {
                "_id": p2_id,
                "scriptureId": sc_id,
                "chapterId": ch_id,
                "passageNumber": 2,
                "displayReference": "BG 1.2",
                "sanskritText": "दृष्ट्वा तु पाण्डवानीकं व्यूढं दुर्योधनस्तदा",
                "status": "PUBLISHED",
            },
        ],
        editions=[{"_id": ObjectId(), "scriptureId": sc_id, "name": "Gita Press", "status": "PUBLISHED"}],
    )

    cached_store = {
        str(p1_id): {
            "passageId": str(p1_id),
            "displayReference": "BG 1.1",
            "language": "te",
            "translatedText": "కాష్డ్ మొదటి శ్లోకం.",
            "explanation": "వివరణ 1.",
        }
    }

    def fake_get_bulk(ids, lang, cache_version="v3_explained"):
        return {pid: cached_store[pid] for pid in ids if pid in cached_store}

    def fake_translate_batch(items, target_language, force_ai=True, strict_llm=False):
        out = []
        for item in items:
            pid = item["passageId"]
            rec = {
                "passageId": pid,
                "displayReference": item["displayReference"],
                "language": target_language,
                "translatedText": f"అర్థం {item['displayReference']}",
                "explanation": f"వివరణ {item['displayReference']}",
                "isAiGenerated": True,
            }
            cached_store[pid] = rec
            out.append(rec)
        return out

    from app.db.mongo import mongo_repo
    from app.services.translator import translator

    out_dir = tmp_path / "corpus"
    with patch.object(mongo_repo, "db", fake_db), patch.object(
        mongo_repo, "get_cached_ai_translations_bulk", side_effect=fake_get_bulk
    ), patch.object(translator, "translate_batch", side_effect=fake_translate_batch) as mock_batch:
        # 1. Dry run counts 1 cached & 1 uncached without calling translate_batch or writing files
        dry_args = SimpleNamespace(
            slug="bhagavad-gita",
            preset=None,
            all=False,
            chapters="1",
            limit_chapters=None,
            languages="te",
            batch_size=12,
            rpm=0.0,
            max_batches=None,
            allow_fallback=False,
            dry_run=True,
            export_only=False,
            skip_export=False,
            out_dir=str(out_dir),
        )
        dry_summary = run_pipeline(dry_args)
        assert dry_summary["alreadyCached"] == 1
        assert dry_summary["uncachedBefore"] == 1
        assert dry_summary["translatedNow"] == 0
        assert mock_batch.call_count == 0
        assert not out_dir.exists()

        # 2. Live offline run translates ONLY uncached p2_id and writes static JSON files
        run_args = SimpleNamespace(**{**vars(dry_args), "dry_run": False})
        run_summary = run_pipeline(run_args)
        assert run_summary["translatedNow"] == 1
        assert mock_batch.call_count == 1
        sent_items = mock_batch.call_args.kwargs["items"]
        assert len(sent_items) == 1 and sent_items[0]["passageId"] == str(p2_id)

    # Verify exported static CDN JSON bundles
    manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["scriptures"][0]["slug"] == "bhagavad-gita"
    assert manifest["scriptures"][0]["chapters"]["1"] == ["te"]

    meta = json.loads((out_dir / "bhagavad-gita" / "meta.json").read_text(encoding="utf-8"))
    assert meta["scripture"]["title"] == "Bhagavad Gita"

    ch1 = json.loads((out_dir / "bhagavad-gita" / "ch-1.json").read_text(encoding="utf-8"))
    assert len(ch1["passages"]) == 2

    ch1_te = json.loads((out_dir / "bhagavad-gita" / "ch-1-te.json").read_text(encoding="utf-8"))
    assert ch1_te["count"] == 2
    assert len(ch1_te["translations"]) == 2
    assert ch1_te["translations"][0]["displayReference"] == "BG 1.1"
    assert ch1_te["translations"][1]["displayReference"] == "BG 1.2"


def test_duplicate_chapters_pick_active_edition_and_largest_passage_set(tmp_path):
    sc_id = ObjectId()
    ed_default = ObjectId()
    ed_draft = ObjectId()
    ch1_full = ObjectId()
    ch1_small_dup = ObjectId()
    ch1_draft = ObjectId()

    p_ids_full = [ObjectId(), ObjectId(), ObjectId()]
    p_id_dup = ObjectId()
    p_id_draft = ObjectId()

    fake_db = _FakeDb(
        scriptures=[
            {"_id": sc_id, "slug": "bhagavad-gita", "title": "Bhagavad Gita", "status": "PUBLISHED"}
        ],
        editions=[
            {"_id": ed_default, "scriptureId": sc_id, "name": "Complete", "isDefault": True, "status": "PUBLISHED"},
            {"_id": ed_draft, "scriptureId": sc_id, "name": "Draft", "isDefault": False, "status": "DRAFT"},
        ],
        chapters=[
            {"_id": ch1_small_dup, "scriptureId": sc_id, "editionId": ed_default, "chapterNumber": 1, "title": "Ch 1 Short"},
            {"_id": ch1_full, "scriptureId": sc_id, "editionId": ed_default, "chapterNumber": 1, "title": "Ch 1 Full"},
            {"_id": ch1_draft, "scriptureId": sc_id, "editionId": ed_draft, "chapterNumber": 1, "title": "Ch 1 Draft"},
        ],
        passages=[
            {"_id": p_id_dup, "scriptureId": sc_id, "chapterId": ch1_small_dup, "passageNumber": 1, "displayReference": "BG 1.1", "sanskritText": "s1", "status": "PUBLISHED"},
            *[
                {"_id": pid, "scriptureId": sc_id, "chapterId": ch1_full, "passageNumber": idx + 1, "displayReference": f"BG 1.{idx+1}", "sanskritText": f"v{idx+1}", "status": "PUBLISHED"}
                for idx, pid in enumerate(p_ids_full)
            ],
            {"_id": p_id_draft, "scriptureId": sc_id, "chapterId": ch1_draft, "passageNumber": 1, "displayReference": "BG 1.99", "sanskritText": "draft", "status": "PUBLISHED"},
        ],
    )

    cached_store = {
        str(pid): {
            "passageId": str(pid),
            "displayReference": f"BG 1.{idx+1}",
            "language": "te",
            "translatedText": f"తెలుగు {idx+1}",
            "explanation": f"వివరణ {idx+1}",
        }
        for idx, pid in enumerate(p_ids_full)
    }

    from app.db.mongo import mongo_repo

    out_dir = tmp_path / "corpus_dedup"
    with patch.object(mongo_repo, "db", fake_db), patch.object(
        mongo_repo,
        "get_cached_ai_translations_bulk",
        side_effect=lambda ids, lang, cache_version="v3_explained": {
            pid: cached_store[pid] for pid in ids if pid in cached_store
        },
    ):
        args = SimpleNamespace(
            slug="bhagavad-gita",
            preset=None,
            all=False,
            chapters="1",
            limit_chapters=None,
            languages="te",
            batch_size=12,
            rpm=0.0,
            max_batches=None,
            allow_fallback=False,
            dry_run=False,
            export_only=True,
            skip_export=False,
            out_dir=str(out_dir),
        )
        summary = run_pipeline(args)

    assert summary["alreadyCached"] == 3
    assert summary["uncachedBefore"] == 0
    ch1_json = json.loads((out_dir / "bhagavad-gita" / "ch-1.json").read_text(encoding="utf-8"))
    assert len(ch1_json["passages"]) == 3
    ch1_te = json.loads((out_dir / "bhagavad-gita" / "ch-1-te.json").read_text(encoding="utf-8"))
    assert ch1_te["count"] == 3
