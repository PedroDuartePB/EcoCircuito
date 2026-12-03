from __future__ import annotations

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.shared.domain.auth import AuthenticatedUser, UserRole


class StrictRequestModel(BaseModel):
    """Base de DTOs de entrada rejeitando campos extras não previstos."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CitizenRegisterRequest(StrictRequestModel):
    """Contrato público de autocadastro exclusivo para CITIZEN (role proibida no payload)."""

    email: str = Field(min_length=4, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    display_name: str | None = Field(default=None, max_length=120)
    consent_privacy: bool


class LoginRequest(StrictRequestModel):
    """Contrato de autenticação por e-mail e senha."""

    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class DeleteAccountRequest(StrictRequestModel):
    """Confirmação segura de encerramento de conta do cidadão."""

    current_password: str = Field(min_length=1, max_length=128)
    confirm_deletion: bool


class CsrfTokenResponse(BaseModel):
    csrf_token: str


class AuthUserResponse(BaseModel):
    """Representação pública segura do usuário autenticado (sem PII desnecessária ou hash)."""

    id: UUID
    email: str
    display_name: str | None
    role: UserRole
    email_verified: bool
    managed_point_ids: list[UUID] = Field(default_factory=list)

    @classmethod
    def from_domain(cls, user: AuthenticatedUser) -> AuthUserResponse:
        return cls(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            role=user.role,
            email_verified=user.email_verified,
            managed_point_ids=[],
        )
