"""Migração 0010: validação pelo gestor, credenciais de reivindicação e pontuação auditável.

Revision ID: 0010_p45_validation_claim
Revises: 0009_phase4_5_registry_edu
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0010_p45_validation_claim"
down_revision: str | Sequence[str] | None = "0009_phase4_5_registry_edu"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute(
            "ALTER TYPE registry.disposal_status ADD VALUE IF NOT EXISTS 'PENDING_VALIDATION'"
        )
        op.execute("ALTER TYPE registry.disposal_status ADD VALUE IF NOT EXISTS 'REJECTED'")
        op.execute("ALTER TYPE registry.disposal_status ADD VALUE IF NOT EXISTS 'EXPIRED'")

    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'disposal_source_origin' AND n.nspname = 'registry'
            ) THEN
                CREATE TYPE registry.disposal_source_origin AS ENUM (
                    'WEB_ANONYMOUS',
                    'WEB_AUTHENTICATED',
                    'MANAGER_IN_PERSON'
                );
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'conference_mode' AND n.nspname = 'registry'
            ) THEN
                CREATE TYPE registry.conference_mode AS ENUM (
                    'IN_PERSON_MANAGER',
                    'STAFF_ASSISTED_DECLARED'
                );
            END IF;

            IF NOT EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'points_ledger_entry_type' AND n.nspname = 'registry'
            ) THEN
                CREATE TYPE registry.points_ledger_entry_type AS ENUM (
                    'CREDIT_CONFIRMED_DISPOSAL',
                    'DEBIT_REVERSAL'
                );
            END IF;
        END $$;
        """
    )

    source_origin_enum = postgresql.ENUM(
        "WEB_ANONYMOUS",
        "WEB_AUTHENTICATED",
        "MANAGER_IN_PERSON",
        name="disposal_source_origin",
        schema="registry",
        create_type=False,
    )
    conference_mode_enum = postgresql.ENUM(
        "IN_PERSON_MANAGER",
        "STAFF_ASSISTED_DECLARED",
        name="conference_mode",
        schema="registry",
        create_type=False,
    )
    ledger_type_enum = postgresql.ENUM(
        "CREDIT_CONFIRMED_DISPOSAL",
        "DEBIT_REVERSAL",
        name="points_ledger_entry_type",
        schema="registry",
        create_type=False,
    )
    material_unit_enum = postgresql.ENUM(
        "KG",
        "UNIT",
        "LITER",
        name="material_unit",
        schema="location",
        create_type=False,
    )

    op.add_column(
        "disposal_records",
        sa.Column(
            "source_origin",
            source_origin_enum,
            nullable=False,
            server_default=sa.text("'WEB_ANONYMOUS'"),
        ),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column(
            "created_by_manager_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column("validated_at", sa.DateTime(timezone=True), nullable=True),
        schema="registry",
    )

    op.create_table(
        "disposal_claim_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("claim_token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "consumed_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("disposal_record_id", name="uq_registry_claim_token_disposal"),
        schema="registry",
    )

    op.create_table(
        "disposal_validations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "point_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.collection_points.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "validator_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("conference_mode", conference_mode_enum, nullable=False),
        sa.Column("declared_quantity", sa.Numeric(12, 2), nullable=False),
        sa.Column("received_quantity", sa.Numeric(12, 2), nullable=False),
        sa.Column("unit", material_unit_enum, nullable=False),
        sa.Column("administrative_note", sa.String(length=500), nullable=True),
        sa.Column("reason", sa.String(length=500), nullable=True),
        sa.Column("source_origin_snapshot", source_origin_enum, nullable=False),
        sa.Column(
            "validated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "received_quantity >= 0",
            name="ck_registry_validation_received_non_negative",
        ),
        schema="registry",
    )
    op.create_index(
        "ix_registry_validations_disposal",
        "disposal_validations",
        ["disposal_record_id", "validated_at"],
        schema="registry",
    )
    op.create_index(
        "ix_registry_validations_point",
        "disposal_validations",
        ["point_id", "validated_at"],
        schema="registry",
    )

    op.create_table(
        "scoring_program_config",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("program_name", sa.String(length=140), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("policy_notes", sa.String(length=500), nullable=False),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("id = 1", name="ck_registry_scoring_config_singleton"),
        schema="registry",
    )

    op.create_table(
        "scoring_rules",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "material_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.materials.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "points_per_unit",
            sa.Numeric(10, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
        sa.Column(
            "is_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("rule_description", sa.String(length=240), nullable=True),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("points_per_unit >= 0", name="ck_registry_scoring_rule_non_negative"),
        sa.UniqueConstraint("material_id", name="uq_registry_scoring_rules_material"),
        schema="registry",
    )

    op.create_table(
        "citizen_points_ledger",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("entry_type", ledger_type_enum, nullable=False),
        sa.Column("points_delta", sa.Numeric(12, 2), nullable=False),
        sa.Column("idempotency_key", sa.String(length=160), nullable=False),
        sa.Column(
            "rule_snapshot_json",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column("reason", sa.String(length=300), nullable=False),
        sa.Column(
            "created_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("idempotency_key", name="uq_registry_points_ledger_idempotency"),
        schema="registry",
    )
    op.create_index(
        "ix_registry_points_ledger_user_created",
        "citizen_points_ledger",
        ["user_id", "created_at"],
        schema="registry",
    )
    op.create_index(
        "ix_registry_points_ledger_disposal",
        "citizen_points_ledger",
        ["disposal_record_id"],
        schema="registry",
    )

    op.execute(
        """
        INSERT INTO registry.scoring_program_config (id, program_name, is_active, policy_notes)
        VALUES (
            1,
            'Programa de Pontos EcoCircuito',
            false,
            'Programa inativo ate definicao e publicacao oficial das regras pelo administrador.'
        )
        ON CONFLICT (id) DO NOTHING
        """
    )

    op.execute(
        """
        INSERT INTO registry.scoring_rules (
            id, material_id, points_per_unit, is_enabled, rule_description
        )
        SELECT
            m.id,
            m.id,
            0.00,
            false,
            'Regra pendente de definição oficial pela administração.'
        FROM location.materials m
        ON CONFLICT (material_id) DO NOTHING
        """
    )


def downgrade() -> None:
    op.drop_index(
        "ix_registry_points_ledger_disposal",
        table_name="citizen_points_ledger",
        schema="registry",
    )
    op.drop_index(
        "ix_registry_points_ledger_user_created",
        table_name="citizen_points_ledger",
        schema="registry",
    )
    op.drop_table("citizen_points_ledger", schema="registry")
    op.drop_table("scoring_rules", schema="registry")
    op.drop_table("scoring_program_config", schema="registry")
    op.drop_index(
        "ix_registry_validations_point",
        table_name="disposal_validations",
        schema="registry",
    )
    op.drop_index(
        "ix_registry_validations_disposal",
        table_name="disposal_validations",
        schema="registry",
    )
    op.drop_table("disposal_validations", schema="registry")
    op.drop_table("disposal_claim_tokens", schema="registry")
    op.drop_column("disposal_records", "validated_at", schema="registry")
    op.drop_column("disposal_records", "expires_at", schema="registry")
    op.drop_column("disposal_records", "created_by_manager_id", schema="registry")
    op.drop_column("disposal_records", "source_origin", schema="registry")
    op.execute("DROP TYPE IF EXISTS registry.points_ledger_entry_type")
    op.execute("DROP TYPE IF EXISTS registry.conference_mode")
    op.execute("DROP TYPE IF EXISTS registry.disposal_source_origin")
