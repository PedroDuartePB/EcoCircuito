from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest

from app.core.config import Settings
from app.modules.auth.domain.entities import (
    normalize_email,
    validate_email_format,
    validate_password_policy,
)
from app.modules.auth.domain.errors import (
    InvalidEmailError,
    InvalidTokenError,
    WeakPasswordError,
)
from app.modules.auth.infrastructure.security import (
    Argon2PasswordHasher,
    CsrfTokenManager,
    InMemoryRateLimiter,
    JwtAndRefreshTokenService,
    resolve_client_ip,
)
from app.shared.domain.auth import UserRole


def _test_settings(*, prod: bool = False) -> Settings:
    if prod:
        return Settings(
            environment="production",
            database_url="postgresql+psycopg://ecocircuito_app:strong_pw_123@db:5432/ecocircuito",
            jwt_secret_key="prod-secret-key-with-at-least-32-chars-ok",
            csrf_secret_key="prod-csrf-secret-key-with-at-least-32-ch",
            allowed_origins=["https://ecocircuito.example.org"],
        )
    return Settings(
        environment="test",
        database_url="postgresql+psycopg://ecocircuito_migrator:pw@localhost:5432/ecocircuito_test",
        jwt_secret_key="test-only-secret-key-with-at-least-32-chars",
        csrf_secret_key="test-only-csrf-secret-with-at-least-32-chars",
        allowed_origins=["http://localhost:5173"],
    )


def test_email_normalization_and_validation() -> None:
    assert normalize_email("  Cidadao.Teste@Example.COM ") == "cidadao.teste@example.com"
    assert validate_email_format("  Ana+Eco@UF.edu.br ") == "ana+eco@uf.edu.br"

    for invalid in ("", "sem-arroba", "a@b", "user@domain..com", "user name@example.com"):
        with pytest.raises(InvalidEmailError):
            validate_email_format(invalid)


def test_password_policy_rejects_weak_and_accepts_strong() -> None:
    validate_password_policy("EcoCircuito!2026", email="cidadao@example.com")

    for weak in (
        "Curta!1",
        "todaminuscula123",
        "1234567890",
        "Cidadao!2026",  # contém local-part 'cidadao'
        "A" * 129 + "!1a",
    ):
        with pytest.raises(WeakPasswordError):
            validate_password_policy(weak, email="cidadao@example.com")


def test_argon2_hasher_generates_salted_hashes_and_verifies() -> None:
    hasher = Argon2PasswordHasher()
    h1 = hasher.hash_password("EcoCircuito!2026")
    h2 = hasher.hash_password("EcoCircuito!2026")
    assert h1.startswith("$argon2id$")
    assert h1 != h2
    assert hasher.verify_password("EcoCircuito!2026", h1) is True
    assert hasher.verify_password("SenhaErrada!2026", h1) is False
    hasher.dummy_verify()


def test_jwt_lifecycle_tampering_and_expiration() -> None:
    settings = _test_settings()
    tokens = JwtAndRefreshTokenService(settings)
    user_id = uuid4()
    raw_jwt, ttl = tokens.create_access_token(user_id=user_id, role=UserRole.CITIZEN)
    assert ttl == 900

    claims = tokens.decode_access_token(raw_jwt)
    assert claims.user_id == user_id
    assert claims.role == UserRole.CITIZEN

    # Adulteração de assinatura ou payload
    parts = raw_jwt.split(".")
    tampered = f"{parts[0]}.{parts[1]}.invalid_signature"
    with pytest.raises(InvalidTokenError):
        tokens.decode_access_token(tampered)

    # JWT expirado
    expired_payload = {
        "sub": str(user_id),
        "role": UserRole.CITIZEN.value,
        "jti": uuid4().hex,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": int((datetime.now(UTC) - timedelta(minutes=30)).timestamp()),
        "exp": int((datetime.now(UTC) - timedelta(minutes=5)).timestamp()),
    }
    expired_jwt = jwt.encode(
        expired_payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm
    )
    with pytest.raises(InvalidTokenError):
        tokens.decode_access_token(expired_jwt)


def test_refresh_token_hashing_is_irreversible_and_deterministic() -> None:
    tokens = JwtAndRefreshTokenService(_test_settings())
    raw = tokens.generate_refresh_token()
    hashed = tokens.hash_refresh_token(raw)
    assert raw not in hashed
    assert len(hashed) == 64
    assert tokens.hash_refresh_token(raw) == hashed


def test_csrf_manager_rejects_arbitrary_or_mismatched_tokens() -> None:
    manager = CsrfTokenManager(_test_settings())
    token = manager.issue_token()
    assert manager.validate_pair(cookie_token=token, header_token=token) is True
    assert manager.validate_pair(cookie_token=None, header_token=token) is False
    assert manager.validate_pair(cookie_token=token, header_token=None) is False
    assert manager.validate_pair(cookie_token="arbitrary", header_token="arbitrary") is False
    assert manager.validate_pair(cookie_token=token, header_token="different") is False


def test_rate_limiter_and_client_ip_spoofing_protection() -> None:
    # Sem proxies confiáveis configurados, X-Forwarded-For não sobrescreve peer_ip.
    ip = resolve_client_ip(
        peer_ip="203.0.113.10",
        x_forwarded_for="198.51.100.1",
        trusted_proxy_cidrs=[],
    )
    assert ip == "203.0.113.10"

    # Com proxy confiável explícito, extrai primeiro hop válido.
    trusted_ip = resolve_client_ip(
        peer_ip="127.0.0.1",
        x_forwarded_for="198.51.100.77",
        trusted_proxy_cidrs=["127.0.0.0/8"],
    )
    assert trusted_ip == "198.51.100.77"

    limiter = InMemoryRateLimiter()
    for _ in range(3):
        allowed, _ = limiter.check_and_record(
            bucket_key="login:ip:1.2.3.4", limit=3, window_seconds=60, now=100.0
        )
        assert allowed is True
    blocked, retry_after = limiter.check_and_record(
        bucket_key="login:ip:1.2.3.4", limit=3, window_seconds=60, now=105.0
    )
    assert blocked is False
    assert retry_after >= 1


def test_cookie_names_for_production_include_host_prefix() -> None:
    prod = _test_settings(prod=True)
    assert prod.access_cookie_name == "__Host-ec_access"
    assert prod.refresh_cookie_name == "__Host-ec_refresh"
    assert prod.csrf_cookie_name == "__Host-ec_csrf"
