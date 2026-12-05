from __future__ import annotations

from decimal import Decimal

import pytest

from app.modules.capacity.domain.entities import (
    CapacityStatus,
    MaterialUnit,
    compute_capacity_status,
    compute_occupancy_percentage,
    compute_overcapacity_excess,
    evaluate_capacity_update_rule,
    summarize_point_capacity_status,
    validate_coordinates,
    validate_unit_compatibility,
)
from app.modules.capacity.domain.errors import (
    CapacityLimitExceededError,
    IncompatibleUnitError,
    InvalidCapacityError,
    InvalidCoordinatesError,
    InvalidOvercapacityReasonError,
    MaxCapacityChangeRestrictedError,
)


def test_capacity_status_thresholds_with_decimal_precision() -> None:
    assert (
        compute_capacity_status(current_volume=Decimal("0"), max_capacity=Decimal("100"))
        == CapacityStatus.AVAILABLE
    )
    assert (
        compute_capacity_status(current_volume=Decimal("79.99"), max_capacity=Decimal("100"))
        == CapacityStatus.AVAILABLE
    )
    assert (
        compute_capacity_status(current_volume=Decimal("80"), max_capacity=Decimal("100"))
        == CapacityStatus.NEAR_LIMIT
    )
    assert (
        compute_capacity_status(current_volume=Decimal("99.99"), max_capacity=Decimal("100"))
        == CapacityStatus.NEAR_LIMIT
    )
    assert (
        compute_capacity_status(current_volume=Decimal("100"), max_capacity=Decimal("100"))
        == CapacityStatus.FULL
    )
    assert (
        compute_capacity_status(current_volume=Decimal("125"), max_capacity=Decimal("100"))
        == CapacityStatus.FULL
    )


def test_capacity_status_not_informed_never_presumed_available() -> None:
    assert (
        compute_capacity_status(current_volume=None, max_capacity=Decimal("100"))
        == CapacityStatus.NOT_INFORMED
    )
    assert (
        compute_capacity_status(current_volume=Decimal("10"), max_capacity=None)
        == CapacityStatus.NOT_INFORMED
    )
    assert summarize_point_capacity_status([]) == CapacityStatus.NOT_INFORMED
    assert (
        summarize_point_capacity_status([CapacityStatus.NOT_INFORMED])
        == CapacityStatus.NOT_INFORMED
    )
    assert (
        summarize_point_capacity_status([CapacityStatus.FULL, CapacityStatus.AVAILABLE])
        == CapacityStatus.AVAILABLE
    )
    assert (
        summarize_point_capacity_status([CapacityStatus.FULL, CapacityStatus.NEAR_LIMIT])
        == CapacityStatus.NEAR_LIMIT
    )
    assert summarize_point_capacity_status([CapacityStatus.FULL]) == CapacityStatus.FULL


def test_capacity_validation_rejects_invalid_numbers_zero_and_negatives() -> None:
    with pytest.raises(InvalidCapacityError):
        compute_capacity_status(current_volume=Decimal("10"), max_capacity=Decimal("0"))

    with pytest.raises(InvalidCapacityError):
        compute_capacity_status(current_volume=Decimal("10"), max_capacity=Decimal("-50"))

    with pytest.raises(InvalidCapacityError):
        compute_capacity_status(current_volume=Decimal("-1"), max_capacity=Decimal("50"))

    with pytest.raises(InvalidCapacityError):
        compute_capacity_status(current_volume=Decimal("NaN"), max_capacity=Decimal("50"))

    with pytest.raises(InvalidCapacityError):
        compute_capacity_status(current_volume=Decimal("10"), max_capacity=Decimal("Infinity"))

    assert compute_occupancy_percentage(
        current_volume=Decimal("79.99"), max_capacity=Decimal("100")
    ) == Decimal("79.99")


def test_unit_compatibility_and_coordinates_validation() -> None:
    validate_unit_compatibility(requested=MaterialUnit.KG, expected=MaterialUnit.KG)
    with pytest.raises(IncompatibleUnitError):
        validate_unit_compatibility(requested=MaterialUnit.UNIT, expected=MaterialUnit.KG)

    assert validate_coordinates(None, None) is None
    assert validate_coordinates(-7.1195, -34.845) == (-7.1195, -34.845)

    for bad_lat, bad_lon in (
        (-7.1, None),
        (None, -34.8),
        (95.0, -34.8),
        (-7.1, 200.0),
        (float("nan"), -34.8),
    ):
        with pytest.raises(InvalidCoordinatesError):
            validate_coordinates(bad_lat, bad_lon)


def test_rigid_capacity_rules_and_historical_overload_regularization() -> None:
    # Configuração inicial dentro do limite: 0/100, 50/100, 79/100, 85/100, 100/100
    for vol in ("0", "50", "79", "85", "100"):
        initial = evaluate_capacity_update_rule(
            previous_volume=None,
            previous_max_capacity=None,
            new_volume=Decimal(vol),
            new_max_capacity=Decimal("100"),
            allow_max_capacity_change=False,
        )
        assert initial.is_overcapacity is False
        assert initial.excess_volume == Decimal("0")
        assert initial.is_corrective_reduction is False

    # Bloqueio rígido para qualquer nova sobrecarga (101/100, 125/100, 150/100)
    assert (
        compute_overcapacity_excess(current_volume=Decimal("125"), max_capacity=Decimal("100"))
        == Decimal("25")
    )
    for blocked_vol in ("101", "125", "150"):
        with pytest.raises(CapacityLimitExceededError):
            evaluate_capacity_update_rule(
                previous_volume=Decimal("50"),
                previous_max_capacity=Decimal("100"),
                new_volume=Decimal(blocked_vol),
                new_max_capacity=Decimal("100"),
                allow_max_capacity_change=False,
            )

        with pytest.raises(CapacityLimitExceededError):
            evaluate_capacity_update_rule(
                previous_volume=None,
                previous_max_capacity=None,
                new_volume=Decimal(blocked_vol),
                new_max_capacity=Decimal("100"),
                allow_max_capacity_change=True,
            )

    # Gestor não pode burlar alterando max_capacity já configurado (nem aumentar nem reduzir)
    for attempted_max in ("80", "200"):
        with pytest.raises(MaxCapacityChangeRestrictedError):
            evaluate_capacity_update_rule(
                previous_volume=Decimal("95"),
                previous_max_capacity=Decimal("100"),
                new_volume=Decimal("95"),
                new_max_capacity=Decimal(attempted_max),
                allow_max_capacity_change=False,
            )

    # Sobrecarga histórica 125/100: aumento ou manutenção sem redução -> bloqueado
    for unchanged_or_higher in ("125", "126", "130"):
        with pytest.raises(CapacityLimitExceededError):
            evaluate_capacity_update_rule(
                previous_volume=Decimal("125"),
                previous_max_capacity=Decimal("100"),
                new_volume=Decimal(unchanged_or_higher),
                new_max_capacity=Decimal("100"),
                allow_max_capacity_change=False,
            )

    # Sobrecarga histórica 125/100 -> redução parcial 110/100 -> permitida
    step1 = evaluate_capacity_update_rule(
        previous_volume=Decimal("125"),
        previous_max_capacity=Decimal("100"),
        new_volume=Decimal("110"),
        new_max_capacity=Decimal("100"),
        allow_max_capacity_change=False,
    )
    assert step1.is_overcapacity is True
    assert step1.excess_volume == Decimal("10")
    assert step1.is_corrective_reduction is True

    # Sobrecarga histórica 110/100 -> regularização no teto 100/100 -> permitida
    step2 = evaluate_capacity_update_rule(
        previous_volume=Decimal("110"),
        previous_max_capacity=Decimal("100"),
        new_volume=Decimal("100"),
        new_max_capacity=Decimal("100"),
        allow_max_capacity_change=False,
    )
    assert step2.is_overcapacity is False
    assert step2.excess_volume == Decimal("0")
    assert step2.is_corrective_reduction is True

    # Sobrecarga histórica 125/100 -> resolução completa 70/100 -> permitida
    resolved = evaluate_capacity_update_rule(
        previous_volume=Decimal("125"),
        previous_max_capacity=Decimal("100"),
        new_volume=Decimal("70"),
        new_max_capacity=Decimal("100"),
        allow_max_capacity_change=False,
    )
    assert resolved.is_overcapacity is False
    assert resolved.excess_volume == Decimal("0")
    assert resolved.is_corrective_reduction is True

    # Após regularização, tentar voltar para 125/100 volta a ser bloqueado
    with pytest.raises(CapacityLimitExceededError):
        evaluate_capacity_update_rule(
            previous_volume=Decimal("70"),
            previous_max_capacity=Decimal("100"),
            new_volume=Decimal("125"),
            new_max_capacity=Decimal("100"),
            allow_max_capacity_change=False,
        )

    # Admin pode alterar max_capacity dentro do fluxo permitido, mas nunca abaixo do volume
    with pytest.raises(CapacityLimitExceededError):
        evaluate_capacity_update_rule(
            previous_volume=Decimal("95"),
            previous_max_capacity=Decimal("100"),
            new_volume=Decimal("95"),
            new_max_capacity=Decimal("80"),
            allow_max_capacity_change=True,
        )

    admin_expand = evaluate_capacity_update_rule(
        previous_volume=Decimal("125"),
        previous_max_capacity=Decimal("100"),
        new_volume=Decimal("125"),
        new_max_capacity=Decimal("150"),
        allow_max_capacity_change=True,
    )
    assert admin_expand.is_overcapacity is False
    assert admin_expand.excess_volume == Decimal("0")


def test_reason_validation_for_requests_and_admin_limit_notes() -> None:
    from app.modules.capacity.domain.entities import validate_overcapacity_reason

    assert validate_overcapacity_reason("  Ampliação da área de coleta  ") == (
        "Ampliação da área de coleta"
    )
    for bad in (None, "", "   ", "curto", "aaaaaaaaaaaa", "123"):
        with pytest.raises(InvalidOvercapacityReasonError):
            validate_overcapacity_reason(bad)
