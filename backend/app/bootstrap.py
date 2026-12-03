from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import Settings, get_settings
from app.core.database import create_db_engine, create_session_factory
from app.core.errors import register_exception_handlers
from app.core.health import router as health_router
from app.core.logging import configure_logging
from app.core.security_headers import RequestIdMiddleware, SecurityHeadersMiddleware
from app.modules.auth.application.use_cases import AuthService
from app.modules.auth.infrastructure.security import (
    Argon2PasswordHasher,
    CsrfTokenManager,
    InMemoryRateLimiter,
    JwtAndRefreshTokenService,
)
from app.modules.auth.presentation.router import router as auth_router
from app.modules.capacity.application.use_cases import CapacityService
from app.modules.capacity.presentation.router import router as capacity_router
from app.modules.search.application.use_cases import SearchService
from app.modules.search.presentation.router import router as search_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Constrói e conecta a aplicação FastAPI respeitando limites modulares."""
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.log_level)

    db_engine = create_db_engine(resolved_settings.database_url)
    session_factory = create_session_factory(db_engine)
    password_hasher = Argon2PasswordHasher()
    token_service = JwtAndRefreshTokenService(resolved_settings)
    csrf_manager = CsrfTokenManager(resolved_settings)
    rate_limiter = InMemoryRateLimiter()
    auth_service = AuthService(
        session_factory=session_factory,
        settings=resolved_settings,
        password_hasher=password_hasher,
        token_service=token_service,
    )
    capacity_service = CapacityService(
        session_factory=session_factory,
        user_directory=auth_service,
    )
    search_service = SearchService(session_factory=session_factory)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.settings = resolved_settings
        app.state.db_engine = db_engine
        app.state.session_factory = session_factory
        app.state.auth_service = auth_service
        app.state.capacity_service = capacity_service
        app.state.search_service = search_service
        app.state.csrf_manager = csrf_manager
        app.state.rate_limiter = rate_limiter
        try:
            yield
        finally:
            db_engine.dispose()

    docs_url = None if resolved_settings.is_production else "/docs"
    redoc_url = None if resolved_settings.is_production else "/redoc"

    app = FastAPI(
        title=resolved_settings.app_name,
        version=resolved_settings.app_version,
        lifespan=lifespan,
        docs_url=docs_url,
        redoc_url=redoc_url,
    )

    app.state.settings = resolved_settings
    app.state.db_engine = db_engine
    app.state.session_factory = session_factory
    app.state.auth_service = auth_service
    app.state.capacity_service = capacity_service
    app.state.search_service = search_service
    app.state.csrf_manager = csrf_manager
    app.state.rate_limiter = rate_limiter

    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(RequestIdMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Idempotency-Key", "X-Request-ID"],
    )

    register_exception_handlers(app)
    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(capacity_router)
    app.include_router(search_router)

    return app

