from __future__ import annotations

import ipaddress
from collections.abc import Callable
from typing import Protocol
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status

from app.modules.auth.domain.errors import AccountDisabledError, AuthDomainError
from app.shared.domain.auth import AuthenticatedUser, UserRole, UserSummary


class TokenAuthenticator(Protocol):
    """Contrato reutilizável para outros módulos validarem sessão sem importar app.modules.auth."""

    def authenticate_access_token(self, *, access_token: str | None) -> AuthenticatedUser: ...

    def get_user_summary(self, *, user_id: UUID) -> UserSummary | None: ...

    def list_active_users_by_role(self, *, role: UserRole) -> list[UserSummary]: ...


def _extract_origin(request: Request) -> str | None:
    origin = request.headers.get("origin")
    if origin:
        return origin.strip().rstrip("/")
    referer = request.headers.get("referer")
    if referer:
        parsed = urlsplit(referer.strip())
        if parsed.scheme and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}"
    return None


def verify_origin_and_csrf(request: Request) -> None:
    """Valida Origin permitida e par double-submit CSRF assinado por HMAC."""
    settings = request.app.state.settings
    csrf_manager = request.app.state.csrf_manager

    origin = _extract_origin(request)
    allowed = {item.rstrip("/") for item in settings.allowed_origins}
    if not origin or origin not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Origem da requisição não autorizada.",
        )

    cookie_token = request.cookies.get(settings.csrf_cookie_name)
    header_token = request.headers.get("x-csrf-token")
    if not csrf_manager.validate_pair(cookie_token=cookie_token, header_token=header_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token de proteção CSRF ausente ou inválido.",
        )


def get_user_directory(request: Request) -> TokenAuthenticator:
    """Fornece leitura segura de usuários sem acoplar outros módulos ao schema auth."""
    directory: TokenAuthenticator = request.app.state.auth_service
    return directory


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


class RateLimiterProtocol(Protocol):
    """Contrato para rate limiting em memória compartilhado entre módulos."""

    def check_and_record(
        self,
        *,
        bucket_key: str,
        limit: int,
        window_seconds: int,
    ) -> tuple[bool, int]: ...


def resolve_client_ip(
    *,
    peer_ip: str | None,
    x_forwarded_for: str | None,
    trusted_proxy_cidrs: list[str],
) -> str:
    """Resolve IP do cliente confiando em X-Forwarded-For apenas de proxies confiáveis."""
    base_ip = (peer_ip or "unknown").strip()
    if not x_forwarded_for or not trusted_proxy_cidrs or base_ip == "unknown":
        return base_ip

    try:
        peer_addr = ipaddress.ip_address(base_ip)
    except ValueError:
        return base_ip

    trusted_nets = []
    for raw_cidr in trusted_proxy_cidrs:
        try:
            trusted_nets.append(ipaddress.ip_network(raw_cidr, strict=False))
        except ValueError:
            continue

    if not any(peer_addr in net for net in trusted_nets):
        return base_ip

    first_hop = x_forwarded_for.split(",", 1)[0].strip()
    try:
        ipaddress.ip_address(first_hop)
        return first_hop
    except ValueError:
        return base_ip


def enforce_rate_limit(
    bucket: str,
    limit_attr: str,
    window_attr: str = "auth_rate_limit_window_seconds",
) -> Callable[[Request], None]:
    """Cria dependência de rate limit usando IP confiável e janela configurável."""

    def _dependency(request: Request) -> None:
        settings = request.app.state.settings
        limiter: RateLimiterProtocol = request.app.state.rate_limiter
        client_ip = resolve_client_ip(
            peer_ip=request.client.host if request.client else None,
            x_forwarded_for=request.headers.get("x-forwarded-for"),
            trusted_proxy_cidrs=settings.trusted_proxy_cidrs,
        )
        max_requests = int(getattr(settings, limit_attr))
        window_seconds = int(getattr(settings, window_attr))
        allowed, retry_after = limiter.check_and_record(
            bucket_key=f"{bucket}:ip:{client_ip}",
            limit=max_requests,
            window_seconds=window_seconds,
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Muitas tentativas em sequência. Aguarde alguns instantes.",
                headers={"Retry-After": str(retry_after)},
            )

    return _dependency


def get_optional_current_user(request: Request) -> AuthenticatedUser | None:
    """Resolve usuário autenticado quando presente, retornando None para visitantes."""
    settings = request.app.state.settings
    authenticator: TokenAuthenticator = request.app.state.auth_service
    access_token = request.cookies.get(settings.access_cookie_name)
    if not access_token:
        return None
    try:
        return authenticator.authenticate_access_token(access_token=access_token)
    except AuthDomainError:
        return None


require_citizen = require_roles(UserRole.CITIZEN)
require_point_manager = require_roles(UserRole.POINT_MANAGER)
require_admin = require_roles(UserRole.ADMIN)
require_manager_or_admin = require_roles(UserRole.POINT_MANAGER, UserRole.ADMIN)
