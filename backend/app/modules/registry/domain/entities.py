from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.shared.domain.events import DomainEvent

PROTOCOL_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
PROTOCOL_REGEX = re.compile(r"^ECO-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$")
CLAIM_TOKEN_REGEX = re.compile(r"^CLM-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$")
MAX_DISPOSAL_QUANTITY = Decimal("10000.00")
MAX_DISPOSAL_NOTES_LENGTH = 280
MAX_VALIDATION_NOTE_LENGTH = 500
DEFAULT_REFERENCE_TIMEZONE = "America/Recife"


class DisposalStatus(StrEnum):
    """Status operacional do descarte separado de titularidade e pontuação."""

    REPORTED_UNVERIFIED = "REPORTED_UNVERIFIED"
    PENDING_VALIDATION = "PENDING_VALIDATION"
    VERIFIED_RECEIPT = "VERIFIED_RECEIPT"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class DisposalLinkOrigin(StrEnum):
    """Origem do vínculo opt-in entre CITIZEN e registro anônimo (ADR-013/014)."""

    AUTHENTICATED_SUBMIT = "AUTHENTICATED_SUBMIT"
    PROTOCOL_CLAIM = "PROTOCOL_CLAIM"


class DisposalSourceOrigin(StrEnum):
    """Origem de criação do protocolo de descarte para trilha auditável."""

    WEB_ANONYMOUS = "WEB_ANONYMOUS"
    WEB_AUTHENTICATED = "WEB_AUTHENTICATED"
    MANAGER_IN_PERSON = "MANAGER_IN_PERSON"


class ConferenceMode(StrEnum):
    """Forma de conferência física declarada pelo gestor autorizado."""

    IN_PERSON_MANAGER = "IN_PERSON_MANAGER"
    STAFF_ASSISTED_DECLARED = "STAFF_ASSISTED_DECLARED"


class ValidationDecision(StrEnum):
    """Decisão auditada registrada sobre a entrega física."""

    CONFIRMED = "CONFIRMED"
    REJECTED = "REJECTED"
    REVERSAL_VOIDED = "REVERSAL_VOIDED"


class PointsLedgerEntryType(StrEnum):
    """Tipos de lançamento imutáveis do extrato de pontuação."""

    CREDIT_CONFIRMED_DISPOSAL = "CREDIT_CONFIRMED_DISPOSAL"
    DEBIT_REVERSAL = "DEBIT_REVERSAL"


class MaterialUnit(StrEnum):
    """Unidade de medida compatível com o catálogo oficial de materiais."""

    KG = "KG"
    UNIT = "UNIT"
    LITER = "LITER"


class ItemValidationStatus(StrEnum):
    """Status individual de cada linha de material dentro do protocolo."""

    PENDING = "PENDING"
    CONFIRMED = "CONFIRMED"
    DIVERGENT = "DIVERGENT"
    REJECTED = "REJECTED"
    REVERSED = "REVERSED"


CANCELLABLE_DISPOSAL_STATUSES = frozenset(
    {DisposalStatus.REPORTED_UNVERIFIED, DisposalStatus.PENDING_VALIDATION}
)
VALIDATABLE_DISPOSAL_STATUSES = frozenset(
    {DisposalStatus.REPORTED_UNVERIFIED, DisposalStatus.PENDING_VALIDATION}
)


@dataclass(frozen=True, slots=True)
class EligiblePointMaterialSummary:
    """Visão somente leitura de ponto verificado e seus materiais configurados."""

    point_id: UUID
    point_name: str
    is_verified: bool
    accepted_material_ids: frozenset[UUID]


@dataclass(frozen=True, slots=True)
class MaterialCatalogSummary:
    """Visão somente leitura de material oficial do catálogo."""

    material_id: UUID
    slug: str
    name: str
    default_unit: MaterialUnit


@dataclass(frozen=True, slots=True)
class DisposalItemInput:
    """Linha de material declarada pelo cidadão ou gestor antes da normalização."""

    material_id: UUID
    declared_item_count: int | None = None
    declared_measurement_value: Decimal | None = None
    declared_measurement_unit: MaterialUnit | None = None


@dataclass(frozen=True, slots=True)
class NormalizedDisposalItem:
    """Linha de material validada e normalizada pronta para persistência."""

    material_id: UUID
    material_name: str
    material_slug: str
    material_default_unit: MaterialUnit
    declared_item_count: int | None
    declared_measurement_value: Decimal | None
    declared_measurement_unit: MaterialUnit | None
    legacy_quantity: Decimal
    legacy_unit: MaterialUnit


@dataclass(frozen=True, slots=True)
class DisposalItemView:
    """Visão completa de uma linha de material em um protocolo."""

    id: UUID
    disposal_record_id: UUID
    line_order: int
    material_id: UUID
    material_name: str
    material_slug: str
    material_default_unit: MaterialUnit
    declared_item_count: int | None
    declared_measurement_value: Decimal | None
    declared_measurement_unit: MaterialUnit | None
    received_item_count: int | None
    received_measurement_value: Decimal | None
    received_measurement_unit: MaterialUnit | None
    item_status: ItemValidationStatus
    validation_note: str | None = None


@dataclass(frozen=True, slots=True)
class ManagerItemValidationInput:
    """Decisão individual do gestor para uma linha do protocolo."""

    item_id: UUID
    confirmed: bool = True
    received_item_count: int | None = None
    received_measurement_value: Decimal | None = None
    received_measurement_unit: MaterialUnit | None = None
    note: str | None = None


@dataclass(frozen=True, slots=True)
class DisposalLimitPolicy:
    """Política administrativa configurável de limites diários e por material (MVP)."""

    max_protocols_per_citizen_per_day: int
    max_material_lines_per_protocol: int
    max_unit_count_per_material: int
    max_kg_per_material: Decimal
    max_liter_per_material: Decimal
    reference_timezone: str
    anonymous_session_max_per_day: int
    policy_notes: str
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class CitizenDailyQuotaStatus:
    """Situação da cota diária de uma conta CITIZEN no fuso de referência."""

    reference_local_date: date
    reference_timezone: str
    max_protocols_per_day: int
    protocols_created_today: int
    remaining_protocols_today: int
    scoring_slot_available_today: bool


@dataclass(frozen=True, slots=True)
class DisposalLimitsPolicyView:
    """Resposta pública ou autenticada com limites vigentes e status da conta."""

    policy: DisposalLimitPolicy
    citizen_quota: CitizenDailyQuotaStatus | None = None


@dataclass(frozen=True, slots=True)
class UnitTotalsAggregate:
    """Totais agregados estritamente separados por unidade de medida (sem conversões)."""

    declared_items_total: int = 0
    verified_items_total: int = 0
    declared_kg_total: Decimal = Decimal("0.00")
    verified_kg_total: Decimal = Decimal("0.00")
    declared_liter_total: Decimal = Decimal("0.00")
    verified_liter_total: Decimal = Decimal("0.00")


@dataclass(frozen=True, slots=True)
class AnonymousDisposalRecord:
    """Registro anônimo persistido em registry.disposal_records (sem PII)."""

    id: UUID
    point_id: UUID
    material_id: UUID
    quantity: Decimal
    unit: MaterialUnit
    considered_reuse: bool
    acknowledged_data_safety_guidance: bool
    notes: str | None
    receipt_prefix: str
    status: DisposalStatus
    source_origin: DisposalSourceOrigin
    created_by_manager_id: UUID | None
    expires_at: datetime | None
    validated_at: datetime | None
    cancelled_at: datetime | None
    created_at: datetime
    updated_at: datetime
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE
    reference_local_date: date | None = None
    items_count: int = 1
    is_exceptional_over_limit: bool = False
    exceptional_limit_reason: str | None = None
    points_eligible: bool = True
    items: tuple[DisposalItemView, ...] = ()


@dataclass(frozen=True, slots=True)
class DisposalValidationEntry:
    """Registro imutável de conferência física pelo gestor autorizado."""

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


@dataclass(frozen=True, slots=True)
class ManagerDisposalView:
    """Visão minimizada do descarte para conferência operacional do gestor."""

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
    linked_citizen_user_id: UUID | None
    created_at: datetime
    expires_at: datetime | None
    validated_at: datetime | None
    validations: tuple[DisposalValidationEntry, ...]
    items: tuple[DisposalItemView, ...] = ()
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE
    is_exceptional_over_limit: bool = False
    exceptional_limit_reason: str | None = None
    points_eligible: bool = True


@dataclass(frozen=True, slots=True)
class CitizenDisposalView:
    """Visão autenticada do histórico pessoal via citizen_disposal_links."""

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
    latest_validation: DisposalValidationEntry | None = None
    points_awarded: Decimal = Decimal("0.00")
    items: tuple[DisposalItemView, ...] = ()
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE
    points_eligible: bool = True


@dataclass(frozen=True, slots=True)
class PublicProtocolLookupView:
    """Resumo não pessoal retornado na consulta pública por protocolo."""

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
    items: tuple[DisposalItemView, ...] = ()
    reference_local_date: date | None = None
    reference_timezone: str = DEFAULT_REFERENCE_TIMEZONE


@dataclass(frozen=True, slots=True)
class MaterialImpactAggregate:
    """Totais agregados honestos por material (sem inventar equivalências)."""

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


@dataclass(frozen=True, slots=True)
class PublicImpactSummary:
    """Indicadores agregados públicos baseados exclusivamente em dados reais do banco."""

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
    by_material: tuple[MaterialImpactAggregate, ...]
    methodology_note: str
    totals_by_unit: UnitTotalsAggregate = field(default_factory=UnitTotalsAggregate)


@dataclass(frozen=True, slots=True)
class CitizenPersonalIndicators:
    """Indicadores pessoais do cidadão vinculados ao histórico opt-in."""

    total_records: int
    reported_unverified_count: int
    pending_validation_count: int
    verified_receipt_count: int
    rejected_count: int
    cancelled_count: int
    distinct_points_count: int
    points_balance: Decimal
    by_material: tuple[MaterialImpactAggregate, ...]
    totals_by_unit: UnitTotalsAggregate = field(default_factory=UnitTotalsAggregate)


@dataclass(frozen=True, slots=True)
class CitizenHistoryResult:
    """Resultado paginado do histórico do cidadão com indicadores agregados."""

    items: tuple[CitizenDisposalView, ...]
    total: int
    indicators: CitizenPersonalIndicators


@dataclass(frozen=True, slots=True)
class MaterialScoringRule:
    """Regra configurável de pontuação por material e unidade oficial."""

    material_id: UUID
    material_slug: str
    material_name: str
    unit: MaterialUnit
    points_per_unit: Decimal
    is_enabled: bool
    rule_description: str | None
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class ScoringProgramPolicy:
    """Política pública e administrativa explícita do programa de pontuação."""

    program_name: str
    is_active: bool
    policy_notes: str
    updated_at: datetime
    rules: tuple[MaterialScoringRule, ...]


@dataclass(frozen=True, slots=True)
class CitizenPointsLedgerEntry:
    """Lançamento imutável no extrato auditável de pontos."""

    id: UUID
    disposal_record_id: UUID
    receipt_prefix: str
    point_name: str
    material_name: str
    entry_type: PointsLedgerEntryType
    points_delta: Decimal
    reason: str
    created_at: datetime


@dataclass(frozen=True, slots=True)
class CitizenPointsSummary:
    """Saldo derivado dos lançamentos + extrato do cidadão."""

    program_name: str
    program_active: bool
    policy_notes: str
    current_balance: Decimal
    total_credited: Decimal
    total_reversed: Decimal
    entries: tuple[CitizenPointsLedgerEntry, ...]


@dataclass(frozen=True, slots=True)
class DisposalSubmissionResult:
    """Retorno da submissão de descarte (segredos exibidos apenas na criação)."""

    record: AnonymousDisposalRecord
    point_name: str
    material_name: str
    receipt_protocol: str | None
    claim_token: str | None
    claim_token_expires_at: datetime | None
    claim_eligible: bool
    linked_to_account: bool
    idempotent_replay: bool


@dataclass(frozen=True, slots=True)
class DisposalClaimResult:
    """Resultado atômico de reivindicação retroativa por protocolo e credencial privada."""

    disposal: CitizenDisposalView
    points_awarded: Decimal
    credit_status: str


@dataclass(frozen=True, slots=True)
class ManagerValidationResult:
    """Resultado auditado de confirmação/recusa/anulação sobre entrega."""

    disposal: ManagerDisposalView
    validation: DisposalValidationEntry
    points_credited: Decimal
    credit_status: str


@dataclass(frozen=True, kw_only=True)
class DisposalReported(DomainEvent):
    """Evento emitido quando um protocolo de descarte é persistido."""

    disposal_id: UUID
    point_id: UUID
    material_id: UUID
    quantity: str
    unit: str
    status: str = field(default=DisposalStatus.REPORTED_UNVERIFIED.value)
    source_origin: str = field(default=DisposalSourceOrigin.WEB_ANONYMOUS.value)


@dataclass(frozen=True, kw_only=True)
class DisposalPendingValidationEvent(DomainEvent):
    """Evento emitido quando o cidadão sinaliza apresentação para conferência."""

    disposal_id: UUID
    point_id: UUID


@dataclass(frozen=True, kw_only=True)
class DisposalReceiptConfirmed(DomainEvent):
    """Evento emitido quando o gestor confirma recebimento físico."""

    disposal_id: UUID
    point_id: UUID
    validator_user_id: UUID
    received_quantity: str
    conference_mode: str


@dataclass(frozen=True, kw_only=True)
class DisposalReceiptRejected(DomainEvent):
    """Evento emitido quando o gestor recusa o recebimento com justificativa."""

    disposal_id: UUID
    point_id: UUID
    validator_user_id: UUID


@dataclass(frozen=True, kw_only=True)
class DisposalCancelled(DomainEvent):
    """Evento emitido quando um relato ainda não confirmado é cancelado."""

    disposal_id: UUID
    point_id: UUID


@dataclass(frozen=True, kw_only=True)
class DisposalClaimed(DomainEvent):
    """Evento emitido na reivindicação retroativa (sem vazar segredo!)."""

    disposal_id: UUID
    user_id: UUID
    credit_status: str


@dataclass(frozen=True, kw_only=True)
class DisposalReversedWithAudit(DomainEvent):
    """Evento emitido em anulação auditada de recibo previamente confirmado."""

    disposal_id: UUID
    point_id: UUID
    actor_user_id: UUID


@dataclass(frozen=True, kw_only=True)
class ScoringPolicyUpdated(DomainEvent):
    """Evento emitido quando ADMIN atualiza política ou regra de pontuação."""

    actor_user_id: UUID
    is_active: bool


@dataclass(frozen=True, kw_only=True)
class DisposalLimitPolicyUpdated(DomainEvent):
    """Evento emitido quando ADMIN atualiza os limites diários ou por material."""

    actor_user_id: UUID
    max_protocols_per_citizen_per_day: int
    max_material_lines_per_protocol: int
    max_unit_count_per_material: int
    max_kg_per_material: str
    max_liter_per_material: str
    reference_timezone: str


def generate_receipt_protocol() -> str:
    """Gera protocolo público de alta entropia no formato ECO-XXXX-XXXX-XXXX."""
    chunks = [
        "".join(secrets.choice(PROTOCOL_ALPHABET) for _ in range(4))
        for _ in range(3)
    ]
    return f"ECO-{chunks[0]}-{chunks[1]}-{chunks[2]}"


def generate_claim_token() -> str:
    """Gera credencial privada CSPRNG de uso único para vinculação retroativa."""
    chunks = [
        "".join(secrets.choice(PROTOCOL_ALPHABET) for _ in range(4))
        for _ in range(4)
    ]
    return f"CLM-{chunks[0]}-{chunks[1]}-{chunks[2]}-{chunks[3]}"


def normalize_receipt_protocol(raw_protocol: str) -> str:
    """Normaliza código de protocolo para validação e busca por HMAC."""
    return re.sub(r"\s+", "", raw_protocol.strip().upper())


def normalize_claim_token(raw_token: str) -> str:
    """Normaliza credencial privada para comparação por HMAC."""
    return re.sub(r"\s+", "", raw_token.strip().upper())


def is_valid_receipt_protocol_format(protocol: str) -> bool:
    """Verifica formato estrutural esperado para o código de protocolo."""
    return bool(PROTOCOL_REGEX.match(protocol))


def is_valid_claim_token_format(token: str) -> bool:
    """Verifica formato estrutural esperado para a credencial privada."""
    return bool(CLAIM_TOKEN_REGEX.match(token))


def compute_receipt_hash(*, protocol: str, pepper: str) -> str:
    """Calcula HMAC-SHA256 do protocolo normalizado sem persistir o código em claro."""
    normalized = normalize_receipt_protocol(protocol)
    return hmac.new(
        pepper.encode("utf-8"),
        normalized.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def compute_claim_token_hash(*, claim_token: str, pepper: str) -> str:
    """Calcula HMAC-SHA256 com separação de domínio para credencial de reivindicação."""
    normalized = normalize_claim_token(claim_token)
    return hmac.new(
        pepper.encode("utf-8"),
        f"claim:{normalized}".encode(),
        hashlib.sha256,
    ).hexdigest()


def compute_anonymous_session_hash(*, session_token: str, pepper: str) -> str:
    """Calcula HMAC-SHA256 para sessão anônima sem armazenar IP ou identificadores invasivos."""
    return hmac.new(
        pepper.encode("utf-8"),
        f"anon-sid:{session_token.strip()}".encode(),
        hashlib.sha256,
    ).hexdigest()


def validate_timezone_name(raw_timezone: str) -> str:
    """Valida nome de fuso IANA com zoneinfo padrão da biblioteca Python."""
    cleaned = raw_timezone.strip()
    if not cleaned or len(cleaned) > 64:
        raise ValueError("INVALID_TIMEZONE")
    try:
        ZoneInfo(cleaned)
    except ZoneInfoNotFoundError as exc:
        raise ValueError("INVALID_TIMEZONE") from exc
    return cleaned


def compute_local_reference_date(*, at_utc: datetime, timezone_name: str) -> date:
    """Calcula a data civil de referência no fuso configurado mantendo UTC na persistência."""
    tz = ZoneInfo(timezone_name)
    return at_utc.astimezone(tz).date()


def sanitize_disposal_notes(raw_notes: str | None) -> str | None:
    """Remove caracteres de controle e colapsa espaços excessivos em observações."""
    if raw_notes is None:
        return None
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", raw_notes)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        return None
    return cleaned


def normalize_and_validate_quantity(
    *, raw_quantity: Decimal, expected_unit: MaterialUnit, allow_zero: bool = False
) -> Decimal:
    """Valida limites e granularidade numérica conforme a unidade do material."""
    if (not allow_zero and raw_quantity <= Decimal("0")) or (
        allow_zero and raw_quantity < Decimal("0")
    ):
        raise ValueError("INVALID_QUANTITY_RANGE")
    if raw_quantity > MAX_DISPOSAL_QUANTITY:
        raise ValueError("INVALID_QUANTITY_RANGE")

    quantized = raw_quantity.quantize(Decimal("0.01"))
    if not allow_zero and quantized <= Decimal("0"):
        raise ValueError("INVALID_QUANTITY_RANGE")

    if expected_unit == MaterialUnit.UNIT and quantized != quantized.to_integral_value():
        raise ValueError("UNIT_REQUIRES_INTEGER")

    return quantized


def calculate_awarded_points(
    *,
    is_program_active: bool,
    is_rule_enabled: bool,
    points_per_unit: Decimal,
    received_quantity: Decimal,
) -> Decimal:
    """Calcula pontuação idempotente exclusivamente quando programa e regra estiverem ativos."""
    if (
        not is_program_active
        or not is_rule_enabled
        or points_per_unit <= Decimal("0")
        or received_quantity <= Decimal("0")
    ):
        return Decimal("0.00")
    return (received_quantity * points_per_unit).quantize(Decimal("0.01"))


def validate_and_normalize_declared_item(
    *,
    material: MaterialCatalogSummary,
    declared_item_count: int | None,
    declared_measurement_value: Decimal | None,
    declared_measurement_unit: MaterialUnit | None,
) -> NormalizedDisposalItem:
    """Valida distinção rigorosa entre quantidade por itens e peso/volume sem conversões falsas."""
    if declared_item_count is not None and declared_item_count <= 0:
        raise ValueError("INVALID_ITEM_COUNT")
    if declared_item_count is not None and declared_item_count > int(MAX_DISPOSAL_QUANTITY):
        raise ValueError("INVALID_ITEM_COUNT")

    normalized_measure: Decimal | None = None
    normalized_measure_unit: MaterialUnit | None = None

    if declared_measurement_value is not None:
        if declared_measurement_unit is None or declared_measurement_unit == MaterialUnit.UNIT:
            raise ValueError("INVALID_MEASUREMENT_UNIT")
        if declared_measurement_value <= Decimal("0"):
            raise ValueError("MEASUREMENT_ZERO_NOT_ALLOWED")
        if declared_measurement_value > MAX_DISPOSAL_QUANTITY:
            raise ValueError("INVALID_DISPOSAL_QUANTITY")
        quantized = declared_measurement_value.quantize(Decimal("0.01"))
        if quantized <= Decimal("0"):
            raise ValueError("MEASUREMENT_ZERO_NOT_ALLOWED")
        normalized_measure = quantized
        normalized_measure_unit = declared_measurement_unit
    elif declared_measurement_unit is not None:
        raise ValueError("MEASUREMENT_VALUE_REQUIRED_WITH_UNIT")

    if declared_item_count is None and normalized_measure is None:
        raise ValueError("ITEM_OR_MEASUREMENT_REQUIRED")

    if material.default_unit == MaterialUnit.UNIT:
        if declared_item_count is None:
            raise ValueError("DISPOSAL_UNIT_MISMATCH")
        if normalized_measure_unit is not None and normalized_measure_unit != MaterialUnit.KG:
            raise ValueError("DISPOSAL_UNIT_MISMATCH")
    elif material.default_unit == MaterialUnit.KG:
        if normalized_measure_unit is not None and normalized_measure_unit != MaterialUnit.KG:
            raise ValueError("DISPOSAL_UNIT_MISMATCH")
    elif material.default_unit == MaterialUnit.LITER:
        if normalized_measure_unit is not None and normalized_measure_unit != MaterialUnit.LITER:
            raise ValueError("DISPOSAL_UNIT_MISMATCH")

    if normalized_measure is not None and normalized_measure_unit is not None:
        legacy_qty = normalized_measure
        legacy_unit: MaterialUnit = normalized_measure_unit
    else:
        assert declared_item_count is not None
        legacy_qty = Decimal(declared_item_count).quantize(Decimal("0.01"))
        legacy_unit = MaterialUnit.UNIT

    return NormalizedDisposalItem(
        material_id=material.material_id,
        material_name=material.name,
        material_slug=material.slug,
        material_default_unit=material.default_unit,
        declared_item_count=declared_item_count,
        declared_measurement_value=normalized_measure,
        declared_measurement_unit=normalized_measure_unit,
        legacy_quantity=legacy_qty,
        legacy_unit=legacy_unit,
    )


def find_public_limit_violation(
    *,
    item: NormalizedDisposalItem,
    policy: DisposalLimitPolicy,
) -> tuple[str, str] | None:
    """Verifica separadamente limites de contagem, KG e LITER sem soma inválida."""
    if (
        item.declared_item_count is not None
        and item.declared_item_count > policy.max_unit_count_per_material
    ):
        return (
            "UNIT_LIMIT",
            (
                f"O material '{item.material_name}' permite no máximo "
                f"{policy.max_unit_count_per_material} unidade(s) por envio público."
            ),
        )
    if (
        item.declared_measurement_value is not None
        and item.declared_measurement_unit == MaterialUnit.KG
        and item.declared_measurement_value > policy.max_kg_per_material
    ):
        return (
            "KG_LIMIT",
            (
                f"Peso declarado de {item.declared_measurement_value} kg para "
                f"'{item.material_name}' excede o limite de {policy.max_kg_per_material} kg."
            ),
        )
    if (
        item.declared_measurement_value is not None
        and item.declared_measurement_unit == MaterialUnit.LITER
        and item.declared_measurement_value > policy.max_liter_per_material
    ):
        return (
            "LITER_LIMIT",
            (
                f"Volume declarado de {item.declared_measurement_value} L para "
                f"'{item.material_name}' excede o limite de {policy.max_liter_per_material} L."
            ),
        )
    return None


def calculate_item_awarded_points(
    *,
    is_program_active: bool,
    is_rule_enabled: bool,
    points_per_unit: Decimal,
    rule_unit: MaterialUnit,
    received_item_count: int | None,
    received_measurement_value: Decimal | None,
    received_measurement_unit: MaterialUnit | None,
) -> tuple[Decimal, str | None]:
    """Calcula pontos de uma linha sem nunca gerar pontos por KG quando não houve pesagem."""
    if not is_program_active or not is_rule_enabled or points_per_unit <= Decimal("0"):
        return Decimal("0.00"), "RULE_INACTIVE"

    if rule_unit == MaterialUnit.UNIT:
        if received_item_count is None or received_item_count <= 0:
            return Decimal("0.00"), "ITEM_COUNT_NOT_CONFIRMED"
        return (Decimal(received_item_count) * points_per_unit).quantize(Decimal("0.01")), None

    if rule_unit == MaterialUnit.KG:
        if (
            received_measurement_unit != MaterialUnit.KG
            or received_measurement_value is None
            or received_measurement_value <= Decimal("0")
        ):
            return Decimal("0.00"), "WEIGHT_NOT_MEASURED_FOR_KG_RULE"
        return (received_measurement_value * points_per_unit).quantize(Decimal("0.01")), None

    if rule_unit == MaterialUnit.LITER:
        if (
            received_measurement_unit != MaterialUnit.LITER
            or received_measurement_value is None
            or received_measurement_value <= Decimal("0")
        ):
            return Decimal("0.00"), "VOLUME_NOT_MEASURED_FOR_LITER_RULE"
        return (received_measurement_value * points_per_unit).quantize(Decimal("0.01")), None

    return Decimal("0.00"), "UNSUPPORTED_RULE_UNIT"
