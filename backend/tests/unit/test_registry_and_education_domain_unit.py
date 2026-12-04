from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import uuid4

import pytest

from app.modules.education.domain.entities import (
    clean_optional_text,
    clean_required_text,
    normalize_and_validate_slug,
    validate_text_list,
)
from app.modules.registry.domain.entities import (
    CANCELLABLE_DISPOSAL_STATUSES,
    VALIDATABLE_DISPOSAL_STATUSES,
    DisposalLimitPolicy,
    DisposalStatus,
    MaterialCatalogSummary,
    MaterialUnit,
    calculate_awarded_points,
    calculate_item_awarded_points,
    compute_anonymous_session_hash,
    compute_claim_token_hash,
    compute_local_reference_date,
    compute_receipt_hash,
    find_public_limit_violation,
    generate_claim_token,
    generate_receipt_protocol,
    is_valid_claim_token_format,
    is_valid_receipt_protocol_format,
    normalize_and_validate_quantity,
    normalize_claim_token,
    normalize_receipt_protocol,
    sanitize_disposal_notes,
    validate_and_normalize_declared_item,
    validate_timezone_name,
)


def test_receipt_protocol_generation_and_hmac_normalization() -> None:
    protocol = generate_receipt_protocol()
    assert is_valid_receipt_protocol_format(protocol)
    assert normalize_receipt_protocol(f"  {protocol.lower()} ") == protocol

    hash_canonical = compute_receipt_hash(
        protocol=protocol, pepper="test-pepper-32-chars-minimum-ok"
    )
    hash_lowercase = compute_receipt_hash(
        protocol=f" {protocol.lower()} ",
        pepper="test-pepper-32-chars-minimum-ok",
    )
    assert hash_canonical == hash_lowercase
    assert len(hash_canonical) == 64
    assert protocol not in hash_canonical


def test_quantity_validation_enforces_unit_granularity_and_bounds() -> None:
    assert normalize_and_validate_quantity(
        raw_quantity=Decimal("2"),
        expected_unit=MaterialUnit.UNIT,
    ) == Decimal("2.00")

    with pytest.raises(ValueError, match="UNIT_REQUIRES_INTEGER"):
        normalize_and_validate_quantity(
            raw_quantity=Decimal("1.5"),
            expected_unit=MaterialUnit.UNIT,
        )

    assert normalize_and_validate_quantity(
        raw_quantity=Decimal("1.25"),
        expected_unit=MaterialUnit.KG,
    ) == Decimal("1.25")

    with pytest.raises(ValueError, match="INVALID_QUANTITY_RANGE"):
        normalize_and_validate_quantity(
            raw_quantity=Decimal("0"),
            expected_unit=MaterialUnit.KG,
        )


def test_notes_sanitization_strips_control_chars() -> None:
    assert sanitize_disposal_notes("   ") is None
    assert sanitize_disposal_notes("Pilhas\x00 isoladas\ncom fita") == "Pilhas isoladas com fita"


def test_education_validation_helpers() -> None:
    assert normalize_and_validate_slug("  Cuidados-Baterias-2026 ") == "cuidados-baterias-2026"
    with pytest.raises(ValueError, match="INVALID_SLUG"):
        normalize_and_validate_slug("Slug Inválido Com Espaço!")

    assert clean_optional_text("   ", max_len=100) is None
    assert (
        clean_required_text(" Lei 12.305/2010 ", field_name="source", min_len=4, max_len=50)
        == "Lei 12.305/2010"
    )
    assert validate_text_list(
        [" Parágrafo 1 ", "", "Parágrafo 2"],
        min_items=1,
        max_items=5,
        max_item_len=100,
    ) == (
        "Parágrafo 1",
        "Parágrafo 2",
    )


def test_claim_token_generation_and_domain_separated_hmac() -> None:
    token = generate_claim_token()
    assert is_valid_claim_token_format(token)
    assert normalize_claim_token(f" {token.lower()} ") == token

    h1 = compute_claim_token_hash(claim_token=token, pepper="pepper-test-32-characters-valid")
    h2 = compute_claim_token_hash(
        claim_token=token.lower(), pepper="pepper-test-32-characters-valid"
    )
    h_receipt = compute_receipt_hash(protocol=token, pepper="pepper-test-32-characters-valid")
    assert h1 == h2
    assert len(h1) == 64
    assert h1 != h_receipt


def test_state_transition_guards_and_points_calculation() -> None:
    assert DisposalStatus.REPORTED_UNVERIFIED in VALIDATABLE_DISPOSAL_STATUSES
    assert DisposalStatus.PENDING_VALIDATION in VALIDATABLE_DISPOSAL_STATUSES
    assert DisposalStatus.VERIFIED_RECEIPT not in VALIDATABLE_DISPOSAL_STATUSES
    assert DisposalStatus.VERIFIED_RECEIPT not in CANCELLABLE_DISPOSAL_STATUSES
    assert DisposalStatus.REJECTED not in CANCELLABLE_DISPOSAL_STATUSES

    assert (
        calculate_awarded_points(
            is_program_active=False,
            is_rule_enabled=True,
            points_per_unit=Decimal("10.00"),
            received_quantity=Decimal("3.00"),
        )
        == Decimal("0.00")
    )
    assert (
        calculate_awarded_points(
            is_program_active=True,
            is_rule_enabled=False,
            points_per_unit=Decimal("10.00"),
            received_quantity=Decimal("3.00"),
        )
        == Decimal("0.00")
    )
    assert (
        calculate_awarded_points(
            is_program_active=True,
            is_rule_enabled=True,
            points_per_unit=Decimal("12.50"),
            received_quantity=Decimal("2.50"),
        )
        == Decimal("31.25")
    )

    assert normalize_and_validate_quantity(
        raw_quantity=Decimal("0"), expected_unit=MaterialUnit.KG, allow_zero=True
    ) == Decimal("0.00")


def test_validate_declared_item_separates_units_from_unknown_weight() -> None:
    kg_material = MaterialCatalogSummary(
        material_id=uuid4(),
        slug="cabos-carregadores",
        name="Cabos e Carregadores",
        default_unit=MaterialUnit.KG,
    )
    unit_material = MaterialCatalogSummary(
        material_id=uuid4(),
        slug="celulares-tablets",
        name="Celulares e Tablets",
        default_unit=MaterialUnit.UNIT,
    )
    liter_material = MaterialCatalogSummary(
        material_id=uuid4(),
        slug="oleo-isolante",
        name="Óleo Isolante",
        default_unit=MaterialUnit.LITER,
    )

    # Cidadão declara 3 unidades de cabos sem saber o peso -> peso permanece None (nunca 0 ou 3 KG)
    cables_by_unit = validate_and_normalize_declared_item(
        material=kg_material,
        declared_item_count=3,
        declared_measurement_value=None,
        declared_measurement_unit=None,
    )
    assert cables_by_unit.declared_item_count == 3
    assert cables_by_unit.declared_measurement_value is None
    assert cables_by_unit.declared_measurement_unit is None
    assert cables_by_unit.legacy_quantity == Decimal("3.00")
    assert cables_by_unit.legacy_unit == MaterialUnit.UNIT

    # Peso 0 ou negativo quando informado explicitamente é rejeitado (0 não significa desconhecido)
    with pytest.raises(ValueError, match="MEASUREMENT_ZERO_NOT_ALLOWED"):
        validate_and_normalize_declared_item(
            material=kg_material,
            declared_item_count=2,
            declared_measurement_value=Decimal("0"),
            declared_measurement_unit=MaterialUnit.KG,
        )

    # Material em UNIT aceita contagem e peso adicional em KG sem converter unidade em kg
    phones_with_weight = validate_and_normalize_declared_item(
        material=unit_material,
        declared_item_count=2,
        declared_measurement_value=Decimal("0.45"),
        declared_measurement_unit=MaterialUnit.KG,
    )
    assert phones_with_weight.declared_item_count == 2
    assert phones_with_weight.declared_measurement_value == Decimal("0.45")
    assert phones_with_weight.declared_measurement_unit == MaterialUnit.KG

    # Material em UNIT não aceita apenas KG sem contagem de itens
    with pytest.raises(ValueError, match="DISPOSAL_UNIT_MISMATCH"):
        validate_and_normalize_declared_item(
            material=unit_material,
            declared_item_count=None,
            declared_measurement_value=Decimal("1.20"),
            declared_measurement_unit=MaterialUnit.KG,
        )

    # Material em KG não aceita LITER
    with pytest.raises(ValueError, match="DISPOSAL_UNIT_MISMATCH"):
        validate_and_normalize_declared_item(
            material=kg_material,
            declared_item_count=None,
            declared_measurement_value=Decimal("1.00"),
            declared_measurement_unit=MaterialUnit.LITER,
        )

    # Material em LITER aceita LITER normalmente
    oil_liters = validate_and_normalize_declared_item(
        material=liter_material,
        declared_item_count=None,
        declared_measurement_value=Decimal("2.5"),
        declared_measurement_unit=MaterialUnit.LITER,
    )
    assert oil_liters.declared_measurement_value == Decimal("2.50")
    assert oil_liters.declared_measurement_unit == MaterialUnit.LITER


def test_public_limit_violation_checks_units_kg_and_liter_independently() -> None:
    policy = DisposalLimitPolicy(
        max_protocols_per_citizen_per_day=1,
        max_material_lines_per_protocol=5,
        max_unit_count_per_material=10,
        max_kg_per_material=Decimal("10.00"),
        max_liter_per_material=Decimal("10.00"),
        reference_timezone="America/Recife",
        anonymous_session_max_per_day=3,
        policy_notes="Politica padrao",
        updated_at=datetime(2026, 12, 4, 12, 0, tzinfo=UTC),
    )
    kg_material = MaterialCatalogSummary(
        material_id=uuid4(),
        slug="pilhas-baterias",
        name="Pilhas e Baterias",
        default_unit=MaterialUnit.KG,
    )
    liter_material = MaterialCatalogSummary(
        material_id=uuid4(),
        slug="oleo",
        name="Óleo",
        default_unit=MaterialUnit.LITER,
    )

    within_limit = validate_and_normalize_declared_item(
        material=kg_material,
        declared_item_count=10,
        declared_measurement_value=Decimal("10.00"),
        declared_measurement_unit=MaterialUnit.KG,
    )
    assert find_public_limit_violation(item=within_limit, policy=policy) is None

    over_unit = validate_and_normalize_declared_item(
        material=kg_material,
        declared_item_count=11,
        declared_measurement_value=None,
        declared_measurement_unit=None,
    )
    unit_violation = find_public_limit_violation(item=over_unit, policy=policy)
    assert unit_violation is not None
    assert unit_violation[0] == "UNIT_LIMIT"

    over_kg = validate_and_normalize_declared_item(
        material=kg_material,
        declared_item_count=None,
        declared_measurement_value=Decimal("50.00"),
        declared_measurement_unit=MaterialUnit.KG,
    )
    kg_violation = find_public_limit_violation(item=over_kg, policy=policy)
    assert kg_violation is not None
    assert kg_violation[0] == "KG_LIMIT"

    over_liter = validate_and_normalize_declared_item(
        material=liter_material,
        declared_item_count=None,
        declared_measurement_value=Decimal("10.01"),
        declared_measurement_unit=MaterialUnit.LITER,
    )
    liter_violation = find_public_limit_violation(item=over_liter, policy=policy)
    assert liter_violation is not None
    assert liter_violation[0] == "LITER_LIMIT"


def test_calculate_item_awarded_points_never_converts_unit_to_kg() -> None:
    # Regra em KG sem pesagem aferida pelo gestor -> 0.00 pontos e motivo explícito
    pts_no_weight, reason = calculate_item_awarded_points(
        is_program_active=True,
        is_rule_enabled=True,
        points_per_unit=Decimal("15.00"),
        rule_unit=MaterialUnit.KG,
        received_item_count=4,
        received_measurement_value=None,
        received_measurement_unit=None,
    )
    assert pts_no_weight == Decimal("0.00")
    assert reason == "WEIGHT_NOT_MEASURED_FOR_KG_RULE"

    # Regra em KG com peso aferido -> calcula corretamente
    pts_with_weight, reason_ok = calculate_item_awarded_points(
        is_program_active=True,
        is_rule_enabled=True,
        points_per_unit=Decimal("15.00"),
        rule_unit=MaterialUnit.KG,
        received_item_count=4,
        received_measurement_value=Decimal("1.50"),
        received_measurement_unit=MaterialUnit.KG,
    )
    assert pts_with_weight == Decimal("22.50")
    assert reason_ok is None

    # Regra em UNIT sem medição de peso -> pontua normalmente por unidade confirmada
    pts_unit, reason_unit = calculate_item_awarded_points(
        is_program_active=True,
        is_rule_enabled=True,
        points_per_unit=Decimal("25.00"),
        rule_unit=MaterialUnit.UNIT,
        received_item_count=3,
        received_measurement_value=None,
        received_measurement_unit=None,
    )
    assert pts_unit == Decimal("75.00")
    assert reason_unit is None


def test_local_reference_date_cutoff_timezone_and_anon_session_hmac() -> None:
    assert validate_timezone_name(" America/Recife ") == "America/Recife"
    with pytest.raises(ValueError, match="INVALID_TIMEZONE"):
        validate_timezone_name("Mars/Olympus")

    # 2026-12-04 02:59 UTC == 2026-12-03 23:59 em America/Recife (-03:00)
    before_midnight_local = datetime(2026, 12, 4, 2, 59, tzinfo=UTC)
    after_midnight_local = datetime(2026, 12, 4, 3, 0, tzinfo=UTC)
    assert (
        compute_local_reference_date(
            at_utc=before_midnight_local, timezone_name="America/Recife"
        )
        == date(2026, 12, 3)
    )
    assert (
        compute_local_reference_date(
            at_utc=after_midnight_local, timezone_name="America/Recife"
        )
        == date(2026, 12, 4)
    )

    sid_hash = compute_anonymous_session_hash(
        session_token="anon-session-token-123",
        pepper="test-pepper-32-chars-minimum-ok",
    )
    assert len(sid_hash) == 64
    assert "anon-session-token-123" not in sid_hash
