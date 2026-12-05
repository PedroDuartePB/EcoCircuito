from __future__ import annotations

import hmac
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, cast
from uuid import UUID, uuid4

from sqlalchemy import CursorResult, delete, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.modules.registry.domain.entities import (
    CANCELLABLE_DISPOSAL_STATUSES,
    DEFAULT_REFERENCE_TIMEZONE,
    VALIDATABLE_DISPOSAL_STATUSES,
    AnonymousDisposalRecord,
    CitizenDailyQuotaStatus,
    CitizenDisposalView,
    CitizenHistoryResult,
    CitizenPersonalIndicators,
    CitizenPointsLedgerEntry,
    CitizenPointsSummary,
    ConferenceMode,
    DisposalClaimed,
    DisposalClaimResult,
    DisposalItemView,
    DisposalLimitPolicy,
    DisposalLinkOrigin,
    DisposalReceiptConfirmed,
    DisposalReceiptRejected,
    DisposalReversedWithAudit,
    DisposalSourceOrigin,
    DisposalStatus,
    DisposalValidationEntry,
    EligiblePointMaterialSummary,
    ItemValidationStatus,
    ManagerDisposalView,
    ManagerItemValidationInput,
    ManagerValidationResult,
    MaterialCatalogSummary,
    MaterialImpactAggregate,
    MaterialScoringRule,
    MaterialUnit,
    NormalizedDisposalItem,
    PointsLedgerEntryType,
    PublicImpactSummary,
    PublicProtocolLookupView,
    ScoringProgramPolicy,
    UnitTotalsAggregate,
    ValidationDecision,
    calculate_item_awarded_points,
    normalize_and_validate_quantity,
)
from app.modules.registry.domain.errors import (
    DailyQuotaExceededError,
    DisposalClaimDeniedError,
    DisposalRecordNotFoundError,
    DisposalStatusTransitionError,
    DisposalValidationPermissionError,
    InsufficientPointsBalanceError,
    InvalidDisposalSubmissionError,
)
from app.modules.registry.infrastructure.models import (
    CitizenDailyProtocolQuotaModel,
    CitizenDisposalLinkModel,
    CitizenPointsLedgerModel,
    DisposalClaimTokenModel,
    DisposalIdempotencyModel,
    DisposalItemModel,
    DisposalLimitPolicyModel,
    DisposalRecordModel,
    DisposalValidationItemModel,
    DisposalValidationModel,
    ScoringProgramConfigModel,
    ScoringRuleModel,
)
from app.shared.domain.events import DomainEvent


def _serialize_event_payload(event: DomainEvent) -> str:
    payload: dict[str, Any] = {}
    for field_name in event.__dataclass_fields__:
        val = getattr(event, field_name)
        payload[field_name] = str(val) if isinstance(val, (UUID, datetime)) else val
    return json.dumps(payload, ensure_ascii=False)


def _insert_outbox_events(
    session: Session,
    *,
    aggregate_type: str,
    aggregate_id: UUID,
    events: tuple[DomainEvent, ...],
) -> None:
    stmt = text(
        """
        INSERT INTO shared.outbox_events (
            id,
            event_type,
            aggregate_type,
            aggregate_id,
            payload_json,
            occurred_at
        ) VALUES (
            :id,
            :event_type,
            :aggregate_type,
            :aggregate_id,
            CAST(:payload_json AS jsonb),
            :occurred_at
        )
        """
    )
    for event in events:
        session.execute(
            stmt,
            {
                "id": event.event_id,
                "event_type": event.event_type,
                "aggregate_type": aggregate_type,
                "aggregate_id": aggregate_id,
                "payload_json": _serialize_event_payload(event),
                "occurred_at": event.occurred_at,
            },
        )


def _load_validations_for_disposals(
    session: Session, disposal_ids: list[UUID]
) -> dict[UUID, tuple[DisposalValidationEntry, ...]]:
    if not disposal_ids:
        return {}
    rows = session.scalars(
        select(DisposalValidationModel)
        .where(DisposalValidationModel.disposal_record_id.in_(disposal_ids))
        .order_by(DisposalValidationModel.validated_at.desc())
    ).all()
    grouped: dict[UUID, list[DisposalValidationEntry]] = {}
    for row in rows:
        grouped.setdefault(row.disposal_record_id, []).append(row.to_domain())
    return {k: tuple(v) for k, v in grouped.items()}


def _load_items_for_disposals(
    session: Session, disposal_ids: list[UUID]
) -> dict[UUID, tuple[DisposalItemView, ...]]:
    if not disposal_ids:
        return {}
    rows = session.execute(
        text(
            """
            SELECT
                di.id,
                di.disposal_record_id,
                di.line_order,
                di.material_id,
                m.name AS material_name,
                m.slug AS material_slug,
                m.default_unit::text AS material_default_unit,
                di.declared_item_count,
                di.declared_measurement_value,
                di.declared_measurement_unit::text AS declared_measurement_unit,
                di.received_item_count,
                di.received_measurement_value,
                di.received_measurement_unit::text AS received_measurement_unit,
                di.item_status,
                di.validation_note
            FROM registry.disposal_items di
            JOIN location.materials m ON m.id = di.material_id
            WHERE di.disposal_record_id = ANY(:ids)
            ORDER BY di.disposal_record_id, di.line_order ASC
            """
        ),
        {"ids": disposal_ids},
    ).mappings().all()

    grouped: dict[UUID, list[DisposalItemView]] = {}
    for r in rows:
        grouped.setdefault(r["disposal_record_id"], []).append(
            DisposalItemView(
                id=r["id"],
                disposal_record_id=r["disposal_record_id"],
                line_order=int(r["line_order"]),
                material_id=r["material_id"],
                material_name=r["material_name"],
                material_slug=r["material_slug"],
                material_default_unit=MaterialUnit(r["material_default_unit"]),
                declared_item_count=(
                    int(r["declared_item_count"])
                    if r["declared_item_count"] is not None
                    else None
                ),
                declared_measurement_value=(
                    Decimal(r["declared_measurement_value"]).quantize(Decimal("0.01"))
                    if r["declared_measurement_value"] is not None
                    else None
                ),
                declared_measurement_unit=(
                    MaterialUnit(r["declared_measurement_unit"])
                    if r["declared_measurement_unit"] is not None
                    else None
                ),
                received_item_count=(
                    int(r["received_item_count"])
                    if r["received_item_count"] is not None
                    else None
                ),
                received_measurement_value=(
                    Decimal(r["received_measurement_value"]).quantize(Decimal("0.01"))
                    if r["received_measurement_value"] is not None
                    else None
                ),
                received_measurement_unit=(
                    MaterialUnit(r["received_measurement_unit"])
                    if r["received_measurement_unit"] is not None
                    else None
                ),
                item_status=ItemValidationStatus(r["item_status"]),
                validation_note=r["validation_note"],
            )
        )
    return {k: tuple(v) for k, v in grouped.items()}


def _limit_policy_row_to_domain(row: DisposalLimitPolicyModel | None) -> DisposalLimitPolicy:
    if row is None:
        return DisposalLimitPolicy(
            max_protocols_per_citizen_per_day=1,
            max_material_lines_per_protocol=5,
            max_unit_count_per_material=10,
            max_kg_per_material=Decimal("10.00"),
            max_liter_per_material=Decimal("10.00"),
            reference_timezone=DEFAULT_REFERENCE_TIMEZONE,
            anonymous_session_max_per_day=3,
            policy_notes=(
                "Limites iniciais MVP do EcoCircuito para prevenção de abuso "
                "e organização operacional (não constituem padrões legais)."
            ),
            updated_at=datetime.now(UTC),
        )
    return DisposalLimitPolicy(
        max_protocols_per_citizen_per_day=int(row.max_protocols_per_citizen_per_day),
        max_material_lines_per_protocol=int(row.max_material_lines_per_protocol),
        max_unit_count_per_material=int(row.max_unit_count_per_material),
        max_kg_per_material=Decimal(row.max_kg_per_material).quantize(Decimal("0.01")),
        max_liter_per_material=Decimal(row.max_liter_per_material).quantize(Decimal("0.01")),
        reference_timezone=row.reference_timezone,
        anonymous_session_max_per_day=int(row.anonymous_session_max_per_day),
        policy_notes=row.policy_notes,
        updated_at=row.updated_at,
    )


def _acquire_scoring_slot_or_mark_ineligible(
    session: Session,
    *,
    disposal: DisposalRecordModel,
    user_id: UUID,
    now: datetime,
) -> bool:
    """Garante atomicamente no máximo 1 protocolo elegível à pontuação por dia local."""
    session.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
        {"lock_key": f"score:{user_id}:{disposal.reference_local_date.isoformat()}"},
    )
    existing_slot = session.scalar(
        select(CitizenDailyProtocolQuotaModel).where(
            CitizenDailyProtocolQuotaModel.user_id == user_id,
            CitizenDailyProtocolQuotaModel.reference_local_date == disposal.reference_local_date,
            CitizenDailyProtocolQuotaModel.quota_kind == "SCORING_ELIGIBLE",
            CitizenDailyProtocolQuotaModel.slot_number == 1,
        )
    )
    if existing_slot is not None and existing_slot.disposal_record_id != disposal.id:
        disposal.points_eligible = False
        return False

    if existing_slot is None:
        session.add(
            CitizenDailyProtocolQuotaModel(
                id=uuid4(),
                user_id=user_id,
                reference_local_date=disposal.reference_local_date,
                quota_kind="SCORING_ELIGIBLE",
                slot_number=1,
                disposal_record_id=disposal.id,
                created_at=now,
            )
        )
        session.flush()
    disposal.points_eligible = True
    return True


def _try_credit_points_for_confirmed_disposal(
    session: Session,
    *,
    disposal: DisposalRecordModel,
    actor_user_id: UUID | None,
    now: datetime,
) -> tuple[Decimal, str]:
    """Credita pontos de forma idempotente (máx 1 protocolo por dia local de origem)."""
    if disposal.status != DisposalStatus.VERIFIED_RECEIPT.value:
        return Decimal("0.00"), "NOT_ELIGIBLE_STATUS"

    link = session.scalar(
        select(CitizenDisposalLinkModel).where(
            CitizenDisposalLinkModel.disposal_record_id == disposal.id
        )
    )
    if link is None:
        return Decimal("0.00"), "UNLINKED_ANONYMOUS"

    config = session.scalar(
        select(ScoringProgramConfigModel).where(ScoringProgramConfigModel.id == 1)
    )
    if config is None or not config.is_active:
        return Decimal("0.00"), "PROGRAM_INACTIVE"

    idem_key = f"credit:{disposal.id}"
    already = session.scalar(
        select(CitizenPointsLedgerModel).where(
            CitizenPointsLedgerModel.idempotency_key == idem_key
        )
    )
    if already is not None:
        return Decimal("0.00"), "ALREADY_CREDITED"

    item_rows = session.execute(
        text(
            """
            SELECT
                di.id,
                di.material_id,
                m.default_unit::text AS default_unit,
                di.received_item_count,
                di.received_measurement_value,
                di.received_measurement_unit::text AS received_measurement_unit,
                di.item_status,
                sr.points_per_unit,
                sr.is_enabled
            FROM registry.disposal_items di
            JOIN location.materials m ON m.id = di.material_id
            LEFT JOIN registry.scoring_rules sr ON sr.material_id = di.material_id
            WHERE di.disposal_record_id = :did
              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
            ORDER BY di.line_order ASC
            """
        ),
        {"did": disposal.id},
    ).mappings().all()

    total_points = Decimal("0.00")
    item_snapshots: list[dict[str, Any]] = []
    weight_missing_for_kg_rule = False

    for row in item_rows:
        rule_unit = MaterialUnit(row["default_unit"])
        pts_per_unit = Decimal(row["points_per_unit"] or 0)
        rule_enabled = bool(row["is_enabled"])
        rec_count = (
            int(row["received_item_count"]) if row["received_item_count"] is not None else None
        )
        rec_measure = (
            Decimal(row["received_measurement_value"])
            if row["received_measurement_value"] is not None
            else None
        )
        rec_measure_unit = (
            MaterialUnit(row["received_measurement_unit"])
            if row["received_measurement_unit"] is not None
            else None
        )

        item_pts, skip_reason = calculate_item_awarded_points(
            is_program_active=bool(config.is_active),
            is_rule_enabled=rule_enabled,
            points_per_unit=pts_per_unit,
            rule_unit=rule_unit,
            received_item_count=rec_count,
            received_measurement_value=rec_measure,
            received_measurement_unit=rec_measure_unit,
        )
        if skip_reason == "WEIGHT_NOT_MEASURED_FOR_KG_RULE":
            weight_missing_for_kg_rule = True
        total_points += item_pts
        item_snapshots.append(
            {
                "material_id": str(row["material_id"]),
                "rule_unit": rule_unit.value,
                "received_item_count": rec_count,
                "received_measurement_value": str(rec_measure) if rec_measure is not None else None,
                "received_measurement_unit": (
                    rec_measure_unit.value if rec_measure_unit is not None else None
                ),
                "points_per_unit": str(pts_per_unit),
                "awarded_points": str(item_pts),
                "skip_reason": skip_reason,
            }
        )

    total_points = total_points.quantize(Decimal("0.01"))
    if total_points <= Decimal("0.00"):
        if weight_missing_for_kg_rule:
            return Decimal("0.00"), "WEIGHT_NOT_MEASURED_FOR_KG_RULE"
        return Decimal("0.00"), "RULE_DISABLED_OR_ZERO"

    try:
        slot_ok = _acquire_scoring_slot_or_mark_ineligible(
            session,
            disposal=disposal,
            user_id=link.user_id,
            now=now,
        )
    except IntegrityError:
        disposal.points_eligible = False
        return Decimal("0.00"), "DAILY_SCORING_QUOTA_REACHED"

    if not slot_ok:
        return Decimal("0.00"), "DAILY_SCORING_QUOTA_REACHED"

    snapshot = {
        "program_active": True,
        "reference_local_date": disposal.reference_local_date.isoformat(),
        "items": item_snapshots,
        "calculated_points": str(total_points),
    }
    session.add(
        CitizenPointsLedgerModel(
            id=uuid4(),
            user_id=link.user_id,
            disposal_record_id=disposal.id,
            entry_type=PointsLedgerEntryType.CREDIT_CONFIRMED_DISPOSAL.value,
            points_delta=total_points,
            idempotency_key=idem_key,
            rule_snapshot_json=snapshot,
            reason=(
                f"Crédito por recebimento confirmado ({disposal.receipt_prefix}) "
                f"— data base {disposal.reference_local_date.isoformat()}."
            ),
            created_by_user_id=actor_user_id,
            created_at=now,
        )
    )
    return total_points, "CREDITED"


class SqlAlchemyDisposalRepository:
    """Repositório PostgreSQL para registry mantendo isolamento modular."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def get_point_eligibility(self, point_id: UUID) -> EligiblePointMaterialSummary | None:
        with self._session_factory() as session:
            point_row = session.execute(
                text(
                    """
                    SELECT id, name, publication_status::text AS publication_status
                    FROM location.collection_points
                    WHERE id = :point_id
                    """
                ),
                {"point_id": point_id},
            ).mappings().one_or_none()

            if point_row is None:
                return None

            accepted_rows = session.execute(
                text(
                    """
                    SELECT material_id FROM location.point_capacities
                    WHERE point_id = :point_id
                    UNION
                    SELECT material_id FROM location.point_accepted_materials
                    WHERE point_id = :point_id
                    """
                ),
                {"point_id": point_id},
            ).scalars().all()

            return EligiblePointMaterialSummary(
                point_id=point_row["id"],
                point_name=point_row["name"],
                is_verified=point_row["publication_status"] == "VERIFIED",
                accepted_material_ids=frozenset(accepted_rows),
            )

    def is_manager_assigned_to_point(self, *, user_id: UUID, point_id: UUID) -> bool:
        with self._session_factory() as session:
            found = session.execute(
                text(
                    """
                    SELECT 1
                    FROM location.point_managers
                    WHERE point_id = :point_id AND user_id = :user_id
                    """
                ),
                {"point_id": point_id, "user_id": user_id},
            ).scalar_one_or_none()
            return found is not None

    def get_material_summary(self, material_id: UUID) -> MaterialCatalogSummary | None:
        with self._session_factory() as session:
            row = session.execute(
                text(
                    """
                    SELECT id, slug, name, default_unit::text AS default_unit
                    FROM location.materials
                    WHERE id = :material_id
                    """
                ),
                {"material_id": material_id},
            ).mappings().one_or_none()
            if row is None:
                return None
            return MaterialCatalogSummary(
                material_id=row["id"],
                slug=row["slug"],
                name=row["name"],
                default_unit=MaterialUnit(row["default_unit"]),
            )

    def find_by_idempotency_key(
        self, idempotency_key: str
    ) -> tuple[str, AnonymousDisposalRecord, str, str, bool] | None:
        with self._session_factory() as session:
            idem_model = session.scalar(
                select(DisposalIdempotencyModel).where(
                    DisposalIdempotencyModel.idempotency_key == idempotency_key
                )
            )
            if idem_model is None:
                return None

            record_model = session.scalar(
                select(DisposalRecordModel).where(
                    DisposalRecordModel.id == idem_model.disposal_record_id
                )
            )
            if record_model is None:
                return None

            meta = session.execute(
                text(
                    """
                    SELECT
                        cp.name AS point_name,
                        m.name AS material_name,
                        EXISTS (
                            SELECT 1 FROM registry.citizen_disposal_links cdl
                            WHERE cdl.disposal_record_id = :disposal_id
                        ) AS is_linked
                    FROM location.collection_points cp
                    JOIN location.materials m ON m.id = :material_id
                    WHERE cp.id = :point_id
                    """
                ),
                {
                    "disposal_id": record_model.id,
                    "point_id": record_model.point_id,
                    "material_id": record_model.material_id,
                },
            ).mappings().one_or_none()

            point_name = meta["point_name"] if meta else "Ponto de coleta"
            material_name = meta["material_name"] if meta else "Material"
            is_linked = bool(meta["is_linked"]) if meta else False
            items_map = _load_items_for_disposals(session, [record_model.id])
            domain_rec = record_model.to_domain()
            object.__setattr__(domain_rec, "items", items_map.get(record_model.id, ()))
            return (
                idem_model.request_fingerprint,
                domain_rec,
                point_name,
                material_name,
                is_linked,
            )

    def get_limit_policy(self) -> DisposalLimitPolicy:
        with self._session_factory() as session:
            row = session.scalar(
                select(DisposalLimitPolicyModel).where(DisposalLimitPolicyModel.id == 1)
            )
            return _limit_policy_row_to_domain(row)

    def get_citizen_daily_quota_status(
        self,
        *,
        user_id: UUID,
        reference_local_date: date,
        policy: DisposalLimitPolicy,
    ) -> CitizenDailyQuotaStatus:
        with self._session_factory() as session:
            created_today = int(
                session.execute(
                    text(
                        """
                        SELECT COUNT(*)
                        FROM registry.citizen_daily_protocol_quotas
                        WHERE user_id = :uid
                          AND reference_local_date = :ref_date
                          AND quota_kind = 'DIRECT_SUBMIT'
                        """
                    ),
                    {"uid": user_id, "ref_date": reference_local_date},
                ).scalar_one()
            )
            scoring_used = int(
                session.execute(
                    text(
                        """
                        SELECT COUNT(*)
                        FROM registry.citizen_daily_protocol_quotas
                        WHERE user_id = :uid
                          AND reference_local_date = :ref_date
                          AND quota_kind = 'SCORING_ELIGIBLE'
                        """
                    ),
                    {"uid": user_id, "ref_date": reference_local_date},
                ).scalar_one()
            )
            return CitizenDailyQuotaStatus(
                reference_local_date=reference_local_date,
                reference_timezone=policy.reference_timezone,
                max_protocols_per_day=policy.max_protocols_per_citizen_per_day,
                protocols_created_today=created_today,
                remaining_protocols_today=max(
                    0, policy.max_protocols_per_citizen_per_day - created_today
                ),
                scoring_slot_available_today=scoring_used == 0,
            )

    def update_limit_policy(
        self,
        *,
        actor_user_id: UUID,
        max_protocols_per_citizen_per_day: int,
        max_material_lines_per_protocol: int,
        max_unit_count_per_material: int,
        max_kg_per_material: Decimal,
        max_liter_per_material: Decimal,
        reference_timezone: str,
        anonymous_session_max_per_day: int,
        policy_notes: str,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> DisposalLimitPolicy:
        with self._session_factory() as session:
            with session.begin():
                row = session.scalar(
                    select(DisposalLimitPolicyModel).where(DisposalLimitPolicyModel.id == 1)
                )
                if row is None:
                    row = DisposalLimitPolicyModel(
                        id=1,
                        max_protocols_per_citizen_per_day=max_protocols_per_citizen_per_day,
                        max_material_lines_per_protocol=max_material_lines_per_protocol,
                        max_unit_count_per_material=max_unit_count_per_material,
                        max_kg_per_material=max_kg_per_material,
                        max_liter_per_material=max_liter_per_material,
                        reference_timezone=reference_timezone,
                        anonymous_session_max_per_day=anonymous_session_max_per_day,
                        policy_notes=policy_notes,
                        updated_by=actor_user_id,
                        updated_at=now,
                    )
                    session.add(row)
                else:
                    row.max_protocols_per_citizen_per_day = max_protocols_per_citizen_per_day
                    row.max_material_lines_per_protocol = max_material_lines_per_protocol
                    row.max_unit_count_per_material = max_unit_count_per_material
                    row.max_kg_per_material = max_kg_per_material
                    row.max_liter_per_material = max_liter_per_material
                    row.reference_timezone = reference_timezone
                    row.anonymous_session_max_per_day = anonymous_session_max_per_day
                    row.policy_notes = policy_notes
                    row.updated_by = actor_user_id
                    row.updated_at = now
                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_limit_policy",
                    aggregate_id=UUID("00000000-0000-4000-8000-000000000002"),
                    events=events,
                )
        return self.get_limit_policy()

    def create_disposal_record(
        self,
        *,
        record_id: UUID,
        point_id: UUID,
        items: tuple[NormalizedDisposalItem, ...],
        considered_reuse: bool,
        acknowledged_data_safety_guidance: bool,
        notes: str | None,
        receipt_hash: str,
        receipt_prefix: str,
        initial_status: DisposalStatus,
        source_origin: DisposalSourceOrigin,
        created_by_manager_id: UUID | None,
        expires_at: datetime | None,
        validated_at: datetime | None,
        reference_timezone: str,
        reference_local_date: date,
        is_exceptional_over_limit: bool,
        exceptional_limit_reason: str | None,
        link_user_id: UUID | None,
        link_origin: DisposalLinkOrigin | None,
        max_protocols_per_day: int,
        anon_session_hash: str | None,
        anonymous_session_max_per_day: int,
        claim_token_hash: str | None,
        claim_token_expires_at: datetime | None,
        immediate_validation: tuple[UUID, ConferenceMode, str | None] | None,
        idempotency_key: str | None,
        request_fingerprint: str | None,
        events: tuple[DomainEvent, ...],
    ) -> AnonymousDisposalRecord:
        primary_item = items[0]
        now_ts = datetime.now(UTC)

        with self._session_factory() as session:
            with session.begin():
                quota_slot_number: int | None = None
                if (
                    source_origin == DisposalSourceOrigin.WEB_AUTHENTICATED
                    and link_user_id is not None
                ):
                    session.execute(
                        text("SELECT id FROM auth.users WHERE id = :uid FOR UPDATE"),
                        {"uid": link_user_id},
                    )
                    session.execute(
                        text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
                        {
                            "lock_key": (
                                f"submit:{link_user_id}:{reference_local_date.isoformat()}"
                            )
                        },
                    )
                    existing_count = int(
                        session.execute(
                            text(
                                """
                                SELECT COUNT(*)
                                FROM registry.citizen_daily_protocol_quotas
                                WHERE user_id = :uid
                                  AND reference_local_date = :ref_date
                                  AND quota_kind = 'DIRECT_SUBMIT'
                                """
                            ),
                            {"uid": link_user_id, "ref_date": reference_local_date},
                        ).scalar_one()
                    )
                    if existing_count >= max_protocols_per_day:
                        raise DailyQuotaExceededError(
                            (
                                f"Sua conta já atingiu o limite diário de {max_protocols_per_day} "
                                f"protocolo(s) em {reference_local_date.strftime('%d/%m/%Y')} "
                                f"({reference_timezone}). Cancelamentos não liberam novo envio."
                            ),
                            code="DAILY_PROTOCOL_QUOTA_EXCEEDED",
                        )
                    quota_slot_number = existing_count + 1
                elif (
                    source_origin == DisposalSourceOrigin.WEB_ANONYMOUS
                    and anon_session_hash is not None
                ):
                    new_count = int(
                        session.execute(
                            text(
                                """
                                INSERT INTO registry.anonymous_session_quotas (
                                    session_hash,
                                    reference_local_date,
                                    submission_count,
                                    updated_at
                                ) VALUES (:sh, :ref_date, 1, :now_ts)
                                ON CONFLICT (session_hash, reference_local_date)
                                DO UPDATE SET
                                    submission_count =
                                        registry.anonymous_session_quotas.submission_count + 1,
                                    updated_at = :now_ts
                                RETURNING submission_count
                                """
                            ),
                            {
                                "sh": anon_session_hash,
                                "ref_date": reference_local_date,
                                "now_ts": now_ts,
                            },
                        ).scalar_one()
                    )
                    if new_count > anonymous_session_max_per_day:
                        raise DailyQuotaExceededError(
                            (
                                f"Sessão anônima atingiu a proteção de "
                                f"{anonymous_session_max_per_day} protocolos por dia local. "
                                "Entre em uma conta ou tente novamente no próximo dia."
                            ),
                            code="ANONYMOUS_SESSION_QUOTA_EXCEEDED",
                        )

                model = DisposalRecordModel(
                    id=record_id,
                    point_id=point_id,
                    material_id=primary_item.material_id,
                    quantity=primary_item.legacy_quantity,
                    unit=primary_item.legacy_unit.value,
                    considered_reuse=considered_reuse,
                    acknowledged_data_safety_guidance=acknowledged_data_safety_guidance,
                    notes=notes,
                    receipt_hash=receipt_hash,
                    receipt_prefix=receipt_prefix,
                    status=initial_status.value,
                    source_origin=source_origin.value,
                    created_by_manager_id=created_by_manager_id,
                    expires_at=expires_at,
                    validated_at=validated_at,
                    reference_timezone=reference_timezone,
                    reference_local_date=reference_local_date,
                    items_count=len(items),
                    is_exceptional_over_limit=is_exceptional_over_limit,
                    exceptional_limit_reason=exceptional_limit_reason,
                    points_eligible=True,
                )
                session.add(model)
                session.flush()

                created_item_models: list[DisposalItemModel] = []
                is_immediate_confirmed = (
                    immediate_validation is not None and validated_at is not None
                )
                for idx, item in enumerate(items, start=1):
                    item_model = DisposalItemModel(
                        id=uuid4(),
                        disposal_record_id=record_id,
                        line_order=idx,
                        material_id=item.material_id,
                        declared_item_count=item.declared_item_count,
                        declared_measurement_value=item.declared_measurement_value,
                        declared_measurement_unit=(
                            item.declared_measurement_unit.value
                            if item.declared_measurement_unit is not None
                            else None
                        ),
                        received_item_count=(
                            item.declared_item_count if is_immediate_confirmed else None
                        ),
                        received_measurement_value=(
                            item.declared_measurement_value if is_immediate_confirmed else None
                        ),
                        received_measurement_unit=(
                            item.declared_measurement_unit.value
                            if is_immediate_confirmed and item.declared_measurement_unit is not None
                            else None
                        ),
                        item_status=(
                            ItemValidationStatus.CONFIRMED.value
                            if is_immediate_confirmed
                            else ItemValidationStatus.PENDING.value
                        ),
                        validation_note=None,
                    )
                    session.add(item_model)
                    created_item_models.append(item_model)
                session.flush()

                if link_user_id is not None and link_origin is not None:
                    session.add(
                        CitizenDisposalLinkModel(
                            id=uuid4(),
                            user_id=link_user_id,
                            disposal_record_id=record_id,
                            link_origin=link_origin.value,
                        )
                    )
                    if quota_slot_number is not None:
                        session.add(
                            CitizenDailyProtocolQuotaModel(
                                id=uuid4(),
                                user_id=link_user_id,
                                reference_local_date=reference_local_date,
                                quota_kind="DIRECT_SUBMIT",
                                slot_number=quota_slot_number,
                                disposal_record_id=record_id,
                                created_at=now_ts,
                            )
                        )
                        try:
                            session.flush()
                        except IntegrityError as exc:
                            raise DailyQuotaExceededError(
                                (
                                    "Limite diário de criação simultânea atingido para esta conta "
                                    f"em {reference_local_date.strftime('%d/%m/%Y')}."
                                ),
                                code="DAILY_PROTOCOL_QUOTA_EXCEEDED",
                            ) from exc

                if claim_token_hash is not None and claim_token_expires_at is not None:
                    session.add(
                        DisposalClaimTokenModel(
                            id=uuid4(),
                            disposal_record_id=record_id,
                            claim_token_hash=claim_token_hash,
                            expires_at=claim_token_expires_at,
                        )
                    )

                all_events: list[DomainEvent] = list(events)
                if immediate_validation is not None and validated_at is not None:
                    val_user_id, conf_mode, admin_note = immediate_validation
                    val_id = uuid4()
                    session.add(
                        DisposalValidationModel(
                            id=val_id,
                            disposal_record_id=record_id,
                            point_id=point_id,
                            validator_user_id=val_user_id,
                            decision=ValidationDecision.CONFIRMED.value,
                            conference_mode=conf_mode.value,
                            declared_quantity=primary_item.legacy_quantity,
                            received_quantity=primary_item.legacy_quantity,
                            unit=primary_item.legacy_unit.value,
                            administrative_note=admin_note,
                            reason=exceptional_limit_reason,
                            source_origin_snapshot=source_origin.value,
                            validated_at=validated_at,
                        )
                    )
                    session.flush()
                    for im in created_item_models:
                        session.add(
                            DisposalValidationItemModel(
                                id=uuid4(),
                                validation_id=val_id,
                                disposal_item_id=im.id,
                                material_id=im.material_id,
                                declared_item_count=im.declared_item_count,
                                declared_measurement_value=im.declared_measurement_value,
                                declared_measurement_unit=im.declared_measurement_unit,
                                received_item_count=im.received_item_count,
                                received_measurement_value=im.received_measurement_value,
                                received_measurement_unit=im.received_measurement_unit,
                                diverged=False,
                                item_decision=ValidationDecision.CONFIRMED.value,
                                note=None,
                            )
                        )
                    all_events.append(
                        DisposalReceiptConfirmed(
                            disposal_id=record_id,
                            point_id=point_id,
                            validator_user_id=val_user_id,
                            received_quantity=str(primary_item.legacy_quantity),
                            conference_mode=conf_mode.value,
                        )
                    )

                if idempotency_key is not None and request_fingerprint is not None:
                    session.add(
                        DisposalIdempotencyModel(
                            id=uuid4(),
                            idempotency_key=idempotency_key,
                            request_fingerprint=request_fingerprint,
                            disposal_record_id=record_id,
                        )
                    )

                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_record",
                    aggregate_id=record_id,
                    events=tuple(all_events),
                )
                session.refresh(model)
                loaded_items = _load_items_for_disposals(session, [record_id])
                domain_rec = model.to_domain()
                object.__setattr__(domain_rec, "items", loaded_items.get(record_id, ()))
                return domain_rec

    def lookup_by_receipt_hash(
        self, receipt_hash: str, *, now: datetime
    ) -> PublicProtocolLookupView | None:
        with self._session_factory() as session:
            row = session.execute(
                text(
                    """
                    SELECT
                        dr.id,
                        cp.name AS point_name,
                        m.name AS material_name,
                        dr.quantity,
                        dr.unit::text AS unit,
                        dr.status::text AS status,
                        dr.source_origin::text AS source_origin,
                        dr.considered_reuse,
                        dr.created_at,
                        dr.validated_at,
                        dr.cancelled_at,
                        dr.expires_at,
                        dr.reference_local_date,
                        dr.reference_timezone,
                        (
                            SELECT dv.received_quantity
                            FROM registry.disposal_validations dv
                            WHERE dv.disposal_record_id = dr.id
                              AND dv.decision = 'CONFIRMED'
                            ORDER BY dv.validated_at DESC
                            LIMIT 1
                        ) AS received_quantity
                    FROM registry.disposal_records dr
                    JOIN location.collection_points cp ON cp.id = dr.point_id
                    JOIN location.materials m ON m.id = dr.material_id
                    WHERE dr.receipt_hash = :receipt_hash
                    """
                ),
                {"receipt_hash": receipt_hash},
            ).mappings().one_or_none()
            if row is None:
                return None

            raw_status = DisposalStatus(row["status"])
            expires_at = row["expires_at"]
            if (
                raw_status in VALIDATABLE_DISPOSAL_STATUSES
                and expires_at is not None
                and expires_at <= now
            ):
                raw_status = DisposalStatus.EXPIRED

            items_map = _load_items_for_disposals(session, [row["id"]])
            return PublicProtocolLookupView(
                point_name=row["point_name"],
                material_name=row["material_name"],
                quantity=Decimal(row["quantity"]),
                unit=MaterialUnit(row["unit"]),
                status=raw_status,
                source_origin=DisposalSourceOrigin(row["source_origin"]),
                considered_reuse=bool(row["considered_reuse"]),
                created_at=row["created_at"],
                validated_at=row["validated_at"],
                cancelled_at=row["cancelled_at"],
                expires_at=expires_at,
                received_quantity=(
                    Decimal(row["received_quantity"])
                    if row["received_quantity"] is not None
                    else None
                ),
                items=items_map.get(row["id"], ()),
                reference_local_date=row["reference_local_date"],
                reference_timezone=row["reference_timezone"],
            )

    def get_public_impact_summary(self) -> PublicImpactSummary:
        with self._session_factory() as session:
            counts = session.execute(
                text(
                    """
                    SELECT
                        COUNT(*) FILTER (
                            WHERE status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ) AS total_active_records,
                        COUNT(*) FILTER (
                            WHERE status = 'REPORTED_UNVERIFIED'
                        ) AS reported_unverified_count,
                        COUNT(*) FILTER (
                            WHERE status = 'PENDING_VALIDATION'
                        ) AS pending_validation_count,
                        COUNT(*) FILTER (
                            WHERE status = 'VERIFIED_RECEIPT'
                        ) AS verified_receipt_count,
                        COUNT(*) FILTER (WHERE status = 'REJECTED') AS rejected_count,
                        COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled_count,
                        COUNT(*) FILTER (WHERE status = 'EXPIRED') AS expired_count,
                        COUNT(*) FILTER (
                            WHERE status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                              AND considered_reuse = true
                        ) AS reuse_considered_count,
                        COUNT(DISTINCT point_id) FILTER (
                            WHERE status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ) AS points_with_reports_count,
                        MIN(created_at) FILTER (
                            WHERE status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ) AS period_start,
                        MAX(created_at) FILTER (
                            WHERE status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ) AS period_end,
                        (
                            SELECT COUNT(*)
                            FROM location.collection_points
                            WHERE publication_status = 'VERIFIED'
                        ) AS active_verified_points_count
                    FROM registry.disposal_records
                    """
                )
            ).mappings().one()

            material_rows = session.execute(
                text(
                    """
                    SELECT
                        m.id AS material_id,
                        m.slug,
                        m.name,
                        m.default_unit::text AS unit,
                        COUNT(DISTINCT dr.id) FILTER (
                            WHERE dr.status IN ('REPORTED_UNVERIFIED', 'PENDING_VALIDATION')
                        ) AS reported_count,
                        COUNT(DISTINCT dr.id) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                        ) AS verified_count,
                        COALESCE(SUM(di.declared_item_count) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ), 0) AS declared_item_count,
                        COALESCE(SUM(di.received_item_count) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                        ), 0) AS verified_item_count,
                        COALESCE(SUM(di.declared_measurement_value) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                              AND di.declared_measurement_unit = 'KG'
                        ), 0) AS declared_kg,
                        COALESCE(SUM(di.received_measurement_value) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                              AND di.received_measurement_unit = 'KG'
                        ), 0) AS verified_kg,
                        COALESCE(SUM(di.declared_measurement_value) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                              AND di.declared_measurement_unit = 'LITER'
                        ), 0) AS declared_liter,
                        COALESCE(SUM(di.received_measurement_value) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                              AND di.received_measurement_unit = 'LITER'
                        ), 0) AS verified_liter
                    FROM location.materials m
                    LEFT JOIN registry.disposal_items di ON di.material_id = m.id
                    LEFT JOIN registry.disposal_records dr ON dr.id = di.disposal_record_id
                    GROUP BY m.id, m.slug, m.name, m.default_unit
                    ORDER BY
                        COUNT(DISTINCT dr.id) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ) DESC,
                        m.name ASC
                    """
                )
            ).mappings().all()

            by_material_list: list[MaterialImpactAggregate] = []
            decl_items_tot = 0
            ver_items_tot = 0
            decl_kg_tot = Decimal("0.00")
            ver_kg_tot = Decimal("0.00")
            decl_liter_tot = Decimal("0.00")
            ver_liter_tot = Decimal("0.00")

            for row in material_rows:
                unit = MaterialUnit(row["unit"])
                d_items = int(row["declared_item_count"] or 0)
                v_items = int(row["verified_item_count"] or 0)
                d_kg = Decimal(row["declared_kg"] or 0).quantize(Decimal("0.01"))
                v_kg = Decimal(row["verified_kg"] or 0).quantize(Decimal("0.01"))
                d_lit = Decimal(row["declared_liter"] or 0).quantize(Decimal("0.01"))
                v_lit = Decimal(row["verified_liter"] or 0).quantize(Decimal("0.01"))

                decl_items_tot += d_items
                ver_items_tot += v_items
                decl_kg_tot += d_kg
                ver_kg_tot += v_kg
                decl_liter_tot += d_lit
                ver_liter_tot += v_lit

                if unit == MaterialUnit.KG:
                    legacy_decl = d_kg
                    legacy_ver = v_kg
                elif unit == MaterialUnit.LITER:
                    legacy_decl = d_lit
                    legacy_ver = v_lit
                else:
                    legacy_decl = Decimal(d_items).quantize(Decimal("0.01"))
                    legacy_ver = Decimal(v_items).quantize(Decimal("0.01"))

                by_material_list.append(
                    MaterialImpactAggregate(
                        material_id=row["material_id"],
                        slug=row["slug"],
                        name=row["name"],
                        unit=unit,
                        reported_count=int(row["reported_count"] or 0),
                        verified_count=int(row["verified_count"] or 0),
                        declared_quantity=legacy_decl,
                        verified_quantity=legacy_ver,
                        declared_item_count=d_items,
                        verified_item_count=v_items,
                        declared_kg=d_kg,
                        verified_kg=v_kg,
                        declared_liter=d_lit,
                        verified_liter=v_lit,
                    )
                )

            return PublicImpactSummary(
                total_active_records=int(counts["total_active_records"] or 0),
                reported_unverified_count=int(counts["reported_unverified_count"] or 0),
                pending_validation_count=int(counts["pending_validation_count"] or 0),
                verified_receipt_count=int(counts["verified_receipt_count"] or 0),
                rejected_count=int(counts["rejected_count"] or 0),
                cancelled_count=int(counts["cancelled_count"] or 0),
                expired_count=int(counts["expired_count"] or 0),
                reuse_considered_count=int(counts["reuse_considered_count"] or 0),
                active_verified_points_count=int(counts["active_verified_points_count"] or 0),
                points_with_reports_count=int(counts["points_with_reports_count"] or 0),
                period_start=counts["period_start"],
                period_end=counts["period_end"],
                generated_at=datetime.now(UTC),
                by_material=tuple(by_material_list),
                totals_by_unit=UnitTotalsAggregate(
                    declared_items_total=decl_items_tot,
                    verified_items_total=ver_items_tot,
                    declared_kg_total=decl_kg_tot.quantize(Decimal("0.01")),
                    verified_kg_total=ver_kg_tot.quantize(Decimal("0.01")),
                    declared_liter_total=decl_liter_tot.quantize(Decimal("0.01")),
                    verified_liter_total=ver_liter_tot.quantize(Decimal("0.01")),
                ),
                methodology_note=(
                    "Protocolos distintos (não itens individuais) separam declarações sem "
                    "conferência, recebimentos confirmados e encerrados. Quantidades por "
                    "unidade, kg e litro são mantidas estritamente separadas."
                ),
            )

    def _row_to_citizen_view(
        self,
        row: Any,
        *,
        latest_validation: DisposalValidationEntry | None = None,
        items: tuple[DisposalItemView, ...] = (),
    ) -> CitizenDisposalView:
        return CitizenDisposalView(
            disposal_id=row["disposal_id"],
            point_id=row["point_id"],
            point_name=row["point_name"],
            point_city=row["point_city"],
            point_state=row["point_state"],
            material_id=row["material_id"],
            material_name=row["material_name"],
            material_slug=row["material_slug"],
            quantity=Decimal(row["quantity"]),
            unit=MaterialUnit(row["unit"]),
            considered_reuse=bool(row["considered_reuse"]),
            acknowledged_data_safety_guidance=bool(row["acknowledged_data_safety_guidance"]),
            notes=row["notes"],
            receipt_prefix=row["receipt_prefix"],
            status=DisposalStatus(row["status"]),
            source_origin=DisposalSourceOrigin(row["source_origin"]),
            link_origin=DisposalLinkOrigin(row["link_origin"]),
            linked_at=row["linked_at"],
            validated_at=row["validated_at"],
            cancelled_at=row["cancelled_at"],
            created_at=row["created_at"],
            latest_validation=latest_validation,
            points_awarded=Decimal(row["points_awarded"] or 0).quantize(Decimal("0.01")),
            items=items,
            reference_local_date=row["reference_local_date"],
            reference_timezone=row["reference_timezone"],
            points_eligible=bool(row["points_eligible"]),
        )

    @staticmethod
    def _list_citizen_history_count_stmt(has_status_filter: bool) -> Any:
        if has_status_filter:
            return text(
                """
                SELECT COUNT(*)
                FROM registry.citizen_disposal_links cdl
                JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
                WHERE cdl.user_id = :user_id
                  AND dr.status = CAST(:status_filter AS registry.disposal_status)
                """
            )
        return text(
            """
            SELECT COUNT(*)
            FROM registry.citizen_disposal_links cdl
            JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
            WHERE cdl.user_id = :user_id
            """
        )

    @staticmethod
    def _list_citizen_history_rows_stmt(has_status_filter: bool) -> Any:
        if has_status_filter:
            return text(
                """
                SELECT
                    dr.id AS disposal_id,
                    dr.point_id,
                    cp.name AS point_name,
                    cp.city AS point_city,
                    cp.state AS point_state,
                    dr.material_id,
                    m.name AS material_name,
                    m.slug AS material_slug,
                    dr.quantity,
                    dr.unit::text AS unit,
                    dr.considered_reuse,
                    dr.acknowledged_data_safety_guidance,
                    dr.notes,
                    dr.receipt_prefix,
                    dr.status::text AS status,
                    dr.source_origin::text AS source_origin,
                    cdl.link_origin::text AS link_origin,
                    cdl.linked_at,
                    dr.validated_at,
                    dr.cancelled_at,
                    dr.created_at,
                    dr.reference_local_date,
                    dr.reference_timezone,
                    dr.points_eligible,
                    COALESCE((
                        SELECT SUM(cpl.points_delta)
                        FROM registry.citizen_points_ledger cpl
                        WHERE cpl.disposal_record_id = dr.id AND cpl.user_id = :user_id
                    ), 0) AS points_awarded
                FROM registry.citizen_disposal_links cdl
                JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
                JOIN location.collection_points cp ON cp.id = dr.point_id
                JOIN location.materials m ON m.id = dr.material_id
                WHERE cdl.user_id = :user_id
                  AND dr.status = CAST(:status_filter AS registry.disposal_status)
                ORDER BY dr.created_at DESC
                LIMIT :limit OFFSET :offset
                """
            )
        return text(
            """
            SELECT
                dr.id AS disposal_id,
                dr.point_id,
                cp.name AS point_name,
                cp.city AS point_city,
                cp.state AS point_state,
                dr.material_id,
                m.name AS material_name,
                m.slug AS material_slug,
                dr.quantity,
                dr.unit::text AS unit,
                dr.considered_reuse,
                dr.acknowledged_data_safety_guidance,
                dr.notes,
                dr.receipt_prefix,
                dr.status::text AS status,
                dr.source_origin::text AS source_origin,
                cdl.link_origin::text AS link_origin,
                cdl.linked_at,
                dr.validated_at,
                dr.cancelled_at,
                dr.created_at,
                dr.reference_local_date,
                dr.reference_timezone,
                dr.points_eligible,
                COALESCE((
                    SELECT SUM(cpl.points_delta)
                    FROM registry.citizen_points_ledger cpl
                    WHERE cpl.disposal_record_id = dr.id AND cpl.user_id = :user_id
                ), 0) AS points_awarded
            FROM registry.citizen_disposal_links cdl
            JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
            JOIN location.collection_points cp ON cp.id = dr.point_id
            JOIN location.materials m ON m.id = dr.material_id
            WHERE cdl.user_id = :user_id
            ORDER BY dr.created_at DESC
            LIMIT :limit OFFSET :offset
            """
        )

    def list_citizen_history(
        self,
        *,
        user_id: UUID,
        status_filter: DisposalStatus | None,
        limit: int,
        offset: int,
    ) -> CitizenHistoryResult:
        with self._session_factory() as session:
            params: dict[str, Any] = {
                "user_id": user_id,
                "limit": limit,
                "offset": offset,
            }
            has_filter = status_filter is not None
            if status_filter is not None:
                params["status_filter"] = status_filter.value

            total = int(
                session.execute(
                    self._list_citizen_history_count_stmt(has_filter),
                    params,
                ).scalar_one()
            )
            rows = session.execute(
                self._list_citizen_history_rows_stmt(has_filter),
                params,
            ).mappings().all()

            disposal_ids = [r["disposal_id"] for r in rows]
            validations_map = _load_validations_for_disposals(session, disposal_ids)
            items_map = _load_items_for_disposals(session, disposal_ids)

            ind_row = session.execute(
                text(
                    """
                    SELECT
                        COUNT(*) AS total_records,
                        COUNT(*) FILTER (
                            WHERE dr.status = 'REPORTED_UNVERIFIED'
                        ) AS reported_unverified_count,
                        COUNT(*) FILTER (
                            WHERE dr.status = 'PENDING_VALIDATION'
                        ) AS pending_validation_count,
                        COUNT(*) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                        ) AS verified_receipt_count,
                        COUNT(*) FILTER (WHERE dr.status = 'REJECTED') AS rejected_count,
                        COUNT(*) FILTER (WHERE dr.status = 'CANCELLED') AS cancelled_count,
                        COUNT(DISTINCT dr.point_id) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ) AS distinct_points_count,
                        COALESCE((
                            SELECT SUM(points_delta)
                            FROM registry.citizen_points_ledger
                            WHERE user_id = :user_id
                        ), 0) AS points_balance
                    FROM registry.citizen_disposal_links cdl
                    JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
                    WHERE cdl.user_id = :user_id
                    """
                ),
                {"user_id": user_id},
            ).mappings().one()

            mat_rows = session.execute(
                text(
                    """
                    SELECT
                        m.id AS material_id,
                        m.slug,
                        m.name,
                        m.default_unit::text AS unit,
                        COUNT(DISTINCT dr.id) FILTER (
                            WHERE dr.status IN ('REPORTED_UNVERIFIED', 'PENDING_VALIDATION')
                        ) AS reported_count,
                        COUNT(DISTINCT dr.id) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                        ) AS verified_count,
                        COALESCE(SUM(di.declared_item_count) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                        ), 0) AS declared_item_count,
                        COALESCE(SUM(di.received_item_count) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                        ), 0) AS verified_item_count,
                        COALESCE(SUM(di.declared_measurement_value) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                              AND di.declared_measurement_unit = 'KG'
                        ), 0) AS declared_kg,
                        COALESCE(SUM(di.received_measurement_value) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                              AND di.received_measurement_unit = 'KG'
                        ), 0) AS verified_kg,
                        COALESCE(SUM(di.declared_measurement_value) FILTER (
                            WHERE dr.status IN (
                                'REPORTED_UNVERIFIED', 'PENDING_VALIDATION', 'VERIFIED_RECEIPT'
                            )
                              AND di.declared_measurement_unit = 'LITER'
                        ), 0) AS declared_liter,
                        COALESCE(SUM(di.received_measurement_value) FILTER (
                            WHERE dr.status = 'VERIFIED_RECEIPT'
                              AND di.item_status IN ('CONFIRMED', 'DIVERGENT')
                              AND di.received_measurement_unit = 'LITER'
                        ), 0) AS verified_liter
                    FROM registry.citizen_disposal_links cdl
                    JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
                    JOIN registry.disposal_items di ON di.disposal_record_id = dr.id
                    JOIN location.materials m ON m.id = di.material_id
                    WHERE cdl.user_id = :user_id
                    GROUP BY m.id, m.slug, m.name, m.default_unit
                    ORDER BY COUNT(DISTINCT dr.id) DESC, m.name ASC
                    """
                ),
                {"user_id": user_id},
            ).mappings().all()

            by_mat_list: list[MaterialImpactAggregate] = []
            decl_items_tot = 0
            ver_items_tot = 0
            decl_kg_tot = Decimal("0.00")
            ver_kg_tot = Decimal("0.00")
            decl_liter_tot = Decimal("0.00")
            ver_liter_tot = Decimal("0.00")

            for r in mat_rows:
                unit = MaterialUnit(r["unit"])
                d_items = int(r["declared_item_count"] or 0)
                v_items = int(r["verified_item_count"] or 0)
                d_kg = Decimal(r["declared_kg"] or 0).quantize(Decimal("0.01"))
                v_kg = Decimal(r["verified_kg"] or 0).quantize(Decimal("0.01"))
                d_lit = Decimal(r["declared_liter"] or 0).quantize(Decimal("0.01"))
                v_lit = Decimal(r["verified_liter"] or 0).quantize(Decimal("0.01"))

                decl_items_tot += d_items
                ver_items_tot += v_items
                decl_kg_tot += d_kg
                ver_kg_tot += v_kg
                decl_liter_tot += d_lit
                ver_liter_tot += v_lit

                if unit == MaterialUnit.KG:
                    legacy_decl = d_kg
                    legacy_ver = v_kg
                elif unit == MaterialUnit.LITER:
                    legacy_decl = d_lit
                    legacy_ver = v_lit
                else:
                    legacy_decl = Decimal(d_items).quantize(Decimal("0.01"))
                    legacy_ver = Decimal(v_items).quantize(Decimal("0.01"))

                by_mat_list.append(
                    MaterialImpactAggregate(
                        material_id=r["material_id"],
                        slug=r["slug"],
                        name=r["name"],
                        unit=unit,
                        reported_count=int(r["reported_count"] or 0),
                        verified_count=int(r["verified_count"] or 0),
                        declared_quantity=legacy_decl,
                        verified_quantity=legacy_ver,
                        declared_item_count=d_items,
                        verified_item_count=v_items,
                        declared_kg=d_kg,
                        verified_kg=v_kg,
                        declared_liter=d_lit,
                        verified_liter=v_lit,
                    )
                )

            indicators = CitizenPersonalIndicators(
                total_records=int(ind_row["total_records"] or 0),
                reported_unverified_count=int(ind_row["reported_unverified_count"] or 0),
                pending_validation_count=int(ind_row["pending_validation_count"] or 0),
                verified_receipt_count=int(ind_row["verified_receipt_count"] or 0),
                rejected_count=int(ind_row["rejected_count"] or 0),
                cancelled_count=int(ind_row["cancelled_count"] or 0),
                distinct_points_count=int(ind_row["distinct_points_count"] or 0),
                points_balance=Decimal(ind_row["points_balance"] or 0).quantize(Decimal("0.01")),
                by_material=tuple(by_mat_list),
                totals_by_unit=UnitTotalsAggregate(
                    declared_items_total=decl_items_tot,
                    verified_items_total=ver_items_tot,
                    declared_kg_total=decl_kg_tot.quantize(Decimal("0.01")),
                    verified_kg_total=ver_kg_tot.quantize(Decimal("0.01")),
                    declared_liter_total=decl_liter_tot.quantize(Decimal("0.01")),
                    verified_liter_total=ver_liter_tot.quantize(Decimal("0.01")),
                ),
            )

            items = tuple(
                self._row_to_citizen_view(
                    r,
                    latest_validation=(
                        validations_map[r["disposal_id"]][0]
                        if validations_map.get(r["disposal_id"])
                        else None
                    ),
                    items=items_map.get(r["disposal_id"], ()),
                )
                for r in rows
            )
            return CitizenHistoryResult(items=items, total=total, indicators=indicators)

    def get_citizen_disposal_detail(
        self, *, user_id: UUID, disposal_id: UUID
    ) -> CitizenDisposalView | None:
        with self._session_factory() as session:
            row = session.execute(
                text(
                    """
                    SELECT
                        dr.id AS disposal_id,
                        dr.point_id,
                        cp.name AS point_name,
                        cp.city AS point_city,
                        cp.state AS point_state,
                        dr.material_id,
                        m.name AS material_name,
                        m.slug AS material_slug,
                        dr.quantity,
                        dr.unit::text AS unit,
                        dr.considered_reuse,
                        dr.acknowledged_data_safety_guidance,
                        dr.notes,
                        dr.receipt_prefix,
                        dr.status::text AS status,
                        dr.source_origin::text AS source_origin,
                        cdl.link_origin::text AS link_origin,
                        cdl.linked_at,
                        dr.validated_at,
                        dr.cancelled_at,
                        dr.created_at,
                        dr.reference_local_date,
                        dr.reference_timezone,
                        dr.points_eligible,
                        COALESCE((
                            SELECT SUM(cpl.points_delta)
                            FROM registry.citizen_points_ledger cpl
                            WHERE cpl.disposal_record_id = dr.id AND cpl.user_id = :user_id
                        ), 0) AS points_awarded
                    FROM registry.citizen_disposal_links cdl
                    JOIN registry.disposal_records dr ON dr.id = cdl.disposal_record_id
                    JOIN location.collection_points cp ON cp.id = dr.point_id
                    JOIN location.materials m ON m.id = dr.material_id
                    WHERE cdl.user_id = :user_id AND dr.id = :disposal_id
                    """
                ),
                {"user_id": user_id, "disposal_id": disposal_id},
            ).mappings().one_or_none()
            if row is None:
                return None

            vals = _load_validations_for_disposals(session, [disposal_id])
            items_map = _load_items_for_disposals(session, [disposal_id])
            latest_val = vals[disposal_id][0] if vals.get(disposal_id) else None
            return self._row_to_citizen_view(
                row,
                latest_validation=latest_val,
                items=items_map.get(disposal_id, ()),
            )

    def mark_citizen_disposal_pending(
        self,
        *,
        user_id: UUID,
        disposal_id: UUID,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> CitizenDisposalView:
        with self._session_factory() as session:
            with session.begin():
                link = session.scalar(
                    select(CitizenDisposalLinkModel).where(
                        CitizenDisposalLinkModel.user_id == user_id,
                        CitizenDisposalLinkModel.disposal_record_id == disposal_id,
                    )
                )
                if link is None:
                    raise DisposalRecordNotFoundError(
                        "Registro não encontrado no seu histórico pessoal.",
                        code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
                    )

                record = session.scalar(
                    select(DisposalRecordModel)
                    .where(DisposalRecordModel.id == disposal_id)
                    .with_for_update()
                )
                if record is None:
                    raise DisposalRecordNotFoundError(
                        "Registro não encontrado.",
                        code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
                    )
                if record.status != DisposalStatus.REPORTED_UNVERIFIED.value:
                    raise DisposalStatusTransitionError(
                        "Apenas protocolos REPORTED_UNVERIFIED podem avançar para conferência.",
                        code="DISPOSAL_STATUS_TRANSITION_NOT_ALLOWED",
                    )

                record.status = DisposalStatus.PENDING_VALIDATION.value
                record.updated_at = now
                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_record",
                    aggregate_id=disposal_id,
                    events=events,
                )

        updated = self.get_citizen_disposal_detail(user_id=user_id, disposal_id=disposal_id)
        if updated is None:
            raise DisposalRecordNotFoundError(
                "Registro não encontrado após atualização.",
                code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
            )
        return updated

    def cancel_citizen_disposal(
        self,
        *,
        user_id: UUID,
        disposal_id: UUID,
        cancelled_at: datetime,
        events: tuple[DomainEvent, ...],
    ) -> CitizenDisposalView:
        with self._session_factory() as session:
            with session.begin():
                link = session.scalar(
                    select(CitizenDisposalLinkModel).where(
                        CitizenDisposalLinkModel.user_id == user_id,
                        CitizenDisposalLinkModel.disposal_record_id == disposal_id,
                    )
                )
                if link is None:
                    raise DisposalRecordNotFoundError(
                        "Registro não encontrado no seu histórico pessoal.",
                        code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
                    )

                record = session.scalar(
                    select(DisposalRecordModel)
                    .where(DisposalRecordModel.id == disposal_id)
                    .with_for_update()
                )
                if record is None:
                    raise DisposalRecordNotFoundError(
                        "Registro de descarte não encontrado.",
                        code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
                    )

                if DisposalStatus(record.status) not in CANCELLABLE_DISPOSAL_STATUSES:
                    raise DisposalStatusTransitionError(
                        (
                            "Registros já confirmados, recusados, expirados ou cancelados "
                            "não podem ser cancelados livremente."
                        ),
                        code="DISPOSAL_CANCEL_NOT_ALLOWED",
                    )

                session.execute(
                    update(DisposalRecordModel)
                    .where(DisposalRecordModel.id == disposal_id)
                    .values(
                        status=DisposalStatus.CANCELLED.value,
                        cancelled_at=cancelled_at,
                        updated_at=cancelled_at,
                    )
                )
                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_record",
                    aggregate_id=disposal_id,
                    events=events,
                )

        updated = self.get_citizen_disposal_detail(user_id=user_id, disposal_id=disposal_id)
        if updated is None:
            raise DisposalRecordNotFoundError(
                "Registro de descarte não encontrado após atualização.",
                code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
            )
        return updated

    def unlink_citizen_disposal(self, *, user_id: UUID, disposal_id: UUID) -> bool:
        with self._session_factory() as session:
            with session.begin():
                result = cast(
                    CursorResult[Any],
                    session.execute(
                        delete(CitizenDisposalLinkModel).where(
                            CitizenDisposalLinkModel.user_id == user_id,
                            CitizenDisposalLinkModel.disposal_record_id == disposal_id,
                        )
                    ),
                )
                return bool(result.rowcount and result.rowcount > 0)

    def claim_anonymous_disposal(
        self,
        *,
        user_id: UUID,
        receipt_hash: str,
        claim_token_hash: str,
        now: datetime,
    ) -> DisposalClaimResult:
        generic_denied = DisposalClaimDeniedError(
            (
                "Não foi possível vincular o registro com os dados informados. "
                "Verifique protocolo, credencial privada, validade e elegibilidade."
            ),
            code="DISPOSAL_CLAIM_DENIED",
        )
        disposal_id: UUID | None = None
        points_awarded = Decimal("0.00")
        credit_status = "PENDING_CONFIRMATION"

        with self._session_factory() as session:
            with session.begin():
                record = session.scalar(
                    select(DisposalRecordModel)
                    .where(DisposalRecordModel.receipt_hash == receipt_hash)
                    .with_for_update()
                )
                if record is None:
                    raise generic_denied

                if record.source_origin == DisposalSourceOrigin.MANAGER_IN_PERSON.value:
                    raise generic_denied

                token_row = session.scalar(
                    select(DisposalClaimTokenModel)
                    .where(DisposalClaimTokenModel.disposal_record_id == record.id)
                    .with_for_update()
                )
                if token_row is None:
                    raise generic_denied

                if token_row.consumed_at is not None or token_row.expires_at <= now:
                    raise generic_denied

                if not hmac.compare_digest(token_row.claim_token_hash, claim_token_hash):
                    raise generic_denied

                existing_link = session.scalar(
                    select(CitizenDisposalLinkModel).where(
                        CitizenDisposalLinkModel.disposal_record_id == record.id
                    )
                )
                if existing_link is not None:
                    raise generic_denied

                token_row.consumed_at = now
                token_row.consumed_by_user_id = user_id

                session.add(
                    CitizenDisposalLinkModel(
                        id=uuid4(),
                        user_id=user_id,
                        disposal_record_id=record.id,
                        link_origin=DisposalLinkOrigin.PROTOCOL_CLAIM.value,
                        linked_at=now,
                    )
                )
                session.flush()

                status_enum = DisposalStatus(record.status)
                if status_enum == DisposalStatus.VERIFIED_RECEIPT:
                    points_awarded, credit_status = _try_credit_points_for_confirmed_disposal(
                        session,
                        disposal=record,
                        actor_user_id=user_id,
                        now=now,
                    )
                elif status_enum in (DisposalStatus.REJECTED, DisposalStatus.CANCELLED):
                    credit_status = "NOT_ELIGIBLE_STATUS"
                elif status_enum == DisposalStatus.EXPIRED:
                    credit_status = "NOT_ELIGIBLE_STATUS"
                else:
                    credit_status = "PENDING_CONFIRMATION"

                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_record",
                    aggregate_id=record.id,
                    events=(
                        DisposalClaimed(
                            disposal_id=record.id,
                            user_id=user_id,
                            credit_status=credit_status,
                        ),
                    ),
                )
                disposal_id = record.id

        assert disposal_id is not None
        detail = self.get_citizen_disposal_detail(user_id=user_id, disposal_id=disposal_id)
        if detail is None:
            raise DisposalRecordNotFoundError(
                "Erro ao recuperar registro após vinculação.",
                code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
            )
        return DisposalClaimResult(
            disposal=detail,
            points_awarded=points_awarded,
            credit_status=credit_status,
        )

    def get_citizen_points_summary(self, *, user_id: UUID) -> CitizenPointsSummary:
        with self._session_factory() as session:
            config = session.scalar(
                select(ScoringProgramConfigModel).where(ScoringProgramConfigModel.id == 1)
            )
            agg = session.execute(
                text(
                    """
                    SELECT
                        COALESCE(SUM(points_delta), 0) AS current_balance,
                        COALESCE(
                            SUM(points_delta) FILTER (WHERE points_delta > 0), 0
                        ) AS total_credited,
                        COALESCE(
                            ABS(SUM(points_delta) FILTER (WHERE points_delta < 0)), 0
                        ) AS total_reversed
                    FROM registry.citizen_points_ledger
                    WHERE user_id = :user_id
                    """
                ),
                {"user_id": user_id},
            ).mappings().one()

            rows = session.execute(
                text(
                    """
                    SELECT
                        cpl.id,
                        cpl.disposal_record_id,
                        dr.receipt_prefix,
                        cp.name AS point_name,
                        m.name AS material_name,
                        cpl.entry_type::text AS entry_type,
                        cpl.points_delta,
                        cpl.reason,
                        cpl.created_at
                    FROM registry.citizen_points_ledger cpl
                    JOIN registry.disposal_records dr ON dr.id = cpl.disposal_record_id
                    JOIN location.collection_points cp ON cp.id = dr.point_id
                    JOIN location.materials m ON m.id = dr.material_id
                    WHERE cpl.user_id = :user_id
                    ORDER BY cpl.created_at DESC
                    LIMIT 100
                    """
                ),
                {"user_id": user_id},
            ).mappings().all()

            entries = tuple(
                CitizenPointsLedgerEntry(
                    id=r["id"],
                    disposal_record_id=r["disposal_record_id"],
                    receipt_prefix=r["receipt_prefix"],
                    point_name=r["point_name"],
                    material_name=r["material_name"],
                    entry_type=PointsLedgerEntryType(r["entry_type"]),
                    points_delta=Decimal(r["points_delta"]).quantize(Decimal("0.01")),
                    reason=r["reason"],
                    created_at=r["created_at"],
                )
                for r in rows
            )

            return CitizenPointsSummary(
                program_name=(
                    config.program_name if config else "Programa de Pontos EcoCircuito"
                ),
                program_active=bool(config.is_active) if config else False,
                policy_notes=(
                    config.policy_notes
                    if config
                    else "Política aguardando definição oficial pela administração."
                ),
                current_balance=Decimal(agg["current_balance"] or 0).quantize(Decimal("0.01")),
                total_credited=Decimal(agg["total_credited"] or 0).quantize(Decimal("0.01")),
                total_reversed=Decimal(agg["total_reversed"] or 0).quantize(Decimal("0.01")),
                entries=entries,
            )

    def _row_to_manager_view(
        self,
        row: Any,
        validations: tuple[DisposalValidationEntry, ...],
        items: tuple[DisposalItemView, ...] = (),
    ) -> ManagerDisposalView:
        linked_uid = row["linked_user_id"]
        is_linked = linked_uid is not None
        display_name = row["citizen_display_name"]
        if is_linked and not display_name:
            display_name = "Cidadão cadastrado (sem nome público)"

        return ManagerDisposalView(
            disposal_id=row["disposal_id"],
            point_id=row["point_id"],
            point_name=row["point_name"],
            material_id=row["material_id"],
            material_name=row["material_name"],
            material_slug=row["material_slug"],
            quantity=Decimal(row["quantity"]),
            unit=MaterialUnit(row["unit"]),
            status=DisposalStatus(row["status"]),
            source_origin=DisposalSourceOrigin(row["source_origin"]),
            considered_reuse=bool(row["considered_reuse"]),
            notes=row["notes"],
            receipt_prefix=row["receipt_prefix"],
            is_linked_to_citizen=is_linked,
            citizen_display_name=display_name if is_linked else None,
            linked_citizen_user_id=linked_uid,
            created_at=row["created_at"],
            expires_at=row["expires_at"],
            validated_at=row["validated_at"],
            validations=validations,
            items=items,
            reference_local_date=row["reference_local_date"],
            reference_timezone=row["reference_timezone"],
            is_exceptional_over_limit=bool(row["is_exceptional_over_limit"]),
            exceptional_limit_reason=row["exceptional_limit_reason"],
            points_eligible=bool(row["points_eligible"]),
        )

    @staticmethod
    def _list_manager_disposals_stmt(has_status_filter: bool) -> Any:
        if has_status_filter:
            return text(
                """
                SELECT
                    dr.id AS disposal_id,
                    dr.point_id,
                    cp.name AS point_name,
                    dr.material_id,
                    m.name AS material_name,
                    m.slug AS material_slug,
                    dr.quantity,
                    dr.unit::text AS unit,
                    dr.status::text AS status,
                    dr.source_origin::text AS source_origin,
                    dr.considered_reuse,
                    dr.notes,
                    dr.receipt_prefix,
                    cdl.user_id AS linked_user_id,
                    u.display_name AS citizen_display_name,
                    dr.created_at,
                    dr.expires_at,
                    dr.validated_at,
                    dr.reference_local_date,
                    dr.reference_timezone,
                    dr.is_exceptional_over_limit,
                    dr.exceptional_limit_reason,
                    dr.points_eligible
                FROM registry.disposal_records dr
                JOIN location.collection_points cp ON cp.id = dr.point_id
                JOIN location.materials m ON m.id = dr.material_id
                LEFT JOIN registry.citizen_disposal_links cdl
                    ON cdl.disposal_record_id = dr.id
                LEFT JOIN auth.users u ON u.id = cdl.user_id AND u.deleted_at IS NULL
                WHERE dr.point_id = :point_id
                  AND dr.status = CAST(:status_filter AS registry.disposal_status)
                ORDER BY dr.created_at DESC
                LIMIT :limit OFFSET :offset
                """
            )
        return text(
            """
            SELECT
                dr.id AS disposal_id,
                dr.point_id,
                cp.name AS point_name,
                dr.material_id,
                m.name AS material_name,
                m.slug AS material_slug,
                dr.quantity,
                dr.unit::text AS unit,
                dr.status::text AS status,
                dr.source_origin::text AS source_origin,
                dr.considered_reuse,
                dr.notes,
                dr.receipt_prefix,
                cdl.user_id AS linked_user_id,
                u.display_name AS citizen_display_name,
                dr.created_at,
                dr.expires_at,
                dr.validated_at,
                dr.reference_local_date,
                dr.reference_timezone,
                dr.is_exceptional_over_limit,
                dr.exceptional_limit_reason,
                dr.points_eligible
            FROM registry.disposal_records dr
            JOIN location.collection_points cp ON cp.id = dr.point_id
            JOIN location.materials m ON m.id = dr.material_id
            LEFT JOIN registry.citizen_disposal_links cdl
                ON cdl.disposal_record_id = dr.id
            LEFT JOIN auth.users u ON u.id = cdl.user_id AND u.deleted_at IS NULL
            WHERE dr.point_id = :point_id
            ORDER BY dr.created_at DESC
            LIMIT :limit OFFSET :offset
            """
        )

    def list_point_disposals_for_manager(
        self,
        *,
        point_id: UUID,
        status_filter: DisposalStatus | None,
        limit: int,
        offset: int,
    ) -> tuple[ManagerDisposalView, ...]:
        with self._session_factory() as session:
            params: dict[str, Any] = {
                "point_id": point_id,
                "limit": limit,
                "offset": offset,
            }
            has_filter = status_filter is not None
            if status_filter is not None:
                params["status_filter"] = status_filter.value

            rows = session.execute(
                self._list_manager_disposals_stmt(has_filter),
                params,
            ).mappings().all()
            disposal_ids = [r["disposal_id"] for r in rows]
            vals = _load_validations_for_disposals(session, disposal_ids)
            items_map = _load_items_for_disposals(session, disposal_ids)
            return tuple(
                self._row_to_manager_view(
                    r,
                    vals.get(r["disposal_id"], ()),
                    items_map.get(r["disposal_id"], ()),
                )
                for r in rows
            )

    def _get_manager_disposal_by_id(
        self, session: Session, *, disposal_id: UUID
    ) -> ManagerDisposalView | None:
        row = session.execute(
            text(
                """
                SELECT
                    dr.id AS disposal_id,
                    dr.point_id,
                    cp.name AS point_name,
                    dr.material_id,
                    m.name AS material_name,
                    m.slug AS material_slug,
                    dr.quantity,
                    dr.unit::text AS unit,
                    dr.status::text AS status,
                    dr.source_origin::text AS source_origin,
                    dr.considered_reuse,
                    dr.notes,
                    dr.receipt_prefix,
                    cdl.user_id AS linked_user_id,
                    u.display_name AS citizen_display_name,
                    dr.created_at,
                    dr.expires_at,
                    dr.validated_at,
                    dr.reference_local_date,
                    dr.reference_timezone,
                    dr.is_exceptional_over_limit,
                    dr.exceptional_limit_reason,
                    dr.points_eligible
                FROM registry.disposal_records dr
                JOIN location.collection_points cp ON cp.id = dr.point_id
                JOIN location.materials m ON m.id = dr.material_id
                LEFT JOIN registry.citizen_disposal_links cdl
                    ON cdl.disposal_record_id = dr.id
                LEFT JOIN auth.users u ON u.id = cdl.user_id AND u.deleted_at IS NULL
                WHERE dr.id = :disposal_id
                """
            ),
            {"disposal_id": disposal_id},
        ).mappings().one_or_none()
        if row is None:
            return None
        vals = _load_validations_for_disposals(session, [disposal_id])
        items_map = _load_items_for_disposals(session, [disposal_id])
        return self._row_to_manager_view(
            row,
            vals.get(disposal_id, ()),
            items_map.get(disposal_id, ()),
        )

    def lookup_point_disposal_for_manager(
        self,
        *,
        point_id: UUID,
        receipt_hash: str,
    ) -> ManagerDisposalView | None:
        with self._session_factory() as session:
            row = session.execute(
                text(
                    """
                    SELECT
                        dr.id AS disposal_id,
                        dr.point_id,
                        cp.name AS point_name,
                        dr.material_id,
                        m.name AS material_name,
                        m.slug AS material_slug,
                        dr.quantity,
                        dr.unit::text AS unit,
                        dr.status::text AS status,
                        dr.source_origin::text AS source_origin,
                        dr.considered_reuse,
                        dr.notes,
                        dr.receipt_prefix,
                        cdl.user_id AS linked_user_id,
                        u.display_name AS citizen_display_name,
                        dr.created_at,
                        dr.expires_at,
                        dr.validated_at,
                        dr.reference_local_date,
                        dr.reference_timezone,
                        dr.is_exceptional_over_limit,
                        dr.exceptional_limit_reason,
                        dr.points_eligible
                    FROM registry.disposal_records dr
                    JOIN location.collection_points cp ON cp.id = dr.point_id
                    JOIN location.materials m ON m.id = dr.material_id
                    LEFT JOIN registry.citizen_disposal_links cdl
                        ON cdl.disposal_record_id = dr.id
                    LEFT JOIN auth.users u ON u.id = cdl.user_id AND u.deleted_at IS NULL
                    WHERE dr.point_id = :point_id AND dr.receipt_hash = :receipt_hash
                    """
                ),
                {"point_id": point_id, "receipt_hash": receipt_hash},
            ).mappings().one_or_none()
            if row is None:
                return None
            vals = _load_validations_for_disposals(session, [row["disposal_id"]])
            items_map = _load_items_for_disposals(session, [row["disposal_id"]])
            return self._row_to_manager_view(
                row,
                vals.get(row["disposal_id"], ()),
                items_map.get(row["disposal_id"], ()),
            )

    def validate_disposal_by_manager(
        self,
        *,
        validator_user_id: UUID,
        point_id: UUID,
        disposal_id: UUID,
        approve: bool,
        conference_mode: ConferenceMode,
        received_quantity: Decimal | None,
        item_validations: tuple[ManagerItemValidationInput, ...],
        administrative_note: str | None,
        reason: str | None,
        now: datetime,
    ) -> ManagerValidationResult:
        points_credited = Decimal("0.00")
        credit_status = "NOT_ELIGIBLE_STATUS"
        validation_entry: DisposalValidationEntry | None = None

        with self._session_factory() as session:
            with session.begin():
                record = session.scalar(
                    select(DisposalRecordModel)
                    .where(DisposalRecordModel.id == disposal_id)
                    .with_for_update()
                )
                if record is None or record.point_id != point_id:
                    raise DisposalRecordNotFoundError(
                        "Registro de descarte não encontrado para este ponto de coleta.",
                        code="DISPOSAL_NOT_FOUND_IN_POINT",
                    )

                link = session.scalar(
                    select(CitizenDisposalLinkModel).where(
                        CitizenDisposalLinkModel.disposal_record_id == disposal_id
                    )
                )
                if link is not None and link.user_id == validator_user_id:
                    raise DisposalValidationPermissionError(
                        "O próprio usuário não pode validar o seu próprio descarte.",
                        code="SELF_VALIDATION_FORBIDDEN",
                    )

                current_status = DisposalStatus(record.status)
                if (
                    current_status in VALIDATABLE_DISPOSAL_STATUSES
                    and record.expires_at is not None
                    and record.expires_at <= now
                ):
                    record.status = DisposalStatus.EXPIRED.value
                    record.updated_at = now
                    raise DisposalStatusTransitionError(
                        "Este protocolo expirou antes da entrega e não pode mais ser validado.",
                        code="DISPOSAL_PROTOCOL_EXPIRED",
                    )

                if current_status not in VALIDATABLE_DISPOSAL_STATUSES:
                    raise DisposalStatusTransitionError(
                        f"Este registro não pode ser validado porque está em '{current_status}'.",
                        code="DISPOSAL_ALREADY_FINALIZED",
                    )

                db_items = list(
                    session.scalars(
                        select(DisposalItemModel)
                        .where(DisposalItemModel.disposal_record_id == disposal_id)
                        .order_by(DisposalItemModel.line_order.asc())
                        .with_for_update()
                    ).all()
                )
                mat_ids = [im.material_id for im in db_items]
                mat_rows = session.execute(
                    text(
                        """
                        SELECT id, default_unit::text AS default_unit
                        FROM location.materials
                        WHERE id = ANY(:ids)
                        """
                    ),
                    {"ids": mat_ids},
                ).mappings().all()
                mat_units = {r["id"]: MaterialUnit(r["default_unit"]) for r in mat_rows}
                policy = _limit_policy_row_to_domain(
                    session.scalar(
                        select(DisposalLimitPolicyModel).where(DisposalLimitPolicyModel.id == 1)
                    )
                )

                declared_qty = Decimal(record.quantity)
                expected_unit = MaterialUnit(record.unit)
                val_item_snapshots: list[dict[str, Any]] = []

                if approve:
                    any_diverged = False
                    over_limit_detected = False

                    if len(item_validations) == 0:
                        if len(db_items) > 1:
                            raise InvalidDisposalSubmissionError(
                                (
                                    "Protocolos com múltiplos materiais exigem conferência "
                                    "explícita de cada linha."
                                ),
                                code="ITEM_VALIDATIONS_REQUIRED",
                            )
                        single = db_items[0]
                        target_measure = single.declared_measurement_value
                        target_measure_unit = (
                            MaterialUnit(single.declared_measurement_unit)
                            if single.declared_measurement_unit is not None
                            else None
                        )
                        target_count = single.declared_item_count
                        line_diverged = False

                        if received_quantity is not None:
                            if target_measure is not None and target_measure_unit is not None:
                                try:
                                    norm_m = normalize_and_validate_quantity(
                                        raw_quantity=received_quantity,
                                        expected_unit=target_measure_unit,
                                        allow_zero=False,
                                    )
                                except ValueError as exc:
                                    raise InvalidDisposalSubmissionError(
                                        "Quantidade recebida inválida para a unidade do material.",
                                        code="INVALID_RECEIVED_QUANTITY",
                                    ) from exc
                                line_diverged = norm_m != Decimal(target_measure)
                                target_measure = norm_m
                            else:
                                try:
                                    norm_c = normalize_and_validate_quantity(
                                        raw_quantity=received_quantity,
                                        expected_unit=MaterialUnit.UNIT,
                                        allow_zero=False,
                                    )
                                except ValueError as exc:
                                    raise InvalidDisposalSubmissionError(
                                        "Quantidade de itens recebida deve ser inteira positiva.",
                                        code="INVALID_RECEIVED_QUANTITY",
                                    ) from exc
                                line_diverged = int(norm_c) != target_count
                                target_count = int(norm_c)

                        if (
                            target_count is not None
                            and target_count > policy.max_unit_count_per_material
                        ):
                            over_limit_detected = True
                        if (
                            target_measure is not None
                            and target_measure_unit == MaterialUnit.KG
                            and target_measure > policy.max_kg_per_material
                        ):
                            over_limit_detected = True
                        if (
                            target_measure is not None
                            and target_measure_unit == MaterialUnit.LITER
                            and target_measure > policy.max_liter_per_material
                        ):
                            over_limit_detected = True

                        any_diverged = line_diverged
                        single.received_item_count = target_count
                        single.received_measurement_value = target_measure
                        single.received_measurement_unit = (
                            target_measure_unit.value if target_measure_unit is not None else None
                        )
                        single.item_status = (
                            ItemValidationStatus.DIVERGENT.value
                            if line_diverged
                            else ItemValidationStatus.CONFIRMED.value
                        )
                        single.validation_note = None
                        single.updated_at = now
                        val_item_snapshots.append(
                            {
                                "disposal_item_id": single.id,
                                "material_id": single.material_id,
                                "declared_item_count": single.declared_item_count,
                                "declared_measurement_value": single.declared_measurement_value,
                                "declared_measurement_unit": single.declared_measurement_unit,
                                "received_item_count": single.received_item_count,
                                "received_measurement_value": single.received_measurement_value,
                                "received_measurement_unit": single.received_measurement_unit,
                                "diverged": line_diverged,
                                "item_decision": ValidationDecision.CONFIRMED.value,
                                "note": None,
                            }
                        )
                        final_received_qty = (
                            Decimal(target_measure)
                            if target_measure is not None
                            else Decimal(target_count or 0).quantize(Decimal("0.01"))
                        )
                    else:
                        if len(item_validations) != len(db_items):
                            raise InvalidDisposalSubmissionError(
                                "Informe exatamente a conferência de todos os itens do protocolo.",
                                code="ITEM_VALIDATIONS_REQUIRED",
                            )
                        val_by_id: dict[UUID, ManagerItemValidationInput] = {}
                        for vi in item_validations:
                            if vi.item_id in val_by_id:
                                raise InvalidDisposalSubmissionError(
                                    "Lista de conferência contém item duplicado.",
                                    code="ITEM_VALIDATIONS_REQUIRED",
                                )
                            val_by_id[vi.item_id] = vi

                        confirmed_line_count = 0
                        for im in db_items:
                            if im.id not in val_by_id:
                                raise InvalidDisposalSubmissionError(
                                    "Item do protocolo ausente na conferência enviada.",
                                    code="ITEM_VALIDATIONS_REQUIRED",
                                )
                            vi = val_by_id[im.id]
                            cat_unit = mat_units[im.material_id]

                            if not vi.confirmed:
                                any_diverged = True
                                count_fallback = (
                                    im.declared_item_count is not None
                                    or cat_unit == MaterialUnit.UNIT
                                )
                                im.received_item_count = 0 if count_fallback else None
                                im.received_measurement_value = None
                                im.received_measurement_unit = None
                                im.item_status = ItemValidationStatus.REJECTED.value
                                im.validation_note = vi.note
                                im.updated_at = now
                                val_item_snapshots.append(
                                    {
                                        "disposal_item_id": im.id,
                                        "material_id": im.material_id,
                                        "declared_item_count": im.declared_item_count,
                                        "declared_measurement_value": im.declared_measurement_value,
                                        "declared_measurement_unit": im.declared_measurement_unit,
                                        "received_item_count": im.received_item_count,
                                        "received_measurement_value": None,
                                        "received_measurement_unit": None,
                                        "diverged": True,
                                        "item_decision": ValidationDecision.REJECTED.value,
                                        "note": vi.note,
                                    }
                                )
                                continue

                            confirmed_line_count += 1
                            rec_count: int | None = None
                            if vi.received_item_count is not None:
                                if vi.received_item_count <= 0:
                                    raise InvalidDisposalSubmissionError(
                                        "Quantidade de itens confirmada deve ser maior que zero.",
                                        code="INVALID_RECEIVED_QUANTITY",
                                    )
                                rec_count = int(vi.received_item_count)
                            elif im.declared_item_count is not None:
                                rec_count = int(im.declared_item_count)

                            rec_measure: Decimal | None = None
                            rec_measure_unit: MaterialUnit | None = None
                            if vi.received_measurement_value is not None:
                                target_m_unit = (
                                    vi.received_measurement_unit
                                    or (
                                        MaterialUnit(im.declared_measurement_unit)
                                        if im.declared_measurement_unit is not None
                                        else None
                                    )
                                    or (
                                        MaterialUnit.LITER
                                        if cat_unit == MaterialUnit.LITER
                                        else MaterialUnit.KG
                                    )
                                )
                                if target_m_unit == MaterialUnit.UNIT:
                                    raise InvalidDisposalSubmissionError(
                                        "Medição aferida deve utilizar KG ou LITER.",
                                        code="DISPOSAL_UNIT_MISMATCH",
                                    )
                                if (
                                    cat_unit == MaterialUnit.KG
                                    and target_m_unit != MaterialUnit.KG
                                ):
                                    raise InvalidDisposalSubmissionError(
                                        "Material medido por massa exige unidade KG.",
                                        code="DISPOSAL_UNIT_MISMATCH",
                                    )
                                if (
                                    cat_unit == MaterialUnit.LITER
                                    and target_m_unit != MaterialUnit.LITER
                                ):
                                    raise InvalidDisposalSubmissionError(
                                        "Material líquido exige unidade LITER.",
                                        code="DISPOSAL_UNIT_MISMATCH",
                                    )
                                if (
                                    cat_unit == MaterialUnit.UNIT
                                    and target_m_unit != MaterialUnit.KG
                                ):
                                    raise InvalidDisposalSubmissionError(
                                        "Peso aferido para item contável deve ser em KG.",
                                        code="DISPOSAL_UNIT_MISMATCH",
                                    )
                                try:
                                    rec_measure = normalize_and_validate_quantity(
                                        raw_quantity=vi.received_measurement_value,
                                        expected_unit=target_m_unit,
                                        allow_zero=False,
                                    )
                                except ValueError as exc:
                                    raise InvalidDisposalSubmissionError(
                                        "Medição física aferida inválida (zero não é permitido).",
                                        code="INVALID_RECEIVED_QUANTITY",
                                    ) from exc
                                rec_measure_unit = target_m_unit

                            if rec_count is None and rec_measure is None:
                                raise InvalidDisposalSubmissionError(
                                    (
                                        "Informe itens recebidos ou medição real para confirmar "
                                        "a linha."
                                    ),
                                    code="INVALID_RECEIVED_QUANTITY",
                                )

                            if (
                                rec_count is not None
                                and rec_count > policy.max_unit_count_per_material
                            ):
                                over_limit_detected = True
                            if (
                                rec_measure is not None
                                and rec_measure_unit == MaterialUnit.KG
                                and rec_measure > policy.max_kg_per_material
                            ):
                                over_limit_detected = True
                            if (
                                rec_measure is not None
                                and rec_measure_unit == MaterialUnit.LITER
                                and rec_measure > policy.max_liter_per_material
                            ):
                                over_limit_detected = True

                            count_diff = (
                                im.declared_item_count is not None
                                and rec_count != im.declared_item_count
                            )
                            measure_diff = (
                                im.declared_measurement_value is not None
                                and rec_measure != Decimal(im.declared_measurement_value)
                            )
                            line_diverged = bool(count_diff or measure_diff)
                            if line_diverged:
                                any_diverged = True

                            im.received_item_count = rec_count
                            im.received_measurement_value = rec_measure
                            im.received_measurement_unit = (
                                rec_measure_unit.value if rec_measure_unit is not None else None
                            )
                            im.item_status = (
                                ItemValidationStatus.DIVERGENT.value
                                if line_diverged
                                else ItemValidationStatus.CONFIRMED.value
                            )
                            im.validation_note = vi.note
                            im.updated_at = now
                            val_item_snapshots.append(
                                {
                                    "disposal_item_id": im.id,
                                    "material_id": im.material_id,
                                    "declared_item_count": im.declared_item_count,
                                    "declared_measurement_value": im.declared_measurement_value,
                                    "declared_measurement_unit": im.declared_measurement_unit,
                                    "received_item_count": im.received_item_count,
                                    "received_measurement_value": im.received_measurement_value,
                                    "received_measurement_unit": im.received_measurement_unit,
                                    "diverged": line_diverged,
                                    "item_decision": ValidationDecision.CONFIRMED.value,
                                    "note": vi.note,
                                }
                            )

                        if confirmed_line_count == 0:
                            raise InvalidDisposalSubmissionError(
                                (
                                    "Para recusar todos os itens do protocolo, utilize a "
                                    "opção de recusa."
                                ),
                                code="NO_CONFIRMED_ITEMS_IN_APPROVAL",
                            )

                        first_im = db_items[0]
                        if first_im.received_measurement_value is not None:
                            final_received_qty = Decimal(first_im.received_measurement_value)
                        elif first_im.received_item_count is not None:
                            final_received_qty = Decimal(first_im.received_item_count).quantize(
                                Decimal("0.01")
                            )
                        else:
                            final_received_qty = Decimal("0.00")

                    if (any_diverged or over_limit_detected) and not reason:
                        raise InvalidDisposalSubmissionError(
                            (
                                "Informe justificativa quando a quantidade/lista recebida divergir "
                                "do declarado ou superar limites públicos configurados."
                            ),
                            code="ADJUSTMENT_REASON_REQUIRED",
                        )

                    if over_limit_detected:
                        record.is_exceptional_over_limit = True
                        if reason and not record.exceptional_limit_reason:
                            record.exceptional_limit_reason = reason

                    record.status = DisposalStatus.VERIFIED_RECEIPT.value
                    record.validated_at = now
                    record.updated_at = now
                    decision = ValidationDecision.CONFIRMED
                    events: list[DomainEvent] = [
                        DisposalReceiptConfirmed(
                            disposal_id=disposal_id,
                            point_id=point_id,
                            validator_user_id=validator_user_id,
                            received_quantity=str(final_received_qty),
                            conference_mode=conference_mode.value,
                        )
                    ]
                else:
                    final_received_qty = Decimal("0.00")
                    record.status = DisposalStatus.REJECTED.value
                    record.validated_at = now
                    record.updated_at = now
                    decision = ValidationDecision.REJECTED
                    for im in db_items:
                        is_countable = (
                            im.declared_item_count is not None
                            or mat_units[im.material_id] == MaterialUnit.UNIT
                        )
                        im.received_item_count = 0 if is_countable else None
                        im.received_measurement_value = None
                        im.received_measurement_unit = None
                        im.item_status = ItemValidationStatus.REJECTED.value
                        im.validation_note = reason
                        im.updated_at = now
                        val_item_snapshots.append(
                            {
                                "disposal_item_id": im.id,
                                "material_id": im.material_id,
                                "declared_item_count": im.declared_item_count,
                                "declared_measurement_value": im.declared_measurement_value,
                                "declared_measurement_unit": im.declared_measurement_unit,
                                "received_item_count": im.received_item_count,
                                "received_measurement_value": None,
                                "received_measurement_unit": None,
                                "diverged": True,
                                "item_decision": ValidationDecision.REJECTED.value,
                                "note": reason,
                            }
                        )
                    events = [
                        DisposalReceiptRejected(
                            disposal_id=disposal_id,
                            point_id=point_id,
                            validator_user_id=validator_user_id,
                        )
                    ]

                val_model = DisposalValidationModel(
                    id=uuid4(),
                    disposal_record_id=disposal_id,
                    point_id=point_id,
                    validator_user_id=validator_user_id,
                    decision=decision.value,
                    conference_mode=conference_mode.value,
                    declared_quantity=declared_qty,
                    received_quantity=final_received_qty,
                    unit=expected_unit.value,
                    administrative_note=administrative_note,
                    reason=reason,
                    source_origin_snapshot=record.source_origin,
                    validated_at=now,
                )
                session.add(val_model)
                session.flush()

                for snap in val_item_snapshots:
                    session.add(
                        DisposalValidationItemModel(
                            id=uuid4(),
                            validation_id=val_model.id,
                            disposal_item_id=snap["disposal_item_id"],
                            material_id=snap["material_id"],
                            declared_item_count=snap["declared_item_count"],
                            declared_measurement_value=snap["declared_measurement_value"],
                            declared_measurement_unit=snap["declared_measurement_unit"],
                            received_item_count=snap["received_item_count"],
                            received_measurement_value=snap["received_measurement_value"],
                            received_measurement_unit=snap["received_measurement_unit"],
                            diverged=snap["diverged"],
                            item_decision=snap["item_decision"],
                            note=snap["note"],
                        )
                    )

                if approve:
                    points_credited, credit_status = _try_credit_points_for_confirmed_disposal(
                        session,
                        disposal=record,
                        actor_user_id=validator_user_id,
                        now=now,
                    )

                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_record",
                    aggregate_id=disposal_id,
                    events=tuple(events),
                )
                validation_entry = val_model.to_domain()

            manager_view = self._get_manager_disposal_by_id(session, disposal_id=disposal_id)
            if manager_view is None or validation_entry is None:
                raise DisposalRecordNotFoundError(
                    "Erro ao carregar descarte após validação.",
                    code="DISPOSAL_NOT_FOUND_IN_POINT",
                )
            return ManagerValidationResult(
                disposal=manager_view,
                validation=validation_entry,
                points_credited=points_credited,
                credit_status=credit_status,
            )

    def reverse_confirmed_disposal_with_audit(
        self,
        *,
        actor_user_id: UUID,
        disposal_id: UUID,
        reason: str,
        now: datetime,
    ) -> ManagerValidationResult:
        reversed_points = Decimal("0.00")
        credit_status = "NO_CREDIT_TO_REVERSE"
        validation_entry: DisposalValidationEntry | None = None

        with self._session_factory() as session:
            with session.begin():
                record = session.scalar(
                    select(DisposalRecordModel)
                    .where(DisposalRecordModel.id == disposal_id)
                    .with_for_update()
                )
                if record is None:
                    raise DisposalRecordNotFoundError(
                        "Registro de descarte não encontrado.",
                        code="DISPOSAL_NOT_FOUND",
                    )
                if DisposalStatus(record.status) != DisposalStatus.VERIFIED_RECEIPT:
                    raise DisposalStatusTransitionError(
                        "Somente recebimentos confirmados (VERIFIED_RECEIPT) podem ser anulados.",
                        code="REVERSAL_ONLY_FOR_CONFIRMED",
                    )

                credit_entry = session.scalar(
                    select(CitizenPointsLedgerModel).where(
                        CitizenPointsLedgerModel.idempotency_key == f"credit:{disposal_id}"
                    )
                )
                if credit_entry is not None:
                    reversal_key = f"reversal:{disposal_id}"
                    already_rev = session.scalar(
                        select(CitizenPointsLedgerModel).where(
                            CitizenPointsLedgerModel.idempotency_key == reversal_key
                        )
                    )
                    if already_rev is None:
                        credit_amount = Decimal(credit_entry.points_delta)
                        bal = session.execute(
                            text(
                                """
                                SELECT COALESCE(SUM(points_delta), 0)
                                FROM registry.citizen_points_ledger
                                WHERE user_id = :uid
                                """
                            ),
                            {"uid": credit_entry.user_id},
                        ).scalar_one()
                        if Decimal(bal) - credit_amount < Decimal("0.00"):
                            raise InsufficientPointsBalanceError(
                                "Estorno impedido pois resultaria em saldo negativo.",
                                code="INSUFFICIENT_POINTS_BALANCE_FOR_REVERSAL",
                            )
                        session.add(
                            CitizenPointsLedgerModel(
                                id=uuid4(),
                                user_id=credit_entry.user_id,
                                disposal_record_id=disposal_id,
                                entry_type=PointsLedgerEntryType.DEBIT_REVERSAL.value,
                                points_delta=-credit_amount,
                                idempotency_key=reversal_key,
                                rule_snapshot_json={
                                    "reversed_credit_id": str(credit_entry.id),
                                    "reversed_amount": str(credit_amount),
                                },
                                reason=f"Estorno auditado ({record.receipt_prefix}): {reason}",
                                created_by_user_id=actor_user_id,
                                created_at=now,
                            )
                        )
                        reversed_points = -credit_amount
                        credit_status = "REVERSED"

                record.status = DisposalStatus.REJECTED.value
                record.updated_at = now

                db_items = list(
                    session.scalars(
                        select(DisposalItemModel)
                        .where(DisposalItemModel.disposal_record_id == disposal_id)
                        .order_by(DisposalItemModel.line_order.asc())
                        .with_for_update()
                    ).all()
                )
                for im in db_items:
                    im.item_status = ItemValidationStatus.REVERSED.value
                    im.validation_note = reason
                    im.updated_at = now

                val_model = DisposalValidationModel(
                    id=uuid4(),
                    disposal_record_id=disposal_id,
                    point_id=record.point_id,
                    validator_user_id=actor_user_id,
                    decision=ValidationDecision.REVERSAL_VOIDED.value,
                    conference_mode=ConferenceMode.IN_PERSON_MANAGER.value,
                    declared_quantity=Decimal(record.quantity),
                    received_quantity=Decimal("0.00"),
                    unit=record.unit,
                    administrative_note="Anulação administrativa auditada.",
                    reason=reason,
                    source_origin_snapshot=record.source_origin,
                    validated_at=now,
                )
                session.add(val_model)
                session.flush()
                for im in db_items:
                    session.add(
                        DisposalValidationItemModel(
                            id=uuid4(),
                            validation_id=val_model.id,
                            disposal_item_id=im.id,
                            material_id=im.material_id,
                            declared_item_count=im.declared_item_count,
                            declared_measurement_value=im.declared_measurement_value,
                            declared_measurement_unit=im.declared_measurement_unit,
                            received_item_count=0 if im.declared_item_count is not None else None,
                            received_measurement_value=None,
                            received_measurement_unit=None,
                            diverged=True,
                            item_decision=ValidationDecision.REVERSAL_VOIDED.value,
                            note=reason,
                        )
                    )
                _insert_outbox_events(
                    session,
                    aggregate_type="disposal_record",
                    aggregate_id=disposal_id,
                    events=(
                        DisposalReversedWithAudit(
                            disposal_id=disposal_id,
                            point_id=record.point_id,
                            actor_user_id=actor_user_id,
                        ),
                    ),
                )
                session.flush()
                validation_entry = val_model.to_domain()

            manager_view = self._get_manager_disposal_by_id(session, disposal_id=disposal_id)
            if manager_view is None or validation_entry is None:
                raise DisposalRecordNotFoundError(
                    "Erro ao carregar descarte após anulação.",
                    code="DISPOSAL_NOT_FOUND",
                )
            return ManagerValidationResult(
                disposal=manager_view,
                validation=validation_entry,
                points_credited=reversed_points,
                credit_status=credit_status,
            )

    def get_scoring_policy(self) -> ScoringProgramPolicy:
        with self._session_factory() as session:
            config = session.scalar(
                select(ScoringProgramConfigModel).where(ScoringProgramConfigModel.id == 1)
            )
            rule_rows = session.execute(
                text(
                    """
                    SELECT
                        m.id AS material_id,
                        m.slug AS material_slug,
                        m.name AS material_name,
                        m.default_unit::text AS unit,
                        COALESCE(sr.points_per_unit, 0.00) AS points_per_unit,
                        COALESCE(sr.is_enabled, false) AS is_enabled,
                        sr.rule_description,
                        COALESCE(sr.updated_at, now()) AS updated_at
                    FROM location.materials m
                    LEFT JOIN registry.scoring_rules sr ON sr.material_id = m.id
                    ORDER BY m.name ASC
                    """
                )
            ).mappings().all()

            rules = tuple(
                MaterialScoringRule(
                    material_id=r["material_id"],
                    material_slug=r["material_slug"],
                    material_name=r["material_name"],
                    unit=MaterialUnit(r["unit"]),
                    points_per_unit=Decimal(r["points_per_unit"]).quantize(Decimal("0.01")),
                    is_enabled=bool(r["is_enabled"]),
                    rule_description=r["rule_description"],
                    updated_at=r["updated_at"],
                )
                for r in rule_rows
            )

            return ScoringProgramPolicy(
                program_name=(
                    config.program_name if config else "Programa de Pontos EcoCircuito"
                ),
                is_active=bool(config.is_active) if config else False,
                policy_notes=(
                    config.policy_notes
                    if config
                    else "Programa inativo até publicação oficial das regras."
                ),
                updated_at=config.updated_at if config else datetime.now(UTC),
                rules=rules,
            )

    def update_scoring_program_config(
        self,
        *,
        actor_user_id: UUID,
        program_name: str,
        is_active: bool,
        policy_notes: str,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> ScoringProgramPolicy:
        with self._session_factory() as session:
            with session.begin():
                config = session.scalar(
                    select(ScoringProgramConfigModel).where(ScoringProgramConfigModel.id == 1)
                )
                if config is None:
                    config = ScoringProgramConfigModel(
                        id=1,
                        program_name=program_name,
                        is_active=is_active,
                        policy_notes=policy_notes,
                        updated_by=actor_user_id,
                        updated_at=now,
                    )
                    session.add(config)
                else:
                    config.program_name = program_name
                    config.is_active = is_active
                    config.policy_notes = policy_notes
                    config.updated_by = actor_user_id
                    config.updated_at = now
                _insert_outbox_events(
                    session,
                    aggregate_type="scoring_policy",
                    aggregate_id=UUID("00000000-0000-4000-8000-000000000001"),
                    events=events,
                )
        return self.get_scoring_policy()

    def upsert_material_scoring_rule(
        self,
        *,
        actor_user_id: UUID,
        material_id: UUID,
        points_per_unit: Decimal,
        is_enabled: bool,
        rule_description: str | None,
        now: datetime,
        events: tuple[DomainEvent, ...],
    ) -> MaterialScoringRule:
        with self._session_factory() as session:
            with session.begin():
                rule = session.scalar(
                    select(ScoringRuleModel).where(ScoringRuleModel.material_id == material_id)
                )
                if rule is None:
                    rule = ScoringRuleModel(
                        id=uuid4(),
                        material_id=material_id,
                        points_per_unit=points_per_unit,
                        is_enabled=is_enabled,
                        rule_description=rule_description,
                        updated_by=actor_user_id,
                        updated_at=now,
                    )
                    session.add(rule)
                else:
                    rule.points_per_unit = points_per_unit
                    rule.is_enabled = is_enabled
                    rule.rule_description = rule_description
                    rule.updated_by = actor_user_id
                    rule.updated_at = now
                _insert_outbox_events(
                    session,
                    aggregate_type="scoring_rule",
                    aggregate_id=material_id,
                    events=events,
                )
        policy = self.get_scoring_policy()
        for r in policy.rules:
            if r.material_id == material_id:
                return r
        raise DisposalRecordNotFoundError(
            "Regra não encontrada após atualização.",
            code="SCORING_RULE_NOT_FOUND",
        )
