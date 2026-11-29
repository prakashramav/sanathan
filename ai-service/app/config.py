from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Optional


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="allow")

    app_name: str = "Sanatana Dharma AI Service"
    environment: str = "development"
    port: int = 8000
    host: str = "0.0.0.0"

    # Internal shared secret between Express API gateway and Python AI service
    ai_service_key: str = "dev_internal_ai_service_key_2026"
    require_service_token: bool = False

    # MongoDB
    mongodb_uri: str = "mongodb://localhost:27017/sanatana_dharma"

    # Qdrant Vector Store (":memory:", local directory path, or http://qdrant:6333)
    qdrant_url: Optional[str] = ":memory:"
    qdrant_api_key: Optional[str] = None
    collection_name: str = "sanatana_scriptures"

    # Optional Gemini LLM synthesis (uses deterministic source-grounded synthesizer when unset)
    google_api_key: Optional[str] = None
    gemini_model: str = "gemini-2.5-flash"

    # Strict Grounding Controls
    similarity_threshold: float = 0.18
    max_retrieved_passages: int = 5


settings = Settings()
