from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Protocol
from uuid import UUID

from .entities import (
    CapacityAuditEntry,
    CapacityStatus,
    CollectionPoint,
    MaterialCategory,
    MaterialUnit,
    PointCapacityRecord,
    PointManagerLink,
    PointRequest,
    PointRequestStatus,
    PublicationStatus,
    ReceivingCost,
)


class CapacityRepository(Protocol):
    """Porta de persistência ACID do módulo capacity sobre schemas location e shared."""

    def list_materials(self) -> list[MaterialCategory]: ...

    def get_material_by_id(self, material_id: UUID) -> MaterialCategory | None: ...

    def create_point(
        self,
        *,
        point_id: UUID,
        name: str,
        address: str,
        neighborhood: str,
        city: str,
        state: str,
        latitude: float | None,
        longitude: float | None,
        opening_hours: str,
        receiving_cost: ReceivingCost,
        receiving_cost_details: str | None,
        publication_status: PublicationStatus,
        verified_at: datetime | None,
        verified_by: UUID | None,
        now: datetime,
    ) -> CollectionPoint: ...

    def get_point_by_id(self, point_id: UUID) -> CollectionPoint | None: ...

    def list_all_points(self) -> list[CollectionPoint]: ...

    def list_verified_points(self) -> list[CollectionPoint]: ...

    def list_points_for_manager(self, manager_user_id: UUID) -> list[CollectionPoint]: ...

    def list_points_by_ids(self, point_ids: list[UUID]) -> dict[UUID, CollectionPoint]: ...

    def search_points_directory(self, *, query: str | None = None) -> list[CollectionPoint]: ...

    def update_point_publication(
        self,
        *,
        point_id: UUID,
        publication_status: PublicationStatus,
        verified_at: datetime | None,
        verified_by: UUID | None,
        now: datetime,
    ) -> CollectionPoint | None: ...

    def update_point_location(
        self,
        *,
        point_id: UUID,
        latitude: float | None,
        longitude: float | None,
        now: datetime,
    ) -> CollectionPoint | None: ...

    def update_point_opening_hours(
        self,
        *,
        point_id: UUID,
        opening_hours: str,
        weekly_hours: dict[str, Any] | None,
        expected_updated_at: datetime | None,
        now: datetime,
    ) -> CollectionPoint | None: ...

    def update_point_info(
        self,
        *,
        point_id: UUID,
        name: str,
        address: str,
        neighborhood: str,
        city: str,
        state: str,
        receiving_cost: ReceivingCost,
        receiving_cost_details: str | None,
        expected_updated_at: datetime | None,
        now: datetime,
    ) -> CollectionPoint | None: ...

    def is_manager_assigned(self, *, point_id: UUID, user_id: UUID) -> bool: ...

    def assign_manager(
        self,
        *,
        point_id: UUID,
        user_id: UUID,
        assigned_by: UUID,
        now: datetime,
    ) -> PointManagerLink: ...

    def remove_manager(self, *, point_id: UUID, user_id: UUID) -> bool: ...

    def list_managers_for_points(self, point_ids: list[UUID]) -> dict[UUID, list[UUID]]: ...

    def list_capacities_for_point(self, point_id: UUID) -> list[PointCapacityRecord]: ...

    def list_capacities_for_points(
        self, point_ids: list[UUID]
    ) -> dict[UUID, list[PointCapacityRecord]]: ...

    def upsert_capacity_with_audit_and_outbox(
        self,
        *,
        point_id: UUID,
        material: MaterialCategory,
        unit: MaterialUnit,
        max_capacity: Decimal,
        current_volume: Decimal,
        new_status: CapacityStatus,
        expected_version: int | None,
        allow_max_capacity_change: bool,
        actor_user_id: UUID,
        actor_role: str,
        now: datetime,
        outbox_events: list[tuple[str, str, UUID, dict[str, Any]]],
    ) -> PointCapacityRecord: ...

    def update_max_capacity_admin(
        self,
        *,
        point_id: UUID,
        material: MaterialCategory,
        new_max_capacity: Decimal,
        expected_version: int,
        actor_user_id: UUID,
        audit_note: str,
        now: datetime,
    ) -> PointCapacityRecord: ...

    def create_capacity_limit_request(
        self,
        *,
        request_id: UUID,
        requester_user_id: UUID,
        target_point_id: UUID,
        target_material_id: UUID,
        proposed_max_capacity: Decimal,
        request_notes: str,
        now: datetime,
    ) -> PointRequest: ...

    def list_audit_for_point(
        self, point_id: UUID, *, limit: int = 20
    ) -> list[CapacityAuditEntry]: ...

    def append_outbox_event(
        self,
        *,
        event_id: UUID,
        event_type: str,
        aggregate_type: str,
        aggregate_id: UUID,
        payload_json: dict[str, Any],
        occurred_at: datetime,
    ) -> None: ...

    def create_new_point_request(
        self,
        *,
        request_id: UUID,
        requester_user_id: UUID,
        proposed_name: str,
        proposed_address: str,
        proposed_neighborhood: str,
        proposed_city: str,
        proposed_state: str,
        proposed_latitude: float | None,
        proposed_longitude: float | None,
        proposed_opening_hours: str,
        proposed_receiving_cost: ReceivingCost,
        proposed_receiving_cost_details: str | None,
        request_notes: str | None,
        now: datetime,
    ) -> PointRequest: ...

    def create_link_existing_request(
        self,
        *,
        request_id: UUID,
        requester_user_id: UUID,
        target_point_id: UUID,
        request_notes: str | None,
        now: datetime,
    ) -> PointRequest: ...

    def list_requests_for_requester(self, requester_user_id: UUID) -> list[PointRequest]: ...

    def list_all_requests(
        self, *, status_filter: PointRequestStatus | None = None
    ) -> list[PointRequest]: ...

    def get_request_by_id(
        self, request_id: UUID, *, for_update: bool = False
    ) -> PointRequest | None: ...

    def mark_request_decided(
        self,
        *,
        request_id: UUID,
        status: PointRequestStatus,
        target_point_id: UUID | None,
        reviewed_by_user_id: UUID,
        review_note: str | None,
        now: datetime,
    ) -> PointRequest: ...
