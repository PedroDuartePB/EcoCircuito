from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from geoalchemy2 import Geography
from sqlalchemy import DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import ENUM as PG_ENUM
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.search.domain.entities import SuggestionStatus

SUGGESTION_STATUS_ENUM = PG_ENUM(
    SuggestionStatus.PENDING.value,
    SuggestionStatus.APPROVED.value,
    SuggestionStatus.REJECTED.value,
    name="suggestion_status",
    schema="location",
    create_type=False,
)


class PointSuggestionModel(Base):
    """Sugestões públicas enviadas por cidadãos ou visitantes (location.point_suggestions)."""

    __tablename__ = "point_suggestions"
    __table_args__ = (
        Index("ix_location_point_suggestions_status_created_at", "status", "created_at"),
        Index(
            "ix_location_point_suggestions_geo_position_gist",
            "geo_position",
            postgresql_using="gist",
        ),
        {"schema": "location"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    submitted_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    proposed_name: Mapped[str] = mapped_column(String(160), nullable=False)
    proposed_address: Mapped[str] = mapped_column(String(280), nullable=False)
    proposed_neighborhood: Mapped[str] = mapped_column(String(120), nullable=False)
    proposed_city: Mapped[str] = mapped_column(String(120), nullable=False)
    proposed_state: Mapped[str] = mapped_column(String(60), nullable=False)
    location_reference: Mapped[str | None] = mapped_column(String(240), nullable=True)
    geo_position: Mapped[Any | None] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(
        SUGGESTION_STATUS_ENUM,
        nullable=False,
        server_default=text("'PENDING'"),
    )
    linked_point_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("location.collection_points.id", ondelete="SET NULL"),
        nullable=True,
    )
    admin_review_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    reviewed_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("auth.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
