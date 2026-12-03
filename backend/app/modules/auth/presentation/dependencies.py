from __future__ import annotations

from collections.abc import Callable
from typing import Protocol

from fastapi import Depends, HTTPException, Request, Response, status

from app.core.auth import verify_origin_and_csrf as verify_origin_and_csrf
from app.core.config import Settings
from app.modules.auth.application.use_cases import AuthService
from app.modules.auth.domain.errors import AccountDisabledError, AuthDomainError
from app.modules.auth.infrastructure.security import (
    CsrfTokenManager,
    InMemoryRateLimiter,
    resolve_client_ip,
)
from app.shared.domain.auth import AuthenticatedUser, UserRole


class AuthStateContainer(Protocol):
    settings: Settings
    auth_service: AuthService
    csrf_manager: CsrfTokenManager
    rate_limiter: InMemoryRateLimiter


def get_auth_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_auth_service(request: Request) -> AuthService:
    service: AuthService = request.app.state.auth_service
    return service


def get_csrf_manager(request: Request) -> CsrfTokenManager:
    manager: CsrfTokenManager = request.app.state.csrf_manager
    return manager


def get_rate_limiter(request: Request) -> InMemoryRateLimiter:
    limiter: InMemoryRateLimiter = request.app.state.rate_limiter
    return limiter


def enforce_rate_limit(bucket: str, limit_attr: str) -> Callable[[Request], None]:
    """Cria dependência de rate limit usando IP confiável e janela configurável."""

    def _dependency(request: Request) -> None:
        settings = get_auth_settings(request)
        limiter = get_rate_limiter(request)
        client_ip = resolve_client_ip(
            peer_ip=request.client.host if request.client else None,
            x_forwarded_for=request.headers.get("x-forwarded-for"),
            trusted_proxy_cidrs=settings.trusted_proxy_cidrs,
        )
        max_requests = int(getattr(settings, limit_attr))
        allowed, retry_after = limiter.check_and_record(
            bucket_key=f"{bucket}:ip:{client_ip}",
            limit=max_requests,
            window_seconds=settings.auth_rate_limit_window_seconds,
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Muitas tentativas em sequência. Aguarde alguns instantes.",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency


def get_current_user(request: Request) -> AuthenticatedUser:
    """Resolve e valida o usuário autenticado via cookie HttpOnly + estado ativo no banco."""
    settings = get_auth_settings(request)
    auth_service = get_auth_service(request)
    access_token = request.cookies.get(settings.access_cookie_name)
    try:
        return auth_service.authenticate_access_token(access_token=access_token)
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
    """Dependência reutilizável RBAC (deny-by-default) verificada no servidor."""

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


def set_auth_cookies(
    *,
    response: Response,
    settings: Settings,
    access_token: str,
    access_ttl: int,
    refresh_token: str,
    refresh_ttl: int,
) -> None:
    """Define cookies seguros de sessão conforme ambiente (produção com __Host- e Secure)."""
    secure = settings.is_production
    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        max_age=access_ttl,
        path="/",
        secure=secure,
        httponly=True,
        samesite="lax",
    )
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_token,
        max_age=refresh_ttl,
        path="/",
        secure=secure,
        httponly=True,
        samesite="lax",
    )


def set_csrf_cookie(*, response: Response, settings: Settings, csrf_token: str) -> None:
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        max_age=settings.csrf_token_ttl_seconds,
        path="/",
        secure=settings.is_production,
        httponly=True,
        samesite="lax",
    )


def clear_auth_cookies(*, response: Response, settings: Settings) -> None:
    for cookie_name in (settings.access_cookie_name, settings.refresh_cookie_name):
        response.delete_cookie(
            key=cookie_name,
            path="/",
            secure=settings.is_production,
            httponly=True,
            samesite="lax",
        )
