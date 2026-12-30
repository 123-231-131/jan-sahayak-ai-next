from __future__ import annotations

from pathlib import Path
from typing import List

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"
ML_DIR = BACKEND_DIR / "ml"
ARTIFACTS_DIR = ML_DIR / "artifacts"
DIALECT_AUDIO_DIR = DATA_DIR / "dialects" / "audio"
SAMPLE_DOCS_DIR = DATA_DIR / "sample_docs"


def _restore_split_asset(filename: str) -> None:
    """Reassemble large UTF-8 data files stored as ordered Git-safe shards."""
    target = DATA_DIR / filename
    parts = sorted((DATA_DIR / ".split-assets").glob(filename + ".part-*"))
    if not target.exists() and parts:
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("w", encoding="utf-8", newline="") as output:
            for part in parts:
                output.write(part.read_text(encoding="utf-8"))


_restore_split_asset("schemes.json")
_restore_split_asset("cleaned_schemes.csv")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # BHASHINI (ULCA + Dhruva)
    bhashini_user_id: str = ""
    bhashini_api_key: str = ""
    bhashini_pipeline_id: str = "64392f96daac500b55c543cd"
    bhashini_config_url: str = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline"
    bhashini_inference_url: str = "https://dhruva-api.bhashini.gov.in/services/inference/pipeline"
    bhashini_timeout_seconds: float = 20.0
    bhashini_max_retries: int = 2

    # Optional AI4Bharat IndicConformer local/private adapter
    indicconformer_local_enabled: bool = False
    indicconformer_endpoint_url: str = ""
    indicconformer_model_path: str = ""

    # Gemini (Primary LLM)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_timeout_seconds: float = 20.0

    # Groq (Optional Backup LLM — triggered on Gemini 429 / 5xx / timeout)
    groq_api_key: str = ""
    groq_model: str = "qwen/qwen3.8-27b"
    groq_base_url: str = "https://api.groq.com/openai/v1/chat/completions"
    groq_timeout_seconds: float = 20.0

    # Lightweight Security & Moderation
    enable_moderation: bool = True

    # Audio & Dialect thresholds
    max_audio_size_mb: int = 15
    min_audio_duration_sec: float = 0.3
    max_audio_duration_sec: float = 120.0
    dialect_confidence_threshold: float = 0.55
    dialect_top2_margin_threshold: float = 0.12
    dialect_acoustic_weight: float = 0.55

    # Optional TTS fallback
    enable_edge_tts_fallback: bool = True

    # Local Prototype Authentication
    auth_secret: str = ""
    auth_token_ttl_hours: int = 24
    admin_api_key: str = ""

    # Live Web Search (Waterfall: Tavily -> Serper -> Gemini Grounding)
    search_provider: str = "auto"  # auto | tavily | serper | gemini_grounding | off
    tavily_api_key: str = ""
    serper_api_key: str = ""
    web_search_cache_ttl_hours: int = 24
    web_search_timeout_seconds: float = 12.0

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        """Fail fast when production secrets or browser-origin policy are unsafe."""
        if self.app_env.strip().lower() in {"production", "prod"}:
            problems: list[str] = []
            if len(self.auth_secret.strip()) < 32:
                problems.append("AUTH_SECRET must contain at least 32 characters")
            if len(self.admin_api_key.strip()) < 32:
                problems.append("ADMIN_API_KEY must contain at least 32 characters")
            origins = self.cors_origins
            if not origins or "*" in origins or any(not origin.lower().startswith("https://") for origin in origins):
                problems.append("ALLOWED_ORIGINS must contain only explicit HTTPS origins")
            if not self.enable_moderation:
                problems.append("ENABLE_MODERATION must be true")
            if problems:
                raise ValueError("Invalid production configuration: " + "; ".join(problems))
        return self

    @property
    def web_search_configured(self) -> bool:
        return bool(self.tavily_api_key.strip() or self.serper_api_key.strip())

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def bhashini_configured(self) -> bool:
        return bool(self.bhashini_user_id.strip() and self.bhashini_api_key.strip())

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def groq_configured(self) -> bool:
        return bool(self.groq_api_key.strip())

    @property
    def indicconformer_configured(self) -> bool:
        return bool(
            self.indicconformer_local_enabled
            and (self.indicconformer_endpoint_url.strip() or self.indicconformer_model_path.strip())
        )


settings = Settings()
