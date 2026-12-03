from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.modules.capacity.application.use_cases import (
    AdminPointOverview,
    DirectoryPointItem,
    ManagerCapacityItem,
    ManagerPointCapacityDetails,
    ManagerPointSummary,
    PointRequestOverview,
    PublicPointAvailability,
)
from app.modules.capacity.domain.entities import (
    CapacityAuditEntry,
    CapacityStatus,
    CollectionPoint,
    MaterialCategory,
    MaterialUnit,
    PointRequestStatus,
    PointRequestType,
    PublicationStatus,
    ReceivingCost,
)
from app.shared.domain.auth import UserSummary
from app.shared.domain.opening_hours import DayOpeningMode


class StrictCapacityRequest(BaseModel):
    """Base de DTOs de entrada de capacidade rejeitando mass assignment (extra='forbid')."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class UpdateCapacityRequest(StrictCapacityRequest):
    material_id: UUID
    unit: MaterialUnit
    max_capacity: Decimal
    current_volume: Decimal
    expected_version: int | None = Field(default=None, ge=0)
    confirm_overcapacity: bool = False
    overcapacity_reason: str | None = Field(default=None, max_length=500)


class AdminCreatePointRequest(StrictCapacityRequest):
    name: str = Field(min_length=2, max_length=160)
    address: str = Field(min_length=4, max_length=280)
    neighborhood: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=60)
    latitude: float | None = Field(default=None)
    longitude: float | None = Field(default=None)
    opening_hours: str = Field(min_length=2, max_length=200)
    receiving_cost: ReceivingCost = ReceivingCost.NOT_INFORMED
    receiving_cost_details: str | None = Field(default=None, max_length=240)


class AdminVerificationRequest(StrictCapacityRequest):
    publication_status: PublicationStatus


class AdminAssignManagerRequest(StrictCapacityRequest):
    user_id: UUID


class MaterialResponse(BaseModel):
    id: UUID
    slug: str
    name: str
    default_unit: MaterialUnit

    @classmethod
    def from_domain(cls, mat: MaterialCategory) -> MaterialResponse:
        return cls(
            id=mat.id,
            slug=mat.slug,
            name=mat.name,
            default_unit=mat.default_unit,
        )


class PublicMaterialAvailabilityResponse(BaseModel):
    material_id: UUID
    material_name: str
    status: CapacityStatus


class PublicPointAvailabilityResponse(BaseModel):
    """Contrato público estritamente categórico (zero volumes brutos, percentuais ou gestores)."""

    id: UUID
    name: str
    neighborhood: str
    city: str
    state: str
    opening_hours: str
    weekly_hours: dict[str, Any] | None = None
    receiving_cost: ReceivingCost
    verified: bool
    capacity_status: CapacityStatus
    capacity_by_material: list[PublicMaterialAvailabilityResponse]
    updated_at: datetime

    @classmethod
    def from_domain(cls, item: PublicPointAvailability) -> PublicPointAvailabilityResponse:
        return cls(
            id=item.point.id,
            name=item.point.name,
            neighborhood=item.point.neighborhood,
            city=item.point.city,
            state=item.point.state,
            opening_hours=item.point.opening_hours,
            weekly_hours=item.point.weekly_hours,
            receiving_cost=item.point.receiving_cost,
            verified=item.point.publication_status == PublicationStatus.VERIFIED,
            capacity_status=item.capacity_status,
            capacity_by_material=[
                PublicMaterialAvailabilityResponse(
                    material_id=m.material_id,
                    material_name=m.material_name,
                    status=m.status,
                )
                for m in item.capacity_by_material
            ],
            updated_at=item.updated_at,
        )


class ManagerPointSummaryResponse(BaseModel):
    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    opening_hours: str
    weekly_hours: dict[str, Any] | None = None
    receiving_cost: ReceivingCost
    publication_status: PublicationStatus
    capacity_status: CapacityStatus
    configured_materials_count: int
    has_overcapacity: bool = False
    updated_at: datetime

    @classmethod
    def from_domain(cls, item: ManagerPointSummary) -> ManagerPointSummaryResponse:
        return cls(
            id=item.point.id,
            name=item.point.name,
            address=item.point.address,
            neighborhood=item.point.neighborhood,
            city=item.point.city,
            state=item.point.state,
            opening_hours=item.point.opening_hours,
            weekly_hours=item.point.weekly_hours,
            receiving_cost=item.point.receiving_cost,
            publication_status=item.point.publication_status,
            capacity_status=item.capacity_status,
            configured_materials_count=item.configured_materials_count,
            has_overcapacity=item.has_overcapacity,
            updated_at=item.point.updated_at,
        )


class ManagerMaterialCapacityResponse(BaseModel):
    point_id: UUID
    material_id: UUID
    material_name: str
    unit: MaterialUnit
    max_capacity: float
    current_volume: float
    occupancy_percentage: float
    is_overcapacity: bool
    excess_volume: float
    status: CapacityStatus
    version: int
    updated_by: UUID | None
    updated_at: datetime

    @classmethod
    def from_domain(cls, item: ManagerCapacityItem) -> ManagerMaterialCapacityResponse:
        rec = item.record
        return cls(
            point_id=rec.point_id,
            material_id=rec.material_id,
            material_name=rec.material_name,
            unit=rec.unit,
            max_capacity=float(rec.max_capacity),
            current_volume=float(rec.current_volume),
            occupancy_percentage=float(item.occupancy_percentage),
            is_overcapacity=item.is_overcapacity,
            excess_volume=float(item.excess_volume),
            status=rec.status,
            version=rec.version,
            updated_by=rec.updated_by,
            updated_at=rec.updated_at,
        )


class CapacityAuditResponse(BaseModel):
    id: UUID
    material_id: UUID
    material_name: str
    actor_user_id: UUID | None
    actor_role: str
    previous_status: str
    new_status: str
    previous_version: int | None
    new_version: int
    new_unit: str
    new_max_capacity: float
    new_current_volume: float
    is_exceptional: bool
    overcapacity_reason: str | None
    audit_note: str | None = None
    created_at: datetime

    @classmethod
    def from_domain(cls, entry: CapacityAuditEntry) -> CapacityAuditResponse:
        return cls(
            id=entry.id,
            material_id=entry.material_id,
            material_name=entry.material_name,
            actor_user_id=entry.actor_user_id,
            actor_role=entry.actor_role,
            previous_status=entry.previous_status,
            new_status=entry.new_status,
            previous_version=entry.previous_version,
            new_version=entry.new_version,
            new_unit=entry.new_unit,
            new_max_capacity=float(entry.new_max_capacity),
            new_current_volume=float(entry.new_current_volume),
            is_exceptional=entry.is_exceptional,
            overcapacity_reason=entry.overcapacity_reason,
            audit_note=entry.audit_note,
            created_at=entry.created_at,
        )


class ManagerPointCapacityDetailsResponse(BaseModel):
    point: ManagerPointSummaryResponse
    capacities: list[ManagerMaterialCapacityResponse]
    available_materials: list[MaterialResponse]
    recent_audits: list[CapacityAuditResponse]

    @classmethod
    def from_domain(
        cls, details: ManagerPointCapacityDetails
    ) -> ManagerPointCapacityDetailsResponse:
        return cls(
            point=ManagerPointSummaryResponse.from_domain(
                ManagerPointSummary(
                    point=details.point,
                    capacity_status=details.capacity_status,
                    configured_materials_count=len(details.capacities),
                )
            ),
            capacities=[
                ManagerMaterialCapacityResponse.from_domain(c) for c in details.capacities
            ],
            available_materials=[
                MaterialResponse.from_domain(m) for m in details.available_materials
            ],
            recent_audits=[
                CapacityAuditResponse.from_domain(a) for a in details.recent_audits
            ],
        )


class AssignedManagerResponse(BaseModel):
    id: UUID
    email: str
    display_name: str | None
    active: bool

    @classmethod
    def from_summary(cls, user: UserSummary) -> AssignedManagerResponse:
        return cls(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            active=user.active,
        )


class AdminPointResponse(BaseModel):
    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    latitude: float | None
    longitude: float | None
    opening_hours: str
    weekly_hours: dict[str, Any] | None = None
    receiving_cost: ReceivingCost
    receiving_cost_details: str | None
    publication_status: PublicationStatus
    capacity_status: CapacityStatus
    configured_materials_count: int
    managers: list[AssignedManagerResponse]
    verified_at: datetime | None
    updated_at: datetime

    @classmethod
    def from_point(
        cls,
        point: CollectionPoint,
        *,
        capacity_status: CapacityStatus = CapacityStatus.NOT_INFORMED,
        configured_materials_count: int = 0,
        managers: list[UserSummary] | None = None,
    ) -> AdminPointResponse:
        return cls(
            id=point.id,
            name=point.name,
            address=point.address,
            neighborhood=point.neighborhood,
            city=point.city,
            state=point.state,
            latitude=point.latitude,
            longitude=point.longitude,
            opening_hours=point.opening_hours,
            weekly_hours=point.weekly_hours,
            receiving_cost=point.receiving_cost,
            receiving_cost_details=point.receiving_cost_details,
            publication_status=point.publication_status,
            capacity_status=capacity_status,
            configured_materials_count=configured_materials_count,
            managers=[AssignedManagerResponse.from_summary(m) for m in (managers or [])],
            verified_at=point.verified_at,
            updated_at=point.updated_at,
        )

    @classmethod
    def from_overview(cls, overview: AdminPointOverview) -> AdminPointResponse:
        return cls.from_point(
            overview.point,
            capacity_status=overview.capacity_status,
            configured_materials_count=overview.configured_materials_count,
            managers=overview.managers,
        )


class ManagerNewPointRequestPayload(StrictCapacityRequest):
    name: str = Field(min_length=2, max_length=160)
    address: str = Field(min_length=4, max_length=280)
    neighborhood: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=60)
    latitude: float | None = Field(default=None)
    longitude: float | None = Field(default=None)
    opening_hours: str = Field(min_length=2, max_length=200)
    receiving_cost: ReceivingCost = ReceivingCost.NOT_INFORMED
    receiving_cost_details: str | None = Field(default=None, max_length=240)
    request_notes: str | None = Field(default=None, max_length=500)


class ManagerLinkExistingRequestPayload(StrictCapacityRequest):
    point_id: UUID
    request_notes: str | None = Field(default=None, max_length=500)


class ManagerCapacityLimitRequestPayload(StrictCapacityRequest):
    point_id: UUID
    material_id: UUID
    proposed_max_capacity: Decimal
    request_notes: str = Field(min_length=10, max_length=500)


class AdminUpdateMaxCapacityPayload(StrictCapacityRequest):
    material_id: UUID
    new_max_capacity: Decimal
    expected_version: int = Field(ge=1)
    reason: str = Field(min_length=10, max_length=500)


class AdminUpdatePointLocationPayload(StrictCapacityRequest):
    latitude: float | None = Field(default=None)
    longitude: float | None = Field(default=None)
    confirm_location: bool = Field(default=False)


class TimeIntervalPayload(StrictCapacityRequest):
    start: str = Field(min_length=5, max_length=5)
    end: str = Field(min_length=5, max_length=5)


class DayOpeningSchedulePayload(StrictCapacityRequest):
    mode: DayOpeningMode
    intervals: list[TimeIntervalPayload] = Field(default_factory=list, max_length=2)


class WeeklyOpeningHoursPayload(StrictCapacityRequest):
    monday: DayOpeningSchedulePayload
    tuesday: DayOpeningSchedulePayload
    wednesday: DayOpeningSchedulePayload
    thursday: DayOpeningSchedulePayload
    friday: DayOpeningSchedulePayload
    saturday: DayOpeningSchedulePayload
    sunday: DayOpeningSchedulePayload


class AdminUpdatePointOpeningHoursPayload(StrictCapacityRequest):
    weekly_hours: WeeklyOpeningHoursPayload
    expected_updated_at: datetime | None = None


class AdminUpdatePointInfoPayload(StrictCapacityRequest):
    name: str = Field(min_length=2, max_length=160)
    address: str = Field(min_length=4, max_length=280)
    neighborhood: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=60)
    receiving_cost: ReceivingCost
    receiving_cost_details: str | None = Field(default=None, max_length=240)
    confirm_location_consistency: bool = False
    expected_updated_at: datetime | None = None


class AdminApproveRequestPayload(StrictCapacityRequest):
    review_note: str | None = Field(default=None, max_length=500)


class AdminRejectRequestPayload(StrictCapacityRequest):
    review_note: str = Field(min_length=4, max_length=500)


class ManagerDirectoryPointResponse(BaseModel):
    """Identificação segura para solicitação de vínculo sem expor volumes ou gestores."""

    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    opening_hours: str
    publication_status: PublicationStatus
    already_assigned: bool
    has_pending_request: bool

    @classmethod
    def from_domain(cls, item: DirectoryPointItem) -> ManagerDirectoryPointResponse:
        return cls(
            id=item.point.id,
            name=item.point.name,
            address=item.point.address,
            neighborhood=item.point.neighborhood,
            city=item.point.city,
            state=item.point.state,
            opening_hours=item.point.opening_hours,
            publication_status=item.point.publication_status,
            already_assigned=item.already_assigned,
            has_pending_request=item.has_pending_request,
        )


class TargetPointSummaryResponse(BaseModel):
    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    publication_status: PublicationStatus

    @classmethod
    def from_point(cls, point: CollectionPoint) -> TargetPointSummaryResponse:
        return cls(
            id=point.id,
            name=point.name,
            address=point.address,
            neighborhood=point.neighborhood,
            city=point.city,
            state=point.state,
            publication_status=point.publication_status,
        )


class ManagerPointRequestResponse(BaseModel):
    id: UUID
    request_type: PointRequestType
    status: PointRequestStatus
    target_point_id: UUID | None
    target_point: TargetPointSummaryResponse | None
    target_material_id: UUID | None = None
    target_material_name: str | None = None
    proposed_max_capacity: float | None = None
    proposed_name: str | None
    proposed_address: str | None
    proposed_neighborhood: str | None
    proposed_city: str | None
    proposed_state: str | None
    proposed_latitude: float | None
    proposed_longitude: float | None
    proposed_opening_hours: str | None
    proposed_receiving_cost: ReceivingCost | None
    proposed_receiving_cost_details: str | None
    request_notes: str | None
    review_note: str | None
    created_at: datetime
    reviewed_at: datetime | None

    @classmethod
    def from_overview(cls, overview: PointRequestOverview) -> ManagerPointRequestResponse:
        req = overview.request
        return cls(
            id=req.id,
            request_type=req.request_type,
            status=req.status,
            target_point_id=req.target_point_id,
            target_point=(
                TargetPointSummaryResponse.from_point(overview.target_point)
                if overview.target_point is not None
                else None
            ),
            target_material_id=req.target_material_id,
            target_material_name=(
                overview.target_material.name if overview.target_material is not None else None
            ),
            proposed_max_capacity=(
                float(req.proposed_max_capacity) if req.proposed_max_capacity is not None else None
            ),
            proposed_name=req.proposed_name,
            proposed_address=req.proposed_address,
            proposed_neighborhood=req.proposed_neighborhood,
            proposed_city=req.proposed_city,
            proposed_state=req.proposed_state,
            proposed_latitude=req.proposed_latitude,
            proposed_longitude=req.proposed_longitude,
            proposed_opening_hours=req.proposed_opening_hours,
            proposed_receiving_cost=req.proposed_receiving_cost,
            proposed_receiving_cost_details=req.proposed_receiving_cost_details,
            request_notes=req.request_notes,
            review_note=req.review_note,
            created_at=req.created_at,
            reviewed_at=req.reviewed_at,
        )


class AdminPointRequestResponse(ManagerPointRequestResponse):
    requester: AssignedManagerResponse | None
    reviewer: AssignedManagerResponse | None

    @classmethod
    def from_overview(cls, overview: PointRequestOverview) -> AdminPointRequestResponse:
        req = overview.request
        return cls(
            id=req.id,
            request_type=req.request_type,
            status=req.status,
            target_point_id=req.target_point_id,
            target_point=(
                TargetPointSummaryResponse.from_point(overview.target_point)
                if overview.target_point is not None
                else None
            ),
            target_material_id=req.target_material_id,
            target_material_name=(
                overview.target_material.name if overview.target_material is not None else None
            ),
            proposed_max_capacity=(
                float(req.proposed_max_capacity) if req.proposed_max_capacity is not None else None
            ),
            proposed_name=req.proposed_name,
            proposed_address=req.proposed_address,
            proposed_neighborhood=req.proposed_neighborhood,
            proposed_city=req.proposed_city,
            proposed_state=req.proposed_state,
            proposed_latitude=req.proposed_latitude,
            proposed_longitude=req.proposed_longitude,
            proposed_opening_hours=req.proposed_opening_hours,
            proposed_receiving_cost=req.proposed_receiving_cost,
            proposed_receiving_cost_details=req.proposed_receiving_cost_details,
            request_notes=req.request_notes,
            review_note=req.review_note,
            created_at=req.created_at,
            reviewed_at=req.reviewed_at,
            requester=(
                AssignedManagerResponse.from_summary(overview.requester)
                if overview.requester is not None
                else None
            ),
            reviewer=(
                AssignedManagerResponse.from_summary(overview.reviewer)
                if overview.reviewer is not None
                else None
            ),
        )
