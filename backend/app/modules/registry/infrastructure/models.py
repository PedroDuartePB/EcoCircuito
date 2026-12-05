from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ENUM as PG_ENUM
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.registry.domain.entities import (
    AnonymousDisposalRecord,
    ConferenceMode,
    DisposalLinkOrigin,
    DisposalSourceOrigin,
    DisposalStatus,
    DisposalValidationEntry,
    ItemValidationStatus,
    MaterialUnit,
    PointsLedgerEntryType,
    ValidationDecision,
)

DISPOSAL_STATUS_ENUM = PG_ENUM(
    DisposalStatus.REPORTED_UNVERIFIED.value,
    DisposalStatus.PENDING_VALIDATION.value,
    DisposalStatus.VERIFIED_RECEIPT.value,
    DisposalStatus.REJECTED.value,
    DisposalStatus.CANCELLED.value,
    DisposalStatus.EXPIRED.value,
    name="disposal_status",
    schema="registry",
    create_type=False,
)

DISPOSAL_LINK_ORIGIN_ENUM = PG_ENUM(
    DisposalLinkOrigin.AUTHENTICATED_SUBMIT.value,
    DisposalLinkOrigin.PROTOCOL_CLAIM.value,
    name="disposal_link_origin",
    schema="registry",
    create_type=False,
)

DISPOSAL_SOURCE_ORIGIN_ENUM = PG_ENUM(
    DisposalSourceOrigin.WEB_ANONYMOUS.value,
    DisposalSourceOrigin.WEB_AUTHENTICATED.value,
    DisposalSourceOrigin.MANAGER_IN_PERSON.value,
    name="disposal_source_origin",
    schema="registry",
    create_type=False,
)

CONFERENCE_MODE_ENUM = PG_ENUM(
    ConferenceMode.IN_PERSON_MANAGER.value,
    ConferenceMode.STAFF_ASSISTED_DECLARED.value,
    name="conference_mode",
    schema="registry",
    create_type=False,
)

POINTS_LEDGER_ENTRY_TYPE_ENUM = PG_ENUM(
    PointsLedgerEntryType.CREDIT_CONFIRMED_DISPOSAL.value,
    PointsLedgerEntryType.DEBIT_REVERSAL.value,
    name="points_ledger_entry_type",
    schema="registry",
    create_type=False,
)

MATERIAL_UNIT_ENUM = PG_ENUM(
    MaterialUnit.KG.value,
    MaterialUnit.UNIT.value,
    MaterialUnit.LITER.value,
    name="material_unit",
    schema="location",
    create_type=False,
)


class DisposalRecordModel(Base):
    """Registro anônimo de descarte em registry.disposal_records (sem PII)."""

    __tablename__ = "disposal_records"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_registry_disposal_quantity_positive"),
        UniqueConstraint("receipt_hash", name="uq_registry_disposal_receipt_hash"),
        Index("ix_registry_disposal_point_created", "point_id", "created_at"),
        Index("ix_registry_disposal_material_created", "material_id", "created_at"),
        Index("ix_registry_disposal_status_created", "status", "created_at"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    point_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    material_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    unit: Mapped[str] = mapped_column(MATERIAL_UNIT_ENUM, nullable=False)
    considered_reuse: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    acknowledged_data_safety_guidance: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    notes: Mapped[str | None] = mapped_column(String(280), nullable=True)
    receipt_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    receipt_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(
        DISPOSAL_STATUS_ENUM,
        nullable=False,
        server_default=text("'REPORTED_UNVERIFIED'"),
    )
    source_origin: Mapped[str] = mapped_column(
        DISPOSAL_SOURCE_ORIGIN_ENUM,
        nullable=False,
        server_default=text("'WEB_ANONYMOUS'"),
    )
    created_by_manager_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    validated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reference_timezone: Mapped[str] = mapped_column(
        String(64), nullable=False, server_default=text("'America/Recife'")
    )
    reference_local_date: Mapped[date] = mapped_column(
        Date, nullable=False, server_default=text("(now() AT TIME ZONE 'America/Recife')::date")
    )
    items_count: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
    is_exceptional_over_limit: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    exceptional_limit_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    points_eligible: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self) -> AnonymousDisposalRecord:
        return AnonymousDisposalRecord(
            id=self.id,
            point_id=self.point_id,
            material_id=self.material_id,
            quantity=Decimal(self.quantity),
            unit=MaterialUnit(self.unit),
            considered_reuse=bool(self.considered_reuse),
            acknowledged_data_safety_guidance=bool(self.acknowledged_data_safety_guidance),
            notes=self.notes,
            receipt_prefix=self.receipt_prefix,
            status=DisposalStatus(self.status),
            source_origin=DisposalSourceOrigin(self.source_origin),
            created_by_manager_id=self.created_by_manager_id,
            expires_at=self.expires_at,
            validated_at=self.validated_at,
            cancelled_at=self.cancelled_at,
            created_at=self.created_at,
            updated_at=self.updated_at,
            reference_timezone=self.reference_timezone,
            reference_local_date=self.reference_local_date,
            items_count=int(self.items_count),
            is_exceptional_over_limit=bool(self.is_exceptional_over_limit),
            exceptional_limit_reason=self.exceptional_limit_reason,
            points_eligible=bool(self.points_eligible),
        )


class DisposalItemModel(Base):
    """Linha individual de material dentro de um protocolo de descarte."""

    __tablename__ = "disposal_items"
    __table_args__ = (
        UniqueConstraint(
            "disposal_record_id",
            "material_id",
            name="uq_registry_disposal_items_record_mat",
        ),
        Index("ix_registry_disposal_items_record", "disposal_record_id", "line_order"),
        Index("ix_registry_disposal_items_material", "material_id"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    line_order: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
    material_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    declared_item_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    declared_measurement_value: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    declared_measurement_unit: Mapped[str | None] = mapped_column(
        MATERIAL_UNIT_ENUM, nullable=True
    )
    received_item_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    received_measurement_value: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    received_measurement_unit: Mapped[str | None] = mapped_column(
        MATERIAL_UNIT_ENUM, nullable=True
    )
    item_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default=text(f"'{ItemValidationStatus.PENDING.value}'")
    )
    validation_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DisposalValidationItemModel(Base):
    """Snapshot auditável por linha na conferência pelo gestor ou anulação."""

    __tablename__ = "disposal_validation_items"
    __table_args__ = (
        Index("ix_registry_val_items_validation", "validation_id"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    validation_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_validations.id", ondelete="CASCADE"),
        nullable=False,
    )
    disposal_item_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    material_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    declared_item_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    declared_measurement_value: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    declared_measurement_unit: Mapped[str | None] = mapped_column(
        MATERIAL_UNIT_ENUM, nullable=True
    )
    received_item_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    received_measurement_value: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    received_measurement_unit: Mapped[str | None] = mapped_column(
        MATERIAL_UNIT_ENUM, nullable=True
    )
    diverged: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    item_decision: Mapped[str] = mapped_column(String(24), nullable=False)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)


class DisposalLimitPolicyModel(Base):
    """Configuração singleton dos limites operacionais e cotas diárias."""

    __tablename__ = "disposal_limit_policies"
    __table_args__ = ({"schema": "registry"},)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    max_protocols_per_citizen_per_day: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
    max_material_lines_per_protocol: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("5")
    )
    max_unit_count_per_material: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("10")
    )
    max_kg_per_material: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, server_default=text("10.00")
    )
    max_liter_per_material: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, server_default=text("10.00")
    )
    reference_timezone: Mapped[str] = mapped_column(
        String(64), nullable=False, server_default=text("'America/Recife'")
    )
    anonymous_session_max_per_day: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("3")
    )
    policy_notes: Mapped[str] = mapped_column(String(500), nullable=False)
    updated_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CitizenDailyProtocolQuotaModel(Base):
    """Controle transacional único de cota diária por conta e data local de origem."""

    __tablename__ = "citizen_daily_protocol_quotas"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "reference_local_date",
            "quota_kind",
            "slot_number",
            name="uq_registry_daily_quota_slot",
        ),
        UniqueConstraint(
            "disposal_record_id",
            "quota_kind",
            name="uq_registry_daily_quota_disposal",
        ),
        Index(
            "ix_registry_daily_quota_user_date",
            "user_id",
            "reference_local_date",
            "quota_kind",
        ),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    reference_local_date: Mapped[date] = mapped_column(Date, nullable=False)
    quota_kind: Mapped[str] = mapped_column(String(24), nullable=False)
    slot_number: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AnonymousSessionQuotaModel(Base):
    """Contador proporcional de sessão anônima (hash HMAC, zero IP/PII)."""

    __tablename__ = "anonymous_session_quotas"
    __table_args__ = ({"schema": "registry"},)

    session_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    reference_local_date: Mapped[date] = mapped_column(Date, primary_key=True)
    submission_count: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CitizenDisposalLinkModel(Base):
    """Vínculo opt-in separado entre cidadão autenticado e registro anônimo."""

    __tablename__ = "citizen_disposal_links"
    __table_args__ = (
        UniqueConstraint("disposal_record_id", name="uq_registry_citizen_link_disposal"),
        Index("ix_registry_citizen_links_user_linked", "user_id", "linked_at"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="RESTRICT"),
        nullable=False,
    )
    link_origin: Mapped[str] = mapped_column(
        DISPOSAL_LINK_ORIGIN_ENUM,
        nullable=False,
        server_default=text("'AUTHENTICATED_SUBMIT'"),
    )
    linked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DisposalIdempotencyModel(Base):
    """Controle de idempotência para submissões de descarte."""

    __tablename__ = "disposal_idempotency"
    __table_args__ = (
        UniqueConstraint("idempotency_key", name="uq_registry_disposal_idempotency_key"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    idempotency_key: Mapped[str] = mapped_column(String(120), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DisposalClaimTokenModel(Base):
    """Verificador HMAC da credencial privada de uso único para reivindicação retroativa."""

    __tablename__ = "disposal_claim_tokens"
    __table_args__ = (
        UniqueConstraint("disposal_record_id", name="uq_registry_claim_token_disposal"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    claim_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consumed_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DisposalValidationModel(Base):
    """Registro auditável de conferência física pelo gestor autorizado."""

    __tablename__ = "disposal_validations"
    __table_args__ = (
        Index("ix_registry_validations_disposal", "disposal_record_id", "validated_at"),
        Index("ix_registry_validations_point", "point_id", "validated_at"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="CASCADE"),
        nullable=False,
    )
    point_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    validator_user_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)
    conference_mode: Mapped[str] = mapped_column(CONFERENCE_MODE_ENUM, nullable=False)
    declared_quantity: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    received_quantity: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    unit: Mapped[str] = mapped_column(MATERIAL_UNIT_ENUM, nullable=False)
    administrative_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source_origin_snapshot: Mapped[str] = mapped_column(DISPOSAL_SOURCE_ORIGIN_ENUM, nullable=False)
    validated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self) -> DisposalValidationEntry:
        return DisposalValidationEntry(
            id=self.id,
            disposal_record_id=self.disposal_record_id,
            point_id=self.point_id,
            validator_user_id=self.validator_user_id,
            decision=ValidationDecision(self.decision),
            conference_mode=ConferenceMode(self.conference_mode),
            declared_quantity=Decimal(self.declared_quantity),
            received_quantity=Decimal(self.received_quantity),
            unit=MaterialUnit(self.unit),
            administrative_note=self.administrative_note,
            reason=self.reason,
            source_origin_snapshot=DisposalSourceOrigin(self.source_origin_snapshot),
            validated_at=self.validated_at,
        )


class ScoringProgramConfigModel(Base):
    """Configuração singleton do programa de pontos."""

    __tablename__ = "scoring_program_config"
    __table_args__ = ({"schema": "registry"},)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    program_name: Mapped[str] = mapped_column(String(140), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    policy_notes: Mapped[str] = mapped_column(String(500), nullable=False)
    updated_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ScoringRuleModel(Base):
    """Regra configurável de pontuação por material."""

    __tablename__ = "scoring_rules"
    __table_args__ = (
        UniqueConstraint("material_id", name="uq_registry_scoring_rules_material"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    material_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    points_per_unit: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, server_default=text("0.00")
    )
    is_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    rule_description: Mapped[str | None] = mapped_column(String(240), nullable=True)
    updated_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CitizenPointsLedgerModel(Base):
    """Extrato auditável de créditos e estornos de pontos por cidadão."""

    __tablename__ = "citizen_points_ledger"
    __table_args__ = (
        UniqueConstraint("idempotency_key", name="uq_registry_points_ledger_idempotency"),
        Index("ix_registry_points_ledger_user_created", "user_id", "created_at"),
        Index("ix_registry_points_ledger_disposal", "disposal_record_id"),
        {"schema": "registry"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    disposal_record_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("registry.disposal_records.id", ondelete="RESTRICT"),
        nullable=False,
    )
    entry_type: Mapped[str] = mapped_column(POINTS_LEDGER_ENTRY_TYPE_ENUM, nullable=False)
    points_delta: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(160), nullable=False)
    rule_snapshot_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    reason: Mapped[str] = mapped_column(String(300), nullable=False)
    created_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
