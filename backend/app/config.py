from functools import lru_cache
from pathlib import Path
from typing import Annotated, Self

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]

MIN_SECRET_LENGTH = 32
PLACEHOLDER_WORDS = ("change-me", "change_me", "changeme", "replace-me", "placeholder", "your-secret")


class Settings(BaseSettings):
    """All runtime configuration, read from environment variables or backend/.env."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        # A rejected value may be a password or a key: never print it at startup.
        hide_input_in_errors=True,
    )

    mongo_uri: str = "mongodb://localhost:27017"
    mongo_db: str = "sikka"

    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 8 * 60

    # Comma-separated list, e.g. "http://localhost:5173,https://inzhamed.github.io"
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]

    # Header in which the hosting proxy puts the visitor's address, e.g. "CF-Connecting-IP".
    # Empty means "use the address of the connection": safe everywhere, but behind a proxy all
    # visitors then share one limit. Only name a header that the proxy always overwrites or
    # appends to, otherwise visitors can write their own address and escape the limits.
    client_ip_header: str = ""
    # For a header holding a list (X-Forwarded-For): which entry to use, counted from the
    # right. 1 is the address seen by the proxy closest to this server.
    client_ip_hops: int = Field(1, ge=1)

    models_dir: Path = BACKEND_DIR / "models"
    rail_model_file: str = "rails.onnx"
    defect_model_file: str = "defects.onnx"
    rail_confidence: float = 0.30
    defect_confidence: float = 0.25
    # Gray padding kept around the rail image inside the defect model's canvas.
    # Chosen on the validation split; see ml/README.md.
    defect_border_px: int = 32
    nms_iou: float = 0.45
    # 0 lets ONNX Runtime use every core. One thread suits a small shared CPU.
    onnx_threads: int = Field(1, ge=0)
    # The arena keeps freed memory for the next run: slightly faster, but it never shrinks.
    onnx_memory_arena: bool = False
    # Photos waiting behind the one being inspected. More than this get a 503.
    inference_queue_size: int = Field(8, ge=0)

    # Bodies being received at the same time. Each uses a connection and up to 1 MB of memory.
    max_parallel_uploads: int = Field(12, ge=1)

    max_upload_mb: int = Field(10, ge=1)
    analysis_ttl_minutes: int = Field(60, ge=1)

    # Password-less demo access for portfolio visitors.
    demo_enabled: bool = True
    demo_ttl_hours: int = Field(24, ge=1)
    demo_analyses_per_hour: int = Field(30, ge=0)
    # All visitors together. Protects the free 512 MB database when the per-visitor limit is dodged:
    # one inspection stores at most 330 KB (app/images.py), so a day of them stays under 330 MB.
    demo_analyses_per_day_total: int = Field(1000, ge=0)

    # Fill the map with labelled sample records, and move their dates forward every day.
    seed_sample_data: bool = False

    # When set, an admin account is created on startup if no admin exists yet.
    admin_email: str = ""
    admin_password: str = ""
    admin_name: str = "Administrator"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("jwt_secret")
    @classmethod
    def _strong_secret(cls, value: str) -> str:
        weak = (
            len(value) < MIN_SECRET_LENGTH
            or len(set(value)) < 10
            or any(word in value.lower() for word in PLACEHOLDER_WORDS)
        )
        if weak:
            raise ValueError(
                f"JWT_SECRET must be a random value of at least {MIN_SECRET_LENGTH} characters. Generate one with: "
                'python -c "import secrets; print(secrets.token_urlsafe(48))"'
            )
        return value

    @field_validator("admin_email")
    @classmethod
    def _normalise_email(cls, value: str) -> str:
        return value.strip().lower()

    @model_validator(mode="after")
    def _admin_account_is_usable(self) -> Self:
        if bool(self.admin_email) != bool(self.admin_password):
            raise ValueError("Set both ADMIN_EMAIL and ADMIN_PASSWORD, or neither")
        if self.admin_password:
            if not 8 <= len(self.admin_password.encode()) <= 72:
                raise ValueError("ADMIN_PASSWORD must be between 8 and 72 bytes long")
            if any(word in self.admin_password.lower() for word in PLACEHOLDER_WORDS):
                raise ValueError("ADMIN_PASSWORD is still a placeholder, choose a real one")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
