from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.logging import request_id_ctx
from app.modules.auth.domain.errors import (
    AccountDeletionNotAllowedError,
    AccountDisabledError,
    AuthDomainError,
    ConsentRequiredError,
    DuplicateEmailError,
    ForbiddenRoleError,
    InvalidCredentialsError,
    InvalidEmailError,
    InvalidTokenError,
    TokenReuseDetectedError,
    WeakPasswordError,
)
from app.modules.capacity.domain.errors import (
    CapacityConflictError,
    CapacityDomainError,
    CapacityLimitExceededError,
    CapacityOwnershipError,
    CollectionPointNotFoundError,
    DuplicateManagerAssignmentError,
    DuplicatePointRequestError,
    IncompatibleUnitError,
    InvalidCapacityError,
    InvalidCoordinatesError,
    InvalidOpeningHoursError,
    InvalidOvercapacityReasonError,
    InvalidPointInfoError,
    InvalidPointRequestError,
    LocationConsistencyConfirmationRequiredError,
    ManagerAssignmentError,
    MaterialNotFoundError,
    MaxCapacityChangeRestrictedError,
    PointRequestAlreadyDecidedError,
    PointRequestNotFoundError,
)
from app.modules.search.domain.errors import (
    DuplicateSuggestionError,
    InvalidSearchParametersError,
    InvalidSuggestionError,
    SearchDomainError,
    SearchPointNotFoundError,
    SuggestionAlreadyDecidedError,
    SuggestionNotFoundError,
)

logger = logging.getLogger("ecocircuito.errors")

_AUTH_ERROR_STATUS_MAP: dict[type[AuthDomainError], int] = {
    InvalidEmailError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    WeakPasswordError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    ConsentRequiredError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    DuplicateEmailError: status.HTTP_409_CONFLICT,
    InvalidCredentialsError: status.HTTP_401_UNAUTHORIZED,
    InvalidTokenError: status.HTTP_401_UNAUTHORIZED,
    TokenReuseDetectedError: status.HTTP_401_UNAUTHORIZED,
    AccountDisabledError: status.HTTP_403_FORBIDDEN,
    ForbiddenRoleError: status.HTTP_403_FORBIDDEN,
    AccountDeletionNotAllowedError: status.HTTP_403_FORBIDDEN,
}


def resolve_auth_error_status(exc: AuthDomainError) -> int:
    """Resolve código HTTP padronizado para erros de domínio de autenticação."""
    return _AUTH_ERROR_STATUS_MAP.get(type(exc), status.HTTP_400_BAD_REQUEST)


_CAPACITY_ERROR_STATUS_MAP: dict[type[CapacityDomainError], int] = {
    InvalidCapacityError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    IncompatibleUnitError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidCoordinatesError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidOpeningHoursError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidPointInfoError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    LocationConsistencyConfirmationRequiredError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    ManagerAssignmentError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidPointRequestError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    CapacityLimitExceededError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidOvercapacityReasonError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    CollectionPointNotFoundError: status.HTTP_404_NOT_FOUND,
    MaterialNotFoundError: status.HTTP_404_NOT_FOUND,
    PointRequestNotFoundError: status.HTTP_404_NOT_FOUND,
    CapacityOwnershipError: status.HTTP_403_FORBIDDEN,
    MaxCapacityChangeRestrictedError: status.HTTP_403_FORBIDDEN,
    CapacityConflictError: status.HTTP_409_CONFLICT,
    DuplicateManagerAssignmentError: status.HTTP_409_CONFLICT,
    DuplicatePointRequestError: status.HTTP_409_CONFLICT,
    PointRequestAlreadyDecidedError: status.HTTP_409_CONFLICT,
}


def resolve_capacity_error_status(exc: CapacityDomainError) -> int:
    """Resolve código HTTP padronizado para erros de domínio de capacidade."""
    return _CAPACITY_ERROR_STATUS_MAP.get(type(exc), status.HTTP_400_BAD_REQUEST)


_SEARCH_ERROR_STATUS_MAP: dict[type[SearchDomainError], int] = {
    InvalidSearchParametersError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    InvalidSuggestionError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    SearchPointNotFoundError: status.HTTP_404_NOT_FOUND,
    SuggestionNotFoundError: status.HTTP_404_NOT_FOUND,
    DuplicateSuggestionError: status.HTTP_409_CONFLICT,
    SuggestionAlreadyDecidedError: status.HTTP_409_CONFLICT,
}


def resolve_search_error_status(exc: SearchDomainError) -> int:
    """Resolve código HTTP padronizado para erros de busca e sugestões."""
    return _SEARCH_ERROR_STATUS_MAP.get(type(exc), status.HTTP_400_BAD_REQUEST)


class ServiceUnavailableError(Exception):
    """Erro disparado quando dependências críticas (PostgreSQL/PostGIS) estão indisponíveis."""

    def __init__(
        self,
        message: str = "Serviço temporariamente indisponível.",
        code: str = "SERVICE_UNAVAILABLE",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code


def build_error_payload(code: str, message: str) -> dict[str, dict[str, str]]:
    """Constrói payload padronizado de erro em português com request_id."""
    return {
        "error": {
            "code": code,
            "message": message,
            "request_id": request_id_ctx.get(),
        }
    }


def register_exception_handlers(app: FastAPI) -> None:
    """Registra handlers globais sem vazar detalhes internos ou stack traces."""

    @app.exception_handler(ServiceUnavailableError)
    async def handle_service_unavailable(
        _request: Request, exc: ServiceUnavailableError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=build_error_payload(code=exc.code, message=exc.message),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=build_error_payload(
                code="VALIDATION_ERROR",
                message="Os dados enviados são inválidos. Verifique os campos e tente novamente.",
            ),
        )

    @app.exception_handler(AuthDomainError)
    async def handle_auth_domain_error(
        _request: Request, exc: AuthDomainError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=resolve_auth_error_status(exc),
            content=build_error_payload(code=exc.code, message=exc.message),
        )

    @app.exception_handler(CapacityDomainError)
    async def handle_capacity_domain_error(
        _request: Request, exc: CapacityDomainError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=resolve_capacity_error_status(exc),
            content=build_error_payload(code=exc.code, message=exc.message),
        )

    @app.exception_handler(SearchDomainError)
    async def handle_search_domain_error(
        _request: Request, exc: SearchDomainError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=resolve_search_error_status(exc),
            content=build_error_payload(code=exc.code, message=exc.message),
        )

    @app.exception_handler(HTTPException)
    async def handle_http_exception(_request: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Erro na requisição."
        return JSONResponse(
            status_code=exc.status_code,
            content=build_error_payload(code=f"HTTP_{exc.status_code}", message=detail),
            headers=exc.headers,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Erro interno não tratado: %s", type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=build_error_payload(
                code="INTERNAL_ERROR",
                message="Ocorreu um erro interno inesperado. Tente novamente mais tarde.",
            ),
        )

