from __future__ import annotations

import hashlib
import json
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from app.modules.registry.domain.entities import (
    MAX_DISPOSAL_NOTES_LENGTH,
    MAX_VALIDATION_NOTE_LENGTH,
    CitizenDisposalView,
    CitizenHistoryResult,
    CitizenPointsSummary,
    ConferenceMode,
    DisposalCancelled,
    DisposalClaimResult,
    DisposalItemInput,
    DisposalLimitPolicy,
    DisposalLimitPolicyUpdated,
    DisposalLimitsPolicyView,
    DisposalLinkOrigin,
    DisposalPendingValidationEvent,
    DisposalReported,
    DisposalSourceOrigin,
    DisposalStatus,
    DisposalSubmissionResult,
    ManagerDisposalView,
    ManagerItemValidationInput,
    ManagerValidationResult,
    MaterialScoringRule,
    NormalizedDisposalItem,
    PublicImpactSummary,
    PublicProtocolLookupView,
    ScoringPolicyUpdated,
    ScoringProgramPolicy,
    compute_anonymous_session_hash,
    compute_claim_token_hash,
    compute_local_reference_date,
    compute_receipt_hash,
    find_public_limit_violation,
    generate_claim_token,
    generate_receipt_protocol,
    is_valid_claim_token_format,
    is_valid_receipt_protocol_format,
    normalize_claim_token,
    normalize_receipt_protocol,
    sanitize_disposal_notes,
    validate_and_normalize_declared_item,
    validate_timezone_name,
)
from app.modules.registry.domain.errors import (
    DisposalClaimDeniedError,
    DisposalIdempotencyConflictError,
    DisposalRecordNotFoundError,
    DisposalValidationPermissionError,
    InvalidDisposalSubmissionError,
    InvalidProtocolFormatError,
    MaterialNotAcceptedByPointError,
    PointNotEligibleForDisposalError,
    ScoringRuleValidationError,
)
from app.modules.registry.domain.ports import DisposalRepository
from app.shared.domain.auth import AuthenticatedUser, UserRole


def _compute_submission_fingerprint(
    *,
    point_id: UUID,
    items: tuple[NormalizedDisposalItem, ...],
    considered_reuse: bool,
    acknowledged_data_safety_guidance: bool,
    notes: str | None,
    link_to_account: bool,
    link_user_id: UUID | None,
) -> str:
    payload = {
        "point_id": str(point_id),
        "items": [
            {
                "material_id": str(it.material_id),
                "declared_item_count": it.declared_item_count,
                "declared_measurement_value": (
                    str(it.declared_measurement_value)
                    if it.declared_measurement_value is not None
                    else None
                ),
                "declared_measurement_unit": (
                    it.declared_measurement_unit.value
                    if it.declared_measurement_unit is not None
                    else None
                ),
            }
            for it in items
        ],
        "considered_reuse": considered_reuse,
        "acknowledged_data_safety_guidance": acknowledged_data_safety_guidance,
        "notes": notes,
        "link_to_account": link_to_account,
        "link_user_id": str(link_user_id) if link_user_id else None,
    }
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class RegistryService:
    """Casos de uso das Fases 4 e 5: protocolos, validação, reivindicação e pontuação."""

    def __init__(
        self,
        *,
        repository: DisposalRepository,
        receipt_pepper: str,
        claim_token_ttl_days: int = 30,
        protocol_ttl_days: int = 30,
    ) -> None:
        self._repository = repository
        self._receipt_pepper = receipt_pepper
        self._claim_token_ttl_days = claim_token_ttl_days
        self._protocol_ttl_days = protocol_ttl_days

    def _validate_point_and_items(
        self,
        *,
        point_id: UUID,
        items: Sequence[DisposalItemInput],
        policy: DisposalLimitPolicy,
        allow_over_limit: bool = False,
        over_limit_reason: str | None = None,
    ) -> tuple[str, tuple[NormalizedDisposalItem, ...], bool]:
        if not items:
            raise InvalidDisposalSubmissionError(
                "Adicione ao menos um material válido ao protocolo de descarte.",
                code="EMPTY_DISPOSAL_ITEMS",
            )

        point_summary = self._repository.get_point_eligibility(point_id)
        if point_summary is None or not point_summary.is_verified:
            raise PointNotEligibleForDisposalError(
                "Selecione um ponto de coleta verificado e ativo para registrar o descarte.",
                code="POINT_NOT_ELIGIBLE_FOR_DISPOSAL",
            )

        over_limit_detected = len(items) > policy.max_material_lines_per_protocol
        if over_limit_detected and not allow_over_limit:
            raise InvalidDisposalSubmissionError(
                (
                    f"Cada protocolo público permite no máximo "
                    f"{policy.max_material_lines_per_protocol} categorias de materiais."
                ),
                code="PROTOCOL_ITEMS_LIMIT_EXCEEDED",
            )

        seen_materials: set[UUID] = set()
        normalized_items: list[NormalizedDisposalItem] = []

        for raw_item in items:
            if raw_item.material_id in seen_materials:
                raise InvalidDisposalSubmissionError(
                    (
                        "Material repetido no mesmo protocolo. Consolide a quantidade na linha "
                        "já existente."
                    ),
                    code="DUPLICATE_MATERIAL_IN_PROTOCOL",
                )
            seen_materials.add(raw_item.material_id)

            material_summary = self._repository.get_material_summary(raw_item.material_id)
            if material_summary is None:
                raise InvalidDisposalSubmissionError(
                    "Material não encontrado no catálogo oficial.",
                    code="MATERIAL_NOT_FOUND",
                )

            if (
                point_summary.accepted_material_ids
                and raw_item.material_id not in point_summary.accepted_material_ids
            ):
                raise MaterialNotAcceptedByPointError(
                    (
                        f"O ponto '{point_summary.point_name}' não aceita o material "
                        f"'{material_summary.name}'."
                    ),
                    code="MATERIAL_NOT_ACCEPTED_BY_POINT",
                )

            try:
                norm_item = validate_and_normalize_declared_item(
                    material=material_summary,
                    declared_item_count=raw_item.declared_item_count,
                    declared_measurement_value=raw_item.declared_measurement_value,
                    declared_measurement_unit=raw_item.declared_measurement_unit,
                )
            except ValueError as exc:
                err_key = str(exc)
                if err_key == "MEASUREMENT_ZERO_NOT_ALLOWED":
                    raise InvalidDisposalSubmissionError(
                        (
                            "Peso ou volume desconhecido não pode ser informado como zero; "
                            "selecione a opção 'Não sei o peso' para manter o campo não informado."
                        ),
                        code="INVALID_MEASUREMENT_ZERO_OR_NEGATIVE",
                    ) from exc
                if err_key == "INVALID_ITEM_COUNT":
                    raise InvalidDisposalSubmissionError(
                        "A quantidade de itens deve ser um número inteiro maior que zero.",
                        code="INVALID_INTEGER_QUANTITY",
                    ) from exc
                if err_key in ("DISPOSAL_UNIT_MISMATCH", "INVALID_MEASUREMENT_UNIT"):
                    raise InvalidDisposalSubmissionError(
                        (
                            f"Unidade incompatível para o material '{material_summary.name}' "
                            f"(catálogo oficial: {material_summary.default_unit.value})."
                        ),
                        code="DISPOSAL_UNIT_MISMATCH",
                    ) from exc
                raise InvalidDisposalSubmissionError(
                    "Informe quantidade por itens ou medição válida para cada material.",
                    code="INVALID_DISPOSAL_QUANTITY",
                ) from exc

            limit_violation = find_public_limit_violation(item=norm_item, policy=policy)
            if limit_violation is not None:
                _, violation_msg = limit_violation
                if not allow_over_limit:
                    raise InvalidDisposalSubmissionError(
                        violation_msg,
                        code="DISPOSAL_QUANTITY_LIMIT_EXCEEDED",
                    )
                over_limit_detected = True

            normalized_items.append(norm_item)

        if over_limit_detected and (not over_limit_reason or len(over_limit_reason) < 5):
            raise InvalidDisposalSubmissionError(
                (
                    "Recebimentos presenciais acima dos limites públicos exigem justificativa "
                    "administrativa explícita (mínimo 5 caracteres)."
                ),
                code="EXCEPTIONAL_LIMIT_REASON_REQUIRED",
            )

        return point_summary.point_name, tuple(normalized_items), over_limit_detected

    def submit_disposal(
        self,
        *,
        actor: AuthenticatedUser | None,
        point_id: UUID,
        items: Sequence[DisposalItemInput],
        considered_reuse: bool,
        acknowledged_data_safety_guidance: bool,
        notes: str | None,
        link_to_account: bool,
        idempotency_key: str | None = None,
        anon_session_token: str | None = None,
    ) -> DisposalSubmissionResult:
        """Registra protocolo web anônimo ou vinculado para CITIZEN com múltiplos materiais."""
        if not acknowledged_data_safety_guidance:
            raise InvalidDisposalSubmissionError(
                (
                    "Confirme a leitura das orientações de segurança e remoção de dados "
                    "antes de registrar."
                ),
                code="DATA_SAFETY_ACKNOWLEDGEMENT_REQUIRED",
            )

        clean_notes = sanitize_disposal_notes(notes)
        if clean_notes is not None and len(clean_notes) > MAX_DISPOSAL_NOTES_LENGTH:
            raise InvalidDisposalSubmissionError(
                f"As observações não podem ultrapassar {MAX_DISPOSAL_NOTES_LENGTH} caracteres.",
                code="DISPOSAL_NOTES_TOO_LONG",
            )

        link_user_id: UUID | None = None
        link_origin: DisposalLinkOrigin | None = None
        source_origin = DisposalSourceOrigin.WEB_ANONYMOUS
        if link_to_account:
            if actor is None:
                raise InvalidDisposalSubmissionError(
                    (
                        "Faça login com uma conta de cidadão para vincular o registro "
                        "ao seu histórico."
                    ),
                    code="AUTH_REQUIRED_FOR_HISTORY_LINK",
                )
            if actor.role != UserRole.CITIZEN:
                raise InvalidDisposalSubmissionError(
                    "Apenas contas de cidadão podem vincular registros ao histórico pessoal.",
                    code="CITIZEN_ROLE_REQUIRED_FOR_LINK",
                )
            link_user_id = actor.id
            link_origin = DisposalLinkOrigin.AUTHENTICATED_SUBMIT
            source_origin = DisposalSourceOrigin.WEB_AUTHENTICATED

        policy = self._repository.get_limit_policy()
        point_name, normalized_items, _ = self._validate_point_and_items(
            point_id=point_id,
            items=items,
            policy=policy,
            allow_over_limit=False,
        )
        primary_item = normalized_items[0]

        normalized_idem_key: str | None = None
        fingerprint: str | None = None
        if idempotency_key is not None and idempotency_key.strip():
            normalized_idem_key = idempotency_key.strip()
            if len(normalized_idem_key) > 120:
                raise InvalidDisposalSubmissionError(
                    "Cabeçalho Idempotency-Key excede o tamanho máximo de 120 caracteres.",
                    code="INVALID_IDEMPOTENCY_KEY",
                )
            fingerprint = _compute_submission_fingerprint(
                point_id=point_id,
                items=normalized_items,
                considered_reuse=considered_reuse,
                acknowledged_data_safety_guidance=acknowledged_data_safety_guidance,
                notes=clean_notes,
                link_to_account=link_to_account,
                link_user_id=link_user_id,
            )
            existing = self._repository.find_by_idempotency_key(normalized_idem_key)
            if existing is not None:
                existing_fp, existing_record, ex_pt, ex_mat, was_linked = existing
                if existing_fp != fingerprint:
                    raise DisposalIdempotencyConflictError(
                        "Chave Idempotency-Key já utilizada com dados diferentes.",
                        code="IDEMPOTENCY_KEY_CONFLICT",
                    )
                return DisposalSubmissionResult(
                    record=existing_record,
                    point_name=ex_pt,
                    material_name=ex_mat,
                    receipt_protocol=None,
                    claim_token=None,
                    claim_token_expires_at=None,
                    claim_eligible=False,
                    linked_to_account=was_linked,
                    idempotent_replay=True,
                )

        now = datetime.now(UTC)
        reference_local_date = compute_local_reference_date(
            at_utc=now,
            timezone_name=policy.reference_timezone,
        )
        record_id = uuid4()
        raw_protocol = generate_receipt_protocol()
        receipt_hash = compute_receipt_hash(
            protocol=raw_protocol,
            pepper=self._receipt_pepper,
        )
        receipt_prefix = raw_protocol[:8]
        protocol_expires_at = now + timedelta(days=self._protocol_ttl_days)

        raw_claim_token: str | None = None
        claim_token_hash: str | None = None
        claim_expires_at: datetime | None = None
        claim_eligible = False
        anon_session_hash: str | None = None

        if source_origin == DisposalSourceOrigin.WEB_ANONYMOUS:
            raw_claim_token = generate_claim_token()
            claim_token_hash = compute_claim_token_hash(
                claim_token=raw_claim_token,
                pepper=self._receipt_pepper,
            )
            claim_expires_at = now + timedelta(days=self._claim_token_ttl_days)
            claim_eligible = True
            if anon_session_token and anon_session_token.strip():
                anon_session_hash = compute_anonymous_session_hash(
                    session_token=anon_session_token,
                    pepper=self._receipt_pepper,
                )

        event = DisposalReported(
            disposal_id=record_id,
            point_id=point_id,
            material_id=primary_item.material_id,
            quantity=str(primary_item.legacy_quantity),
            unit=primary_item.legacy_unit.value,
            status=DisposalStatus.REPORTED_UNVERIFIED.value,
            source_origin=source_origin.value,
        )

        record = self._repository.create_disposal_record(
            record_id=record_id,
            point_id=point_id,
            items=normalized_items,
            considered_reuse=considered_reuse,
            acknowledged_data_safety_guidance=acknowledged_data_safety_guidance,
            notes=clean_notes,
            receipt_hash=receipt_hash,
            receipt_prefix=receipt_prefix,
            initial_status=DisposalStatus.REPORTED_UNVERIFIED,
            source_origin=source_origin,
            created_by_manager_id=None,
            expires_at=protocol_expires_at,
            validated_at=None,
            reference_timezone=policy.reference_timezone,
            reference_local_date=reference_local_date,
            is_exceptional_over_limit=False,
            exceptional_limit_reason=None,
            link_user_id=link_user_id,
            link_origin=link_origin,
            max_protocols_per_day=policy.max_protocols_per_citizen_per_day,
            anon_session_hash=anon_session_hash,
            anonymous_session_max_per_day=policy.anonymous_session_max_per_day,
            claim_token_hash=claim_token_hash,
            claim_token_expires_at=claim_expires_at,
            immediate_validation=None,
            idempotency_key=normalized_idem_key,
            request_fingerprint=fingerprint,
            events=(event,),
        )

        return DisposalSubmissionResult(
            record=record,
            point_name=point_name,
            material_name=primary_item.material_name,
            receipt_protocol=raw_protocol,
            claim_token=raw_claim_token,
            claim_token_expires_at=claim_expires_at,
            claim_eligible=claim_eligible,
            linked_to_account=link_user_id is not None,
            idempotent_replay=False,
        )

    def create_in_person_disposal_by_manager(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        items: Sequence[DisposalItemInput],
        confirm_immediately: bool,
        conference_mode: ConferenceMode,
        notes: str | None,
        administrative_note: str | None = None,
        exceptional_over_limit: bool = False,
        exceptional_limit_reason: str | None = None,
    ) -> DisposalSubmissionResult:
        """Registra descarte presencial pelo gestor autorizado (suporta exceção justificada)."""
        if not self._repository.is_manager_assigned_to_point(
            user_id=actor.id, point_id=point_id
        ):
            raise DisposalValidationPermissionError(
                "Você não está autorizado a registrar entregas para este ponto de coleta.",
                code="MANAGER_POINT_OWNERSHIP_REQUIRED",
            )

        clean_notes = sanitize_disposal_notes(notes)
        if clean_notes is not None and len(clean_notes) > MAX_DISPOSAL_NOTES_LENGTH:
            raise InvalidDisposalSubmissionError(
                f"As observações não podem ultrapassar {MAX_DISPOSAL_NOTES_LENGTH} caracteres.",
                code="DISPOSAL_NOTES_TOO_LONG",
            )

        clean_admin_note = sanitize_disposal_notes(administrative_note)
        if clean_admin_note is not None and len(clean_admin_note) > MAX_VALIDATION_NOTE_LENGTH:
            raise InvalidDisposalSubmissionError(
                (
                    "A observação administrativa não pode ultrapassar "
                    f"{MAX_VALIDATION_NOTE_LENGTH} caracteres."
                ),
                code="VALIDATION_NOTE_TOO_LONG",
            )

        clean_exc_reason = sanitize_disposal_notes(exceptional_limit_reason)
        if clean_exc_reason is not None and len(clean_exc_reason) > MAX_VALIDATION_NOTE_LENGTH:
            raise InvalidDisposalSubmissionError(
                (
                    "A justificativa excepcional não pode ultrapassar "
                    f"{MAX_VALIDATION_NOTE_LENGTH} caracteres."
                ),
                code="VALIDATION_REASON_TOO_LONG",
            )

        policy = self._repository.get_limit_policy()
        point_name, normalized_items, over_limit_detected = self._validate_point_and_items(
            point_id=point_id,
            items=items,
            policy=policy,
            allow_over_limit=exceptional_over_limit,
            over_limit_reason=clean_exc_reason,
        )
        primary_item = normalized_items[0]

        now = datetime.now(UTC)
        reference_local_date = compute_local_reference_date(
            at_utc=now,
            timezone_name=policy.reference_timezone,
        )
        record_id = uuid4()
        raw_protocol = generate_receipt_protocol()
        receipt_hash = compute_receipt_hash(
            protocol=raw_protocol,
            pepper=self._receipt_pepper,
        )
        receipt_prefix = raw_protocol[:8]

        initial_status = (
            DisposalStatus.VERIFIED_RECEIPT
            if confirm_immediately
            else DisposalStatus.PENDING_VALIDATION
        )
        validated_at = now if confirm_immediately else None
        expires_at = None if confirm_immediately else now + timedelta(days=self._protocol_ttl_days)

        events: list[DisposalReported] = [
            DisposalReported(
                disposal_id=record_id,
                point_id=point_id,
                material_id=primary_item.material_id,
                quantity=str(primary_item.legacy_quantity),
                unit=primary_item.legacy_unit.value,
                status=initial_status.value,
                source_origin=DisposalSourceOrigin.MANAGER_IN_PERSON.value,
            )
        ]

        immediate_validation = (
            (actor.id, conference_mode, clean_admin_note) if confirm_immediately else None
        )

        record = self._repository.create_disposal_record(
            record_id=record_id,
            point_id=point_id,
            items=normalized_items,
            considered_reuse=False,
            acknowledged_data_safety_guidance=True,
            notes=clean_notes,
            receipt_hash=receipt_hash,
            receipt_prefix=receipt_prefix,
            initial_status=initial_status,
            source_origin=DisposalSourceOrigin.MANAGER_IN_PERSON,
            created_by_manager_id=actor.id,
            expires_at=expires_at,
            validated_at=validated_at,
            reference_timezone=policy.reference_timezone,
            reference_local_date=reference_local_date,
            is_exceptional_over_limit=over_limit_detected,
            exceptional_limit_reason=clean_exc_reason if over_limit_detected else None,
            link_user_id=None,
            link_origin=None,
            max_protocols_per_day=policy.max_protocols_per_citizen_per_day,
            anon_session_hash=None,
            anonymous_session_max_per_day=policy.anonymous_session_max_per_day,
            claim_token_hash=None,
            claim_token_expires_at=None,
            immediate_validation=immediate_validation,
            idempotency_key=None,
            request_fingerprint=None,
            events=tuple(events),
        )

        return DisposalSubmissionResult(
            record=record,
            point_name=point_name,
            material_name=primary_item.material_name,
            receipt_protocol=raw_protocol,
            claim_token=None,
            claim_token_expires_at=None,
            claim_eligible=False,
            linked_to_account=False,
            idempotent_replay=False,
        )

    def get_limits_policy(
        self, *, actor: AuthenticatedUser | None = None
    ) -> DisposalLimitsPolicyView:
        """Retorna limites vigentes e cota diária do cidadão autenticado (quando aplicável)."""
        policy = self._repository.get_limit_policy()
        quota = None
        if actor is not None and actor.role == UserRole.CITIZEN:
            ref_date = compute_local_reference_date(
                at_utc=datetime.now(UTC),
                timezone_name=policy.reference_timezone,
            )
            quota = self._repository.get_citizen_daily_quota_status(
                user_id=actor.id,
                reference_local_date=ref_date,
                policy=policy,
            )
        return DisposalLimitsPolicyView(policy=policy, citizen_quota=quota)

    def update_limits_policy(
        self,
        *,
        actor: AuthenticatedUser,
        max_protocols_per_citizen_per_day: int,
        max_material_lines_per_protocol: int,
        max_unit_count_per_material: int,
        max_kg_per_material: Decimal,
        max_liter_per_material: Decimal,
        reference_timezone: str,
        anonymous_session_max_per_day: int,
        policy_notes: str,
    ) -> DisposalLimitPolicy:
        """Atualiza parâmetros operacionais e cotas antifraude (somente ADMIN)."""
        try:
            clean_tz = validate_timezone_name(reference_timezone)
        except ValueError as exc:
            raise InvalidDisposalSubmissionError(
                "Informe um fuso horário IANA válido (ex.: America/Recife).",
                code="INVALID_LIMIT_POLICY",
            ) from exc

        clean_notes = sanitize_disposal_notes(policy_notes)
        if not clean_notes or len(clean_notes) < 5 or len(clean_notes) > 500:
            raise InvalidDisposalSubmissionError(
                "As notas da política de limites devem possuir entre 5 e 500 caracteres.",
                code="INVALID_LIMIT_POLICY",
            )

        if not (1 <= max_protocols_per_citizen_per_day <= 100):
            raise InvalidDisposalSubmissionError(
                "Limite de protocolos por dia deve ficar entre 1 e 100.",
                code="INVALID_LIMIT_POLICY",
            )
        if not (1 <= max_material_lines_per_protocol <= 30):
            raise InvalidDisposalSubmissionError(
                "Limite de materiais por protocolo deve ficar entre 1 e 30.",
                code="INVALID_LIMIT_POLICY",
            )
        if not (1 <= max_unit_count_per_material <= 10000):
            raise InvalidDisposalSubmissionError(
                "Limite por unidades deve ficar entre 1 e 10.000.",
                code="INVALID_LIMIT_POLICY",
            )
        if max_kg_per_material <= Decimal("0") or max_kg_per_material > Decimal("10000"):
            raise InvalidDisposalSubmissionError(
                "Limite de massa (KG) deve ser maior que zero e até 10.000.",
                code="INVALID_LIMIT_POLICY",
            )
        if max_liter_per_material <= Decimal("0") or max_liter_per_material > Decimal("10000"):
            raise InvalidDisposalSubmissionError(
                "Limite de volume (LITER) deve ser maior que zero e até 10.000.",
                code="INVALID_LIMIT_POLICY",
            )
        if not (1 <= anonymous_session_max_per_day <= 100):
            raise InvalidDisposalSubmissionError(
                "Limite de proteção por sessão anônima deve ficar entre 1 e 100.",
                code="INVALID_LIMIT_POLICY",
            )

        norm_kg = max_kg_per_material.quantize(Decimal("0.01"))
        norm_liter = max_liter_per_material.quantize(Decimal("0.01"))
        now = datetime.now(UTC)
        event = DisposalLimitPolicyUpdated(
            actor_user_id=actor.id,
            max_protocols_per_citizen_per_day=max_protocols_per_citizen_per_day,
            max_material_lines_per_protocol=max_material_lines_per_protocol,
            max_unit_count_per_material=max_unit_count_per_material,
            max_kg_per_material=str(norm_kg),
            max_liter_per_material=str(norm_liter),
            reference_timezone=clean_tz,
        )
        return self._repository.update_limit_policy(
            actor_user_id=actor.id,
            max_protocols_per_citizen_per_day=max_protocols_per_citizen_per_day,
            max_material_lines_per_protocol=max_material_lines_per_protocol,
            max_unit_count_per_material=max_unit_count_per_material,
            max_kg_per_material=norm_kg,
            max_liter_per_material=norm_liter,
            reference_timezone=clean_tz,
            anonymous_session_max_per_day=anonymous_session_max_per_day,
            policy_notes=clean_notes,
            now=now,
            events=(event,),
        )

    def lookup_protocol(self, *, receipt_protocol: str) -> PublicProtocolLookupView:
        """Consulta resumo não pessoal de um relato pelo código de protocolo."""
        normalized = normalize_receipt_protocol(receipt_protocol)
        if not is_valid_receipt_protocol_format(normalized):
            raise InvalidProtocolFormatError(
                "Formato de protocolo inválido. Utilize o padrão ECO-XXXX-XXXX-XXXX.",
                code="INVALID_PROTOCOL_FORMAT",
            )
        receipt_hash = compute_receipt_hash(
            protocol=normalized,
            pepper=self._receipt_pepper,
        )
        found = self._repository.lookup_by_receipt_hash(receipt_hash, now=datetime.now(UTC))
        if found is None:
            raise DisposalRecordNotFoundError(
                "Nenhum registro encontrado para o protocolo informado.",
                code="DISPOSAL_PROTOCOL_NOT_FOUND",
            )
        return found

    def get_public_impact_summary(self) -> PublicImpactSummary:
        """Retorna indicadores públicos agregados baseados exclusivamente no banco real."""
        return self._repository.get_public_impact_summary()

    def list_citizen_history(
        self,
        *,
        actor: AuthenticatedUser,
        status_filter: DisposalStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> CitizenHistoryResult:
        """Lista histórico pessoal opt-in exclusivamente para o CITIZEN dono dos vínculos."""
        safe_limit = max(1, min(limit, 100))
        safe_offset = max(0, offset)
        return self._repository.list_citizen_history(
            user_id=actor.id,
            status_filter=status_filter,
            limit=safe_limit,
            offset=safe_offset,
        )

    def get_citizen_disposal_detail(
        self, *, actor: AuthenticatedUser, disposal_id: UUID
    ) -> CitizenDisposalView:
        """Obtém detalhe de um registro vinculado ao próprio cidadão autenticado."""
        found = self._repository.get_citizen_disposal_detail(
            user_id=actor.id,
            disposal_id=disposal_id,
        )
        if found is None:
            raise DisposalRecordNotFoundError(
                "Registro de descarte não encontrado no seu histórico pessoal.",
                code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
            )
        return found

    def mark_citizen_disposal_pending(
        self, *, actor: AuthenticatedUser, disposal_id: UUID
    ) -> CitizenDisposalView:
        """Marca protocolo do cidadão como aguardando conferência no ponto."""
        existing = self.get_citizen_disposal_detail(actor=actor, disposal_id=disposal_id)
        now = datetime.now(UTC)
        event = DisposalPendingValidationEvent(
            disposal_id=disposal_id,
            point_id=existing.point_id,
        )
        return self._repository.mark_citizen_disposal_pending(
            user_id=actor.id,
            disposal_id=disposal_id,
            now=now,
            events=(event,),
        )

    def cancel_citizen_disposal(
        self, *, actor: AuthenticatedUser, disposal_id: UUID
    ) -> CitizenDisposalView:
        """Cancela relato antes de confirmação física sem alterar capacidades operacionais."""
        existing = self.get_citizen_disposal_detail(actor=actor, disposal_id=disposal_id)
        cancelled_at = datetime.now(UTC)
        event = DisposalCancelled(
            disposal_id=disposal_id,
            point_id=existing.point_id,
        )
        return self._repository.cancel_citizen_disposal(
            user_id=actor.id,
            disposal_id=disposal_id,
            cancelled_at=cancelled_at,
            events=(event,),
        )

    def unlink_citizen_disposal(self, *, actor: AuthenticatedUser, disposal_id: UUID) -> None:
        """Remove apenas o vínculo pessoal (LGPD), preservando o registro e histórico."""
        removed = self._repository.unlink_citizen_disposal(
            user_id=actor.id,
            disposal_id=disposal_id,
        )
        if not removed:
            raise DisposalRecordNotFoundError(
                "Registro não encontrado no seu histórico pessoal.",
                code="DISPOSAL_HISTORY_ITEM_NOT_FOUND",
            )

    def claim_anonymous_disposal(
        self,
        *,
        actor: AuthenticatedUser,
        receipt_protocol: str,
        claim_token: str,
    ) -> DisposalClaimResult:
        """Vincula descarte anônimo à conta CITIZEN usando protocolo + credencial CSPRNG."""
        norm_protocol = normalize_receipt_protocol(receipt_protocol)
        norm_token = normalize_claim_token(claim_token)
        if not is_valid_receipt_protocol_format(norm_protocol) or not is_valid_claim_token_format(
            norm_token
        ):
            raise DisposalClaimDeniedError(
                (
                    "Não foi possível vincular o registro com os dados informados. "
                    "Verifique protocolo, credencial privada e elegibilidade."
                ),
                code="DISPOSAL_CLAIM_DENIED",
            )

        receipt_hash = compute_receipt_hash(
            protocol=norm_protocol,
            pepper=self._receipt_pepper,
        )
        claim_hash = compute_claim_token_hash(
            claim_token=norm_token,
            pepper=self._receipt_pepper,
        )
        return self._repository.claim_anonymous_disposal(
            user_id=actor.id,
            receipt_hash=receipt_hash,
            claim_token_hash=claim_hash,
            now=datetime.now(UTC),
        )

    def get_citizen_points_summary(self, *, actor: AuthenticatedUser) -> CitizenPointsSummary:
        """Consulta saldo derivado dos lançamentos e extrato auditável do cidadão."""
        return self._repository.get_citizen_points_summary(user_id=actor.id)

    def list_point_disposals_for_manager(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        status_filter: DisposalStatus | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[ManagerDisposalView, ...]:
        """Lista protocolos de um ponto autorizado para conferência do gestor."""
        if not self._repository.is_manager_assigned_to_point(
            user_id=actor.id, point_id=point_id
        ):
            raise DisposalValidationPermissionError(
                "Você não possui vínculo autorizado com este ponto de coleta.",
                code="MANAGER_POINT_OWNERSHIP_REQUIRED",
            )
        safe_limit = max(1, min(limit, 100))
        safe_offset = max(0, offset)
        return self._repository.list_point_disposals_for_manager(
            point_id=point_id,
            status_filter=status_filter,
            limit=safe_limit,
            offset=safe_offset,
        )

    def lookup_point_disposal_for_manager(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        receipt_protocol: str,
    ) -> ManagerDisposalView:
        """Busca protocolo específico no painel de um ponto sob responsabilidade do gestor."""
        if not self._repository.is_manager_assigned_to_point(
            user_id=actor.id, point_id=point_id
        ):
            raise DisposalValidationPermissionError(
                "Você não possui vínculo autorizado com este ponto de coleta.",
                code="MANAGER_POINT_OWNERSHIP_REQUIRED",
            )
        normalized = normalize_receipt_protocol(receipt_protocol)
        if not is_valid_receipt_protocol_format(normalized):
            raise InvalidProtocolFormatError(
                "Formato de protocolo inválido. Utilize o padrão ECO-XXXX-XXXX-XXXX.",
                code="INVALID_PROTOCOL_FORMAT",
            )
        receipt_hash = compute_receipt_hash(
            protocol=normalized,
            pepper=self._receipt_pepper,
        )
        found = self._repository.lookup_point_disposal_for_manager(
            point_id=point_id,
            receipt_hash=receipt_hash,
        )
        if found is None:
            raise DisposalRecordNotFoundError(
                "Protocolo não encontrado neste ponto de coleta.",
                code="DISPOSAL_PROTOCOL_NOT_FOUND",
            )
        return found

    def validate_point_disposal_by_manager(
        self,
        *,
        actor: AuthenticatedUser,
        point_id: UUID,
        disposal_id: UUID,
        approve: bool,
        conference_mode: ConferenceMode,
        received_quantity: Decimal | None,
        administrative_note: str | None,
        reason: str | None,
        item_validations: Sequence[ManagerItemValidationInput] = (),
    ) -> ManagerValidationResult:
        """Confirma ou recusa recebimento com trilha auditável e crédito idempotente."""
        if not self._repository.is_manager_assigned_to_point(
            user_id=actor.id, point_id=point_id
        ):
            raise DisposalValidationPermissionError(
                "Você não possui vínculo autorizado com este ponto de coleta.",
                code="MANAGER_POINT_OWNERSHIP_REQUIRED",
            )

        clean_admin_note = sanitize_disposal_notes(administrative_note)
        if clean_admin_note is not None and len(clean_admin_note) > MAX_VALIDATION_NOTE_LENGTH:
            raise InvalidDisposalSubmissionError(
                (
                    "Observação administrativa não pode exceder "
                    f"{MAX_VALIDATION_NOTE_LENGTH} caracteres."
                ),
                code="VALIDATION_NOTE_TOO_LONG",
            )

        clean_reason = sanitize_disposal_notes(reason)
        if clean_reason is not None and len(clean_reason) > MAX_VALIDATION_NOTE_LENGTH:
            raise InvalidDisposalSubmissionError(
                f"Justificativa não pode exceder {MAX_VALIDATION_NOTE_LENGTH} caracteres.",
                code="VALIDATION_REASON_TOO_LONG",
            )

        if not approve and not clean_reason:
            raise InvalidDisposalSubmissionError(
                "Informe uma justificativa obrigatória para recusar o recebimento.",
                code="REJECTION_REASON_REQUIRED",
            )

        cleaned_item_validations = tuple(
            ManagerItemValidationInput(
                item_id=vi.item_id,
                confirmed=vi.confirmed,
                received_item_count=vi.received_item_count,
                received_measurement_value=vi.received_measurement_value,
                received_measurement_unit=vi.received_measurement_unit,
                note=sanitize_disposal_notes(vi.note),
            )
            for vi in item_validations
        )

        return self._repository.validate_disposal_by_manager(
            validator_user_id=actor.id,
            point_id=point_id,
            disposal_id=disposal_id,
            approve=approve,
            conference_mode=conference_mode,
            received_quantity=received_quantity,
            item_validations=cleaned_item_validations,
            administrative_note=clean_admin_note,
            reason=clean_reason,
            now=datetime.now(UTC),
        )

    def reverse_confirmed_disposal_with_audit(
        self,
        *,
        actor: AuthenticatedUser,
        disposal_id: UUID,
        reason: str,
    ) -> ManagerValidationResult:
        """Anulação administrativa auditada de recibo confirmado com estorno de pontos."""
        clean_reason = sanitize_disposal_notes(reason)
        if not clean_reason or len(clean_reason) < 5:
            raise InvalidDisposalSubmissionError(
                "Informe justificativa explícita (mínimo 5 caracteres) para anular confirmação.",
                code="REVERSAL_REASON_REQUIRED",
            )
        if len(clean_reason) > MAX_VALIDATION_NOTE_LENGTH:
            raise InvalidDisposalSubmissionError(
                f"Justificativa não pode exceder {MAX_VALIDATION_NOTE_LENGTH} caracteres.",
                code="VALIDATION_REASON_TOO_LONG",
            )

        return self._repository.reverse_confirmed_disposal_with_audit(
            actor_user_id=actor.id,
            disposal_id=disposal_id,
            reason=clean_reason,
            now=datetime.now(UTC),
        )

    def get_scoring_policy(self) -> ScoringProgramPolicy:
        """Retorna configuração explícita do programa e regras por material."""
        return self._repository.get_scoring_policy()

    def update_scoring_program_config(
        self,
        *,
        actor: AuthenticatedUser,
        program_name: str,
        is_active: bool,
        policy_notes: str,
    ) -> ScoringProgramPolicy:
        """Atualiza status de publicação/ativação do programa de pontos (ADMIN)."""
        clean_name = sanitize_disposal_notes(program_name)
        clean_notes = sanitize_disposal_notes(policy_notes)
        if not clean_name or len(clean_name) < 3 or len(clean_name) > 140:
            raise ScoringRuleValidationError(
                "Nome do programa deve possuir entre 3 e 140 caracteres.",
                code="INVALID_SCORING_PROGRAM_NAME",
            )
        if not clean_notes or len(clean_notes) < 5 or len(clean_notes) > 500:
            raise ScoringRuleValidationError(
                "Notas da política devem possuir entre 5 e 500 caracteres.",
                code="INVALID_SCORING_POLICY_NOTES",
            )
        now = datetime.now(UTC)
        event = ScoringPolicyUpdated(actor_user_id=actor.id, is_active=is_active)
        return self._repository.update_scoring_program_config(
            actor_user_id=actor.id,
            program_name=clean_name,
            is_active=is_active,
            policy_notes=clean_notes,
            now=now,
            events=(event,),
        )

    def upsert_material_scoring_rule(
        self,
        *,
        actor: AuthenticatedUser,
        material_id: UUID,
        points_per_unit: Decimal,
        is_enabled: bool,
        rule_description: str | None,
    ) -> MaterialScoringRule:
        """Configura pontos por unidade de um material específico (ADMIN)."""
        mat = self._repository.get_material_summary(material_id)
        if mat is None:
            raise InvalidDisposalSubmissionError(
                "Material não encontrado no catálogo oficial.",
                code="MATERIAL_NOT_FOUND",
            )
        if points_per_unit < Decimal("0") or points_per_unit > Decimal("10000"):
            raise ScoringRuleValidationError(
                "Os pontos por unidade devem estar entre 0 e 10.000.",
                code="INVALID_SCORING_POINTS_RANGE",
            )
        clean_desc = sanitize_disposal_notes(rule_description)
        if clean_desc is not None and len(clean_desc) > 240:
            raise ScoringRuleValidationError(
                "Descrição da regra não pode exceder 240 caracteres.",
                code="INVALID_SCORING_RULE_DESCRIPTION",
            )
        normalized_pts = points_per_unit.quantize(Decimal("0.01"))
        now = datetime.now(UTC)
        policy = self._repository.get_scoring_policy()
        event = ScoringPolicyUpdated(actor_user_id=actor.id, is_active=policy.is_active)
        return self._repository.upsert_material_scoring_rule(
            actor_user_id=actor.id,
            material_id=material_id,
            points_per_unit=normalized_pts,
            is_enabled=is_enabled,
            rule_description=clean_desc,
            now=now,
            events=(event,),
        )
