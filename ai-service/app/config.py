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

    # Optional LLM API keys for direct native-quality Indian-language meanings & explanations
    google_api_key: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: Optional[str] = None
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    groq_api_key: Optional[str] = None
    groq_model: str = "llama-3.3-70b-versatile"

    # Local zero-cost Ollama fallback for clear everyday explanation synthesis
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "llama3.2:latest"

    # Optional Vāgdhenu (IISc meter-aware Sanskrit chanting) endpoint & local cache directory
    vagdhenu_url: Optional[str] = None
    vagdhenu_hf_token: Optional[str] = None
    vagdhenu_audio_dir: str = "./static_chant_cache"
    vagdhenu_timeout_seconds: float = 110.0

    @property
    def resolved_gemini_key(self) -> Optional[str]:
        return self.google_api_key or self.gemini_api_key


settings = Settings()
