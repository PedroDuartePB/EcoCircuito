from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from app.shared.domain.capacity import CapacityStatus, ReceivingCost

from .errors import InvalidSearchParametersError, InvalidSuggestionError

# Centro urbano verificado de Rio Tinto — PB (IBGE 2512903, SIRGAS2000 / WGS84)
DEFAULT_SEARCH_CENTER_LAT = -6.81136
DEFAULT_SEARCH_CENTER_LON = -35.07543
DEFAULT_SEARCH_CENTER_LABEL = "Rio Tinto, PB"
DEFAULT_SEARCH_RADIUS_KM = 30.0
MIN_SEARCH_RADIUS_KM = 1.0
MAX_SEARCH_RADIUS_KM = 100.0
MAX_PAGE_SIZE = 50


class SuggestionStatus(StrEnum):
    """Estados do fluxo de moderação administrativa das sugestões de cidadãos."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class SuggestionApprovalAction(StrEnum):
    """Ações explícitas de aprovação sem publicação automática."""

    CREATE_DRAFT = "CREATE_DRAFT"
    LINK_EXISTING = "LINK_EXISTING"


@dataclass(frozen=True, kw_only=True)
class SearchQueryCriteria:
    center_lat: float
    center_lon: float
    center_label: str
    is_default_region: bool
    radius_km: float
    query_text: str | None
    material_id: UUID | None
    availability: CapacityStatus | None
    only_available: bool
    only_free: bool
    page: int
    page_size: int


@dataclass(frozen=True, kw_only=True)
class AcceptedMaterialAvailability:
    material_id: UUID
    material_name: str
    slug: str
    availability: CapacityStatus


@dataclass(frozen=True, kw_only=True)
class PublicSearchPoint:
    id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    latitude: float | None
    longitude: float | None
    has_coordinates: bool
    distance_meters: float | None
    distance_km: float | None
    opening_hours: str
    weekly_hours: dict[str, Any] | None = None
    receiving_cost: ReceivingCost
    receiving_cost_details: str | None
    capacity_status: CapacityStatus
    accepted_materials: list[AcceptedMaterialAvailability]
    verified: bool
    verified_at: datetime | None
    updated_at: datetime


@dataclass(frozen=True, kw_only=True)
class PublicSearchResult:
    criteria: SearchQueryCriteria
    total: int
    items: list[PublicSearchPoint]


@dataclass(frozen=True, kw_only=True)
class DuplicatePointMatch:
    point_id: UUID
    name: str
    address: str
    neighborhood: str
    city: str
    state: str
    publication_status: str
    distance_meters: float | None


@dataclass(frozen=True, kw_only=True)
class PointSuggestionRecord:
    id: UUID
    submitted_by_user_id: UUID | None
    proposed_name: str
    proposed_address: str
    proposed_neighborhood: str
    proposed_city: str
    proposed_state: str
    location_reference: str | None
    latitude: float | None
    longitude: float | None
    notes: str | None
    status: SuggestionStatus
    linked_point_id: UUID | None
    linked_point_name: str | None
    admin_review_note: str | None
    reviewed_by: UUID | None
    reviewed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    potential_duplicates: list[DuplicatePointMatch]


def _clean_text(value: str | None, *, max_len: int, field_label: str, min_len: int = 0) -> str:
    raw = (value or "").strip()
    no_ctrl = "".join(ch for ch in raw if ord(ch) >= 32)
    cleaned = " ".join(no_ctrl.split())
    if len(cleaned) < min_len:
        raise InvalidSuggestionError(
            f"O campo '{field_label}' deve conter pelo menos {min_len} caracteres."
        )
    if len(cleaned) > max_len:
        raise InvalidSuggestionError(
            f"O campo '{field_label}' não pode exceder {max_len} caracteres."
        )
    return cleaned


def _validate_lat_lon_pair(
    latitude: float | None,
    longitude: float | None,
    *,
    error_cls: type[InvalidSearchParametersError] | type[InvalidSuggestionError],
) -> tuple[float, float] | None:
    if latitude is None and longitude is None:
        return None
    if latitude is None or longitude is None:
        raise error_cls("Informe latitude e longitude em conjunto ou deixe ambas vazias.")
    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        raise error_cls("As coordenadas geográficas devem ser números válidos e finitos.")
    if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
        raise error_cls(
            "Coordenadas geográficas fora dos limites válidos (lat [-90, 90], lon [-180, 180])."
        )
    return float(latitude), float(longitude)


def validate_search_query(
    *,
    lat: float | None,
    lon: float | None,
    radius_km: float,
    query_text: str | None,
    material_id: UUID | None,
    availability: CapacityStatus | None,
    only_available: bool,
    only_free: bool,
    page: int,
    page_size: int,
) -> SearchQueryCriteria:
    """Valida parâmetros da busca pública geoespacial com Rio Tinto-PB como origem padrão."""
    pair = _validate_lat_lon_pair(lat, lon, error_cls=InvalidSearchParametersError)
    if pair is None:
        center_lat = DEFAULT_SEARCH_CENTER_LAT
        center_lon = DEFAULT_SEARCH_CENTER_LON
        center_label = DEFAULT_SEARCH_CENTER_LABEL
        is_default = True
    else:
        center_lat, center_lon = pair
        center_label = "Localização selecionada"
        is_default = (
            abs(center_lat - DEFAULT_SEARCH_CENTER_LAT) < 1e-5
            and abs(center_lon - DEFAULT_SEARCH_CENTER_LON) < 1e-5
        )
        if is_default:
            center_label = DEFAULT_SEARCH_CENTER_LABEL

    if (
        not math.isfinite(radius_km)
        or radius_km < MIN_SEARCH_RADIUS_KM
        or radius_km > MAX_SEARCH_RADIUS_KM
    ):
        raise InvalidSearchParametersError(
            f"O raio de busca deve estar entre {int(MIN_SEARCH_RADIUS_KM)} km "
            f"e {int(MAX_SEARCH_RADIUS_KM)} km."
        )

    if page < 1:
        raise InvalidSearchParametersError("O número da página deve ser maior ou igual a 1.")
    if page_size < 1 or page_size > MAX_PAGE_SIZE:
        raise InvalidSearchParametersError(
            f"O tamanho da página deve estar entre 1 e {MAX_PAGE_SIZE}."
        )

    clean_q: str | None = None
    if query_text is not None:
        no_ctrl = "".join(ch for ch in query_text.strip() if ord(ch) >= 32)
        stripped = " ".join(no_ctrl.split())
        if len(stripped) > 120:
            raise InvalidSearchParametersError(
                "O termo de busca não pode exceder 120 caracteres."
            )
        clean_q = stripped or None

    return SearchQueryCriteria(
        center_lat=center_lat,
        center_lon=center_lon,
        center_label=center_label,
        is_default_region=is_default,
        radius_km=round(float(radius_km), 2),
        query_text=clean_q,
        material_id=material_id,
        availability=availability,
        only_available=only_available,
        only_free=only_free,
        page=page,
        page_size=page_size,
    )


def validate_suggestion_inputs(
    *,
    name: str,
    address: str,
    neighborhood: str,
    city: str,
    state: str,
    location_reference: str | None,
    latitude: float | None,
    longitude: float | None,
    notes: str | None,
) -> tuple[str, str, str, str, str, str | None, tuple[float, float] | None, str | None]:
    """Valida e higieniza sugestão pública de novo ponto sem exigir dados pessoais."""
    clean_name = _clean_text(name, min_len=3, max_len=160, field_label="Nome do local")
    clean_addr = _clean_text(address, min_len=5, max_len=280, field_label="Endereço")
    clean_neigh = _clean_text(neighborhood, min_len=2, max_len=120, field_label="Bairro")
    clean_city = _clean_text(city, min_len=2, max_len=120, field_label="Cidade")
    clean_state = _clean_text(state, min_len=2, max_len=60, field_label="Estado")
    clean_ref = (
        _clean_text(
            location_reference, min_len=0, max_len=240, field_label="Referência de localização"
        )
        or None
    )
    clean_notes = (
        _clean_text(notes, min_len=0, max_len=500, field_label="Observações") or None
    )
    coords = _validate_lat_lon_pair(latitude, longitude, error_cls=InvalidSuggestionError)
    return (
        clean_name,
        clean_addr,
        clean_neigh,
        clean_city,
        clean_state,
        clean_ref,
        coords,
        clean_notes,
    )


def validate_suggestion_rejection_note(note: str | None) -> str:
    """Valida motivo obrigatório da rejeição de sugestão administrativa."""
    cleaned = _clean_text(
        note, min_len=4, max_len=500, field_label="Motivo da rejeição"
    )
    return cleaned
