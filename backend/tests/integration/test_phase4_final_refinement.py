from __future__ import annotations

import os
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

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

TEST_P4R_EMAIL_PATTERN = "%@it-p4r.ecocircuito.local"
CELULARES_MATERIAL_ID = "00000000-0000-4000-8000-000000000101"
NOTEBOOKS_MATERIAL_ID = "00000000-0000-4000-8000-000000000102"
PILHAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000103"
CABOS_MATERIAL_ID = "00000000-0000-4000-8000-000000000104"
ELETRO_MATERIAL_ID = "00000000-0000-4000-8000-000000000105"
LAMPADAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000106"


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_p4r_db_url() -> str:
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


def _cleanup_p4r_scope(
    conn,
    created_point_ids: list[UUID],
    created_disposal_ids: list[UUID],
) -> None:
    test_user_ids = list(
        conn.execute(
            text("SELECT id FROM auth.users WHERE email LIKE :pattern"),
            {"pattern": TEST_P4R_EMAIL_PATTERN},
        )
        .scalars()
        .all()
    )
    leftover_point_ids = list(
        conn.execute(
            text(
                "SELECT id FROM location.collection_points "
                "WHERE name IN ("
                "  'Ecoponto Multi', 'Ecoponto Cotas', "
                "  'Ecoponto Sessao Anon', 'Ecoponto Validacao Multi'"
                ")"
            )
        )
        .scalars()
        .all()
    )
    all_point_ids = list({*created_point_ids, *leftover_point_ids})

    extra_disposal_ids: list[UUID] = []
    if all_point_ids:
        extra_disposal_ids.extend(
            conn.execute(
                text(
                    "SELECT id FROM registry.disposal_records "
                    "WHERE point_id = ANY(:pids)"
                ),
                {"pids": all_point_ids},
            )
            .scalars()
            .all()
        )
    if test_user_ids:
        extra_disposal_ids.extend(
            conn.execute(
                text(
                    "SELECT DISTINCT disposal_record_id FROM registry.disposal_validations "
                    "WHERE validator_user_id = ANY(:uids)"
                ),
                {"uids": test_user_ids},
            )
            .scalars()
            .all()
        )
        extra_disposal_ids.extend(
            conn.execute(
                text(
                    "SELECT DISTINCT disposal_record_id FROM registry.citizen_disposal_links "
                    "WHERE user_id = ANY(:uids)"
                ),
                {"uids": test_user_ids},
            )
            .scalars()
            .all()
        )
    all_disposal_ids = list({*created_disposal_ids, *extra_disposal_ids})

    if test_user_ids:
        conn.execute(
            text(
                "DELETE FROM registry.disposal_validation_items "
                "WHERE validation_id IN ("
                "  SELECT id FROM registry.disposal_validations "
                "  WHERE validator_user_id = ANY(:uids)"
                ")"
            ),
            {"uids": test_user_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.disposal_validations "
                "WHERE validator_user_id = ANY(:uids)"
            ),
            {"uids": test_user_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.citizen_daily_protocol_quotas "
                "WHERE user_id = ANY(:uids)"
            ),
            {"uids": test_user_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.citizen_points_ledger "
                "WHERE user_id = ANY(:uids)"
            ),
            {"uids": test_user_ids},
        )

    if all_disposal_ids:
        conn.execute(
            text(
                "DELETE FROM registry.citizen_daily_protocol_quotas "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.citizen_points_ledger "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.disposal_validation_items "
                "WHERE validation_id IN ("
                "  SELECT id FROM registry.disposal_validations "
                "  WHERE disposal_record_id = ANY(:ids)"
                ")"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.disposal_validations "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.disposal_items "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.disposal_claim_tokens "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text("DELETE FROM shared.outbox_events WHERE aggregate_id = ANY(:ids)"),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.disposal_idempotency "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text(
                "DELETE FROM registry.citizen_disposal_links "
                "WHERE disposal_record_id = ANY(:ids)"
            ),
            {"ids": all_disposal_ids},
        )
        conn.execute(
            text("DELETE FROM registry.disposal_records WHERE id = ANY(:ids)"),
            {"ids": all_disposal_ids},
        )

    if all_point_ids:
        conn.execute(
            text("DELETE FROM shared.outbox_events WHERE aggregate_id = ANY(:ids)"),
            {"ids": all_point_ids},
        )
        conn.execute(
            text("DELETE FROM location.collection_points WHERE id = ANY(:ids)"),
            {"ids": all_point_ids},
        )

    if test_user_ids:
        conn.execute(
            text("DELETE FROM auth.users WHERE email LIKE :pattern"),
            {"pattern": TEST_P4R_EMAIL_PATTERN},
        )


@pytest.fixture
def isolated_p4r_scope(
    migrated_p4r_db_url: str,
) -> Iterator[tuple[str, list[UUID], list[UUID]]]:
    """Isola pontos, descartes, cotas e restaura políticas/regras ao final do teste."""
    created_point_ids: list[UUID] = []
    created_disposal_ids: list[UUID] = []

    engine = create_db_engine(migrated_p4r_db_url)
    with engine.begin() as conn:
        _cleanup_p4r_scope(conn, created_point_ids, created_disposal_ids)
        orig_scoring = conn.execute(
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
        orig_limits = conn.execute(
            text(
                "SELECT max_protocols_per_citizen_per_day, max_material_lines_per_protocol, "
                "max_unit_count_per_material, max_kg_per_material, max_liter_per_material, "
                "reference_timezone, anonymous_session_max_per_day, policy_notes "
                "FROM registry.disposal_limit_policies WHERE id = 1"
            )
        ).mappings().one()
        existing_anon_sessions = set(
            conn.execute(
                text(
                    "SELECT session_hash || '|' || reference_local_date::text "
                    "FROM registry.anonymous_session_quotas"
                )
            )
            .scalars()
            .all()
        )
    engine.dispose()

    try:
        yield migrated_p4r_db_url, created_point_ids, created_disposal_ids
    finally:
        cleanup_engine = create_db_engine(migrated_p4r_db_url)
        with cleanup_engine.begin() as conn:
            _cleanup_p4r_scope(conn, created_point_ids, created_disposal_ids)

            all_anon_keys = list(
                conn.execute(
                    text(
                        "SELECT session_hash || '|' || reference_local_date::text "
                        "FROM registry.anonymous_session_quotas"
                    )
                )
                .scalars()
                .all()
            )
            to_del_anon = [k for k in all_anon_keys if k not in existing_anon_sessions]
            if to_del_anon:
                conn.execute(
                    text(
                        "DELETE FROM registry.anonymous_session_quotas "
                        "WHERE (session_hash || '|' || reference_local_date::text) = ANY(:keys)"
                    ),
                    {"keys": to_del_anon},
                )

            conn.execute(
                text(
                    "UPDATE registry.disposal_limit_policies "
                    "SET max_protocols_per_citizen_per_day = :mpd, "
                    "    max_material_lines_per_protocol = :mml, "
                    "    max_unit_count_per_material = :muc, "
                    "    max_kg_per_material = :mkg, "
                    "    max_liter_per_material = :mlt, "
                    "    reference_timezone = :rtz, "
                    "    anonymous_session_max_per_day = :asm, "
                    "    policy_notes = :pnotes "
                    "WHERE id = 1"
                ),
                {
                    "mpd": orig_limits["max_protocols_per_citizen_per_day"],
                    "mml": orig_limits["max_material_lines_per_protocol"],
                    "muc": orig_limits["max_unit_count_per_material"],
                    "mkg": orig_limits["max_kg_per_material"],
                    "mlt": orig_limits["max_liter_per_material"],
                    "rtz": orig_limits["reference_timezone"],
                    "asm": orig_limits["anonymous_session_max_per_day"],
                    "pnotes": orig_limits["policy_notes"],
                },
            )
            conn.execute(
                text(
                    "UPDATE registry.scoring_program_config "
                    "SET program_name = :n, is_active = :a, policy_notes = :p WHERE id = 1"
                ),
                {
                    "n": orig_scoring["program_name"],
                    "a": orig_scoring["is_active"],
                    "p": orig_scoring["policy_notes"],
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


def _seed_point_all_materials(
    db_url: str,
    point_ids: list[UUID],
    *,
    manager_id: UUID,
    name: str,
) -> UUID:
    point_id = uuid4()
    point_ids.append(point_id)
    materials = [
        (CELULARES_MATERIAL_ID, "UNIT"),
        (NOTEBOOKS_MATERIAL_ID, "UNIT"),
        (PILHAS_MATERIAL_ID, "KG"),
        (CABOS_MATERIAL_ID, "KG"),
        (ELETRO_MATERIAL_ID, "UNIT"),
        (LAMPADAS_MATERIAL_ID, "UNIT"),
    ]
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO location.collection_points (
                    id, name, address, neighborhood, city, state,
                    geo_position, opening_hours, receiving_cost, publication_status
                ) VALUES (
                    :id, :name, 'Av. Teste, 100', 'Centro', 'Rio Tinto', 'PB',
                    ST_GeogFromText('SRID=4326;POINT(-35.0764 -6.8034)'),
                    'Seg-Sex 08:00-17:00',
                    'FREE',
                    'VERIFIED'
                )
                """
            ),
            {"id": point_id, "name": name},
        )
        for mid, unit in materials:
            conn.execute(
                text(
                    """
                    INSERT INTO location.point_capacities (
                        id, point_id, material_id, max_capacity, current_volume,
                        unit, status, version
                    ) VALUES (
                        :cap_id, :pid, CAST(:mid AS uuid), 100.00, 10.00,
                        :unit, 'AVAILABLE', 1
                    )
                    """
                ),
                {"cap_id": uuid4(), "pid": point_id, "mid": mid, "unit": unit},
            )
        conn.execute(
            text(
                "INSERT INTO location.point_managers (point_id, user_id) VALUES (:pid, :uid)"
            ),
            {"pid": point_id, "uid": manager_id},
        )
    engine.dispose()
    return point_id


def test_multimaterial_protocol_unknown_weight_and_public_limits(
    isolated_p4r_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids = isolated_p4r_scope
    app = _build_app(db_url)

    mgr_email = f"mgr.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    mgr_id = _provision(
        app,
        email=mgr_email,
        password="MgrPassword123!",
        role=UserRole.POINT_MANAGER,
        display_name="Gestor P4R",
    )
    point_id = _seed_point_all_materials(
        db_url, point_ids, manager_id=mgr_id, name="Ecoponto Multi"
    )

    client = TestClient(app)

    # 1. Bloqueio de envio de 50 kg na via pública
    r_50kg = client.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {
                    "material_id": CABOS_MATERIAL_ID,
                    "declared_measurement_value": "50.00",
                    "declared_measurement_unit": "KG",
                }
            ],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(client),
    )
    assert r_50kg.status_code == 422, r_50kg.text

    # 2. Bloqueio acima de 10 unidades por material
    r_11un = client.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {
                    "material_id": CELULARES_MATERIAL_ID,
                    "declared_item_count": 11,
                }
            ],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(client),
    )
    assert r_11un.status_code == 422, r_11un.text

    # 3. Bloqueio de peso 0 explícito e material duplicado no mesmo protocolo
    r_zero = client.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {
                    "material_id": CABOS_MATERIAL_ID,
                    "declared_item_count": 3,
                    "declared_measurement_value": "0",
                    "declared_measurement_unit": "KG",
                }
            ],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(client),
    )
    assert r_zero.status_code == 422

    r_dup = client.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1},
                {"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 2},
            ],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(client),
    )
    assert r_dup.status_code == 422

    # 4. Bloqueio de mais de 5 categorias no mesmo protocolo (default max=5)
    r_six = client.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1},
                {"material_id": NOTEBOOKS_MATERIAL_ID, "declared_item_count": 1},
                {"material_id": PILHAS_MATERIAL_ID, "declared_item_count": 2},
                {"material_id": CABOS_MATERIAL_ID, "declared_item_count": 3},
                {"material_id": ELETRO_MATERIAL_ID, "declared_item_count": 1},
                {"material_id": LAMPADAS_MATERIAL_ID, "declared_item_count": 2},
            ],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(client),
    )
    assert r_six.status_code == 422

    # 5. Envio anônimo multimaterial válido:
    # - 2 celulares (UNIT)
    # - 3 cabos/carregadores SEM peso informado ("Não sei o peso" -> null, sem virar 3 KG)
    # - 1.5 kg de pilhas (KG informado)
    r_ok = client.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 2},
                {
                    "material_id": CABOS_MATERIAL_ID,
                    "declared_item_count": 3,
                    "declared_measurement_value": None,
                    "declared_measurement_unit": None,
                },
                {
                    "material_id": PILHAS_MATERIAL_ID,
                    "declared_measurement_value": "1.50",
                    "declared_measurement_unit": "KG",
                },
            ],
            "considered_reuse": True,
            "acknowledged_data_safety_guidance": True,
            "notes": "Cabos sem balanca em casa",
        },
        headers=_csrf(client),
    )
    assert r_ok.status_code == 201, r_ok.text
    created = r_ok.json()
    disposal_ids.append(UUID(created["id"]))
    assert created["receipt_protocol"].startswith("ECO-")
    assert created["claim_token"].startswith("CLM-")
    assert len(created["items"]) == 3
    cable_line = next(i for i in created["items"] if i["material_id"] == CABOS_MATERIAL_ID)
    assert cable_line["declared_item_count"] == 3
    assert cable_line["declared_measurement_value"] is None
    assert cable_line["declared_measurement_unit"] is None

    # Consulta pública exibe todos os itens e preserva ausência de peso nos cabos e ausência de PII
    r_lookup = client.post(
        "/api/v1/disposals/lookup",
        json={"receipt_protocol": created["receipt_protocol"]},
    )
    assert r_lookup.status_code == 200
    lookup_body = r_lookup.json()
    assert len(lookup_body["items"]) == 3
    assert "email" not in lookup_body
    assert "ip" not in lookup_body

    # Capacidade do ponto permanece intacta (10.00 em todos os materiais)
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        caps = conn.execute(
            text(
                "SELECT current_volume FROM location.point_capacities WHERE point_id = :pid"
            ),
            {"pid": point_id},
        ).scalars().all()
        assert all(Decimal(str(v)) == Decimal("10.00") for v in caps)
    engine.dispose()


def test_citizen_daily_quota_concurrency_cancel_rejection_and_admin_policy(
    isolated_p4r_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids = isolated_p4r_scope
    app = _build_app(db_url)

    admin_email = f"admin.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    mgr_email = f"mgrq.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    cit_a_email = f"cit-a.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    cit_b_email = f"cit-b.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"

    _provision(
        app,
        email=admin_email,
        password="AdminPassword123!",
        role=UserRole.ADMIN,
        display_name="Admin P4R",
    )
    mgr_id = _provision(
        app,
        email=mgr_email,
        password="MgrPassword123!",
        role=UserRole.POINT_MANAGER,
        display_name="Gestor Cotas",
    )
    cit_a_id = _provision(
        app,
        email=cit_a_email,
        password="CitPassword123!",
        role=UserRole.CITIZEN,
        display_name="Cidadao A",
    )
    _provision(
        app,
        email=cit_b_email,
        password="CitPassword123!",
        role=UserRole.CITIZEN,
        display_name="Cidadao B",
    )
    point_id = _seed_point_all_materials(
        db_url, point_ids, manager_id=mgr_id, name="Ecoponto Cotas"
    )

    # Concorrência: cidadão A dispara 2 requisições simultâneas link_to_account=True no mesmo dia
    c1 = TestClient(app)
    c2 = TestClient(app)
    _login(c1, cit_a_email, "CitPassword123!")
    _login(c2, cit_a_email, "CitPassword123!")

    def _submit_cit_a(cli: TestClient) -> tuple[int, dict]:
        resp = cli.post(
            "/api/v1/disposals",
            json={
                "point_id": str(point_id),
                "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
                "acknowledged_data_safety_guidance": True,
                "link_to_account": True,
            },
            headers=_csrf(cli),
        )
        return resp.status_code, resp.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_submit_cit_a, c1)
        f2 = pool.submit(_submit_cit_a, c2)
        results = [f1.result(), f2.result()]

    statuses = sorted(s for s, _ in results)
    assert statuses == [201, 429], results
    created_a = next(body for s, body in results if s == 201)
    disposal_a_id = UUID(created_a["id"])
    disposal_ids.append(disposal_a_id)

    # Política visível mostra 0 restante hoje para cidadão A
    pol_a = c1.get("/api/v1/disposals/limits-policy")
    assert pol_a.status_code == 200
    assert pol_a.json()["citizen_quota"]["remaining_protocols_today"] == 0

    # Cancelar o descarte A não libera nova cota no mesmo dia
    r_cancel = c1.post(
        f"/api/v1/disposals/history/{disposal_a_id}/cancel",
        headers=_csrf(c1),
    )
    assert r_cancel.status_code == 200
    r_retry_after_cancel = c1.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
            "acknowledged_data_safety_guidance": True,
            "link_to_account": True,
        },
        headers=_csrf(c1),
    )
    assert r_retry_after_cancel.status_code == 429

    # Cidadão B registra 1 protocolo e gestor o recusa -> também não libera cota no mesmo dia
    c_b = TestClient(app)
    _login(c_b, cit_b_email, "CitPassword123!")
    r_b = c_b.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CABOS_MATERIAL_ID, "declared_item_count": 2}],
            "acknowledged_data_safety_guidance": True,
            "link_to_account": True,
        },
        headers=_csrf(c_b),
    )
    assert r_b.status_code == 201
    disposal_b_id = UUID(r_b.json()["id"])
    disposal_ids.append(disposal_b_id)

    c_mgr = TestClient(app)
    _login(c_mgr, mgr_email, "MgrPassword123!")
    r_reject = c_mgr.post(
        f"/api/v1/manager/points/{point_id}/disposals/{disposal_b_id}/validate",
        json={"approve": False, "reason": "Material divergente na triagem."},
        headers=_csrf(c_mgr),
    )
    assert r_reject.status_code == 200

    r_b_retry = c_b.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
            "acknowledged_data_safety_guidance": True,
            "link_to_account": True,
        },
        headers=_csrf(c_b),
    )
    assert r_b_retry.status_code == 429

    # ADMIN aumenta cota diária para 2 e limites configuráveis -> libera o 2o envio de A!
    c_admin = TestClient(app)
    _login(c_admin, admin_email, "AdminPassword123!")

    # Cidadão não pode alterar política
    assert (
        c1.patch(
            "/api/v1/admin/disposals/limits-policy",
            json={
                "max_protocols_per_citizen_per_day": 5,
                "max_material_lines_per_protocol": 5,
                "max_unit_count_per_material": 10,
                "max_kg_per_material": "10.00",
                "max_liter_per_material": "10.00",
                "reference_timezone": "America/Recife",
                "anonymous_session_max_per_day": 3,
                "policy_notes": "Tentativa indevida",
            },
            headers=_csrf(c1),
        ).status_code
        == 403
    )

    r_adm = c_admin.patch(
        "/api/v1/admin/disposals/limits-policy",
        json={
            "max_protocols_per_citizen_per_day": 2,
            "max_material_lines_per_protocol": 6,
            "max_unit_count_per_material": 12,
            "max_kg_per_material": "15.00",
            "max_liter_per_material": "10.00",
            "reference_timezone": "America/Recife",
            "anonymous_session_max_per_day": 2,
            "policy_notes": "Mutirao especial com cota 2/dia",
        },
        headers=_csrf(c_admin),
    )
    assert r_adm.status_code == 200, r_adm.text

    r_a_second = c1.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {
                    "material_id": CABOS_MATERIAL_ID,
                    "declared_item_count": 12,
                    "declared_measurement_value": "14.00",
                    "declared_measurement_unit": "KG",
                }
            ],
            "acknowledged_data_safety_guidance": True,
            "link_to_account": True,
        },
        headers=_csrf(c1),
    )
    assert r_a_second.status_code == 201, r_a_second.text
    disposal_ids.append(UUID(r_a_second.json()["id"]))

    # Simula virada de dia civil em America/Recife: move cotas para ontem -> novo dia liberado!
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        yesterday = datetime.now(ZoneInfo("America/Recife")).date() - timedelta(days=1)
        conn.execute(
            text(
                "UPDATE registry.citizen_daily_protocol_quotas "
                "SET reference_local_date = :yd WHERE user_id = :uid"
            ),
            {"yd": yesterday, "uid": cit_a_id},
        )
    engine.dispose()

    r_a_new_day = c1.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
            "acknowledged_data_safety_guidance": True,
            "link_to_account": True,
        },
        headers=_csrf(c1),
    )
    assert r_a_new_day.status_code == 201, r_a_new_day.text
    disposal_ids.append(UUID(r_a_new_day.json()["id"]))


def test_anonymous_session_quota_isolation_and_no_pii_leak(
    isolated_p4r_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids = isolated_p4r_scope
    app = _build_app(db_url)

    mgr_email = f"mgr-anon.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    mgr_id = _provision(
        app,
        email=mgr_email,
        password="MgrPassword123!",
        role=UserRole.POINT_MANAGER,
        display_name="Gestor Anon",
    )
    point_id = _seed_point_all_materials(
        db_url, point_ids, manager_id=mgr_id, name="Ecoponto Sessao Anon"
    )

    # Sessão anônima A permite 3 registros e bloqueia o 4o (429)
    anon_a = TestClient(app)
    for idx in range(3):
        r = anon_a.post(
            "/api/v1/disposals",
            json={
                "point_id": str(point_id),
                "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": idx + 1}],
                "acknowledged_data_safety_guidance": True,
            },
            headers=_csrf(anon_a),
        )
        assert r.status_code == 201, r.text
        disposal_ids.append(UUID(r.json()["id"]))

    assert "ec_anon_sid_dev" in anon_a.cookies
    r_fourth = anon_a.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(anon_a),
    )
    assert r_fourth.status_code == 429

    # Nova sessão anônima independente (mesmo servidor/IP) não é bloqueada globalmente por IP
    anon_b = TestClient(app)
    r_new_sess = anon_b.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(anon_b),
    )
    assert r_new_sess.status_code == 201
    disposal_ids.append(UUID(r_new_sess.json()["id"]))

    # Schema real em anonymous_session_quotas e disposal_records não armazena IP ou PII
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        cols = conn.execute(
            text(
                "SELECT table_name, column_name "
                "FROM information_schema.columns "
                "WHERE table_schema = 'registry' "
                "  AND table_name IN ('disposal_records', 'anonymous_session_quotas')"
            )
        ).all()
        col_names = {c[1].lower() for c in cols}
        assert "ip_address" not in col_names
        assert "email" not in col_names
        assert "user_agent" not in col_names
    engine.dispose()


def test_manager_item_validation_in_person_over_limit_claim_and_daily_scoring_quota(
    isolated_p4r_scope: tuple[str, list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids = isolated_p4r_scope
    app = _build_app(db_url)

    admin_email = f"adm-v.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    mgr_email = f"mgr-v.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"
    cit_email = f"cit-v.{uuid4().hex[:6]}@it-p4r.ecocircuito.local"

    _provision(
        app,
        email=admin_email,
        password="AdminPassword123!",
        role=UserRole.ADMIN,
        display_name="Admin Scoring",
    )
    mgr_id = _provision(
        app,
        email=mgr_email,
        password="MgrPassword123!",
        role=UserRole.POINT_MANAGER,
        display_name="Gestor Validador",
    )
    _provision(
        app,
        email=cit_email,
        password="CitPassword123!",
        role=UserRole.CITIZEN,
        display_name="Cidadao Reivindicador",
    )
    point_id = _seed_point_all_materials(
        db_url, point_ids, manager_id=mgr_id, name="Ecoponto Validacao Multi"
    )

    c_admin = TestClient(app)
    _login(c_admin, admin_email, "AdminPassword123!")
    assert (
        c_admin.patch(
            "/api/v1/admin/disposals/points-policy",
            json={
                "program_name": "EcoPontos P4R",
                "is_active": True,
                "policy_notes": "Pontuacao ativa para validacao",
            },
            headers=_csrf(c_admin),
        ).status_code
        == 200
    )
    assert (
        c_admin.put(
            f"/api/v1/admin/disposals/points-policy/rules/{CELULARES_MATERIAL_ID}",
            json={"points_per_unit": "10.00", "is_enabled": True, "rule_description": "10/un"},
            headers=_csrf(c_admin),
        ).status_code
        == 200
    )
    assert (
        c_admin.put(
            f"/api/v1/admin/disposals/points-policy/rules/{CABOS_MATERIAL_ID}",
            json={"points_per_unit": "20.00", "is_enabled": True, "rule_description": "20/kg"},
            headers=_csrf(c_admin),
        ).status_code
        == 200
    )

    # Cidadão envia 2 protocolos anônimos no mesmo dia:
    # Protocolo 1: Celulares (2 un) + Cabos sem peso (3 un)
    c_anon = TestClient(app)
    r_anon1 = c_anon.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [
                {"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 2},
                {"material_id": CABOS_MATERIAL_ID, "declared_item_count": 3},
            ],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(c_anon),
    )
    assert r_anon1.status_code == 201
    p1 = r_anon1.json()
    d1_id = UUID(p1["id"])
    disposal_ids.append(d1_id)

    # Protocolo 2 (mesma data original): Celulares (1 un)
    r_anon2 = c_anon.post(
        "/api/v1/disposals",
        json={
            "point_id": str(point_id),
            "items": [{"material_id": CELULARES_MATERIAL_ID, "declared_item_count": 1}],
            "acknowledged_data_safety_guidance": True,
        },
        headers=_csrf(c_anon),
    )
    assert r_anon2.status_code == 201
    p2 = r_anon2.json()
    d2_id = UUID(p2["id"])
    disposal_ids.append(d2_id)

    # Gestor confere protocolo 1 item a item:
    # - Celulares: confirmado 2 unidades
    # - Cabos: confirmado 3 unidades SEM pesar no balcão -> KG rule deve gerar 0 pontos para cabos!
    c_mgr = TestClient(app)
    _login(c_mgr, mgr_email, "MgrPassword123!")

    d1_items = p1["items"]
    cel_item = next(i for i in d1_items if i["material_id"] == CELULARES_MATERIAL_ID)
    cab_item = next(i for i in d1_items if i["material_id"] == CABOS_MATERIAL_ID)

    # Divergência item a item sem justificativa falha (e com justificativa aprova)
    r_val_no_reason = c_mgr.post(
        f"/api/v1/manager/points/{point_id}/disposals/{d1_id}/validate",
        json={
            "approve": True,
            "conference_mode": "IN_PERSON_MANAGER",
            "item_validations": [
                {"item_id": cel_item["id"], "confirmed": True, "received_item_count": 1},
                {"item_id": cab_item["id"], "confirmed": True, "received_item_count": 3},
            ],
        },
        headers=_csrf(c_mgr),
    )
    assert r_val_no_reason.status_code == 422

    r_val1 = c_mgr.post(
        f"/api/v1/manager/points/{point_id}/disposals/{d1_id}/validate",
        json={
            "approve": True,
            "conference_mode": "IN_PERSON_MANAGER",
            "item_validations": [
                {"item_id": cel_item["id"], "confirmed": True, "received_item_count": 2},
                {"item_id": cab_item["id"], "confirmed": True, "received_item_count": 3},
            ],
            "administrative_note": "Sem balanca para cabos nesta unidade.",
        },
        headers=_csrf(c_mgr),
    )
    assert r_val1.status_code == 200, r_val1.text

    # Gestor também confirma protocolo 2
    d2_item_id = p2["items"][0]["id"]
    r_val2 = c_mgr.post(
        f"/api/v1/manager/points/{point_id}/disposals/{d2_id}/validate",
        json={
            "approve": True,
            "conference_mode": "IN_PERSON_MANAGER",
            "item_validations": [
                {"item_id": d2_item_id, "confirmed": True, "received_item_count": 1}
            ],
        },
        headers=_csrf(c_mgr),
    )
    assert r_val2.status_code == 200

    # Cidadão reivindica protocolo 1 -> credita APENAS 2 * 10 = 20.00 pts (cabos sem peso = 0)
    c_cit = TestClient(app)
    _login(c_cit, cit_email, "CitPassword123!")
    r_claim1 = c_cit.post(
        "/api/v1/disposals/claim",
        json={"receipt_protocol": p1["receipt_protocol"], "claim_token": p1["claim_token"]},
        headers=_csrf(c_cit),
    )
    assert r_claim1.status_code == 200, r_claim1.text
    claim1_body = r_claim1.json()
    assert Decimal(str(claim1_body["points_awarded"])) == Decimal("20.00")
    assert claim1_body["credit_status"] == "CREDITED"
    assert claim1_body["disposal"]["points_eligible"] is True

    # Reivindicar protocolo 2 da MESMA data original vincula ao histórico e consome CLM,
    # mas NÃO concede pontos extras devido à cota diária de pontuação por data de origem!
    r_claim2 = c_cit.post(
        "/api/v1/disposals/claim",
        json={"receipt_protocol": p2["receipt_protocol"], "claim_token": p2["claim_token"]},
        headers=_csrf(c_cit),
    )
    assert r_claim2.status_code == 200, r_claim2.text
    claim2_body = r_claim2.json()
    assert Decimal(str(claim2_body["points_awarded"])) == Decimal("0.00")
    assert claim2_body["credit_status"] == "DAILY_SCORING_QUOTA_REACHED"
    assert claim2_body["disposal"]["points_eligible"] is False

    # Reuso do mesmo CLM é rejeitado (409/422)
    r_reuse = c_cit.post(
        "/api/v1/disposals/claim",
        json={"receipt_protocol": p2["receipt_protocol"], "claim_token": p2["claim_token"]},
        headers=_csrf(c_cit),
    )
    assert r_reuse.status_code in {409, 422}

    # Histórico do cidadão: 2 protocolos (NÃO 3), saldo = 20.00, totais separados (UNIT vs KG)!
    r_hist = c_cit.get("/api/v1/disposals/history")
    assert r_hist.status_code == 200, r_hist.text
    hist = r_hist.json()
    assert hist["total"] == 2
    assert hist["indicators"]["total_records"] == 2
    assert Decimal(str(hist["indicators"]["points_balance"])) == Decimal("20.00")
    # 2 celulares + 3 cabos (em UNIT) + 1 celular = 6 itens declarados e 6 verificados; 0.00 KG
    assert hist["indicators"]["totals_by_unit"]["declared_items_total"] == 6
    assert hist["indicators"]["totals_by_unit"]["verified_items_total"] == 6
    verified_kg = Decimal(str(hist["indicators"]["totals_by_unit"]["verified_kg_total"]))
    assert verified_kg == Decimal("0.00")

    # Registro presencial excepcional pelo gestor acima de 10 kg exige flag + motivo
    r_mgr_missing_flag = c_mgr.post(
        f"/api/v1/manager/points/{point_id}/disposals",
        json={
            "items": [
                {
                    "material_id": CABOS_MATERIAL_ID,
                    "declared_measurement_value": "25.00",
                    "declared_measurement_unit": "KG",
                }
            ],
            "confirm_immediately": True,
            "exceptional_over_limit": False,
        },
        headers=_csrf(c_mgr),
    )
    assert r_mgr_missing_flag.status_code == 422

    r_mgr_ok = c_mgr.post(
        f"/api/v1/manager/points/{point_id}/disposals",
        json={
            "items": [
                {
                    "material_id": CABOS_MATERIAL_ID,
                    "declared_measurement_value": "25.00",
                    "declared_measurement_unit": "KG",
                },
                {
                    "material_id": CELULARES_MATERIAL_ID,
                    "declared_item_count": 4,
                },
            ],
            "confirm_immediately": True,
            "exceptional_over_limit": True,
            "exceptional_limit_reason": "Entrega institucional presencial em escola parceira.",
            "administrative_note": "Pesado na balanca do ecoponto.",
        },
        headers=_csrf(c_mgr),
    )
    assert r_mgr_ok.status_code == 201, r_mgr_ok.text
    in_person_body = r_mgr_ok.json()
    disposal_ids.append(UUID(in_person_body["id"]))
    assert in_person_body["is_exceptional_over_limit"] is True
    assert in_person_body["status"] == "VERIFIED_RECEIPT"
    assert len(in_person_body["items"]) == 2
