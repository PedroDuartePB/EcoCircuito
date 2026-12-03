from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from app.shared.domain.auth import AuthenticatedUser, UserRole

from .errors import InvalidEmailError, WeakPasswordError

_EMAIL_REGEX = re.compile(
    r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    r"(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)

MIN_PASSWORD_LENGTH = 10
MAX_PASSWORD_LENGTH = 128

_COMMON_WEAK_PASSWORDS: frozenset[str] = frozenset(
    {
        "1234567890",
        "123456789012",
        "password123",
        "password1234",
        "admin123456",
        "qwerty12345",
        "ecocircuito123",
        "senhaforte123",
        "mudar123456",
    }
)


def normalize_email(raw_email: str) -> str:
    """Normaliza e-mail removendo espaços nas bordas e convertendo para minúsculas."""
    return raw_email.strip().lower()


def validate_email_format(raw_email: str) -> str:
    """Valida e normaliza endereço de e-mail para persistência segura."""
    normalized = normalize_email(raw_email)
    if not normalized or len(normalized) > 254 or ".." in normalized:
        raise InvalidEmailError("Informe um endereço de e-mail válido.")
    if not _EMAIL_REGEX.match(normalized):
        raise InvalidEmailError("Informe um endereço de e-mail válido.")
    return normalized


def validate_password_policy(password: str, email: str | None = None) -> None:
    """Aplica política mínima de força e limite anti-DoS para Argon2id."""
    if not isinstance(password, str):
        raise WeakPasswordError("A senha informada é inválida.")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise WeakPasswordError(
            f"A senha deve ter pelo menos {MIN_PASSWORD_LENGTH} caracteres."
        )
    if len(password) > MAX_PASSWORD_LENGTH:
        raise WeakPasswordError(
            f"A senha deve ter no máximo {MAX_PASSWORD_LENGTH} caracteres."
        )
    lowered = password.lower()
    if lowered in _COMMON_WEAK_PASSWORDS:
        raise WeakPasswordError("Escolha uma senha menos previsível.")

    has_lower = any("a" <= ch <= "z" for ch in password)
    has_upper = any("A" <= ch <= "Z" for ch in password)
    has_digit = any("0" <= ch <= "9" for ch in password)
    has_symbol = any(not ch.isalnum() for ch in password)
    if sum((has_lower, has_upper, has_digit, has_symbol)) < 3:
        raise WeakPasswordError(
            "A senha deve combinar pelo menos três tipos entre letras minúsculas, "
            "maiúsculas, números e símbolos."
        )

    if email:
        local_part = normalize_email(email).split("@", 1)[0]
        if len(local_part) >= 4 and local_part in lowered:
            raise WeakPasswordError("A senha não deve conter parte do seu e-mail.")


@dataclass(frozen=True, kw_only=True)
class UserAccount:
    """Entidade de conta de usuário persistida no schema auth."""

    id: UUID
    email: str
    password_hash: str
    display_name: str | None
    role: UserRole
    active: bool
    consent_privacy_at: datetime | None
    email_verified_at: datetime | None
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None

    def to_authenticated_user(self) -> AuthenticatedUser:
        return AuthenticatedUser(
            id=self.id,
            email=self.email,
            display_name=self.display_name,
            role=self.role,
            email_verified=self.email_verified_at is not None,
            active=self.active and self.deleted_at is None,
        )


@dataclass(frozen=True, kw_only=True)
class AuthSession:
    """Entidade de sessão associada a um refresh token opaco rotativo."""

    id: UUID
    user_id: UUID
    refresh_hash: str
    refresh_family_id: UUID
    expires_at: datetime
    revoked_at: datetime | None
    created_at: datetime
