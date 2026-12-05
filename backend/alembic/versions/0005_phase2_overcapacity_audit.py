"""Fase 2c: adiciona campos de operação excepcional e justificativa em location.capacity_audit.

Revision ID: 0005_phase2_overcapacity_audit
Revises: 0004_phase2_point_requests
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0005_phase2_overcapacity_audit"
down_revision: str | Sequence[str] | None = "0004_phase2_point_requests"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "capacity_audit",
        sa.Column(
            "is_exceptional",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        schema="location",
    )
    op.add_column(
        "capacity_audit",
        sa.Column("overcapacity_reason", sa.String(length=500), nullable=True),
        schema="location",
    )


def downgrade() -> None:
    op.drop_column("capacity_audit", "overcapacity_reason", schema="location")
    op.drop_column("capacity_audit", "is_exceptional", schema="location")
