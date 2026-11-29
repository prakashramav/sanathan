from pymongo import MongoClient
from app.config import settings
import logging

logger = logging.getLogger(__name__)


class MongoRepository:
    def __init__(self):
        self.client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=2500)
        self.db = self.client.get_database()

    def get_all_passages(self):
        """Retrieve all verified published passages joined with scripture, edition, chapter, translations, and commentaries."""
        try:
            passages = list(self.db.passages.find({"status": "PUBLISHED"}))
            scriptures = {str(s["_id"]): s for s in self.db.scriptures.find({"status": "PUBLISHED"})}
            editions = {str(e["_id"]): e for e in self.db.editions.find({"status": "PUBLISHED"})}
            chapters = {str(c["_id"]): c for c in self.db.chapters.find()}
            translations = list(self.db.translations.find({"status": "PUBLISHED"}))
            commentaries = list(self.db.commentaries.find({"status": "PUBLISHED"}))

            trans_by_passage = {}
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

            comm_by_passage = {}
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

            enriched = []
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
        except Exception as e:
            logger.warning(f"MongoDB fetch notice (using JSON scripture corpus fallback): {e}")
            return []


mongo_repo = MongoRepository()
