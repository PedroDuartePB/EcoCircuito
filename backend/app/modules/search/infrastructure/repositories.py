from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules.search.domain.entities import (
    AcceptedMaterialAvailability,
    DuplicatePointMatch,
    PointSuggestionRecord,
    PublicSearchPoint,
    PublicSearchResult,
    SearchQueryCriteria,
    SuggestionApprovalAction,
    SuggestionStatus,
)
from app.modules.search.domain.errors import (
    DuplicateSuggestionError,
    InvalidSuggestionError,
    SearchPointNotFoundError,
    SuggestionAlreadyDecidedError,
    SuggestionNotFoundError,
)
from app.modules.search.infrastructure.models import PointSuggestionModel
from app.shared.domain.capacity import (
    CapacityStatus,
    PublicationStatus,
    ReceivingCost,
    summarize_point_capacity_status,
)


def _extract_suggestion_coords(
    session: Session, suggestion_id: UUID
) -> tuple[float | None, float | None]:
    row = session.execute(
        select(
            func.ST_Y(text("geo_position::geometry")).label("lat"),
            func.ST_X(text("geo_position::geometry")).label("lon"),
        ).where(PointSuggestionModel.id == suggestion_id)
    ).one()
    return (
        float(row.lat) if row.lat is not None else None,
        float(row.lon) if row.lon is not None else None,
    )


class SqlAlchemySearchRepository:
    """Adaptador PostgreSQL/PostGIS para busca pública geoespacial e sugestões."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def search_verified_points(self, *, criteria: SearchQueryCriteria) -> PublicSearchResult:
        radius_meters = float(criteria.radius_km) * 1000.0
        q_pattern = f"%{criteria.query_text}%" if criteria.query_text else None
        material_id_str = str(criteria.material_id) if criteria.material_id else None
        availability_val = criteria.availability.value if criteria.availability else None

        base_cte = """
        WITH ref_center AS (
            SELECT ST_SetSRID(
                ST_MakePoint(
                    CAST(:ref_lon AS DOUBLE PRECISION),
                    CAST(:ref_lat AS DOUBLE PRECISION)
                ),
                4326
            )::geography AS geog
        ),
        eligible AS (
            SELECT
                cp.id,
                cp.name,
                cp.address,
                cp.neighborhood,
                cp.city,
                cp.state,
                ST_Y(cp.geo_position::geometry) AS latitude,
                ST_X(cp.geo_position::geometry) AS longitude,
                ST_Distance(cp.geo_position, rc.geog) AS distance_meters,
                cp.opening_hours,
                cp.weekly_hours,
                cp.receiving_cost::text AS receiving_cost,
                cp.receiving_cost_details,
                cp.verified_at,
                cp.updated_at,
                COALESCE(cap_agg.capacity_status, 'NOT_INFORMED') AS capacity_status
            FROM location.collection_points cp
            CROSS JOIN ref_center rc
            LEFT JOIN LATERAL (
                SELECT
                    CASE
                        WHEN BOOL_OR(pc.status::text = 'AVAILABLE') THEN 'AVAILABLE'
                        WHEN BOOL_OR(pc.status::text = 'NEAR_LIMIT') THEN 'NEAR_LIMIT'
                        WHEN BOOL_OR(pc.status::text = 'FULL') THEN 'FULL'
                        ELSE 'NOT_INFORMED'
                    END AS capacity_status
                FROM location.point_capacities pc
                WHERE pc.point_id = cp.id
            ) cap_agg ON TRUE
            WHERE cp.publication_status = 'VERIFIED'
              AND cp.geo_position IS NOT NULL
              AND ST_DWithin(
                  cp.geo_position,
                  rc.geog,
                  CAST(:radius_meters AS DOUBLE PRECISION),
                  true
              )
              AND (
                  CAST(:q_pattern AS TEXT) IS NULL
                  OR cp.name ILIKE CAST(:q_pattern AS TEXT)
                  OR cp.address ILIKE CAST(:q_pattern AS TEXT)
                  OR cp.neighborhood ILIKE CAST(:q_pattern AS TEXT)
                  OR cp.city ILIKE CAST(:q_pattern AS TEXT)
                  OR cp.state ILIKE CAST(:q_pattern AS TEXT)
              )
              AND (
                  CAST(:material_id AS UUID) IS NULL
                  OR EXISTS (
                      SELECT 1
                      FROM location.point_capacities pc2
                      WHERE pc2.point_id = cp.id
                        AND pc2.material_id = CAST(:material_id AS UUID)
                  )
                  OR EXISTS (
                      SELECT 1
                      FROM location.point_accepted_materials pam
                      WHERE pam.point_id = cp.id
                        AND pam.material_id = CAST(:material_id AS UUID)
                  )
              )
              AND (CAST(:only_free AS BOOLEAN) = FALSE OR cp.receiving_cost = 'FREE')
        ),
        filtered AS (
            SELECT *
            FROM eligible e
            WHERE (
                CAST(:availability AS TEXT) IS NULL
                OR e.capacity_status = CAST(:availability AS TEXT)
            )
              AND (
                CAST(:only_available AS BOOLEAN) = FALSE
                OR e.capacity_status IN ('AVAILABLE', 'NEAR_LIMIT')
            )
        )
        """

        params: dict[str, Any] = {
            "ref_lat": criteria.center_lat,
            "ref_lon": criteria.center_lon,
            "radius_meters": radius_meters,
            "q_pattern": q_pattern,
            "material_id": material_id_str,
            "availability": availability_val,
            "only_available": criteria.only_available,
            "only_free": criteria.only_free,
            "limit_val": criteria.page_size,
            "offset_val": (criteria.page - 1) * criteria.page_size,
        }

        total = int(
            self._session.execute(
                text(f"{base_cte} SELECT COUNT(*) FROM filtered"),  # noqa: S608
                params,
            ).scalar_one()
        )

        rows = self._session.execute(
            text(
                f"""
                {base_cte}
                SELECT
                    id, name, address, neighborhood, city, state,
                    latitude, longitude, distance_meters,
                    opening_hours, weekly_hours, receiving_cost, receiving_cost_details,
                    verified_at, updated_at, capacity_status
                FROM filtered
                ORDER BY distance_meters ASC, name ASC, id ASC
                LIMIT :limit_val OFFSET :offset_val
                """  # noqa: S608
            ),
            params,
        ).all()

        point_ids = [UUID(str(row.id)) for row in rows]
        materials_map = self._load_accepted_materials_for_points(point_ids)

        items: list[PublicSearchPoint] = []
        for row in rows:
            pid = UUID(str(row.id))
            accepted = materials_map.get(pid, [])
            dist_m = round(float(row.distance_meters), 1)
            dist_km = round(dist_m / 1000.0, 2)
            items.append(
                PublicSearchPoint(
                    id=pid,
                    name=row.name,
                    address=row.address,
                    neighborhood=row.neighborhood,
                    city=row.city,
                    state=row.state,
                    latitude=float(row.latitude),
                    longitude=float(row.longitude),
                    has_coordinates=True,
                    distance_meters=dist_m,
                    distance_km=dist_km,
                    opening_hours=row.opening_hours,
                    weekly_hours=row.weekly_hours if isinstance(row.weekly_hours, dict) else None,
                    receiving_cost=ReceivingCost(row.receiving_cost),
                    receiving_cost_details=row.receiving_cost_details,
                    capacity_status=CapacityStatus(row.capacity_status),
                    accepted_materials=accepted,
                    verified=True,
                    verified_at=row.verified_at,
                    updated_at=row.updated_at,
                )
            )

        return PublicSearchResult(criteria=criteria, total=total, items=items)

    def get_verified_point_detail(
        self,
        *,
        point_id: UUID,
        ref_lat: float | None,
        ref_lon: float | None,
    ) -> PublicSearchPoint | None:
        has_ref = ref_lat is not None and ref_lon is not None
        row = self._session.execute(
            text(
                """
                SELECT
                    cp.id,
                    cp.name,
                    cp.address,
                    cp.neighborhood,
                    cp.city,
                    cp.state,
                    CASE
                        WHEN cp.geo_position IS NOT NULL
                        THEN ST_Y(cp.geo_position::geometry)
                        ELSE NULL
                    END AS latitude,
                    CASE
                        WHEN cp.geo_position IS NOT NULL
                        THEN ST_X(cp.geo_position::geometry)
                        ELSE NULL
                    END AS longitude,
                    CASE
                        WHEN CAST(:has_ref AS BOOLEAN) AND cp.geo_position IS NOT NULL
                        THEN ST_Distance(
                            cp.geo_position,
                            ST_SetSRID(
                                ST_MakePoint(
                                    CAST(:ref_lon AS DOUBLE PRECISION),
                                    CAST(:ref_lat AS DOUBLE PRECISION)
                                ),
                                4326
                            )::geography
                        )
                        ELSE NULL
                    END AS distance_meters,
                    cp.opening_hours,
                    cp.weekly_hours,
                    cp.receiving_cost::text AS receiving_cost,
                    cp.receiving_cost_details,
                    cp.verified_at,
                    cp.updated_at
                FROM location.collection_points cp
                WHERE cp.id = CAST(:point_id AS UUID)
                  AND cp.publication_status = 'VERIFIED'
                """
            ),
            {
                "point_id": str(point_id),
                "has_ref": has_ref,
                "ref_lat": ref_lat if ref_lat is not None else 0.0,
                "ref_lon": ref_lon if ref_lon is not None else 0.0,
            },
        ).one_or_none()

        if row is None:
            return None

        accepted = self._load_accepted_materials_for_points([point_id]).get(point_id, [])
        overall_status = summarize_point_capacity_status([m.availability for m in accepted])
        lat_val = float(row.latitude) if row.latitude is not None else None
        lon_val = float(row.longitude) if row.longitude is not None else None
        dist_m = round(float(row.distance_meters), 1) if row.distance_meters is not None else None
        dist_km = round(dist_m / 1000.0, 2) if dist_m is not None else None

        return PublicSearchPoint(
            id=UUID(str(row.id)),
            name=row.name,
            address=row.address,
            neighborhood=row.neighborhood,
            city=row.city,
            state=row.state,
            latitude=lat_val,
            longitude=lon_val,
            has_coordinates=lat_val is not None and lon_val is not None,
            distance_meters=dist_m,
            distance_km=dist_km,
            opening_hours=row.opening_hours,
            weekly_hours=row.weekly_hours if isinstance(row.weekly_hours, dict) else None,
            receiving_cost=ReceivingCost(row.receiving_cost),
            receiving_cost_details=row.receiving_cost_details,
            capacity_status=overall_status,
            accepted_materials=accepted,
            verified=True,
            verified_at=row.verified_at,
            updated_at=row.updated_at,
        )

    def _load_accepted_materials_for_points(
        self, point_ids: list[UUID]
    ) -> dict[UUID, list[AcceptedMaterialAvailability]]:
        grouped: dict[UUID, list[AcceptedMaterialAvailability]] = defaultdict(list)
        if not point_ids:
            return grouped

        rows = self._session.execute(
            text(
                """
                SELECT
                    combined.point_id,
                    m.id AS material_id,
                    m.name AS material_name,
                    m.slug AS slug,
                    combined.availability
                FROM (
                    SELECT
                        pc.point_id,
                        pc.material_id,
                        pc.status::text AS availability
                    FROM location.point_capacities pc
                    WHERE pc.point_id = ANY(CAST(:point_ids AS UUID[]))
                    UNION ALL
                    SELECT
                        pam.point_id,
                        pam.material_id,
                        'NOT_INFORMED' AS availability
                    FROM location.point_accepted_materials pam
                    WHERE pam.point_id = ANY(CAST(:point_ids AS UUID[]))
                      AND NOT EXISTS (
                          SELECT 1
                          FROM location.point_capacities pc2
                          WHERE pc2.point_id = pam.point_id
                            AND pc2.material_id = pam.material_id
                      )
                ) combined
                JOIN location.materials m ON m.id = combined.material_id
                ORDER BY m.name ASC
                """
            ),
            {"point_ids": [str(pid) for pid in point_ids]},
        ).all()

        for row in rows:
            pid = UUID(str(row.point_id))
            grouped[pid].append(
                AcceptedMaterialAvailability(
                    material_id=UUID(str(row.material_id)),
                    material_name=row.material_name,
                    slug=row.slug,
                    availability=CapacityStatus(row.availability),
                )
            )
        return grouped

    def _find_potential_duplicates(
        self,
        *,
        proposed_name: str,
        proposed_address: str,
        proposed_city: str,
        latitude: float | None,
        longitude: float | None,
    ) -> list[DuplicatePointMatch]:
        has_coords = latitude is not None and longitude is not None
        rows = self._session.execute(
            text(
                """
                SELECT
                    cp.id,
                    cp.name,
                    cp.address,
                    cp.neighborhood,
                    cp.city,
                    cp.state,
                    cp.publication_status::text AS publication_status,
                    CASE
                        WHEN CAST(:has_coords AS BOOLEAN) AND cp.geo_position IS NOT NULL
                        THEN ST_Distance(
                            cp.geo_position,
                            ST_SetSRID(
                                ST_MakePoint(
                                    CAST(:lon AS DOUBLE PRECISION),
                                    CAST(:lat AS DOUBLE PRECISION)
                                ),
                                4326
                            )::geography
                        )
                        ELSE NULL
                    END AS distance_meters
                FROM location.collection_points cp
                WHERE (
                    CAST(:has_coords AS BOOLEAN)
                    AND cp.geo_position IS NOT NULL
                    AND ST_DWithin(
                        cp.geo_position,
                        ST_SetSRID(
                            ST_MakePoint(
                                CAST(:lon AS DOUBLE PRECISION),
                                CAST(:lat AS DOUBLE PRECISION)
                            ),
                            4326
                        )::geography,
                        500.0,
                        true
                    )
                ) OR (
                    LOWER(TRIM(cp.city)) = LOWER(TRIM(CAST(:city AS TEXT)))
                    AND (
                        LOWER(cp.name) LIKE LOWER(CAST(:name_like AS TEXT))
                        OR LOWER(CAST(:proposed_name AS TEXT)) LIKE '%' || LOWER(cp.name) || '%'
                        OR LOWER(cp.address) LIKE LOWER(CAST(:addr_like AS TEXT))
                    )
                )
                ORDER BY distance_meters ASC NULLS LAST, cp.name ASC
                LIMIT 5
                """
            ),
            {
                "has_coords": has_coords,
                "lat": latitude if latitude is not None else 0.0,
                "lon": longitude if longitude is not None else 0.0,
                "city": proposed_city,
                "proposed_name": proposed_name,
                "name_like": f"%{proposed_name}%",
                "addr_like": f"%{proposed_address}%",
            },
        ).all()

        return [
            DuplicatePointMatch(
                point_id=UUID(str(r.id)),
                name=r.name,
                address=r.address,
                neighborhood=r.neighborhood,
                city=r.city,
                state=r.state,
                publication_status=r.publication_status,
                distance_meters=round(float(r.distance_meters), 1)
                if r.distance_meters is not None
                else None,
            )
            for r in rows
        ]

    def _model_to_record(
        self, model: PointSuggestionModel, *, include_matches: bool = True
    ) -> PointSuggestionRecord:
        lat, lon = _extract_suggestion_coords(self._session, model.id)
        linked_name: str | None = None
        if model.linked_point_id is not None:
            linked_name = self._session.execute(
                text(
                    "SELECT name FROM location.collection_points WHERE id = CAST(:pid AS UUID)"
                ),
                {"pid": str(model.linked_point_id)},
            ).scalar_one_or_none()

        matches = (
            self._find_potential_duplicates(
                proposed_name=model.proposed_name,
                proposed_address=model.proposed_address,
                proposed_city=model.proposed_city,
                latitude=lat,
                longitude=lon,
            )
            if include_matches and model.status == SuggestionStatus.PENDING.value
            else []
        )

        return PointSuggestionRecord(
            id=model.id,
            submitted_by_user_id=model.submitted_by_user_id,
            proposed_name=model.proposed_name,
            proposed_address=model.proposed_address,
            proposed_neighborhood=model.proposed_neighborhood,
            proposed_city=model.proposed_city,
            proposed_state=model.proposed_state,
            location_reference=model.location_reference,
            latitude=lat,
            longitude=lon,
            notes=model.notes,
            status=SuggestionStatus(model.status),
            linked_point_id=model.linked_point_id,
            linked_point_name=linked_name,
            admin_review_note=model.admin_review_note,
            reviewed_by=model.reviewed_by,
            reviewed_at=model.reviewed_at,
            created_at=model.created_at,
            updated_at=model.updated_at,
            potential_duplicates=matches,
        )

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
    ) -> PointSuggestionRecord:
        existing_dup = self._session.execute(
            text(
                """
                SELECT id
                FROM location.point_suggestions
                WHERE status = 'PENDING'
                  AND LOWER(TRIM(proposed_name)) = LOWER(TRIM(:name))
                  AND LOWER(TRIM(proposed_address)) = LOWER(TRIM(:address))
                  AND LOWER(TRIM(proposed_city)) = LOWER(TRIM(:city))
                LIMIT 1
                """
            ),
            {"name": proposed_name, "address": proposed_address, "city": proposed_city},
        ).scalar_one_or_none()
        if existing_dup is not None:
            raise DuplicateSuggestionError(
                "Já existe uma sugestão pendente semelhante para este endereço nesta cidade."
            )

        model = PointSuggestionModel(
            id=suggestion_id,
            submitted_by_user_id=submitted_by_user_id,
            proposed_name=proposed_name,
            proposed_address=proposed_address,
            proposed_neighborhood=proposed_neighborhood,
            proposed_city=proposed_city,
            proposed_state=proposed_state,
            location_reference=location_reference,
            geo_position=(
                None
                if latitude is None or longitude is None
                else func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326)
            ),
            notes=notes,
            status=SuggestionStatus.PENDING.value,
            created_at=now,
            updated_at=now,
        )
        self._session.add(model)
        self._session.flush()
        return self._model_to_record(model, include_matches=True)

    def list_suggestions(
        self,
        *,
        status_filter: SuggestionStatus | None = None,
    ) -> list[PointSuggestionRecord]:
        stmt = select(PointSuggestionModel).order_by(PointSuggestionModel.created_at.desc())
        if status_filter is not None:
            stmt = stmt.where(PointSuggestionModel.status == status_filter.value)
        models = self._session.execute(stmt.limit(100)).scalars().all()
        return [self._model_to_record(m, include_matches=True) for m in models]

    def approve_suggestion(
        self,
        *,
        suggestion_id: UUID,
        action: SuggestionApprovalAction,
        existing_point_id: UUID | None,
        review_note: str | None,
        reviewer_user_id: UUID,
        now: datetime,
    ) -> PointSuggestionRecord:
        model = self._session.execute(
            select(PointSuggestionModel)
            .where(PointSuggestionModel.id == suggestion_id)
            .with_for_update()
        ).scalar_one_or_none()
        if model is None:
            raise SuggestionNotFoundError()
        if model.status != SuggestionStatus.PENDING.value:
            raise SuggestionAlreadyDecidedError()

        lat, lon = _extract_suggestion_coords(self._session, model.id)

        if action == SuggestionApprovalAction.LINK_EXISTING:
            if existing_point_id is None:
                raise InvalidSuggestionError(
                    "Informe o identificador do ponto existente para vincular esta sugestão."
                )
            point_exists = self._session.execute(
                text("SELECT id FROM location.collection_points WHERE id = CAST(:pid AS UUID)"),
                {"pid": str(existing_point_id)},
            ).scalar_one_or_none()
            if point_exists is None:
                raise SearchPointNotFoundError("Ponto existente selecionado não foi encontrado.")
            target_point_id = existing_point_id
        else:
            # Cria ponto exclusivamente em DRAFT e sem atribuir gestor
            from uuid import uuid4

            target_point_id = uuid4()
            self._session.execute(
                text(
                    """
                    INSERT INTO location.collection_points (
                        id, name, address, neighborhood, city, state,
                        geo_position, opening_hours, receiving_cost,
                        publication_status, verified_at, verified_by,
                        created_at, updated_at
                    ) VALUES (
                        CAST(:pid AS UUID),
                        :name,
                        :address,
                        :neighborhood,
                        :city,
                        :state,
                        CASE
                            WHEN CAST(:has_coords AS BOOLEAN)
                            THEN ST_SetSRID(
                                ST_MakePoint(
                                    CAST(:lon AS DOUBLE PRECISION),
                                    CAST(:lat AS DOUBLE PRECISION)
                                ),
                                4326
                            )::geography
                            ELSE NULL
                        END,
                        'Não informado',
                        'NOT_INFORMED',
                        :pub_status,
                        NULL,
                        NULL,
                        :now_ts,
                        :now_ts
                    )
                    """
                ),
                {
                    "pid": str(target_point_id),
                    "name": model.proposed_name,
                    "address": model.proposed_address,
                    "neighborhood": model.proposed_neighborhood,
                    "city": model.proposed_city,
                    "state": model.proposed_state,
                    "has_coords": lat is not None and lon is not None,
                    "lat": lat if lat is not None else 0.0,
                    "lon": lon if lon is not None else 0.0,
                    "pub_status": PublicationStatus.DRAFT.value,
                    "now_ts": now,
                },
            )

        model.linked_point_id = target_point_id
        model.status = SuggestionStatus.APPROVED.value
        model.admin_review_note = review_note
        model.reviewed_by = reviewer_user_id
        model.reviewed_at = now
        model.updated_at = now
        self._session.flush()
        return self._model_to_record(model, include_matches=False)

    def reject_suggestion(
        self,
        *,
        suggestion_id: UUID,
        review_note: str,
        reviewer_user_id: UUID,
        now: datetime,
    ) -> PointSuggestionRecord:
        model = self._session.execute(
            select(PointSuggestionModel)
            .where(PointSuggestionModel.id == suggestion_id)
            .with_for_update()
        ).scalar_one_or_none()
        if model is None:
            raise SuggestionNotFoundError()
        if model.status != SuggestionStatus.PENDING.value:
            raise SuggestionAlreadyDecidedError()

        model.status = SuggestionStatus.REJECTED.value
        model.admin_review_note = review_note
        model.reviewed_by = reviewer_user_id
        model.reviewed_at = now
        model.updated_at = now
        self._session.flush()
        return self._model_to_record(model, include_matches=False)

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
        self._session.execute(
            text(
                """
                INSERT INTO shared.outbox_events (
                    id, aggregate_type, aggregate_id, event_type, payload_json, occurred_at
                ) VALUES (
                    CAST(:id AS UUID),
                    :agg_type,
                    CAST(:agg_id AS UUID),
                    :event_type,
                    CAST(:payload AS jsonb),
                    :occurred_at
                )
                """
            ),
            {
                "id": str(event_id),
                "agg_type": aggregate_type,
                "agg_id": str(aggregate_id),
                "event_type": event_type,
                "payload": json.dumps(payload_json),
                "occurred_at": occurred_at,
            },
        )
