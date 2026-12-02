from pymongo import MongoClient, UpdateOne
from bson import ObjectId
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from app.config import settings
import logging

logger = logging.getLogger(__name__)

# Core study scriptures prioritized for fast in-memory Qdrant startup indexing
CORE_RAG_SLUGS = [
    "bhagavad-gita",
    "isha-upanishad",
    "rigveda",
    "kena-upanishad",
    "katha-upanishad",
    "mundaka-upanishad",
    "mandukya-upanishad",
]


class MongoRepository:
    def __init__(self):
        self.client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=2500)
        self.db = self.client.get_database()

    def _enrich_passages(
        self,
        passages: List[Dict[str, Any]],
        scriptures: Optional[Dict[str, Any]] = None,
        editions: Optional[Dict[str, Any]] = None,
        chapters: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        if not passages:
            return []

        passage_obj_ids = [p["_id"] for p in passages if "_id" in p]
        s_ids = list({p.get("scriptureId") for p in passages if p.get("scriptureId")})
        e_ids = list({p.get("editionId") for p in passages if p.get("editionId")})
        c_ids = list({p.get("chapterId") for p in passages if p.get("chapterId")})

        if scriptures is None:
            scriptures = {
                str(s["_id"]): s
                for s in self.db.scriptures.find({"_id": {"$in": s_ids}})
            } if s_ids else {}
        if editions is None:
            editions = {
                str(e["_id"]): e
                for e in self.db.editions.find({"_id": {"$in": e_ids}})
            } if e_ids else {}
        if chapters is None:
            chapters = {
                str(c["_id"]): c
                for c in self.db.chapters.find({"_id": {"$in": c_ids}})
            } if c_ids else {}

        translations = list(
            self.db.translations.find({"passageId": {"$in": passage_obj_ids}, "status": "PUBLISHED"})
        ) if passage_obj_ids else []
        commentaries = list(
            self.db.commentaries.find({"passageId": {"$in": passage_obj_ids}, "status": "PUBLISHED"})
        ) if passage_obj_ids else []

        trans_by_passage: Dict[str, List[Dict[str, Any]]] = {}
        for t in translations:
            pid = str(t.get("passageId"))
            trans_by_passage.setdefault(pid, []).append({
                "language": str(t.get("language", "en")),
                "translatedText": str(t.get("translatedText", "")),
                "translationType": str(t.get("translationType", "Scholarly")),
                "translator": str(t.get("translator", "Attributed Scholar")),
                "attributionSource": str(t.get("attributionSource", "")),
                "publicationYear": t.get("publicationYear"),
                "copyrightStatus": str(t.get("copyrightStatus", "PUBLIC_DOMAIN")),
                "spdxLicenseId": str(t.get("spdxLicenseId", "CC-PD-Mark")),
                "verificationStatus": str(t.get("verificationStatus", "VERIFIED")),
            })

        comm_by_passage: Dict[str, List[Dict[str, Any]]] = {}
        for c in commentaries:
            pid = str(c.get("passageId"))
            comm_by_passage.setdefault(pid, []).append({
                "language": str(c.get("language", "en")),
                "author": str(c.get("author", "")),
                "tradition": str(c.get("tradition", "")),
                "workTitle": str(c.get("workTitle", "")),
                "commentaryText": str(c.get("commentaryText", "")),
                "publisher": str(c.get("publisher", "")),
                "publicationYear": c.get("publicationYear"),
                "copyrightStatus": str(c.get("copyrightStatus", "PUBLIC_DOMAIN")),
                "spdxLicenseId": str(c.get("spdxLicenseId", "CC-PD-Mark")),
                "verificationStatus": str(c.get("verificationStatus", "VERIFIED")),
            })

        enriched: List[Dict[str, Any]] = []
        for p in passages:
            pid = str(p["_id"])
            sid = str(p.get("scriptureId"))
            eid = str(p.get("editionId"))
            cid = str(p.get("chapterId"))

            scrip = scriptures.get(sid, {})
            ed = editions.get(eid, {})
            ch = chapters.get(cid, {})

            word_list = [
                {
                    "word": str(w.get("word", "")),
                    "transliteration": str(w.get("transliteration", "")),
                    "teluguMeaning": str(w.get("teluguMeaning", "")),
                    "hindiMeaning": str(w.get("hindiMeaning", "")),
                    "englishMeaning": str(w.get("englishMeaning", "")),
                }
                for w in p.get("wordByWordMeaning", [])
            ]

            enriched.append({
                "id": pid,
                "passageNumber": int(p.get("passageNumber", 1)),
                "displayReference": str(p.get("displayReference", "")),
                "passageType": str(p.get("passageType", "Shloka")),
                "sanskritText": str(p.get("sanskritText", "")),
                "transliteration": str(p.get("transliteration", "")),
                "teluguScript": str(p.get("teluguScript", "")),
                "meter": str(p.get("meter", "")),
                "deity": str(p.get("deity", "")),
                "rishi": str(p.get("rishi", "")),
                "verificationStatus": str(p.get("verificationStatus", "VERIFIED")),
                "scripture": str(scrip.get("title", "Scripture")),
                "scriptureTransliterated": str(scrip.get("transliteratedTitle", "")),
                "scriptureSanskrit": str(scrip.get("sanskritTitle", "")),
                "scriptureSlug": str(scrip.get("slug", "")),
                "chapterNumber": int(ch.get("chapterNumber", 1)),
                "chapterTitle": str(ch.get("title", "")),
                "edition": {
                    "name": str(ed.get("name", "Standard Critical Edition")),
                    "editor": str(ed.get("editor", "")),
                    "publisher": str(ed.get("publisher", "")),
                    "publicationYear": ed.get("publicationYear"),
                    "copyrightStatus": str(ed.get("copyrightStatus", "PUBLIC_DOMAIN")),
                    "spdxLicenseId": str(ed.get("spdxLicenseId", "CC-PD-Mark")),
                },
                "wordByWordMeaning": word_list,
                "translations": trans_by_passage.get(pid, []),
                "commentaries": comm_by_passage.get(pid, []),
            })
        return enriched

    def get_all_passages(self, max_passages: int = 350):
        """Retrieve a bounded set of published passages for in-memory vector indexing."""
        try:
            scriptures_list = list(self.db.scriptures.find({"status": "PUBLISHED"}))
            scriptures = {str(s["_id"]): s for s in scriptures_list}
            if not scriptures:
                return []

            total_count = self.db.passages.estimated_document_count()
            if total_count <= max_passages:
                passages = list(self.db.passages.find({"status": "PUBLISHED"}).limit(max_passages))
                return self._enrich_passages(passages, scriptures=scriptures)

            # Large corpus guard: explicitly ensure foundational verses & core study chapters are indexed
            passages: List[Dict[str, Any]] = []
            seen_ids = set()

            for key_ref in ["BG 2.47", "BG 2.48", "BG 2.20", "RV 3.62.10", "Isha Up. 1", "Isha Up. 12"]:
                doc = self.db.passages.find_one({"displayReference": key_ref, "status": "PUBLISHED"})
                if doc and doc["_id"] not in seen_ids:
                    seen_ids.add(doc["_id"])
                    passages.append(doc)

            slug_map = {s.get("slug"): s["_id"] for s in scriptures_list}
            for slug in CORE_RAG_SLUGS:
                s_obj = slug_map.get(slug)
                if not s_obj:
                    continue
                remaining = max_passages - len(passages)
                if remaining <= 0:
                    break
                batch_limit = min(60, remaining)
                for p in self.db.passages.find({"scriptureId": s_obj, "status": "PUBLISHED"}).limit(batch_limit):
                    if p["_id"] not in seen_ids:
                        seen_ids.add(p["_id"])
                        passages.append(p)

            return self._enrich_passages(passages, scriptures=scriptures)
        except Exception as e:
            logger.warning(f"MongoDB fetch notice (using JSON scripture corpus fallback): {e}")
            return []

    def get_passage_by_id_or_ref(
        self,
        passage_id: Optional[str] = None,
        reference: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Direct O(1)/indexed lookup across all passages for translate-passage."""
        try:
            doc = None
            if passage_id and ObjectId.is_valid(passage_id):
                doc = self.db.passages.find_one({"_id": ObjectId(passage_id), "status": "PUBLISHED"})
            if doc is None and reference:
                doc = self.db.passages.find_one({"displayReference": reference.strip(), "status": "PUBLISHED"})
                if doc is None:
                    doc = self.db.passages.find_one(
                        {"displayReference": {"$regex": f"^{reference.strip()}$", "$options": "i"}, "status": "PUBLISHED"}
                    )
            if not doc:
                return None
            enriched = self._enrich_passages([doc])
            return enriched[0] if enriched else None
        except Exception as e:
            logger.warning(f"Direct passage lookup notice: {e}")
            return None

    def get_passages_by_ids_bulk(
        self,
        passage_ids: Optional[List[str]] = None,
        references: Optional[List[str]] = None,
    ) -> Dict[str, Dict[str, Any]]:
        """Bulk fetch and enrich multiple passages in minimal MongoDB round-trips."""
        result: Dict[str, Dict[str, Any]] = {}
        try:
            oids = [
                ObjectId(str(pid))
                for pid in (passage_ids or [])
                if pid and ObjectId.is_valid(str(pid))
            ]
            clean_refs = [str(r).strip() for r in (references or []) if r and str(r).strip()]

            or_clauses: List[Dict[str, Any]] = []
            if oids:
                or_clauses.append({"_id": {"$in": oids}})
            if clean_refs:
                or_clauses.append({"displayReference": {"$in": clean_refs}})
            if not or_clauses:
                return result

            query: Dict[str, Any] = {"status": "PUBLISHED"}
            if len(or_clauses) == 1:
                query.update(or_clauses[0])
            else:
                query["$or"] = or_clauses

            raw_docs = list(self.db.passages.find(query))
            if not raw_docs:
                return result

            enriched = self._enrich_passages(raw_docs)
            for item in enriched:
                if item.get("id"):
                    result[str(item["id"])] = item
                if item.get("displayReference"):
                    result[str(item["displayReference"])] = item
            return result
        except Exception as e:
            logger.warning(f"Bulk passage lookup notice: {e}")
            return result

    def get_cached_ai_translation(
        self, passage_id: str, language: str, cache_version: str = "v3_explained"
    ) -> Optional[Dict[str, Any]]:
        try:
            return self.db.ai_translations_cache.find_one(
                {"passageId": str(passage_id), "language": str(language), "cacheVersion": cache_version},
                {"_id": 0},
            )
        except Exception as e:
            logger.debug(f"AI translation cache read notice: {e}")
            return None

    def get_cached_ai_translations_bulk(
        self, passage_keys: List[str], language: str, cache_version: str = "v3_explained"
    ) -> Dict[str, Dict[str, Any]]:
        clean_keys = [str(k) for k in passage_keys if k]
        if not clean_keys:
            return {}
        try:
            cursor = self.db.ai_translations_cache.find(
                {
                    "passageId": {"$in": clean_keys},
                    "language": str(language),
                    "cacheVersion": cache_version,
                },
                {"_id": 0},
            )
            return {str(doc["passageId"]): doc for doc in cursor if doc.get("passageId")}
        except Exception as e:
            logger.debug(f"AI translation bulk cache read notice: {e}")
            return {}

    def save_cached_ai_translation(self, entry: Dict[str, Any]) -> None:
        try:
            payload = dict(entry)
            payload["updatedAt"] = datetime.now(timezone.utc)
            self.db.ai_translations_cache.update_one(
                {"passageId": str(entry["passageId"]), "language": str(entry["language"])},
                {"$set": payload},
                upsert=True,
            )
        except Exception as e:
            logger.debug(f"AI translation cache write notice: {e}")

    def save_cached_ai_translations_bulk(self, entries: List[Dict[str, Any]]) -> None:
        if not entries:
            return
        try:
            now = datetime.now(timezone.utc)
            ops = []
            for entry in entries:
                if not entry.get("passageId") or not entry.get("language"):
                    continue
                payload = dict(entry)
                payload["updatedAt"] = now
                ops.append(
                    UpdateOne(
                        {"passageId": str(entry["passageId"]), "language": str(entry["language"])},
                        {"$set": payload},
                        upsert=True,
                    )
                )
            if ops:
                self.db.ai_translations_cache.bulk_write(ops, ordered=False)
        except Exception as e:
            logger.debug(f"AI translation bulk cache write notice: {e}")


mongo_repo = MongoRepository()
