from __future__ import annotations

import os
from collections.abc import Iterator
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

TEST_P45_EMAIL_PATTERN = "%@it-p45.ecocircuito.local"
PILHAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000103"
LAMPADAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000106"


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_phase45_db_url() -> str:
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
def isolated_phase45_scope(
    migrated_phase45_db_url: str,
) -> Iterator[tuple[str, list[UUID], list[UUID], list[UUID]]]:
    """Isola pontos, descartes e artigos sintéticos criados pelos testes das Fases 4 e 5."""
    created_point_ids: list[UUID] = []
    created_disposal_ids: list[UUID] = []
    created_article_ids: list[UUID] = []

    engine = create_db_engine(migrated_phase45_db_url)
    with engine.begin() as conn:
        conn.execute(
            text("DELETE FROM auth.users WHERE email LIKE :pattern"),
            {"pattern": TEST_P45_EMAIL_PATTERN},
        )
        orig_limits = dict(
            conn.execute(
                text("SELECT * FROM registry.disposal_limit_policies WHERE id = 1")
            ).mappings().one()
        )
    engine.dispose()

    try:
        yield migrated_phase45_db_url, created_point_ids, created_disposal_ids, created_article_ids
    finally:
        cleanup_engine = create_db_engine(migrated_phase45_db_url)
        with cleanup_engine.begin() as conn:
            conn.execute(
                text(
                    """
                    UPDATE registry.disposal_limit_policies
                    SET max_protocols_per_citizen_per_day = :p_day,
                        max_material_lines_per_protocol = :m_lines,
                        max_unit_count_per_material = :u_lim,
                        max_kg_per_material = :kg_lim,
                        max_liter_per_material = :l_lim,
                        reference_timezone = :tz,
                        anonymous_session_max_per_day = :a_day,
                        policy_notes = :notes
                    WHERE id = 1
                    """
                ),
                {
                    "p_day": orig_limits["max_protocols_per_citizen_per_day"],
                    "m_lines": orig_limits["max_material_lines_per_protocol"],
                    "u_lim": orig_limits["max_unit_count_per_material"],
                    "kg_lim": orig_limits["max_kg_per_material"],
                    "l_lim": orig_limits["max_liter_per_material"],
                    "tz": orig_limits["reference_timezone"],
                    "a_day": orig_limits["anonymous_session_max_per_day"],
                    "notes": orig_limits["policy_notes"],
                },
            )
            if created_disposal_ids:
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
            if created_article_ids:
                conn.execute(
                    text(
                        "DELETE FROM shared.outbox_events WHERE aggregate_id = ANY(:ids)"
                    ),
                    {"ids": created_article_ids},
                )
                conn.execute(
                    text("DELETE FROM education.articles WHERE id = ANY(:ids)"),
                    {"ids": created_article_ids},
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
                text("DELETE FROM auth.users WHERE email LIKE :pattern"),
                {"pattern": TEST_P45_EMAIL_PATTERN},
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
        registry_rate_limit_submit_max=100,
        registry_rate_limit_lookup_max=100,
    )
    return create_app(settings)


def _csrf_headers(client: TestClient) -> dict[str, str]:
    resp = client.get("/api/v1/auth/csrf")
    assert resp.status_code == 200
    token = resp.json()["csrf_token"]
    return {
        "Origin": "http://localhost:5173",
        "X-CSRF-Token": token,
    }


def _login_user(client: TestClient, email: str, password: str) -> None:
    headers = _csrf_headers(client)
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers=headers,
    )
    assert resp.status_code == 200, resp.text


def _provision_account(
    app: FastAPI,
    *,
    email: str,
    password: str,
    role: UserRole,
    display_name: str,
) -> None:
    auth_service = app.state.auth_service
    if role == UserRole.CITIZEN:
        auth_service.register_citizen(
            email=email,
            password=password,
            display_name=display_name,
            consent_privacy=True,
        )
        return
    auth_service.provision_privileged_account(
        email=email,
        password=password,
        role=role,
        display_name=display_name,
        active=True,
        allow_password_reset=True,
    )


def _seed_verified_point_accepting_pilhas(
    db_url: str,
    point_ids: list[UUID],
    *,
    verified: bool = True,
) -> UUID:
    point_id = uuid4()
    point_ids.append(point_id)
    pub_status = "VERIFIED" if verified else "DRAFT"
    engine = create_db_engine(db_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO location.collection_points (
                    id, name, address, neighborhood, city, state,
                    geo_position, opening_hours, receiving_cost, publication_status
                ) VALUES (
                    :id, :name, 'Rua Teste, 100', 'Centro', 'Rio Tinto', 'PB',
                    ST_GeogFromText('SRID=4326;POINT(-35.0764 -6.8034)'),
                    'Seg-Sex 08:00-17:00',
                    'FREE',
                    CAST(:status AS location.publication_status)
                )
                """
            ),
            {
                "id": point_id,
                "name": f"Ponto Teste F4 {point_id.hex[:6]}",
                "status": pub_status,
            },
        )
        conn.execute(
            text(
                """
                INSERT INTO location.point_capacities (
                    id, point_id, material_id, max_capacity, current_volume,
                    unit, status, version
                ) VALUES (
                    :cap_id, :point_id, CAST(:mat_id AS uuid), 100.00, 15.00,
                    'KG', 'AVAILABLE', 1
                )
                """
            ),
            {
                "cap_id": uuid4(),
                "point_id": point_id,
                "mat_id": PILHAS_MATERIAL_ID,
            },
        )
    engine.dispose()
    return point_id


def test_registry_schema_enforces_anonymity_and_lgpd_cascade(
    isolated_phase45_scope: tuple[str, list[UUID], list[UUID], list[UUID]],
) -> None:
    db_url, *_ = isolated_phase45_scope
    engine = create_db_engine(db_url)
    with engine.connect() as conn:
        cols = conn.execute(
            text(
                """
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = 'registry'
                  AND table_name = 'disposal_records'
                """
            )
        ).scalars().all()
        assert "user_id" not in cols
        assert "email" not in cols
        assert "ip_address" not in cols
        assert "receipt_hash" in cols

        published_seed_count = int(
            conn.execute(
                text(
                    "SELECT COUNT(*) FROM education.articles "
                    "WHERE publication_status = 'PUBLISHED'"
                )
            ).scalar_one()
        )
        assert published_seed_count >= 4
    engine.dispose()


def test_anonymous_disposal_lifecycle_does_not_mutate_capacity_or_leak_pii(
    isolated_phase45_scope: tuple[str, list[UUID], list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids, _ = isolated_phase45_scope
    verified_point_id = _seed_verified_point_accepting_pilhas(db_url, point_ids, verified=True)
    draft_point_id = _seed_verified_point_accepting_pilhas(db_url, point_ids, verified=False)

    app = _build_app(db_url)
    with TestClient(app) as client:
        headers = _csrf_headers(client)

        # Rejeita sem confirmação de segurança de dados
        bad_safety = client.post(
            "/api/v1/disposals",
            json={
                "point_id": str(verified_point_id),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 2.5,
                "unit": "KG",
                "considered_reuse": True,
                "acknowledged_data_safety_guidance": False,
            },
            headers=headers,
        )
        assert bad_safety.status_code == 422

        # Rejeita ponto não verificado
        bad_point = client.post(
            "/api/v1/disposals",
            json={
                "point_id": str(draft_point_id),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 2.0,
                "unit": "KG",
                "considered_reuse": False,
                "acknowledged_data_safety_guidance": True,
            },
            headers=headers,
        )
        assert bad_point.status_code == 422
        assert bad_point.json()["error"]["code"] == "POINT_NOT_ELIGIBLE_FOR_DISPOSAL"

        # Rejeita material não aceito pelo ponto
        bad_mat = client.post(
            "/api/v1/disposals",
            json={
                "point_id": str(verified_point_id),
                "material_id": LAMPADAS_MATERIAL_ID,
                "quantity": 1,
                "unit": "UNIT",
                "considered_reuse": False,
                "acknowledged_data_safety_guidance": True,
            },
            headers=headers,
        )
        assert bad_mat.status_code == 422
        assert bad_mat.json()["error"]["code"] == "MATERIAL_NOT_ACCEPTED_BY_POINT"

        # Rejeita tentativa anônima com link_to_account=true
        anon_link = client.post(
            "/api/v1/disposals",
            json={
                "point_id": str(verified_point_id),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 2.5,
                "unit": "KG",
                "considered_reuse": True,
                "acknowledged_data_safety_guidance": True,
                "link_to_account": True,
            },
            headers=headers,
        )
        assert anon_link.status_code == 401

        # Submissão anônima válida com Idempotency-Key
        idem_headers = {**headers, "Idempotency-Key": f"idem-{uuid4()}"}
        payload = {
            "point_id": str(verified_point_id),
            "material_id": PILHAS_MATERIAL_ID,
            "quantity": 3.5,
            "unit": "KG",
            "considered_reuse": True,
            "acknowledged_data_safety_guidance": True,
            "notes": "Polos isolados com fita",
            "link_to_account": False,
        }
        created_resp = client.post("/api/v1/disposals", json=payload, headers=idem_headers)
        assert created_resp.status_code == 201, created_resp.text
        created = created_resp.json()
        disposal_id = UUID(created["id"])
        disposal_ids.append(disposal_id)
        protocol = created["receipt_protocol"]
        assert protocol and protocol.startswith("ECO-")
        assert created["status"] == "REPORTED_UNVERIFIED"
        assert created["linked_to_account"] is False
        assert created["idempotent_replay"] is False

        # Replay idempotente com mesmos dados retorna sucesso sem duplicar
        replay_resp = client.post("/api/v1/disposals", json=payload, headers=idem_headers)
        assert replay_resp.status_code == 201
        assert replay_resp.json()["id"] == created["id"]
        assert replay_resp.json()["idempotent_replay"] is True

        # Idempotency-Key com dados divergentes falha com 409
        conflict_resp = client.post(
            "/api/v1/disposals",
            json={**payload, "quantity": 4.0},
            headers=idem_headers,
        )
        assert conflict_resp.status_code == 409

        # Lookup público não pessoal por protocolo
        lookup_resp = client.post(
            "/api/v1/disposals/lookup",
            json={"receipt_protocol": protocol.lower()},
        )
        assert lookup_resp.status_code == 200
        lookup_data = lookup_resp.json()
        assert lookup_data["status"] == "REPORTED_UNVERIFIED"
        assert Decimal(str(lookup_data["quantity"])) == Decimal("3.50")

        # Verifica que point_capacities.current_volume permaneceu intacto (15.00 kg!)
        engine = create_db_engine(db_url)
        with engine.connect() as conn:
            current_vol = conn.execute(
                text(
                    "SELECT current_volume FROM location.point_capacities "
                    "WHERE point_id = :pid AND material_id = CAST(:mid AS uuid)"
                ),
                {"pid": verified_point_id, "mid": PILHAS_MATERIAL_ID},
            ).scalar_one()
            assert Decimal(current_vol) == Decimal("15.00")

            links_count = conn.execute(
                text(
                    "SELECT COUNT(*) FROM registry.citizen_disposal_links "
                    "WHERE disposal_record_id = :did"
                ),
                {"did": disposal_id},
            ).scalar_one()
            assert int(links_count) == 0
        engine.dispose()


def test_citizen_opt_in_history_ownership_cancel_unlink_and_lgpd_delete(
    isolated_phase45_scope: tuple[str, list[UUID], list[UUID], list[UUID]],
) -> None:
    db_url, point_ids, disposal_ids, _ = isolated_phase45_scope
    verified_point_id = _seed_verified_point_accepting_pilhas(db_url, point_ids, verified=True)

    citizen_a = f"cit-a.{uuid4().hex[:6]}@it-p45.ecocircuito.local"
    citizen_b = f"cit-b.{uuid4().hex[:6]}@it-p45.ecocircuito.local"
    manager_email = f"mgr.{uuid4().hex[:6]}@it-p45.ecocircuito.local"

    app = _build_app(db_url)
    _provision_account(
        app,
        email=citizen_a,
        password="CitizenPassword123!",
        role=UserRole.CITIZEN,
        display_name="Cidadã Ana",
    )
    _provision_account(
        app,
        email=citizen_b,
        password="CitizenPassword123!",
        role=UserRole.CITIZEN,
        display_name="Cidadão Bruno",
    )
    _provision_account(
        app,
        email=manager_email,
        password="ManagerPassword123!",
        role=UserRole.POINT_MANAGER,
        display_name="Gestor Teste",
    )
    with TestClient(app) as client_a, TestClient(app) as client_b, TestClient(app) as client_mgr:
        # Gestor não pode acessar histórico de cidadão nem vincular ao histórico
        _login_user(client_mgr, manager_email, "ManagerPassword123!")
        mgr_hist = client_mgr.get("/api/v1/disposals/history")
        assert mgr_hist.status_code == 403

        # Cidadão A cria 1 protocolo vinculado (cota diária=1) e vincula 1 protocolo anônimo via CLM
        _login_user(client_a, citizen_a, "CitizenPassword123!")
        headers_a = _csrf_headers(client_a)
        baseline_impact = client_a.get("/api/v1/disposals/impact").json()

        first = client_a.post(
            "/api/v1/disposals",
            json={
                "point_id": str(verified_point_id),
                "material_id": PILHAS_MATERIAL_ID,
                "quantity": 1.5,
                "unit": "KG",
                "considered_reuse": True,
                "acknowledged_data_safety_guidance": True,
                "link_to_account": True,
            },
            headers=headers_a,
        )
        assert first.status_code == 201
        d1_id = UUID(first.json()["id"])
        disposal_ids.append(d1_id)

        with TestClient(app) as anon_client:
            anon_h = _csrf_headers(anon_client)
            second_anon = anon_client.post(
                "/api/v1/disposals",
                json={
                    "point_id": str(verified_point_id),
                    "material_id": PILHAS_MATERIAL_ID,
                    "quantity": 2.0,
                    "unit": "KG",
                    "considered_reuse": False,
                    "acknowledged_data_safety_guidance": True,
                    "link_to_account": False,
                },
                headers=anon_h,
            )
            assert second_anon.status_code == 201
            second_json = second_anon.json()
            d2_id = UUID(second_json["id"])
            disposal_ids.append(d2_id)

        claim_second = client_a.post(
            "/api/v1/disposals/claim",
            json={
                "receipt_protocol": second_json["receipt_protocol"],
                "claim_token": second_json["claim_token"],
            },
            headers=headers_a,
        )
        assert claim_second.status_code == 200

        hist_a = client_a.get("/api/v1/disposals/history")
        assert hist_a.status_code == 200
        assert hist_a.json()["total"] == 2
        assert hist_a.json()["indicators"]["reported_unverified_count"] == 2
        assert hist_a.json()["indicators"]["verified_receipt_count"] == 0

        # Cidadão B não consegue ler, cancelar nem desvincular registro de A
        _login_user(client_b, citizen_b, "CitizenPassword123!")
        headers_b = _csrf_headers(client_b)
        assert client_b.get(f"/api/v1/disposals/history/{d1_id}").status_code == 404
        assert (
            client_b.post(
                f"/api/v1/disposals/history/{d1_id}/cancel", headers=headers_b
            ).status_code
            == 404
        )
        assert (
            client_b.delete(f"/api/v1/disposals/history/{d1_id}", headers=headers_b).status_code
            == 404
        )

        # Cidadão A cancela d1 -> status CANCELLED e excluído de ativos no impacto público
        cancel_resp = client_a.post(
            f"/api/v1/disposals/history/{d1_id}/cancel",
            headers=headers_a,
        )
        assert cancel_resp.status_code == 200
        assert cancel_resp.json()["status"] == "CANCELLED"

        impact_resp = client_a.get("/api/v1/disposals/impact")
        assert impact_resp.status_code == 200
        impact = impact_resp.json()
        assert impact["cancelled_count"] == baseline_impact["cancelled_count"] + 1
        assert impact["verified_receipt_count"] == baseline_impact["verified_receipt_count"]

        # Desvincular d1 remove apenas o vínculo pessoal, preservando disposal_records
        unlink_resp = client_a.delete(f"/api/v1/disposals/history/{d1_id}", headers=headers_a)
        assert unlink_resp.status_code == 204
        assert client_a.get(f"/api/v1/disposals/history/{d1_id}").status_code == 404

        # Exclusão LGPD da conta A apaga d2 link via CASCADE mas mantém d2 em disposal_records
        del_me = client_a.request(
            "DELETE",
            "/api/v1/auth/me",
            json={"current_password": "CitizenPassword123!", "confirm_deletion": True},
            headers=headers_a,
        )
        assert del_me.status_code == 204

        engine = create_db_engine(db_url)
        with engine.connect() as conn:
            d2_exists = conn.execute(
                text("SELECT COUNT(*) FROM registry.disposal_records WHERE id = :did"),
                {"did": d2_id},
            ).scalar_one()
            d2_link_exists = conn.execute(
                text(
                    "SELECT COUNT(*) FROM registry.citizen_disposal_links "
                    "WHERE disposal_record_id = :did"
                ),
                {"did": d2_id},
            ).scalar_one()
            assert int(d2_exists) == 1
            assert int(d2_link_exists) == 0
        engine.dispose()


def test_education_public_filtering_and_admin_editorial_workflow(
    isolated_phase45_scope: tuple[str, list[UUID], list[UUID], list[UUID]],
) -> None:
    db_url, _, _, article_ids = isolated_phase45_scope
    admin_email = f"adm.{uuid4().hex[:6]}@it-p45.ecocircuito.local"
    citizen_email = f"cit.{uuid4().hex[:6]}@it-p45.ecocircuito.local"

    app = _build_app(db_url)
    _provision_account(
        app,
        email=admin_email,
        password="AdminPassword123!",
        role=UserRole.ADMIN,
        display_name="Admin Educação",
    )
    _provision_account(
        app,
        email=citizen_email,
        password="CitizenPassword123!",
        role=UserRole.CITIZEN,
        display_name="Cidadão Leitor",
    )
    with TestClient(app) as public_client, TestClient(app) as admin_client:
        # Cidadão / público lê apenas publicados e é bloqueado no endpoint admin
        pub_list = public_client.get("/api/v1/education/articles")
        assert pub_list.status_code == 200
        assert len(pub_list.json()) >= 4

        filtered = public_client.get(
            "/api/v1/education/articles",
            params={"category": "SAUDE_SEGURANCA"},
        )
        assert filtered.status_code == 200
        assert all(item["category"] == "SAUDE_SEGURANCA" for item in filtered.json())

        _login_user(public_client, citizen_email, "CitizenPassword123!")
        assert public_client.get("/api/v1/admin/education/articles").status_code == 403

        # Admin cria artigo DRAFT -> não aparece no público até ser PUBLISHED
        _login_user(admin_client, admin_email, "AdminPassword123!")
        adm_headers = _csrf_headers(admin_client)
        unique_slug = f"guia-teste-p5-{uuid4().hex[:8]}"

        created_resp = admin_client.post(
            "/api/v1/admin/education/articles",
            json={
                "slug": unique_slug,
                "title": "Descarte seguro de nobreaks domésticos",
                "subtitle": "Cuidados com baterias seladas de chumbo-ácido",
                "category": "SAUDE_SEGURANCA",
                "tag": "Segurança",
                "badge_tone": "alert",
                "icon_type": "safety",
                "summary": (
                    "Nobreaks contêm baterias seladas que não devem ser abertas ou perfuradas."
                ),
                "body_paragraphs": [
                    "Mantenha o equipamento desconectado da tomada antes de movimentar.",
                    "Encaminhe apenas para pontos compatíveis com baterias acumuladoras.",
                ],
                "key_recommendations": ["Não abra a carcaça sem suporte técnico."],
                "safety_alert": "Risco químico em baterias danificadas.",
                "source_reference": "ABNT NBR 10004 e PNRS Lei 12.305/2010",
                "technical_validation_note": "Revisão administrativa Fase 5",
                "publish_immediately": False,
            },
            headers=adm_headers,
        )
        assert created_resp.status_code == 201, created_resp.text
        created_article = created_resp.json()
        art_id = UUID(created_article["id"])
        article_ids.append(art_id)
        assert created_article["publication_status"] == "DRAFT"

        # Rascunho oculto do público
        assert public_client.get(f"/api/v1/education/articles/{unique_slug}").status_code == 404

        # Admin publica -> passa a aparecer publicamente
        pub_resp = admin_client.patch(
            f"/api/v1/admin/education/articles/{art_id}/publication",
            json={"publication_status": "PUBLISHED"},
            headers=adm_headers,
        )
        assert pub_resp.status_code == 200
        assert pub_resp.json()["publication_status"] == "PUBLISHED"

        public_get = public_client.get(f"/api/v1/education/articles/{unique_slug}")
        assert public_get.status_code == 200
        assert public_get.json()["title"] == "Descarte seguro de nobreaks domésticos"

        # Admin arquiva -> sai da listagem pública
        arch_resp = admin_client.patch(
            f"/api/v1/admin/education/articles/{art_id}/publication",
            json={"publication_status": "ARCHIVED"},
            headers=adm_headers,
        )
        assert arch_resp.status_code == 200
        assert public_client.get(f"/api/v1/education/articles/{unique_slug}").status_code == 404
