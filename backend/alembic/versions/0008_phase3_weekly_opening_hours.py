"""Migração incremental da Fase 3: grade semanal estruturada de horários em collection_points.

Revision ID: 0008_phase3_weekly_hours
Revises: 0007_phase3_suggestions
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0008_phase3_weekly_hours"
down_revision: str | Sequence[str] | None = "0007_phase3_suggestions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "collection_points",
        sa.Column("weekly_hours", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        schema="location",
    )


def downgrade() -> None:
    op.drop_column("collection_points", "weekly_hours", schema="location")
