from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ENUM as PG_ENUM
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.auth.domain.entities import AuthSession, UserAccount
from app.shared.domain.auth import UserRole

AUTH_USER_ROLE_ENUM = PG_ENUM(
    UserRole.CITIZEN.value,
    UserRole.POINT_MANAGER.value,
    UserRole.ADMIN.value,
    name="user_role",
    schema="auth",
    create_type=False,
)


class UserModel(Base):
    """Modelo ORM da tabela auth.users."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "email = lower(btrim(email)) AND length(email) > 3",
            name="email_normalized",
        ),
        Index(
            "uq_auth_users_email_active_lower",
            text("lower(email)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index("ix_auth_users_role_active", "role", "active"),
        {"schema": "auth"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    display_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    role: Mapped[str] = mapped_column(AUTH_USER_ROLE_ENUM, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    consent_privacy_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    def to_domain(self) -> UserAccount:
        return UserAccount(
            id=self.id,
            email=self.email,
            password_hash=self.password_hash,
            display_name=self.display_name,
            role=UserRole(self.role),
            active=self.active,
            consent_privacy_at=self.consent_privacy_at,
            email_verified_at=self.email_verified_at,
            created_at=self.created_at,
            updated_at=self.updated_at,
            deleted_at=self.deleted_at,
        )


class AuthSessionModel(Base):
    """Modelo ORM da tabela auth.auth_sessions para rotação de refresh tokens."""

    __tablename__ = "auth_sessions"
    __table_args__ = (
        Index("ix_auth_sessions_user_id", "user_id"),
        Index("ix_auth_sessions_family_id", "refresh_family_id"),
        Index("ix_auth_sessions_expires_at", "expires_at"),
        {"schema": "auth"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    refresh_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    refresh_family_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self) -> AuthSession:
        return AuthSession(
            id=self.id,
            user_id=self.user_id,
            refresh_hash=self.refresh_hash,
            refresh_family_id=self.refresh_family_id,
            expires_at=self.expires_at,
            revoked_at=self.revoked_at,
            created_at=self.created_at,
        )
