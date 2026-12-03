from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy.orm import Session, sessionmaker

from app.core.auth import TokenAuthenticator
from app.modules.capacity.domain.entities import (
    CapacityAuditEntry,
    CapacityStatus,
    CollectionPoint,
    MaterialCategory,
    MaterialUnit,
    PointCapacityRecord,
    PointRequest,
    PointRequestStatus,
    PointRequestType,
    PublicationStatus,
    ReceivingCost,
    compute_capacity_status,
    compute_occupancy_percentage,
    compute_overcapacity_excess,
    summarize_point_capacity_status,
    validate_capacity_values,
    validate_coordinates,
    validate_overcapacity_reason,
    validate_point_info_inputs,
    validate_unit_compatibility,
)
from app.modules.capacity.domain.errors import (
    CapacityLimitExceededError,
    CapacityOwnershipError,
    CollectionPointNotFoundError,
    DuplicateManagerAssignmentError,
    InvalidCapacityError,
    InvalidCoordinatesError,
    InvalidOpeningHoursError,
    InvalidPointRequestError,
    LocationConsistencyConfirmationRequiredError,
    ManagerAssignmentError,
    MaterialNotFoundError,
    PointRequestAlreadyDecidedError,
    PointRequestNotFoundError,
)
from app.modules.capacity.infrastructure.repositories import SqlAlchemyCapacityRepository
from app.shared.domain.auth import AuthenticatedUser, UserRole, UserSummary
from app.shared.domain.geo_consistency import detect_geo_address_inconsistency, normalize_geo_text
from app.shared.domain.opening_hours import (
    format_weekly_hours_summary,
    is_all_not_informed,
    validate_and_normalize_weekly_hours,
)

logger = logging.getLogger("ecocircuito.capacity")


@dataclass(frozen=True, kw_only=True)
class PublicMaterialAvailability:
    material_id: UUID
    material_name: str
    status: CapacityStatus


@dataclass(frozen=True, kw_only=True)
class PublicPointAvailability:
    point: CollectionPoint
    capacity_status: CapacityStatus
    capacity_by_material: list[PublicMaterialAvailability]
    updated_at: datetime


@dataclass(frozen=True, kw_only=True)
class ManagerPointSummary:
    point: CollectionPoint
    capacity_status: CapacityStatus
    configured_materials_count: int
    has_overcapacity: bool = False


@dataclass(frozen=True, kw_only=True)
class ManagerCapacityItem:
    record: PointCapacityRecord
    occupancy_percentage: Decimal
    is_overcapacity: bool
    excess_volume: Decimal


@dataclass(frozen=True, kw_only=True)
class ManagerPointCapacityDetails:
    point: CollectionPoint
    capacity_status: CapacityStatus
    capacities: list[ManagerCapacityItem]
    available_materials: list[MaterialCategory]
    recent_audits: list[CapacityAuditEntry]


@dataclass(frozen=True, kw_only=True)
class AdminPointOverview:
    point: CollectionPoint
    capacity_status: CapacityStatus
    configured_materials_count: int
    managers: list[UserSummary]


@dataclass(frozen=True, kw_only=True)
class DirectoryPointItem:
    """Identificação pública segura de um ponto existente para seleção de vínculo."""

    point: CollectionPoint
    already_assigned: bool
    has_pending_request: bool


@dataclass(frozen=True, kw_only=True)
class PointRequestOverview:
    request: PointRequest
    requester: UserSummary | None
    reviewer: UserSummary | None
    target_point: CollectionPoint | None
    target_material: MaterialCategory | None = None


class CapacityService:
    """Casos de uso de gestão de pontos, atribuição de gestores e capacidade operacional."""

    def __init__(
        self,
        *,
        session_factory: sessionmaker[Session],
        user_directory: TokenAuthenticator,
    ) -> None:
        self._session_factory = session_factory
        self._user_directory = user_directory

    def list_materials(self) -> list[MaterialCategory]:
        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            return repo.list_materials()

    def list_public_availability(self) -> list[PublicPointAvailability]:
        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            points = repo.list_verified_points()
            cap_map = repo.list_capacities_for_points([p.id for p in points])

        result: list[PublicPointAvailability] = []
        for point in points:
            caps = cap_map.get(point.id, [])
            summary = summarize_point_capacity_status([c.status for c in caps])
            latest_update = max(
                [point.updated_at, *(c.updated_at for c in caps)],
            )
            result.append(
                PublicPointAvailability(
                    point=point,
                    capacity_status=summary,
                    capacity_by_material=[
                        PublicMaterialAvailability(
                            material_id=c.material_id,
                            material_name=c.material_name,
                            status=c.status,
                        )
                        for c in caps
                    ],
                    updated_at=latest_update,
                )
            )
        return result

    def get_public_point_availability(self, *, point_id: UUID) -> PublicPointAvailability:
        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            point = repo.get_point_by_id(point_id)
            if point is None or point.publication_status != PublicationStatus.VERIFIED:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            caps = repo.list_capacities_for_point(point_id)

        summary = summarize_point_capacity_status([c.status for c in caps])
        latest_update = max([point.updated_at, *(c.updated_at for c in caps)])
        return PublicPointAvailability(
            point=point,
            capacity_status=summary,
            capacity_by_material=[
                PublicMaterialAvailability(
                    material_id=c.material_id,
                    material_name=c.material_name,
                    status=c.status,
                )
                for c in caps
            ],
            updated_at=latest_update,
        )

    def list_manager_points(self, *, actor: AuthenticatedUser) -> list[ManagerPointSummary]:
        if actor.role not in (UserRole.POINT_MANAGER, UserRole.ADMIN):
            raise CapacityOwnershipError("Acesso restrito a responsáveis ou administradores.")

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            points = (
                repo.list_all_points()
                if actor.role == UserRole.ADMIN
                else repo.list_points_for_manager(actor.id)
            )
            cap_map = repo.list_capacities_for_points([p.id for p in points])

        summaries: list[ManagerPointSummary] = []
        for point in points:
            caps = cap_map.get(point.id, [])
            summaries.append(
                ManagerPointSummary(
                    point=point,
                    capacity_status=summarize_point_capacity_status([c.status for c in caps]),
                    configured_materials_count=len(caps),
                    has_overcapacity=any(
                        compute_overcapacity_excess(
                            current_volume=c.current_volume,
                            max_capacity=c.max_capacity,
                        )
                        > Decimal("0")
                        for c in caps
                    ),
                )
            )
        return summaries

    def get_manager_point_capacity(
        self, *, actor: AuthenticatedUser, point_id: UUID
    ) -> ManagerPointCapacityDetails:
        if actor.role not in (UserRole.POINT_MANAGER, UserRole.ADMIN):
            raise CapacityOwnershipError("Acesso restrito a responsáveis ou administradores.")

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            if actor.role != UserRole.ADMIN and not repo.is_manager_assigned(
                point_id=point_id, user_id=actor.id
            ):
                raise CapacityOwnershipError(
                    "Você não possui responsabilidade atribuída sobre este ponto de coleta."
                )
            point = repo.get_point_by_id(point_id)
            if point is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            caps = repo.list_capacities_for_point(point_id)
            materials = repo.list_materials()
            audits = repo.list_audit_for_point(point_id, limit=20)

        items: list[ManagerCapacityItem] = []
        for c in caps:
            excess = compute_overcapacity_excess(
                current_volume=c.current_volume,
                max_capacity=c.max_capacity,
            )
            items.append(
                ManagerCapacityItem(
                    record=c,
                    occupancy_percentage=compute_occupancy_percentage(
                        current_volume=c.current_volume,
                        max_capacity=c.max_capacity,
                    ),
                    is_overcapacity=excess > Decimal("0"),
                    excess_volume=excess,
                )
            )
        summary = summarize_point_capacity_status([c.status for c in caps])
        return ManagerPointCapacityDetails(
            point=point,
            capacity_status=summary,
            capacities=items,
            available_materials=materials,
            recent_audits=audits,
        )

    def update_point_capacity(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        material_id: UUID,
        unit: MaterialUnit,
        max_capacity: Decimal,
        current_volume: Decimal,
        expected_version: int | None,
        confirm_overcapacity: bool = False,
        overcapacity_reason: str | None = None,
    ) -> ManagerCapacityItem:
        # confirm_overcapacity e overcapacity_reason são mantidos por compatibilidade,
        # mas jamais autorizam excesso ou alteração de max_capacity já configurado.
        del confirm_overcapacity, overcapacity_reason
        if actor.role not in (UserRole.POINT_MANAGER, UserRole.ADMIN):
            raise CapacityOwnershipError("Acesso restrito a responsáveis ou administradores.")

        validate_capacity_values(current_volume=current_volume, max_capacity=max_capacity)
        new_status = compute_capacity_status(
            current_volume=current_volume,
            max_capacity=max_capacity,
        )
        now = datetime.now(UTC)

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            if actor.role != UserRole.ADMIN and not repo.is_manager_assigned(
                point_id=point_id, user_id=actor.id
            ):
                raise CapacityOwnershipError(
                    "Você não possui permissão para atualizar a capacidade deste ponto."
                )

            point = repo.get_point_by_id(point_id)
            if point is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")

            material = repo.get_material_by_id(material_id)
            if material is None:
                raise MaterialNotFoundError("Categoria de material não encontrada.")

            validate_unit_compatibility(requested=unit, expected=material.default_unit)

            outbox_events: list[tuple[str, str, UUID, dict[str, object]]] = [
                (
                    "CapacityUpdated",
                    "PointCapacity",
                    point.id,
                    {
                        "point_id": str(point.id),
                        "material_id": str(material.id),
                        "unit": unit.value,
                        "new_status": new_status.value,
                    },
                )
            ]
            if new_status == CapacityStatus.FULL:
                outbox_events.append(
                    (
                        "CapacityFull",
                        "PointCapacity",
                        point.id,
                        {
                            "point_id": str(point.id),
                            "material_id": str(material.id),
                            "unit": unit.value,
                            "new_status": new_status.value,
                        },
                    )
                )

            saved = repo.upsert_capacity_with_audit_and_outbox(
                point_id=point.id,
                material=material,
                unit=unit,
                max_capacity=max_capacity,
                current_volume=current_volume,
                new_status=new_status,
                expected_version=expected_version,
                allow_max_capacity_change=False,
                actor_user_id=actor.id,
                actor_role=actor.role.value,
                now=now,
                outbox_events=outbox_events,
            )
            db.commit()

        saved_excess = compute_overcapacity_excess(
            current_volume=saved.current_volume,
            max_capacity=saved.max_capacity,
        )
        logger.info(
            "Capacidade de ponto atualizada",
            extra={
                "extra_data": {
                    "event": "capacity_updated",
                    "point_id": str(point_id),
                    "material_id": str(material_id),
                    "status": saved.status.value,
                    "is_overcapacity": saved_excess > Decimal("0"),
                    "version": saved.version,
                }
            },
        )
        return ManagerCapacityItem(
            record=saved,
            occupancy_percentage=compute_occupancy_percentage(
                current_volume=saved.current_volume,
                max_capacity=saved.max_capacity,
            ),
            is_overcapacity=saved_excess > Decimal("0"),
            excess_volume=saved_excess,
        )

    def list_admin_points(self, *, actor: AuthenticatedUser) -> list[AdminPointOverview]:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            points = repo.list_all_points()
            point_ids = [p.id for p in points]
            cap_map = repo.list_capacities_for_points(point_ids)
            mgr_map = repo.list_managers_for_points(point_ids)

        unique_mgr_ids = {uid for uids in mgr_map.values() for uid in uids}
        summaries_by_id: dict[UUID, UserSummary] = {}
        for uid in unique_mgr_ids:
            summary = self._user_directory.get_user_summary(user_id=uid)
            if summary is not None:
                summaries_by_id[uid] = summary

        overviews: list[AdminPointOverview] = []
        for point in points:
            caps = cap_map.get(point.id, [])
            assigned_ids = mgr_map.get(point.id, [])
            overviews.append(
                AdminPointOverview(
                    point=point,
                    capacity_status=summarize_point_capacity_status([c.status for c in caps]),
                    configured_materials_count=len(caps),
                    managers=[
                        summaries_by_id[uid] for uid in assigned_ids if uid in summaries_by_id
                    ],
                )
            )
        return overviews

    def list_assignable_managers(self, *, actor: AuthenticatedUser) -> list[UserSummary]:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")
        return self._user_directory.list_active_users_by_role(role=UserRole.POINT_MANAGER)

    def create_collection_point(
        self,
        *,
        actor: AuthenticatedUser,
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
    ) -> CollectionPoint:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        validated_coords = validate_coordinates(latitude, longitude)
        lat_val, lon_val = validated_coords if validated_coords else (None, None)
        now = datetime.now(UTC)
        point_id = uuid4()

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            created = repo.create_point(
                point_id=point_id,
                name=name.strip(),
                address=address.strip(),
                neighborhood=neighborhood.strip(),
                city=city.strip(),
                state=state.strip(),
                latitude=lat_val,
                longitude=lon_val,
                opening_hours=opening_hours.strip(),
                receiving_cost=receiving_cost,
                receiving_cost_details=(
                    receiving_cost_details.strip()
                    if receiving_cost_details and receiving_cost_details.strip()
                    else None
                ),
                publication_status=PublicationStatus.DRAFT,
                verified_at=None,
                verified_by=None,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="CollectionPointCreated",
                aggregate_type="CollectionPoint",
                aggregate_id=created.id,
                payload_json={
                    "point_id": str(created.id),
                    "publication_status": created.publication_status.value,
                },
                occurred_at=now,
            )
            db.commit()
        return created

    def update_point_publication(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        publication_status: PublicationStatus,
    ) -> CollectionPoint:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        now = datetime.now(UTC)
        verified_at = now if publication_status == PublicationStatus.VERIFIED else None
        verified_by = actor.id if publication_status == PublicationStatus.VERIFIED else None

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            updated = repo.update_point_publication(
                point_id=point_id,
                publication_status=publication_status,
                verified_at=verified_at,
                verified_by=verified_by,
                now=now,
            )
            if updated is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="CollectionPointPublicationChanged",
                aggregate_type="CollectionPoint",
                aggregate_id=updated.id,
                payload_json={
                    "point_id": str(updated.id),
                    "publication_status": updated.publication_status.value,
                },
                occurred_at=now,
            )
            db.commit()
        return updated

    def update_admin_point_location(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        latitude: float | None,
        longitude: float | None,
        confirm_location: bool,
    ) -> CollectionPoint:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")
        if not confirm_location:
            raise InvalidCoordinatesError(
                "Confirme explicitamente as coordenadas geográficas antes de salvar."
            )
        coords = validate_coordinates(latitude, longitude)
        now = datetime.now(UTC)
        lat_val = coords[0] if coords is not None else None
        lon_val = coords[1] if coords is not None else None

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            updated = repo.update_point_location(
                point_id=point_id,
                latitude=lat_val,
                longitude=lon_val,
                now=now,
            )
            if updated is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="CollectionPointLocationUpdated",
                aggregate_type="CollectionPoint",
                aggregate_id=updated.id,
                payload_json={
                    "point_id": str(updated.id),
                    "has_coordinates": updated.latitude is not None,
                },
                occurred_at=now,
            )
            db.commit()
        return updated

    def update_admin_point_opening_hours(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        weekly_hours: dict[str, Any],
        expected_updated_at: datetime | None = None,
    ) -> CollectionPoint:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        normalized = validate_and_normalize_weekly_hours(
            weekly_hours,
            error_factory=lambda msg: InvalidOpeningHoursError(msg),
        )
        persisted_weekly = None if is_all_not_informed(normalized) else normalized
        opening_hours_summary = format_weekly_hours_summary(normalized)
        now = datetime.now(UTC)

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            updated = repo.update_point_opening_hours(
                point_id=point_id,
                opening_hours=opening_hours_summary,
                weekly_hours=persisted_weekly,
                expected_updated_at=expected_updated_at,
                now=now,
            )
            if updated is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="CollectionPointOpeningHoursUpdated",
                aggregate_type="CollectionPoint",
                aggregate_id=updated.id,
                payload_json={
                    "point_id": str(updated.id),
                    "actor_user_id": str(actor.id),
                    "opening_hours": opening_hours_summary,
                    "has_weekly_schedule": persisted_weekly is not None,
                },
                occurred_at=now,
            )
            db.commit()
        return updated

    def update_admin_point_info(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        name: str,
        address: str,
        neighborhood: str,
        city: str,
        state: str,
        receiving_cost: ReceivingCost,
        receiving_cost_details: str | None,
        confirm_location_consistency: bool = False,
        expected_updated_at: datetime | None = None,
    ) -> CollectionPoint:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        (
            clean_name,
            clean_address,
            clean_neighborhood,
            clean_city,
            clean_state,
            clean_cost,
            clean_details,
        ) = validate_point_info_inputs(
            name=name,
            address=address,
            neighborhood=neighborhood,
            city=city,
            state=state,
            receiving_cost=receiving_cost,
            receiving_cost_details=receiving_cost_details,
        )
        now = datetime.now(UTC)

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            current = repo.get_point_by_id(point_id)
            if current is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")

            address_changed = (
                normalize_geo_text(current.address) != normalize_geo_text(clean_address)
                or normalize_geo_text(current.neighborhood)
                != normalize_geo_text(clean_neighborhood)
                or normalize_geo_text(current.city) != normalize_geo_text(clean_city)
                or current.state.strip().upper() != clean_state
            )
            has_coords = current.latitude is not None and current.longitude is not None
            if has_coords and address_changed and not confirm_location_consistency:
                raise LocationConsistencyConfirmationRequiredError(
                    "Alteração de endereço, bairro, cidade ou UF em ponto com coordenadas "
                    "exige confirmação administrativa explícita de consistência geográfica."
                )

            updated = repo.update_point_info(
                point_id=point_id,
                name=clean_name,
                address=clean_address,
                neighborhood=clean_neighborhood,
                city=clean_city,
                state=clean_state,
                receiving_cost=clean_cost,
                receiving_cost_details=clean_details,
                expected_updated_at=expected_updated_at,
                now=now,
            )
            if updated is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")

            changed_fields: list[str] = []
            if current.name != updated.name:
                changed_fields.append("name")
            if current.address != updated.address:
                changed_fields.append("address")
            if current.neighborhood != updated.neighborhood:
                changed_fields.append("neighborhood")
            if current.city != updated.city:
                changed_fields.append("city")
            if current.state != updated.state:
                changed_fields.append("state")
            if current.receiving_cost != updated.receiving_cost:
                changed_fields.append("receiving_cost")
            if current.receiving_cost_details != updated.receiving_cost_details:
                changed_fields.append("receiving_cost_details")

            geo_warning = detect_geo_address_inconsistency(
                city=updated.city,
                state=updated.state,
                latitude=updated.latitude,
                longitude=updated.longitude,
            )

            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="CollectionPointInfoUpdated",
                aggregate_type="CollectionPoint",
                aggregate_id=updated.id,
                payload_json={
                    "point_id": str(updated.id),
                    "actor_user_id": str(actor.id),
                    "changed_fields": changed_fields,
                    "address_changed": address_changed,
                    "has_coordinates": updated.latitude is not None,
                    "geo_inconsistency_detected": geo_warning is not None,
                },
                occurred_at=now,
            )
            db.commit()
        return updated

    def assign_manager_to_point(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        manager_user_id: UUID,
    ) -> UserSummary:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        target_user = self._user_directory.get_user_summary(user_id=manager_user_id)
        if target_user is None or not target_user.active:
            raise ManagerAssignmentError(
                "Usuário selecionado não existe ou está desativado."
            )
        if target_user.role != UserRole.POINT_MANAGER:
            raise ManagerAssignmentError(
                "Somente contas com papel POINT_MANAGER podem ser atribuídas a pontos."
            )

        now = datetime.now(UTC)
        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            if repo.get_point_by_id(point_id) is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")

            repo.assign_manager(
                point_id=point_id,
                user_id=target_user.id,
                assigned_by=actor.id,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointManagerAssigned",
                aggregate_type="CollectionPoint",
                aggregate_id=point_id,
                payload_json={
                    "point_id": str(point_id),
                    "manager_user_id": str(target_user.id),
                },
                occurred_at=now,
            )
            db.commit()
        return target_user

    def remove_manager_from_point(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        manager_user_id: UUID,
    ) -> None:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        now = datetime.now(UTC)
        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            if repo.get_point_by_id(point_id) is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            removed = repo.remove_manager(point_id=point_id, user_id=manager_user_id)
            if not removed:
                raise ManagerAssignmentError("Este gestor não está atribuído a este ponto.")
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointManagerUnassigned",
                aggregate_type="CollectionPoint",
                aggregate_id=point_id,
                payload_json={
                    "point_id": str(point_id),
                    "manager_user_id": str(manager_user_id),
                },
                occurred_at=now,
            )
            db.commit()

    def list_manager_directory_points(
        self, *, actor: AuthenticatedUser, query: str | None = None
    ) -> list[DirectoryPointItem]:
        if actor.role != UserRole.POINT_MANAGER:
            raise CapacityOwnershipError("Operação restrita a contas POINT_MANAGER.")

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            points = repo.search_points_directory(query=query)
            assigned_ids = {p.id for p in repo.list_points_for_manager(actor.id)}
            pending_target_ids = {
                req.target_point_id
                for req in repo.list_requests_for_requester(actor.id)
                if req.status == PointRequestStatus.PENDING and req.target_point_id is not None
            }

        return [
            DirectoryPointItem(
                point=pt,
                already_assigned=pt.id in assigned_ids,
                has_pending_request=pt.id in pending_target_ids,
            )
            for pt in points
        ]

    def submit_new_point_request(
        self,
        *,
        actor: AuthenticatedUser,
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
        request_notes: str | None,
    ) -> PointRequestOverview:
        if actor.role != UserRole.POINT_MANAGER:
            raise CapacityOwnershipError(
                "Apenas responsáveis autenticados (POINT_MANAGER) podem solicitar "
                "cadastro de ponto."
            )

        validated_coords = validate_coordinates(latitude, longitude)
        lat_val, lon_val = validated_coords if validated_coords else (None, None)
        clean_cost_details = (
            receiving_cost_details.strip()
            if receiving_cost_details and receiving_cost_details.strip()
            else None
        )
        clean_notes = request_notes.strip() if request_notes and request_notes.strip() else None
        now = datetime.now(UTC)
        request_id = uuid4()

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            created = repo.create_new_point_request(
                request_id=request_id,
                requester_user_id=actor.id,
                proposed_name=name.strip(),
                proposed_address=address.strip(),
                proposed_neighborhood=neighborhood.strip(),
                proposed_city=city.strip(),
                proposed_state=state.strip(),
                proposed_latitude=lat_val,
                proposed_longitude=lon_val,
                proposed_opening_hours=opening_hours.strip(),
                proposed_receiving_cost=receiving_cost,
                proposed_receiving_cost_details=clean_cost_details,
                request_notes=clean_notes,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointCreationRequested",
                aggregate_type="PointRequest",
                aggregate_id=created.id,
                payload_json={
                    "request_id": str(created.id),
                    "requester_user_id": str(actor.id),
                    "request_type": PointRequestType.NEW_POINT.value,
                },
                occurred_at=now,
            )
            db.commit()

        logger.info(
            "Solicitação de cadastro de novo ponto registrada",
            extra={
                "extra_data": {
                    "event": "point_creation_requested",
                    "request_id": str(created.id),
                    "requester_user_id": str(actor.id),
                }
            },
        )
        requester_summary = self._user_directory.get_user_summary(user_id=actor.id)
        return PointRequestOverview(
            request=created,
            requester=requester_summary,
            reviewer=None,
            target_point=None,
        )

    def submit_link_existing_request(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        request_notes: str | None,
    ) -> PointRequestOverview:
        if actor.role != UserRole.POINT_MANAGER:
            raise CapacityOwnershipError(
                "Apenas responsáveis autenticados (POINT_MANAGER) podem solicitar vínculo a pontos."
            )

        clean_notes = request_notes.strip() if request_notes and request_notes.strip() else None
        now = datetime.now(UTC)
        request_id = uuid4()

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            target_point = repo.get_point_by_id(point_id)
            if target_point is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            if target_point.publication_status == PublicationStatus.SUSPENDED:
                raise InvalidPointRequestError(
                    "Não é possível solicitar vínculo para um ponto atualmente suspenso."
                )
            if repo.is_manager_assigned(point_id=point_id, user_id=actor.id):
                raise DuplicateManagerAssignmentError(
                    "Você já é responsável atribuído por este ponto de coleta."
                )

            created = repo.create_link_existing_request(
                request_id=request_id,
                requester_user_id=actor.id,
                target_point_id=point_id,
                request_notes=clean_notes,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointLinkRequested",
                aggregate_type="PointRequest",
                aggregate_id=created.id,
                payload_json={
                    "request_id": str(created.id),
                    "requester_user_id": str(actor.id),
                    "target_point_id": str(point_id),
                },
                occurred_at=now,
            )
            db.commit()

        logger.info(
            "Solicitação de vínculo a ponto existente registrada",
            extra={
                "extra_data": {
                    "event": "point_link_requested",
                    "request_id": str(created.id),
                    "requester_user_id": str(actor.id),
                    "target_point_id": str(point_id),
                }
            },
        )
        requester_summary = self._user_directory.get_user_summary(user_id=actor.id)
        return PointRequestOverview(
            request=created,
            requester=requester_summary,
            reviewer=None,
            target_point=target_point,
        )

    def _enrich_requests(
        self, *, repo: SqlAlchemyCapacityRepository, requests: list[PointRequest]
    ) -> list[PointRequestOverview]:
        target_ids = list(
            {req.target_point_id for req in requests if req.target_point_id is not None}
        )
        points_by_id = repo.list_points_by_ids(target_ids)
        materials_by_id = {m.id: m for m in repo.list_materials()}

        user_ids = {req.requester_user_id for req in requests}
        user_ids.update(
            req.reviewed_by_user_id for req in requests if req.reviewed_by_user_id is not None
        )
        users_by_id: dict[UUID, UserSummary] = {}
        for uid in user_ids:
            summary = self._user_directory.get_user_summary(user_id=uid)
            if summary is not None:
                users_by_id[uid] = summary

        return [
            PointRequestOverview(
                request=req,
                requester=users_by_id.get(req.requester_user_id),
                reviewer=(
                    users_by_id.get(req.reviewed_by_user_id)
                    if req.reviewed_by_user_id is not None
                    else None
                ),
                target_point=(
                    points_by_id.get(req.target_point_id)
                    if req.target_point_id is not None
                    else None
                ),
                target_material=(
                    materials_by_id.get(req.target_material_id)
                    if req.target_material_id is not None
                    else None
                ),
            )
            for req in requests
        ]

    def submit_capacity_limit_request(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        material_id: UUID,
        proposed_max_capacity: Decimal,
        request_notes: str,
    ) -> PointRequestOverview:
        if actor.role != UserRole.POINT_MANAGER:
            raise CapacityOwnershipError(
                "Apenas responsáveis (POINT_MANAGER) podem solicitar alteração de limite."
            )

        if not proposed_max_capacity.is_finite() or proposed_max_capacity <= Decimal("0"):
            raise InvalidCapacityError("A nova capacidade máxima proposta deve ser maior que zero.")
        clean_notes = validate_overcapacity_reason(request_notes)
        now = datetime.now(UTC)
        request_id = uuid4()

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            if not repo.is_manager_assigned(point_id=point_id, user_id=actor.id):
                raise CapacityOwnershipError(
                    "Você não possui responsabilidade atribuída sobre este ponto de coleta."
                )

            target_point = repo.get_point_by_id(point_id)
            if target_point is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")

            target_material = repo.get_material_by_id(material_id)
            if target_material is None:
                raise MaterialNotFoundError("Categoria de material não encontrada.")

            current_caps = repo.list_capacities_for_point(point_id)
            existing_cap = next((c for c in current_caps if c.material_id == material_id), None)
            if existing_cap is None:
                raise InvalidPointRequestError(
                    "Este material ainda não possui limite inicial configurado; "
                    "configure-o diretamente antes de solicitar alteração."
                )
            if proposed_max_capacity == existing_cap.max_capacity:
                raise InvalidPointRequestError(
                    "A nova capacidade máxima proposta deve ser diferente da atual."
                )
            if existing_cap.current_volume > proposed_max_capacity and (
                existing_cap.current_volume <= existing_cap.max_capacity
                or proposed_max_capacity < existing_cap.max_capacity
            ):
                raise CapacityLimitExceededError(
                    "A nova capacidade máxima não pode ser inferior ao volume armazenado."
                )

            created = repo.create_capacity_limit_request(
                request_id=request_id,
                requester_user_id=actor.id,
                target_point_id=point_id,
                target_material_id=material_id,
                proposed_max_capacity=proposed_max_capacity,
                request_notes=clean_notes,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="MaxCapacityChangeRequested",
                aggregate_type="PointRequest",
                aggregate_id=created.id,
                payload_json={
                    "request_id": str(created.id),
                    "requester_user_id": str(actor.id),
                    "point_id": str(point_id),
                    "material_id": str(material_id),
                    "proposed_max_capacity": str(proposed_max_capacity),
                },
                occurred_at=now,
            )
            db.commit()

        requester_summary = self._user_directory.get_user_summary(user_id=actor.id)
        return PointRequestOverview(
            request=created,
            requester=requester_summary,
            reviewer=None,
            target_point=target_point,
            target_material=target_material,
        )

    def update_admin_max_capacity(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        material_id: UUID,
        new_max_capacity: Decimal,
        expected_version: int,
        reason: str,
    ) -> ManagerCapacityItem:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        clean_reason = validate_overcapacity_reason(reason)
        now = datetime.now(UTC)

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            if repo.get_point_by_id(point_id) is None:
                raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
            material = repo.get_material_by_id(material_id)
            if material is None:
                raise MaterialNotFoundError("Categoria de material não encontrada.")

            saved = repo.update_max_capacity_admin(
                point_id=point_id,
                material=material,
                new_max_capacity=new_max_capacity,
                expected_version=expected_version,
                actor_user_id=actor.id,
                audit_note=f"Ajuste administrativo de capacidade máxima: {clean_reason}",
                now=now,
            )
            db.commit()

        excess = compute_overcapacity_excess(
            current_volume=saved.current_volume,
            max_capacity=saved.max_capacity,
        )
        return ManagerCapacityItem(
            record=saved,
            occupancy_percentage=compute_occupancy_percentage(
                current_volume=saved.current_volume,
                max_capacity=saved.max_capacity,
            ),
            is_overcapacity=excess > Decimal("0"),
            excess_volume=excess,
        )

    def list_manager_requests(self, *, actor: AuthenticatedUser) -> list[PointRequestOverview]:
        if actor.role != UserRole.POINT_MANAGER:
            raise CapacityOwnershipError("Operação restrita a contas POINT_MANAGER.")

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            requests = repo.list_requests_for_requester(actor.id)
            return self._enrich_requests(repo=repo, requests=requests)

    def list_admin_requests(
        self,
        *,
        actor: AuthenticatedUser,
        status_filter: PointRequestStatus | None = None,
    ) -> list[PointRequestOverview]:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            requests = repo.list_all_requests(status_filter=status_filter)
            return self._enrich_requests(repo=repo, requests=requests)

    def approve_point_request(
        self,
        *,
        actor: AuthenticatedUser,
        request_id: UUID,
        review_note: str | None = None,
    ) -> PointRequestOverview:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        clean_note = review_note.strip() if review_note and review_note.strip() else None
        now = datetime.now(UTC)

        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            req = repo.get_request_by_id(request_id, for_update=True)
            if req is None:
                raise PointRequestNotFoundError("Solicitação não encontrada.")
            if req.status != PointRequestStatus.PENDING:
                raise PointRequestAlreadyDecidedError(
                    "Esta solicitação já foi analisada e não pode ser aprovada novamente."
                )

            requester = self._user_directory.get_user_summary(user_id=req.requester_user_id)
            if requester is None or not requester.active:
                raise ManagerAssignmentError(
                    "O usuário solicitante não existe mais ou está desativado."
                )
            if requester.role != UserRole.POINT_MANAGER:
                raise ManagerAssignmentError(
                    "Apenas contas ativas com papel POINT_MANAGER podem assumir pontos."
                )

            target_point: CollectionPoint | None = None
            target_material: MaterialCategory | None = None
            if req.request_type == PointRequestType.NEW_POINT:
                if (
                    not req.proposed_name
                    or not req.proposed_address
                    or not req.proposed_neighborhood
                    or not req.proposed_city
                    or not req.proposed_state
                    or not req.proposed_opening_hours
                ):
                    raise InvalidPointRequestError(
                        "Dados obrigatórios da solicitação de novo ponto estão incompletos."
                    )

                new_point_id = uuid4()
                # Regra de segurança: todo ponto aprovado nasce sempre em DRAFT
                target_point = repo.create_point(
                    point_id=new_point_id,
                    name=req.proposed_name,
                    address=req.proposed_address,
                    neighborhood=req.proposed_neighborhood,
                    city=req.proposed_city,
                    state=req.proposed_state,
                    latitude=req.proposed_latitude,
                    longitude=req.proposed_longitude,
                    opening_hours=req.proposed_opening_hours,
                    receiving_cost=req.proposed_receiving_cost or ReceivingCost.NOT_INFORMED,
                    receiving_cost_details=req.proposed_receiving_cost_details,
                    publication_status=PublicationStatus.DRAFT,
                    verified_at=None,
                    verified_by=None,
                    now=now,
                )
                repo.assign_manager(
                    point_id=target_point.id,
                    user_id=requester.id,
                    assigned_by=actor.id,
                    now=now,
                )
                repo.append_outbox_event(
                    event_id=uuid4(),
                    event_type="CollectionPointCreated",
                    aggregate_type="CollectionPoint",
                    aggregate_id=target_point.id,
                    payload_json={
                        "point_id": str(target_point.id),
                        "publication_status": PublicationStatus.DRAFT.value,
                        "from_request_id": str(req.id),
                    },
                    occurred_at=now,
                )
                repo.append_outbox_event(
                    event_id=uuid4(),
                    event_type="PointManagerAssigned",
                    aggregate_type="CollectionPoint",
                    aggregate_id=target_point.id,
                    payload_json={
                        "point_id": str(target_point.id),
                        "manager_user_id": str(requester.id),
                        "from_request_id": str(req.id),
                    },
                    occurred_at=now,
                )
            elif req.request_type == PointRequestType.LINK_EXISTING:
                if req.target_point_id is None:
                    raise CollectionPointNotFoundError("Ponto alvo da solicitação não informado.")
                target_point = repo.get_point_by_id(req.target_point_id)
                if target_point is None:
                    raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
                if repo.is_manager_assigned(point_id=target_point.id, user_id=requester.id):
                    raise DuplicateManagerAssignmentError(
                        "Este gestor já está atribuído a este ponto de coleta."
                    )
                repo.assign_manager(
                    point_id=target_point.id,
                    user_id=requester.id,
                    assigned_by=actor.id,
                    now=now,
                )
                repo.append_outbox_event(
                    event_id=uuid4(),
                    event_type="PointManagerAssigned",
                    aggregate_type="CollectionPoint",
                    aggregate_id=target_point.id,
                    payload_json={
                        "point_id": str(target_point.id),
                        "manager_user_id": str(requester.id),
                        "from_request_id": str(req.id),
                    },
                    occurred_at=now,
                )
            else:
                if (
                    req.target_point_id is None
                    or req.target_material_id is None
                    or req.proposed_max_capacity is None
                ):
                    raise InvalidPointRequestError(
                        "Dados obrigatórios da solicitação de alteração de limite ausentes."
                    )
                target_point = repo.get_point_by_id(req.target_point_id)
                if target_point is None:
                    raise CollectionPointNotFoundError("Ponto de coleta não encontrado.")
                target_material = repo.get_material_by_id(req.target_material_id)
                if target_material is None:
                    raise MaterialNotFoundError("Categoria de material não encontrada.")
                current_caps = repo.list_capacities_for_point(target_point.id)
                existing_cap = next(
                    (c for c in current_caps if c.material_id == target_material.id), None
                )
                if existing_cap is None:
                    raise InvalidPointRequestError(
                        "Capacidade inicial não encontrada para aplicar a alteração de limite."
                    )
                repo.update_max_capacity_admin(
                    point_id=target_point.id,
                    material=target_material,
                    new_max_capacity=req.proposed_max_capacity,
                    expected_version=existing_cap.version,
                    actor_user_id=actor.id,
                    audit_note=(
                        f"Alteração de capacidade máxima aprovada (solicitação {req.id}): "
                        f"{clean_note or req.request_notes or 'Aprovado pelo administrador'}"
                    ),
                    now=now,
                )

            decided = repo.mark_request_decided(
                request_id=req.id,
                status=PointRequestStatus.APPROVED,
                target_point_id=target_point.id,
                reviewed_by_user_id=actor.id,
                review_note=clean_note,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointRequestApproved",
                aggregate_type="PointRequest",
                aggregate_id=decided.id,
                payload_json={
                    "request_id": str(decided.id),
                    "request_type": decided.request_type.value,
                    "point_id": str(target_point.id),
                    "manager_user_id": str(requester.id),
                    "reviewed_by_user_id": str(actor.id),
                },
                occurred_at=now,
            )
            db.commit()

        logger.info(
            "Solicitação de ponto aprovada",
            extra={
                "extra_data": {
                    "event": "point_request_approved",
                    "request_id": str(decided.id),
                    "request_type": decided.request_type.value,
                    "point_id": str(target_point.id),
                    "reviewed_by": str(actor.id),
                }
            },
        )
        reviewer_summary = self._user_directory.get_user_summary(user_id=actor.id)
        return PointRequestOverview(
            request=decided,
            requester=requester,
            reviewer=reviewer_summary,
            target_point=target_point,
            target_material=target_material,
        )

    def reject_point_request(
        self,
        *,
        actor: AuthenticatedUser,
        request_id: UUID,
        review_note: str,
    ) -> PointRequestOverview:
        if actor.role != UserRole.ADMIN:
            raise CapacityOwnershipError("Operação restrita a administradores.")

        clean_note = review_note.strip()
        if len(clean_note) < 4:
            raise InvalidPointRequestError(
                "Informe uma justificativa com pelo menos 4 caracteres ao rejeitar a solicitação."
            )

        now = datetime.now(UTC)
        with self._session_factory() as db:
            repo = SqlAlchemyCapacityRepository(db)
            req = repo.get_request_by_id(request_id, for_update=True)
            if req is None:
                raise PointRequestNotFoundError("Solicitação não encontrada.")
            if req.status != PointRequestStatus.PENDING:
                raise PointRequestAlreadyDecidedError(
                    "Esta solicitação já foi analisada e não pode ser rejeitada novamente."
                )

            decided = repo.mark_request_decided(
                request_id=req.id,
                status=PointRequestStatus.REJECTED,
                target_point_id=req.target_point_id,
                reviewed_by_user_id=actor.id,
                review_note=clean_note,
                now=now,
            )
            repo.append_outbox_event(
                event_id=uuid4(),
                event_type="PointRequestRejected",
                aggregate_type="PointRequest",
                aggregate_id=decided.id,
                payload_json={
                    "request_id": str(decided.id),
                    "request_type": decided.request_type.value,
                    "reviewed_by_user_id": str(actor.id),
                },
                occurred_at=now,
            )
            target_point = (
                repo.get_point_by_id(decided.target_point_id)
                if decided.target_point_id is not None
                else None
            )
            target_material = (
                repo.get_material_by_id(decided.target_material_id)
                if decided.target_material_id is not None
                else None
            )
            db.commit()

        logger.info(
            "Solicitação de ponto rejeitada",
            extra={
                "extra_data": {
                    "event": "point_request_rejected",
                    "request_id": str(decided.id),
                    "request_type": decided.request_type.value,
                    "reviewed_by": str(actor.id),
                }
            },
        )
        requester_summary = self._user_directory.get_user_summary(user_id=decided.requester_user_id)
        reviewer_summary = self._user_directory.get_user_summary(user_id=actor.id)
        return PointRequestOverview(
            request=decided,
            requester=requester_summary,
            reviewer=reviewer_summary,
            target_point=target_point,
            target_material=target_material,
        )
