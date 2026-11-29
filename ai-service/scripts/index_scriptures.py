"""
CLI script to extract verified scripture records from MongoDB (with JSON corpus fallback)
and build the LlamaIndex + Qdrant semantic vector index.

Usage:
    python scripts/index_scriptures.py
"""
import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.services.retriever import retriever

if __name__ == "__main__":
    count = retriever.index_scriptures()
    print(f"[Index Complete] Indexed {count} verified scripture passages into Qdrant via LlamaIndex.")
