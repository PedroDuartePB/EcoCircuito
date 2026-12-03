from __future__ import annotations

from collections.abc import Callable
from typing import Protocol

from fastapi import Depends, HTTPException, Request, status

from app.modules.auth.domain.errors import AccountDisabledError, AuthDomainError
from app.shared.domain.auth import AuthenticatedUser, UserRole


class TokenAuthenticator(Protocol):
    """Contrato reutilizável para outros módulos validarem sessão sem importar app.modules.auth."""

    def authenticate_access_token(self, *, access_token: str | None) -> AuthenticatedUser: ...


def get_current_user(request: Request) -> AuthenticatedUser:
    """Dependência reutilizável de autenticação entre módulos (Clean Architecture)."""
    settings = request.app.state.settings
    authenticator: TokenAuthenticator = request.app.state.auth_service
    access_token = request.cookies.get(settings.access_cookie_name)
    try:
        return authenticator.authenticate_access_token(access_token=access_token)
    except AccountDisabledError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=exc.message,
        ) from exc
    except AuthDomainError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=exc.message,
        ) from exc


def require_roles(*allowed_roles: UserRole) -> Callable[[AuthenticatedUser], AuthenticatedUser]:
    """Dependência RBAC compartilhável entre módulos sem acoplamento cruzado."""
    allowed_set = frozenset(allowed_roles)

    def _checker(
        current_user: AuthenticatedUser = Depends(get_current_user),  # noqa: B008
    ) -> AuthenticatedUser:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Você não possui permissão para executar esta operação.",
            )
        return current_user

    return _checker


require_citizen = require_roles(UserRole.CITIZEN)
require_point_manager = require_roles(UserRole.POINT_MANAGER)
require_admin = require_roles(UserRole.ADMIN)
require_manager_or_admin = require_roles(UserRole.POINT_MANAGER, UserRole.ADMIN)
