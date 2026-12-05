"""Migração incremental da Fase 3: sugestões públicas e materiais aceitos.

Revision ID: 0007_phase3_suggestions
Revises: 0006_phase2_limit_change
Create Date: 2026-12-03
"""

from __future__ import annotations

import sqlalchemy as sa
from geoalchemy2 import Geography
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0007_phase3_suggestions"
down_revision = "0006_phase2_limit_change"
branch_labels = None
depends_on = None


def upgrade() -> None:
    suggestion_status_enum = postgresql.ENUM(
        "PENDING",
        "APPROVED",
        "REJECTED",
        name="suggestion_status",
        schema="location",
        create_type=False,
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'suggestion_status' AND n.nspname = 'location'
            ) THEN
                CREATE TYPE location.suggestion_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
            END IF;
        END$$;
        """
    )

    op.create_table(
        "point_accepted_materials",
        sa.Column(
            "point_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.collection_points.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "material_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.materials.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        schema="location",
    )

    op.create_table(
        "point_suggestions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "submitted_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("proposed_name", sa.String(160), nullable=False),
        sa.Column("proposed_address", sa.String(280), nullable=False),
        sa.Column("proposed_neighborhood", sa.String(120), nullable=False),
        sa.Column("proposed_city", sa.String(120), nullable=False),
        sa.Column("proposed_state", sa.String(60), nullable=False),
        sa.Column("location_reference", sa.String(240), nullable=True),
        sa.Column(
            "geo_position",
            Geography(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=True,
        ),
        sa.Column("notes", sa.String(500), nullable=True),
        sa.Column(
            "status",
            suggestion_status_enum,
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column(
            "linked_point_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.collection_points.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("admin_review_note", sa.String(500), nullable=True),
        sa.Column(
            "reviewed_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        schema="location",
    )

    op.create_index(
        "ix_location_point_suggestions_geo_position_gist",
        "point_suggestions",
        ["geo_position"],
        unique=False,
        schema="location",
        postgresql_using="gist",
    )
    op.create_index(
        "ix_location_point_suggestions_status_created_at",
        "point_suggestions",
        ["status", "created_at"],
        unique=False,
        schema="location",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_location_point_suggestions_status_created_at",
        table_name="point_suggestions",
        schema="location",
    )
    op.drop_index(
        "ix_location_point_suggestions_geo_position_gist",
        table_name="point_suggestions",
        schema="location",
        postgresql_using="gist",
    )
    op.drop_table("point_suggestions", schema="location")
    op.drop_table("point_accepted_materials", schema="location")
    op.execute("DROP TYPE IF EXISTS location.suggestion_status")
