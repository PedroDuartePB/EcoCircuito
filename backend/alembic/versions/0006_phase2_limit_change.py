"""Fase 2d: suporte a solicitações de alteração de capacidade máxima e nota de auditoria.

Revision ID: 0006_phase2_limit_change
Revises: 0005_phase2_overcapacity_audit
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_phase2_limit_change"
down_revision: str | Sequence[str] | None = "0005_phase2_overcapacity_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute(
            sa.text(
                "ALTER TYPE location.point_request_type "
                "ADD VALUE IF NOT EXISTS 'CAPACITY_LIMIT_CHANGE'"
            )
        )

    op.add_column(
        "point_requests",
        sa.Column("target_material_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="location",
    )
    op.add_column(
        "point_requests",
        sa.Column("proposed_max_capacity", sa.Numeric(precision=12, scale=2), nullable=True),
        schema="location",
    )
    op.create_foreign_key(
        "fk_point_requests_target_material_id",
        "point_requests",
        "materials",
        ["target_material_id"],
        ["id"],
        source_schema="location",
        referent_schema="location",
        ondelete="RESTRICT",
    )
    op.drop_constraint(
        "ck_point_requests_type_fields",
        "point_requests",
        schema="location",
        type_="check",
    )
    op.create_check_constraint(
        "ck_point_requests_type_fields",
        "point_requests",
        "(request_type = 'LINK_EXISTING' AND target_point_id IS NOT NULL) "
        "OR (request_type = 'NEW_POINT' AND proposed_name IS NOT NULL "
        "AND proposed_address IS NOT NULL AND proposed_city IS NOT NULL) "
        "OR (request_type = 'CAPACITY_LIMIT_CHANGE' AND target_point_id IS NOT NULL "
        "AND target_material_id IS NOT NULL AND proposed_max_capacity > 0)",
        schema="location",
    )
    op.create_index(
        "uq_location_point_requests_pending_limit",
        "point_requests",
        ["requester_user_id", "target_point_id", "target_material_id"],
        unique=True,
        schema="location",
        postgresql_where=sa.text(
            "status = 'PENDING' AND request_type = 'CAPACITY_LIMIT_CHANGE' "
            "AND target_point_id IS NOT NULL AND target_material_id IS NOT NULL"
        ),
    )

    op.add_column(
        "capacity_audit",
        sa.Column("audit_note", sa.String(length=500), nullable=True),
        schema="location",
    )


def downgrade() -> None:
    op.drop_column("capacity_audit", "audit_note", schema="location")
    op.drop_index(
        "uq_location_point_requests_pending_limit",
        table_name="point_requests",
        schema="location",
    )
    op.drop_constraint(
        "ck_point_requests_type_fields",
        "point_requests",
        schema="location",
        type_="check",
    )
    op.create_check_constraint(
        "ck_point_requests_type_fields",
        "point_requests",
        "(request_type = 'LINK_EXISTING' AND target_point_id IS NOT NULL) "
        "OR (request_type = 'NEW_POINT' AND proposed_name IS NOT NULL "
        "AND proposed_address IS NOT NULL AND proposed_city IS NOT NULL)",
        schema="location",
    )
    op.drop_constraint(
        "fk_point_requests_target_material_id",
        "point_requests",
        schema="location",
        type_="foreignkey",
    )
    op.drop_column("point_requests", "proposed_max_capacity", schema="location")
    op.drop_column("point_requests", "target_material_id", schema="location")
