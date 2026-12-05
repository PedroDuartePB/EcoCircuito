from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID


class UserRole(StrEnum):
    """Papéis oficiais de acesso controlados exclusivamente no servidor."""

    CITIZEN = "CITIZEN"
    POINT_MANAGER = "POINT_MANAGER"
    ADMIN = "ADMIN"


@dataclass(frozen=True, kw_only=True)
class AuthenticatedUser:
    """Identidade autenticada propagada pelas dependências de autorização."""

    id: UUID
    email: str
    display_name: str | None
    role: UserRole
    email_verified: bool
    active: bool


@dataclass(frozen=True, kw_only=True)
class UserSummary:
    """Resumo seguro de conta para consultas administrativas sem expor hash de senha."""

    id: UUID
    email: str
    display_name: str | None
    role: UserRole
    active: bool
