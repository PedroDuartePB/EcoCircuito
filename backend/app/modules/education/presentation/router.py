from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status

from app.core.auth import require_admin, verify_origin_and_csrf
from app.modules.education.application.use_cases import EducationService
from app.modules.education.domain.entities import ArticleCategory, ArticleStatus
from app.modules.education.presentation.schemas import (
    AdminArticlePublicationPayload,
    AdminCreateArticlePayload,
    AdminUpdateArticlePayload,
    EducationalArticleResponse,
)
from app.shared.domain.auth import AuthenticatedUser

router = APIRouter(prefix="/api/v1", tags=["education"])


def get_education_service(request: Request) -> EducationService:
    service: EducationService = request.app.state.education_service
    return service


@router.get("/education/articles", response_model=list[EducationalArticleResponse])
def list_public_educational_articles(
    category: ArticleCategory | None = None,
    q: str | None = None,
    service: EducationService = Depends(get_education_service),  # noqa: B008
) -> list[EducationalArticleResponse]:
    """Lista conteúdos de educação ambiental publicados para cidadãos."""
    items = service.list_public_articles(category=category, search_query=q)
    return [EducationalArticleResponse.from_domain(item) for item in items]


@router.get("/education/articles/{slug_or_id}", response_model=EducationalArticleResponse)
def get_public_educational_article(
    slug_or_id: str,
    service: EducationService = Depends(get_education_service),  # noqa: B008
) -> EducationalArticleResponse:
    """Retorna conteúdo educativo publicado por slug ou UUID."""
    article = service.get_public_article(slug_or_id=slug_or_id)
    return EducationalArticleResponse.from_domain(article)


@router.get("/admin/education/articles", response_model=list[EducationalArticleResponse])
def list_admin_educational_articles(
    status_filter: ArticleStatus | None = None,
    _admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: EducationService = Depends(get_education_service),  # noqa: B008
) -> list[EducationalArticleResponse]:
    """Lista conteúdos educativos (rascunhos, publicados e arquivados) para o ADMIN."""
    items = service.list_admin_articles(status_filter=status_filter)
    return [EducationalArticleResponse.from_domain(item) for item in items]


@router.post(
    "/admin/education/articles",
    response_model=EducationalArticleResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def create_admin_educational_article(
    payload: AdminCreateArticlePayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: EducationService = Depends(get_education_service),  # noqa: B008
) -> EducationalArticleResponse:
    """Cria novo artigo educativo sob responsabilidade editorial do ADMIN."""
    created = service.create_article(
        actor=admin,
        slug=payload.slug,
        title=payload.title,
        subtitle=payload.subtitle,
        category=payload.category,
        tag=payload.tag,
        badge_tone=payload.badge_tone,
        icon_type=payload.icon_type,
        summary=payload.summary,
        body_paragraphs=payload.body_paragraphs,
        key_recommendations=payload.key_recommendations,
        safety_alert=payload.safety_alert,
        source_reference=payload.source_reference,
        technical_validation_note=payload.technical_validation_note,
        publish_immediately=payload.publish_immediately,
    )
    return EducationalArticleResponse.from_domain(created)


@router.patch(
    "/admin/education/articles/{article_id}",
    response_model=EducationalArticleResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def update_admin_educational_article(
    article_id: UUID,
    payload: AdminUpdateArticlePayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: EducationService = Depends(get_education_service),  # noqa: B008
) -> EducationalArticleResponse:
    """Atualiza artigo educativo existente."""
    updated = service.update_article(
        actor=admin,
        article_id=article_id,
        title=payload.title,
        subtitle=payload.subtitle,
        category=payload.category,
        tag=payload.tag,
        badge_tone=payload.badge_tone,
        icon_type=payload.icon_type,
        summary=payload.summary,
        body_paragraphs=payload.body_paragraphs,
        key_recommendations=payload.key_recommendations,
        safety_alert=payload.safety_alert,
        source_reference=payload.source_reference,
        technical_validation_note=payload.technical_validation_note,
    )
    return EducationalArticleResponse.from_domain(updated)


@router.patch(
    "/admin/education/articles/{article_id}/publication",
    response_model=EducationalArticleResponse,
    dependencies=[Depends(verify_origin_and_csrf)],
)
def set_admin_educational_article_publication(
    article_id: UUID,
    payload: AdminArticlePublicationPayload,
    admin: AuthenticatedUser = Depends(require_admin),  # noqa: B008
    service: EducationService = Depends(get_education_service),  # noqa: B008
) -> EducationalArticleResponse:
    """Publica, retorna para rascunho ou arquiva artigo educativo."""
    updated = service.set_publication_status(
        actor=admin,
        article_id=article_id,
        publication_status=payload.publication_status,
    )
    return EducationalArticleResponse.from_domain(updated)
