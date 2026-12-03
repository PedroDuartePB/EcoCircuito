from __future__ import annotations

from uuid import uuid4

import pytest

from app.modules.capacity.domain.entities import validate_point_info_inputs
from app.modules.capacity.domain.errors import InvalidPointInfoError
from app.modules.search.domain.entities import (
    DEFAULT_SEARCH_CENTER_LAT,
    DEFAULT_SEARCH_CENTER_LON,
    DEFAULT_SEARCH_RADIUS_KM,
    validate_search_query,
    validate_suggestion_inputs,
    validate_suggestion_rejection_note,
)
from app.modules.search.domain.errors import (
    InvalidSearchParametersError,
    InvalidSuggestionError,
)
from app.shared.domain.capacity import CapacityStatus, ReceivingCost
from app.shared.domain.geo_consistency import detect_geo_address_inconsistency
from app.shared.domain.opening_hours import (
    DayOpeningMode,
    format_weekly_hours_summary,
    validate_and_normalize_weekly_hours,
)


def test_default_search_origin_is_rio_tinto_pb() -> None:
    criteria = validate_search_query(
        lat=None,
        lon=None,
        radius_km=DEFAULT_SEARCH_RADIUS_KM,
        query_text=None,
        material_id=None,
        availability=None,
        only_available=False,
        only_free=False,
        page=1,
        page_size=20,
    )
    assert criteria.center_lat == DEFAULT_SEARCH_CENTER_LAT
    assert criteria.center_lon == DEFAULT_SEARCH_CENTER_LON
    assert criteria.center_label == "Rio Tinto, PB"
    assert criteria.is_default_region is True
    assert criteria.radius_km == 30.0


def test_search_validation_rejects_invalid_coordinates_radius_and_pagination() -> None:
    mid = uuid4()
    valid = validate_search_query(
        lat=-6.8337,
        lon=-35.1213,
        radius_km=15.0,
        query_text="  Mamanguape   Centro ",
        material_id=mid,
        availability=CapacityStatus.AVAILABLE,
        only_available=True,
        only_free=True,
        page=2,
        page_size=10,
    )
    assert valid.is_default_region is False
    assert valid.query_text == "Mamanguape Centro"
    assert valid.material_id == mid

    for bad_lat, bad_lon in (
        (-6.8, None),
        (None, -35.0),
        (95.0, -35.0),
        (-6.8, -190.0),
        (float("nan"), -35.0),
    ):
        with pytest.raises(InvalidSearchParametersError):
            validate_search_query(
                lat=bad_lat,
                lon=bad_lon,
                radius_km=30.0,
                query_text=None,
                material_id=None,
                availability=None,
                only_available=False,
                only_free=False,
                page=1,
                page_size=20,
            )

    for bad_radius in (0.0, 0.5, -10.0, 101.0, float("inf")):
        with pytest.raises(InvalidSearchParametersError):
            validate_search_query(
                lat=None,
                lon=None,
                radius_km=bad_radius,
                query_text=None,
                material_id=None,
                availability=None,
                only_available=False,
                only_free=False,
                page=1,
                page_size=20,
            )

    with pytest.raises(InvalidSearchParametersError):
        validate_search_query(
            lat=None,
            lon=None,
            radius_km=30.0,
            query_text=None,
            material_id=None,
            availability=None,
            only_available=False,
            only_free=False,
            page=0,
            page_size=20,
        )

    with pytest.raises(InvalidSearchParametersError):
        validate_search_query(
            lat=None,
            lon=None,
            radius_km=30.0,
            query_text=None,
            material_id=None,
            availability=None,
            only_available=False,
            only_free=False,
            page=1,
            page_size=51,
        )


def test_suggestion_validation_sanitizes_text_and_validates_coords() -> None:
    cleaned = validate_suggestion_inputs(
        name="  Ecoponto\x00 Praça Central ",
        address=" Rua da Igreja, 45 ",
        neighborhood=" Centro ",
        city=" Rio Tinto ",
        state=" PB ",
        location_reference=" Ao lado da escola ",
        latitude=-6.81136,
        longitude=-35.07543,
        notes=" Recebe cabos e pilhas ",
    )
    assert cleaned[0] == "Ecoponto Praça Central"
    assert cleaned[6] == (-6.81136, -35.07543)

    with pytest.raises(InvalidSuggestionError):
        validate_suggestion_inputs(
            name="AB",
            address="Rua A, 10",
            neighborhood="Centro",
            city="Rio Tinto",
            state="PB",
            location_reference=None,
            latitude=None,
            longitude=None,
            notes=None,
        )

    with pytest.raises(InvalidSuggestionError):
        validate_suggestion_inputs(
            name="Local Válido",
            address="Rua A, 100",
            neighborhood="Centro",
            city="Rio Tinto",
            state="PB",
            location_reference=None,
            latitude=-6.81,
            longitude=None,
            notes=None,
        )

    assert validate_suggestion_rejection_note("  Local duplicado ") == "Local duplicado"
    with pytest.raises(InvalidSuggestionError):
        validate_suggestion_rejection_note("nao")


def _sample_weekly(overrides: dict[str, dict[str, object]] | None = None) -> dict[str, object]:
    base: dict[str, object] = {
        day: {"mode": DayOpeningMode.NOT_INFORMED.value, "intervals": []}
        for day in (
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        )
    }
    if overrides:
        base.update(overrides)
    return base


def test_weekly_opening_hours_validation_and_summary() -> None:
    schedule = _sample_weekly(
        {
            "monday": {
                "mode": "CUSTOM",
                "intervals": [
                    {"start": "13:00", "end": "17:00"},
                    {"start": "08:00", "end": "12:00"},
                ],
            },
            "tuesday": {"mode": "CUSTOM", "intervals": [{"start": "08:00", "end": "17:00"}]},
            "wednesday": {"mode": "OPEN_24H", "intervals": []},
            "thursday": {"mode": "CLOSED", "intervals": []},
        }
    )
    normalized = validate_and_normalize_weekly_hours(schedule)
    # Intervalos fora de ordem devem ser ordenados cronologicamente
    assert normalized["monday"]["intervals"] == [
        {"start": "08:00", "end": "12:00"},
        {"start": "13:00", "end": "17:00"},
    ]
    summary = format_weekly_hours_summary(normalized)
    assert "Seg: 08:00-12:00, 13:00-17:00" in summary
    assert "Qua: 24h" in summary
    assert "Qui: Fechado" in summary

    all_empty = validate_and_normalize_weekly_hours(_sample_weekly())
    assert format_weekly_hours_summary(all_empty) == "Horário não informado"

    all_closed = validate_and_normalize_weekly_hours(
        _sample_weekly(
            {
                d: {"mode": "CLOSED", "intervals": []}
                for d in (
                    "monday",
                    "tuesday",
                    "wednesday",
                    "thursday",
                    "friday",
                    "saturday",
                    "sunday",
                )
            }
        )
    )
    assert format_weekly_hours_summary(all_closed) == "Fechado todos os dias"

    # Intervalos sobrepostos
    with pytest.raises(ValueError, match="sobrepor"):
        validate_and_normalize_weekly_hours(
            _sample_weekly(
                {
                    "monday": {
                        "mode": "CUSTOM",
                        "intervals": [
                            {"start": "08:00", "end": "13:00"},
                            {"start": "12:00", "end": "17:00"},
                        ],
                    }
                }
            )
        )

    # Término antes do início ou horário inválido 24h
    for bad_day in (
        {"mode": "CUSTOM", "intervals": [{"start": "17:00", "end": "08:00"}]},
        {"mode": "CUSTOM", "intervals": [{"start": "25:00", "end": "26:00"}]},
        {"mode": "CLOSED", "intervals": [{"start": "08:00", "end": "12:00"}]},
        {"mode": "OPEN_24H", "intervals": [{"start": "00:00", "end": "23:59"}]},
        {"mode": "CUSTOM", "intervals": []},
    ):
        with pytest.raises(ValueError):
            validate_and_normalize_weekly_hours(_sample_weekly({"friday": bad_day}))


def test_point_info_validation_and_geo_inconsistency_detection() -> None:
    cleaned = validate_point_info_inputs(
        name="  EcoPonto   Guararapes ",
        address=" Av. Epitácio Pessoa, 500 ",
        neighborhood=" Bancários ",
        city=" João Pessoa ",
        state=" pb ",
        receiving_cost=ReceivingCost.FREE,
        receiving_cost_details="  Recebe sem taxa  ",
    )
    assert cleaned[0] == "EcoPonto Guararapes"
    assert cleaned[4] == "PB"
    assert cleaned[6] == "Recebe sem taxa"

    for bad_state in ("ZZ", "12", "P", "Paraiba"):
        with pytest.raises(InvalidPointInfoError):
            validate_point_info_inputs(
                name="Ponto Válido",
                address="Rua Principal, 10",
                neighborhood="Centro",
                city="Rio Tinto",
                state=bad_state,
                receiving_cost=ReceivingCost.NOT_INFORMED,
                receiving_cost_details=None,
            )

    with pytest.raises(InvalidPointInfoError):
        validate_point_info_inputs(
            name="A",
            address="Rua Principal, 10",
            neighborhood="Centro",
            city="Rio Tinto",
            state="PB",
            receiving_cost=ReceivingCost.FREE,
            receiving_cost_details=None,
        )

    # Endereço de Recife com coordenadas de João Pessoa dispara alerta consistente (> 35 km)
    mismatch = detect_geo_address_inconsistency(
        city="Recife",
        state="PE",
        latitude=-7.1430,
        longitude=-34.8430,
    )
    assert mismatch is not None
    assert "Recife/PE" in mismatch

    # Endereço de João Pessoa com coordenadas de Bancários não dispara alerta
    assert (
        detect_geo_address_inconsistency(
            city="João Pessoa",
            state="PB",
            latitude=-7.1430,
            longitude=-34.8430,
        )
        is None
    )
