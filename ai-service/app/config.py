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

    # MongoDB & Concurrency Caps (100k-scale stability)
    mongodb_uri: str = "mongodb://localhost:27017/sanatana_dharma"
    mongo_max_pool_size: int = 50
    mongo_min_pool_size: int = 2
    translation_max_concurrency: int = 12
    vagdhenu_max_concurrency: int = 4
    vagdhenu_cache_max_mb: int = 4096

    # Optional LLM API keys for direct native-quality Indian-language meanings & explanations
    google_api_key: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: Optional[str] = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    groq_api_key: Optional[str] = None
    groq_model: str = "llama-3.3-70b-versatile"

    # Optional Vāgdhenu (IISc meter-aware Sanskrit chanting) endpoint & local cache directory
    vagdhenu_url: Optional[str] = None
    vagdhenu_hf_token: Optional[str] = None
    vagdhenu_audio_dir: str = "./static_chant_cache"
    vagdhenu_timeout_seconds: float = 110.0

    @property
    def resolved_gemini_key(self) -> Optional[str]:
        return self.google_api_key or self.gemini_api_key


settings = Settings()
