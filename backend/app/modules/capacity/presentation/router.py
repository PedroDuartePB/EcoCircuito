from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status

from app.core.auth import (
    require_admin,
    require_manager_or_admin,
    require_point_manager,
    verify_origin_and_csrf,
)
from app.modules.capacity.application.use_cases import CapacityService
from app.modules.capacity.domain.entities import PointRequestStatus
from app.modules.capacity.presentation.schemas import (
    AdminApproveRequestPayload,
    AdminAssignManagerRequest,
    AdminCreatePointRequest,
    AdminPointRequestResponse,
    AdminPointResponse,
    AdminRejectRequestPayload,
    AdminUpdateMaxCapacityPayload,
    AdminUpdatePointInfoPayload,
    AdminUpdatePointLocationPayload,
    AdminUpdatePointOpeningHoursPayload,
    AdminVerificationRequest,
    AssignedManagerResponse,
    ManagerCapacityLimitRequestPayload,
    ManagerDirectoryPointResponse,
    ManagerLinkExistingRequestPayload,
    ManagerMaterialCapacityResponse,
    ManagerNewPointRequestPayload,
    ManagerPointCapacityDetailsResponse,
    ManagerPointRequestResponse,
    ManagerPointSummaryResponse,
    MaterialResponse,
    PublicPointAvailabilityResponse,
    UpdateCapacityRequest,
)
from app.shared.domain.auth import AuthenticatedUser

router = APIRouter(prefix="/api/v1", tags=["capacity"])


def get_capacity_service(request: Request) -> CapacityService:
    service: CapacityService = request.app.state.capacity_service
    return service


@router.get("/materials", response_model=list[MaterialResponse])
def list_materials(
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[MaterialResponse]:
    """Lista categorias oficiais de materiais aceitos pela plataforma."""
    return [MaterialResponse.from_domain(item) for item in service.list_materials()]


@router.get("/points/availability", response_model=list[PublicPointAvailabilityResponse])
def list_public_availability(
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[PublicPointAvailabilityResponse]:
    """Consulta pública apenas de estados categóricos de pontos verificados (sem volumes)."""
    return [
        PublicPointAvailabilityResponse.from_domain(item)
        for item in service.list_public_availability()
    ]


@router.get("/points/{point_id}/availability", response_model=PublicPointAvailabilityResponse)
def get_public_point_availability(
    point_id: UUID,
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> PublicPointAvailabilityResponse:
    """Consulta pública categórica de um ponto verificado específico."""
    item = service.get_public_point_availability(point_id=point_id)
    return PublicPointAvailabilityResponse.from_domain(item)


@router.get("/manager/points", response_model=list[ManagerPointSummaryResponse])
def list_manager_points(
    current_user: AuthenticatedUser = Depends(require_manager_or_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[ManagerPointSummaryResponse]:
    """Lista apenas os pontos atribuídos ao gestor autenticado (ou todos para ADMIN)."""
    items = service.list_manager_points(actor=current_user)
    return [ManagerPointSummaryResponse.from_domain(item) for item in items]


@router.get(
    "/manager/points/{point_id}/capacity",
    response_model=ManagerPointCapacityDetailsResponse,
)
def get_manager_point_capacity(
    point_id: UUID,
    current_user: AuthenticatedUser = Depends(require_manager_or_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> ManagerPointCapacityDetailsResponse:
    """Retorna capacidades operacionais privadas e auditoria de um ponto autorizado."""
    details = service.get_manager_point_capacity(actor=current_user, point_id=point_id)
    return ManagerPointCapacityDetailsResponse.from_domain(details)


@router.patch(
    "/points/{point_id}/capacity",
    response_model=ManagerMaterialCapacityResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_point_capacity(
    point_id: UUID,
    payload: UpdateCapacityRequest,
    current_user: AuthenticatedUser = Depends(require_manager_or_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> ManagerMaterialCapacityResponse:
    """Atualiza capacidade operacional com versionamento otimista, auditoria e outbox."""
    saved = service.update_point_capacity(
        actor=current_user,
        point_id=point_id,
        material_id=payload.material_id,
        unit=payload.unit,
        max_capacity=payload.max_capacity,
        current_volume=payload.current_volume,
        expected_version=payload.expected_version,
        confirm_overcapacity=payload.confirm_overcapacity,
        overcapacity_reason=payload.overcapacity_reason,
    )
    return ManagerMaterialCapacityResponse.from_domain(saved)


@router.get("/admin/points", response_model=list[AdminPointResponse])
def list_admin_points(
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[AdminPointResponse]:
    """Lista todos os pontos e responsáveis atribuídos (restrito a ADMIN)."""
    return [
        AdminPointResponse.from_overview(item)
        for item in service.list_admin_points(actor=current_user)
    ]


@router.post(
    "/admin/points",
    response_model=AdminPointResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def create_admin_point(
    payload: AdminCreatePointRequest,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointResponse:
    """Cadastra ponto em status DRAFT (restrito a ADMIN)."""
    created = service.create_collection_point(
        actor=current_user,
        name=payload.name,
        address=payload.address,
        neighborhood=payload.neighborhood,
        city=payload.city,
        state=payload.state,
        latitude=payload.latitude,
        longitude=payload.longitude,
        opening_hours=payload.opening_hours,
        receiving_cost=payload.receiving_cost,
        receiving_cost_details=payload.receiving_cost_details,
    )
    return AdminPointResponse.from_point(created)


@router.patch(
    "/admin/points/{point_id}/verification",
    response_model=AdminPointResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def verify_admin_point(
    point_id: UUID,
    payload: AdminVerificationRequest,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointResponse:
    """Atualiza status de publicação (DRAFT/VERIFIED/SUSPENDED) — restrito a ADMIN."""
    updated = service.update_point_publication(
        actor=current_user,
        point_id=point_id,
        publication_status=payload.publication_status,
    )
    return AdminPointResponse.from_point(updated)


@router.patch(
    "/admin/points/{point_id}/location",
    response_model=AdminPointResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_admin_point_location(
    point_id: UUID,
    payload: AdminUpdatePointLocationPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointResponse:
    """Complementa ou corrige coordenadas geográficas de ponto (restrito a ADMIN)."""
    updated = service.update_admin_point_location(
        actor=current_user,
        point_id=point_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        confirm_location=payload.confirm_location,
    )
    return AdminPointResponse.from_point(updated)


@router.patch(
    "/admin/points/{point_id}/opening-hours",
    response_model=AdminPointResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_admin_point_opening_hours(
    point_id: UUID,
    payload: AdminUpdatePointOpeningHoursPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointResponse:
    """Atualiza os horários semanais de funcionamento de um ponto (restrito a ADMIN)."""
    updated = service.update_admin_point_opening_hours(
        actor=current_user,
        point_id=point_id,
        weekly_hours=payload.weekly_hours.model_dump(mode="json"),
        expected_updated_at=payload.expected_updated_at,
    )
    return AdminPointResponse.from_point(updated)


@router.patch(
    "/admin/points/{point_id}/info",
    response_model=AdminPointResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_admin_point_info(
    point_id: UUID,
    payload: AdminUpdatePointInfoPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointResponse:
    """Atualiza metadados cadastrais públicos de um ponto (restrito a ADMIN)."""
    updated = service.update_admin_point_info(
        actor=current_user,
        point_id=point_id,
        name=payload.name,
        address=payload.address,
        neighborhood=payload.neighborhood,
        city=payload.city,
        state=payload.state,
        receiving_cost=payload.receiving_cost,
        receiving_cost_details=payload.receiving_cost_details,
        confirm_location_consistency=payload.confirm_location_consistency,
        expected_updated_at=payload.expected_updated_at,
    )
    return AdminPointResponse.from_point(updated)


@router.get("/admin/managers", response_model=list[AssignedManagerResponse])
def list_assignable_managers(
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[AssignedManagerResponse]:
    """Lista contas ativas POINT_MANAGER elegíveis para vínculo a pontos (restrito a ADMIN)."""
    return [
        AssignedManagerResponse.from_summary(user)
        for user in service.list_assignable_managers(actor=current_user)
    ]


@router.post(
    "/admin/points/{point_id}/managers",
    response_model=AssignedManagerResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def assign_manager_to_point(
    point_id: UUID,
    payload: AdminAssignManagerRequest,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AssignedManagerResponse:
    """Atribui um gestor existente (POINT_MANAGER) a um ponto de coleta (restrito a ADMIN)."""
    assigned = service.assign_manager_to_point(
        actor=current_user,
        point_id=point_id,
        manager_user_id=payload.user_id,
    )
    return AssignedManagerResponse.from_summary(assigned)


@router.delete(
    "/admin/points/{point_id}/managers/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def remove_manager_from_point(
    point_id: UUID,
    user_id: UUID,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> None:
    """Remove o vínculo entre um gestor e um ponto de coleta (restrito a ADMIN)."""
    service.remove_manager_from_point(
        actor=current_user,
        point_id=point_id,
        manager_user_id=user_id,
    )


@router.get("/manager/points/directory", response_model=list[ManagerDirectoryPointResponse])
def list_manager_directory_points(
    q: str | None = None,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[ManagerDirectoryPointResponse]:
    """Lista pontos existentes com identificação segura para solicitação de vínculo."""
    items = service.list_manager_directory_points(actor=current_user, query=q)
    return [ManagerDirectoryPointResponse.from_domain(item) for item in items]


@router.get("/manager/requests", response_model=list[ManagerPointRequestResponse])
def list_manager_requests(
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[ManagerPointRequestResponse]:
    """Lista exclusivamente as solicitações criadas pelo gestor autenticado."""
    return [
        ManagerPointRequestResponse.from_overview(item)
        for item in service.list_manager_requests(actor=current_user)
    ]


@router.post(
    "/manager/requests/new-point",
    response_model=ManagerPointRequestResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def submit_new_point_request(
    payload: ManagerNewPointRequestPayload,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> ManagerPointRequestResponse:
    """Registra proposta pendente de novo ponto para análise administrativa."""
    created = service.submit_new_point_request(
        actor=current_user,
        name=payload.name,
        address=payload.address,
        neighborhood=payload.neighborhood,
        city=payload.city,
        state=payload.state,
        latitude=payload.latitude,
        longitude=payload.longitude,
        opening_hours=payload.opening_hours,
        receiving_cost=payload.receiving_cost,
        receiving_cost_details=payload.receiving_cost_details,
        request_notes=payload.request_notes,
    )
    return ManagerPointRequestResponse.from_overview(created)


@router.post(
    "/manager/requests/link-existing",
    response_model=ManagerPointRequestResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def submit_link_existing_request(
    payload: ManagerLinkExistingRequestPayload,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> ManagerPointRequestResponse:
    """Registra solicitação pendente de vínculo a ponto já cadastrado."""
    created = service.submit_link_existing_request(
        actor=current_user,
        point_id=payload.point_id,
        request_notes=payload.request_notes,
    )
    return ManagerPointRequestResponse.from_overview(created)


@router.post(
    "/manager/requests/capacity-limit",
    response_model=ManagerPointRequestResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def submit_capacity_limit_request(
    payload: ManagerCapacityLimitRequestPayload,
    current_user: AuthenticatedUser = Depends(require_point_manager),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> ManagerPointRequestResponse:
    """Solicita revisão administrativa de capacidade máxima já configurada."""
    created = service.submit_capacity_limit_request(
        actor=current_user,
        point_id=payload.point_id,
        material_id=payload.material_id,
        proposed_max_capacity=payload.proposed_max_capacity,
        request_notes=payload.request_notes,
    )
    return ManagerPointRequestResponse.from_overview(created)


@router.patch(
    "/admin/points/{point_id}/capacity-limit",
    response_model=ManagerMaterialCapacityResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_admin_max_capacity(
    point_id: UUID,
    payload: AdminUpdateMaxCapacityPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> ManagerMaterialCapacityResponse:
    """Ajusta administrativamente capacidade máxima estabelecida com justificativa auditada."""
    updated = service.update_admin_max_capacity(
        actor=current_user,
        point_id=point_id,
        material_id=payload.material_id,
        new_max_capacity=payload.new_max_capacity,
        expected_version=payload.expected_version,
        reason=payload.reason,
    )
    return ManagerMaterialCapacityResponse.from_domain(updated)


@router.get("/admin/requests", response_model=list[AdminPointRequestResponse])
def list_admin_requests(
    status_filter: PointRequestStatus | None = None,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> list[AdminPointRequestResponse]:
    """Lista todas as solicitações de novos pontos e vínculos para decisão administrativa."""
    return [
        AdminPointRequestResponse.from_overview(item)
        for item in service.list_admin_requests(actor=current_user, status_filter=status_filter)
    ]


@router.post(
    "/admin/requests/{request_id}/approve",
    response_model=AdminPointRequestResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def approve_point_request(
    request_id: UUID,
    payload: AdminApproveRequestPayload | None = None,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointRequestResponse:
    """Aprova atomicamente solicitação criando ponto DRAFT/vínculo sem publicar automaticamente."""
    decided = service.approve_point_request(
        actor=current_user,
        request_id=request_id,
        review_note=payload.review_note if payload is not None else None,
    )
    return AdminPointRequestResponse.from_overview(decided)


@router.post(
    "/admin/requests/{request_id}/reject",
    response_model=AdminPointRequestResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def reject_point_request(
    request_id: UUID,
    payload: AdminRejectRequestPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: CapacityService = Depends(get_capacity_service),  # noqa: B008
) -> AdminPointRequestResponse:
    """Rejeita solicitação pendente registrando justificativa administrativa obrigatória."""
    decided = service.reject_point_request(
        actor=current_user,
        request_id=request_id,
        review_note=payload.review_note,
    )
    return AdminPointRequestResponse.from_overview(decided)
