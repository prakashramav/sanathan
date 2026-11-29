import logging
from qdrant_client import QdrantClient
from qdrant_client.http import models
from llama_index.core import VectorStoreIndex, StorageContext
from llama_index.vector_stores.qdrant import QdrantVectorStore as LlamaQdrantVectorStore
from app.config import settings
from app.services.embeddings import embedder

logger = logging.getLogger(__name__)


class QdrantLlamaStore:
    """
    Manages the Qdrant vector database wrapped cleanly with LlamaIndex's QdrantVectorStore
    and VectorStoreIndex.
    """

    def __init__(self):
        if not settings.qdrant_url or settings.qdrant_url == ":memory:":
            logger.info("Initializing in-memory Qdrant client for LlamaIndex")
            self.client = QdrantClient(location=":memory:")
        elif settings.qdrant_url.startswith("http"):
            logger.info(f"Connecting Qdrant client to {settings.qdrant_url}")
            self.client = QdrantClient(
                url=settings.qdrant_url,
                api_key=settings.qdrant_api_key,
            )
        else:
            logger.info(f"Initializing local persistent Qdrant client at {settings.qdrant_url}")
            self.client = QdrantClient(path=settings.qdrant_url)

        self._ensure_collection()
        self.llama_store = LlamaQdrantVectorStore(
            client=self.client,
            collection_name=settings.collection_name,
        )
        self.storage_context = StorageContext.from_defaults(vector_store=self.llama_store)
        self.index: VectorStoreIndex | None = None

    def _ensure_collection(self):
        collections = self.client.get_collections().collections
        exists = any(c.name == settings.collection_name for c in collections)
        if not exists:
            logger.info(f"Creating Qdrant collection '{settings.collection_name}' (dim={embedder.dimension})")
            self.client.create_collection(
                collection_name=settings.collection_name,
                vectors_config=models.VectorParams(
                    size=embedder.dimension,
                    distance=models.Distance.COSINE,
                ),
            )

    def reset_collection(self):
        try:
            self.client.delete_collection(collection_name=settings.collection_name)
        except Exception:
            pass
        self._ensure_collection()
        self.llama_store = LlamaQdrantVectorStore(
            client=self.client,
            collection_name=settings.collection_name,
        )
        self.storage_context = StorageContext.from_defaults(vector_store=self.llama_store)

    def build_index(self, nodes: list) -> VectorStoreIndex:
        self.reset_collection()
        self.index = VectorStoreIndex(
            nodes=nodes,
            storage_context=self.storage_context,
            embed_model=embedder,
            show_progress=False,
        )
        return self.index


vector_store = QdrantLlamaStore()
