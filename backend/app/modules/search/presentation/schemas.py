from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.modules.search.domain.entities import (
    AcceptedMaterialAvailability,
    DuplicatePointMatch,
    PointSuggestionRecord,
    PublicSearchPoint,
    PublicSearchResult,
    SuggestionApprovalAction,
    SuggestionStatus,
)
from app.shared.domain.capacity import CapacityStatus, ReceivingCost


class StrictSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AcceptedMaterialResponse(BaseModel):
    material_id: UUID
    material_name: str
    slug: str
    availability: CapacityStatus

    @classmethod
    def from_domain(cls, item: AcceptedMaterialAvailability) -> AcceptedMaterialResponse:
        return cls(
            material_id=item.material_id,
            material_name=item.material_name,
            slug=item.slug,
            availability=item.availability,
        )


class SearchCenterResponse(BaseModel):
    latitude: float
    longitude: float
    label: str
    is_default_region: bool


class PublicSearchPointResponse(BaseModel):
    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    latitude: float | None
    longitude: float | None
    has_coordinates: bool
    distance_meters: float | None
    distance_km: float | None
    opening_hours: str
    weekly_hours: dict[str, Any] | None = None
    receiving_cost: ReceivingCost
    receiving_cost_details: str | None
    capacity_status: CapacityStatus
    accepted_materials: list[AcceptedMaterialResponse]
    verified: bool
    verified_at: datetime | None
    updated_at: datetime

    @classmethod
    def from_domain(cls, item: PublicSearchPoint) -> PublicSearchPointResponse:
        return cls(
            id=item.id,
            name=item.name,
            address=item.address,
            neighborhood=item.neighborhood,
            city=item.city,
            state=item.state,
            latitude=item.latitude,
            longitude=item.longitude,
            has_coordinates=item.has_coordinates,
            distance_meters=item.distance_meters,
            distance_km=item.distance_km,
            opening_hours=item.opening_hours,
            weekly_hours=item.weekly_hours,
            receiving_cost=item.receiving_cost,
            receiving_cost_details=item.receiving_cost_details,
            capacity_status=item.capacity_status,
            accepted_materials=[
                AcceptedMaterialResponse.from_domain(m) for m in item.accepted_materials
            ],
            verified=item.verified,
            verified_at=item.verified_at,
            updated_at=item.updated_at,
        )


class PublicSearchResultResponse(BaseModel):
    center: SearchCenterResponse
    radius_km: float
    total: int
    page: int
    page_size: int
    items: list[PublicSearchPointResponse]

    @classmethod
    def from_domain(cls, result: PublicSearchResult) -> PublicSearchResultResponse:
        return cls(
            center=SearchCenterResponse(
                latitude=result.criteria.center_lat,
                longitude=result.criteria.center_lon,
                label=result.criteria.center_label,
                is_default_region=result.criteria.is_default_region,
            ),
            radius_km=result.criteria.radius_km,
            total=result.total,
            page=result.criteria.page,
            page_size=result.criteria.page_size,
            items=[PublicSearchPointResponse.from_domain(i) for i in result.items],
        )


class PublicPointSuggestionPayload(StrictSearchRequest):
    name: str = Field(min_length=3, max_length=160)
    address: str = Field(min_length=5, max_length=280)
    neighborhood: str = Field(min_length=2, max_length=120)
    city: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=60)
    location_reference: str | None = Field(default=None, max_length=240)
    latitude: float | None = Field(default=None)
    longitude: float | None = Field(default=None)
    notes: str | None = Field(default=None, max_length=500)


class PublicSuggestionReceiptResponse(BaseModel):
    id: UUID
    status: SuggestionStatus
    proposed_name: str
    proposed_city: str
    proposed_state: str
    created_at: datetime
    message: str


class DuplicateMatchResponse(BaseModel):
    point_id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    publication_status: str
    distance_meters: float | None

    @classmethod
    def from_domain(cls, match: DuplicatePointMatch) -> DuplicateMatchResponse:
        return cls(
            point_id=match.point_id,
            name=match.name,
            address=match.address,
            neighborhood=match.neighborhood,
            city=match.city,
            state=match.state,
            publication_status=match.publication_status,
            distance_meters=match.distance_meters,
        )


class AdminPointSuggestionResponse(BaseModel):
    id: UUID
    submitted_by_user_id: UUID | None
    proposed_name: str
    proposed_address: str
    proposed_neighborhood: str
    proposed_city: str
    proposed_state: str
    location_reference: str | None
    latitude: float | None
    longitude: float | None
    notes: str | None
    status: SuggestionStatus
    linked_point_id: UUID | None
    linked_point_name: str | None
    admin_review_note: str | None
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    created_at: datetime
    potential_duplicates: list[DuplicateMatchResponse]

    @classmethod
    def from_domain(cls, record: PointSuggestionRecord) -> AdminPointSuggestionResponse:
        return cls(
            id=record.id,
            submitted_by_user_id=record.submitted_by_user_id,
            proposed_name=record.proposed_name,
            proposed_address=record.proposed_address,
            proposed_neighborhood=record.proposed_neighborhood,
            proposed_city=record.proposed_city,
            proposed_state=record.proposed_state,
            location_reference=record.location_reference,
            latitude=record.latitude,
            longitude=record.longitude,
            notes=record.notes,
            status=record.status,
            linked_point_id=record.linked_point_id,
            linked_point_name=record.linked_point_name,
            admin_review_note=record.admin_review_note,
            reviewed_by=record.reviewed_by,
            reviewed_at=record.reviewed_at,
            created_at=record.created_at,
            potential_duplicates=[
                DuplicateMatchResponse.from_domain(d) for d in record.potential_duplicates
            ],
        )


class AdminApproveSuggestionPayload(StrictSearchRequest):
    action: SuggestionApprovalAction = SuggestionApprovalAction.CREATE_DRAFT
    existing_point_id: UUID | None = None
    review_note: str | None = Field(default=None, max_length=500)


class AdminRejectSuggestionPayload(StrictSearchRequest):
    review_note: str = Field(min_length=4, max_length=500)
