"""Fase 2: cria tabelas do schema location (Location DB), auditoria e shared.outbox_events.

Revision ID: 0003_phase2_location_capacity
Revises: 0002_phase1_auth_users_sessions
Create Date: 2026-12-02
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from geoalchemy2 import Geography
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_phase2_location_capacity"
down_revision: str | Sequence[str] | None = "0002_phase1_auth_users_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PUBLICATION_STATUS_ENUM = postgresql.ENUM(
    "DRAFT",
    "VERIFIED",
    "SUSPENDED",
    name="publication_status",
    schema="location",
    create_type=False,
)
RECEIVING_COST_ENUM = postgresql.ENUM(
    "FREE",
    "PAID",
    "NOT_INFORMED",
    name="receiving_cost",
    schema="location",
    create_type=False,
)
CAPACITY_STATUS_ENUM = postgresql.ENUM(
    "AVAILABLE",
    "NEAR_LIMIT",
    "FULL",
    "NOT_INFORMED",
    name="capacity_status",
    schema="location",
    create_type=False,
)
MATERIAL_UNIT_ENUM = postgresql.ENUM(
    "KG",
    "UNIT",
    "LITER",
    name="material_unit",
    schema="location",
    create_type=False,
)

DEFAULT_MATERIALS: tuple[tuple[str, str, str, str], ...] = (
    (
        "00000000-0000-4000-8000-000000000101",
        "celulares-tablets",
        "Celulares e tablets",
        "UNIT",
    ),
    (
        "00000000-0000-4000-8000-000000000102",
        "computadores-notebooks",
        "Computadores e notebooks",
        "UNIT",
    ),
    (
        "00000000-0000-4000-8000-000000000103",
        "pilhas-baterias",
        "Pilhas e baterias",
        "KG",
    ),
    (
        "00000000-0000-4000-8000-000000000104",
        "cabos-carregadores",
        "Cabos e carregadores",
        "KG",
    ),
    (
        "00000000-0000-4000-8000-000000000105",
        "eletrodomesticos-pequenos",
        "Eletrodomésticos pequenos",
        "UNIT",
    ),
    (
        "00000000-0000-4000-8000-000000000106",
        "lampadas",
        "Lâmpadas",
        "UNIT",
    ),
)


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'publication_status' AND n.nspname = 'location'
                ) THEN
                    CREATE TYPE location.publication_status AS ENUM (
                        'DRAFT', 'VERIFIED', 'SUSPENDED'
                    );
                END IF;

                IF NOT EXISTS (
                    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'receiving_cost' AND n.nspname = 'location'
                ) THEN
                    CREATE TYPE location.receiving_cost AS ENUM ('FREE', 'PAID', 'NOT_INFORMED');
                END IF;

                IF NOT EXISTS (
                    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'capacity_status' AND n.nspname = 'location'
                ) THEN
                    CREATE TYPE location.capacity_status AS ENUM (
                        'AVAILABLE', 'NEAR_LIMIT', 'FULL', 'NOT_INFORMED'
                    );
                END IF;

                IF NOT EXISTS (
                    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'material_unit' AND n.nspname = 'location'
                ) THEN
                    CREATE TYPE location.material_unit AS ENUM ('KG', 'UNIT', 'LITER');
                END IF;
            END
            $$;
            """
        )
    )

    op.create_table(
        "collection_points",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("address", sa.String(length=280), nullable=False),
        sa.Column("neighborhood", sa.String(length=120), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=False),
        sa.Column("state", sa.String(length=60), nullable=False),
        sa.Column(
            "geo_position",
            Geography(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=True,
        ),
        sa.Column("opening_hours", sa.String(length=200), nullable=False),
        sa.Column(
            "receiving_cost",
            RECEIVING_COST_ENUM,
            server_default=sa.text("'NOT_INFORMED'"),
            nullable=False,
        ),
        sa.Column("receiving_cost_details", sa.String(length=240), nullable=True),
        sa.Column(
            "publication_status",
            PUBLICATION_STATUS_ENUM,
            server_default=sa.text("'DRAFT'"),
            nullable=False,
        ),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verified_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["verified_by"],
            ["auth.users.id"],
            name="fk_collection_points_verified_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_collection_points"),
        schema="location",
    )
    op.create_index(
        "ix_location_collection_points_pub_status",
        "collection_points",
        ["publication_status"],
        unique=False,
        schema="location",
    )
    op.create_index(
        "ix_location_collection_points_city_neighborhood",
        "collection_points",
        ["city", "neighborhood"],
        unique=False,
        schema="location",
    )
    op.create_index(
        "ix_location_collection_points_geo_position_gist",
        "collection_points",
        ["geo_position"],
        unique=False,
        schema="location",
        postgresql_using="gist",
    )

    op.create_table(
        "point_managers",
        sa.Column("point_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("assigned_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["point_id"],
            ["location.collection_points.id"],
            name="fk_point_managers_point_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["auth.users.id"],
            name="fk_point_managers_user_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_by"],
            ["auth.users.id"],
            name="fk_point_managers_assigned_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("point_id", "user_id", name="pk_point_managers"),
        schema="location",
    )
    op.create_index(
        "ix_location_point_managers_user_id",
        "point_managers",
        ["user_id"],
        unique=False,
        schema="location",
    )

    op.create_table(
        "materials",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("default_unit", MATERIAL_UNIT_ENUM, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_materials"),
        sa.UniqueConstraint("slug", name="uq_location_materials_slug"),
        sa.UniqueConstraint("name", name="uq_location_materials_name"),
        schema="location",
    )

    op.create_table(
        "point_capacities",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("point_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("material_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("unit", MATERIAL_UNIT_ENUM, nullable=False),
        sa.Column("max_capacity", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("current_volume", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("status", CAPACITY_STATUS_ENUM, nullable=False),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("max_capacity > 0", name="max_capacity_positive"),
        sa.CheckConstraint("current_volume >= 0", name="current_volume_non_negative"),
        sa.CheckConstraint("version >= 1", name="version_positive"),
        sa.ForeignKeyConstraint(
            ["point_id"],
            ["location.collection_points.id"],
            name="fk_point_capacities_point_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["material_id"],
            ["location.materials.id"],
            name="fk_point_capacities_material_id",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["auth.users.id"],
            name="fk_point_capacities_updated_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_point_capacities"),
        sa.UniqueConstraint(
            "point_id", "material_id", name="uq_point_capacities_point_material"
        ),
        schema="location",
    )
    op.create_index(
        "ix_location_point_capacities_point_id",
        "point_capacities",
        ["point_id"],
        unique=False,
        schema="location",
    )

    op.create_table(
        "capacity_audit",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("point_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("material_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_role", sa.String(length=32), nullable=False),
        sa.Column("previous_unit", sa.String(length=16), nullable=True),
        sa.Column("previous_max_capacity", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("previous_current_volume", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("previous_status", sa.String(length=24), nullable=False),
        sa.Column("new_unit", sa.String(length=16), nullable=False),
        sa.Column("new_max_capacity", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("new_current_volume", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("new_status", sa.String(length=24), nullable=False),
        sa.Column("previous_version", sa.Integer(), nullable=True),
        sa.Column("new_version", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["point_id"],
            ["location.collection_points.id"],
            name="fk_capacity_audit_point_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["material_id"],
            ["location.materials.id"],
            name="fk_capacity_audit_material_id",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["auth.users.id"],
            name="fk_capacity_audit_actor_user_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_capacity_audit"),
        schema="location",
    )
    op.create_index(
        "ix_location_capacity_audit_point_created",
        "capacity_audit",
        ["point_id", "created_at"],
        unique=False,
        schema="location",
    )

    op.create_table(
        "outbox_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.String(length=120), nullable=False),
        sa.Column("aggregate_type", sa.String(length=80), nullable=False),
        sa.Column("aggregate_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("payload_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_outbox_events"),
        schema="shared",
    )
    op.create_index(
        "ix_shared_outbox_pending",
        "outbox_events",
        ["processed_at", "next_attempt_at"],
        unique=False,
        schema="shared",
    )

    # Seed idempotente das categorias canônicas de materiais
    for mat_id, slug, name, unit in DEFAULT_MATERIALS:
        op.execute(
            sa.text(
                """
                INSERT INTO location.materials (id, slug, name, default_unit)
                VALUES (
                    CAST(:id AS UUID),
                    :slug,
                    :name,
                    CAST(:unit AS location.material_unit)
                )
                ON CONFLICT (slug) DO NOTHING
                """
            ).bindparams(id=mat_id, slug=slug, name=name, unit=unit)
        )

    op.execute(
        sa.text(
            """
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'ecocircuito_app') THEN
                    GRANT USAGE ON TYPE
                        location.publication_status,
                        location.receiving_cost,
                        location.capacity_status,
                        location.material_unit
                        TO ecocircuito_app;
                    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
                        location.collection_points,
                        location.point_managers,
                        location.materials,
                        location.point_capacities,
                        location.capacity_audit,
                        shared.outbox_events
                        TO ecocircuito_app;
                END IF;
            END
            $$;
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_shared_outbox_pending", table_name="outbox_events", schema="shared")
    op.drop_table("outbox_events", schema="shared")

    op.drop_index(
        "ix_location_capacity_audit_point_created",
        table_name="capacity_audit",
        schema="location",
    )
    op.drop_table("capacity_audit", schema="location")

    op.drop_index(
        "ix_location_point_capacities_point_id",
        table_name="point_capacities",
        schema="location",
    )
    op.drop_table("point_capacities", schema="location")

    op.drop_table("materials", schema="location")

    op.drop_index(
        "ix_location_point_managers_user_id",
        table_name="point_managers",
        schema="location",
    )
    op.drop_table("point_managers", schema="location")

    op.drop_index(
        "ix_location_collection_points_geo_position_gist",
        table_name="collection_points",
        schema="location",
        postgresql_using="gist",
    )
    op.drop_index(
        "ix_location_collection_points_city_neighborhood",
        table_name="collection_points",
        schema="location",
    )
    op.drop_index(
        "ix_location_collection_points_pub_status",
        table_name="collection_points",
        schema="location",
    )
    op.drop_table("collection_points", schema="location")

    op.execute(sa.text("DROP TYPE IF EXISTS location.material_unit"))
    op.execute(sa.text("DROP TYPE IF EXISTS location.capacity_status"))
    op.execute(sa.text("DROP TYPE IF EXISTS location.receiving_cost"))
    op.execute(sa.text("DROP TYPE IF EXISTS location.publication_status"))
