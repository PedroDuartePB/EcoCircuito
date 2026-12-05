from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol
from uuid import UUID

from app.shared.domain.auth import UserRole

from .entities import AuthSession, UserAccount


@dataclass(frozen=True, kw_only=True)
class AccessTokenClaims:
    """Claims mínimas validadas do JWT de acesso."""

    user_id: UUID
    role: UserRole
    jti: str
    issued_at: datetime
    expires_at: datetime


@dataclass(frozen=True, kw_only=True)
class IssuedTokenPair:
    """Par de tokens emitido pelo backend (transportado exclusivamente em cookies HttpOnly)."""

    access_token: str
    access_expires_in: int
    refresh_token: str
    refresh_expires_in: int


class PasswordHasher(Protocol):
    """Porta de hashing criptográfico de senhas."""

    def hash_password(self, password: str) -> str: ...

    def verify_password(self, password: str, password_hash: str) -> bool: ...

    def dummy_verify(self) -> None: ...


class TokenService(Protocol):
    """Porta de emissão e validação de access JWT e refresh tokens opacos."""

    def create_access_token(self, *, user_id: UUID, role: UserRole) -> tuple[str, int]: ...

    def decode_access_token(self, token: str) -> AccessTokenClaims: ...

    def generate_refresh_token(self) -> str: ...

    def hash_refresh_token(self, raw_token: str) -> str: ...


class UserRepository(Protocol):
    """Porta de persistência de contas de usuário."""

    def get_by_id(self, user_id: UUID) -> UserAccount | None: ...

    def get_active_by_email(self, normalized_email: str) -> UserAccount | None: ...

    def create(
        self,
        *,
        user_id: UUID,
        email: str,
        password_hash: str,
        display_name: str | None,
        role: UserRole,
        active: bool,
        consent_privacy_at: datetime | None,
        now: datetime,
    ) -> UserAccount: ...

    def upsert_privileged(
        self,
        *,
        email: str,
        password_hash: str,
        display_name: str | None,
        role: UserRole,
        active: bool,
        now: datetime,
    ) -> tuple[UserAccount, bool]: ...

    def delete_user_hard(self, user_id: UUID) -> None: ...


class SessionRepository(Protocol):
    """Porta de persistência e rotação atômica de sessões de refresh."""

    def create_session(
        self,
        *,
        session_id: UUID,
        user_id: UUID,
        refresh_hash: str,
        refresh_family_id: UUID,
        expires_at: datetime,
        now: datetime,
    ) -> AuthSession: ...

    def get_by_refresh_hash_for_update(self, refresh_hash: str) -> AuthSession | None: ...

    def revoke_session(self, session_id: UUID, *, revoked_at: datetime) -> None: ...

    def revoke_family(self, refresh_family_id: UUID, *, revoked_at: datetime) -> None: ...

    def revoke_all_for_user(self, user_id: UUID, *, revoked_at: datetime) -> None: ...
