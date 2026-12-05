from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from decimal import Decimal
from typing import Any, cast
from uuid import UUID, uuid4

from geoalchemy2 import Geometry
from sqlalchemy import CursorResult, delete, func, or_, select
from sqlalchemy import cast as sa_cast
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.capacity.domain.entities import (
    CapacityAuditEntry,
    CapacityStatus,
    CollectionPoint,
    MaterialCategory,
    MaterialUnit,
    PointCapacityRecord,
    PointManagerLink,
    PointRequest,
    PointRequestStatus,
    PointRequestType,
    PublicationStatus,
    ReceivingCost,
    compute_capacity_status,
    evaluate_capacity_update_rule,
    validate_capacity_values,
)
from app.modules.capacity.domain.errors import (
    CapacityConflictError,
    CapacityLimitExceededError,
    CollectionPointNotFoundError,
    DuplicateManagerAssignmentError,
    DuplicatePointRequestError,
    PointRequestNotFoundError,
)
from app.modules.capacity.infrastructure.models import (
    CapacityAuditModel,
    CollectionPointModel,
    MaterialModel,
    OutboxEventModel,
    PointCapacityModel,
    PointManagerModel,
    PointRequestModel,
)


def _collection_point_columns() -> tuple[Any, ...]:
    return (
        CollectionPointModel.id,
        CollectionPointModel.name,
        CollectionPointModel.address,
        CollectionPointModel.neighborhood,
        CollectionPointModel.city,
        CollectionPointModel.state,
        func.ST_Y(sa_cast(CollectionPointModel.geo_position, Geometry)).label("latitude"),
        func.ST_X(sa_cast(CollectionPointModel.geo_position, Geometry)).label("longitude"),
        CollectionPointModel.opening_hours,
        CollectionPointModel.weekly_hours,
        CollectionPointModel.receiving_cost,
        CollectionPointModel.receiving_cost_details,
        CollectionPointModel.publication_status,
        CollectionPointModel.verified_at,
        CollectionPointModel.verified_by,
        CollectionPointModel.created_at,
        CollectionPointModel.updated_at,
    )


def _row_to_collection_point(row: Any) -> CollectionPoint:
    return CollectionPoint(
        id=row.id,
        name=row.name,
        address=row.address,
        neighborhood=row.neighborhood,
        city=row.city,
        state=row.state,
        latitude=float(row.latitude) if row.latitude is not None else None,
        longitude=float(row.longitude) if row.longitude is not None else None,
        opening_hours=row.opening_hours,
        weekly_hours=row.weekly_hours,
        receiving_cost=ReceivingCost(row.receiving_cost),
        receiving_cost_details=row.receiving_cost_details,
        publication_status=PublicationStatus(row.publication_status),
        verified_at=row.verified_at,
        verified_by=row.verified_by,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _point_request_columns() -> tuple[Any, ...]:
    return (
        PointRequestModel.id,
        PointRequestModel.requester_user_id,
        PointRequestModel.request_type,
        PointRequestModel.status,
        PointRequestModel.target_point_id,
        PointRequestModel.target_material_id,
        PointRequestModel.proposed_max_capacity,
        PointRequestModel.proposed_name,
        PointRequestModel.proposed_address,
        PointRequestModel.proposed_neighborhood,
        PointRequestModel.proposed_city,
        PointRequestModel.proposed_state,
        func.ST_Y(sa_cast(PointRequestModel.proposed_geo_position, Geometry)).label(
            "proposed_latitude"
        ),
        func.ST_X(sa_cast(PointRequestModel.proposed_geo_position, Geometry)).label(
            "proposed_longitude"
        ),
        PointRequestModel.proposed_opening_hours,
        PointRequestModel.proposed_receiving_cost,
        PointRequestModel.proposed_receiving_cost_details,
        PointRequestModel.request_notes,
        PointRequestModel.reviewed_by_user_id,
        PointRequestModel.review_note,
        PointRequestModel.created_at,
        PointRequestModel.reviewed_at,
        PointRequestModel.updated_at,
    )


def _row_to_point_request(row: Any) -> PointRequest:
    return PointRequest(
        id=row.id,
        requester_user_id=row.requester_user_id,
        request_type=PointRequestType(row.request_type),
        status=PointRequestStatus(row.status),
        target_point_id=row.target_point_id,
        target_material_id=row.target_material_id,
        proposed_max_capacity=(
            Decimal(row.proposed_max_capacity)
            if row.proposed_max_capacity is not None
            else None
        ),
        proposed_name=row.proposed_name,
        proposed_address=row.proposed_address,
        proposed_neighborhood=row.proposed_neighborhood,
        proposed_city=row.proposed_city,
        proposed_state=row.proposed_state,
        proposed_latitude=(
            float(row.proposed_latitude) if row.proposed_latitude is not None else None
        ),
        proposed_longitude=(
            float(row.proposed_longitude) if row.proposed_longitude is not None else None
        ),
        proposed_opening_hours=row.proposed_opening_hours,
        proposed_receiving_cost=(
            ReceivingCost(row.proposed_receiving_cost)
            if row.proposed_receiving_cost is not None
            else None
        ),
        proposed_receiving_cost_details=row.proposed_receiving_cost_details,
        request_notes=row.request_notes,
        reviewed_by_user_id=row.reviewed_by_user_id,
        review_note=row.review_note,
        created_at=row.created_at,
        reviewed_at=row.reviewed_at,
        updated_at=row.updated_at,
    )


class SqlAlchemyCapacityRepository:
    """Repositório PostgreSQL/PostGIS para location.* e shared.outbox_events."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list_materials(self) -> list[MaterialCategory]:
        rows = self._session.execute(
            select(MaterialModel).order_by(MaterialModel.name.asc())
        ).scalars()
        return [row.to_domain() for row in rows]

    def get_material_by_id(self, material_id: UUID) -> MaterialCategory | None:
        row = self._session.execute(
            select(MaterialModel).where(MaterialModel.id == material_id)
        ).scalar_one_or_none()
        return row.to_domain() if row else None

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
    ) -> CollectionPoint:
        geo_expr: Any | None = None
        if latitude is not None and longitude is not None:
            geo_expr = func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326)

        model = CollectionPointModel(
            id=point_id,
            name=name,
            address=address,
            neighborhood=neighborhood,
            city=city,
            state=state,
            geo_position=geo_expr,
            opening_hours=opening_hours,
            receiving_cost=receiving_cost.value,
            receiving_cost_details=receiving_cost_details,
            publication_status=publication_status.value,
            verified_at=verified_at,
            verified_by=verified_by,
            created_at=now,
            updated_at=now,
        )
        self._session.add(model)
        self._session.flush()
        created = self.get_point_by_id(point_id)
        assert created is not None
        return created

    def get_point_by_id(self, point_id: UUID) -> CollectionPoint | None:
        stmt = select(*_collection_point_columns()).where(CollectionPointModel.id == point_id)
        row = self._session.execute(stmt).one_or_none()
        return _row_to_collection_point(row) if row else None

    def list_all_points(self) -> list[CollectionPoint]:
        stmt = select(*_collection_point_columns()).order_by(
            CollectionPointModel.created_at.desc(),
            CollectionPointModel.name.asc(),
        )
        rows = self._session.execute(stmt).all()
        return [_row_to_collection_point(r) for r in rows]

    def list_points_by_ids(self, point_ids: list[UUID]) -> dict[UUID, CollectionPoint]:
        if not point_ids:
            return {}
        stmt = select(*_collection_point_columns()).where(CollectionPointModel.id.in_(point_ids))
        rows = self._session.execute(stmt).all()
        return {row.id: _row_to_collection_point(row) for row in rows}

    def search_points_directory(self, *, query: str | None = None) -> list[CollectionPoint]:
        stmt = select(*_collection_point_columns()).where(
            CollectionPointModel.publication_status != PublicationStatus.SUSPENDED.value
        )
        if query and query.strip():
            term = f"%{query.strip()}%"
            stmt = stmt.where(
                or_(
                    CollectionPointModel.name.ilike(term),
                    CollectionPointModel.address.ilike(term),
                    CollectionPointModel.neighborhood.ilike(term),
                    CollectionPointModel.city.ilike(term),
                )
            )
        stmt = stmt.order_by(CollectionPointModel.name.asc()).limit(100)
        rows = self._session.execute(stmt).all()
        return [_row_to_collection_point(r) for r in rows]

    def list_verified_points(self) -> list[CollectionPoint]:
        stmt = (
            select(*_collection_point_columns())
            .where(CollectionPointModel.publication_status == PublicationStatus.VERIFIED.value)
            .order_by(CollectionPointModel.name.asc())
        )
        rows = self._session.execute(stmt).all()
        return [_row_to_collection_point(r) for r in rows]

    def list_points_for_manager(self, manager_user_id: UUID) -> list[CollectionPoint]:
        stmt = (
            select(*_collection_point_columns())
            .join(PointManagerModel, PointManagerModel.point_id == CollectionPointModel.id)
            .where(PointManagerModel.user_id == manager_user_id)
            .order_by(CollectionPointModel.name.asc())
        )
        rows = self._session.execute(stmt).all()
        return [_row_to_collection_point(r) for r in rows]

    def update_point_publication(
        self,
        *,
        point_id: UUID,
        publication_status: PublicationStatus,
        verified_at: datetime | None,
        verified_by: UUID | None,
        now: datetime,
    ) -> CollectionPoint | None:
        model = self._session.execute(
            select(CollectionPointModel)
            .where(CollectionPointModel.id == point_id)
            .with_for_update()
        ).scalar_one_or_none()
        if model is None:
            return None

        model.publication_status = publication_status.value
        model.verified_at = verified_at
        model.verified_by = verified_by
        model.updated_at = now
        self._session.flush()
        return self.get_point_by_id(point_id)

    def update_point_location(
        self,
        *,
        point_id: UUID,
        latitude: float | None,
        longitude: float | None,
        now: datetime,
    ) -> CollectionPoint | None:
        model = self._session.execute(
            select(CollectionPointModel)
            .where(CollectionPointModel.id == point_id)
            .with_for_update()
        ).scalar_one_or_none()
        if model is None:
            return None

        model.geo_position = (
            None
            if latitude is None or longitude is None
            else func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326)
        )
        model.updated_at = now
        self._session.flush()
        return self.get_point_by_id(point_id)

    def update_point_opening_hours(
        self,
        *,
        point_id: UUID,
        opening_hours: str,
        weekly_hours: dict[str, Any] | None,
        expected_updated_at: datetime | None,
        now: datetime,
    ) -> CollectionPoint | None:
        model = self._session.execute(
            select(CollectionPointModel)
            .where(CollectionPointModel.id == point_id)
            .with_for_update()
        ).scalar_one_or_none()
        if model is None:
            return None

        if expected_updated_at is not None and model.updated_at != expected_updated_at:
            raise CapacityConflictError(
                "Os dados deste ponto foram alterados por outro administrador. "
                "Recarregue o painel antes de salvar novamente."
            )

        model.opening_hours = opening_hours
        model.weekly_hours = weekly_hours
        model.updated_at = now
        self._session.flush()
        return self.get_point_by_id(point_id)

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
    ) -> CollectionPoint | None:
        model = self._session.execute(
            select(CollectionPointModel)
            .where(CollectionPointModel.id == point_id)
            .with_for_update()
        ).scalar_one_or_none()
        if model is None:
            return None

        if expected_updated_at is not None and model.updated_at != expected_updated_at:
            raise CapacityConflictError(
                "As informações deste ponto foram alteradas por outro administrador. "
                "Recarregue o painel antes de salvar novamente."
            )

        model.name = name
        model.address = address
        model.neighborhood = neighborhood
        model.city = city
        model.state = state
        model.receiving_cost = receiving_cost.value
        model.receiving_cost_details = receiving_cost_details
        model.updated_at = now
        self._session.flush()
        return self.get_point_by_id(point_id)

    def is_manager_assigned(self, *, point_id: UUID, user_id: UUID) -> bool:
        found = self._session.execute(
            select(PointManagerModel.point_id).where(
                PointManagerModel.point_id == point_id,
                PointManagerModel.user_id == user_id,
            )
        ).scalar_one_or_none()
        return found is not None

    def assign_manager(
        self,
        *,
        point_id: UUID,
        user_id: UUID,
        assigned_by: UUID,
        now: datetime,
    ) -> PointManagerLink:
        model = PointManagerModel(
            point_id=point_id,
            user_id=user_id,
            assigned_by=assigned_by,
            created_at=now,
        )
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            raise DuplicateManagerAssignmentError(
                "Este gestor já está atribuído a este ponto de coleta."
            ) from exc
        return model.to_domain()

    def remove_manager(self, *, point_id: UUID, user_id: UUID) -> bool:
        res = cast(
            CursorResult[Any],
            self._session.execute(
                delete(PointManagerModel).where(
                    PointManagerModel.point_id == point_id,
                    PointManagerModel.user_id == user_id,
                )
            ),
        )
        self._session.flush()
        return bool(res.rowcount and res.rowcount > 0)

    def list_managers_for_points(self, point_ids: list[UUID]) -> dict[UUID, list[UUID]]:
        result: dict[UUID, list[UUID]] = defaultdict(list)
        if not point_ids:
            return result
        rows = self._session.execute(
            select(PointManagerModel.point_id, PointManagerModel.user_id)
            .where(PointManagerModel.point_id.in_(point_ids))
            .order_by(PointManagerModel.created_at.asc())
        ).all()
        for row in rows:
            result[row.point_id].append(row.user_id)
        return result

    def list_capacities_for_point(self, point_id: UUID) -> list[PointCapacityRecord]:
        return self.list_capacities_for_points([point_id]).get(point_id, [])

    def list_capacities_for_points(
        self, point_ids: list[UUID]
    ) -> dict[UUID, list[PointCapacityRecord]]:
        grouped: dict[UUID, list[PointCapacityRecord]] = defaultdict(list)
        if not point_ids:
            return grouped

        stmt = (
            select(PointCapacityModel, MaterialModel.name.label("material_name"))
            .join(MaterialModel, MaterialModel.id == PointCapacityModel.material_id)
            .where(PointCapacityModel.point_id.in_(point_ids))
            .order_by(MaterialModel.name.asc())
        )
        for cap, material_name in self._session.execute(stmt).all():
            grouped[cap.point_id].append(
                PointCapacityRecord(
                    id=cap.id,
                    point_id=cap.point_id,
                    material_id=cap.material_id,
                    material_name=material_name,
                    unit=MaterialUnit(cap.unit),
                    max_capacity=Decimal(cap.max_capacity),
                    current_volume=Decimal(cap.current_volume),
                    status=CapacityStatus(cap.status),
                    version=cap.version,
                    updated_by=cap.updated_by,
                    updated_at=cap.updated_at,
                )
            )
        return grouped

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
    ) -> PointCapacityRecord:
        existing = self._session.execute(
            select(PointCapacityModel)
            .where(
                PointCapacityModel.point_id == point_id,
                PointCapacityModel.material_id == material.id,
            )
            .with_for_update()
        ).scalar_one_or_none()

        if existing is None:
            if expected_version not in (None, 0):
                raise CapacityConflictError(
                    "A capacidade foi alterada ou criada concorrentemente. "
                    "Atualize a tela e tente novamente."
                )
            previous_unit: str | None = None
            previous_max: Decimal | None = None
            previous_volume: Decimal | None = None
            previous_status = CapacityStatus.NOT_INFORMED.value
            previous_version: int | None = None
            new_version = 1
        else:
            if expected_version is None or existing.version != expected_version:
                raise CapacityConflictError(
                    "A capacidade foi atualizada por outra pessoa. "
                    "Atualize a tela e tente novamente."
                )
            previous_unit = existing.unit
            previous_max = Decimal(existing.max_capacity)
            previous_volume = Decimal(existing.current_volume)
            previous_status = existing.status
            previous_version = existing.version
            new_version = existing.version + 1

        # Regra rígida com trava FOR UPDATE ativa, antes de qualquer mutação
        decision = evaluate_capacity_update_rule(
            previous_volume=previous_volume,
            previous_max_capacity=previous_max,
            new_volume=current_volume,
            new_max_capacity=max_capacity,
            allow_max_capacity_change=allow_max_capacity_change,
        )

        if existing is None:
            model = PointCapacityModel(
                id=uuid4(),
                point_id=point_id,
                material_id=material.id,
                unit=unit.value,
                max_capacity=max_capacity,
                current_volume=current_volume,
                status=new_status.value,
                version=new_version,
                updated_by=actor_user_id,
                updated_at=now,
            )
            self._session.add(model)
            try:
                self._session.flush()
            except IntegrityError as exc:
                raise CapacityConflictError(
                    "A capacidade foi atualizada por outra pessoa. "
                    "Atualize a tela e tente novamente."
                ) from exc
        else:
            existing.unit = unit.value
            existing.max_capacity = max_capacity
            existing.current_volume = current_volume
            existing.status = new_status.value
            existing.version = new_version
            existing.updated_by = actor_user_id
            existing.updated_at = now
            model = existing
            self._session.flush()

        audit = CapacityAuditModel(
            id=uuid4(),
            point_id=point_id,
            material_id=material.id,
            actor_user_id=actor_user_id,
            actor_role=actor_role,
            previous_unit=previous_unit,
            previous_max_capacity=previous_max,
            previous_current_volume=previous_volume,
            previous_status=previous_status,
            new_unit=unit.value,
            new_max_capacity=max_capacity,
            new_current_volume=current_volume,
            new_status=new_status.value,
            previous_version=previous_version,
            new_version=new_version,
            is_exceptional=False,
            overcapacity_reason=None,
            audit_note=(
                "Redução corretiva de sobrecarga histórica."
                if decision.is_corrective_reduction
                else None
            ),
            created_at=now,
        )
        self._session.add(audit)

        for event_type, aggregate_type, aggregate_id, base_payload in outbox_events:
            enriched_payload = dict(base_payload)
            enriched_payload["previous_status"] = previous_status
            enriched_payload["version"] = new_version
            enriched_payload["is_overcapacity"] = decision.is_overcapacity
            enriched_payload["excess_volume"] = str(decision.excess_volume)
            if event_type == "CapacityFull" and previous_status == CapacityStatus.FULL.value:
                continue
            self._session.add(
                OutboxEventModel(
                    id=uuid4(),
                    event_type=event_type,
                    aggregate_type=aggregate_type,
                    aggregate_id=aggregate_id,
                    payload_json=enriched_payload,
                    occurred_at=now,
                )
            )

        self._session.flush()
        return PointCapacityRecord(
            id=model.id,
            point_id=model.point_id,
            material_id=model.material_id,
            material_name=material.name,
            unit=MaterialUnit(model.unit),
            max_capacity=Decimal(model.max_capacity),
            current_volume=Decimal(model.current_volume),
            status=CapacityStatus(model.status),
            version=model.version,
            updated_by=model.updated_by,
            updated_at=model.updated_at,
        )

    def list_audit_for_point(
        self, point_id: UUID, *, limit: int = 20
    ) -> list[CapacityAuditEntry]:
        stmt = (
            select(CapacityAuditModel, MaterialModel.name.label("material_name"))
            .join(MaterialModel, MaterialModel.id == CapacityAuditModel.material_id)
            .where(CapacityAuditModel.point_id == point_id)
            .order_by(CapacityAuditModel.created_at.desc())
            .limit(limit)
        )
        rows = self._session.execute(stmt).all()
        return [audit.to_domain(material_name=mat_name) for audit, mat_name in rows]

    def append_outbox_event(
        self,
        *,
        event_id: UUID,
        event_type: str,
        aggregate_type: str,
        aggregate_id: UUID,
        payload_json: dict[str, Any],
        occurred_at: datetime,
    ) -> None:
        self._session.add(
            OutboxEventModel(
                id=event_id,
                event_type=event_type,
                aggregate_type=aggregate_type,
                aggregate_id=aggregate_id,
                payload_json=payload_json,
                occurred_at=occurred_at,
            )
        )
        self._session.flush()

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
    ) -> PointRequest:
        geo_expr: Any | None = None
        if proposed_latitude is not None and proposed_longitude is not None:
            geo_expr = func.ST_SetSRID(
                func.ST_MakePoint(proposed_longitude, proposed_latitude), 4326
            )

        model = PointRequestModel(
            id=request_id,
            requester_user_id=requester_user_id,
            request_type=PointRequestType.NEW_POINT.value,
            status=PointRequestStatus.PENDING.value,
            target_point_id=None,
            proposed_name=proposed_name,
            proposed_address=proposed_address,
            proposed_neighborhood=proposed_neighborhood,
            proposed_city=proposed_city,
            proposed_state=proposed_state,
            proposed_geo_position=geo_expr,
            proposed_opening_hours=proposed_opening_hours,
            proposed_receiving_cost=proposed_receiving_cost.value,
            proposed_receiving_cost_details=proposed_receiving_cost_details,
            request_notes=request_notes,
            reviewed_by_user_id=None,
            review_note=None,
            created_at=now,
            reviewed_at=None,
            updated_at=now,
        )
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            raise DuplicatePointRequestError(
                "Você já possui uma solicitação pendente com este mesmo ponto e endereço."
            ) from exc
        created = self.get_request_by_id(request_id)
        assert created is not None
        return created

    def create_link_existing_request(
        self,
        *,
        request_id: UUID,
        requester_user_id: UUID,
        target_point_id: UUID,
        request_notes: str | None,
        now: datetime,
    ) -> PointRequest:
        model = PointRequestModel(
            id=request_id,
            requester_user_id=requester_user_id,
            request_type=PointRequestType.LINK_EXISTING.value,
            status=PointRequestStatus.PENDING.value,
            target_point_id=target_point_id,
            request_notes=request_notes,
            reviewed_by_user_id=None,
            review_note=None,
            created_at=now,
            reviewed_at=None,
            updated_at=now,
        )
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            raise DuplicatePointRequestError(
                "Você já possui uma solicitação de vínculo pendente para este ponto de coleta."
            ) from exc
        created = self.get_request_by_id(request_id)
        assert created is not None
        return created

    def list_requests_for_requester(self, requester_user_id: UUID) -> list[PointRequest]:
        stmt = (
            select(*_point_request_columns())
            .where(PointRequestModel.requester_user_id == requester_user_id)
            .order_by(PointRequestModel.created_at.desc())
        )
        rows = self._session.execute(stmt).all()
        return [_row_to_point_request(r) for r in rows]

    def list_all_requests(
        self, *, status_filter: PointRequestStatus | None = None
    ) -> list[PointRequest]:
        stmt = select(*_point_request_columns())
        if status_filter is not None:
            stmt = stmt.where(PointRequestModel.status == status_filter.value)
        stmt = stmt.order_by(PointRequestModel.created_at.desc())
        rows = self._session.execute(stmt).all()
        return [_row_to_point_request(r) for r in rows]

    def get_request_by_id(
        self, request_id: UUID, *, for_update: bool = False
    ) -> PointRequest | None:
        stmt = select(*_point_request_columns()).where(PointRequestModel.id == request_id)
        if for_update:
            stmt = stmt.with_for_update()
        row = self._session.execute(stmt).one_or_none()
        return _row_to_point_request(row) if row else None

    def mark_request_decided(
        self,
        *,
        request_id: UUID,
        status: PointRequestStatus,
        target_point_id: UUID | None,
        reviewed_by_user_id: UUID,
        review_note: str | None,
        now: datetime,
    ) -> PointRequest:
        model = self._session.execute(
            select(PointRequestModel).where(PointRequestModel.id == request_id)
        ).scalar_one_or_none()
        if model is None:
            raise PointRequestNotFoundError("Solicitação não encontrada.")

        model.status = status.value
        if target_point_id is not None:
            model.target_point_id = target_point_id
        model.reviewed_by_user_id = reviewed_by_user_id
        model.review_note = review_note
        model.reviewed_at = now
        model.updated_at = now
        self._session.flush()
        updated = self.get_request_by_id(request_id)
        assert updated is not None
        return updated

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
    ) -> PointCapacityRecord:
        existing = self._session.execute(
            select(PointCapacityModel)
            .where(
                PointCapacityModel.point_id == point_id,
                PointCapacityModel.material_id == material.id,
            )
            .with_for_update()
        ).scalar_one_or_none()
        if existing is None:
            raise CollectionPointNotFoundError(
                "Configure a capacidade inicial deste material antes de solicitar ajuste de limite."
            )
        if existing.version != expected_version:
            raise CapacityConflictError(
                "A capacidade foi atualizada por outra pessoa. "
                "Atualize a tela e tente novamente."
            )

        current_volume = Decimal(existing.current_volume)
        previous_max = Decimal(existing.max_capacity)
        validate_capacity_values(current_volume=current_volume, max_capacity=new_max_capacity)

        if current_volume > new_max_capacity and (
            current_volume <= previous_max or new_max_capacity < previous_max
        ):
            raise CapacityLimitExceededError(
                "A nova capacidade máxima não pode ser inferior ao volume atualmente armazenado."
            )

        previous_status = existing.status
        previous_version = existing.version
        new_version = existing.version + 1
        new_status = compute_capacity_status(
            current_volume=current_volume, max_capacity=new_max_capacity
        )

        existing.max_capacity = new_max_capacity
        existing.status = new_status.value
        existing.version = new_version
        existing.updated_by = actor_user_id
        existing.updated_at = now
        self._session.flush()

        audit = CapacityAuditModel(
            id=uuid4(),
            point_id=point_id,
            material_id=material.id,
            actor_user_id=actor_user_id,
            actor_role="ADMIN",
            previous_unit=existing.unit,
            previous_max_capacity=previous_max,
            previous_current_volume=current_volume,
            previous_status=previous_status,
            new_unit=existing.unit,
            new_max_capacity=new_max_capacity,
            new_current_volume=current_volume,
            new_status=new_status.value,
            previous_version=previous_version,
            new_version=new_version,
            is_exceptional=False,
            overcapacity_reason=None,
            audit_note=audit_note,
            created_at=now,
        )
        self._session.add(audit)
        self.append_outbox_event(
            event_id=uuid4(),
            event_type="MaxCapacityUpdated",
            aggregate_type="PointCapacity",
            aggregate_id=point_id,
            payload_json={
                "point_id": str(point_id),
                "material_id": str(material.id),
                "previous_max_capacity": str(previous_max),
                "new_max_capacity": str(new_max_capacity),
                "new_status": new_status.value,
                "version": new_version,
            },
            occurred_at=now,
        )
        if new_status == CapacityStatus.FULL and previous_status != CapacityStatus.FULL.value:
            self.append_outbox_event(
                event_id=uuid4(),
                event_type="CapacityFull",
                aggregate_type="PointCapacity",
                aggregate_id=point_id,
                payload_json={
                    "point_id": str(point_id),
                    "material_id": str(material.id),
                    "unit": existing.unit,
                    "new_status": new_status.value,
                    "previous_status": previous_status,
                    "version": new_version,
                },
                occurred_at=now,
            )

        self._session.flush()
        return PointCapacityRecord(
            id=existing.id,
            point_id=existing.point_id,
            material_id=existing.material_id,
            material_name=material.name,
            unit=MaterialUnit(existing.unit),
            max_capacity=Decimal(existing.max_capacity),
            current_volume=Decimal(existing.current_volume),
            status=CapacityStatus(existing.status),
            version=existing.version,
            updated_by=existing.updated_by,
            updated_at=existing.updated_at,
        )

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
    ) -> PointRequest:
        model = PointRequestModel(
            id=request_id,
            requester_user_id=requester_user_id,
            request_type=PointRequestType.CAPACITY_LIMIT_CHANGE.value,
            status=PointRequestStatus.PENDING.value,
            target_point_id=target_point_id,
            target_material_id=target_material_id,
            proposed_max_capacity=proposed_max_capacity,
            request_notes=request_notes,
            reviewed_by_user_id=None,
            review_note=None,
            created_at=now,
            reviewed_at=None,
            updated_at=now,
        )
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            raise DuplicatePointRequestError(
                "Você já possui uma solicitação pendente de alteração de capacidade máxima "
                "para este material neste ponto."
            ) from exc
        created = self.get_request_by_id(request_id)
        assert created is not None
        return created
