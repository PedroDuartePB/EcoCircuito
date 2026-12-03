from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy.orm import Session, sessionmaker

from app.modules.search.domain.entities import (
    PointSuggestionRecord,
    PublicSearchPoint,
    PublicSearchResult,
    SuggestionApprovalAction,
    SuggestionStatus,
    validate_search_query,
    validate_suggestion_inputs,
    validate_suggestion_rejection_note,
)
from app.modules.search.domain.errors import SearchPointNotFoundError
from app.modules.search.infrastructure.repositories import SqlAlchemySearchRepository
from app.shared.domain.auth import AuthenticatedUser, UserRole
from app.shared.domain.capacity import CapacityStatus


class SearchService:
    """Casos de uso públicos de busca geoespacial e moderação de sugestões."""

    def __init__(self, *, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def search_public_points(
        self,
        *,
        lat: float | None = None,
        lon: float | None = None,
        radius_km: float = 30.0,
        q: str | None = None,
        material_id: UUID | None = None,
        availability: CapacityStatus | None = None,
        only_available: bool = False,
        only_free: bool = False,
        page: int = 1,
        page_size: int = 20,
    ) -> PublicSearchResult:
        criteria = validate_search_query(
            lat=lat,
            lon=lon,
            radius_km=radius_km,
            query_text=q,
            material_id=material_id,
            availability=availability,
            only_available=only_available,
            only_free=only_free,
            page=page,
            page_size=page_size,
        )
        with self._session_factory() as db:
            repo = SqlAlchemySearchRepository(db)
            return repo.search_verified_points(criteria=criteria)

    def get_public_point_detail(
        self,
        *,
        point_id: UUID,
        ref_lat: float | None = None,
        ref_lon: float | None = None,
    ) -> PublicSearchPoint:
        with self._session_factory() as db:
            repo = SqlAlchemySearchRepository(db)
            detail = repo.get_verified_point_detail(
                point_id=point_id,
                ref_lat=ref_lat,
                ref_lon=ref_lon,
            )
            if detail is None:
                raise SearchPointNotFoundError()
            return detail

    def submit_public_suggestion(
        self,
        *,
        actor: AuthenticatedUser | None,
        name: str,
        address: str,
        neighborhood: str,
        city: str,
        state: str,
        location_reference: str | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
        notes: str | None = None,
    ) -> PointSuggestionRecord:
        (
            clean_name,
            clean_addr,
            clean_neigh,
            clean_city,
            clean_state,
            clean_ref,
            coords,
            clean_notes,
        ) = validate_suggestion_inputs(
            name=name,
            address=address,
            neighborhood=neighborhood,
            city=city,
            state=state,
            location_reference=location_reference,
            latitude=latitude,
            longitude=longitude,
            notes=notes,
        )
        now = datetime.now(UTC)
        suggestion_id = uuid4()
        lat_val = coords[0] if coords is not None else None
        lon_val = coords[1] if coords is not None else None

        with self._session_factory() as db:
            repo = SqlAlchemySearchRepository(db)
            created = repo.create_suggestion(
                suggestion_id=suggestion_id,
                submitted_by_user_id=actor.id if actor is not None else None,
                proposed_name=clean_name,
                proposed_address=clean_addr,
                proposed_neighborhood=clean_neigh,
                proposed_city=clean_city,
                proposed_state=clean_state,
                location_reference=clean_ref,
                latitude=lat_val,
                longitude=lon_val,
                notes=clean_notes,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointSuggestionSubmitted",
                aggregate_type="PointSuggestion",
                aggregate_id=created.id,
                payload_json={
                    "suggestion_id": str(created.id),
                    "proposed_city": created.proposed_city,
                    "authenticated_submitter": actor is not None,
                },
                occurred_at=now,
            )
            db.commit()
            return created

    def list_admin_suggestions(
        self,
        *,
        actor: AuthenticatedUser,
        status_filter: SuggestionStatus | None = None,
    ) -> list[PointSuggestionRecord]:
        if actor.role != UserRole.ADMIN:
            raise PermissionError("Operação restrita a administradores.")
        with self._session_factory() as db:
            repo = SqlAlchemySearchRepository(db)
            return repo.list_suggestions(status_filter=status_filter)

    def approve_admin_suggestion(
        self,
        *,
        actor: AuthenticatedUser,
        suggestion_id: UUID,
        action: SuggestionApprovalAction,
        existing_point_id: UUID | None = None,
        review_note: str | None = None,
    ) -> PointSuggestionRecord:
        if actor.role != UserRole.ADMIN:
            raise PermissionError("Operação restrita a administradores.")
        now = datetime.now(UTC)
        clean_note = (
            " ".join(review_note.strip().split())
            if review_note and review_note.strip()
            else None
        )

        with self._session_factory() as db:
            repo = SqlAlchemySearchRepository(db)
            approved = repo.approve_suggestion(
                suggestion_id=suggestion_id,
                action=action,
                existing_point_id=existing_point_id,
                review_note=clean_note,
                reviewer_user_id=actor.id,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointSuggestionApproved",
                aggregate_type="PointSuggestion",
                aggregate_id=approved.id,
                payload_json={
                    "suggestion_id": str(approved.id),
                    "action": action.value,
                    "linked_point_id": str(approved.linked_point_id)
                    if approved.linked_point_id
                    else None,
                },
                occurred_at=now,
            )
            db.commit()
            return approved

    def reject_admin_suggestion(
        self,
        *,
        actor: AuthenticatedUser,
        suggestion_id: UUID,
        review_note: str,
    ) -> PointSuggestionRecord:
        if actor.role != UserRole.ADMIN:
            raise PermissionError("Operação restrita a administradores.")
        clean_note = validate_suggestion_rejection_note(review_note)
        now = datetime.now(UTC)

        with self._session_factory() as db:
            repo = SqlAlchemySearchRepository(db)
            rejected = repo.reject_suggestion(
                suggestion_id=suggestion_id,
                review_note=clean_note,
                reviewer_user_id=actor.id,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointSuggestionRejected",
                aggregate_type="PointSuggestion",
                aggregate_id=rejected.id,
                payload_json={"suggestion_id": str(rejected.id)},
                occurred_at=now,
            )
            db.commit()
            return rejected
