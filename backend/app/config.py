from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    """All runtime configuration, read from environment variables or backend/.env."""

    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    mongo_uri: str = "mongodb://localhost:27017"
    mongo_db: str = "rail_view_guardian"

    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 8 * 60

    # Comma-separated list, e.g. "http://localhost:5173,https://inzhamed.github.io"
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    models_dir: Path = BACKEND_DIR / "models"
    rail_model_file: str = "rails.onnx"
    defect_model_file: str = "defects.onnx"
    rail_confidence: float = 0.30
    defect_confidence: float = 0.25
    # Gray padding kept around the rail image inside the defect model's canvas.
    # Chosen on the validation split; see ml/README.md.
    defect_border_px: int = 32
    nms_iou: float = 0.45

    max_upload_mb: int = 10
    analysis_ttl_minutes: int = 60

    # Password-less demo access for portfolio visitors.
    demo_enabled: bool = True
    demo_ttl_hours: int = 24
    demo_analyses_per_hour: int = 30

    # When set, an admin account is created on startup if no admin exists yet.
    admin_email: str | None = None
    admin_password: str | None = None
    admin_name: str = "Administrator"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
