"""Fase 2b: cria tabela location.point_requests para solicitações de novos pontos e vínculos.

Revision ID: 0004_phase2_point_requests
Revises: 0003_phase2_location_capacity
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from geoalchemy2 import Geography
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_phase2_point_requests"
down_revision: str | Sequence[str] | None = "0003_phase2_location_capacity"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

POINT_REQUEST_TYPE_ENUM = postgresql.ENUM(
    "NEW_POINT",
    "LINK_EXISTING",
    name="point_request_type",
    schema="location",
    create_type=False,
)
POINT_REQUEST_STATUS_ENUM = postgresql.ENUM(
    "PENDING",
    "APPROVED",
    "REJECTED",
    name="point_request_status",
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


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'point_request_type' AND n.nspname = 'location'
                ) THEN
                    CREATE TYPE location.point_request_type AS ENUM ('NEW_POINT', 'LINK_EXISTING');
                END IF;

                IF NOT EXISTS (
                    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'point_request_status' AND n.nspname = 'location'
                ) THEN
                    CREATE TYPE location.point_request_status AS ENUM (
                        'PENDING', 'APPROVED', 'REJECTED'
                    );
                END IF;
            END
            $$;
            """
        )
    )

    op.create_table(
        "point_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("requester_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_type", POINT_REQUEST_TYPE_ENUM, nullable=False),
        sa.Column(
            "status",
            POINT_REQUEST_STATUS_ENUM,
            server_default=sa.text("'PENDING'"),
            nullable=False,
        ),
        sa.Column("target_point_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("proposed_name", sa.String(length=160), nullable=True),
        sa.Column("proposed_address", sa.String(length=280), nullable=True),
        sa.Column("proposed_neighborhood", sa.String(length=120), nullable=True),
        sa.Column("proposed_city", sa.String(length=120), nullable=True),
        sa.Column("proposed_state", sa.String(length=60), nullable=True),
        sa.Column(
            "proposed_geo_position",
            Geography(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=True,
        ),
        sa.Column("proposed_opening_hours", sa.String(length=200), nullable=True),
        sa.Column("proposed_receiving_cost", RECEIVING_COST_ENUM, nullable=True),
        sa.Column("proposed_receiving_cost_details", sa.String(length=240), nullable=True),
        sa.Column("request_notes", sa.String(length=500), nullable=True),
        sa.Column("reviewed_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("review_note", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(request_type = 'LINK_EXISTING' AND target_point_id IS NOT NULL) "
            "OR (request_type = 'NEW_POINT' AND proposed_name IS NOT NULL "
            "AND proposed_address IS NOT NULL AND proposed_city IS NOT NULL)",
            name="ck_point_requests_type_fields",
        ),
        sa.ForeignKeyConstraint(
            ["requester_user_id"],
            ["auth.users.id"],
            name="fk_point_requests_requester_user_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["target_point_id"],
            ["location.collection_points.id"],
            name="fk_point_requests_target_point_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_user_id"],
            ["auth.users.id"],
            name="fk_point_requests_reviewed_by_user_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_point_requests"),
        schema="location",
    )

    op.create_index(
        "ix_location_point_requests_requester_created",
        "point_requests",
        ["requester_user_id", "created_at"],
        unique=False,
        schema="location",
    )
    op.create_index(
        "ix_location_point_requests_status_created",
        "point_requests",
        ["status", "created_at"],
        unique=False,
        schema="location",
    )
    op.create_index(
        "uq_location_point_requests_pending_link",
        "point_requests",
        ["requester_user_id", "target_point_id"],
        unique=True,
        schema="location",
        postgresql_where=sa.text(
            "status = 'PENDING' AND request_type = 'LINK_EXISTING' AND target_point_id IS NOT NULL"
        ),
    )
    op.create_index(
        "uq_location_point_requests_pending_new",
        "point_requests",
        [
            "requester_user_id",
            sa.text("lower(proposed_name)"),
            sa.text("lower(proposed_address)"),
            sa.text("lower(proposed_city)"),
        ],
        unique=True,
        schema="location",
        postgresql_where=sa.text("status = 'PENDING' AND request_type = 'NEW_POINT'"),
    )

    op.execute(
        sa.text(
            """
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'ecocircuito_app') THEN
                    GRANT USAGE ON TYPE
                        location.point_request_type,
                        location.point_request_status
                        TO ecocircuito_app;
                    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
                        location.point_requests
                        TO ecocircuito_app;
                END IF;
            END
            $$;
            """
        )
    )


def downgrade() -> None:
    op.drop_index(
        "uq_location_point_requests_pending_new",
        table_name="point_requests",
        schema="location",
    )
    op.drop_index(
        "uq_location_point_requests_pending_link",
        table_name="point_requests",
        schema="location",
    )
    op.drop_index(
        "ix_location_point_requests_status_created",
        table_name="point_requests",
        schema="location",
    )
    op.drop_index(
        "ix_location_point_requests_requester_created",
        table_name="point_requests",
        schema="location",
    )
    op.drop_table("point_requests", schema="location")

    op.execute(sa.text("DROP TYPE IF EXISTS location.point_request_status"))
    op.execute(sa.text("DROP TYPE IF EXISTS location.point_request_type"))
