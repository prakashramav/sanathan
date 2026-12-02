import json
import os
import uuid
import logging
from typing import List, Dict, Any, Optional
from llama_index.core.schema import TextNode
from app.db.vector_store import vector_store
from app.db.mongo import mongo_repo
from app.services.embeddings import embedder
from app.services.normalizer import normalize_sanskrit, devanagari_telugu_phonetic_fold

logger = logging.getLogger(__name__)

STOP_WORDS = {
    "what", "does", "the", "is", "are", "was", "were", "of", "in", "and", "to", "for",
    "a", "an", "on", "with", "as", "at", "by", "this", "that", "from", "how", "why",
    "when", "where", "who", "whom", "tell", "explain", "meaning", "mean", "about",
    "provide", "give", "show", "me", "us", "you", "your", "please", "according", "say",
    "says", "said", "talk", "talks", "can", "could", "would", "should", "into", "through",
    "between", "their", "its", "his", "her", "all", "one", "verse", "shloka", "mantra",
    "scripture", "scriptures", "text", "texts", "original", "philosophical", "essence",
    # Hindi/Telugu common function words
    "क्या", "है", "हैं", "में", "के", "की", "का", "को", "से", "पर", "और", "विषय", "गया", "कहा",
    "ఏమిటి", "యొక్క", "లో", "లోని", "గురించి", "మరియు", "అర్థం", "తాత్పర్యం",
}

CONCEPT_TAGS_MAP = {
    "BG 1.1": "dharmakshetra kurukshetra dhritarashtra sanjaya pandavas kauravas war battlefield",
    "BG 1.47": "arjuna grief sorrow despondency vishada放下 bow gandiva chariot",
    "BG 2.11": "grief grieve sorrow panditas wise living dead sankhya",
    "BG 2.20": "atman soul self unborn eternal immortal deathless body slain ajah nityah sasvata",
    "BG 2.47": "nishkama karma action duty fruit outcome non-attachment karmanye vadhikaraste phalesu",
    "BG 2.48": "samatva yoga equanimity balanced success failure yogasthah",
    "BG 2.71": "peace shanti desireless egoless nirmamo nirahankarah",
    "BG 4.7": "dharma decline adharma avatara manifestation yadavas bharata yuge",
    "BG 4.8": "dharma protection virtuous wicked avatara paritranaya sadhunam yuge yuge",
    "Isha Up. 1": "isha upanishad ishavasya first prathama modati mantra lord pervades renunciation tena tyaktena wealth covet",
    "Isha Up. 2": "karma action hundred years clinging work duty kurvanneveha",
    "Isha Up. 6": "all beings self atman non-hatred unity oneness sarvabhutesu",
    "Isha Up. 7": "unity oneness delusion sorrow mohah shokah ekatvam atman",
    "Isha Up. 9": "vidya avidya darkness ignorance ritual knowledge synthesize",
    "Isha Up. 10": "vidya avidya distinct result wise teachers",
    "Isha Up. 11": "vidya avidya immortality death amritam righteous action synthesize",
    "Isha Up. 15": "truth golden vessel hiranmayena patrena pushan uncover vision",
    "Isha Up. 16": "pushan sun cosmic purusha soham asmiauspicious radiance",
    "Isha Up. 18": "agni righteous path supatha remove sin salutations",
    "RV 3.62.10": "gayatri mantra rigveda savitr radiance intellect dhiyo yo nah pracodayat vishvamitra",
}


class ScriptureRetriever:
    """
    LlamaIndex + Qdrant hierarchical retriever for authentic Sanatana Dharma scriptures.
    Structured chunks preserve [Scripture > Chapter > Verse > Translations > Commentaries > Edition].
    """

    def __init__(self):
        self._indexed = False
        self._passages_by_ref: Dict[str, Dict[str, Any]] = {}
        self._llama_retriever = None

    def _passage_to_node(self, p: Dict[str, Any]) -> TextNode:
        disp_ref = p.get("displayReference", "")
        concept_tags = CONCEPT_TAGS_MAP.get(disp_ref, "")
        edition = p.get("edition", {})

        corpus_parts = [
            disp_ref,
            p.get("scripture", ""),
            p.get("scriptureTransliterated", ""),
            p.get("scriptureSanskrit", ""),
            p.get("chapterTitle", ""),
            f"Chapter {p.get('chapterNumber', '')}",
            p.get("meter", ""),
            concept_tags,
            p.get("sanskritText", ""),
            p.get("transliteration", ""),
            p.get("teluguScript", ""),
        ]
        for t in p.get("translations", []):
            corpus_parts.append(t.get("translatedText", ""))
        for c in p.get("commentaries", []):
            corpus_parts.append(c.get("commentaryText", ""))

        node_text = "\n".join(filter(None, corpus_parts))
        node_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, disp_ref or str(uuid.uuid4())))

        # Store structured metadata directly on LlamaIndex TextNode
        metadata = {
            "passageId": str(p.get("id", "")),
            "displayReference": str(disp_ref),
            "passageNumber": int(p.get("passageNumber", 1)),
            "passageType": str(p.get("passageType", "Shloka")),
            "scripture": str(p.get("scripture", "")),
            "scriptureTransliterated": str(p.get("scriptureTransliterated", "")),
            "scriptureSanskrit": str(p.get("scriptureSanskrit", "")),
            "scriptureSlug": str(p.get("scriptureSlug", "")),
            "chapterNumber": int(p.get("chapterNumber", 1)),
            "chapterTitle": str(p.get("chapterTitle", "")),
            "sanskritText": str(p.get("sanskritText", "")),
            "transliteration": str(p.get("transliteration", "")),
            "teluguScript": str(p.get("teluguScript", "")),
            "meter": str(p.get("meter", "")),
            "deity": str(p.get("deity", "")),
            "rishi": str(p.get("rishi", "")),
            "verificationStatus": str(p.get("verificationStatus", "VERIFIED")),
            "edition": edition,
            "wordByWordMeaning": p.get("wordByWordMeaning", []),
            "translations": p.get("translations", []),
            "commentaries": p.get("commentaries", []),
        }

        return TextNode(
            id_=node_id,
            text=node_text,
            metadata=metadata,
            excluded_embed_metadata_keys=[
                "wordByWordMeaning",
                "translations",
                "commentaries",
                "edition",
                "sanskritText",
                "teluguScript",
                "transliteration",
            ],
            excluded_llm_metadata_keys=["wordByWordMeaning"],
        )

    def index_scriptures(self) -> int:
        """Loads passages from MongoDB (with JSON scripture corpus fallback) and builds the LlamaIndex Qdrant index."""
        passages = mongo_repo.get_all_passages()
        fallback = self._load_fallback_passages()
        if not passages:
            passages = fallback
        elif fallback:
            fallback_by_ref = {p["displayReference"]: p for p in fallback if p.get("displayReference")}
            for p in passages:
                fb = fallback_by_ref.get(p.get("displayReference", ""))
                if fb:
                    if not p.get("commentaries") and fb.get("commentaries"):
                        p["commentaries"] = fb["commentaries"]
                    if not p.get("wordByWordMeaning") and fb.get("wordByWordMeaning"):
                        p["wordByWordMeaning"] = fb["wordByWordMeaning"]
                    if not p.get("translations") and fb.get("translations"):
                        p["translations"] = fb["translations"]

        self._passages_by_ref = {p["displayReference"]: p for p in passages if p.get("displayReference")}
        nodes = [self._passage_to_node(p) for p in passages]

        if nodes:
            index = vector_store.build_index(nodes)
            self._llama_retriever = index.as_retriever(similarity_top_k=len(nodes))
            self._indexed = True
            logger.info(f"LlamaIndex indexed {len(nodes)} scripture passages into Qdrant.")
        return len(nodes)

    def search_passages(
        self,
        query: str,
        limit: int = 4,
        score_threshold: float = 0.22,
        scripture_slug: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        if not self._indexed or self._llama_retriever is None:
            self.index_scriptures()

        if not query or not query.strip():
            return []

        raw_nodes = self._llama_retriever.retrieve(query)

        q_norm = normalize_sanskrit(query)
        q_phonetic = devanagari_telugu_phonetic_fold(q_norm)
        content_tokens = [
            t for t in q_norm.split()
            if (len(t) >= 3 or any(ch.isdigit() for ch in t)) and t not in STOP_WORDS
        ]
        phonetic_tokens = [
            t for t in q_phonetic.split()
            if len(t) >= 3 and t not in STOP_WORDS
        ]

        # Detect direct scripture citation like "BG 2.47", "Isha Up. 1", "RV 3.62.10", "Gita 2.20"
        clean_q_ref = (
            q_norm.replace("bhagavad gita", "bg")
            .replace("gita", "bg")
            .replace("isha upanishad", "ishaup")
            .replace("rigveda", "rv")
            .replace(" ", "")
            .replace(".", "")
        )

        results = []
        for node_with_score in raw_nodes:
            meta = node_with_score.node.metadata or {}
            if scripture_slug and meta.get("scriptureSlug") != scripture_slug:
                continue

            dense_score = float(node_with_score.score or 0.0)
            disp_ref = meta.get("displayReference", "")
            concept_tags = CONCEPT_TAGS_MAP.get(disp_ref, "")

            doc_text = " ".join([
                disp_ref,
                meta.get("meter", ""),
                meta.get("scripture", ""),
                meta.get("scriptureTransliterated", ""),
                meta.get("scriptureSanskrit", ""),
                meta.get("chapterTitle", ""),
                f"chapter {meta.get('chapterNumber', '')}",
                concept_tags,
                meta.get("sanskritText", ""),
                meta.get("transliteration", ""),
                meta.get("teluguScript", ""),
            ] + [t.get("translatedText", "") for t in meta.get("translations", [])]
              + [c.get("commentaryText", "") for c in meta.get("commentaries", [])])

            doc_norm = normalize_sanskrit(doc_text)
            doc_words = doc_norm.split()
            doc_phonetic = devanagari_telugu_phonetic_fold(doc_norm)
            doc_phonetic_words = doc_phonetic.split()

            def token_match_weight(tok: str, words: List[str], full_str: str) -> float:
                if any(w == tok for w in words):
                    return 1.0
                stem = tok[:6] if len(tok) >= 7 else tok
                if any(w.startswith(stem) or (len(stem) >= 6 and stem in w) for w in words):
                    return 0.65
                return 0.55 if (len(tok) >= 6 and tok in full_str) else 0.0

            # Lexical + cross-script phonetic matching (exact word hits weighted above stem hits)
            exact_score = sum(token_match_weight(tok, doc_words, doc_norm) for tok in content_tokens)
            phonetic_score = sum(token_match_weight(ptok, doc_phonetic_words, doc_phonetic) for ptok in phonetic_tokens)
            exact_hits = sum(1 for tok in content_tokens if token_match_weight(tok, doc_words, doc_norm) > 0)
            phonetic_hits = sum(1 for ptok in phonetic_tokens if token_match_weight(ptok, doc_phonetic_words, doc_phonetic) > 0)

            total_tok_denom = max(len(content_tokens), len(phonetic_tokens), 1)
            best_hits = max(exact_hits, phonetic_hits)
            best_weighted = max(exact_score, phonetic_score)
            overlap_ratio = best_hits / total_tok_denom

            lexical_boost = (best_weighted / total_tok_denom) * 0.55
            if meta.get("commentaries"):
                lexical_boost += 0.05

            # Reference match boost
            clean_disp = disp_ref.lower().replace(" ", "").replace(".", "")
            is_ref_match = bool(clean_q_ref and (clean_q_ref in clean_disp or clean_disp in clean_q_ref))
            if is_ref_match:
                lexical_boost += 0.70

            # Anti-hallucination / Out-of-corpus gate:
            # Prevents coincidental 1-word matches (e.g. 'light' in 'speed of light in general relativity')
            # from returning fabricated scriptural relevance.
            if not is_ref_match and content_tokens:
                if best_hits == 0:
                    continue
                if overlap_ratio < 0.34 and best_hits < 2:
                    continue
                if len(content_tokens) >= 4 and overlap_ratio < 0.45:
                    continue

            combined_score = round(dense_score + lexical_boost, 4)
            if combined_score >= score_threshold:
                results.append({
                    "score": combined_score,
                    "denseScore": round(dense_score, 4),
                    "overlapCount": best_hits,
                    "passage": meta,
                })

        results.sort(key=lambda x: x["score"], reverse=True)
        return results[:limit]

    def get_by_reference(self, reference: str) -> Optional[Dict[str, Any]]:
        if not self._indexed:
            self.index_scriptures()

        target = normalize_sanskrit(reference).replace("bhagavad gita", "bg").replace("gita", "bg").replace(" ", "").replace(".", "")
        for ref, passage in self._passages_by_ref.items():
            clean_ref = ref.lower().replace(" ", "").replace(".", "")
            if clean_ref == target or target == clean_ref:
                return passage

        results = self.search_passages(query=reference, limit=5, score_threshold=0.05)
        for r in results:
            disp = r["passage"]["displayReference"].lower().replace(" ", "").replace(".", "")
            if target in disp or disp in target:
                return r["passage"]

        # Direct MongoDB lookup for passages beyond the startup Qdrant subset
        direct = mongo_repo.get_passage_by_id_or_ref(reference=reference)
        if direct:
            return direct
        return None

    def _load_fallback_passages(self) -> List[Dict[str, Any]]:
        passages = []
        scriptures_dir = os.path.join(os.path.dirname(__file__), "..", "..", "..", "data", "scriptures")
        if not os.path.exists(scriptures_dir):
            return passages

        for fname in ["isha-upanishad.json", "bhagavad-gita-core.json", "rigveda-samhita.json"]:
            fpath = os.path.join(scriptures_dir, fname)
            if os.path.exists(fpath):
                with open(fpath, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    scrip_title = data.get("scripture", {}).get("title", "")
                    scrip_trans = data.get("scripture", {}).get("transliteratedTitle", "")
                    scrip_sanskrit = data.get("scripture", {}).get("sanskritTitle", "")
                    scrip_slug = data.get("scripture", {}).get("slug", "")
                    ed = data.get("edition", {})
                    for ch in data.get("chapters", []):
                        for p in ch.get("passages", []):
                            passages.append({
                                "displayReference": p.get("displayReference"),
                                "passageNumber": p.get("passageNumber", 1),
                                "passageType": p.get("passageType", "Shloka"),
                                "sanskritText": p.get("sanskritText", ""),
                                "transliteration": p.get("transliteration", ""),
                                "teluguScript": p.get("teluguScript", ""),
                                "meter": p.get("meter", ""),
                                "deity": p.get("deity", ""),
                                "rishi": p.get("rishi", ""),
                                "verificationStatus": ed.get("verificationStatus", "VERIFIED"),
                                "scripture": scrip_title,
                                "scriptureTransliterated": scrip_trans,
                                "scriptureSanskrit": scrip_sanskrit,
                                "scriptureSlug": scrip_slug,
                                "chapterNumber": ch.get("chapterNumber", 1),
                                "chapterTitle": ch.get("title", ""),
                                "edition": {
                                    "name": ed.get("name", "Standard Critical Edition"),
                                    "editor": ed.get("editor", ""),
                                    "publisher": ed.get("publisher", ""),
                                    "publicationYear": ed.get("publicationYear"),
                                    "copyrightStatus": ed.get("copyrightStatus", "PUBLIC_DOMAIN"),
                                    "spdxLicenseId": ed.get("spdxLicenseId", "CC-PD-Mark"),
                                },
                                "wordByWordMeaning": p.get("wordByWordMeaning", []),
                                "translations": p.get("translations", []),
                                "commentaries": p.get("commentaries", []),
                            })
        return passages


retriever = ScriptureRetriever()
