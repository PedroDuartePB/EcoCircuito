from __future__ import annotations

import hashlib
import hmac
import secrets
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status

from app.core.auth import (
    enforce_rate_limit,
    get_optional_current_user,
    require_admin,
    require_point_manager,
    require_roles,
    verify_origin_and_csrf,
)
from app.modules.registry.application.use_cases import RegistryService
from app.modules.registry.domain.entities import DisposalStatus
from app.modules.registry.presentation.schemas import (
    AdminDisposalLimitsUpdatePayload,
    AdminReverseDisposalPayload,
    AdminScoringConfigPayload,
    AdminScoringRulePayload,
    CitizenDisposalItemResponse,
    CitizenHistoryResponse,
    CitizenPointsSummaryResponse,
    ClaimDisposalPayload,
    ClaimDisposalResponse,
    DisposalCreatePayload,
    DisposalCreateResponse,
    DisposalLimitPolicyPayloadResponse,
    DisposalLimitsPolicyViewResponse,
    ManagerDisposalViewResponse,
    ManagerInPersonDisposalPayload,
    ManagerValidateDisposalPayload,
    ManagerValidationResponse,
    MaterialScoringRuleResponse,
    ProtocolLookupPayload,
    ProtocolLookupResponse,
    PublicImpactSummaryResponse,
    ScoringProgramPolicyResponse,
)
from app.shared.domain.auth import AuthenticatedUser, UserRole

router = APIRouter(prefix="/api/v1", tags=["registry"])

require_citizen = require_roles(UserRole.CITIZEN)


def _anon_cookie_name(is_production: bool) -> str:
    return "__Host-ec_anon_sid" if is_production else "ec_anon_sid_dev"


def _sign_anon_sid(*, sid: str, secret: str) -> str:
    sig = hmac.new(
        secret.encode("utf-8"),
        f"anon-cookie:{sid}".encode(),
        hashlib.sha256,
    ).hexdigest()[:32]
    return f"{sid}.{sig}"


def _verify_anon_sid(*, raw_cookie: str | None, secret: str) -> str | None:
    if not raw_cookie or "." not in raw_cookie:
        return None
    sid, sig = raw_cookie.split(".", 1)
    if not sid or len(sid) > 64:
        return None
    expected = _sign_anon_sid(sid=sid, secret=secret)
    if hmac.compare_digest(raw_cookie, expected) and sig:
        return sid
    return None


def _resolve_or_issue_anon_session(request: Request, response: Response) -> str:
    settings = request.app.state.settings
    cookie_name = _anon_cookie_name(settings.is_production)
    secret = settings.effective_receipt_pepper
    existing = _verify_anon_sid(raw_cookie=request.cookies.get(cookie_name), secret=secret)
    if existing is not None:
        return existing

    new_sid = secrets.token_urlsafe(18)
    signed = _sign_anon_sid(sid=new_sid, secret=secret)
    response.set_cookie(
        key=cookie_name,
        value=signed,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        path="/",
        max_age=2592000,
    )
    return new_sid


def get_registry_service(request: Request) -> RegistryService:
    service: RegistryService = request.app.state.registry_service
    return service


@router.post(
    "/disposals",
    response_model=DisposalCreateResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(
            enforce_rate_limit(
                "registry_submit",
                "registry_rate_limit_submit_max",
                "registry_rate_limit_window_seconds",
            )
        ),
    ],
)
def submit_disposal(
    payload: DisposalCreatePayload,
    request: Request,
    response: Response,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: AuthenticatedUser | None = Depends(get_optional_current_user),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> DisposalCreateResponse:
    """Registra protocolo web anônimo ou opt-in de CITIZEN com múltiplos materiais."""
    if payload.link_to_account:
        if current_user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Faça login como cidadão para vincular o registro ao histórico.",
            )
        if current_user.role != UserRole.CITIZEN:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Apenas contas de cidadão podem vincular descartes ao histórico pessoal.",
            )

    anon_sid: str | None = None
    if not payload.link_to_account:
        anon_sid = _resolve_or_issue_anon_session(request, response)

    result = service.submit_disposal(
        actor=current_user,
        point_id=payload.point_id,
        items=payload.to_domain_items(),
        considered_reuse=payload.considered_reuse,
        acknowledged_data_safety_guidance=payload.acknowledged_data_safety_guidance,
        notes=payload.notes,
        link_to_account=payload.link_to_account,
        idempotency_key=idempotency_key,
        anon_session_token=anon_sid,
    )
    return DisposalCreateResponse.from_domain(result)


@router.post(
    "/disposals/lookup",
    response_model=ProtocolLookupResponse,
    dependencies=[
        Depends(
            enforce_rate_limit(
                "registry_lookup",
                "registry_rate_limit_lookup_max",
                "registry_rate_limit_window_seconds",
            )
        ),
    ],
)
def lookup_disposal_by_protocol(
    payload: ProtocolLookupPayload,
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ProtocolLookupResponse:
    """Consulta não pessoal do andamento de um protocolo textual."""
    found = service.lookup_protocol(receipt_protocol=payload.receipt_protocol)
    return ProtocolLookupResponse.from_domain(found)


@router.post(
    "/disposals/claim",
    response_model=ClaimDisposalResponse,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(
            enforce_rate_limit(
                "registry_claim",
                "registry_rate_limit_claim_max",
                "registry_rate_limit_window_seconds",
            )
        ),
    ],
)
def claim_anonymous_disposal(
    payload: ClaimDisposalPayload,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ClaimDisposalResponse:
    """Reivindica descarte anônimo elegível exigindo protocolo + credencial privada CSPRNG."""
    result = service.claim_anonymous_disposal(
        actor=current_user,
        receipt_protocol=payload.receipt_protocol,
        claim_token=payload.claim_token,
    )
    return ClaimDisposalResponse.from_domain(result)


@router.get("/disposals/impact", response_model=PublicImpactSummaryResponse)
def get_public_impact_summary(
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> PublicImpactSummaryResponse:
    """Retorna indicadores públicos agregados separando declarações e confirmações reais."""
    summary = service.get_public_impact_summary()
    return PublicImpactSummaryResponse.from_domain(summary)


@router.get("/disposals/points-policy", response_model=ScoringProgramPolicyResponse)
def get_public_scoring_policy(
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ScoringProgramPolicyResponse:
    """Exibe política vigente do programa de pontuação (ativo ou inativo)."""
    return ScoringProgramPolicyResponse.from_domain(service.get_scoring_policy())


@router.get("/disposals/limits-policy", response_model=DisposalLimitsPolicyViewResponse)
def get_public_limits_policy(
    current_user: AuthenticatedUser | None = Depends(get_optional_current_user),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> DisposalLimitsPolicyViewResponse:
    """Exibe limites diários vigentes e status da cota diária do cidadão quando autenticado."""
    return DisposalLimitsPolicyViewResponse.from_domain(
        service.get_limits_policy(actor=current_user)
    )


@router.get("/disposals/points", response_model=CitizenPointsSummaryResponse)
def get_citizen_points_summary(
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> CitizenPointsSummaryResponse:
    """Retorna saldo derivado e extrato auditável de pontuação do cidadão autenticado."""
    return CitizenPointsSummaryResponse.from_domain(
        service.get_citizen_points_summary(actor=current_user)
    )


@router.get("/disposals/history", response_model=CitizenHistoryResponse)
def list_citizen_history(
    status_filter: DisposalStatus | None = None,
    limit: int = 20,
    offset: int = 0,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> CitizenHistoryResponse:
    """Lista o histórico pessoal opt-in exclusivamente para o cidadão autenticado."""
    result = service.list_citizen_history(
        actor=current_user,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )
    return CitizenHistoryResponse.from_domain(result)


@router.get("/disposals/history/{disposal_id}", response_model=CitizenDisposalItemResponse)
def get_citizen_disposal_detail(
    disposal_id: UUID,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> CitizenDisposalItemResponse:
    """Obtém detalhes de um registro vinculado ao cidadão autenticado."""
    item = service.get_citizen_disposal_detail(actor=current_user, disposal_id=disposal_id)
    return CitizenDisposalItemResponse.from_domain(item)


@router.post(
    "/disposals/history/{disposal_id}/ready",
    response_model=CitizenDisposalItemResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def mark_citizen_disposal_pending(
    disposal_id: UUID,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> CitizenDisposalItemResponse:
    """Sinaliza entrega realizada aguardando conferência no estabelecimento."""
    updated = service.mark_citizen_disposal_pending(actor=current_user, disposal_id=disposal_id)
    return CitizenDisposalItemResponse.from_domain(updated)


@router.post(
    "/disposals/history/{disposal_id}/cancel",
    response_model=CitizenDisposalItemResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def cancel_citizen_disposal(
    disposal_id: UUID,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> CitizenDisposalItemResponse:
    """Cancela relato antes de confirmação física pelo gestor."""
    updated = service.cancel_citizen_disposal(actor=current_user, disposal_id=disposal_id)
    return CitizenDisposalItemResponse.from_domain(updated)


@router.delete(
    "/disposals/history/{disposal_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def unlink_citizen_disposal(
    disposal_id: UUID,
    current_user: AuthenticatedUser = Depends(require_citizen),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> Response:
    """Desvincula registro do histórico pessoal (LGPD) preservando a métrica anônima."""
    service.unlink_citizen_disposal(actor=current_user, disposal_id=disposal_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/manager/points/{point_id}/disposals",
    response_model=list[ManagerDisposalViewResponse],
)
def list_manager_point_disposals(
    point_id: UUID,
    status_filter: DisposalStatus | None = None,
    limit: int = 50,
    offset: int = 0,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> list[ManagerDisposalViewResponse]:
    """Lista descartes pendentes e validados apenas de ponto vinculado ao gestor."""
    items = service.list_point_disposals_for_manager(
        actor=current_user,
        point_id=point_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )
    return [ManagerDisposalViewResponse.from_domain(i) for i in items]


@router.post(
    "/manager/points/{point_id}/disposals/lookup",
    response_model=ManagerDisposalViewResponse,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(
            enforce_rate_limit(
                "registry_manager_lookup",
                "registry_rate_limit_manager_lookup_max",
                "registry_rate_limit_window_seconds",
            )
        ),
    ],
)
def lookup_manager_point_disposal(
    point_id: UUID,
    payload: ProtocolLookupPayload,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ManagerDisposalViewResponse:
    """Localiza protocolo específico exclusivamente dentro do ponto autorizado ao gestor."""
    found = service.lookup_point_disposal_for_manager(
        actor=current_user,
        point_id=point_id,
        receipt_protocol=payload.receipt_protocol,
    )
    return ManagerDisposalViewResponse.from_domain(found)


@router.post(
    "/manager/points/{point_id}/disposals",
    response_model=DisposalCreateResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def create_in_person_disposal_by_manager(
    point_id: UUID,
    payload: ManagerInPersonDisposalPayload,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> DisposalCreateResponse:
    """Registra descarte presencial no ponto (anônimo, imediato ou pendente de conferência)."""
    result = service.create_in_person_disposal_by_manager(
        actor=current_user,
        point_id=point_id,
        items=payload.to_domain_items(),
        confirm_immediately=payload.confirm_immediately,
        conference_mode=payload.conference_mode,
        notes=payload.notes,
        administrative_note=payload.administrative_note,
        exceptional_over_limit=payload.exceptional_over_limit,
        exceptional_limit_reason=payload.exceptional_limit_reason,
    )
    return DisposalCreateResponse.from_domain(result)


@router.post(
    "/manager/points/{point_id}/disposals/{disposal_id}/validate",
    response_model=ManagerValidationResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def validate_point_disposal_by_manager(
    point_id: UUID,
    disposal_id: UUID,
    payload: ManagerValidateDisposalPayload,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ManagerValidationResponse:
    """Confirma ou recusa o recebimento de descarte em ponto sob gestão autorizada."""
    result = service.validate_point_disposal_by_manager(
        actor=current_user,
        point_id=point_id,
        disposal_id=disposal_id,
        approve=payload.approve,
        conference_mode=payload.conference_mode,
        received_quantity=payload.received_quantity,
        administrative_note=payload.administrative_note,
        reason=payload.reason,
        item_validations=[item.to_domain() for item in payload.item_validations],
    )
    return ManagerValidationResponse.from_domain(result)


@router.post(
    "/admin/disposals/{disposal_id}/reverse",
    response_model=ManagerValidationResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def reverse_confirmed_disposal_admin(
    disposal_id: UUID,
    payload: AdminReverseDisposalPayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ManagerValidationResponse:
    """Anulação administrativa auditada de recebimento confirmado com estorno de pontos."""
    result = service.reverse_confirmed_disposal_with_audit(
        actor=admin,
        disposal_id=disposal_id,
        reason=payload.reason,
    )
    return ManagerValidationResponse.from_domain(result)


@router.patch(
    "/admin/disposals/points-policy",
    response_model=ScoringProgramPolicyResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_scoring_program_policy_admin(
    payload: AdminScoringConfigPayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> ScoringProgramPolicyResponse:
    """Configura publicação e ativação oficial do programa de pontuação (ADMIN)."""
    updated = service.update_scoring_program_config(
        actor=admin,
        program_name=payload.program_name,
        is_active=payload.is_active,
        policy_notes=payload.policy_notes,
    )
    return ScoringProgramPolicyResponse.from_domain(updated)


@router.put(
    "/admin/disposals/points-policy/rules/{material_id}",
    response_model=MaterialScoringRuleResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def upsert_material_scoring_rule_admin(
    material_id: UUID,
    payload: AdminScoringRulePayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> MaterialScoringRuleResponse:
    """Define regra de pontos por unidade de material (ADMIN)."""
    updated = service.upsert_material_scoring_rule(
        actor=admin,
        material_id=material_id,
        points_per_unit=payload.points_per_unit,
        is_enabled=payload.is_enabled,
        rule_description=payload.rule_description,
    )
    return MaterialScoringRuleResponse.from_domain(updated)


@router.patch(
    "/admin/disposals/limits-policy",
    response_model=DisposalLimitPolicyPayloadResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_disposal_limits_policy_admin(
    payload: AdminDisposalLimitsUpdatePayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: RegistryService = Depends(get_registry_service),  # noqa: B008
) -> DisposalLimitPolicyPayloadResponse:
    """Atualiza parâmetros de limites operacionais e cotas diárias (somente ADMIN)."""
    updated = service.update_limits_policy(
        actor=admin,
        max_protocols_per_citizen_per_day=payload.max_protocols_per_citizen_per_day,
        max_material_lines_per_protocol=payload.max_material_lines_per_protocol,
        max_unit_count_per_material=payload.max_unit_count_per_material,
        max_kg_per_material=payload.max_kg_per_material,
        max_liter_per_material=payload.max_liter_per_material,
        reference_timezone=payload.reference_timezone,
        anonymous_session_max_per_day=payload.anonymous_session_max_per_day,
        policy_notes=payload.policy_notes,
    )
    return DisposalLimitPolicyPayloadResponse.from_domain(updated)
