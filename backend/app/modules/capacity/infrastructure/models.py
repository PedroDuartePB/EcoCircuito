from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from geoalchemy2 import Geography
from sqlalchemy import (
    Boolean,
    CheckConstraint,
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
from app.modules.capacity.domain.entities import (
    CapacityAuditEntry,
    CapacityStatus,
    MaterialCategory,
    MaterialUnit,
    PointManagerLink,
    PointRequestStatus,
    PointRequestType,
    PublicationStatus,
    ReceivingCost,
)

PUBLICATION_STATUS_ENUM = PG_ENUM(
    PublicationStatus.DRAFT.value,
    PublicationStatus.VERIFIED.value,
    PublicationStatus.SUSPENDED.value,
    name="publication_status",
    schema="location",
    create_type=False,
)

RECEIVING_COST_ENUM = PG_ENUM(
    ReceivingCost.FREE.value,
    ReceivingCost.PAID.value,
    ReceivingCost.NOT_INFORMED.value,
    name="receiving_cost",
    schema="location",
    create_type=False,
)

CAPACITY_STATUS_ENUM = PG_ENUM(
    CapacityStatus.AVAILABLE.value,
    CapacityStatus.NEAR_LIMIT.value,
    CapacityStatus.FULL.value,
    CapacityStatus.NOT_INFORMED.value,
    name="capacity_status",
    schema="location",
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

POINT_REQUEST_TYPE_ENUM = PG_ENUM(
    PointRequestType.NEW_POINT.value,
    PointRequestType.LINK_EXISTING.value,
    PointRequestType.CAPACITY_LIMIT_CHANGE.value,
    name="point_request_type",
    schema="location",
    create_type=False,
)

POINT_REQUEST_STATUS_ENUM = PG_ENUM(
    PointRequestStatus.PENDING.value,
    PointRequestStatus.APPROVED.value,
    PointRequestStatus.REJECTED.value,
    name="point_request_status",
    schema="location",
    create_type=False,
)


class CollectionPointModel(Base):
    """Modelo ORM da tabela location.collection_points (Location DB lógico)."""

    __tablename__ = "collection_points"
    __table_args__ = (
        Index("ix_location_collection_points_pub_status", "publication_status"),
        Index("ix_location_collection_points_city_neighborhood", "city", "neighborhood"),
        Index(
            "ix_location_collection_points_geo_position_gist",
            "geo_position",
            postgresql_using="gist",
        ),
        {"schema": "location"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    address: Mapped[str] = mapped_column(String(280), nullable=False)
    neighborhood: Mapped[str] = mapped_column(String(120), nullable=False)
    city: Mapped[str] = mapped_column(String(120), nullable=False)
    state: Mapped[str] = mapped_column(String(60), nullable=False)
    geo_position: Mapped[Any | None] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False),
        nullable=True,
    )
    opening_hours: Mapped[str] = mapped_column(String(200), nullable=False)
    weekly_hours: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    receiving_cost: Mapped[str] = mapped_column(
        RECEIVING_COST_ENUM,
        nullable=False,
        server_default=text("'NOT_INFORMED'"),
    )
    receiving_cost_details: Mapped[str | None] = mapped_column(String(240), nullable=True)
    publication_status: Mapped[str] = mapped_column(
        PUBLICATION_STATUS_ENUM,
        nullable=False,
        server_default=text("'DRAFT'"),
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verified_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class PointManagerModel(Base):
    """Vínculo de ownership entre ponto de coleta e gestor em location.point_managers."""

    __tablename__ = "point_managers"
    __table_args__ = (
        Index("ix_location_point_managers_user_id", "user_id"),
        {"schema": "location"},
    )

    point_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.collection_points.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    assigned_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self) -> PointManagerLink:
        return PointManagerLink(
            point_id=self.point_id,
            user_id=self.user_id,
            assigned_by=self.assigned_by,
            created_at=self.created_at,
        )


class MaterialModel(Base):
    """Catálogo oficial de materiais em location.materials."""

    __tablename__ = "materials"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_location_materials_slug"),
        UniqueConstraint("name", name="uq_location_materials_name"),
        {"schema": "location"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    default_unit: Mapped[str] = mapped_column(MATERIAL_UNIT_ENUM, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self) -> MaterialCategory:
        return MaterialCategory(
            id=self.id,
            slug=self.slug,
            name=self.name,
            default_unit=MaterialUnit(self.default_unit),
        )


class PointCapacityModel(Base):
    """Capacidade operacional privada por ponto e categoria em location.point_capacities."""

    __tablename__ = "point_capacities"
    __table_args__ = (
        UniqueConstraint("point_id", "material_id", name="uq_point_capacities_point_material"),
        CheckConstraint("max_capacity > 0", name="max_capacity_positive"),
        CheckConstraint("current_volume >= 0", name="current_volume_non_negative"),
        CheckConstraint("version >= 1", name="version_positive"),
        Index("ix_location_point_capacities_point_id", "point_id"),
        {"schema": "location"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    point_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.collection_points.id", ondelete="CASCADE"),
        nullable=False,
    )
    material_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.materials.id", ondelete="RESTRICT"),
        nullable=False,
    )
    unit: Mapped[str] = mapped_column(MATERIAL_UNIT_ENUM, nullable=False)
    max_capacity: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    current_volume: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    status: Mapped[str] = mapped_column(CAPACITY_STATUS_ENUM, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    updated_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CapacityAuditModel(Base):
    """Trilha imutável de auditoria em location.capacity_audit."""

    __tablename__ = "capacity_audit"
    __table_args__ = (
        Index("ix_location_capacity_audit_point_created", "point_id", "created_at"),
        {"schema": "location"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    point_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.collection_points.id", ondelete="CASCADE"),
        nullable=False,
    )
    material_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.materials.id", ondelete="RESTRICT"),
        nullable=False,
    )
    actor_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    previous_unit: Mapped[str | None] = mapped_column(String(16), nullable=True)
    previous_max_capacity: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    previous_current_volume: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    previous_status: Mapped[str] = mapped_column(String(24), nullable=False)
    new_unit: Mapped[str] = mapped_column(String(16), nullable=False)
    new_max_capacity: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    new_current_volume: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    new_status: Mapped[str] = mapped_column(String(24), nullable=False)
    previous_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    new_version: Mapped[int] = mapped_column(Integer, nullable=False)
    is_exceptional: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    overcapacity_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    audit_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self, *, material_name: str) -> CapacityAuditEntry:
        return CapacityAuditEntry(
            id=self.id,
            point_id=self.point_id,
            material_id=self.material_id,
            material_name=material_name,
            actor_user_id=self.actor_user_id,
            actor_role=self.actor_role,
            previous_unit=self.previous_unit,
            previous_max_capacity=self.previous_max_capacity,
            previous_current_volume=self.previous_current_volume,
            previous_status=self.previous_status,
            new_unit=self.new_unit,
            new_max_capacity=self.new_max_capacity,
            new_current_volume=self.new_current_volume,
            new_status=self.new_status,
            previous_version=self.previous_version,
            new_version=self.new_version,
            is_exceptional=bool(self.is_exceptional),
            overcapacity_reason=self.overcapacity_reason,
            audit_note=self.audit_note,
            created_at=self.created_at,
        )


class OutboxEventModel(Base):
    """Outbox transacional em shared.outbox_events (ADR-008)."""

    __tablename__ = "outbox_events"
    __table_args__ = (
        Index("ix_shared_outbox_pending", "processed_at", "next_attempt_at"),
        {"schema": "shared"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    event_type: Mapped[str] = mapped_column(String(120), nullable=False)
    aggregate_type: Mapped[str] = mapped_column(String(80), nullable=False)
    aggregate_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    payload_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    next_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PointRequestModel(Base):
    """Solicitações de cadastro de novo ponto ou vínculo em location.point_requests."""

    __tablename__ = "point_requests"
    __table_args__ = (
        Index("ix_location_point_requests_requester_created", "requester_user_id", "created_at"),
        Index("ix_location_point_requests_status_created", "status", "created_at"),
        {"schema": "location"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    requester_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    request_type: Mapped[str] = mapped_column(POINT_REQUEST_TYPE_ENUM, nullable=False)
    status: Mapped[str] = mapped_column(
        POINT_REQUEST_STATUS_ENUM,
        nullable=False,
        server_default=text("'PENDING'"),
    )
    target_point_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.collection_points.id", ondelete="CASCADE"),
        nullable=True,
    )
    target_material_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.materials.id", ondelete="RESTRICT"),
        nullable=True,
    )
    proposed_max_capacity: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    proposed_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    proposed_address: Mapped[str | None] = mapped_column(String(280), nullable=True)
    proposed_neighborhood: Mapped[str | None] = mapped_column(String(120), nullable=True)
    proposed_city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    proposed_state: Mapped[str | None] = mapped_column(String(60), nullable=True)
    proposed_geo_position: Mapped[Any | None] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False),
        nullable=True,
    )
    proposed_opening_hours: Mapped[str | None] = mapped_column(String(200), nullable=True)
    proposed_receiving_cost: Mapped[str | None] = mapped_column(RECEIVING_COST_ENUM, nullable=True)
    proposed_receiving_cost_details: Mapped[str | None] = mapped_column(String(240), nullable=True)
    request_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    reviewed_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    review_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
