"""Migração 0011: múltiplos itens por protocolo, unidades sem peso obrigatório e limites diários.

Revision ID: 0011_p45_items_units_limits
Revises: 0010_p45_validation_claim
Create Date: 2026-12-04
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0011_p45_items_units_limits"
down_revision: str | Sequence[str] | None = "0010_p45_validation_claim"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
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
            "reference_timezone",
            sa.String(length=64),
            nullable=False,
            server_default=sa.text("'America/Recife'"),
        ),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column("reference_local_date", sa.Date(), nullable=True),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column(
            "items_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column(
            "is_exceptional_over_limit",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column("exceptional_limit_reason", sa.String(length=500), nullable=True),
        schema="registry",
    )
    op.add_column(
        "disposal_records",
        sa.Column(
            "points_eligible",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        schema="registry",
    )

    op.execute(
        """
        UPDATE registry.disposal_records
        SET reference_local_date = (created_at AT TIME ZONE 'America/Recife')::date
        WHERE reference_local_date IS NULL
        """
    )
    op.alter_column(
        "disposal_records",
        "reference_local_date",
        nullable=False,
        server_default=sa.text("(now() AT TIME ZONE 'America/Recife')::date"),
        schema="registry",
    )
    op.create_index(
        "ix_registry_disposal_local_date",
        "disposal_records",
        ["reference_local_date", "status"],
        schema="registry",
    )

    op.create_table(
        "disposal_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("line_order", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column(
            "material_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.materials.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("declared_item_count", sa.Integer(), nullable=True),
        sa.Column("declared_measurement_value", sa.Numeric(12, 2), nullable=True),
        sa.Column("declared_measurement_unit", material_unit_enum, nullable=True),
        sa.Column("received_item_count", sa.Integer(), nullable=True),
        sa.Column("received_measurement_value", sa.Numeric(12, 2), nullable=True),
        sa.Column("received_measurement_unit", material_unit_enum, nullable=True),
        sa.Column(
            "item_status",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column("validation_note", sa.String(length=300), nullable=True),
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
        sa.UniqueConstraint(
            "disposal_record_id",
            "material_id",
            name="uq_registry_disposal_items_record_mat",
        ),
        sa.CheckConstraint(
            "declared_item_count IS NULL OR declared_item_count >= 1",
            name="ck_registry_item_declared_count_positive",
        ),
        sa.CheckConstraint(
            "declared_measurement_value IS NULL OR declared_measurement_value > 0",
            name="ck_registry_item_declared_measure_positive",
        ),
        sa.CheckConstraint(
            "(declared_measurement_value IS NULL) = (declared_measurement_unit IS NULL)",
            name="ck_registry_item_declared_measure_unit_pair",
        ),
        sa.CheckConstraint(
            "declared_measurement_unit IS NULL OR declared_measurement_unit IN ('KG', 'LITER')",
            name="ck_registry_item_declared_measure_unit_valid",
        ),
        sa.CheckConstraint(
            "declared_item_count IS NOT NULL OR declared_measurement_value IS NOT NULL",
            name="ck_registry_item_declared_presence",
        ),
        sa.CheckConstraint(
            "received_item_count IS NULL OR received_item_count >= 0",
            name="ck_registry_item_received_count_non_negative",
        ),
        sa.CheckConstraint(
            "received_measurement_value IS NULL OR received_measurement_value >= 0",
            name="ck_registry_item_received_measure_non_negative",
        ),
        sa.CheckConstraint(
            "(received_measurement_value IS NULL) = (received_measurement_unit IS NULL)",
            name="ck_registry_item_received_measure_unit_pair",
        ),
        sa.CheckConstraint(
            "received_measurement_unit IS NULL OR received_measurement_unit IN ('KG', 'LITER')",
            name="ck_registry_item_received_measure_unit_valid",
        ),
        sa.CheckConstraint(
            "item_status IN ('PENDING', 'CONFIRMED', 'DIVERGENT', 'REJECTED', 'REVERSED')",
            name="ck_registry_item_status_valid",
        ),
        schema="registry",
    )
    op.create_index(
        "ix_registry_disposal_items_record",
        "disposal_items",
        ["disposal_record_id", "line_order"],
        schema="registry",
    )
    op.create_index(
        "ix_registry_disposal_items_material",
        "disposal_items",
        ["material_id"],
        schema="registry",
    )

    op.create_table(
        "disposal_validation_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "validation_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_validations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "disposal_item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_items.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "material_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("location.materials.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("declared_item_count", sa.Integer(), nullable=True),
        sa.Column("declared_measurement_value", sa.Numeric(12, 2), nullable=True),
        sa.Column("declared_measurement_unit", material_unit_enum, nullable=True),
        sa.Column("received_item_count", sa.Integer(), nullable=True),
        sa.Column("received_measurement_value", sa.Numeric(12, 2), nullable=True),
        sa.Column("received_measurement_unit", material_unit_enum, nullable=True),
        sa.Column("diverged", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("item_decision", sa.String(length=24), nullable=False),
        sa.Column("note", sa.String(length=300), nullable=True),
        schema="registry",
    )
    op.create_index(
        "ix_registry_val_items_validation",
        "disposal_validation_items",
        ["validation_id"],
        schema="registry",
    )

    op.create_table(
        "disposal_limit_policies",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column(
            "max_protocols_per_citizen_per_day",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
        sa.Column(
            "max_material_lines_per_protocol",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("5"),
        ),
        sa.Column(
            "max_unit_count_per_material",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("10"),
        ),
        sa.Column(
            "max_kg_per_material",
            sa.Numeric(10, 2),
            nullable=False,
            server_default=sa.text("10.00"),
        ),
        sa.Column(
            "max_liter_per_material",
            sa.Numeric(10, 2),
            nullable=False,
            server_default=sa.text("10.00"),
        ),
        sa.Column(
            "reference_timezone",
            sa.String(length=64),
            nullable=False,
            server_default=sa.text("'America/Recife'"),
        ),
        sa.Column(
            "anonymous_session_max_per_day",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("3"),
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
        sa.CheckConstraint("id = 1", name="ck_registry_limit_policy_singleton"),
        sa.CheckConstraint(
            "max_protocols_per_citizen_per_day BETWEEN 1 AND 100",
            name="ck_registry_limit_protocols_day",
        ),
        sa.CheckConstraint(
            "max_material_lines_per_protocol BETWEEN 1 AND 30",
            name="ck_registry_limit_lines_protocol",
        ),
        sa.CheckConstraint(
            "max_unit_count_per_material BETWEEN 1 AND 10000",
            name="ck_registry_limit_unit_count",
        ),
        sa.CheckConstraint(
            "max_kg_per_material > 0 AND max_kg_per_material <= 10000",
            name="ck_registry_limit_kg",
        ),
        sa.CheckConstraint(
            "max_liter_per_material > 0 AND max_liter_per_material <= 10000",
            name="ck_registry_limit_liter",
        ),
        sa.CheckConstraint(
            "anonymous_session_max_per_day BETWEEN 1 AND 100",
            name="ck_registry_limit_anon_day",
        ),
        schema="registry",
    )

    op.create_table(
        "citizen_daily_protocol_quotas",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("auth.users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("reference_local_date", sa.Date(), nullable=False),
        sa.Column("quota_kind", sa.String(length=24), nullable=False),
        sa.Column("slot_number", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column(
            "disposal_record_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint("slot_number >= 1", name="ck_registry_daily_quota_slot_pos"),
        sa.CheckConstraint(
            "quota_kind IN ('DIRECT_SUBMIT', 'SCORING_ELIGIBLE')",
            name="ck_registry_daily_quota_kind_valid",
        ),
        sa.UniqueConstraint(
            "user_id",
            "reference_local_date",
            "quota_kind",
            "slot_number",
            name="uq_registry_daily_quota_slot",
        ),
        sa.UniqueConstraint(
            "disposal_record_id",
            "quota_kind",
            name="uq_registry_daily_quota_disposal",
        ),
        schema="registry",
    )
    op.create_index(
        "ix_registry_daily_quota_user_date",
        "citizen_daily_protocol_quotas",
        ["user_id", "reference_local_date", "quota_kind"],
        schema="registry",
    )

    op.create_table(
        "anonymous_session_quotas",
        sa.Column("session_hash", sa.String(length=64), primary_key=True, nullable=False),
        sa.Column("reference_local_date", sa.Date(), primary_key=True, nullable=False),
        sa.Column(
            "submission_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "submission_count >= 1",
            name="ck_registry_anon_session_count_positive",
        ),
        schema="registry",
    )

    op.execute(
        """
        INSERT INTO registry.disposal_limit_policies (
            id,
            max_protocols_per_citizen_per_day,
            max_material_lines_per_protocol,
            max_unit_count_per_material,
            max_kg_per_material,
            max_liter_per_material,
            reference_timezone,
            anonymous_session_max_per_day,
            policy_notes
        ) VALUES (
            1,
            1,
            5,
            10,
            10.00,
            10.00,
            'America/Recife',
            3,
            'Limites iniciais MVP do EcoCircuito para prevencao de abuso operacional.'
        )
        ON CONFLICT (id) DO NOTHING
        """
    )

    # Backfill nao destrutivo dos protocolos legados existentes para registry.disposal_items
    op.execute(
        """
        INSERT INTO registry.disposal_items (
            id,
            disposal_record_id,
            line_order,
            material_id,
            declared_item_count,
            declared_measurement_value,
            declared_measurement_unit,
            received_item_count,
            received_measurement_value,
            received_measurement_unit,
            item_status,
            validation_note,
            created_at,
            updated_at
        )
        SELECT
            dr.id,
            dr.id,
            1,
            dr.material_id,
            CASE
                WHEN dr.unit = 'UNIT' THEN GREATEST(1, ROUND(dr.quantity)::integer)
                ELSE NULL
            END AS declared_item_count,
            CASE
                WHEN dr.unit IN ('KG', 'LITER') THEN dr.quantity
                ELSE NULL
            END AS declared_measurement_value,
            CASE
                WHEN dr.unit IN ('KG', 'LITER') THEN dr.unit
                ELSE NULL
            END AS declared_measurement_unit,
            CASE
                WHEN dr.status = 'VERIFIED_RECEIPT' AND dr.unit = 'UNIT' THEN
                    GREATEST(
                        0,
                        ROUND(COALESCE(latest_val.received_quantity, dr.quantity))::integer
                    )
                WHEN dr.status IN ('REJECTED') AND dr.unit = 'UNIT' THEN 0
                ELSE NULL
            END AS received_item_count,
            CASE
                WHEN dr.status = 'VERIFIED_RECEIPT' AND dr.unit IN ('KG', 'LITER')
                    AND COALESCE(latest_val.received_quantity, dr.quantity) > 0
                THEN COALESCE(latest_val.received_quantity, dr.quantity)
                ELSE NULL
            END AS received_measurement_value,
            CASE
                WHEN dr.status = 'VERIFIED_RECEIPT' AND dr.unit IN ('KG', 'LITER')
                    AND COALESCE(latest_val.received_quantity, dr.quantity) > 0
                THEN dr.unit
                ELSE NULL
            END AS received_measurement_unit,
            CASE
                WHEN dr.status = 'VERIFIED_RECEIPT' THEN
                    CASE
                        WHEN latest_val.received_quantity IS NOT NULL
                            AND latest_val.received_quantity <> dr.quantity
                        THEN 'DIVERGENT'
                        ELSE 'CONFIRMED'
                    END
                WHEN dr.status = 'REJECTED' THEN
                    CASE
                        WHEN latest_val.decision = 'REVERSAL_VOIDED' THEN 'REVERSED'
                        ELSE 'REJECTED'
                    END
                ELSE 'PENDING'
            END AS item_status,
            latest_val.reason,
            dr.created_at,
            dr.updated_at
        FROM registry.disposal_records dr
        LEFT JOIN LATERAL (
            SELECT dv.decision, dv.received_quantity, dv.reason
            FROM registry.disposal_validations dv
            WHERE dv.disposal_record_id = dr.id
            ORDER BY dv.validated_at DESC
            LIMIT 1
        ) latest_val ON true
        ON CONFLICT (disposal_record_id, material_id) DO NOTHING
        """
    )

    # Backfill nao destrutivo de slots historicos de criacao autenticada
    op.execute(
        """
        INSERT INTO registry.citizen_daily_protocol_quotas (
            id,
            user_id,
            reference_local_date,
            quota_kind,
            slot_number,
            disposal_record_id,
            created_at
        )
        SELECT
            dr.id,
            cdl.user_id,
            dr.reference_local_date,
            'DIRECT_SUBMIT',
            ROW_NUMBER() OVER (
                PARTITION BY cdl.user_id, dr.reference_local_date
                ORDER BY dr.created_at ASC, dr.id ASC
            ),
            dr.id,
            dr.created_at
        FROM registry.citizen_disposal_links cdl
        JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
        WHERE dr.source_origin = 'WEB_AUTHENTICATED'
        ON CONFLICT DO NOTHING
        """
    )

    # Backfill nao destrutivo de slots de pontuacao ja creditados anteriormente
    op.execute(
        """
        INSERT INTO registry.citizen_daily_protocol_quotas (
            id,
            user_id,
            reference_local_date,
            quota_kind,
            slot_number,
            disposal_record_id,
            created_at
        )
        SELECT DISTINCT ON (cpl.user_id, dr.reference_local_date)
            cpl.id,
            cpl.user_id,
            dr.reference_local_date,
            'SCORING_ELIGIBLE',
            1,
            dr.id,
            cpl.created_at
        FROM registry.citizen_points_ledger cpl
        JOIN registry.disposal_records dr ON dr.id = cpl.disposal_record_id
        WHERE cpl.entry_type = 'CREDIT_CONFIRMED_DISPOSAL'
          AND cpl.points_delta > 0
        ORDER BY cpl.user_id, dr.reference_local_date, cpl.created_at ASC
        ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    op.drop_table("anonymous_session_quotas", schema="registry")
    op.drop_index(
        "ix_registry_daily_quota_user_date",
        table_name="citizen_daily_protocol_quotas",
        schema="registry",
    )
    op.drop_table("citizen_daily_protocol_quotas", schema="registry")
    op.drop_table("disposal_limit_policies", schema="registry")
    op.drop_index(
        "ix_registry_val_items_validation",
        table_name="disposal_validation_items",
        schema="registry",
    )
    op.drop_table("disposal_validation_items", schema="registry")
    op.drop_index(
        "ix_registry_disposal_items_material",
        table_name="disposal_items",
        schema="registry",
    )
    op.drop_index(
        "ix_registry_disposal_items_record",
        table_name="disposal_items",
        schema="registry",
    )
    op.drop_table("disposal_items", schema="registry")
    op.drop_index(
        "ix_registry_disposal_local_date",
        table_name="disposal_records",
        schema="registry",
    )
    op.drop_column("disposal_records", "points_eligible", schema="registry")
    op.drop_column("disposal_records", "exceptional_limit_reason", schema="registry")
    op.drop_column("disposal_records", "is_exceptional_over_limit", schema="registry")
    op.drop_column("disposal_records", "items_count", schema="registry")
    op.drop_column("disposal_records", "reference_local_date", schema="registry")
    op.drop_column("disposal_records", "reference_timezone", schema="registry")
