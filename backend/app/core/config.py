from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

EnvironmentType = Literal["development", "test", "production"]

_UNSAFE_DEV_MARKERS: tuple[str, ...] = ("dev-only", "change-me", "unsafe")


class Settings(BaseSettings):
    """Configurações da aplicação carregadas exclusivamente de variáveis de ambiente."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: EnvironmentType = "development"
    app_name: str = "EcoCircuito API"
    app_version: str = "0.1.0"
    log_level: str = "INFO"

    database_url: str = Field(
        default="postgresql+psycopg://ecocircuito_app:dev_only_change_me_app@localhost:5432/ecocircuito"
    )
    migration_database_url: str | None = None

    jwt_secret_key: str = Field(
        default="dev-only-unsafe-secret-change-in-production-min-32-chars"
    )
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_issuer: str = "ecocircuito-api"
    jwt_audience: str = "ecocircuito-web"
    jwt_access_ttl_seconds: int = Field(default=900, ge=60, le=3600)
    refresh_token_ttl_seconds: int = Field(default=604800, ge=3600, le=2592000)

    csrf_secret_key: str = Field(
        default="dev-only-unsafe-csrf-secret-change-in-production-32c"
    )
    disposal_receipt_pepper: str | None = Field(default=None)
    disposal_claim_token_ttl_days: int = Field(default=30, ge=1, le=365)
    disposal_protocol_ttl_days: int = Field(default=30, ge=1, le=365)
    csrf_token_ttl_seconds: int = Field(default=7200, ge=300, le=86400)

    allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:5174",
            "http://127.0.0.1:5174",
        ]
    )
    trusted_proxy_cidrs: Annotated[list[str], NoDecode] = Field(default_factory=list)

    auth_rate_limit_window_seconds: int = Field(default=60, ge=10, le=3600)
    auth_rate_limit_login_max: int = Field(default=10, ge=1, le=500)
    auth_rate_limit_register_max: int = Field(default=5, ge=1, le=200)
    auth_rate_limit_refresh_max: int = Field(default=20, ge=1, le=500)
    auth_rate_limit_delete_max: int = Field(default=5, ge=1, le=100)
    search_rate_limit_window_seconds: int = Field(default=300, ge=10, le=3600)
    search_rate_limit_suggestion_max: int = Field(default=5, ge=1, le=200)
    registry_rate_limit_window_seconds: int = Field(default=300, ge=10, le=3600)
    registry_rate_limit_submit_max: int = Field(default=10, ge=1, le=200)
    registry_rate_limit_lookup_max: int = Field(default=15, ge=1, le=200)
    registry_rate_limit_claim_max: int = Field(default=8, ge=1, le=200)
    registry_rate_limit_manager_lookup_max: int = Field(default=30, ge=1, le=500)

    @field_validator("allowed_origins", "trusted_proxy_cidrs", mode="before")
    @classmethod
    def parse_allowed_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @model_validator(mode="after")
    def validate_production_security(self) -> Settings:
        if "*" in self.allowed_origins:
            raise ValueError("ALLOWED_ORIGINS não pode conter curinga '*'.")

        if self.environment == "production":
            for field_name, secret in (
                ("JWT_SECRET_KEY", self.jwt_secret_key),
                ("CSRF_SECRET_KEY", self.csrf_secret_key),
            ):
                if len(secret) < 32 or any(m in secret.lower() for m in _UNSAFE_DEV_MARKERS):
                    raise ValueError(
                        f"{field_name} insegura para ENVIRONMENT=production."
                    )
            if self.disposal_receipt_pepper is not None and (
                len(self.disposal_receipt_pepper) < 32
                or any(m in self.disposal_receipt_pepper.lower() for m in _UNSAFE_DEV_MARKERS)
            ):
                raise ValueError(
                    "DISPOSAL_RECEIPT_PEPPER insegura para ENVIRONMENT=production."
                )
            if "dev_only_change_me" in self.database_url:
                raise ValueError("DATABASE_URL não pode usar senha de exemplo em produção.")

        return self

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def effective_receipt_pepper(self) -> str:
        return self.disposal_receipt_pepper or f"receipt:{self.csrf_secret_key}"

    @property
    def access_cookie_name(self) -> str:
        return "__Host-ec_access" if self.is_production else "ec_access_dev"

    @property
    def refresh_cookie_name(self) -> str:
        return "__Host-ec_refresh" if self.is_production else "ec_refresh_dev"

    @property
    def csrf_cookie_name(self) -> str:
        return "__Host-ec_csrf" if self.is_production else "ec_csrf_dev"


@lru_cache
def get_settings() -> Settings:
    """Retorna instância cacheada de Settings."""
    return Settings()

