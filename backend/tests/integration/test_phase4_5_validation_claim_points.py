from __future__ import annotations

import os
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.bootstrap import create_app
from app.core.config import Settings
from app.core.database import create_db_engine
from app.shared.domain.auth import UserRole
from tests.db_guard import resolve_test_database_url

pytestmark = pytest.mark.integration

TEST_VCP_EMAIL_PATTERN = "%@it-vcp.ecocircuito.local"
PILHAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000103"
CABOS_MATERIAL_ID = "00000000-0000-4000-8000-000000000104"


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_vcp_db_url() -> str:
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
def isolated_vcp_scope(
    migrated_vcp_db_url: str,
) -> Iterator[tuple[str, list[UUID], list[UUID]]]:
    """Isola pontos, descartes e restaura scoring_program_config após os testes."""
    created_point_ids: list[UUID] = []
    created_disposal_ids: list[UUID] = []

    engine = create_db_engine(migrated_vcp_db_url)
    with engine.begin() as conn:
        orig_cfg = conn.execute(
            text(
                "SELECT program_name, is_active, policy_notes "
                "FROM registry.scoring_program_config WHERE id = 1"
            )
        ).mappings().one()
        orig_rules = conn.execute(
            text(
                "SELECT material_id, points_per_unit, is_enabled, rule_description "
                "FROM registry.scoring_rules"
            )
        ).mappings().all()
        conn.execute(
            text("DELETE FROM auth.users WHERE email LIKE :pattern"),
            {"pattern": TEST_VCP_EMAIL_PATTERN},
        )
    engine.dispose()

    try:
        yield migrated_vcp_db_url, created_point_ids, created_disposal_ids
    finally:
        cleanup_engine = create_db_engine(migrated_vcp_db_url)
        with cleanup_engine.begin() as conn:
            if created_disposal_ids:
                conn.execute(
                    text(
                        "DELETE FROM registry.citizen_points_ledger "
                        "WHERE disposal_record_id = ANY(:ids)"
                    ),
                    {"ids": created_disposal_ids},
                )
                conn.execute(
                    text(
                        "DELETE FROM registry.disposal_validations "
                        "WHERE disposal_record_id = ANY(:ids)"
                    ),
                    {"ids": created_disposal_ids},
                )
                conn.execute(
                    text(
                        "DELETE FROM registry.disposal_claim_tokens "
                        "WHERE disposal_record_id = ANY(:ids)"
                    ),
                    {"ids": created_disposal_ids},
                )
                conn.execute(
                    text(
                        "DELETE FROM shared.outbox_events WHERE aggregate_id = ANY(:ids)"
                    ),
                    {"ids": created_disposal_ids},
                )
                conn.execute(
                    text(
                        "DELETE FROM registry.disposal_idempotency "
                        "WHERE disposal_record_id = ANY(:ids)"
                    ),
                    {"ids": created_disposal_ids},
                )
                conn.execute(
                    text(
                        "DELETE FROM registry.citizen_disposal_links "
                        "WHERE disposal_record_id = ANY(:ids)"
                    ),
                    {"ids": created_disposal_ids},
                )
                conn.execute(
                    text("DELETE FROM registry.disposal_records WHERE id = ANY(:ids)"),
                    {"ids": created_disposal_ids},
                )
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
                    "UPDATE registry.scoring_program_config "
                    "SET program_name = :n, is_active = :a, policy_notes = :p WHERE id = 1"
                ),
                {
                    "n": orig_cfg["program_name"],
                    "a": orig_cfg["is_active"],
                    "p": orig_cfg["policy_notes"],
                },
            )
            for rule in orig_rules:
                conn.execute(
                    text(
                        "UPDATE registry.scoring_rules "
                        "SET points_per_unit = :pts, is_enabled = :en, rule_description = :d "
                        "WHERE material_id = :mid"
                    ),
                    {
                        "pts": rule["points_per_unit"],
                        "en": rule["is_enabled"],
                        "d": rule["rule_description"],
                        "mid": rule["material_id"],
                    },
                )
            conn.execute(
                text("DELETE FROM auth.users WHERE email LIKE :pattern"),
                {"pattern": TEST_VCP_EMAIL_PATTERN},
            )
        cleanup_engine.dispose()


def _build_app(db_url: str) -> FastAPI:
    settings = Settings(
        environment="development",
        database_url=db_url,
        jwt_secret_key="test-jwt-secret-key-at-least-32-chars-ok",
        csrf_secret_key="test-csrf-secret-key-at-least-32-chars-ok",
        disposal_receipt_pepper="test-receipt-pepper-at-least-32-chars-ok",
        allowed_origins=["http://localhost:5173"],
        registry_rate_limit_submit_max=200,
        registry_rate_limit_lookup_max=200,
        registry_rate_limit_claim_max=200,
        registry_rate_limit_manager_lookup_max=200,
    )
    return create_app(settings)


def _provision(
    app: FastAPI,
    *,
    email: str,
    password: str,
    role: UserRole,
    display_name: str,
) -> UUID:
    auth_service = app.state.auth_service
    if role == UserRole.CITIZEN:
        res = auth_service.register_citizen(
            email=email,
            password=password,
            display_name=display_name,
            consent_privacy=True,
        )
        return UUID(str(res.user.id))
    user, _ = auth_service.provision_privileged_account(
        email=email,
        password=password,
        role=role,
        display_name=display_name,
        active=True,
        allow_password_reset=True,
    )
    return UUID(str(user.id))


def _csrf(client: TestClient) -> dict[str, str]:
    r = client.get("/api/v1/auth/csrf")
    assert r.status_code == 200
    return {"Origin": "http://localhost:5173", "X-CSRF-Token": r.json()["csrf_token"]}


def _login(client: TestClient, email: str, password: str) -> None:
    h = _csrf(client)
    r = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers=h,
    )
    assert r.status_code == 200, r.text


def _seed_point_with_manager(
    db_url: str,
    point_ids: list[UUID],
    *,
    manager_id: UUID,
    name: str,
) -> UUID:
    point_id = uuid4()
    point_ids.append(point_id)
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO location.collection_points (
                    id, name, address, neighborhood, city, state,
                    geo_position, opening_hours, receiving_cost, publication_status
                ) VALUES (
                    :id, :name, 'Av. Central, 50', 'Centro', 'Rio Tinto', 'PB',
                    ST_GeogFromText('SRID=4326;POINT(-35.0764 -6.8034)'),
                    'Seg-Sex 08:00-17:00',
                    'FREE',
                    'VERIFIED'
                )
                """
            ),
            {"id": point_id, "name": name},
        )
        conn.execute(
            text(
                """
                INSERT INTO location.point_capacities (
                    id, point_id, material_id, max_capacity, current_volume,
                    unit, status, version
                ) VALUES (
                    :cap_id, :pid, CAST(:mid AS uuid), 100.00, 20.00,
                    'KG', 'AVAILABLE', 1
                )
                """
            ),
            {"cap_id": uuid4(), "pid": point_id, "mid": PILHAS_MATERIAL_ID},
        )
        conn.execute(
            text(
                "INSERT INTO location.point_managers (point_id, user_id) "
                "VALUES (:pid, :uid)"
            ),
            {"pid": point_id, "uid": manager_id},
        )
    engine.dispose()
    return point_id


def test_manager_validation_in_person_rbac_and_no_capacity_mutation(
    isolated_vcp_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids = isolated_vcp_scope
    app = _build_app(db_url)

    mgr_a_email = f"mgr-a.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"
    mgr_b_email = f"mgr-b.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"
    cit_email = f"cit.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"

    mgr_a_id = _provision(
        app, email=mgr_a_email, password="MgrPassword123!", role=UserRole.POINT_MANAGER,
        display_name="Gestor Ponto A",
    )
    mgr_b_id = _provision(
        app, email=mgr_b_email, password="MgrPassword123!", role=UserRole.POINT_MANAGER,
        display_name="Gestor Ponto B",
    )
    _provision(
        app, email=cit_email, password="CitPassword123!", role=UserRole.CITIZEN,
        display_name="Maria Cidadã",
    )

    point_a = _seed_point_with_manager(
        db_url, point_ids, manager_id=mgr_a_id, name="Ponto Alpha"
    )
    _seed_point_with_manager(db_url, point_ids, manager_id=mgr_b_id, name="Ponto Beta")

    with TestClient(app) as cit_c, TestClient(app) as mgr_a_c, TestClient(app) as mgr_b_c:
        _login(cit_c, cit_email, "CitPassword123!")
        _login(mgr_a_c, mgr_a_email, "MgrPassword123!")
        _login(mgr_b_c, mgr_b_email, "MgrPassword123!")

        cit_h = _csrf(cit_c)
        mgr_a_h = _csrf(mgr_a_c)
        mgr_b_h = _csrf(mgr_b_c)

        # Cidadão envia descarte vinculado
        sub = cit_c.post(
            "/api/v1/disposals",
            json={
                "point_id": str(point_a),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 3.0,
                "unit": "KG",
                "considered_reuse": True,
                "acknowledged_data_safety_guidance": True,
                "link_to_account": True,
            },
            headers=cit_h,
        )
        assert sub.status_code == 201
        disp_id = UUID(sub.json()["id"])
        disposal_ids.append(disp_id)
        protocol = sub.json()["receipt_protocol"]
        assert sub.json()["claim_eligible"] is False

        # Gestor B (outro ponto) recebe 403 em todas operações sobre point_a
        assert mgr_b_c.get(f"/api/v1/manager/points/{point_a}/disposals").status_code == 403
        assert (
            mgr_b_c.post(
                f"/api/v1/manager/points/{point_a}/disposals/lookup",
                json={"receipt_protocol": protocol},
                headers=mgr_b_h,
            ).status_code
            == 403
        )
        assert (
            mgr_b_c.post(
                f"/api/v1/manager/points/{point_a}/disposals/{disp_id}/validate",
                json={"approve": True, "conference_mode": "IN_PERSON_MANAGER"},
                headers=mgr_b_h,
            ).status_code
            == 403
        )

        # Cidadão também não pode confirmar o próprio descarte
        assert (
            cit_c.post(
                f"/api/v1/manager/points/{point_a}/disposals/{disp_id}/validate",
                json={"approve": True, "conference_mode": "IN_PERSON_MANAGER"},
                headers=cit_h,
            ).status_code
            == 403
        )

        # Gestor A localiza protocolo sem receber email/user_id (apenas display_name)
        found = mgr_a_c.post(
            f"/api/v1/manager/points/{point_a}/disposals/lookup",
            json={"receipt_protocol": protocol},
            headers=mgr_a_h,
        )
        assert found.status_code == 200
        found_json = found.json()
        assert found_json["citizen_display_name"] == "Maria Cidadã"
        assert cit_email not in str(found_json)

        # Quantidade divergente sem justificativa falha (422)
        no_reason = mgr_a_c.post(
            f"/api/v1/manager/points/{point_a}/disposals/{disp_id}/validate",
            json={
                "approve": True,
                "conference_mode": "STAFF_ASSISTED_DECLARED",
                "received_quantity": 2.5,
            },
            headers=mgr_a_h,
        )
        assert no_reason.status_code == 422

        # Gestor A confirma com justificativa de ajuste -> VERIFIED_RECEIPT
        ok_val = mgr_a_c.post(
            f"/api/v1/manager/points/{point_a}/disposals/{disp_id}/validate",
            json={
                "approve": True,
                "conference_mode": "STAFF_ASSISTED_DECLARED",
                "received_quantity": 2.5,
                "administrative_note": "Pesado na balança do balcão",
                "reason": "Um pacote veio sem pilhas dentro",
            },
            headers=mgr_a_h,
        )
        assert ok_val.status_code == 200, ok_val.text
        assert ok_val.json()["disposal"]["status"] == "VERIFIED_RECEIPT"

        # Confirmação duplicada falha com 409
        dup_val = mgr_a_c.post(
            f"/api/v1/manager/points/{point_a}/disposals/{disp_id}/validate",
            json={"approve": True, "conference_mode": "IN_PERSON_MANAGER"},
            headers=mgr_a_h,
        )
        assert dup_val.status_code == 409

        # Cidadão não pode cancelar após VERIFIED_RECEIPT (409)
        assert (
            cit_c.post(
                f"/api/v1/disposals/history/{disp_id}/cancel",
                headers=cit_h,
            ).status_code
            == 409
        )

        # Gestor cria registro presencial (MANAGER_IN_PERSON) confirmado na hora
        in_person = mgr_a_c.post(
            f"/api/v1/manager/points/{point_a}/disposals",
            json={
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 1.25,
                "unit": "KG",
                "confirm_immediately": True,
                "conference_mode": "IN_PERSON_MANAGER",
                "notes": "Cidadão sem conta entregou no local",
            },
            headers=mgr_a_h,
        )
        assert in_person.status_code == 201
        in_person_id = UUID(in_person.json()["id"])
        disposal_ids.append(in_person_id)
        assert in_person.json()["status"] == "VERIFIED_RECEIPT"
        assert in_person.json()["source_origin"] == "MANAGER_IN_PERSON"
        assert in_person.json()["claim_eligible"] is False
        assert in_person.json()["claim_token"] is None

        # Capacidade operacional do ponto (20.00 kg) não foi modificada silenciosamente
        engine = create_db_engine(db_url)
        with engine.connect() as conn:
            vol = conn.execute(
                text(
                    "SELECT current_volume FROM location.point_capacities "
                    "WHERE point_id = :pid AND material_id = CAST(:mid AS uuid)"
                ),
                {"pid": point_a, "mid": PILHAS_MATERIAL_ID},
            ).scalar_one()
            assert Decimal(vol) == Decimal("20.00")
        engine.dispose()


def test_retroactive_claim_concurrency_security_and_scoring_audit_ledger(
    isolated_vcp_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids = isolated_vcp_scope
    app = _build_app(db_url)

    admin_email = f"adm.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"
    mgr_email = f"mgr.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"
    cit1_email = f"cit1.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"
    cit2_email = f"cit2.{uuid4().hex[:6]}@it-vcp.ecocircuito.local"

    _provision(
        app, email=admin_email, password="AdminPassword123!", role=UserRole.ADMIN,
        display_name="Admin Pontos",
    )
    mgr_id = _provision(
        app, email=mgr_email, password="MgrPassword123!", role=UserRole.POINT_MANAGER,
        display_name="Gestor Validação",
    )
    _provision(
        app, email=cit1_email, password="CitPassword123!", role=UserRole.CITIZEN,
        display_name="Cidadão Primeiro",
    )
    _provision(
        app, email=cit2_email, password="CitPassword123!", role=UserRole.CITIZEN,
        display_name="Cidadão Segundo",
    )

    point_id = _seed_point_with_manager(
        db_url, point_ids, manager_id=mgr_id, name="Ponto Pontuação"
    )

    with (
        TestClient(app) as anon_c,
        TestClient(app) as adm_c,
        TestClient(app) as mgr_c,
        TestClient(app) as c1,
        TestClient(app) as c2,
    ):
        _login(adm_c, admin_email, "AdminPassword123!")
        _login(mgr_c, mgr_email, "MgrPassword123!")
        _login(c1, cit1_email, "CitPassword123!")
        _login(c2, cit2_email, "CitPassword123!")

        adm_h = _csrf(adm_c)
        mgr_h = _csrf(mgr_c)
        c1_h = _csrf(c1)
        c2_h = _csrf(c2)

        # Programa inicia inativo por regra explícita (sem inventar tabela)
        pol = adm_c.get("/api/v1/disposals/points-policy")
        assert pol.status_code == 200
        assert pol.json()["is_active"] is False

        # Anônimo cria descarte -> gera ECO-... e segredo único CLM-...
        anon_h = _csrf(anon_c)
        sub = anon_c.post(
            "/api/v1/disposals",
            json={
                "point_id": str(point_id),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 2.0,
                "unit": "KG",
                "considered_reuse": True,
                "acknowledged_data_safety_guidance": True,
            },
            headers={**anon_h, "Idempotency-Key": f"idem-{uuid4()}"},
        )
        assert sub.status_code == 201
        d_anon_id = UUID(sub.json()["id"])
        disposal_ids.append(d_anon_id)
        protocol = sub.json()["receipt_protocol"]
        claim_token = sub.json()["claim_token"]
        assert sub.json()["claim_eligible"] is True
        assert protocol.startswith("ECO-")
        assert claim_token.startswith("CLM-")

        # Segredo incorreto / protocolo isolado é rejeitado
        bad_claim = c1.post(
            "/api/v1/disposals/claim",
            json={"receipt_protocol": protocol, "claim_token": "CLM-AAAA-BBBB-CCCC-DDDD"},
            headers=c1_h,
        )
        assert bad_claim.status_code == 422

        # Gestor confirma entrega ainda anônima (nenhum usuário recebe pontos!)
        conf_anon = mgr_c.post(
            f"/api/v1/manager/points/{point_id}/disposals/{d_anon_id}/validate",
            json={"approve": True, "conference_mode": "IN_PERSON_MANAGER"},
            headers=mgr_h,
        )
        assert conf_anon.status_code == 200
        assert conf_anon.json()["credit_status"] == "UNLINKED_ANONYMOUS"

        # Admin ativa o programa e configura regra real: 10 pontos por KG de Pilhas
        assert (
            adm_c.patch(
                "/api/v1/admin/disposals/points-policy",
                json={
                    "program_name": "EcoPontos Oficial",
                    "is_active": True,
                    "policy_notes": "Regra publicada para testes auditáveis.",
                },
                headers=adm_h,
            ).status_code
            == 200
        )
        assert (
            adm_c.put(
                f"/api/v1/admin/disposals/points-policy/rules/{PILHAS_MATERIAL_ID}",
                json={
                    "points_per_unit": 10.0,
                    "is_enabled": True,
                    "rule_description": "10 pontos por kg confirmado",
                },
                headers=adm_h,
            ).status_code
            == 200
        )

        # Dois cidadãos competem simultaneamente para reivindicar o mesmo protocolo + segredo
        def _attempt_claim_c1() -> int:
            return c1.post(
                "/api/v1/disposals/claim",
                json={"receipt_protocol": protocol, "claim_token": claim_token},
                headers=c1_h,
            ).status_code

        def _attempt_claim_c2() -> int:
            return c2.post(
                "/api/v1/disposals/claim",
                json={"receipt_protocol": protocol, "claim_token": claim_token},
                headers=c2_h,
            ).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_attempt_claim_c1)
            f2 = pool.submit(_attempt_claim_c2)
            statuses = sorted([f1.result(), f2.result()])

        assert statuses == [200, 422]

        # Somente o vencedor recebeu os 20.00 pontos e possui 1 registro no histórico
        pts_1 = c1.get("/api/v1/disposals/points").json()
        pts_2 = c2.get("/api/v1/disposals/points").json()
        winner_pts = pts_1 if Decimal(str(pts_1["current_balance"])) > 0 else pts_2
        loser_pts = pts_2 if winner_pts is pts_1 else pts_1
        assert Decimal(str(winner_pts["current_balance"])) == Decimal("20.00")
        assert Decimal(str(loser_pts["current_balance"])) == Decimal("0.00")

        # Reuso do segredo consumido falha
        reuse = c1.post(
            "/api/v1/disposals/claim",
            json={"receipt_protocol": protocol, "claim_token": claim_token},
            headers=c1_h,
        )
        assert reuse.status_code == 422

        # Admin executa anulação auditada -> status REJECTED e estorno de -20.00 pontos
        rev = adm_c.post(
            f"/api/v1/admin/disposals/{d_anon_id}/reverse",
            json={"reason": "Conferência posterior identificou item impróprio"},
            headers=adm_h,
        )
        assert rev.status_code == 200
        assert rev.json()["disposal"]["status"] == "REJECTED"
        assert Decimal(str(rev.json()["points_credited"])) == Decimal("-20.00")

        winner_client = c1 if winner_pts is pts_1 else c2
        after_rev = winner_client.get("/api/v1/disposals/points").json()
        assert Decimal(str(after_rev["current_balance"])) == Decimal("0.00")
        assert Decimal(str(after_rev["total_credited"])) == Decimal("20.00")
        assert Decimal(str(after_rev["total_reversed"])) == Decimal("20.00")

        # Credencial expirada é recusada
        sub2 = anon_c.post(
            "/api/v1/disposals",
            json={
                "point_id": str(point_id),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 1.0,
                "unit": "KG",
                "considered_reuse": False,
                "acknowledged_data_safety_guidance": True,
            },
            headers=anon_h,
        )
        assert sub2.status_code == 201
        d2_id = UUID(sub2.json()["id"])
        disposal_ids.append(d2_id)
        exp_engine = create_db_engine(db_url)
        with exp_engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE registry.disposal_claim_tokens "
                    "SET expires_at = :past WHERE disposal_record_id = :did"
                ),
                {"past": datetime.now(UTC) - timedelta(days=1), "did": d2_id},
            )
        exp_engine.dispose()

        exp_claim = c1.post(
            "/api/v1/disposals/claim",
            json={
                "receipt_protocol": sub2.json()["receipt_protocol"],
                "claim_token": sub2.json()["claim_token"],
            },
            headers=c1_h,
        )
        assert exp_claim.status_code == 422
