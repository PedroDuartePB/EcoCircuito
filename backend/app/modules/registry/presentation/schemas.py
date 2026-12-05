from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.modules.registry.domain.entities import (
    DEFAULT_REFERENCE_TIMEZONE,
    MAX_DISPOSAL_NOTES_LENGTH,
    MAX_VALIDATION_NOTE_LENGTH,
    CitizenDailyQuotaStatus,
    CitizenDisposalView,
    CitizenHistoryResult,
    CitizenPointsLedgerEntry,
    CitizenPointsSummary,
    ConferenceMode,
    DisposalClaimResult,
    DisposalItemInput,
    DisposalItemView,
    DisposalLimitPolicy,
    DisposalLimitsPolicyView,
    DisposalLinkOrigin,
    DisposalSourceOrigin,
    DisposalStatus,
    DisposalSubmissionResult,
    DisposalValidationEntry,
    ItemValidationStatus,
    ManagerDisposalView,
    ManagerItemValidationInput,
    ManagerValidationResult,
    MaterialImpactAggregate,
    MaterialScoringRule,
    MaterialUnit,
    PointsLedgerEntryType,
    PublicImpactSummary,
    PublicProtocolLookupView,
    ScoringProgramPolicy,
    UnitTotalsAggregate,
    ValidationDecision,
)


def _item_fields_to_domain(
    *,
    material_id: UUID,
    declared_item_count: int | None,
    declared_measurement_value: Decimal | None,
    declared_measurement_unit: MaterialUnit | None,
    quantity: Decimal | None,
    unit: MaterialUnit | None,
) -> DisposalItemInput:
    if declared_item_count is not None or declared_measurement_value is not None:
        return DisposalItemInput(
            material_id=material_id,
            declared_item_count=declared_item_count,
            declared_measurement_value=declared_measurement_value,
            declared_measurement_unit=declared_measurement_unit,
        )
    if quantity is not None and unit is not None:
        if unit == MaterialUnit.UNIT:
            if quantity != quantity.to_integral_value():
                raise ValueError("Materiais medidos por unidade exigem quantidade inteira.")
            return DisposalItemInput(
                material_id=material_id,
                declared_item_count=int(quantity),
                declared_measurement_value=None,
                declared_measurement_unit=None,
            )
        return DisposalItemInput(
            material_id=material_id,
            declared_item_count=None,
            declared_measurement_value=quantity,
            declared_measurement_unit=unit,
        )
    raise ValueError("Informe a quantidade em itens ou o peso/volume medido para o material.")


class DisposalItemCreatePayload(BaseModel):
    """Linha de material declarada em um protocolo."""

    material_id: UUID
    declared_item_count: int | None = Field(default=None, ge=1, le=10000)
    declared_measurement_value: Decimal | None = Field(
        default=None, gt=0, le=Decimal("10000")
    )
    declared_measurement_unit: MaterialUnit | None = None
    quantity: Decimal | None = Field(default=None, gt=0, le=Decimal("10000"))
    unit: MaterialUnit | None = None

    @model_validator(mode="after")
    def validate_item_fields(self) -> DisposalItemCreatePayload:
        _ = _item_fields_to_domain(
            material_id=self.material_id,
            declared_item_count=self.declared_item_count,
            declared_measurement_value=self.declared_measurement_value,
            declared_measurement_unit=self.declared_measurement_unit,
            quantity=self.quantity,
            unit=self.unit,
        )
        return self

    def to_domain(self) -> DisposalItemInput:
        return _item_fields_to_domain(
            material_id=self.material_id,
            declared_item_count=self.declared_item_count,
            declared_measurement_value=self.declared_measurement_value,
            declared_measurement_unit=self.declared_measurement_unit,
            quantity=self.quantity,
            unit=self.unit,
        )


class DisposalCreatePayload(BaseModel):
    """Payload público ou opt-in de registro de descarte (suporta múltiplos materiais)."""

    point_id: UUID
    material_id: UUID | None = None
    quantity: Decimal | None = Field(default=None, gt=0, le=Decimal("10000"))
    unit: MaterialUnit | None = None
    items: list[DisposalItemCreatePayload] = Field(default_factory=list, max_length=30)
    considered_reuse: bool = False
    acknowledged_data_safety_guidance: bool
    notes: str | None = Field(default=None, max_length=MAX_DISPOSAL_NOTES_LENGTH)
    link_to_account: bool = False

    @model_validator(mode="after")
    def validate_items_or_legacy(self) -> DisposalCreatePayload:
        if not self.items:
            if self.material_id is None or self.quantity is None or self.unit is None:
                raise ValueError(
                    "Informe ao menos um item em 'items' ou material_id, quantity e unit."
                )
            _ = _item_fields_to_domain(
                material_id=self.material_id,
                declared_item_count=None,
                declared_measurement_value=None,
                declared_measurement_unit=None,
                quantity=self.quantity,
                unit=self.unit,
            )
        return self

    def to_domain_items(self) -> list[DisposalItemInput]:
        if self.items:
            return [item.to_domain() for item in self.items]
        assert self.material_id is not None
        assert self.quantity is not None
        assert self.unit is not None
        return [
            _item_fields_to_domain(
                material_id=self.material_id,
                declared_item_count=None,
                declared_measurement_value=None,
                declared_measurement_unit=None,
                quantity=self.quantity,
                unit=self.unit,
            )
        ]


class ManagerInPersonDisposalPayload(BaseModel):
    """Payload exclusivo de gestor vinculado para registro presencial no estabelecimento."""

    material_id: UUID | None = None
    quantity: Decimal | None = Field(default=None, gt=0, le=Decimal("10000"))
    unit: MaterialUnit | None = None
    items: list[DisposalItemCreatePayload] = Field(default_factory=list, max_length=30)
    confirm_immediately: bool = True
    conference_mode: ConferenceMode = ConferenceMode.IN_PERSON_MANAGER
    notes: str | None = Field(default=None, max_length=MAX_DISPOSAL_NOTES_LENGTH)
    administrative_note: str | None = Field(default=None, max_length=MAX_VALIDATION_NOTE_LENGTH)
    exceptional_over_limit: bool = False
    exceptional_limit_reason: str | None = Field(
        default=None, max_length=MAX_VALIDATION_NOTE_LENGTH
    )

    @model_validator(mode="after")
    def validate_items_or_legacy(self) -> ManagerInPersonDisposalPayload:
        if not self.items:
            if self.material_id is None or self.quantity is None or self.unit is None:
                raise ValueError(
                    "Informe ao menos um item em 'items' ou material_id, quantity e unit."
                )
            _ = _item_fields_to_domain(
                material_id=self.material_id,
                declared_item_count=None,
                declared_measurement_value=None,
                declared_measurement_unit=None,
                quantity=self.quantity,
                unit=self.unit,
            )
        return self

    def to_domain_items(self) -> list[DisposalItemInput]:
        if self.items:
            return [item.to_domain() for item in self.items]
        assert self.material_id is not None
        assert self.quantity is not None
        assert self.unit is not None
        return [
            _item_fields_to_domain(
                material_id=self.material_id,
                declared_item_count=None,
                declared_measurement_value=None,
                declared_measurement_unit=None,
                quantity=self.quantity,
                unit=self.unit,
            )
        ]


class DisposalItemResponse(BaseModel):
    """Representação serializada de uma linha de material em um protocolo."""

    id: UUID
    disposal_record_id: UUID
    line_order: int
    material_id: UUID
    material_name: str
    material_slug: str
    material_default_unit: MaterialUnit
    declared_item_count: int | None = None
    declared_measurement_value: Decimal | None = None
    declared_measurement_unit: MaterialUnit | None = None
    received_item_count: int | None = None
    received_measurement_value: Decimal | None = None
    received_measurement_unit: MaterialUnit | None = None
    item_status: ItemValidationStatus
    validation_note: str | None = None

    @classmethod
    def from_domain(cls, item: DisposalItemView) -> DisposalItemResponse:
        return cls(
            id=item.id,
            disposal_record_id=item.disposal_record_id,
            line_order=item.line_order,
            material_id=item.material_id,
            material_name=item.material_name,
            material_slug=item.material_slug,
            material_default_unit=item.material_default_unit,
            declared_item_count=item.declared_item_count,
            declared_measurement_value=item.declared_measurement_value,
            declared_measurement_unit=item.declared_measurement_unit,
            received_item_count=item.received_item_count,
            received_measurement_value=item.received_measurement_value,
            received_measurement_unit=item.received_measurement_unit,
            item_status=item.item_status,
            validation_note=item.validation_note,
        )


class DisposalCreateResponse(BaseModel):
    """Resposta segura do registro de descarte sem vazar segredos em reenvios."""

    id: UUID
    receipt_protocol: str | None = None
    receipt_prefix: str
    claim_token: str | None = None
    claim_token_expires_at: datetime | None = None
    claim_eligible: bool = False
    status: DisposalStatus
    source_origin: DisposalSourceOrigin
    point_id: UUID
    point_name: str
    material_id: UUID
    material_name: str
    quantity: Decimal
    unit: MaterialUnit
    items: list[DisposalItemResponse] = Field(default_factory=list)
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE
    is_exceptional_over_limit: bool = False
    considered_reuse: bool
    linked_to_account: bool
    idempotent_replay: bool
    message: str
    created_at: datetime

    @classmethod
    def from_domain(cls, result: DisposalSubmissionResult) -> DisposalCreateResponse:
        if result.idempotent_replay:
            msg = (
                "Registro idempotente já processado anteriormente. Utilize o protocolo "
                "e credenciais exibidos apenas na submissão original."
            )
        elif result.record.source_origin == DisposalSourceOrigin.MANAGER_IN_PERSON:
            if result.record.status == DisposalStatus.VERIFIED_RECEIPT:
                msg = (
                    "Descarte presencial registrado e confirmado como VERIFIED_RECEIPT. "
                    "Registros presenciais no ponto não geram vinculação retroativa automática."
                )
            else:
                msg = (
                    "Protocolo presencial registrado como PENDING_VALIDATION para conferência "
                    "posterior no estabelecimento."
                )
        elif result.claim_eligible:
            msg = (
                "Protocolo gerado (REPORTED_UNVERIFIED). Apresente somente o protocolo no ponto; "
                "guarde a credencial privada exibida agora uma única vez para eventual vinculação."
            )
        else:
            msg = (
                "Registro vinculado ao seu histórico com status REPORTED_UNVERIFIED aguardando "
                "conferência física pelo gestor no ponto (não altera a capacidade operacional)."
            )

        return cls(
            id=result.record.id,
            receipt_protocol=result.receipt_protocol,
            receipt_prefix=result.record.receipt_prefix,
            claim_token=result.claim_token,
            claim_token_expires_at=result.claim_token_expires_at,
            claim_eligible=result.claim_eligible,
            status=result.record.status,
            source_origin=result.record.source_origin,
            point_id=result.record.point_id,
            point_name=result.point_name,
            material_id=result.record.material_id,
            material_name=result.material_name,
            quantity=result.record.quantity,
            unit=result.record.unit,
            items=[DisposalItemResponse.from_domain(i) for i in result.record.items],
            reference_local_date=result.record.reference_local_date,
            reference_timezone=result.record.reference_timezone,
            is_exceptional_over_limit=result.record.is_exceptional_over_limit,
            considered_reuse=result.record.considered_reuse,
            linked_to_account=result.linked_to_account,
            idempotent_replay=result.idempotent_replay,
            message=msg,
            created_at=result.record.created_at,
        )


class ProtocolLookupPayload(BaseModel):
    """Payload de consulta pública por protocolo."""

    receipt_protocol: str = Field(min_length=6, max_length=32)


class ProtocolLookupResponse(BaseModel):
    """Resumo não pessoal retornado pela consulta de protocolo."""

    point_name: str
    material_name: str
    quantity: Decimal
    unit: MaterialUnit
    status: DisposalStatus
    source_origin: DisposalSourceOrigin
    considered_reuse: bool
    created_at: datetime
    validated_at: datetime | None
    cancelled_at: datetime | None
    expires_at: datetime | None
    received_quantity: Decimal | None = None
    items: list[DisposalItemResponse] = Field(default_factory=list)
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE

    @classmethod
    def from_domain(cls, view: PublicProtocolLookupView) -> ProtocolLookupResponse:
        return cls(
            point_name=view.point_name,
            material_name=view.material_name,
            quantity=view.quantity,
            unit=view.unit,
            status=view.status,
            source_origin=view.source_origin,
            considered_reuse=view.considered_reuse,
            created_at=view.created_at,
            validated_at=view.validated_at,
            cancelled_at=view.cancelled_at,
            expires_at=view.expires_at,
            received_quantity=view.received_quantity,
            items=[DisposalItemResponse.from_domain(i) for i in view.items],
            reference_local_date=view.reference_local_date,
            reference_timezone=view.reference_timezone,
        )


class DisposalValidationEntryResponse(BaseModel):
    """Registro auditável de conferência realizada pelo gestor."""

    id: UUID
    disposal_record_id: UUID
    point_id: UUID
    validator_user_id: UUID
    decision: ValidationDecision
    conference_mode: ConferenceMode
    declared_quantity: Decimal
    received_quantity: Decimal
    unit: MaterialUnit
    administrative_note: str | None
    reason: str | None
    source_origin_snapshot: DisposalSourceOrigin
    validated_at: datetime

    @classmethod
    def from_domain(cls, entry: DisposalValidationEntry) -> DisposalValidationEntryResponse:
        return cls(
            id=entry.id,
            disposal_record_id=entry.disposal_record_id,
            point_id=entry.point_id,
            validator_user_id=entry.validator_user_id,
            decision=entry.decision,
            conference_mode=entry.conference_mode,
            declared_quantity=entry.declared_quantity,
            received_quantity=entry.received_quantity,
            unit=entry.unit,
            administrative_note=entry.administrative_note,
            reason=entry.reason,
            source_origin_snapshot=entry.source_origin_snapshot,
            validated_at=entry.validated_at,
        )


class MaterialImpactItemResponse(BaseModel):
    """Total agregado real por material separando estritamente unidades, KG e LITER."""

    material_id: UUID
    slug: str
    name: str
    unit: MaterialUnit
    reported_count: int
    verified_count: int
    declared_quantity: Decimal
    verified_quantity: Decimal
    declared_item_count: int = 0
    verified_item_count: int = 0
    declared_kg: Decimal = Decimal("0.00")
    verified_kg: Decimal = Decimal("0.00")
    declared_liter: Decimal = Decimal("0.00")
    verified_liter: Decimal = Decimal("0.00")

    @classmethod
    def from_domain(cls, item: MaterialImpactAggregate) -> MaterialImpactItemResponse:
        return cls(
            material_id=item.material_id,
            slug=item.slug,
            name=item.name,
            unit=item.unit,
            reported_count=item.reported_count,
            verified_count=item.verified_count,
            declared_quantity=item.declared_quantity,
            verified_quantity=item.verified_quantity,
            declared_item_count=item.declared_item_count,
            verified_item_count=item.verified_item_count,
            declared_kg=item.declared_kg,
            verified_kg=item.verified_kg,
            declared_liter=item.declared_liter,
            verified_liter=item.verified_liter,
        )


class UnitTotalsAggregateResponse(BaseModel):
    """Totais agregados estritamente separados por unidade de medida."""

    declared_items_total: int = 0
    verified_items_total: int = 0
    declared_kg_total: Decimal = Decimal("0.00")
    verified_kg_total: Decimal = Decimal("0.00")
    declared_liter_total: Decimal = Decimal("0.00")
    verified_liter_total: Decimal = Decimal("0.00")

    @classmethod
    def from_domain(cls, tot: UnitTotalsAggregate) -> UnitTotalsAggregateResponse:
        return cls(
            declared_items_total=tot.declared_items_total,
            verified_items_total=tot.verified_items_total,
            declared_kg_total=tot.declared_kg_total,
            verified_kg_total=tot.verified_kg_total,
            declared_liter_total=tot.declared_liter_total,
            verified_liter_total=tot.verified_liter_total,
        )


class PublicImpactSummaryResponse(BaseModel):
    """Indicadores agregados públicos baseados em contagem real no PostgreSQL."""

    total_active_records: int
    reported_unverified_count: int
    pending_validation_count: int
    verified_receipt_count: int
    rejected_count: int
    cancelled_count: int
    expired_count: int
    reuse_considered_count: int
    active_verified_points_count: int
    points_with_reports_count: int
    period_start: datetime | None
    period_end: datetime | None
    generated_at: datetime
    by_material: list[MaterialImpactItemResponse]
    totals_by_unit: UnitTotalsAggregateResponse = Field(
        default_factory=UnitTotalsAggregateResponse
    )
    methodology_note: str

    @classmethod
    def from_domain(cls, summary: PublicImpactSummary) -> PublicImpactSummaryResponse:
        return cls(
            total_active_records=summary.total_active_records,
            reported_unverified_count=summary.reported_unverified_count,
            pending_validation_count=summary.pending_validation_count,
            verified_receipt_count=summary.verified_receipt_count,
            rejected_count=summary.rejected_count,
            cancelled_count=summary.cancelled_count,
            expired_count=summary.expired_count,
            reuse_considered_count=summary.reuse_considered_count,
            active_verified_points_count=summary.active_verified_points_count,
            points_with_reports_count=summary.points_with_reports_count,
            period_start=summary.period_start,
            period_end=summary.period_end,
            generated_at=summary.generated_at,
            by_material=[MaterialImpactItemResponse.from_domain(i) for i in summary.by_material],
            totals_by_unit=UnitTotalsAggregateResponse.from_domain(summary.totals_by_unit),
            methodology_note=summary.methodology_note,
        )


class CitizenDisposalItemResponse(BaseModel):
    """Item do histórico pessoal opt-in do cidadão autenticado."""

    disposal_id: UUID
    point_id: UUID
    point_name: str
    point_city: str
    point_state: str
    material_id: UUID
    material_name: str
    material_slug: str
    quantity: Decimal
    unit: MaterialUnit
    considered_reuse: bool
    acknowledged_data_safety_guidance: bool
    notes: str | None
    receipt_prefix: str
    status: DisposalStatus
    source_origin: DisposalSourceOrigin
    link_origin: DisposalLinkOrigin
    linked_at: datetime
    validated_at: datetime | None
    cancelled_at: datetime | None
    created_at: datetime
    latest_validation: DisposalValidationEntryResponse | None = None
    points_awarded: Decimal = Decimal("0.00")
    items: list[DisposalItemResponse] = Field(default_factory=list)
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE
    points_eligible: bool = True

    @classmethod
    def from_domain(cls, view: CitizenDisposalView) -> CitizenDisposalItemResponse:
        return cls(
            disposal_id=view.disposal_id,
            point_id=view.point_id,
            point_name=view.point_name,
            point_city=view.point_city,
            point_state=view.point_state,
            material_id=view.material_id,
            material_name=view.material_name,
            material_slug=view.material_slug,
            quantity=view.quantity,
            unit=view.unit,
            considered_reuse=view.considered_reuse,
            acknowledged_data_safety_guidance=view.acknowledged_data_safety_guidance,
            notes=view.notes,
            receipt_prefix=view.receipt_prefix,
            status=view.status,
            source_origin=view.source_origin,
            link_origin=view.link_origin,
            linked_at=view.linked_at,
            validated_at=view.validated_at,
            cancelled_at=view.cancelled_at,
            created_at=view.created_at,
            latest_validation=(
                DisposalValidationEntryResponse.from_domain(view.latest_validation)
                if view.latest_validation is not None
                else None
            ),
            points_awarded=view.points_awarded,
            items=[DisposalItemResponse.from_domain(i) for i in view.items],
            reference_local_date=view.reference_local_date,
            reference_timezone=view.reference_timezone,
            points_eligible=view.points_eligible,
        )


class CitizenPersonalIndicatorsResponse(BaseModel):
    """Indicadores pessoais do cidadão."""

    total_records: int
    reported_unverified_count: int
    pending_validation_count: int
    verified_receipt_count: int
    rejected_count: int
    cancelled_count: int
    distinct_points_count: int
    points_balance: Decimal
    by_material: list[MaterialImpactItemResponse]
    totals_by_unit: UnitTotalsAggregateResponse = Field(
        default_factory=UnitTotalsAggregateResponse
    )


class CitizenHistoryResponse(BaseModel):
    """Resposta paginada do histórico pessoal do cidadão."""

    items: list[CitizenDisposalItemResponse]
    total: int
    indicators: CitizenPersonalIndicatorsResponse

    @classmethod
    def from_domain(cls, result: CitizenHistoryResult) -> CitizenHistoryResponse:
        return cls(
            items=[CitizenDisposalItemResponse.from_domain(i) for i in result.items],
            total=result.total,
            indicators=CitizenPersonalIndicatorsResponse(
                total_records=result.indicators.total_records,
                reported_unverified_count=result.indicators.reported_unverified_count,
                pending_validation_count=result.indicators.pending_validation_count,
                verified_receipt_count=result.indicators.verified_receipt_count,
                rejected_count=result.indicators.rejected_count,
                cancelled_count=result.indicators.cancelled_count,
                distinct_points_count=result.indicators.distinct_points_count,
                points_balance=result.indicators.points_balance,
                by_material=[
                    MaterialImpactItemResponse.from_domain(m)
                    for m in result.indicators.by_material
                ],
                totals_by_unit=UnitTotalsAggregateResponse.from_domain(
                    result.indicators.totals_by_unit
                ),
            ),
        )


class ClaimDisposalPayload(BaseModel):
    """Payload obrigatório de reivindicação retroativa (protocolo + credencial privada)."""

    receipt_protocol: str = Field(min_length=6, max_length=32)
    claim_token: str = Field(min_length=6, max_length=40)


class ClaimDisposalResponse(BaseModel):
    """Resposta da vinculação retroativa ao histórico do cidadão."""

    disposal: CitizenDisposalItemResponse
    points_awarded: Decimal
    credit_status: str
    message: str

    @classmethod
    def from_domain(cls, res: DisposalClaimResult) -> ClaimDisposalResponse:
        if res.credit_status == "CREDITED":
            msg = (
                f"Descarte confirmado vinculado ao seu histórico com +{res.points_awarded} pontos."
            )
        elif res.credit_status == "DAILY_SCORING_QUOTA_REACHED":
            msg = (
                "Descarte vinculado com sucesso ao seu histórico, porém sem crédito de pontos "
                "pois sua conta já utilizou a cota diária de pontuação na data original de criação."
            )
        elif res.credit_status == "WEIGHT_NOT_MEASURED_FOR_KG_RULE":
            msg = (
                "Descarte vinculado ao histórico. Sem crédito automático em KG porque apenas a "
                "contagem de itens foi registrada sem pesagem real."
            )
        elif res.credit_status == "PROGRAM_INACTIVE":
            msg = (
                "Descarte vinculado com sucesso. O programa de pontos permanece inativo "
                "aguardando publicação oficial das regras administrativas."
            )
        elif res.credit_status == "NOT_ELIGIBLE_STATUS":
            msg = (
                "Descarte vinculado ao seu histórico, mas o status atual não é elegível "
                "para crédito de pontos."
            )
        else:
            msg = (
                "Descarte vinculado ao seu histórico pessoal. Pontos aplicáveis somente após "
                "confirmação física pelo gestor e programa ativo."
            )
        return cls(
            disposal=CitizenDisposalItemResponse.from_domain(res.disposal),
            points_awarded=res.points_awarded,
            credit_status=res.credit_status,
            message=msg,
        )


class ManagerDisposalViewResponse(BaseModel):
    """Visão operacional segura para conferência pelo gestor vinculado (sem e-mail/PII)."""

    disposal_id: UUID
    point_id: UUID
    point_name: str
    material_id: UUID
    material_name: str
    material_slug: str
    quantity: Decimal
    unit: MaterialUnit
    status: DisposalStatus
    source_origin: DisposalSourceOrigin
    considered_reuse: bool
    notes: str | None
    receipt_prefix: str
    is_linked_to_citizen: bool
    citizen_display_name: str | None
    created_at: datetime
    expires_at: datetime | None
    validated_at: datetime | None
    validations: list[DisposalValidationEntryResponse]
    items: list[DisposalItemResponse] = Field(default_factory=list)
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE
    is_exceptional_over_limit: bool = False
    exceptional_limit_reason: str | None = None
    points_eligible: bool = True

    @classmethod
    def from_domain(cls, view: ManagerDisposalView) -> ManagerDisposalViewResponse:
        return cls(
            disposal_id=view.disposal_id,
            point_id=view.point_id,
            point_name=view.point_name,
            material_id=view.material_id,
            material_name=view.material_name,
            material_slug=view.material_slug,
            quantity=view.quantity,
            unit=view.unit,
            status=view.status,
            source_origin=view.source_origin,
            considered_reuse=view.considered_reuse,
            notes=view.notes,
            receipt_prefix=view.receipt_prefix,
            is_linked_to_citizen=view.is_linked_to_citizen,
            citizen_display_name=view.citizen_display_name,
            created_at=view.created_at,
            expires_at=view.expires_at,
            validated_at=view.validated_at,
            validations=[
                DisposalValidationEntryResponse.from_domain(v) for v in view.validations
            ],
            items=[DisposalItemResponse.from_domain(i) for i in view.items],
            reference_local_date=view.reference_local_date,
            reference_timezone=view.reference_timezone,
            is_exceptional_over_limit=view.is_exceptional_over_limit,
            exceptional_limit_reason=view.exceptional_limit_reason,
            points_eligible=view.points_eligible,
        )


class ManagerValidateItemPayload(BaseModel):
    """Conferência item a item enviada pelo gestor."""

    item_id: UUID
    confirmed: bool = True
    received_item_count: int | None = Field(default=None, ge=0, le=10000)
    received_measurement_value: Decimal | None = Field(
        default=None, gt=0, le=Decimal("10000")
    )
    received_measurement_unit: MaterialUnit | None = None
    note: str | None = Field(default=None, max_length=300)

    def to_domain(self) -> ManagerItemValidationInput:
        return ManagerItemValidationInput(
            item_id=self.item_id,
            confirmed=self.confirmed,
            received_item_count=self.received_item_count,
            received_measurement_value=self.received_measurement_value,
            received_measurement_unit=self.received_measurement_unit,
            note=self.note,
        )


class ManagerValidateDisposalPayload(BaseModel):
    """Decisão de conferência presencial/posterior pelo gestor autorizado."""

    approve: bool
    conference_mode: ConferenceMode = ConferenceMode.IN_PERSON_MANAGER
    received_quantity: Decimal | None = Field(default=None, gt=0, le=Decimal("10000"))
    item_validations: list[ManagerValidateItemPayload] = Field(default_factory=list, max_length=30)
    administrative_note: str | None = Field(default=None, max_length=MAX_VALIDATION_NOTE_LENGTH)
    reason: str | None = Field(default=None, max_length=MAX_VALIDATION_NOTE_LENGTH)


class AdminReverseDisposalPayload(BaseModel):
    """Anulação administrativa auditada de confirmação."""

    reason: str = Field(min_length=5, max_length=MAX_VALIDATION_NOTE_LENGTH)


class ManagerValidationResponse(BaseModel):
    """Resultado completo da decisão de conferência/anulação."""

    disposal: ManagerDisposalViewResponse
    validation: DisposalValidationEntryResponse
    points_credited: Decimal
    credit_status: str

    @classmethod
    def from_domain(cls, res: ManagerValidationResult) -> ManagerValidationResponse:
        return cls(
            disposal=ManagerDisposalViewResponse.from_domain(res.disposal),
            validation=DisposalValidationEntryResponse.from_domain(res.validation),
            points_credited=res.points_credited,
            credit_status=res.credit_status,
        )


class MaterialScoringRuleResponse(BaseModel):
    """Regra pública ou administrativa por material."""

    material_id: UUID
    material_slug: str
    material_name: str
    unit: MaterialUnit
    points_per_unit: Decimal
    is_enabled: bool
    rule_description: str | None
    updated_at: datetime

    @classmethod
    def from_domain(cls, r: MaterialScoringRule) -> MaterialScoringRuleResponse:
        return cls(
            material_id=r.material_id,
            material_slug=r.material_slug,
            material_name=r.material_name,
            unit=r.unit,
            points_per_unit=r.points_per_unit,
            is_enabled=r.is_enabled,
            rule_description=r.rule_description,
            updated_at=r.updated_at,
        )


class ScoringProgramPolicyResponse(BaseModel):
    """Política explícita do programa de pontos."""

    program_name: str
    is_active: bool
    policy_notes: str
    updated_at: datetime
    rules: list[MaterialScoringRuleResponse]

    @classmethod
    def from_domain(cls, p: ScoringProgramPolicy) -> ScoringProgramPolicyResponse:
        return cls(
            program_name=p.program_name,
            is_active=p.is_active,
            policy_notes=p.policy_notes,
            updated_at=p.updated_at,
            rules=[MaterialScoringRuleResponse.from_domain(r) for r in p.rules],
        )


class AdminScoringConfigPayload(BaseModel):
    """Configuração geral do programa de pontos (ADMIN)."""

    program_name: str = Field(min_length=3, max_length=140)
    is_active: bool
    policy_notes: str = Field(min_length=5, max_length=500)


class AdminScoringRulePayload(BaseModel):
    """Regra unitária de pontuação por material (ADMIN)."""

    points_per_unit: Decimal = Field(ge=0, le=Decimal("10000"))
    is_enabled: bool
    rule_description: str | None = Field(default=None, max_length=240)


class CitizenPointsLedgerEntryResponse(BaseModel):
    """Lançamento no extrato auditável de pontos."""

    id: UUID
    disposal_record_id: UUID
    receipt_prefix: str
    point_name: str
    material_name: str
    entry_type: PointsLedgerEntryType
    points_delta: Decimal
    reason: str
    created_at: datetime

    @classmethod
    def from_domain(cls, e: CitizenPointsLedgerEntry) -> CitizenPointsLedgerEntryResponse:
        return cls(
            id=e.id,
            disposal_record_id=e.disposal_record_id,
            receipt_prefix=e.receipt_prefix,
            point_name=e.point_name,
            material_name=e.material_name,
            entry_type=e.entry_type,
            points_delta=e.points_delta,
            reason=e.reason,
            created_at=e.created_at,
        )


class CitizenPointsSummaryResponse(BaseModel):
    """Saldo derivado dos lançamentos + extrato do cidadão."""

    program_name: str
    program_active: bool
    policy_notes: str
    current_balance: Decimal
    total_credited: Decimal
    total_reversed: Decimal
    entries: list[CitizenPointsLedgerEntryResponse]

    @classmethod
    def from_domain(cls, s: CitizenPointsSummary) -> CitizenPointsSummaryResponse:
        return cls(
            program_name=s.program_name,
            program_active=s.program_active,
            policy_notes=s.policy_notes,
            current_balance=s.current_balance,
            total_credited=s.total_credited,
            total_reversed=s.total_reversed,
            entries=[CitizenPointsLedgerEntryResponse.from_domain(e) for e in s.entries],
        )


class DisposalLimitPolicyPayloadResponse(BaseModel):
    """Política configurável de limites operacionais do EcoCircuito (MVP)."""

    max_protocols_per_citizen_per_day: int
    max_material_lines_per_protocol: int
    max_unit_count_per_material: int
    max_kg_per_material: Decimal
    max_liter_per_material: Decimal
    reference_timezone: str
    anonymous_session_max_per_day: int
    policy_notes: str
    updated_at: datetime

    @classmethod
    def from_domain(cls, p: DisposalLimitPolicy) -> DisposalLimitPolicyPayloadResponse:
        return cls(
            max_protocols_per_citizen_per_day=p.max_protocols_per_citizen_per_day,
            max_material_lines_per_protocol=p.max_material_lines_per_protocol,
            max_unit_count_per_material=p.max_unit_count_per_material,
            max_kg_per_material=p.max_kg_per_material,
            max_liter_per_material=p.max_liter_per_material,
            reference_timezone=p.reference_timezone,
            anonymous_session_max_per_day=p.anonymous_session_max_per_day,
            policy_notes=p.policy_notes,
            updated_at=p.updated_at,
        )


class CitizenDailyQuotaStatusResponse(BaseModel):
    """Status atual da cota diária do cidadão autenticado."""

    reference_local_date: date
    reference_timezone: str
    max_protocols_per_day: int
    protocols_created_today: int
    remaining_protocols_today: int
    scoring_slot_available_today: bool

    @classmethod
    def from_domain(cls, q: CitizenDailyQuotaStatus) -> CitizenDailyQuotaStatusResponse:
        return cls(
            reference_local_date=q.reference_local_date,
            reference_timezone=q.reference_timezone,
            max_protocols_per_day=q.max_protocols_per_day,
            protocols_created_today=q.protocols_created_today,
            remaining_protocols_today=q.remaining_protocols_today,
            scoring_slot_available_today=q.scoring_slot_available_today,
        )


class DisposalLimitsPolicyViewResponse(BaseModel):
    """Política pública/autenticada com cotas configuradas e uso do dia atual."""

    policy: DisposalLimitPolicyPayloadResponse
    citizen_quota: CitizenDailyQuotaStatusResponse | None = None

    @classmethod
    def from_domain(cls, v: DisposalLimitsPolicyView) -> DisposalLimitsPolicyViewResponse:
        return cls(
            policy=DisposalLimitPolicyPayloadResponse.from_domain(v.policy),
            citizen_quota=(
                CitizenDailyQuotaStatusResponse.from_domain(v.citizen_quota)
                if v.citizen_quota is not None
                else None
            ),
        )


class AdminDisposalLimitsUpdatePayload(BaseModel):
    """Atualização administrativa dos limites diários e limites por unidade."""

    max_protocols_per_citizen_per_day: int = Field(ge=1, le=100)
    max_material_lines_per_protocol: int = Field(ge=1, le=30)
    max_unit_count_per_material: int = Field(ge=1, le=10000)
    max_kg_per_material: Decimal = Field(gt=0, le=Decimal("10000"))
    max_liter_per_material: Decimal = Field(gt=0, le=Decimal("10000"))
    reference_timezone: str = Field(min_length=3, max_length=64)
    anonymous_session_max_per_day: int = Field(ge=1, le=100)
    policy_notes: str = Field(min_length=5, max_length=500)
