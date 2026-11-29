import hashlib
import math
from typing import List, Any
from llama_index.core.embeddings import BaseEmbedding
from app.services.normalizer import normalize_sanskrit, devanagari_telugu_phonetic_fold


class SanatanaLlamaEmbedding(BaseEmbedding):
    """
    LlamaIndex-compatible deterministic cross-script multilingual dense embedder (384 dims).
    Combines normalized word unigrams/bigrams, phonetic-folded Devanagari/Telugu->Latin syllables,
    and subword character n-grams so queries in Sanskrit, IAST, Telugu, Hindi, and English align.
    """
    dimension: int = 384

    def __init__(self, **kwargs: Any):
        super().__init__(**kwargs)

    @classmethod
    def class_name(cls) -> str:
        return "SanatanaLlamaEmbedding"

    def _hash_bucket(self, token: str) -> int:
        return int(hashlib.md5(token.encode("utf-8")).hexdigest(), 16) % self.dimension

    def embed_text(self, text: str) -> List[float]:
        norm = normalize_sanskrit(text)
        if not norm:
            return [0.0] * self.dimension

        vector = [0.0] * self.dimension
        phonetic = devanagari_telugu_phonetic_fold(norm)

        # 1. Original normalized tokens + bigrams + character n-grams
        tokens = norm.split()
        for i, tok in enumerate(tokens):
            vector[self._hash_bucket(f"u:{tok}")] += 3.0
            if i < len(tokens) - 1:
                vector[self._hash_bucket(f"b:{tok}_{tokens[i+1]}")] += 2.0
            for n in (3, 4):
                for j in range(len(tok) - n + 1):
                    vector[self._hash_bucket(f"g:{tok[j:j+n]}")] += 0.9

        # 2. Cross-script phonetic syllables (Devanagari/Telugu -> ASCII Latin overlap with IAST)
        p_tokens = phonetic.split()
        for tok in p_tokens:
            if len(tok) >= 2:
                vector[self._hash_bucket(f"p:{tok}")] += 2.0
                for j in range(len(tok) - 2):
                    vector[self._hash_bucket(f"pg:{tok[j:j+3]}")] += 0.8

        magnitude = math.sqrt(sum(v * v for v in vector))
        if magnitude > 0:
            return [round(v / magnitude, 6) for v in vector]
        return [0.0] * self.dimension

    def _get_query_embedding(self, query: str) -> List[float]:
        return self.embed_text(query)

    async def _aget_query_embedding(self, query: str) -> List[float]:
        return self.embed_text(query)

    def _get_text_embedding(self, text: str) -> List[float]:
        return self.embed_text(text)

    async def _aget_text_embedding(self, text: str) -> List[float]:
        return self.embed_text(text)


embedder = SanatanaLlamaEmbedding()
