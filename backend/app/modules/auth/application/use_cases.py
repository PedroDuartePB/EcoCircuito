from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.modules.auth.domain.entities import (
    validate_email_format,
    validate_password_policy,
)
from app.modules.auth.domain.errors import (
    AccountDeletionNotAllowedError,
    AccountDisabledError,
    ConsentRequiredError,
    DuplicateEmailError,
    InvalidCredentialsError,
    InvalidTokenError,
    TokenReuseDetectedError,
)
from app.modules.auth.domain.ports import (
    IssuedTokenPair,
    PasswordHasher,
    TokenService,
)
from app.modules.auth.infrastructure.repositories import (
    SqlAlchemySessionRepository,
    SqlAlchemyUserRepository,
)
from app.shared.domain.auth import AuthenticatedUser, UserRole, UserSummary

logger = logging.getLogger("ecocircuito.auth")


@dataclass(frozen=True, kw_only=True)
class AuthSuccessResult:
    """Resultado completo de cadastro, login ou refresh com par de tokens."""

    user: AuthenticatedUser
    tokens: IssuedTokenPair


class AuthService:
    """Casos de uso transacionais do módulo Auth seguindo Clean Architecture."""

    def __init__(
        self,
        *,
        session_factory: sessionmaker[Session],
        settings: Settings,
        password_hasher: PasswordHasher,
        token_service: TokenService,
    ) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._hasher = password_hasher
        self._tokens = token_service

    def register_citizen(
        self,
        *,
        email: str,
        password: str,
        display_name: str | None,
        consent_privacy: bool,
    ) -> AuthSuccessResult:
        if not consent_privacy:
            raise ConsentRequiredError(
                "É necessário aceitar explicitamente o aviso de privacidade para criar a conta."
            )

        normalized_email = validate_email_format(email)
        validate_password_policy(password, email=normalized_email)
        cleaned_name = display_name.strip() if display_name and display_name.strip() else None
        password_hash = self._hasher.hash_password(password)
        now = datetime.now(UTC)

        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            sessions = SqlAlchemySessionRepository(db)

            if users.get_active_by_email(normalized_email) is not None:
                raise DuplicateEmailError("Não foi possível concluir o cadastro com este e-mail.")

            user = users.create(
                user_id=uuid4(),
                email=normalized_email,
                password_hash=password_hash,
                display_name=cleaned_name,
                role=UserRole.CITIZEN,
                active=True,
                consent_privacy_at=now,
                now=now,
            )

            tokens = self._issue_new_session(
                sessions=sessions,
                user_id=user.id,
                role=user.role,
                family_id=uuid4(),
                now=now,
            )
            db.commit()

        logger.info(
            "Cadastro opcional de cidadão concluído",
            extra={"extra_data": {"event": "citizen_registered", "user_id": str(user.id)}},
        )
        return AuthSuccessResult(user=user.to_authenticated_user(), tokens=tokens)

    def login(self, *, email: str, password: str) -> AuthSuccessResult:
        normalized_email = email.strip().lower()
        now = datetime.now(UTC)

        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            sessions = SqlAlchemySessionRepository(db)

            user = users.get_active_by_email(normalized_email) if normalized_email else None
            if user is None:
                self._hasher.dummy_verify()
                raise InvalidCredentialsError("E-mail ou senha inválidos.")

            if not self._hasher.verify_password(password, user.password_hash):
                raise InvalidCredentialsError("E-mail ou senha inválidos.")

            if not user.active or user.deleted_at is not None:
                raise AccountDisabledError("Esta conta está desativada.")

            tokens = self._issue_new_session(
                sessions=sessions,
                user_id=user.id,
                role=user.role,
                family_id=uuid4(),
                now=now,
            )
            db.commit()

        logger.info(
            "Autenticação realizada",
            extra={
                "extra_data": {
                    "event": "auth_login_succeeded",
                    "user_id": str(user.id),
                    "role": user.role.value,
                }
            },
        )
        return AuthSuccessResult(user=user.to_authenticated_user(), tokens=tokens)

    def refresh_session(self, *, raw_refresh_token: str | None) -> AuthSuccessResult:
        if not raw_refresh_token:
            raise InvalidTokenError("Sessão ausente ou expirada.")

        refresh_hash = self._tokens.hash_refresh_token(raw_refresh_token)
        now = datetime.now(UTC)

        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            sessions = SqlAlchemySessionRepository(db)

            current_session = sessions.get_by_refresh_hash_for_update(refresh_hash)
            if current_session is None:
                raise InvalidTokenError("Sessão inválida ou expirada.")

            if current_session.revoked_at is not None:
                # Reutilização de refresh já rotacionado/revogado: revoga toda a família.
                sessions.revoke_family(current_session.refresh_family_id, revoked_at=now)
                db.commit()
                logger.warning(
                    "Reutilização de refresh token detectada; família revogada",
                    extra={
                        "extra_data": {
                            "event": "refresh_reuse_detected",
                            "user_id": str(current_session.user_id),
                            "family_id": str(current_session.refresh_family_id),
                        }
                    },
                )
                raise TokenReuseDetectedError(
                    "Sessão encerrada por atividade suspeita. Faça login novamente."
                )

            if current_session.expires_at <= now:
                sessions.revoke_session(current_session.id, revoked_at=now)
                db.commit()
                raise InvalidTokenError("Sessão expirada. Faça login novamente.")

            user = users.get_by_id(current_session.user_id)
            if user is None or not user.active or user.deleted_at is not None:
                sessions.revoke_family(current_session.refresh_family_id, revoked_at=now)
                db.commit()
                raise AccountDisabledError("Esta conta não está mais ativa.")

            sessions.revoke_session(current_session.id, revoked_at=now)
            tokens = self._issue_new_session(
                sessions=sessions,
                user_id=user.id,
                role=user.role,
                family_id=current_session.refresh_family_id,
                now=now,
            )
            db.commit()

        return AuthSuccessResult(user=user.to_authenticated_user(), tokens=tokens)

    def logout(self, *, raw_refresh_token: str | None) -> None:
        if not raw_refresh_token:
            return
        refresh_hash = self._tokens.hash_refresh_token(raw_refresh_token)
        now = datetime.now(UTC)

        with self._session_factory() as db:
            sessions = SqlAlchemySessionRepository(db)
            current = sessions.get_by_refresh_hash_for_update(refresh_hash)
            if current is not None:
                sessions.revoke_family(current.refresh_family_id, revoked_at=now)
            db.commit()

    def authenticate_access_token(self, *, access_token: str | None) -> AuthenticatedUser:
        if not access_token:
            raise InvalidTokenError("Autenticação obrigatória.")

        claims = self._tokens.decode_access_token(access_token)
        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            user = users.get_by_id(claims.user_id)

        if user is None or not user.active or user.deleted_at is not None:
            raise AccountDisabledError("Sessão inválida para conta inativa.")

        return user.to_authenticated_user()

    def get_user_summary(self, *, user_id: UUID) -> UserSummary | None:
        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            user = users.get_by_id(user_id)
        if user is None or user.deleted_at is not None:
            return None
        return UserSummary(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            role=user.role,
            active=user.active,
        )

    def list_active_users_by_role(self, *, role: UserRole) -> list[UserSummary]:
        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            rows = users.list_active_by_role(role)
        return [
            UserSummary(
                id=row.id,
                email=row.email,
                display_name=row.display_name,
                role=row.role,
                active=row.active,
            )
            for row in rows
        ]

    def delete_citizen_account(
        self,
        *,
        user_id: UUID,
        current_password: str,
        confirm_deletion: bool,
    ) -> None:
        if not confirm_deletion:
            raise AccountDeletionNotAllowedError(
                "Confirme explicitamente a exclusão definitiva da conta."
            )

        now = datetime.now(UTC)
        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            sessions = SqlAlchemySessionRepository(db)

            user = users.get_by_id(user_id)
            if user is None or user.deleted_at is not None:
                raise InvalidTokenError("Conta não encontrada.")

            if user.role != UserRole.CITIZEN:
                raise AccountDeletionNotAllowedError(
                    "Contas institucionais exigem desligamento administrativo prévio."
                )

            if not self._hasher.verify_password(current_password, user.password_hash):
                raise InvalidCredentialsError("Senha atual incorreta.")

            sessions.revoke_all_for_user(user.id, revoked_at=now)
            users.delete_user_hard(user.id)
            db.commit()

        logger.info(
            "Conta de cidadão encerrada definitivamente (LGPD)",
            extra={"extra_data": {"event": "citizen_account_deleted", "user_id": str(user_id)}},
        )

    def provision_privileged_account(
        self,
        *,
        email: str,
        password: str,
        role: UserRole,
        display_name: str | None = None,
        active: bool = True,
        allow_password_reset: bool = False,
    ) -> tuple[AuthenticatedUser, bool]:
        if role not in (UserRole.ADMIN, UserRole.POINT_MANAGER):
            raise AccountDeletionNotAllowedError(
                "Provisionamento privilegiado aceita somente ADMIN ou POINT_MANAGER."
            )

        normalized_email = validate_email_format(email)
        validate_password_policy(password, email=normalized_email)
        password_hash = self._hasher.hash_password(password)
        cleaned_name = display_name.strip() if display_name and display_name.strip() else None
        now = datetime.now(UTC)

        with self._session_factory() as db:
            users = SqlAlchemyUserRepository(db)
            sessions = SqlAlchemySessionRepository(db)
            existing = users.get_active_by_email(normalized_email)
            if existing is not None and not allow_password_reset:
                raise DuplicateEmailError(
                    "Conta já existe no banco de dados. Use --reset-password apenas "
                    "se desejar redefinir explicitamente a senha."
                )
            user, created = users.upsert_privileged(
                email=normalized_email,
                password_hash=password_hash,
                display_name=cleaned_name,
                role=role,
                active=active,
                now=now,
            )
            if not created:
                sessions.revoke_all_for_user(user.id, revoked_at=now)
            db.commit()

        logger.info(
            "Conta privilegiada provisionada via mecanismo administrativo",
            extra={
                "extra_data": {
                    "event": "privileged_account_provisioned",
                    "user_id": str(user.id),
                    "role": role.value,
                    "created": created,
                }
            },
        )
        return user.to_authenticated_user(), created

    def _issue_new_session(
        self,
        *,
        sessions: SqlAlchemySessionRepository,
        user_id: UUID,
        role: UserRole,
        family_id: UUID,
        now: datetime,
    ) -> IssuedTokenPair:
        access_token, access_ttl = self._tokens.create_access_token(user_id=user_id, role=role)
        raw_refresh = self._tokens.generate_refresh_token()
        refresh_hash = self._tokens.hash_refresh_token(raw_refresh)
        refresh_ttl = self._settings.refresh_token_ttl_seconds
        sessions.create_session(
            session_id=uuid4(),
            user_id=user_id,
            refresh_hash=refresh_hash,
            refresh_family_id=family_id,
            expires_at=now + timedelta(seconds=refresh_ttl),
            now=now,
        )
        return IssuedTokenPair(
            access_token=access_token,
            access_expires_in=access_ttl,
            refresh_token=raw_refresh,
            refresh_expires_in=refresh_ttl,
        )
