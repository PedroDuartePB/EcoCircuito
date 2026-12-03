from __future__ import annotations

from collections.abc import Sequence
from enum import StrEnum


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


def summarize_point_capacity_status(statuses: Sequence[CapacityStatus]) -> CapacityStatus:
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
