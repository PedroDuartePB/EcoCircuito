from __future__ import annotations

import os
import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import UUID

import pytest
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.bootstrap import create_app
from app.core.config import Settings
from app.core.database import create_db_engine
from app.modules.auth.infrastructure import cli as auth_cli
from tests.db_guard import resolve_test_database_url

pytestmark = pytest.mark.integration

TEST_CAP_EMAIL_PATTERN = "%@it-cap.ecocircuito.local"
CELULARES_MATERIAL_ID = "00000000-0000-4000-8000-000000000101"
PILHAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000103"


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_phase2_db_url() -> str:
    db_url = _get_test_db_url()
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    prev = os.environ.get("MIGRATION_DATABASE_URL")
    os.environ["MIGRATION_DATABASE_URL"] = db_url
    try:
        command.upgrade(alembic_cfg, "head")
    finally:
        if prev is None:
            os.environ.pop("MIGRATION_DATABASE_URL", None)
        else:
            os.environ["MIGRATION_DATABASE_URL"] = prev
    return db_url


@pytest.fixture
def safe_capacity_scope(migrated_phase2_db_url: str) -> Iterator[tuple[str, list[UUID]]]:
    """Isola apenas os usuários e pontos criados neste teste, preservando contas manuais."""
    created_point_ids: list[UUID] = []

    def _cleanup() -> None:
        engine = create_db_engine(migrated_phase2_db_url)
        try:
            with engine.begin() as conn:
                current_db = conn.execute(text("SELECT current_database()")).scalar_one()
                assert current_db == "ecocircuito_test"

                if created_point_ids:
                    conn.execute(
                        text(
                            "DELETE FROM shared.outbox_events WHERE aggregate_id = ANY(:ids)"
                        ),
                        {"ids": created_point_ids},
                    )
                    conn.execute(
                        text("DELETE FROM location.collection_points WHERE id = ANY(:ids)"),
                        {"ids": created_point_ids},
                    )

                conn.execute(
                    text(
                        """
                        DELETE FROM auth.auth_sessions
                        WHERE user_id IN (
                            SELECT id FROM auth.users WHERE lower(email) LIKE :pattern
                        )
                        """
                    ),
                    {"pattern": TEST_CAP_EMAIL_PATTERN},
                )
                conn.execute(
                    text("DELETE FROM auth.users WHERE lower(email) LIKE :pattern"),
                    {"pattern": TEST_CAP_EMAIL_PATTERN},
                )
        finally:
            engine.dispose()

    _cleanup()
    try:
        yield migrated_phase2_db_url, created_point_ids
    finally:
        _cleanup()


@pytest.fixture
def cap_app(safe_capacity_scope: tuple[str, list[UUID]]) -> FastAPI:
    db_url, _ = safe_capacity_scope
    settings = Settings(
        environment="test",
        database_url=db_url,
        jwt_secret_key="test-only-secret-key-with-at-least-32-chars",
        csrf_secret_key="test-only-csrf-secret-with-at-least-32-chars",
        allowed_origins=["http://localhost:5173", "http://localhost:5174"],
        auth_rate_limit_login_max=50,
        auth_rate_limit_register_max=50,
    )
    return create_app(settings)


def _csrf_and_headers(client: TestClient) -> dict[str, str]:
    resp = client.get("/api/v1/auth/csrf")
    assert resp.status_code == 200
    return {
        "Origin": "http://localhost:5174",
        "X-CSRF-Token": resp.json()["csrf_token"],
    }


def _provision_test_user(
    db_url: str, *, email: str, password: str, role: str, name: str
) -> str:
    import io
    import sys

    prev_db = os.environ.get("DATABASE_URL")
    prev_stdin = sys.stdin
    os.environ["DATABASE_URL"] = db_url
    sys.stdin = io.StringIO(f"{password}\n")
    try:
        code = auth_cli.main(
            [
                "--email",
                email,
                "--role",
                role,
                "--display-name",
                name,
                "--password-stdin",
            ]
        )
        assert code == 0
    finally:
        sys.stdin = prev_stdin
        if prev_db is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db

    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            uid = conn.execute(
                text("SELECT id FROM auth.users WHERE email = :e"), {"e": email}
            ).scalar_one()
            return str(uid)
    finally:
        engine.dispose()


def test_admin_creates_verifies_assigns_and_manager_updates_capacity_with_audit_and_outbox(
    cap_app: FastAPI, safe_capacity_scope: tuple[str, list[UUID]]
) -> None:
    db_url, tracked_points = safe_capacity_scope
    admin_id = _provision_test_user(
        db_url,
        email="adm@it-cap.ecocircuito.local",
        password="EcoRootControl!2026",
        role="ADMIN",
        name="Admin Fase2",
    )
    assert admin_id
    mgr1_id = _provision_test_user(
        db_url,
        email="gestor1@it-cap.ecocircuito.local",
        password="CooperativaSegura!2026",
        role="POINT_MANAGER",
        name="Cláudia Gestora",
    )
    _provision_test_user(
        db_url,
        email="gestor2@it-cap.ecocircuito.local",
        password="ReciclagemSegura!2026",
        role="POINT_MANAGER",
        name="Gepeto Gestor",
    )

    with TestClient(cap_app) as anon_client:
        # Cidadão cadastrado não pode acessar gestão nem administração
        cid_headers = _csrf_and_headers(anon_client)
        reg = anon_client.post(
            "/api/v1/auth/register",
            headers=cid_headers,
            json={
                "email": "cidadao@it-cap.ecocircuito.local",
                "password": "ReciclarBem!2026",
                "consent_privacy": True,
            },
        )
        assert reg.status_code == 201
        cid_id = reg.json()["id"]
        assert anon_client.get("/api/v1/manager/points").status_code == 403
        assert anon_client.get("/api/v1/admin/points").status_code == 403
        assert (
            anon_client.post(
                "/api/v1/admin/points",
                headers=cid_headers,
                json={
                    "name": "Tentativa",
                    "address": "Rua X",
                    "neighborhood": "Centro",
                    "city": "João Pessoa",
                    "state": "PB",
                    "opening_hours": "08h-17h",
                },
            ).status_code
            == 403
        )

    # Admin cria ponto (DRAFT), tenta vincular CITIZEN (422), vincula mgr1 e verifica ponto
    with TestClient(cap_app) as admin_client:
        headers = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=headers,
                json={"email": "adm@it-cap.ecocircuito.local", "password": "EcoRootControl!2026"},
            ).status_code
            == 200
        )

        # Sem CSRF falha
        assert (
            admin_client.post(
                "/api/v1/admin/points",
                headers={"Origin": "http://localhost:5174"},
                json={
                    "name": "Sem CSRF",
                    "address": "Rua X",
                    "neighborhood": "Centro",
                    "city": "João Pessoa",
                    "state": "PB",
                    "opening_hours": "08h-17h",
                },
            ).status_code
            == 403
        )

        created = admin_client.post(
            "/api/v1/admin/points",
            headers=headers,
            json={
                "name": "EcoPonto Manaíra Teste",
                "address": "Av. Edson Ramalho, 100",
                "neighborhood": "Manaíra",
                "city": "João Pessoa",
                "state": "PB",
                "latitude": -7.108,
                "longitude": -34.832,
                "opening_hours": "Seg-Sex 08h às 17h",
                "receiving_cost": "FREE",
            },
        )
        assert created.status_code == 201
        point_id = created.json()["id"]
        tracked_points.append(UUID(point_id))
        assert created.json()["publication_status"] == "DRAFT"

        # Ponto DRAFT não aparece na API pública
        with TestClient(cap_app) as public_client:
            assert (
                public_client.get(f"/api/v1/points/{point_id}/availability").status_code == 404
            )
            assert all(
                p["id"] != point_id
                for p in public_client.get("/api/v1/points/availability").json()
            )

        # Admin não pode atribuir CITIZEN como responsável
        bad_assign = admin_client.post(
            f"/api/v1/admin/points/{point_id}/managers",
            headers=headers,
            json={"user_id": cid_id},
        )
        assert bad_assign.status_code == 422

        # Admin atribui mgr1 e verifica duplicidade
        ok_assign = admin_client.post(
            f"/api/v1/admin/points/{point_id}/managers",
            headers=headers,
            json={"user_id": mgr1_id},
        )
        assert ok_assign.status_code == 201
        dup_assign = admin_client.post(
            f"/api/v1/admin/points/{point_id}/managers",
            headers=headers,
            json={"user_id": mgr1_id},
        )
        assert dup_assign.status_code == 409

        # Publica como VERIFIED
        verified = admin_client.patch(
            f"/api/v1/admin/points/{point_id}/verification",
            headers=headers,
            json={"publication_status": "VERIFIED"},
        )
        assert verified.status_code == 200
        assert verified.json()["publication_status"] == "VERIFIED"

    # API pública mostra NOT_INFORMED inicialmente e ZERO campos brutos internos
    with TestClient(cap_app) as public_client:
        pub = public_client.get(f"/api/v1/points/{point_id}/availability")
        assert pub.status_code == 200
        pub_json = pub.json()
        assert pub_json["capacity_status"] == "NOT_INFORMED"
        for secret_key in ("max_capacity", "current_volume", "occupancy_percentage", "managers"):
            assert secret_key not in pub_json
        assert public_client.get("/api/v1/manager/points").status_code == 401

    # Gestor 2 (sem vínculo) é bloqueado contra IDOR e não pode acessar /admin
    with TestClient(cap_app) as mgr2_client:
        h2 = _csrf_and_headers(mgr2_client)
        assert (
            mgr2_client.post(
                "/api/v1/auth/login",
                headers=h2,
                json={
                    "email": "gestor2@it-cap.ecocircuito.local",
                    "password": "ReciclagemSegura!2026",
                },
            ).status_code
            == 200
        )
        assert mgr2_client.get("/api/v1/manager/points").json() == []
        assert mgr2_client.get(f"/api/v1/manager/points/{point_id}/capacity").status_code == 403
        assert (
            mgr2_client.patch(
                f"/api/v1/points/{point_id}/capacity",
                headers=h2,
                json={
                    "material_id": CELULARES_MATERIAL_ID,
                    "unit": "UNIT",
                    "max_capacity": 100,
                    "current_volume": 10,
                },
            ).status_code
            == 403
        )
        assert mgr2_client.get("/api/v1/admin/points").status_code == 403

    # Gestor 1 atualiza capacidade (79.99 -> AVAILABLE, depois 100 -> FULL + CapacityFull outbox)
    with TestClient(cap_app) as mgr1_client:
        h1 = _csrf_and_headers(mgr1_client)
        assert (
            mgr1_client.post(
                "/api/v1/auth/login",
                headers=h1,
                json={
                    "email": "gestor1@it-cap.ecocircuito.local",
                    "password": "CooperativaSegura!2026",
                },
            ).status_code
            == 200
        )

        # Unidade incompatível (KG para Celulares que exige UNIT)
        bad_unit = mgr1_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h1,
            json={
                "material_id": CELULARES_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 10,
            },
        )
        assert bad_unit.status_code == 422

        # Criação inicial (79.99 / 100 -> AVAILABLE, version=1)
        up1 = mgr1_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h1,
            json={
                "material_id": CELULARES_MATERIAL_ID,
                "unit": "UNIT",
                "max_capacity": 100,
                "current_volume": 79.99,
            },
        )
        assert up1.status_code == 200
        assert up1.json()["status"] == "AVAILABLE"
        assert up1.json()["version"] == 1

        # Transição para FULL (100 / 100 -> FULL, version=2)
        up2 = mgr1_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h1,
            json={
                "material_id": CELULARES_MATERIAL_ID,
                "unit": "UNIT",
                "max_capacity": 100,
                "current_volume": 100,
                "expected_version": 1,
            },
        )
        assert up2.status_code == 200
        assert up2.json()["status"] == "FULL"
        assert up2.json()["version"] == 2

        # Versão obsoleta falha com 409 Conflict
        stale = mgr1_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h1,
            json={
                "material_id": CELULARES_MATERIAL_ID,
                "unit": "UNIT",
                "max_capacity": 100,
                "current_volume": 50,
                "expected_version": 1,
            },
        )
        assert stale.status_code == 409

        # Consulta detalhes privados e auditoria
        priv = mgr1_client.get(f"/api/v1/manager/points/{point_id}/capacity")
        assert priv.status_code == 200
        assert len(priv.json()["recent_audits"]) == 2

    # Pública reflete apenas FULL sem números internos
    with TestClient(cap_app) as public_client:
        pub = public_client.get(f"/api/v1/points/{point_id}/availability")
        assert pub.status_code == 200
        pub_json = pub.json()
        assert pub_json["capacity_status"] == "FULL"
        assert "current_volume" not in pub_json
        assert "max_capacity" not in pub_json

    # Verifica auditoria e outbox no PostgreSQL
    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            events = list(
                conn.execute(
                    text(
                        "SELECT event_type FROM shared.outbox_events WHERE aggregate_id = :pid"
                    ),
                    {"pid": UUID(point_id)},
                ).scalars()
            )
            assert "CapacityUpdated" in events
            assert "CapacityFull" in events
            assert events.count("CapacityFull") == 1
    finally:
        engine.dispose()


def test_concurrent_capacity_updates_prevent_lost_update(
    cap_app: FastAPI, safe_capacity_scope: tuple[str, list[UUID]]
) -> None:
    db_url, tracked_points = safe_capacity_scope
    _provision_test_user(
        db_url,
        email="adm.conc@it-cap.ecocircuito.local",
        password="EcoRootControl!2026",
        role="ADMIN",
        name="Admin Concorrência",
    )
    mgr_id = _provision_test_user(
        db_url,
        email="mgr.conc@it-cap.ecocircuito.local",
        password="CooperativaConc!2026",
        role="POINT_MANAGER",
        name="Gestor Concorrência",
    )

    with TestClient(cap_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.conc@it-cap.ecocircuito.local",
                    "password": "EcoRootControl!2026",
                },
            ).status_code
            == 200
        )
        point_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Concorrência",
                "address": "Rua das Flores, 50",
                "neighborhood": "Bancários",
                "city": "João Pessoa",
                "state": "PB",
                "opening_hours": "08h-17h",
            },
        ).json()["id"]
        tracked_points.append(UUID(point_id))
        assert (
            admin_client.post(
                f"/api/v1/admin/points/{point_id}/managers",
                headers=h_adm,
                json={"user_id": mgr_id},
            ).status_code
            == 201
        )

    # Cria versão inicial (version=1) em Pilhas (KG)
    with TestClient(cap_app) as mgr_client:
        h_mgr = _csrf_and_headers(mgr_client)
        assert (
            mgr_client.post(
                "/api/v1/auth/login",
                headers=h_mgr,
                json={
                    "email": "mgr.conc@it-cap.ecocircuito.local",
                    "password": "CooperativaConc!2026",
                },
            ).status_code
            == 200
        )
        init_resp = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 50,
                "current_volume": 10,
            },
        )
        assert init_resp.status_code == 200
        assert init_resp.json()["version"] == 1

    barrier = threading.Barrier(2)

    def _concurrent_patch(volume: float) -> int:
        with TestClient(cap_app) as worker:
            h = _csrf_and_headers(worker)
            assert (
                worker.post(
                    "/api/v1/auth/login",
                    headers=h,
                    json={
                        "email": "mgr.conc@it-cap.ecocircuito.local",
                        "password": "CooperativaConc!2026",
                    },
                ).status_code
                == 200
            )
            barrier.wait(timeout=5)
            resp = worker.patch(
                f"/api/v1/points/{point_id}/capacity",
                headers=h,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 50,
                    "current_volume": volume,
                    "expected_version": 1,
                },
            )
            return resp.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_concurrent_patch, [40.0, 45.0]))

    assert sorted(results) == [200, 409]


def test_rigid_capacity_limit_historical_regularization_and_admin_limit_change(
    cap_app: FastAPI, safe_capacity_scope: tuple[str, list[UUID]]
) -> None:
    db_url, tracked_points = safe_capacity_scope
    engine_snapshot = create_db_engine(db_url)
    try:
        with engine_snapshot.connect() as conn:
            manual_cap_before = conn.execute(
                text(
                    "SELECT current_volume, max_capacity, status, version "
                    "FROM location.point_capacities "
                    "WHERE point_id = CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID) "
                    "ORDER BY material_id"
                )
            ).all()
            manual_audit_before = conn.execute(
                text(
                    "SELECT COUNT(*) FROM location.capacity_audit "
                    "WHERE point_id = CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID)"
                )
            ).scalar_one()
    finally:
        engine_snapshot.dispose()

    _provision_test_user(
        db_url,
        email="adm.over@it-cap.ecocircuito.local",
        password="EcoRootControl!2026",
        role="ADMIN",
        name="Admin Over",
    )
    mgr_id = _provision_test_user(
        db_url,
        email="mgr.over@it-cap.ecocircuito.local",
        password="CooperativaOver!2026",
        role="POINT_MANAGER",
        name="Gestor Over",
    )

    with TestClient(cap_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.over@it-cap.ecocircuito.local",
                    "password": "EcoRootControl!2026",
                },
            ).status_code
            == 200
        )
        point_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Regra Rígida Teste",
                "address": "Rua da Praia, 222",
                "neighborhood": "Cabo Branco",
                "city": "João Pessoa",
                "state": "PB",
                "opening_hours": "08h-17h",
            },
        ).json()["id"]
        tracked_points.append(UUID(point_id))
        assert (
            admin_client.post(
                f"/api/v1/admin/points/{point_id}/managers",
                headers=h_adm,
                json={"user_id": mgr_id},
            ).status_code
            == 201
        )
        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{point_id}/verification",
                headers=h_adm,
                json={"publication_status": "VERIFIED"},
            ).status_code
            == 200
        )

        # Admin também é bloqueado pela regra rígida (mesmo enviando campos legados)
        adm_rejected = admin_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_adm,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 120,
                "confirm_overcapacity": True,
                "overcapacity_reason": "Tentativa legada que deve ser recusada",
            },
        )
        assert adm_rejected.status_code == 422
        assert adm_rejected.json()["error"]["code"] == "CAPACITY_LIMIT_EXCEEDED"

    with TestClient(cap_app) as mgr_client:
        h_mgr = _csrf_and_headers(mgr_client)
        assert (
            mgr_client.post(
                "/api/v1/auth/login",
                headers=h_mgr,
                json={
                    "email": "mgr.over@it-cap.ecocircuito.local",
                    "password": "CooperativaOver!2026",
                },
            ).status_code
            == 200
        )

        # 1. Configuração inicial dentro do limite: 95/100 (v1)
        ok_init = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 95,
            },
        )
        assert ok_init.status_code == 200
        assert ok_init.json()["version"] == 1
        assert ok_init.json()["is_overcapacity"] is False

        # 2. Tentativas de burlar alterando max_capacity diretamente -> 403
        for attempted_max in (80, 200):
            bypass_max = mgr_client.patch(
                f"/api/v1/points/{point_id}/capacity",
                headers=h_mgr,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": attempted_max,
                    "current_volume": 95,
                    "expected_version": 1,
                },
            )
            assert bypass_max.status_code == 403
            assert bypass_max.json()["error"]["code"] == "MAX_CAPACITY_CHANGE_RESTRICTED"

        # 3. Qualquer volume acima do limite (101/100, 125/100) -> 422
        for blocked_vol, use_confirm in ((101, False), (125, True)):
            rejected = mgr_client.patch(
                f"/api/v1/points/{point_id}/capacity",
                headers=h_mgr,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 100,
                    "current_volume": blocked_vol,
                    "expected_version": 1,
                    "confirm_overcapacity": use_confirm,
                    "overcapacity_reason": "Motivo válido que não deve mais burlar o teto"
                    if use_confirm
                    else None,
                },
            )
            assert rejected.status_code == 422
            assert rejected.json()["error"]["code"] == "CAPACITY_LIMIT_EXCEEDED"

        details_before = mgr_client.get(f"/api/v1/manager/points/{point_id}/capacity").json()
        assert details_before["capacities"][0]["version"] == 1
        assert len(details_before["recent_audits"]) == 1

    # 4. Simula registro histórico pré-existente 125/100 APENAS no ponto isolado deste teste
    engine_hist = create_db_engine(db_url)
    try:
        with engine_hist.begin() as conn:
            conn.execute(
                text(
                    "UPDATE location.point_capacities "
                    "SET current_volume = 125.00, status = 'FULL', version = 2 "
                    "WHERE point_id = CAST(:pid AS UUID) AND material_id = CAST(:mid AS UUID)"
                ),
                {"pid": point_id, "mid": PILHAS_MATERIAL_ID},
            )
            conn.execute(
                text(
                    "INSERT INTO location.capacity_audit "
                    "(id, point_id, material_id, actor_user_id, actor_role, "
                    "previous_status, new_status, previous_version, new_version, "
                    "new_unit, new_max_capacity, new_current_volume, "
                    "is_exceptional, overcapacity_reason) "
                    "VALUES (gen_random_uuid(), CAST(:pid AS UUID), CAST(:mid AS UUID), "
                    "CAST(:uid AS UUID), 'POINT_MANAGER', 'NEAR_LIMIT', 'FULL', 1, 2, "
                    "'KG', 100.00, 125.00, TRUE, "
                    "'Carga histórica recebida antes da regra rígida')"
                ),
                {"pid": point_id, "mid": PILHAS_MATERIAL_ID, "uid": str(mgr_id)},
            )
    finally:
        engine_hist.dispose()

    with TestClient(cap_app) as mgr_client:
        h_mgr = _csrf_and_headers(mgr_client)
        assert (
            mgr_client.post(
                "/api/v1/auth/login",
                headers=h_mgr,
                json={
                    "email": "mgr.over@it-cap.ecocircuito.local",
                    "password": "CooperativaOver!2026",
                },
            ).status_code
            == 200
        )

        # Em sobrecarga histórica (125/100): aumentar (130) ou manter (125) é bloqueado (422)
        for bad_hist_vol in (130, 125):
            hist_fail = mgr_client.patch(
                f"/api/v1/points/{point_id}/capacity",
                headers=h_mgr,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 100,
                    "current_volume": bad_hist_vol,
                    "expected_version": 2,
                    "confirm_overcapacity": True,
                    "overcapacity_reason": "Tentativa inválida de manter ou ampliar sobrecarga",
                },
            )
            assert hist_fail.status_code == 422
            assert hist_fail.json()["error"]["code"] == "CAPACITY_LIMIT_EXCEEDED"

        # Redução corretiva 125 -> 110 permitida (v3)
        reduced = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 110,
                "expected_version": 2,
            },
        )
        assert reduced.status_code == 200
        assert reduced.json()["is_overcapacity"] is True
        assert reduced.json()["excess_volume"] == 10.0
        assert reduced.json()["version"] == 3

        # Regularização exata no teto 110 -> 100 (v4 FULL sem sobrecarga)
        at_limit = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 100,
                "expected_version": 3,
            },
        )
        assert at_limit.status_code == 200
        assert at_limit.json()["status"] == "FULL"
        assert at_limit.json()["is_overcapacity"] is False
        assert at_limit.json()["excess_volume"] == 0.0
        assert at_limit.json()["version"] == 4

        # Resolução para nível disponível 100 -> 70 (v5 AVAILABLE)
        resolved = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 70,
                "expected_version": 4,
            },
        )
        assert resolved.status_code == 200
        assert resolved.json()["status"] == "AVAILABLE"
        assert resolved.json()["version"] == 5

        # Depois de regularizado, tentar voltar para 125 é bloqueado (422)
        re_overload = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 100,
                "current_volume": 125,
                "expected_version": 5,
            },
        )
        assert re_overload.status_code == 422
        assert re_overload.json()["error"]["code"] == "CAPACITY_LIMIT_EXCEEDED"

        # 5. Fluxo oficial de alteração de capacidade máxima: solicitação -> admin
        req_limit = mgr_client.post(
            "/api/v1/manager/requests/capacity-limit",
            headers=h_mgr,
            json={
                "point_id": point_id,
                "material_id": PILHAS_MATERIAL_ID,
                "proposed_max_capacity": 180,
                "request_notes": "Instalação de novo contêiner de pilhas na unidade",
            },
        )
        assert req_limit.status_code == 201
        req_id = req_limit.json()["id"]
        assert req_limit.json()["request_type"] == "CAPACITY_LIMIT_CHANGE"
        assert req_limit.json()["proposed_max_capacity"] == 180.0

    with TestClient(cap_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.over@it-cap.ecocircuito.local",
                    "password": "EcoRootControl!2026",
                },
            ).status_code
            == 200
        )
        approved = admin_client.post(
            f"/api/v1/admin/requests/{req_id}/approve",
            headers=h_adm,
            json={"review_note": "Ampliação estrutural verificada"},
        )
        assert approved.status_code == 200
        assert approved.json()["status"] == "APPROVED"

        # Ajuste direto pelo ADMIN com justificativa obrigatória (v7)
        direct_adj = admin_client.patch(
            f"/api/v1/admin/points/{point_id}/capacity-limit",
            headers=h_adm,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "new_max_capacity": 200,
                "expected_version": 6,
                "reason": "Expansão final autorizada pela diretoria",
            },
        )
        assert direct_adj.status_code == 200
        assert direct_adj.json()["max_capacity"] == 200.0
        assert direct_adj.json()["version"] == 7

    with TestClient(cap_app) as mgr_client:
        h_mgr = _csrf_and_headers(mgr_client)
        assert (
            mgr_client.post(
                "/api/v1/auth/login",
                headers=h_mgr,
                json={
                    "email": "mgr.over@it-cap.ecocircuito.local",
                    "password": "CooperativaOver!2026",
                },
            ).status_code
            == 200
        )
        # Com limite 200 aprovado, gestor pode registrar 150/200 (v8), mas 201/200 falha
        after_expand = mgr_client.patch(
            f"/api/v1/points/{point_id}/capacity",
            headers=h_mgr,
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "unit": "KG",
                "max_capacity": 200,
                "current_volume": 150,
                "expected_version": 7,
            },
        )
        assert after_expand.status_code == 200
        assert after_expand.json()["version"] == 8

        audits = mgr_client.get(f"/api/v1/manager/points/{point_id}/capacity").json()[
            "recent_audits"
        ]
        assert len(audits) == 8
        exceptional_audits = [a for a in audits if a["is_exceptional"]]
        assert len(exceptional_audits) == 1
        assert (
            exceptional_audits[0]["overcapacity_reason"]
            == "Carga histórica recebida antes da regra rígida"
        )
        admin_notes = [a.get("audit_note") for a in audits if a.get("audit_note")]
        assert any("Ampliação estrutural verificada" in note for note in admin_notes)
        assert any(
            "Expansão final autorizada pela diretoria" in note for note in admin_notes
        )

    # API pública nunca vaza volume, excesso ou justificativa
    with TestClient(cap_app) as pub_client:
        pub_resp = pub_client.get(f"/api/v1/points/{point_id}/availability")
        assert pub_resp.status_code == 200
        pub_data = pub_resp.json()
        for forbidden in (
            "excess_volume",
            "is_overcapacity",
            "overcapacity_reason",
            "audit_note",
            "recent_audits",
        ):
            assert forbidden not in pub_data

    # Verifica preservação absoluta das contas manuais e do ponto manual em ecocircuito_test
    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            manual_cap_after = conn.execute(
                text(
                    "SELECT current_volume, max_capacity, status, version "
                    "FROM location.point_capacities "
                    "WHERE point_id = CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID) "
                    "ORDER BY material_id"
                )
            ).all()
            manual_audit_after = conn.execute(
                text(
                    "SELECT COUNT(*) FROM location.capacity_audit "
                    "WHERE point_id = CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID)"
                )
            ).scalar_one()
            assert manual_cap_after == manual_cap_before
            assert manual_audit_after == manual_audit_before
    finally:
        engine.dispose()
