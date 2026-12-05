from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status

from app.core.auth import (
    enforce_rate_limit,
    get_optional_current_user,
    require_admin,
    verify_origin_and_csrf,
)
from app.modules.search.application.use_cases import SearchService
from app.modules.search.domain.entities import DEFAULT_SEARCH_RADIUS_KM, SuggestionStatus
from app.modules.search.presentation.schemas import (
    AdminApproveSuggestionPayload,
    AdminPointSuggestionResponse,
    AdminRejectSuggestionPayload,
    PublicPointSuggestionPayload,
    PublicSearchPointResponse,
    PublicSearchResultResponse,
    PublicSuggestionReceiptResponse,
)
from app.shared.domain.auth import AuthenticatedUser
from app.shared.domain.capacity import CapacityStatus

router = APIRouter(prefix="/api/v1", tags=["search"])


def get_search_service(request: Request) -> SearchService:
    service: SearchService = request.app.state.search_service
    return service


@router.get("/points/search", response_model=PublicSearchResultResponse)
def search_public_points(
    lat: float | None = None,
    lon: float | None = None,
    radius_km: float = DEFAULT_SEARCH_RADIUS_KM,
    q: str | None = None,
    material_id: UUID | None = None,
    availability: CapacityStatus | None = None,
    only_available: bool = False,
    only_free: bool = False,
    page: int = 1,
    page_size: int = 20,
    service: SearchService = Depends(get_search_service),  # noqa: B008
) -> PublicSearchResultResponse:
    """Busca geoespacial pública (PostGIS) sobre pontos VERIFIED, centrada em Rio Tinto-PB."""
    result = service.search_public_points(
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        q=q,
        material_id=material_id,
        availability=availability,
        only_available=only_available,
        only_free=only_free,
        page=page,
        page_size=page_size,
    )
    return PublicSearchResultResponse.from_domain(result)


@router.post(
    "/points/suggestions",
    response_model=PublicSuggestionReceiptResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(verify_origin_and_csrf),
        Depends(
            enforce_rate_limit(
                "public_suggestion",
                "search_rate_limit_suggestion_max",
                "search_rate_limit_window_seconds",
            )
        ),
    ],
)
def submit_public_point_suggestion(
    payload: PublicPointSuggestionPayload,
    current_user: AuthenticatedUser | None = Depends(get_optional_current_user),  # noqa: B008
    service: SearchService = Depends(get_search_service),  # noqa: B008
) -> PublicSuggestionReceiptResponse:
    """Permite sugerir um ponto de coleta para análise administrativa (nunca publica direto)."""
    created = service.submit_public_suggestion(
        actor=current_user,
        name=payload.name,
        address=payload.address,
        neighborhood=payload.neighborhood,
        city=payload.city,
        state=payload.state,
        location_reference=payload.location_reference,
        latitude=payload.latitude,
        longitude=payload.longitude,
        notes=payload.notes,
    )
    return PublicSuggestionReceiptResponse(
        id=created.id,
        status=created.status,
        proposed_name=created.proposed_name,
        proposed_city=created.proposed_city,
        proposed_state=created.proposed_state,
        created_at=created.created_at,
        message=(
            "Sugestão enviada para análise administrativa. O local só aparecerá no mapa "
            "após verificação pela equipe."
        ),
    )


@router.get("/points/{point_id}", response_model=PublicSearchPointResponse)
def get_public_point_detail(
    point_id: UUID,
    lat: float | None = None,
    lon: float | None = None,
    service: SearchService = Depends(get_search_service),  # noqa: B008
) -> PublicSearchPointResponse:
    """Consulta pública detalhada de um ponto VERIFIED específico (sem volumes brutos)."""
    detail = service.get_public_point_detail(point_id=point_id, ref_lat=lat, ref_lon=lon)
    return PublicSearchPointResponse.from_domain(detail)


@router.get("/admin/suggestions", response_model=list[AdminPointSuggestionResponse])
def list_admin_suggestions(
    status_filter: SuggestionStatus | None = None,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: SearchService = Depends(get_search_service),  # noqa: B008
) -> list[AdminPointSuggestionResponse]:
    """Lista sugestões públicas de pontos e alertas de duplicidade (exclusivo ADMIN)."""
    items = service.list_admin_suggestions(actor=current_user, status_filter=status_filter)
    return [AdminPointSuggestionResponse.from_domain(item) for item in items]


@router.post(
    "/admin/suggestions/{suggestion_id}/approve",
    response_model=AdminPointSuggestionResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def approve_admin_suggestion(
    suggestion_id: UUID,
    payload: AdminApproveSuggestionPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: SearchService = Depends(get_search_service),  # noqa: B008
) -> AdminPointSuggestionResponse:
    """Aprova sugestão criando rascunho DRAFT ou vinculando a ponto existente (ADMIN)."""
    updated = service.approve_admin_suggestion(
        actor=current_user,
        suggestion_id=suggestion_id,
        action=payload.action,
        existing_point_id=payload.existing_point_id,
        review_note=payload.review_note,
    )
    return AdminPointSuggestionResponse.from_domain(updated)


@router.post(
    "/admin/suggestions/{suggestion_id}/reject",
    response_model=AdminPointSuggestionResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def reject_admin_suggestion(
    suggestion_id: UUID,
    payload: AdminRejectSuggestionPayload,
    current_user: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: SearchService = Depends(get_search_service),  # noqa: B008
) -> AdminPointSuggestionResponse:
    """Rejeita sugestão pública com justificativa administrativa obrigatória (ADMIN)."""
    updated = service.reject_admin_suggestion(
        actor=current_user,
        suggestion_id=suggestion_id,
        review_note=payload.review_note,
    )
    return AdminPointSuggestionResponse.from_domain(updated)
