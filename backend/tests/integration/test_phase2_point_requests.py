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

TEST_REQ_EMAIL_PATTERN = "%@it-req.ecocircuito.local"
CELULARES_MATERIAL_ID = "00000000-0000-4000-8000-000000000101"


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_req_db_url() -> str:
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
def safe_request_scope(
    migrated_req_db_url: str,
) -> Iterator[tuple[str, list[UUID], list[UUID]]]:
    """Limpa exclusivamente usuários, pontos e solicitações criados neste teste."""
    created_point_ids: list[UUID] = []
    created_request_ids: list[UUID] = []

    def _cleanup() -> None:
        engine = create_db_engine(migrated_req_db_url)
        try:
            with engine.begin() as conn:
                current_db = conn.execute(text("SELECT current_database()")).scalar_one()
                assert current_db == "ecocircuito_test"

                all_agg_ids = [*created_point_ids, *created_request_ids]
                if all_agg_ids:
                    conn.execute(
                        text("DELETE FROM shared.outbox_events WHERE aggregate_id = ANY(:ids)"),
                        {"ids": all_agg_ids},
                    )
                if created_request_ids:
                    conn.execute(
                        text("DELETE FROM location.point_requests WHERE id = ANY(:ids)"),
                        {"ids": created_request_ids},
                    )
                conn.execute(
                    text(
                        """
                        DELETE FROM location.point_requests
                        WHERE requester_user_id IN (
                            SELECT id FROM auth.users WHERE lower(email) LIKE :pattern
                        )
                        """
                    ),
                    {"pattern": TEST_REQ_EMAIL_PATTERN},
                )
                if created_point_ids:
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
                    {"pattern": TEST_REQ_EMAIL_PATTERN},
                )
                conn.execute(
                    text("DELETE FROM auth.users WHERE lower(email) LIKE :pattern"),
                    {"pattern": TEST_REQ_EMAIL_PATTERN},
                )
        finally:
            engine.dispose()

    _cleanup()
    try:
        yield migrated_req_db_url, created_point_ids, created_request_ids
    finally:
        _cleanup()


@pytest.fixture
def req_app(safe_request_scope: tuple[str, list[UUID], list[UUID]]) -> FastAPI:
    db_url, _, _ = safe_request_scope
    settings = Settings(
        environment="test",
        database_url=db_url,
        jwt_secret_key="test-only-secret-key-with-at-least-32-chars",
        csrf_secret_key="test-only-csrf-secret-with-at-least-32-chars",
        allowed_origins=["http://localhost:5173", "http://localhost:5174"],
        auth_rate_limit_login_max=100,
        auth_rate_limit_register_max=100,
    )
    return create_app(settings)


def _csrf_headers(client: TestClient) -> dict[str, str]:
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
            ["--email", email, "--role", role, "--display-name", name, "--password-stdin"]
        )
        assert code == 0
    finally:
        sys.stdin = prev_stdin
        if prev_db is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db
    return email


def _login_client(app: FastAPI, *, email: str, password: str) -> TestClient:
    client = TestClient(app)
    headers = _csrf_headers(client)
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers=headers,
    )
    assert resp.status_code == 200
    return client


def test_new_point_request_lifecycle_stays_draft_until_verified(
    req_app: FastAPI,
    safe_request_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, created_point_ids, created_request_ids = safe_request_scope
    mgr_email = _provision_test_user(
        db_url,
        email="gestor.novo@it-req.ecocircuito.local",
        password="ManagerReq!2026",
        role="POINT_MANAGER",
        name="Gestora Novo Ponto",
    )
    adm_email = _provision_test_user(
        db_url,
        email="admin.novo@it-req.ecocircuito.local",
        password="AdminReq!2026",
        role="ADMIN",
        name="Admin Analisador",
    )

    mgr_client = _login_client(req_app, email=mgr_email, password="ManagerReq!2026")
    adm_client = _login_client(req_app, email=adm_email, password="AdminReq!2026")

    # 1. Gestor cria solicitação de novo ponto (requer CSRF)
    no_csrf = mgr_client.post(
        "/api/v1/manager/requests/new-point",
        json={
            "name": "EcoPonto Solicitação 1",
            "address": "Rua das Acácias, 100",
            "neighborhood": "Bancários",
            "city": "João Pessoa",
            "state": "PB",
            "opening_hours": "Seg a Sex, 08h às 17h",
            "receiving_cost": "FREE",
        },
        headers={"Origin": "http://localhost:5174"},
    )
    assert no_csrf.status_code == 403

    # Rejeita campos não permitidos (mass assignment)
    mass_assign = mgr_client.post(
        "/api/v1/manager/requests/new-point",
        json={
            "name": "EcoPonto Mass",
            "address": "Rua Mass, 10",
            "neighborhood": "Centro",
            "city": "João Pessoa",
            "state": "PB",
            "opening_hours": "08h-17h",
            "publication_status": "VERIFIED",
        },
        headers=_csrf_headers(mgr_client),
    )
    assert mass_assign.status_code == 422

    create_req = mgr_client.post(
        "/api/v1/manager/requests/new-point",
        json={
            "name": "EcoPonto Solicitado Teste",
            "address": "Rua das Acácias, 100",
            "neighborhood": "Bancários",
            "city": "João Pessoa",
            "state": "PB",
            "opening_hours": "Seg a Sex, 08h às 17h",
            "receiving_cost": "FREE",
            "request_notes": "Unidade comunitária",
        },
        headers=_csrf_headers(mgr_client),
    )
    assert create_req.status_code == 201
    req_data = create_req.json()
    req_id = UUID(req_data["id"])
    created_request_ids.append(req_id)
    assert req_data["status"] == "PENDING"
    assert req_data["request_type"] == "NEW_POINT"

    # Envio duplicado pendente é bloqueado (409)
    dup_req = mgr_client.post(
        "/api/v1/manager/requests/new-point",
        json={
            "name": "ecoponto solicitado teste",
            "address": "rua das acácias, 100",
            "neighborhood": "Bancários",
            "city": "joão pessoa",
            "state": "PB",
            "opening_hours": "Seg a Sex, 08h às 17h",
        },
        headers=_csrf_headers(mgr_client),
    )
    assert dup_req.status_code == 409

    # Ponto pendente NÃO aparece em /manager/points nem no catálogo público
    assert mgr_client.get("/api/v1/manager/points").json() == []
    public_before = TestClient(req_app).get("/api/v1/points/availability").json()
    assert all(p["name"] != "EcoPonto Solicitado Teste" for p in public_before)

    # Gestor não pode aprovar a própria solicitação
    self_approve = mgr_client.post(
        f"/api/v1/admin/requests/{req_id}/approve",
        json={"review_note": "Autoaprovado"},
        headers=_csrf_headers(mgr_client),
    )
    assert self_approve.status_code == 403

    # Admin aprova solicitação -> ponto nasce em DRAFT e vinculado ao solicitante
    adm_list = adm_client.get("/api/v1/admin/requests?status_filter=PENDING")
    assert adm_list.status_code == 200
    assert any(item["id"] == str(req_id) for item in adm_list.json())

    approved = adm_client.post(
        f"/api/v1/admin/requests/{req_id}/approve",
        json={"review_note": "Documentação conferida"},
        headers=_csrf_headers(adm_client),
    )
    assert approved.status_code == 200
    approved_body = approved.json()
    assert approved_body["status"] == "APPROVED"
    assert approved_body["target_point"]["publication_status"] == "DRAFT"
    created_pt_id = UUID(approved_body["target_point_id"])
    created_point_ids.append(created_pt_id)

    # Não pode ser aprovado novamente
    reapprove = adm_client.post(
        f"/api/v1/admin/requests/{req_id}/approve",
        json={},
        headers=_csrf_headers(adm_client),
    )
    assert reapprove.status_code == 409

    # Ainda NÃO aparece no catálogo público até verificação explícita (DRAFT)
    public_after_approve = TestClient(req_app).get("/api/v1/points/availability").json()
    assert all(p["id"] != str(created_pt_id) for p in public_after_approve)

    # Gestor já enxerga o ponto e consegue editar capacidade
    mgr_points = mgr_client.get("/api/v1/manager/points").json()
    assert [p["id"] for p in mgr_points] == [str(created_pt_id)]
    patch_cap = mgr_client.patch(
        f"/api/v1/points/{created_pt_id}/capacity",
        json={
            "material_id": CELULARES_MATERIAL_ID,
            "unit": "UNIT",
            "max_capacity": 80,
            "current_volume": 10,
            "expected_version": 0,
        },
        headers=_csrf_headers(mgr_client),
    )
    assert patch_cap.status_code == 200


def _snapshot_non_test_users(db_url: str) -> list[tuple[object, ...]]:
    """Captura snapshot imutável das contas fora do escopo isolado deste módulo."""
    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            rows = conn.execute(
                text(
                    "SELECT id, email, role, active, deleted_at, updated_at "
                    "FROM auth.users "
                    "WHERE lower(email) NOT LIKE :pattern "
                    "ORDER BY id"
                ),
                {"pattern": TEST_REQ_EMAIL_PATTERN},
            ).all()
            return [tuple(row) for row in rows]
    finally:
        engine.dispose()


def test_link_existing_request_rbac_idor_rejection_and_concurrency(
    req_app: FastAPI,
    safe_request_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, created_point_ids, created_request_ids = safe_request_scope
    non_test_users_before = _snapshot_non_test_users(db_url)

    mgr1_email = _provision_test_user(
        db_url,
        email="gestor1.link@it-req.ecocircuito.local",
        password="ManagerReq!2026",
        role="POINT_MANAGER",
        name="Gestor Um",
    )
    mgr2_email = _provision_test_user(
        db_url,
        email="gestor2.link@it-req.ecocircuito.local",
        password="ManagerReq!2026",
        role="POINT_MANAGER",
        name="Gestor Dois",
    )
    adm_email = _provision_test_user(
        db_url,
        email="admin.link@it-req.ecocircuito.local",
        password="AdminReq!2026",
        role="ADMIN",
        name="Admin Link",
    )

    adm_client = _login_client(req_app, email=adm_email, password="AdminReq!2026")
    mgr1_client = _login_client(req_app, email=mgr1_email, password="ManagerReq!2026")
    mgr2_client = _login_client(req_app, email=mgr2_email, password="ManagerReq!2026")

    # Cidadão público registrado não pode acessar endpoints de solicitação
    cit_client = TestClient(req_app)
    cit_reg = cit_client.post(
        "/api/v1/auth/register",
        json={
            "email": "cidadao.link@it-req.ecocircuito.local",
            "password": "CitizenReq!2026",
            "display_name": "Cidadão",
            "consent_privacy": True,
        },
        headers=_csrf_headers(cit_client),
    )
    assert cit_reg.status_code == 201
    assert cit_client.get("/api/v1/manager/requests").status_code == 403
    assert (
        cit_client.post(
            "/api/v1/manager/requests/link-existing",
            json={"point_id": CELULARES_MATERIAL_ID},
            headers=_csrf_headers(cit_client),
        ).status_code
        == 403
    )

    # Admin cria ponto VERIFIED existente
    pt_resp = adm_client.post(
        "/api/v1/admin/points",
        json={
            "name": "EcoPonto Existente Link",
            "address": "Av. Epitácio Pessoa, 500",
            "neighborhood": "Tambauzinho",
            "city": "João Pessoa",
            "state": "PB",
            "opening_hours": "08h-18h",
            "receiving_cost": "FREE",
        },
        headers=_csrf_headers(adm_client),
    )
    assert pt_resp.status_code == 201
    pt_id = UUID(pt_resp.json()["id"])
    created_point_ids.append(pt_id)

    ver_resp = adm_client.patch(
        f"/api/v1/admin/points/{pt_id}/verification",
        json={"publication_status": "VERIFIED"},
        headers=_csrf_headers(adm_client),
    )
    assert ver_resp.status_code == 200

    # Directory seguro lista ponto sem vazar volumes nem dados de terceiros
    dir_items = mgr1_client.get("/api/v1/manager/points/directory?q=Existente%20Link").json()
    assert len(dir_items) == 1
    assert dir_items[0]["already_assigned"] is False
    assert dir_items[0]["has_pending_request"] is False
    assert "managers" not in dir_items[0]

    # Gestor 1 solicita vínculo; enquanto pendente NÃO pode editar capacidade
    link_resp = mgr1_client.post(
        "/api/v1/manager/requests/link-existing",
        json={"point_id": str(pt_id), "request_notes": "Coordeno este ponto"},
        headers=_csrf_headers(mgr1_client),
    )
    assert link_resp.status_code == 201
    req1_id = UUID(link_resp.json()["id"])
    created_request_ids.append(req1_id)

    # Gestor 2 não vê solicitação do Gestor 1 (anti-IDOR)
    assert mgr2_client.get("/api/v1/manager/requests").json() == []

    # Enquanto pendente, edição privada permanece 403 Forbidden
    forbidden_patch = mgr1_client.patch(
        f"/api/v1/points/{pt_id}/capacity",
        json={
            "material_id": CELULARES_MATERIAL_ID,
            "unit": "UNIT",
            "max_capacity": 50,
            "current_volume": 5,
            "expected_version": 0,
        },
        headers=_csrf_headers(mgr1_client),
    )
    assert forbidden_patch.status_code == 403

    # Concorrência na aprovação do mesmo request_id: 1 sucesso (200) e 1 conflito (409)
    barrier = threading.Barrier(2)
    w1 = _login_client(req_app, email=adm_email, password="AdminReq!2026")
    w2 = _login_client(req_app, email=adm_email, password="AdminReq!2026")
    worker_pairs = [(w1, _csrf_headers(w1)), (w2, _csrf_headers(w2))]

    def _approve_worker(pair: tuple[TestClient, dict[str, str]]) -> int:
        worker_client, headers = pair
        barrier.wait(timeout=15)
        r = worker_client.post(
            f"/api/v1/admin/requests/{req1_id}/approve",
            json={"review_note": "Aprovado"},
            headers=headers,
        )
        return r.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = sorted(list(pool.map(_approve_worker, worker_pairs)))
    assert statuses == [200, 409]

    # Dados e publication_status VERIFIED do ponto existente foram preservados
    mgr1_cap = mgr1_client.get(f"/api/v1/manager/points/{pt_id}/capacity")
    assert mgr1_cap.status_code == 200
    assert mgr1_cap.json()["point"]["publication_status"] == "VERIFIED"
    assert mgr1_cap.json()["point"]["address"] == "Av. Epitácio Pessoa, 500"

    # Gestor 2 solicita vínculo e é rejeitado com justificativa obrigatória
    link2_resp = mgr2_client.post(
        "/api/v1/manager/requests/link-existing",
        json={"point_id": str(pt_id)},
        headers=_csrf_headers(mgr2_client),
    )
    assert link2_resp.status_code == 201
    req2_id = UUID(link2_resp.json()["id"])
    created_request_ids.append(req2_id)

    bad_reject = adm_client.post(
        f"/api/v1/admin/requests/{req2_id}/reject",
        json={"review_note": "no"},
        headers=_csrf_headers(adm_client),
    )
    assert bad_reject.status_code == 422

    rejected = adm_client.post(
        f"/api/v1/admin/requests/{req2_id}/reject",
        json={"review_note": "Vínculo não comprovado pela coordenação local."},
        headers=_csrf_headers(adm_client),
    )
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "REJECTED"

    mgr2_reqs = mgr2_client.get("/api/v1/manager/requests").json()
    assert len(mgr2_reqs) == 1
    assert mgr2_reqs[0]["status"] == "REJECTED"
    assert "Vínculo não comprovado" in mgr2_reqs[0]["review_note"]
    assert mgr2_client.get("/api/v1/manager/points").json() == []

    # Verifica preservação das contas não pertencentes ao teste (snapshot pode ser vazio no CI)
    assert _snapshot_non_test_users(db_url) == non_test_users_before
