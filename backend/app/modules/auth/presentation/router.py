from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse

from app.core.config import Settings
from app.core.errors import build_error_payload, resolve_auth_error_status
from app.modules.auth.application.use_cases import AuthService
from app.modules.auth.domain.errors import AuthDomainError
from app.modules.auth.infrastructure.security import CsrfTokenManager
from app.modules.auth.presentation.dependencies import (
    clear_auth_cookies,
    enforce_rate_limit,
    get_auth_service,
    get_auth_settings,
    get_csrf_manager,
    get_current_user,
    require_citizen,
    set_auth_cookies,
    set_csrf_cookie,
    verify_origin_and_csrf,
)
from app.modules.auth.presentation.schemas import (
    AuthUserResponse,
    CitizenRegisterRequest,
    CsrfTokenResponse,
    DeleteAccountRequest,
    LoginRequest,
)
from app.shared.domain.auth import AuthenticatedUser

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.get("/csrf", response_model=CsrfTokenResponse)
def issue_csrf_token(
    response: Response,
    settings: Settings = Depends(get_auth_settings),  # noqa: B008
    csrf_manager: CsrfTokenManager = Depends(get_csrf_manager),  # noqa: B008
) -> CsrfTokenResponse:
    """Emite cookie HttpOnly assinado de CSRF e retorna o par para o header X-CSRF-Token."""
    token = csrf_manager.issue_token()
    set_csrf_cookie(response=response, settings=settings, csrf_token=token)
    return CsrfTokenResponse(csrf_token=token)


@router.post(
    "/register",
    response_model=AuthUserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(enforce_rate_limit("auth_register", "auth_rate_limit_register_max")),
    ],
)
def register_citizen(
    payload: CitizenRegisterRequest,
    response: Response,
    settings: Settings = Depends(get_auth_settings),  # noqa: B008
    auth_service: AuthService = Depends(get_auth_service),  # noqa: B008
) -> AuthUserResponse:
    """Cadastro público opcional exclusivo para CITIZEN."""
    result = auth_service.register_citizen(
        email=payload.email,
        password=payload.password,
        display_name=payload.display_name,
        consent_privacy=payload.consent_privacy,
    )
    set_auth_cookies(
        response=response,
        settings=settings,
        access_token=result.tokens.access_token,
        access_ttl=result.tokens.access_expires_in,
        refresh_token=result.tokens.refresh_token,
        refresh_ttl=result.tokens.refresh_expires_in,
    )
    return AuthUserResponse.from_domain(result.user)


@router.post(
    "/login",
    response_model=AuthUserResponse,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(enforce_rate_limit("auth_login", "auth_rate_limit_login_max")),
    ],
)
def login(
    payload: LoginRequest,
    response: Response,
    settings: Settings = Depends(get_auth_settings),  # noqa: B008
    auth_service: AuthService = Depends(get_auth_service),  # noqa: B008
) -> AuthUserResponse:
    """Autentica CITIZEN, POINT_MANAGER ou ADMIN emitindo cookies HttpOnly."""
    result = auth_service.login(email=payload.email, password=payload.password)
    set_auth_cookies(
        response=response,
        settings=settings,
        access_token=result.tokens.access_token,
        access_ttl=result.tokens.access_expires_in,
        refresh_token=result.tokens.refresh_token,
        refresh_ttl=result.tokens.refresh_expires_in,
    )
    return AuthUserResponse.from_domain(result.user)


@router.post(
    "/refresh",
    response_model=AuthUserResponse,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(enforce_rate_limit("auth_refresh", "auth_rate_limit_refresh_max")),
    ],
)
def refresh_session(
    request: Request,
    response: Response,
    settings: Settings = Depends(get_auth_settings),  # noqa: B008
    auth_service: AuthService = Depends(get_auth_service),  # noqa: B008
) -> AuthUserResponse | JSONResponse:
    """Rotaciona refresh token opaco com trava transacional e detecção de reuso."""
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    try:
        result = auth_service.refresh_session(raw_refresh_token=raw_refresh)
    except AuthDomainError as exc:
        error_response = JSONResponse(
            status_code=resolve_auth_error_status(exc),
            content=build_error_payload(code=exc.code, message=exc.message),
        )
        clear_auth_cookies(response=error_response, settings=settings)
        return error_response
    set_auth_cookies(
        response=response,
        settings=settings,
        access_token=result.tokens.access_token,
        access_ttl=result.tokens.access_expires_in,
        refresh_token=result.tokens.refresh_token,
        refresh_ttl=result.tokens.refresh_expires_in,
    )
    return AuthUserResponse.from_domain(result.user)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def logout(
    request: Request,
    response: Response,
    settings: Settings = Depends(get_auth_settings),  # noqa: B008
    auth_service: AuthService = Depends(get_auth_service),  # noqa: B008
) -> Response:
    """Revoga a família de sessão associada ao refresh cookie e limpa cookies."""
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    auth_service.logout(raw_refresh_token=raw_refresh)
    clear_auth_cookies(response=response, settings=settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=AuthUserResponse)
def get_me(
    current_user: AuthenticatedUser = Depends(get_current_user),  # noqa: B008
) -> AuthUserResponse:
    """Retorna os dados mínimos do usuário autenticado via sessão ativa."""
    return AuthUserResponse.from_domain(current_user)


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(enforce_rate_limit("auth_delete_me", "auth_rate_limit_delete_max")),
    ],
)
def delete_me(
    payload: DeleteAccountRequest,
    response: Response,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    settings: Settings = Depends(get_auth_settings),  # noqa: B008
    auth_service: AuthService = Depends(get_auth_service),  # noqa: B008
) -> Response:
    """Exclui definitivamente a conta CITIZEN (LGPD) após reautenticação por senha."""
    auth_service.delete_citizen_account(
        user_id=current_user.id,
        current_password=payload.current_password,
        confirm_deletion=payload.confirm_deletion,
    )
    clear_auth_cookies(response=response, settings=settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
