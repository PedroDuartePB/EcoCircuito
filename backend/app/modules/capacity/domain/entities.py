from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from .errors import (
    CapacityLimitExceededError,
    IncompatibleUnitError,
    InvalidCapacityError,
    InvalidCoordinatesError,
    InvalidOvercapacityReasonError,
    MaxCapacityChangeRestrictedError,
)


class MaterialUnit(StrEnum):
    """Unidade explícita de capacidade operacional — nunca misturada entre métricas."""

    KG = "KG"
    UNIT = "UNIT"
    LITER = "LITER"


class CapacityStatus(StrEnum):
    """Estados categóricos públicos de disponibilidade de capacidade."""

    AVAILABLE = "AVAILABLE"
    NEAR_LIMIT = "NEAR_LIMIT"
    FULL = "FULL"
    NOT_INFORMED = "NOT_INFORMED"


class PublicationStatus(StrEnum):
    """Ciclo de validação/publicação de ponto de coleta (ADR-010)."""

    DRAFT = "DRAFT"
    VERIFIED = "VERIFIED"
    SUSPENDED = "SUSPENDED"


class ReceivingCost(StrEnum):
    """Política explícita de custo de recebimento (ADR-011)."""

    FREE = "FREE"
    PAID = "PAID"
    NOT_INFORMED = "NOT_INFORMED"


class PointRequestType(StrEnum):
    """Tipos suportados de solicitação iniciada por POINT_MANAGER."""

    NEW_POINT = "NEW_POINT"
    LINK_EXISTING = "LINK_EXISTING"
    CAPACITY_LIMIT_CHANGE = "CAPACITY_LIMIT_CHANGE"


class PointRequestStatus(StrEnum):
    """Estados do fluxo de análise administrativa de solicitação."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


_ZERO = Decimal("0")
_NEAR_LIMIT_RATIO = Decimal("0.8")
_FULL_RATIO = Decimal("1")
_HUNDRED = Decimal("100")


def validate_capacity_values(
    *,
    current_volume: Decimal,
    max_capacity: Decimal,
) -> tuple[Decimal, Decimal]:
    """Valida limites numéricos operacionais de capacidade (sem NaN, negativos ou zero)."""
    if not current_volume.is_finite() or not max_capacity.is_finite():
        raise InvalidCapacityError("Os valores de capacidade devem ser números válidos e finitos.")
    if max_capacity <= _ZERO:
        raise InvalidCapacityError("A capacidade máxima deve ser maior que zero.")
    if current_volume < _ZERO:
        raise InvalidCapacityError("O volume atual não pode ser negativo.")
    return current_volume, max_capacity


def compute_capacity_status(
    *,
    current_volume: Decimal | None,
    max_capacity: Decimal | None,
) -> CapacityStatus:
    """Calcula estado público categórico com precisão Decimal (<80%, 80-99,99%, >=100%)."""
    if current_volume is None or max_capacity is None:
        return CapacityStatus.NOT_INFORMED

    clean_volume, clean_max = validate_capacity_values(
        current_volume=current_volume,
        max_capacity=max_capacity,
    )
    ratio = clean_volume / clean_max
    if ratio >= _FULL_RATIO:
        return CapacityStatus.FULL
    if ratio >= _NEAR_LIMIT_RATIO:
        return CapacityStatus.NEAR_LIMIT
    return CapacityStatus.AVAILABLE


def compute_occupancy_percentage(
    *,
    current_volume: Decimal,
    max_capacity: Decimal,
) -> Decimal:
    """Calcula percentual interno de ocupação (restrito a rotas privadas autorizadas)."""
    clean_volume, clean_max = validate_capacity_values(
        current_volume=current_volume,
        max_capacity=max_capacity,
    )
    return ((clean_volume / clean_max) * _HUNDRED).quantize(Decimal("0.01"))


def summarize_point_capacity_status(statuses: list[CapacityStatus]) -> CapacityStatus:
    """Consolida disponibilidade pública agregada sem presumir capacidade não informada."""
    if not statuses:
        return CapacityStatus.NOT_INFORMED
    if any(item == CapacityStatus.AVAILABLE for item in statuses):
        return CapacityStatus.AVAILABLE
    if any(item == CapacityStatus.NEAR_LIMIT for item in statuses):
        return CapacityStatus.NEAR_LIMIT
    if any(item == CapacityStatus.FULL for item in statuses):
        return CapacityStatus.FULL
    return CapacityStatus.NOT_INFORMED


def validate_unit_compatibility(*, requested: MaterialUnit, expected: MaterialUnit) -> None:
    """Impede mistura incompatível entre unidades (kg, unidades, litros)."""
    if requested != expected:
        raise IncompatibleUnitError(
            f"Unidade incompatível para este material: esperado '{expected.value}', "
            f"recebido '{requested.value}'."
        )


def validate_coordinates(
    latitude: float | None, longitude: float | None
) -> tuple[float, float] | None:
    """Valida coordenadas geográficas WGS84 do ponto de coleta."""
    if latitude is None and longitude is None:
        return None
    if latitude is None or longitude is None:
        raise InvalidCoordinatesError(
            "Informe latitude e longitude em conjunto ou deixe ambas vazias."
        )
    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        raise InvalidCoordinatesError("As coordenadas geográficas devem ser números finitos.")
    if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
        raise InvalidCoordinatesError(
            "Coordenadas fora dos limites válidos (lat [-90, 90], lon [-180, 180])."
        )
    return latitude, longitude


_MIN_OVERCAPACITY_REASON_LEN = 10
_MAX_OVERCAPACITY_REASON_LEN = 500


@dataclass(frozen=True, kw_only=True)
class CapacityTransitionDecision:
    """Resultado determinístico da regra rígida de capacidade e regularização histórica."""

    is_overcapacity: bool
    excess_volume: Decimal
    is_corrective_reduction: bool


def compute_overcapacity_excess(*, current_volume: Decimal, max_capacity: Decimal) -> Decimal:
    """Calcula excesso operacional em Decimal (zero quando dentro da capacidade máxima)."""
    clean_volume, clean_max = validate_capacity_values(
        current_volume=current_volume,
        max_capacity=max_capacity,
    )
    excess = clean_volume - clean_max
    return excess if excess > _ZERO else _ZERO


def validate_overcapacity_reason(reason: str | None) -> str:
    """Valida justificativa textual para alterações administrativas auditadas de limite."""
    if reason is None:
        raise InvalidOvercapacityReasonError(
            "Informe uma justificativa operacional obrigatória (mínimo de 10 caracteres)."
        )
    cleaned = " ".join(reason.strip().split())
    if len(cleaned) < _MIN_OVERCAPACITY_REASON_LEN:
        raise InvalidOvercapacityReasonError(
            "A justificativa deve ser informativa e conter pelo menos 10 caracteres."
        )
    if len(cleaned) > _MAX_OVERCAPACITY_REASON_LEN:
        raise InvalidOvercapacityReasonError(
            "A justificativa excede o limite máximo de 500 caracteres."
        )
    alnum_chars = [ch.lower() for ch in cleaned if ch.isalnum()]
    if len(alnum_chars) < 5 or len(set(alnum_chars)) < 3:
        raise InvalidOvercapacityReasonError(
            "A justificativa informada é insuficiente. Descreva o motivo operacional real."
        )
    return cleaned


def evaluate_capacity_update_rule(
    *,
    previous_volume: Decimal | None,
    previous_max_capacity: Decimal | None,
    new_volume: Decimal,
    new_max_capacity: Decimal,
    allow_max_capacity_change: bool = False,
) -> CapacityTransitionDecision:
    """Aplica bloqueio rígido acima do limite máximo, trava de max_capacity e redução corretiva."""
    clean_volume, clean_max = validate_capacity_values(
        current_volume=new_volume,
        max_capacity=new_max_capacity,
    )

    if (
        previous_max_capacity is not None
        and clean_max != previous_max_capacity
        and not allow_max_capacity_change
    ):
        raise MaxCapacityChangeRestrictedError(
            "A capacidade máxima de um material já configurado não pode ser alterada "
            "diretamente pelo gestor. Solicite alteração administrativa."
        )

    was_overcapacity = (
        previous_volume is not None
        and previous_max_capacity is not None
        and previous_volume > previous_max_capacity
    )
    excess = compute_overcapacity_excess(
        current_volume=clean_volume,
        max_capacity=clean_max,
    )
    if excess <= _ZERO:
        return CapacityTransitionDecision(
            is_overcapacity=False,
            excess_volume=_ZERO,
            is_corrective_reduction=was_overcapacity,
        )

    # Regra rígida: nunca criar sobrecarga nova, nunca aumentar excesso
    # e nunca reduzir limite abaixo do volume já armazenado.
    if not was_overcapacity or previous_volume is None or previous_max_capacity is None:
        raise CapacityLimitExceededError(
            "A quantidade informada ultrapassa a capacidade máxima permitida para este material."
        )
    if clean_max < previous_max_capacity:
        raise CapacityLimitExceededError(
            "A capacidade máxima não pode ser reduzida abaixo do volume atualmente armazenado."
        )
    if clean_volume > previous_volume:
        raise CapacityLimitExceededError(
            "A quantidade informada ultrapassa a capacidade máxima permitida para este material."
        )
    if clean_volume == previous_volume and clean_max == previous_max_capacity:
        raise CapacityLimitExceededError(
            "Sobrecarga histórica identificada. Reduza a quantidade armazenada "
            "para regularizar a capacidade."
        )

    return CapacityTransitionDecision(
        is_overcapacity=True,
        excess_volume=excess,
        is_corrective_reduction=True,
    )


@dataclass(frozen=True, kw_only=True)
class MaterialCategory:
    """Categoria oficial de resíduo eletrônico no schema location."""

    id: UUID
    slug: str
    name: str
    default_unit: MaterialUnit


@dataclass(frozen=True, kw_only=True)
class CollectionPoint:
    """Ponto de coleta oficial gerenciado no schema location."""

    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    latitude: float | None
    longitude: float | None
    opening_hours: str
    receiving_cost: ReceivingCost
    receiving_cost_details: str | None
    publication_status: PublicationStatus
    verified_at: datetime | None
    verified_by: UUID | None
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, kw_only=True)
class PointCapacityRecord:
    """Capacidade operacional privada por ponto e material."""

    id: UUID
    point_id: UUID
    material_id: UUID
    material_name: str
    unit: MaterialUnit
    max_capacity: Decimal
    current_volume: Decimal
    status: CapacityStatus
    version: int
    updated_by: UUID | None
    updated_at: datetime


@dataclass(frozen=True, kw_only=True)
class CapacityAuditEntry:
    """Registro auditável imutável de alterações de capacidade."""

    id: UUID
    point_id: UUID
    material_id: UUID
    material_name: str
    actor_user_id: UUID | None
    actor_role: str
    previous_unit: str | None
    previous_max_capacity: Decimal | None
    previous_current_volume: Decimal | None
    previous_status: str
    new_unit: str
    new_max_capacity: Decimal
    new_current_volume: Decimal
    new_status: str
    previous_version: int | None
    new_version: int
    is_exceptional: bool = False
    overcapacity_reason: str | None = None
    audit_note: str | None = None
    created_at: datetime


@dataclass(frozen=True, kw_only=True)
class PointManagerLink:
    """Vínculo formal de responsabilidade em location.point_managers."""

    point_id: UUID
    user_id: UUID
    assigned_by: UUID | None
    created_at: datetime


@dataclass(frozen=True, kw_only=True)
class PointRequest:
    """Solicitação formal de cadastro de novo ponto ou vínculo a ponto existente."""

    id: UUID
    requester_user_id: UUID
    request_type: PointRequestType
    status: PointRequestStatus
    target_point_id: UUID | None
    target_material_id: UUID | None = None
    proposed_max_capacity: Decimal | None = None
    proposed_name: str | None
    proposed_address: str | None
    proposed_neighborhood: str | None
    proposed_city: str | None
    proposed_state: str | None
    proposed_latitude: float | None
    proposed_longitude: float | None
    proposed_opening_hours: str | None
    proposed_receiving_cost: ReceivingCost | None
    proposed_receiving_cost_details: str | None
    request_notes: str | None
    reviewed_by_user_id: UUID | None
    review_note: str | None
    created_at: datetime
    reviewed_at: datetime | None
    updated_at: datetime
