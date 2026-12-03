from __future__ import annotations

from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

from .entities import (
    PointSuggestionRecord,
    PublicSearchPoint,
    PublicSearchResult,
    SearchQueryCriteria,
    SuggestionApprovalAction,
    SuggestionStatus,
)


class SearchRepository(Protocol):
    """Porta de persistência/consulta espacial (PostGIS) e moderação de sugestões."""

    def search_verified_points(self, *, criteria: SearchQueryCriteria) -> PublicSearchResult: ...

    def get_verified_point_detail(
        self,
        *,
        point_id: UUID,
        ref_lat: float | None,
        ref_lon: float | None,
    ) -> PublicSearchPoint | None: ...

    def create_suggestion(
        self,
        *,
        suggestion_id: UUID,
        submitted_by_user_id: UUID | None,
        proposed_name: str,
        proposed_address: str,
        proposed_neighborhood: str,
        proposed_city: str,
        proposed_state: str,
        location_reference: str | None,
        latitude: float | None,
        longitude: float | None,
        notes: str | None,
        now: datetime,
    ) -> PointSuggestionRecord: ...

    def list_suggestions(
        self,
        *,
        status_filter: SuggestionStatus | None = None,
    ) -> list[PointSuggestionRecord]: ...

    def approve_suggestion(
        self,
        *,
        suggestion_id: UUID,
        action: SuggestionApprovalAction,
        existing_point_id: UUID | None,
        review_note: str | None,
        reviewer_user_id: UUID,
        now: datetime,
    ) -> PointSuggestionRecord: ...

    def reject_suggestion(
        self,
        *,
        suggestion_id: UUID,
        review_note: str,
        reviewer_user_id: UUID,
        now: datetime,
    ) -> PointSuggestionRecord: ...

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
