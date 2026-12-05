from __future__ import annotations

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.auth.domain.entities import AuthSession, UserAccount
from app.modules.auth.domain.errors import DuplicateEmailError
from app.modules.auth.infrastructure.models import AuthSessionModel, UserModel
from app.shared.domain.auth import UserRole


class SqlAlchemyUserRepository:
    """Repositório PostgreSQL para auth.users."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: UUID) -> UserAccount | None:
        stmt = select(UserModel).where(
            UserModel.id == user_id,
            UserModel.deleted_at.is_(None),
        )
        row = self._session.execute(stmt).scalar_one_or_none()
        return row.to_domain() if row else None

    def get_active_by_email(self, normalized_email: str) -> UserAccount | None:
        stmt = select(UserModel).where(
            func.lower(UserModel.email) == normalized_email.lower(),
            UserModel.deleted_at.is_(None),
        )
        row = self._session.execute(stmt).scalar_one_or_none()
        return row.to_domain() if row else None

    def list_active_by_role(self, role: UserRole) -> list[UserAccount]:
        stmt = (
            select(UserModel)
            .where(
                UserModel.role == role.value,
                UserModel.active.is_(True),
                UserModel.deleted_at.is_(None),
            )
            .order_by(UserModel.email.asc())
        )
        rows = self._session.execute(stmt).scalars().all()
        return [row.to_domain() for row in rows]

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
    ) -> UserAccount:
        model = UserModel(
            id=user_id,
            email=email,
            password_hash=password_hash,
            display_name=display_name,
            role=role.value,
            active=active,
            consent_privacy_at=consent_privacy_at,
            email_verified_at=None,
            created_at=now,
            updated_at=now,
            deleted_at=None,
        )
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            raise DuplicateEmailError(
                "Não foi possível concluir o cadastro com este e-mail."
            ) from exc
        return model.to_domain()

    def upsert_privileged(
        self,
        *,
        email: str,
        password_hash: str,
        display_name: str | None,
        role: UserRole,
        active: bool,
        now: datetime,
    ) -> tuple[UserAccount, bool]:
        existing = self._session.execute(
            select(UserModel).where(
                func.lower(UserModel.email) == email.lower(),
                UserModel.deleted_at.is_(None),
            )
        ).scalar_one_or_none()

        if existing is None:
            created = self.create(
                user_id=uuid4(),
                email=email,
                password_hash=password_hash,
                display_name=display_name,
                role=role,
                active=active,
                consent_privacy_at=None,
                now=now,
            )
            return created, True

        existing.password_hash = password_hash
        existing.role = role.value
        existing.active = active
        if display_name is not None:
            existing.display_name = display_name
        existing.updated_at = now
        self._session.flush()
        return existing.to_domain(), False

    def delete_user_hard(self, user_id: UUID) -> None:
        self._session.execute(delete(UserModel).where(UserModel.id == user_id))
        self._session.flush()


class SqlAlchemySessionRepository:
    """Repositório PostgreSQL para auth.auth_sessions com trava transacional FOR UPDATE."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def create_session(
        self,
        *,
        session_id: UUID,
        user_id: UUID,
        refresh_hash: str,
        refresh_family_id: UUID,
        expires_at: datetime,
        now: datetime,
    ) -> AuthSession:
        model = AuthSessionModel(
            id=session_id,
            user_id=user_id,
            refresh_hash=refresh_hash,
            refresh_family_id=refresh_family_id,
            expires_at=expires_at,
            revoked_at=None,
            created_at=now,
        )
        self._session.add(model)
        self._session.flush()
        return model.to_domain()

    def get_by_refresh_hash_for_update(self, refresh_hash: str) -> AuthSession | None:
        stmt = (
            select(AuthSessionModel)
            .where(AuthSessionModel.refresh_hash == refresh_hash)
            .with_for_update()
        )
        row = self._session.execute(stmt).scalar_one_or_none()
        return row.to_domain() if row else None

    def revoke_session(self, session_id: UUID, *, revoked_at: datetime) -> None:
        stmt = (
            update(AuthSessionModel)
            .where(AuthSessionModel.id == session_id, AuthSessionModel.revoked_at.is_(None))
            .values(revoked_at=revoked_at)
        )
        self._session.execute(stmt)
        self._session.flush()

    def revoke_family(self, refresh_family_id: UUID, *, revoked_at: datetime) -> None:
        stmt = (
            update(AuthSessionModel)
            .where(
                AuthSessionModel.refresh_family_id == refresh_family_id,
                AuthSessionModel.revoked_at.is_(None),
            )
            .values(revoked_at=revoked_at)
        )
        self._session.execute(stmt)
        self._session.flush()

    def revoke_all_for_user(self, user_id: UUID, *, revoked_at: datetime) -> None:
        stmt = (
            update(AuthSessionModel)
            .where(AuthSessionModel.user_id == user_id, AuthSessionModel.revoked_at.is_(None))
            .values(revoked_at=revoked_at)
        )
        self._session.execute(stmt)
        self._session.flush()
