from __future__ import annotations

import io
import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import UUID

import pytest
from alembic.config import Config
from fastapi import APIRouter, Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.bootstrap import create_app
from app.core.auth import require_admin, require_citizen, require_point_manager
from app.core.config import Settings
from app.core.database import create_db_engine
from app.modules.auth.infrastructure import cli as auth_cli
from app.shared.domain.auth import AuthenticatedUser, UserRole
from tests.db_guard import resolve_test_database_url

pytestmark = pytest.mark.integration

ORIGIN_HEADER = {"Origin": "http://localhost:5173"}


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_test_db_url() -> str:
    db_url = _get_test_db_url()
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    import os

    prev_mig = os.environ.get("MIGRATION_DATABASE_URL")
    os.environ["MIGRATION_DATABASE_URL"] = db_url
    try:
        command.upgrade(alembic_cfg, "head")
    finally:
        if prev_mig is None:
            os.environ.pop("MIGRATION_DATABASE_URL", None)
        else:
            os.environ["MIGRATION_DATABASE_URL"] = prev_mig
    return db_url


TEST_EMAIL_PATTERN = "%@it-auth.ecocircuito.local"


def _cleanup_test_auth_rows(db_url: str) -> None:
    engine = create_db_engine(db_url)
    try:
        with engine.begin() as conn:
            current_db = conn.execute(text("SELECT current_database()")).scalar_one()
            assert current_db == "ecocircuito_test"
            conn.execute(
                text(
                    """
                    DELETE FROM auth.auth_sessions
                    WHERE user_id IN (
                        SELECT id FROM auth.users WHERE lower(email) LIKE :pattern
                    )
                    """
                ),
                {"pattern": TEST_EMAIL_PATTERN},
            )
            conn.execute(
                text("DELETE FROM auth.users WHERE lower(email) LIKE :pattern"),
                {"pattern": TEST_EMAIL_PATTERN},
            )
    finally:
        engine.dispose()


@pytest.fixture
def clean_auth_db(migrated_test_db_url: str) -> Iterator[str]:
    _cleanup_test_auth_rows(migrated_test_db_url)
    try:
        yield migrated_test_db_url
    finally:
        _cleanup_test_auth_rows(migrated_test_db_url)


def _build_test_settings(db_url: str, **overrides: object) -> Settings:
    defaults: dict[str, object] = {
        "auth_rate_limit_register_max": 50,
        "auth_rate_limit_login_max": 50,
        "auth_rate_limit_refresh_max": 50,
        "auth_rate_limit_delete_max": 50,
    }
    defaults.update(overrides)
    return Settings(
        environment="test",
        database_url=db_url,
        jwt_secret_key="test-only-secret-key-with-at-least-32-chars",
        csrf_secret_key="test-only-csrf-secret-with-at-least-32-chars",
        allowed_origins=["http://localhost:5173", "http://localhost:5174"],
        **defaults,  # type: ignore[arg-type]
    )


@pytest.fixture
def auth_app(clean_auth_db: str) -> FastAPI:
    app = create_app(_build_test_settings(clean_auth_db))
    # Router exclusivo de teste para verificar dependências RBAC reutilizáveis entre módulos.
    probe_router = APIRouter(prefix="/api/v1/_test-rbac", tags=["test-rbac"])

    @probe_router.get("/citizen-only")
    def citizen_only(
        user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    ) -> dict[str, str]:
        return {"role": user.role.value}

    @probe_router.get("/manager-only")
    def manager_only(
        user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    ) -> dict[str, str]:
        return {"role": user.role.value}

    @probe_router.get("/admin-only")
    def admin_only(
        user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    ) -> dict[str, str]:
        return {"role": user.role.value}

    app.include_router(probe_router)
    return app


@pytest.fixture
def api_client(auth_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(auth_app) as client:
        yield client


def _fetch_csrf(client: TestClient) -> str:
    resp = client.get("/api/v1/auth/csrf")
    assert resp.status_code == 200
    token = resp.json()["csrf_token"]
    assert isinstance(token, str) and len(token) > 10
    return token


def _auth_headers(csrf_token: str, origin: str = "http://localhost:5173") -> dict[str, str]:
    return {"Origin": origin, "X-CSRF-Token": csrf_token}


def test_citizen_registration_login_me_and_logout_flow(
    api_client: TestClient, clean_auth_db: str
) -> None:
    csrf = _fetch_csrf(api_client)
    reg_resp = api_client.post(
        "/api/v1/auth/register",
        headers=_auth_headers(csrf),
        json={
            "email": "  Maria.Cidada@it-auth.ecocircuito.local ",
            "password": "EcoCircuito!2026",
            "display_name": "Maria",
            "consent_privacy": True,
        },
    )
    assert reg_resp.status_code == 201
    body = reg_resp.json()
    assert body["email"] == "maria.cidada@it-auth.ecocircuito.local"
    assert body["role"] == "CITIZEN"
    assert body["email_verified"] is False
    assert "password" not in body
    assert "password_hash" not in body
    assert "access_token" not in body

    # Verifica cookies seguros definidos no navegador de teste
    set_cookie_header = " ".join(reg_resp.headers.get_list("set-cookie"))
    assert "ec_access_dev=" in set_cookie_header
    assert "ec_refresh_dev=" in set_cookie_header
    assert "HttpOnly" in set_cookie_header

    # /auth/me autenticado
    me_resp = api_client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["id"] == body["id"]

    # Logout revoga sessão e limpa cookies
    logout_resp = api_client.post("/api/v1/auth/logout", headers=_auth_headers(csrf))
    assert logout_resp.status_code == 204
    assert api_client.get("/api/v1/auth/me").status_code == 401

    # Novo login com credenciais reais
    login_resp = api_client.post(
        "/api/v1/auth/login",
        headers=_auth_headers(csrf),
        json={"email": "MARIA.CIDADA@it-auth.ecocircuito.local", "password": "EcoCircuito!2026"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["role"] == "CITIZEN"

    # Garante no banco que a senha não foi armazenada em texto puro
    engine = create_db_engine(clean_auth_db)
    try:
        with engine.connect() as conn:
            stored_hash = conn.execute(
                text("SELECT password_hash FROM auth.users WHERE email = :email"),
                {"email": "maria.cidada@it-auth.ecocircuito.local"},
            ).scalar_one()
            assert stored_hash.startswith("$argon2id$")
            assert "EcoCircuito!2026" not in stored_hash
    finally:
        engine.dispose()


def test_registration_rejects_privilege_escalation_duplicates_and_invalid_inputs(
    api_client: TestClient,
) -> None:
    csrf = _fetch_csrf(api_client)

    # Tentativa de injetar role=ADMIN, POINT_MANAGER ou is_admin=true
    for bad_payload in (
        {
            "email": "attacker1@example.com",
            "password": "EcoCircuito!2026",
            "consent_privacy": True,
            "role": "ADMIN",
        },
        {
            "email": "attacker2@example.com",
            "password": "EcoCircuito!2026",
            "consent_privacy": True,
            "role": "POINT_MANAGER",
        },
        {
            "email": "attacker3@example.com",
            "password": "EcoCircuito!2026",
            "consent_privacy": True,
            "is_admin": True,
        },
    ):
        resp = api_client.post(
            "/api/v1/auth/register", headers=_auth_headers(csrf), json=bad_payload
        )
        assert resp.status_code == 422

    # Sem consentimento explícito
    no_consent = api_client.post(
        "/api/v1/auth/register",
        headers=_auth_headers(csrf),
        json={
            "email": "noconsent@example.com",
            "password": "EcoCircuito!2026",
            "consent_privacy": False,
        },
    )
    assert no_consent.status_code == 422

    # E-mail inválido e senha fraca
    assert (
        api_client.post(
            "/api/v1/auth/register",
            headers=_auth_headers(csrf),
            json={
                "email": "invalid-email",
                "password": "EcoCircuito!2026",
                "consent_privacy": True,
            },
        ).status_code
        == 422
    )
    assert (
        api_client.post(
            "/api/v1/auth/register",
            headers=_auth_headers(csrf),
            json={
                "email": "weak@it-auth.ecocircuito.local",
                "password": "123",
                "consent_privacy": True,
            },
        ).status_code
        == 422
    )

    # Duplicidade case-insensitive
    ok = api_client.post(
        "/api/v1/auth/register",
        headers=_auth_headers(csrf),
        json={
            "email": "dup@it-auth.ecocircuito.local",
            "password": "EcoCircuito!2026",
            "consent_privacy": True,
        },
    )
    assert ok.status_code == 201
    dup = api_client.post(
        "/api/v1/auth/register",
        headers=_auth_headers(csrf),
        json={
            "email": "DUP@it-auth.ecocircuito.local",
            "password": "EcoCircuito!2026",
            "consent_privacy": True,
        },
    )
    assert dup.status_code == 409


def test_csrf_and_origin_validation_enforced(api_client: TestClient) -> None:
    csrf = _fetch_csrf(api_client)
    payload = {
        "email": "csrf@it-auth.ecocircuito.local",
        "password": "EcoCircuito!2026",
        "consent_privacy": True,
    }

    # Origin ausente
    assert (
        api_client.post(
            "/api/v1/auth/register", headers={"X-CSRF-Token": csrf}, json=payload
        ).status_code
        == 403
    )
    # Origin não permitida (cross-origin)
    assert (
        api_client.post(
            "/api/v1/auth/register",
            headers=_auth_headers(csrf, origin="https://malicious.example"),
            json=payload,
        ).status_code
        == 403
    )
    # CSRF ausente
    assert (
        api_client.post("/api/v1/auth/register", headers=ORIGIN_HEADER, json=payload).status_code
        == 403
    )
    # CSRF arbitrário não emitido pelo servidor
    assert (
        api_client.post(
            "/api/v1/auth/register",
            headers={"Origin": "http://localhost:5173", "X-CSRF-Token": "forged-token"},
            json=payload,
        ).status_code
        == 403
    )


def test_refresh_rotation_reuse_detection_and_concurrency(
    auth_app: FastAPI, clean_auth_db: str
) -> None:
    with TestClient(auth_app) as client:
        csrf = _fetch_csrf(client)
        reg = client.post(
            "/api/v1/auth/register",
            headers=_auth_headers(csrf),
            json={
                "email": "refresh@it-auth.ecocircuito.local",
                "password": "EcoCircuito!2026",
                "consent_privacy": True,
            },
        )
        assert reg.status_code == 201
        old_refresh = client.cookies.get("ec_refresh_dev")
        old_access = client.cookies.get("ec_access_dev")
        old_csrf_cookie = client.cookies.get("ec_csrf_dev")
        assert old_refresh and old_access and old_csrf_cookie

        # Rotação normal emite novo refresh token
        ref_ok = client.post("/api/v1/auth/refresh", headers=_auth_headers(csrf))
        assert ref_ok.status_code == 200
        new_refresh = client.cookies.get("ec_refresh_dev")
        assert new_refresh and new_refresh != old_refresh

        # Reutilização do refresh antigo deve falhar com 401 e revogar toda a família
        with TestClient(auth_app) as attacker:
            attacker.cookies.set("ec_refresh_dev", old_refresh)
            attacker.cookies.set("ec_csrf_dev", old_csrf_cookie)
            reuse_resp = attacker.post("/api/v1/auth/refresh", headers=_auth_headers(csrf))
            assert reuse_resp.status_code == 401

        # Token novo da mesma família também foi revogado após o reuso detectado
        ref_after_reuse = client.post("/api/v1/auth/refresh", headers=_auth_headers(csrf))
        assert ref_after_reuse.status_code == 401

        # Novo login para testar corrida concorrente de refresh com o mesmo token
        csrf2 = _fetch_csrf(client)
        assert (
            client.post(
                "/api/v1/auth/login",
                headers=_auth_headers(csrf2),
                json={"email": "refresh@it-auth.ecocircuito.local", "password": "EcoCircuito!2026"},
            ).status_code
            == 200
        )
        shared_refresh = client.cookies.get("ec_refresh_dev")
        shared_csrf_cookie = client.cookies.get("ec_csrf_dev")
        assert shared_refresh and shared_csrf_cookie

        barrier = threading.Barrier(2)

        def _hit_refresh() -> int:
            with TestClient(auth_app) as c:
                c.cookies.set("ec_refresh_dev", shared_refresh)
                c.cookies.set("ec_csrf_dev", shared_csrf_cookie)
                barrier.wait(timeout=5)
                r = c.post("/api/v1/auth/refresh", headers=_auth_headers(csrf2))
                return r.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(lambda _: _hit_refresh(), range(2)))

        # Garante que no máximo UMA requisição concorrente obteve sucesso.
        assert sorted(statuses) == [200, 401]


def test_rbac_cli_bootstrap_disabled_account_and_tampered_cookie(
    auth_app: FastAPI, clean_auth_db: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Provisiona ADMIN e POINT_MANAGER via CLI explícita (sem senha padrão)
    monkeypatch.setenv("DATABASE_URL", clean_auth_db)
    monkeypatch.setattr("sys.stdin", io.StringIO("RootControl!2026#Eco\n"))
    exit_admin = auth_cli.main(
        [
            "--email",
            "admin@it-auth.ecocircuito.local",
            "--role",
            "ADMIN",
            "--display-name",
            "Admin Principal",
            "--password-stdin",
        ]
    )
    assert exit_admin == 0

    # Segunda execução sem --reset-password não sobrescreve senha silenciosamente
    monkeypatch.setattr("sys.stdin", io.StringIO("OutraSenhaForte!2026\n"))
    exit_dup = auth_cli.main(
        [
            "--email",
            "admin@it-auth.ecocircuito.local",
            "--role",
            "ADMIN",
            "--password-stdin",
        ]
    )
    assert exit_dup == 1

    # Com --reset-password explícito, permite redefinir com segurança
    monkeypatch.setattr("sys.stdin", io.StringIO("RootControl!2026#Eco\n"))
    exit_reset = auth_cli.main(
        [
            "--email",
            "admin@it-auth.ecocircuito.local",
            "--role",
            "ADMIN",
            "--password-stdin",
            "--reset-password",
        ]
    )
    assert exit_reset == 0

    monkeypatch.setattr("sys.stdin", io.StringIO("CooperativaSegura!2026\n"))
    exit_mgr = auth_cli.main(
        [
            "--email",
            "gestor@it-auth.ecocircuito.local",
            "--role",
            "POINT_MANAGER",
            "--display-name",
            "Cláudia Gestora",
            "--password-stdin",
        ]
    )
    assert exit_mgr == 0

    # Cidadão não acessa rotas de gestor nem admin
    with TestClient(auth_app) as citizen_client:
        csrf = _fetch_csrf(citizen_client)
        assert (
            citizen_client.post(
                "/api/v1/auth/register",
                headers=_auth_headers(csrf),
                json={
                    "email": "cid@it-auth.ecocircuito.local",
                    "password": "EcoCircuito!2026",
                    "consent_privacy": True,
                },
            ).status_code
            == 201
        )
        assert citizen_client.get("/api/v1/_test-rbac/citizen-only").status_code == 200
        assert citizen_client.get("/api/v1/_test-rbac/manager-only").status_code == 403
        assert citizen_client.get("/api/v1/_test-rbac/admin-only").status_code == 403

        # Adulteração do cookie JWT não concede acesso
        citizen_client.cookies.set("ec_access_dev", "header.payload.tampered")
        assert citizen_client.get("/api/v1/_test-rbac/admin-only").status_code == 401

    # Gestor acessa rota de gestor, mas nunca rota de admin nem autoexclusão de cidadão
    with TestClient(auth_app) as mgr_client:
        csrf = _fetch_csrf(mgr_client)
        login = mgr_client.post(
            "/api/v1/auth/login",
            headers=_auth_headers(csrf),
            json={
                "email": "gestor@it-auth.ecocircuito.local",
                "password": "CooperativaSegura!2026",
            },
        )
        assert login.status_code == 200
        assert login.json()["role"] == UserRole.POINT_MANAGER.value
        assert mgr_client.get("/api/v1/_test-rbac/manager-only").status_code == 200
        assert mgr_client.get("/api/v1/_test-rbac/admin-only").status_code == 403
        assert mgr_client.get("/api/v1/_test-rbac/citizen-only").status_code == 403
        assert (
            mgr_client.request(
                "DELETE",
                "/api/v1/auth/me",
                headers=_auth_headers(csrf),
                json={"current_password": "CooperativaSegura!2026", "confirm_deletion": True},
            ).status_code
            == 403
        )

        # Desativar gestor no banco invalida sessão imediatamente mesmo antes de expirar JWT
        engine = create_db_engine(clean_auth_db)
        try:
            with engine.begin() as conn:
                conn.execute(
                    text("UPDATE auth.users SET active = false WHERE email = :e"),
                    {"e": "gestor@it-auth.ecocircuito.local"},
                )
        finally:
            engine.dispose()

        assert mgr_client.get("/api/v1/_test-rbac/manager-only").status_code == 403

    # Admin acessa rota administrativa e novo login do gestor bloqueado falha
    with TestClient(auth_app) as admin_client:
        csrf = _fetch_csrf(admin_client)
        login = admin_client.post(
            "/api/v1/auth/login",
            headers=_auth_headers(csrf),
            json={"email": "admin@it-auth.ecocircuito.local", "password": "RootControl!2026#Eco"},
        )
        assert login.status_code == 200
        assert admin_client.get("/api/v1/_test-rbac/admin-only").status_code == 200

        with TestClient(auth_app) as blocked_mgr:
            blocked_csrf = _fetch_csrf(blocked_mgr)
            blocked_login = blocked_mgr.post(
                "/api/v1/auth/login",
                headers=_auth_headers(blocked_csrf),
                json={
                    "email": "gestor@it-auth.ecocircuito.local",
                    "password": "CooperativaSegura!2026",
                },
            )
            assert blocked_login.status_code == 403


def test_citizen_account_deletion_lgpd_and_manager_restriction(
    auth_app: FastAPI, clean_auth_db: str
) -> None:
    with TestClient(auth_app) as client:
        csrf = _fetch_csrf(client)
        reg = client.post(
            "/api/v1/auth/register",
            headers=_auth_headers(csrf),
            json={
                "email": "delete.me@it-auth.ecocircuito.local",
                "password": "EcoCircuito!2026",
                "display_name": "Apagar",
                "consent_privacy": True,
            },
        )
        assert reg.status_code == 201
        user_id = UUID(reg.json()["id"])

        # Falha com senha incorreta
        wrong_pw = client.request(
            "DELETE",
            "/api/v1/auth/me",
            headers=_auth_headers(csrf),
            json={"current_password": "SenhaIncorreta!999", "confirm_deletion": True},
        )
        assert wrong_pw.status_code == 401
        assert client.get("/api/v1/auth/me").status_code == 200

        # Exclusão real da própria conta
        deleted = client.request(
            "DELETE",
            "/api/v1/auth/me",
            headers=_auth_headers(csrf),
            json={"current_password": "EcoCircuito!2026", "confirm_deletion": True},
        )
        assert deleted.status_code == 204
        assert client.get("/api/v1/auth/me").status_code == 401
        assert client.post("/api/v1/auth/refresh", headers=_auth_headers(csrf)).status_code == 401

        engine = create_db_engine(clean_auth_db)
        try:
            with engine.connect() as conn:
                user_count = conn.execute(
                    text("SELECT count(*) FROM auth.users WHERE id = :id"),
                    {"id": user_id},
                ).scalar_one()
                session_count = conn.execute(
                    text("SELECT count(*) FROM auth.auth_sessions WHERE user_id = :id"),
                    {"id": user_id},
                ).scalar_one()
                assert user_count == 0
                assert session_count == 0
        finally:
            engine.dispose()


def test_rate_limit_blocks_excessive_login_attempts(clean_auth_db: str) -> None:
    strict_settings = _build_test_settings(
        clean_auth_db,
        auth_rate_limit_login_max=3,
        auth_rate_limit_window_seconds=60,
    )
    app = create_app(strict_settings)
    with TestClient(app) as client:
        csrf = _fetch_csrf(client)
        for _ in range(3):
            resp = client.post(
                "/api/v1/auth/login",
                headers=_auth_headers(csrf),
                json={"email": "nobody@example.com", "password": "WrongPassword!2026"},
            )
            assert resp.status_code == 401
        throttled = client.post(
            "/api/v1/auth/login",
            headers=_auth_headers(csrf),
            json={"email": "nobody@example.com", "password": "WrongPassword!2026"},
        )
        assert throttled.status_code == 429
        assert "Retry-After" in throttled.headers
