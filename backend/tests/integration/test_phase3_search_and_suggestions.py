from __future__ import annotations

import os
from collections.abc import Iterator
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

TEST_P3_EMAIL_PATTERN = "%@it-p3.ecocircuito.local"
PILHAS_MATERIAL_ID = "00000000-0000-4000-8000-000000000103"
CELULARES_MATERIAL_ID = "00000000-0000-4000-8000-000000000101"


def _get_test_db_url() -> str:
    try:
        return resolve_test_database_url()
    except ValueError as exc:
        pytest.fail(str(exc))


@pytest.fixture(scope="module")
def migrated_phase3_db_url() -> str:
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
def safe_phase3_scope(
    migrated_phase3_db_url: str,
) -> Iterator[tuple[str, list[UUID], list[UUID]]]:
    """Isola apenas os registros criados pelos testes da Fase 3."""
    created_point_ids: list[UUID] = []
    created_suggestion_ids: list[UUID] = []

    def _cleanup() -> None:
        engine = create_db_engine(migrated_phase3_db_url)
        try:
            with engine.begin() as conn:
                if created_suggestion_ids:
                    conn.execute(
                        text(
                            "DELETE FROM shared.outbox_events "
                            "WHERE aggregate_id = ANY(CAST(:sids AS UUID[]))"
                        ),
                        {"sids": [str(s) for s in created_suggestion_ids]},
                    )
                    conn.execute(
                        text(
                            "DELETE FROM location.point_suggestions "
                            "WHERE id = ANY(CAST(:sids AS UUID[]))"
                        ),
                        {"sids": [str(s) for s in created_suggestion_ids]},
                    )
                if created_point_ids:
                    conn.execute(
                        text(
                            "DELETE FROM shared.outbox_events "
                            "WHERE aggregate_id = ANY(CAST(:pids AS UUID[]))"
                        ),
                        {"pids": [str(p) for p in created_point_ids]},
                    )
                    conn.execute(
                        text(
                            "DELETE FROM location.point_accepted_materials "
                            "WHERE point_id = ANY(CAST(:pids AS UUID[]))"
                        ),
                        {"pids": [str(p) for p in created_point_ids]},
                    )
                    conn.execute(
                        text(
                            "DELETE FROM location.collection_points "
                            "WHERE id = ANY(CAST(:pids AS UUID[]))"
                        ),
                        {"pids": [str(p) for p in created_point_ids]},
                    )
                conn.execute(
                    text("DELETE FROM auth.users WHERE email LIKE :pat"),
                    {"pat": TEST_P3_EMAIL_PATTERN},
                )
        finally:
            engine.dispose()

    _cleanup()
    try:
        yield migrated_phase3_db_url, created_point_ids, created_suggestion_ids
    finally:
        _cleanup()


@pytest.fixture
def p3_app(migrated_phase3_db_url: str) -> FastAPI:
    settings = Settings(
        environment="test",
        database_url=migrated_phase3_db_url,
        jwt_secret_key="test-only-secret-key-with-at-least-32-chars",
        csrf_secret_key="test-only-csrf-secret-with-at-least-32-chars",
        allowed_origins=["http://localhost:5173"],
        auth_rate_limit_login_max=50,
        auth_rate_limit_register_max=50,
        search_rate_limit_window_seconds=60,
        search_rate_limit_suggestion_max=3,
    )
    return create_app(settings=settings)


def _csrf_and_headers(client: TestClient) -> dict[str, str]:
    csrf = client.get("/api/v1/auth/csrf").json()["csrf_token"]
    return {"Origin": "http://localhost:5173", "X-CSRF-Token": csrf}


def _provision_user(db_url: str, *, email: str, password: str, role: str, name: str) -> UUID:
    import io
    import sys

    prev = os.environ.get("DATABASE_URL")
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
        if prev is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev

    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            uid = conn.execute(
                text("SELECT id FROM auth.users WHERE email = :email"),
                {"email": email},
            ).scalar_one()
            return UUID(str(uid))
    finally:
        engine.dispose()


def test_geospatial_search_rio_tinto_postgis_ordering_filters_and_privacy(
    p3_app: FastAPI, safe_phase3_scope: tuple[str, list[UUID], list[UUID]]
) -> None:
    db_url, tracked_points, _ = safe_phase3_scope
    engine_snap = create_db_engine(db_url)
    try:
        with engine_snap.connect() as conn:
            manual_before = conn.execute(
                text(
                    "SELECT name, publication_status FROM location.collection_points "
                    "WHERE id = CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID)"
                )
            ).all()
            users_before = conn.execute(
                text("SELECT email, role, active FROM auth.users ORDER BY email")
            ).all()
    finally:
        engine_snap.dispose()

    _provision_user(
        db_url,
        email="adm.geo@it-p3.ecocircuito.local",
        password="EcoGeoAdmin!2026",
        role="ADMIN",
        name="Admin Geo",
    )

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={"email": "adm.geo@it-p3.ecocircuito.local", "password": "EcoGeoAdmin!2026"},
            ).status_code
            == 200
        )

        # 1. Ponto VERIFIED em Mamanguape (~5.6 km de Rio Tinto)
        p_mam_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Mamanguape Teste",
                "address": "Rua do Comércio, 100",
                "neighborhood": "Centro",
                "city": "Mamanguape",
                "state": "PB",
                "latitude": -6.8337,
                "longitude": -35.1213,
                "opening_hours": "08h-17h",
                "receiving_cost": "FREE",
            },
        ).json()["id"]
        tracked_points.append(UUID(p_mam_id))

        # 2. Ponto VERIFIED em Rio Tinto (~0.5 km do centro)
        p_rt_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Centro Rio Tinto Teste",
                "address": "Av. Santa Rita, 10",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "latitude": -6.8140,
                "longitude": -35.0780,
                "opening_hours": "08h-17h",
                "receiving_cost": "FREE",
            },
        ).json()["id"]
        tracked_points.append(UUID(p_rt_id))

        # 3. Ponto VERIFIED em João Pessoa (~44 km de Rio Tinto -> fora de 30 km!)
        p_jp_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto João Pessoa Distante",
                "address": "Av. Epitácio, 500",
                "neighborhood": "Tambaú",
                "city": "João Pessoa",
                "state": "PB",
                "latitude": -7.1195,
                "longitude": -34.8450,
                "opening_hours": "08h-17h",
                "receiving_cost": "PAID",
            },
        ).json()["id"]
        tracked_points.append(UUID(p_jp_id))

        # 4. Ponto DRAFT em Rio Tinto (NÃO pode aparecer) e Ponto SUSPENDED (NÃO pode aparecer)
        p_draft_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Draft RT",
                "address": "Rua B, 2",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "latitude": -6.8115,
                "longitude": -35.0755,
                "opening_hours": "08h-17h",
            },
        ).json()["id"]
        tracked_points.append(UUID(p_draft_id))

        p_susp_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Suspenso RT",
                "address": "Rua C, 3",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "latitude": -6.8116,
                "longitude": -35.0756,
                "opening_hours": "08h-17h",
            },
        ).json()["id"]
        tracked_points.append(UUID(p_susp_id))

        # 5. Ponto VERIFIED sem coordenadas confirmadas
        p_nocoord_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Sem Coordenadas",
                "address": "Rua Sem Mapa, 1",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "opening_hours": "08h-17h",
            },
        ).json()["id"]
        tracked_points.append(UUID(p_nocoord_id))

        for vid in (p_mam_id, p_rt_id, p_jp_id, p_nocoord_id):
            assert (
                admin_client.patch(
                    f"/api/v1/admin/points/{vid}/verification",
                    headers=h_adm,
                    json={"publication_status": "VERIFIED"},
                ).status_code
                == 200
            )

        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{p_susp_id}/verification",
                headers=h_adm,
                json={"publication_status": "SUSPENDED"},
            ).status_code
            == 200
        )

        # Configura Pilhas: Rio Tinto AVAILABLE (20/100) e Mamanguape FULL (100/100)
        assert (
            admin_client.patch(
                f"/api/v1/points/{p_rt_id}/capacity",
                headers=h_adm,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 100,
                    "current_volume": 20,
                },
            ).status_code
            == 200
        )
        assert (
            admin_client.patch(
                f"/api/v1/points/{p_mam_id}/capacity",
                headers=h_adm,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 100,
                    "current_volume": 100,
                },
            ).status_code
            == 200
        )

    with TestClient(p3_app) as pub_client:
        # Busca padrão sem parâmetros: centrada em Rio Tinto (-6.81136, -35.07543), raio 30 km
        default_resp = pub_client.get("/api/v1/points/search")
        assert default_resp.status_code == 200
        data = default_resp.json()
        assert data["center"]["label"] == "Rio Tinto, PB"
        assert data["center"]["is_default_region"] is True
        assert data["radius_km"] == 30.0

        names = [item["name"] for item in data["items"]]
        assert "EcoPonto Centro Rio Tinto Teste" in names
        assert "EcoPonto Mamanguape Teste" in names
        # Exclui DRAFT, SUSPENDED, sem coordenadas e João Pessoa (>30 km)
        assert "EcoPonto Draft RT" not in names
        assert "EcoPonto Suspenso RT" not in names
        assert "EcoPonto Sem Coordenadas" not in names
        assert "EcoPonto João Pessoa Distante" not in names

        # Ordenado por distância crescente em metros (Rio Tinto < Mamanguape)
        idx_rt = names.index("EcoPonto Centro Rio Tinto Teste")
        idx_mam = names.index("EcoPonto Mamanguape Teste")
        assert idx_rt < idx_mam
        assert data["items"][idx_rt]["distance_meters"] < data["items"][idx_mam]["distance_meters"]

        # Privacidade pública rigorosa: sem volumes numéricos ou gestores
        for item in data["items"]:
            for forbidden in (
                "current_volume",
                "max_capacity",
                "occupancy_percentage",
                "managers",
                "recent_audits",
            ):
                assert forbidden not in item

        # Se centrar em Mamanguape (-6.8337, -35.1213), Mamanguape aparece antes de Rio Tinto
        mam_center = pub_client.get(
            "/api/v1/points/search?lat=-6.8337&lon=-35.1213&radius_km=30"
        ).json()
        mam_names = [i["name"] for i in mam_center["items"]]
        assert mam_names.index("EcoPonto Mamanguape Teste") < mam_names.index(
            "EcoPonto Centro Rio Tinto Teste"
        )

        # Ampliando raio para 60 km, João Pessoa passa a aparecer
        wide = pub_client.get("/api/v1/points/search?radius_km=60").json()
        assert any(i["name"] == "EcoPonto João Pessoa Distante" for i in wide["items"])

        # Filtro por disponibilidade (exclui FULL de Mamanguape e inclui Rio Tinto AVAILABLE)
        avail_only = pub_client.get(
            f"/api/v1/points/search?only_available=true&material_id={PILHAS_MATERIAL_ID}"
        ).json()
        avail_names = [i["name"] for i in avail_only["items"]]
        assert "EcoPonto Centro Rio Tinto Teste" in avail_names
        assert "EcoPonto Mamanguape Teste" not in avail_names

        # Filtro por material não aceito pelos pontos do teste (Celulares):
        # preserva eventuais pontos manuais pré-existentes no banco, mas exclui os pontos do cenário
        cel_match = pub_client.get(
            f"/api/v1/points/search?material_id={CELULARES_MATERIAL_ID}"
        ).json()
        cel_ids = {i["id"] for i in cel_match["items"]}
        assert {
            p_rt_id,
            p_mam_id,
            p_draft_id,
            p_susp_id,
            p_jp_id,
            p_nocoord_id,
        }.isdisjoint(cel_ids)

        # Busca sem correspondência (ponto de Rio Tinto + Celulares não aceito) -> lista vazia
        no_match = pub_client.get(
            f"/api/v1/points/search?material_id={CELULARES_MATERIAL_ID}"
            "&q=EcoPonto%20Centro%20Rio%20Tinto%20Teste"
        ).json()
        assert no_match["items"] == []
        assert no_match["total"] == 0

        # Paginação determinística
        p1 = pub_client.get("/api/v1/points/search?page=1&page_size=1").json()
        p2 = pub_client.get("/api/v1/points/search?page=2&page_size=1").json()
        assert len(p1["items"]) == 1
        assert len(p2["items"]) == 1
        assert p1["items"][0]["id"] != p2["items"][0]["id"]

        # Ponto VERIFIED sem coordenadas retorna 200 no detalhe com has_coordinates=False e nulls
        nocoord_detail = pub_client.get(f"/api/v1/points/{p_nocoord_id}")
        assert nocoord_detail.status_code == 200
        assert nocoord_detail.json()["has_coordinates"] is False
        assert nocoord_detail.json()["latitude"] is None
        assert nocoord_detail.json()["longitude"] is None

        # DRAFT/SUSPENDED retornam 404 no detalhe público
        assert pub_client.get(f"/api/v1/points/{p_draft_id}").status_code == 404
        assert pub_client.get(f"/api/v1/points/{p_susp_id}").status_code == 404

        # Validações de parâmetros inválidos -> 422
        assert pub_client.get("/api/v1/points/search?lat=-6.81").status_code == 422
        assert pub_client.get("/api/v1/points/search?radius_km=-5").status_code == 422
        assert pub_client.get("/api/v1/points/search?radius_km=500").status_code == 422

    # Admin complementa coordenadas do ponto VERIFIED com confirmação explícita
    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={"email": "adm.geo@it-p3.ecocircuito.local", "password": "EcoGeoAdmin!2026"},
            ).status_code
            == 200
        )
        # Sem confirm_location=True -> 422
        fail_loc = admin_client.patch(
            f"/api/v1/admin/points/{p_nocoord_id}/location",
            headers=h_adm,
            json={"latitude": -6.8110, "longitude": -35.0750, "confirm_location": False},
        )
        assert fail_loc.status_code == 422

        ok_loc = admin_client.patch(
            f"/api/v1/admin/points/{p_nocoord_id}/location",
            headers=h_adm,
            json={"latitude": -6.8110, "longitude": -35.0750, "confirm_location": True},
        )
        assert ok_loc.status_code == 200
        assert ok_loc.json()["latitude"] == pytest.approx(-6.8110)

    # Agora o ponto passa a aparecer na busca espacial de Rio Tinto
    with TestClient(p3_app) as pub_client:
        after_loc = pub_client.get("/api/v1/points/search").json()
        assert any(i["name"] == "EcoPonto Sem Coordenadas" for i in after_loc["items"])

    # Verifica preservação absoluta das contas e ponto manuais
    engine_check = create_db_engine(db_url)
    try:
        with engine_check.connect() as conn:
            manual_after = conn.execute(
                text(
                    "SELECT name, publication_status FROM location.collection_points "
                    "WHERE id = CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID)"
                )
            ).all()
            assert manual_after == manual_before
            # Usuários pré-existentes intactos
            existing_emails = {
                row[0]
                for row in conn.execute(
                    text("SELECT email FROM auth.users")
                ).all()
            }
            for email, _, _ in users_before:
                assert email in existing_emails
    finally:
        engine_check.dispose()


def test_public_citizen_point_suggestions_moderation_duplicates_and_security(
    p3_app: FastAPI, safe_phase3_scope: tuple[str, list[UUID], list[UUID]]
) -> None:
    db_url, tracked_points, tracked_suggestions = safe_phase3_scope
    _provision_user(
        db_url,
        email="adm.sug@it-p3.ecocircuito.local",
        password="EcoSugAdmin!2026",
        role="ADMIN",
        name="Admin Sug",
    )

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={"email": "adm.sug@it-p3.ecocircuito.local", "password": "EcoSugAdmin!2026"},
            ).status_code
            == 200
        )
        existing_id = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Mercado Municipal",
                "address": "Praça Getúlio Vargas, 1",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "latitude": -6.81136,
                "longitude": -35.07543,
                "opening_hours": "07h-18h",
            },
        ).json()["id"]
        tracked_points.append(UUID(existing_id))

    # Visitante anônimo envia sugestão 1 (requer CSRF + Origin)
    with TestClient(p3_app) as anon_client:
        no_csrf = anon_client.post(
            "/api/v1/points/suggestions",
            json={
                "name": "Sem CSRF",
                "address": "Rua A, 10",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
            },
        )
        assert no_csrf.status_code == 403

        h_anon = _csrf_and_headers(anon_client)
        s1 = anon_client.post(
            "/api/v1/points/suggestions",
            headers=h_anon,
            json={
                "name": "Mercado Municipal RT",
                "address": "Praça Getúlio Vargas, 1",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "location_reference": "Entrada lateral",
                "latitude": -6.81138,
                "longitude": -35.07545,
                "notes": "Tem caixa coletora de pilhas",
            },
        )
        assert s1.status_code == 201
        s1_id = UUID(s1.json()["id"])
        tracked_suggestions.append(s1_id)

        # Duplicata pendente exata -> 409 SUGGESTION_DUPLICATE_PENDING
        dup_resp = anon_client.post(
            "/api/v1/points/suggestions",
            headers=h_anon,
            json={
                "name": "Mercado Municipal RT",
                "address": "Praça Getúlio Vargas, 1",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
            },
        )
        assert dup_resp.status_code == 409

    # Cidadão autenticado envia sugestão 2 (não é promovido a POINT_MANAGER)
    with TestClient(p3_app) as cit_client:
        h_cit = _csrf_and_headers(cit_client)
        reg = cit_client.post(
            "/api/v1/auth/register",
            headers=h_cit,
            json={
                "email": "cit.sug@it-p3.ecocircuito.local",
                "password": "EcoCitizen!2026",
                "display_name": "Cidadão Sugestor",
                "consent_privacy": True,
            },
        )
        assert reg.status_code == 201
        cit_id = UUID(reg.json()["id"])
        s2 = cit_client.post(
            "/api/v1/points/suggestions",
            headers=h_cit,
            json={
                "name": "Associação Comunitária Barra",
                "address": "Av. Beira Rio, 75",
                "neighborhood": "Barra de Mamanguape",
                "city": "Rio Tinto",
                "state": "PB",
                "notes": "Ponto comunitário novo",
            },
        )
        assert s2.status_code == 201
        s2_id = UUID(s2.json()["id"])
        tracked_suggestions.append(s2_id)

        # CITIZEN não acessa moderação /admin/suggestions
        assert cit_client.get("/api/v1/admin/suggestions").status_code == 403

        # Papel continua CITIZEN
        assert cit_client.get("/api/v1/auth/me").json()["role"] == "CITIZEN"

        # Rate limit estoura na 4ª tentativa dentro da janela (limite configurado = 3 neste teste)
        h_cit2 = _csrf_and_headers(cit_client)
        limited = cit_client.post(
            "/api/v1/points/suggestions",
            headers=h_cit2,
            json={
                "name": "Sugestão Extra Rate",
                "address": "Rua Rate, 99",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
            },
        )
        assert limited.status_code == 429

    # Admin modera: lista com alerta de duplicidade, vincula s1, cria DRAFT para s2
    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={"email": "adm.sug@it-p3.ecocircuito.local", "password": "EcoSugAdmin!2026"},
            ).status_code
            == 200
        )

        sugs = admin_client.get("/api/v1/admin/suggestions?status_filter=PENDING").json()
        s1_view = next(s for s in sugs if UUID(s["id"]) == s1_id)
        assert any(
            UUID(d["point_id"]) == UUID(existing_id) for d in s1_view["potential_duplicates"]
        )

        # Vincula s1 ao ponto existente (sem criar novo ponto)
        linked = admin_client.post(
            f"/api/v1/admin/suggestions/{s1_id}/approve",
            headers=h_adm,
            json={
                "action": "LINK_EXISTING",
                "existing_point_id": existing_id,
                "review_note": "Mesmo local do EcoPonto Mercado Municipal",
            },
        )
        assert linked.status_code == 200
        assert linked.json()["status"] == "APPROVED"

        # Aprova s2 criando DRAFT (não publica e não atribui cidadão como gestor!)
        draft_approved = admin_client.post(
            f"/api/v1/admin/suggestions/{s2_id}/approve",
            headers=h_adm,
            json={"action": "CREATE_DRAFT", "review_note": "Criar rascunho para checagem"},
        )
        assert draft_approved.status_code == 200
        draft_point_id = UUID(draft_approved.json()["linked_point_id"])
        tracked_points.append(draft_point_id)

        # Novo ponto criado está em DRAFT e fora da busca pública VERIFIED
        with TestClient(p3_app) as pub_client:
            assert pub_client.get(f"/api/v1/points/{draft_point_id}").status_code == 404

    engine_verify = create_db_engine(db_url)
    try:
        with engine_verify.connect() as conn:
            pub_status = conn.execute(
                text(
                    "SELECT publication_status FROM location.collection_points "
                    "WHERE id = CAST(:pid AS UUID)"
                ),
                {"pid": str(draft_point_id)},
            ).scalar_one()
            assert pub_status == "DRAFT"

            mgr_count = conn.execute(
                text(
                    "SELECT COUNT(*) FROM location.point_managers "
                    "WHERE point_id = CAST(:pid AS UUID) AND user_id = CAST(:uid AS UUID)"
                ),
                {"pid": str(draft_point_id), "uid": str(cit_id)},
            ).scalar_one()
            assert mgr_count == 0
    finally:
        engine_verify.dispose()


def test_relocating_verified_point_from_recife_to_joao_pessoa_updates_postgis_search(
    p3_app: FastAPI, safe_phase3_scope: tuple[str, list[UUID], list[UUID]]
) -> None:
    db_url, tracked_points, _ = safe_phase3_scope

    engine_snap = create_db_engine(db_url)
    try:
        with engine_snap.connect() as conn:
            manual_snapshot = conn.execute(
                text(
                    "SELECT id, name, city, publication_status, "
                    "ST_Y(geo_position::geometry), ST_X(geo_position::geometry) "
                    "FROM location.collection_points "
                    "WHERE id IN ("
                    "  CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID), "
                    "  CAST('8c6aded9-1298-48b3-a69f-e5308a3f5999' AS UUID)"
                    ") ORDER BY id"
                )
            ).all()
            users_before = conn.execute(
                text("SELECT email, role, active FROM auth.users ORDER BY email")
            ).all()
    finally:
        engine_snap.dispose()

    _provision_user(
        db_url,
        email="adm.reloc@it-p3.ecocircuito.local",
        password="EcoRelocAdmin!2026",
        role="ADMIN",
        name="Admin Relocação",
    )
    _provision_user(
        db_url,
        email="gestor.reloc@it-p3.ecocircuito.local",
        password="EcoRelocGestor!2026",
        role="POINT_MANAGER",
        name="Gestor Relocação",
    )

    with TestClient(p3_app) as reg_client:
        h_reg = _csrf_and_headers(reg_client)
        reg_resp = reg_client.post(
            "/api/v1/auth/register",
            headers=h_reg,
            json={
                "email": "cit.reloc@it-p3.ecocircuito.local",
                "password": "EcoRelocCitizen!2026",
                "display_name": "Cidadão Relocação",
                "consent_privacy": True,
            },
        )
        assert reg_resp.status_code == 201

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.reloc@it-p3.ecocircuito.local",
                    "password": "EcoRelocAdmin!2026",
                },
            ).status_code
            == 200
        )

        # 1. Cria ponto sintético inicialmente em Recife-PE (começa em DRAFT)
        created = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Sintético Recife-Bancários",
                "address": "Rua da Integração, 100",
                "neighborhood": "Boa Viagem",
                "city": "Recife",
                "state": "PE",
                "latitude": -8.084074,
                "longitude": -34.987792,
                "opening_hours": "08h-17h",
                "receiving_cost": "FREE",
            },
        )
        assert created.status_code == 201
        pid = created.json()["id"]
        tracked_points.append(UUID(pid))
        assert created.json()["publication_status"] == "DRAFT"

        # DRAFT não aparece em busca pública nem em detalhe público
        with TestClient(p3_app) as pub_client:
            assert pub_client.get(f"/api/v1/points/{pid}").status_code == 404
            recife_draft = pub_client.get(
                "/api/v1/points/search?lat=-8.0840&lon=-34.9878&radius_km=30"
            ).json()
            assert all(item["id"] != pid for item in recife_draft["items"])

        # 2. Admin verifica/publica como VERIFIED (ainda em Recife)
        verified = admin_client.patch(
            f"/api/v1/admin/points/{pid}/verification",
            headers=h_adm,
            json={"publication_status": "VERIFIED"},
        )
        assert verified.status_code == 200
        assert verified.json()["publication_status"] == "VERIFIED"

        # Enquanto estiver em Recife, aparece em Recife e NÃO aparece em João Pessoa (30 km)
        with TestClient(p3_app) as pub_client:
            recife_before = pub_client.get(
                "/api/v1/points/search?lat=-8.0840&lon=-34.9878&radius_km=30"
            ).json()
            assert any(item["id"] == pid for item in recife_before["items"])

            jp_before = pub_client.get(
                "/api/v1/points/search?lat=-7.1151&lon=-34.8611&radius_km=30"
            ).json()
            assert all(item["id"] != pid for item in jp_before["items"])

        # 3. Somente ADMIN pode alterar geolocalização (CITIZEN e POINT_MANAGER -> 403)
        for email, pwd in (
            ("cit.reloc@it-p3.ecocircuito.local", "EcoRelocCitizen!2026"),
            ("gestor.reloc@it-p3.ecocircuito.local", "EcoRelocGestor!2026"),
        ):
            with TestClient(p3_app) as non_admin:
                h_non = _csrf_and_headers(non_admin)
                assert (
                    non_admin.post(
                        "/api/v1/auth/login",
                        headers=h_non,
                        json={"email": email, "password": pwd},
                    ).status_code
                    == 200
                )
                denied = non_admin.patch(
                    f"/api/v1/admin/points/{pid}/location",
                    headers=h_non,
                    json={
                        "latitude": -7.1430,
                        "longitude": -34.8430,
                        "confirm_location": True,
                    },
                )
                assert denied.status_code == 403

        # Validações obrigatórias continuam retornando 422
        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{pid}/location",
                headers=h_adm,
                json={"latitude": -7.1430, "longitude": -34.8430, "confirm_location": False},
            ).status_code
            == 422
        )
        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{pid}/location",
                headers=h_adm,
                json={"latitude": 95.0, "longitude": -34.8430, "confirm_location": True},
            ).status_code
            == 422
        )

        # 4. Admin atualiza coordenadas para Bancários (João Pessoa-PB) mantendo VERIFIED
        relocated = admin_client.patch(
            f"/api/v1/admin/points/{pid}/location",
            headers=h_adm,
            json={"latitude": -7.1430, "longitude": -34.8430, "confirm_location": True},
        )
        assert relocated.status_code == 200
        relocated_body = relocated.json()
        assert relocated_body["latitude"] == pytest.approx(-7.1430)
        assert relocated_body["longitude"] == pytest.approx(-34.8430)
        assert relocated_body["publication_status"] == "VERIFIED"

    # 5. GET detalhe e busca espacial em João Pessoa retornam novas coords e excluem Recife
    with TestClient(p3_app) as pub_client:
        detail = pub_client.get(f"/api/v1/points/{pid}")
        assert detail.status_code == 200
        assert detail.json()["latitude"] == pytest.approx(-7.1430)
        assert detail.json()["longitude"] == pytest.approx(-34.8430)
        assert detail.json()["has_coordinates"] is True

        jp_after = pub_client.get(
            "/api/v1/points/search?lat=-7.1151&lon=-34.8611&radius_km=30"
        ).json()
        matched = next((item for item in jp_after["items"] if item["id"] == pid), None)
        assert matched is not None
        assert matched["latitude"] == pytest.approx(-7.1430)
        assert matched["longitude"] == pytest.approx(-34.8430)
        assert matched["distance_km"] is not None and matched["distance_km"] < 10.0

        recife_after = pub_client.get(
            "/api/v1/points/search?lat=-8.0840&lon=-34.9878&radius_km=30"
        ).json()
        assert all(item["id"] != pid for item in recife_after["items"])

    # 6. Confirma evento de auditoria/outbox e preservação absoluta dos pontos e usuários manuais
    engine_check = create_db_engine(db_url)
    try:
        with engine_check.connect() as conn:
            event_count = conn.execute(
                text(
                    "SELECT COUNT(*) FROM shared.outbox_events "
                    "WHERE aggregate_id = CAST(:pid AS UUID) "
                    "AND event_type = 'CollectionPointLocationUpdated'"
                ),
                {"pid": pid},
            ).scalar_one()
            assert event_count == 1

            manual_after = conn.execute(
                text(
                    "SELECT id, name, city, publication_status, "
                    "ST_Y(geo_position::geometry), ST_X(geo_position::geometry) "
                    "FROM location.collection_points "
                    "WHERE id IN ("
                    "  CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID), "
                    "  CAST('8c6aded9-1298-48b3-a69f-e5308a3f5999' AS UUID)"
                    ") ORDER BY id"
                )
            ).all()
            assert manual_after == manual_snapshot

            existing_emails = {
                row[0] for row in conn.execute(text("SELECT email FROM auth.users")).all()
            }
            for email, _, _ in users_before:
                assert email in existing_emails
    finally:
        engine_check.dispose()


def _build_weekly_payload(
    overrides: dict[str, dict[str, object]] | None = None,
) -> dict[str, dict[str, object]]:
    payload: dict[str, dict[str, object]] = {
        day: {"mode": "NOT_INFORMED", "intervals": []}
        for day in (
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        )
    }
    if overrides:
        payload.update(overrides)
    return payload


def test_admin_weekly_opening_hours_crud_rbac_validation_persistence_and_public_api(
    p3_app: FastAPI, safe_phase3_scope: tuple[str, list[UUID], list[UUID]]
) -> None:
    db_url, tracked_points, _ = safe_phase3_scope

    engine_snap = create_db_engine(db_url)
    try:
        with engine_snap.connect() as conn:
            manual_snapshot = conn.execute(
                text(
                    "SELECT id, name, opening_hours, weekly_hours, publication_status "
                    "FROM location.collection_points "
                    "WHERE id IN ("
                    "  CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID), "
                    "  CAST('8c6aded9-1298-48b3-a69f-e5308a3f5999' AS UUID)"
                    ") ORDER BY id"
                )
            ).all()
            users_before = conn.execute(
                text("SELECT email, role, active FROM auth.users ORDER BY email")
            ).all()
    finally:
        engine_snap.dispose()

    _provision_user(
        db_url,
        email="adm.hours@it-p3.ecocircuito.local",
        password="EcoHoursAdmin!2026",
        role="ADMIN",
        name="Admin Horários",
    )
    _provision_user(
        db_url,
        email="gestor.hours@it-p3.ecocircuito.local",
        password="EcoHoursGestor!2026",
        role="POINT_MANAGER",
        name="Gestor Horários",
    )
    gestor_id = None
    engine_u = create_db_engine(db_url)
    try:
        with engine_u.connect() as conn:
            gestor_id = str(
                conn.execute(
                    text("SELECT id FROM auth.users WHERE email = :email"),
                    {"email": "gestor.hours@it-p3.ecocircuito.local"},
                ).scalar_one()
            )
    finally:
        engine_u.dispose()

    with TestClient(p3_app) as reg_client:
        h_reg = _csrf_and_headers(reg_client)
        assert (
            reg_client.post(
                "/api/v1/auth/register",
                headers=h_reg,
                json={
                    "email": "cit.hours@it-p3.ecocircuito.local",
                    "password": "EcoHoursCitizen!2026",
                    "display_name": "Cidadão Horários",
                    "consent_privacy": True,
                },
            ).status_code
            == 201
        )

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.hours@it-p3.ecocircuito.local",
                    "password": "EcoHoursAdmin!2026",
                },
            ).status_code
            == 200
        )

        # Cria ponto, publica VERIFIED, atribui gestor e configura capacidade privada
        created = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "EcoPonto Horários Integração",
                "address": "Rua Projetada, 80",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "latitude": -6.8110,
                "longitude": -35.0750,
                "opening_hours": "Não informado",
                "receiving_cost": "FREE",
            },
        )
        assert created.status_code == 201
        pid = created.json()["id"]
        tracked_points.append(UUID(pid))
        assert created.json()["weekly_hours"] is None

        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{pid}/verification",
                headers=h_adm,
                json={"publication_status": "VERIFIED"},
            ).status_code
            == 200
        )
        assert (
            admin_client.post(
                f"/api/v1/admin/points/{pid}/managers",
                headers=h_adm,
                json={"user_id": gestor_id},
            ).status_code
            == 201
        )

    with TestClient(p3_app) as mgr_client:
        h_mgr = _csrf_and_headers(mgr_client)
        assert (
            mgr_client.post(
                "/api/v1/auth/login",
                headers=h_mgr,
                json={
                    "email": "gestor.hours@it-p3.ecocircuito.local",
                    "password": "EcoHoursGestor!2026",
                },
            ).status_code
            == 200
        )
        assert (
            mgr_client.patch(
                f"/api/v1/points/{pid}/capacity",
                headers=h_mgr,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 100.0,
                    "current_volume": 25.0,
                },
            ).status_code
            == 200
        )

        # Gestor NÃO pode editar horários administrativos (403)
        denied_mgr = mgr_client.patch(
            f"/api/v1/admin/points/{pid}/opening-hours",
            headers=h_mgr,
            json={"weekly_hours": _build_weekly_payload()},
        )
        assert denied_mgr.status_code == 403

    # Usuário anônimo NÃO pode editar horários (401)
    with TestClient(p3_app) as anon_client:
        h_anon = _csrf_and_headers(anon_client)
        assert (
            anon_client.patch(
                f"/api/v1/admin/points/{pid}/opening-hours",
                headers=h_anon,
                json={"weekly_hours": _build_weekly_payload()},
            ).status_code
            == 401
        )

    # Cidadão NÃO pode editar horários (403)
    with TestClient(p3_app) as cit_client:
        h_cit = _csrf_and_headers(cit_client)
        assert (
            cit_client.post(
                "/api/v1/auth/login",
                headers=h_cit,
                json={
                    "email": "cit.hours@it-p3.ecocircuito.local",
                    "password": "EcoHoursCitizen!2026",
                },
            ).status_code
            == 200
        )
        assert (
            cit_client.patch(
                f"/api/v1/admin/points/{pid}/opening-hours",
                headers=h_cit,
                json={"weekly_hours": _build_weekly_payload()},
            ).status_code
            == 403
        )

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.hours@it-p3.ecocircuito.local",
                    "password": "EcoHoursAdmin!2026",
                },
            ).status_code
            == 200
        )

        # Rejeita intervalos sobrepostos e horários inválidos com 422
        for bad_weekly in (
            _build_weekly_payload(
                {
                    "monday": {
                        "mode": "CUSTOM",
                        "intervals": [
                            {"start": "08:00", "end": "13:00"},
                            {"start": "12:00", "end": "17:00"},
                        ],
                    }
                }
            ),
            _build_weekly_payload(
                {
                    "tuesday": {
                        "mode": "CUSTOM",
                        "intervals": [{"start": "18:00", "end": "08:00"}],
                    }
                }
            ),
            _build_weekly_payload(
                {
                    "wednesday": {
                        "mode": "CUSTOM",
                        "intervals": [{"start": "25:00", "end": "26:00"}],
                    }
                }
            ),
        ):
            bad_resp = admin_client.patch(
                f"/api/v1/admin/points/{pid}/opening-hours",
                headers=h_adm,
                json={"weekly_hours": bad_weekly},
            )
            assert bad_resp.status_code == 422

        # ADMIN cadastra grade completa (2 intervalos Seg-Sex, Sáb 24h, Dom fechado)
        initial_weekly = _build_weekly_payload(
            {
                day: {
                    "mode": "CUSTOM",
                    "intervals": [
                        {"start": "08:00", "end": "12:00"},
                        {"start": "13:00", "end": "17:00"},
                    ],
                }
                for day in ("monday", "tuesday", "wednesday", "thursday", "friday")
            }
            | {
                "saturday": {"mode": "OPEN_24H", "intervals": []},
                "sunday": {"mode": "CLOSED", "intervals": []},
            }
        )
        saved_resp = admin_client.patch(
            f"/api/v1/admin/points/{pid}/opening-hours",
            headers=h_adm,
            json={"weekly_hours": initial_weekly},
        )
        assert saved_resp.status_code == 200
        saved_data = saved_resp.json()
        assert saved_data["publication_status"] == "VERIFIED"
        assert saved_data["latitude"] == pytest.approx(-6.8110)
        assert saved_data["longitude"] == pytest.approx(-35.0750)
        assert saved_data["weekly_hours"]["saturday"]["mode"] == "OPEN_24H"
        assert saved_data["weekly_hours"]["sunday"]["mode"] == "CLOSED"
        assert "Seg a Sex: 08:00-12:00, 13:00-17:00" in saved_data["opening_hours"]
        first_updated_at = saved_data["updated_at"]

        # Concorrência otimista: timestamp antigo deve retornar 409
        stale_resp = admin_client.patch(
            f"/api/v1/admin/points/{pid}/opening-hours",
            headers=h_adm,
            json={
                "weekly_hours": _build_weekly_payload(),
                "expected_updated_at": "2020-01-01T00:00:00Z",
            },
        )
        assert stale_resp.status_code == 409

        # ADMIN altera horário existente mantendo expected_updated_at válido
        updated_weekly = _build_weekly_payload(
            {
                "monday": {
                    "mode": "CUSTOM",
                    "intervals": [{"start": "09:00", "end": "18:00"}],
                },
                "saturday": {"mode": "CLOSED", "intervals": []},
                "sunday": {"mode": "OPEN_24H", "intervals": []},
            }
        )
        edited_resp = admin_client.patch(
            f"/api/v1/admin/points/{pid}/opening-hours",
            headers=h_adm,
            json={"weekly_hours": updated_weekly, "expected_updated_at": first_updated_at},
        )
        assert edited_resp.status_code == 200
        assert edited_resp.json()["weekly_hours"]["monday"]["intervals"] == [
            {"start": "09:00", "end": "18:00"}
        ]

    # Consulta pública entrega novos horários e NÃO vaza capacidade privada ou gestores
    with TestClient(p3_app) as pub_client:
        detail = pub_client.get(f"/api/v1/points/{pid}")
        assert detail.status_code == 200
        detail_json = detail.json()
        assert detail_json["weekly_hours"]["monday"]["intervals"] == [
            {"start": "09:00", "end": "18:00"}
        ]
        assert detail_json["weekly_hours"]["saturday"]["mode"] == "CLOSED"
        assert detail_json["weekly_hours"]["sunday"]["mode"] == "OPEN_24H"
        for forbidden_key in ("max_capacity", "current_volume", "occupancy_percentage", "managers"):
            assert forbidden_key not in detail_json

        search = pub_client.get("/api/v1/points/search?lat=-6.8110&lon=-35.0750&radius_km=5")
        assert search.status_code == 200
        found = next(i for i in search.json()["items"] if i["id"] == pid)
        assert found["weekly_hours"]["sunday"]["mode"] == "OPEN_24H"
        assert found["capacity_status"] == "AVAILABLE"
        for forbidden_key in ("max_capacity", "current_volume", "occupancy_percentage", "managers"):
            assert forbidden_key not in found

    # Capacidade privada, auditoria outbox e registros manuais preservados
    engine_check = create_db_engine(db_url)
    try:
        with engine_check.connect() as conn:
            cap_row = conn.execute(
                text(
                    "SELECT max_capacity, current_volume FROM location.point_capacities "
                    "WHERE point_id = CAST(:pid AS UUID)"
                ),
                {"pid": pid},
            ).one()
            assert float(cap_row[0]) == pytest.approx(100.0)
            assert float(cap_row[1]) == pytest.approx(25.0)

            outbox_count = conn.execute(
                text(
                    "SELECT COUNT(*) FROM shared.outbox_events "
                    "WHERE aggregate_id = CAST(:pid AS UUID) "
                    "AND event_type = 'CollectionPointOpeningHoursUpdated'"
                ),
                {"pid": pid},
            ).scalar_one()
            assert outbox_count == 2

            manual_after = conn.execute(
                text(
                    "SELECT id, name, opening_hours, weekly_hours, publication_status "
                    "FROM location.collection_points "
                    "WHERE id IN ("
                    "  CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID), "
                    "  CAST('8c6aded9-1298-48b3-a69f-e5308a3f5999' AS UUID)"
                    ") ORDER BY id"
                )
            ).all()
            assert manual_after == manual_snapshot

            existing_emails = {
                row[0] for row in conn.execute(text("SELECT email FROM auth.users")).all()
            }
            for email, _, _ in users_before:
                assert email in existing_emails
    finally:
        engine_check.dispose()


def test_admin_updates_point_info_rbac_validation_concurrency_outbox_and_public_search(
    p3_app: FastAPI, safe_phase3_scope: tuple[str, list[UUID], list[UUID]]
) -> None:
    db_url, tracked_points, _ = safe_phase3_scope

    engine_snap = create_db_engine(db_url)
    try:
        with engine_snap.connect() as conn:
            manual_snapshot = conn.execute(
                text(
                    "SELECT id, name, address, neighborhood, city, state, "
                    "opening_hours, weekly_hours, publication_status "
                    "FROM location.collection_points "
                    "WHERE id IN ("
                    "  CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID), "
                    "  CAST('8c6aded9-1298-48b3-a69f-e5308a3f5999' AS UUID)"
                    ") ORDER BY id"
                )
            ).all()
            users_before = conn.execute(
                text("SELECT email, role, active FROM auth.users ORDER BY email")
            ).all()
    finally:
        engine_snap.dispose()

    _provision_user(
        db_url,
        email="adm.info@it-p3.ecocircuito.local",
        password="EcoInfoAdmin!2026",
        role="ADMIN",
        name="Admin Informações",
    )
    _provision_user(
        db_url,
        email="gestor.info@it-p3.ecocircuito.local",
        password="EcoInfoGestor!2026",
        role="POINT_MANAGER",
        name="Gestor Informações",
    )
    engine_u = create_db_engine(db_url)
    try:
        with engine_u.connect() as conn:
            gestor_id = str(
                conn.execute(
                    text("SELECT id FROM auth.users WHERE email = :email"),
                    {"email": "gestor.info@it-p3.ecocircuito.local"},
                ).scalar_one()
            )
    finally:
        engine_u.dispose()

    with TestClient(p3_app) as reg_client:
        h_reg = _csrf_and_headers(reg_client)
        assert (
            reg_client.post(
                "/api/v1/auth/register",
                headers=h_reg,
                json={
                    "email": "cit.info@it-p3.ecocircuito.local",
                    "password": "EcoInfoCitizen!2026",
                    "display_name": "Cidadão Info",
                    "consent_privacy": True,
                },
            ).status_code
            == 201
        )

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.info@it-p3.ecocircuito.local",
                    "password": "EcoInfoAdmin!2026",
                },
            ).status_code
            == 200
        )

        # Cria 1 ponto DRAFT sem coord e 1 ponto VERIFIED com coord, horário e capacidade
        draft_pt = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "Ponto Draft Antigo",
                "address": "Rua Antiga, 10",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "opening_hours": "08h-17h",
            },
        ).json()
        draft_id = draft_pt["id"]
        tracked_points.append(UUID(draft_id))

        verified_pt = admin_client.post(
            "/api/v1/admin/points",
            headers=h_adm,
            json={
                "name": "Ponto Guararapes Antigo",
                "address": "Rua Guararapes, 100",
                "neighborhood": "Boa Viagem",
                "city": "Recife",
                "state": "PE",
                "latitude": -7.1430,
                "longitude": -34.8430,
                "opening_hours": "08h-17h",
                "receiving_cost": "NOT_INFORMED",
            },
        ).json()
        verified_id = verified_pt["id"]
        tracked_points.append(UUID(verified_id))

        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{verified_id}/verification",
                headers=h_adm,
                json={"publication_status": "VERIFIED"},
            ).status_code
            == 200
        )
        assert (
            admin_client.post(
                f"/api/v1/admin/points/{verified_id}/managers",
                headers=h_adm,
                json={"user_id": gestor_id},
            ).status_code
            == 201
        )
        hours_resp = admin_client.patch(
            f"/api/v1/admin/points/{verified_id}/opening-hours",
            headers=h_adm,
            json={
                "weekly_hours": _build_weekly_payload(
                    {
                        "monday": {
                            "mode": "CUSTOM",
                            "intervals": [{"start": "08:00", "end": "17:00"}],
                        }
                    }
                )
            },
        )
        assert hours_resp.status_code == 200
        verified_updated_at = hours_resp.json()["updated_at"]

    # Gestor configura capacidade privada e verifica bloqueio 403 no endpoint admin/info
    with TestClient(p3_app) as mgr_client:
        h_mgr = _csrf_and_headers(mgr_client)
        assert (
            mgr_client.post(
                "/api/v1/auth/login",
                headers=h_mgr,
                json={
                    "email": "gestor.info@it-p3.ecocircuito.local",
                    "password": "EcoInfoGestor!2026",
                },
            ).status_code
            == 200
        )
        assert (
            mgr_client.patch(
                f"/api/v1/points/{verified_id}/capacity",
                headers=h_mgr,
                json={
                    "material_id": PILHAS_MATERIAL_ID,
                    "unit": "KG",
                    "max_capacity": 80.0,
                    "current_volume": 20.0,
                },
            ).status_code
            == 200
        )
        assert (
            mgr_client.patch(
                f"/api/v1/admin/points/{verified_id}/info",
                headers=h_mgr,
                json={
                    "name": "Tentativa Gestor",
                    "address": "Rua Nova, 10",
                    "neighborhood": "Bancários",
                    "city": "João Pessoa",
                    "state": "PB",
                    "receiving_cost": "FREE",
                    "confirm_location_consistency": True,
                },
            ).status_code
            == 403
        )

    # Anônimo -> 401; Cidadão -> 403
    with TestClient(p3_app) as anon_client:
        h_anon = _csrf_and_headers(anon_client)
        assert (
            anon_client.patch(
                f"/api/v1/admin/points/{verified_id}/info",
                headers=h_anon,
                json={
                    "name": "Tentativa Anon",
                    "address": "Rua Nova, 10",
                    "neighborhood": "Bancários",
                    "city": "João Pessoa",
                    "state": "PB",
                    "receiving_cost": "FREE",
                    "confirm_location_consistency": True,
                },
            ).status_code
            == 401
        )

    with TestClient(p3_app) as cit_client:
        h_cit = _csrf_and_headers(cit_client)
        assert (
            cit_client.post(
                "/api/v1/auth/login",
                headers=h_cit,
                json={
                    "email": "cit.info@it-p3.ecocircuito.local",
                    "password": "EcoInfoCitizen!2026",
                },
            ).status_code
            == 200
        )
        assert (
            cit_client.patch(
                f"/api/v1/admin/points/{verified_id}/info",
                headers=h_cit,
                json={
                    "name": "Tentativa Cidadão",
                    "address": "Rua Nova, 10",
                    "neighborhood": "Bancários",
                    "city": "João Pessoa",
                    "state": "PB",
                    "receiving_cost": "FREE",
                    "confirm_location_consistency": True,
                },
            ).status_code
            == 403
        )

    with TestClient(p3_app) as admin_client:
        h_adm = _csrf_and_headers(admin_client)
        assert (
            admin_client.post(
                "/api/v1/auth/login",
                headers=h_adm,
                json={
                    "email": "adm.info@it-p3.ecocircuito.local",
                    "password": "EcoInfoAdmin!2026",
                },
            ).status_code
            == 200
        )

        # Validações 422 (UF inválida, nome curto, e mudança de endereço sem confirmação)
        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{verified_id}/info",
                headers=h_adm,
                json={
                    "name": "EcoPonto Válido",
                    "address": "Rua Nova, 10",
                    "neighborhood": "Bancários",
                    "city": "João Pessoa",
                    "state": "ZZ",
                    "receiving_cost": "FREE",
                    "confirm_location_consistency": True,
                },
            ).status_code
            == 422
        )
        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{verified_id}/info",
                headers=h_adm,
                json={
                    "name": "EcoPonto Bancários",
                    "address": "Av. Sérgio Guerra, 500",
                    "neighborhood": "Bancários",
                    "city": "João Pessoa",
                    "state": "PB",
                    "receiving_cost": "FREE",
                    "confirm_location_consistency": False,
                },
            ).status_code
            == 422
        )

        # Concorrência otimista -> 409
        assert (
            admin_client.patch(
                f"/api/v1/admin/points/{verified_id}/info",
                headers=h_adm,
                json={
                    "name": "EcoPonto Bancários",
                    "address": "Av. Sérgio Guerra, 500",
                    "neighborhood": "Bancários",
                    "city": "João Pessoa",
                    "state": "PB",
                    "receiving_cost": "FREE",
                    "confirm_location_consistency": True,
                    "expected_updated_at": "2020-01-01T00:00:00Z",
                },
            ).status_code
            == 409
        )

        # ADMIN edita DRAFT (mantém DRAFT) e VERIFIED (mantém coords & horários)
        upd_draft = admin_client.patch(
            f"/api/v1/admin/points/{draft_id}/info",
            headers=h_adm,
            json={
                "name": "Ponto Draft Corrigido",
                "address": "Rua Corrigida, 22",
                "neighborhood": "Centro",
                "city": "Rio Tinto",
                "state": "PB",
                "receiving_cost": "FREE",
                "confirm_location_consistency": False,
            },
        )
        assert upd_draft.status_code == 200
        assert upd_draft.json()["publication_status"] == "DRAFT"
        assert upd_draft.json()["name"] == "Ponto Draft Corrigido"

        upd_verified = admin_client.patch(
            f"/api/v1/admin/points/{verified_id}/info",
            headers=h_adm,
            json={
                "name": "EcoPonto Bancários Atualizado",
                "address": "Av. Sérgio Guerra, 500",
                "neighborhood": "Bancários",
                "city": "João Pessoa",
                "state": "PB",
                "receiving_cost": "FREE",
                "receiving_cost_details": "Recebimento gratuito para residências.",
                "confirm_location_consistency": True,
                "expected_updated_at": verified_updated_at,
            },
        )
        assert upd_verified.status_code == 200
        v_body = upd_verified.json()
        assert v_body["name"] == "EcoPonto Bancários Atualizado"
        assert v_body["address"] == "Av. Sérgio Guerra, 500"
        assert v_body["neighborhood"] == "Bancários"
        assert v_body["city"] == "João Pessoa"
        assert v_body["state"] == "PB"
        assert v_body["publication_status"] == "VERIFIED"
        assert v_body["latitude"] == pytest.approx(-7.1430)
        assert v_body["longitude"] == pytest.approx(-34.8430)
        assert v_body["weekly_hours"]["monday"]["intervals"] == [
            {"start": "08:00", "end": "17:00"}
        ]
        listed = admin_client.get("/api/v1/admin/points").json()
        overview = next(item for item in listed if item["id"] == verified_id)
        assert overview["name"] == "EcoPonto Bancários Atualizado"
        assert len(overview["managers"]) == 1

    # Busca pública e detalhe refletem alterações sem vazar dados privados; DRAFT oculto
    with TestClient(p3_app) as pub_client:
        assert pub_client.get(f"/api/v1/points/{draft_id}").status_code == 404
        detail = pub_client.get(f"/api/v1/points/{verified_id}")
        assert detail.status_code == 200
        d_json = detail.json()
        assert d_json["name"] == "EcoPonto Bancários Atualizado"
        assert d_json["address"] == "Av. Sérgio Guerra, 500"
        assert d_json["city"] == "João Pessoa"
        for forbidden_key in ("max_capacity", "current_volume", "occupancy_percentage", "managers"):
            assert forbidden_key not in d_json

        search = pub_client.get(
            "/api/v1/points/search?lat=-7.1151&lon=-34.8611&radius_km=30&q=Bancários"
        )
        assert search.status_code == 200
        items = search.json()["items"]
        assert any(
            i["id"] == verified_id and i["name"] == "EcoPonto Bancários Atualizado"
            for i in items
        )
        assert all(i["id"] != draft_id for i in items)

    # Verifica outbox, preservação de capacidades e preservação dos registros manuais
    engine_check = create_db_engine(db_url)
    try:
        with engine_check.connect() as conn:
            cap_row = conn.execute(
                text(
                    "SELECT max_capacity, current_volume FROM location.point_capacities "
                    "WHERE point_id = CAST(:pid AS UUID)"
                ),
                {"pid": verified_id},
            ).one()
            assert float(cap_row[0]) == pytest.approx(80.0)
            assert float(cap_row[1]) == pytest.approx(20.0)

            outbox_row = conn.execute(
                text(
                    "SELECT event_type, payload_json FROM shared.outbox_events "
                    "WHERE aggregate_id = CAST(:pid AS UUID) "
                    "AND event_type = 'CollectionPointInfoUpdated'"
                ),
                {"pid": verified_id},
            ).one()
            assert outbox_row[0] == "CollectionPointInfoUpdated"
            assert "name" in outbox_row[1]["changed_fields"]
            assert outbox_row[1]["address_changed"] is True

            manual_after = conn.execute(
                text(
                    "SELECT id, name, address, neighborhood, city, state, "
                    "opening_hours, weekly_hours, publication_status "
                    "FROM location.collection_points "
                    "WHERE id IN ("
                    "  CAST('a283ca2d-054a-4fd3-bea4-e1a9de0df2c5' AS UUID), "
                    "  CAST('8c6aded9-1298-48b3-a69f-e5308a3f5999' AS UUID)"
                    ") ORDER BY id"
                )
            ).all()
            assert manual_after == manual_snapshot

            existing_emails = {
                row[0] for row in conn.execute(text("SELECT email FROM auth.users")).all()
            }
            for email, _, _ in users_before:
                assert email in existing_emails
    finally:
        engine_check.dispose()
