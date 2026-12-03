from __future__ import annotations

import hashlib
import hmac
import ipaddress
import secrets
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from threading import Lock
from uuid import UUID, uuid4

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import Settings
from app.modules.auth.domain.errors import InvalidTokenError
from app.modules.auth.domain.ports import AccessTokenClaims
from app.shared.domain.auth import UserRole


class Argon2PasswordHasher:
    """Hasher Argon2id com salt individual automático e verificação dummy constante."""

    def __init__(self) -> None:
        self._hasher = PasswordHash((Argon2Hasher(),))
        # Hash dummy pré-calculado na inicialização para mitigar timing side-channel.
        self._dummy_hash = self._hasher.hash("dummy-ecocircuito-timing-guard-!2026")

    def hash_password(self, password: str) -> str:
        return self._hasher.hash(password)

    def verify_password(self, password: str, password_hash: str) -> bool:
        try:
            return self._hasher.verify(password, password_hash)
        except Exception:
            return False

    def dummy_verify(self) -> None:
        self.verify_password("dummy-ecocircuito-timing-guard-wrong", self._dummy_hash)


class JwtAndRefreshTokenService:
    """Emite e valida JWT curto de acesso e refresh tokens opacos via HMAC-SHA256."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def create_access_token(self, *, user_id: UUID, role: UserRole) -> tuple[str, int]:
        now = datetime.now(UTC)
        ttl = self._settings.jwt_access_ttl_seconds
        exp = now + timedelta(seconds=ttl)
        payload = {
            "sub": str(user_id),
            "role": role.value,
            "jti": uuid4().hex,
            "iss": self._settings.jwt_issuer,
            "aud": self._settings.jwt_audience,
            "iat": int(now.timestamp()),
            "exp": int(exp.timestamp()),
        }
        encoded = jwt.encode(
            payload,
            self._settings.jwt_secret_key,
            algorithm=self._settings.jwt_algorithm,
        )
        return encoded, ttl

    def decode_access_token(self, token: str) -> AccessTokenClaims:
        try:
            payload = jwt.decode(
                token,
                self._settings.jwt_secret_key,
                algorithms=[self._settings.jwt_algorithm],
                issuer=self._settings.jwt_issuer,
                audience=self._settings.jwt_audience,
                options={
                    "require": ["sub", "role", "jti", "iss", "aud", "iat", "exp"],
                },
            )
            user_id = UUID(str(payload["sub"]))
            role = UserRole(str(payload["role"]))
            jti = str(payload["jti"])
            issued_at = datetime.fromtimestamp(int(payload["iat"]), tz=UTC)
            expires_at = datetime.fromtimestamp(int(payload["exp"]), tz=UTC)
        except Exception as exc:
            raise InvalidTokenError("Sessão inválida ou expirada.") from exc

        return AccessTokenClaims(
            user_id=user_id,
            role=role,
            jti=jti,
            issued_at=issued_at,
            expires_at=expires_at,
        )

    def generate_refresh_token(self) -> str:
        return secrets.token_urlsafe(48)

    def hash_refresh_token(self, raw_token: str) -> str:
        return hmac.new(
            self._settings.jwt_secret_key.encode("utf-8"),
            raw_token.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()


class CsrfTokenManager:
    """Proteção CSRF double-submit com assinatura HMAC e expiração vinculada ao cookie."""

    def __init__(self, settings: Settings) -> None:
        self._secret = settings.csrf_secret_key.encode("utf-8")
        self._ttl_seconds = settings.csrf_token_ttl_seconds

    def issue_token(self) -> str:
        nonce = secrets.token_urlsafe(24)
        issued_at = int(time.time())
        body = f"{nonce}.{issued_at}"
        sig = hmac.new(self._secret, body.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{body}.{sig}"

    def validate_pair(self, *, cookie_token: str | None, header_token: str | None) -> bool:
        if not cookie_token or not header_token:
            return False
        if not hmac.compare_digest(cookie_token, header_token):
            return False
        parts = header_token.split(".")
        if len(parts) != 3:
            return False
        nonce, issued_raw, provided_sig = parts
        if not nonce or not issued_raw or not provided_sig:
            return False
        try:
            issued_at = int(issued_raw)
        except ValueError:
            return False

        now = int(time.time())
        if issued_at > now + 30 or (now - issued_at) > self._ttl_seconds:
            return False

        body = f"{nonce}.{issued_raw}"
        expected_sig = hmac.new(self._secret, body.encode("utf-8"), hashlib.sha256).hexdigest()
        return hmac.compare_digest(provided_sig, expected_sig)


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


class InMemoryRateLimiter:
    """Rate limiter deslizante por bucket em memória (sem dependência externa de Redis)."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check_and_record(
        self,
        *,
        bucket_key: str,
        limit: int,
        window_seconds: int,
        now: float | None = None,
    ) -> tuple[bool, int]:
        current = now if now is not None else time.monotonic()
        cutoff = current - window_seconds
        with self._lock:
            entries = self._buckets[bucket_key]
            while entries and entries[0] <= cutoff:
                entries.popleft()
            if len(entries) >= limit:
                retry_after = max(1, int(entries[0] + window_seconds - current) + 1)
                return False, retry_after
            entries.append(current)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()
