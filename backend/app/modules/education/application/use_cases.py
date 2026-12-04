from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from app.modules.education.domain.entities import (
    ArticleCategory,
    ArticleIconType,
    ArticleStatus,
    BadgeTone,
    EducationalArticle,
    EducationArticleSaved,
    clean_optional_text,
    clean_required_text,
    normalize_and_validate_slug,
    validate_text_list,
)
from app.modules.education.domain.errors import (
    EducationalArticleNotFoundError,
    InvalidArticlePayloadError,
)
from app.modules.education.domain.ports import EducationRepository
from app.shared.domain.auth import AuthenticatedUser


class EducationService:
    """Casos de uso da Fase 5: leitura pública e curadoria administrativa de educação ambiental."""

    def __init__(self, *, repository: EducationRepository) -> None:
        self._repository = repository

    def list_public_articles(
        self,
        *,
        category: ArticleCategory | None = None,
        search_query: str | None = None,
    ) -> tuple[EducationalArticle, ...]:
        """Lista exclusivamente conteúdos PUBLISHED para o catálogo cidadão."""
        clean_q = clean_optional_text(search_query, max_len=100)
        return self._repository.list_published_articles(
            category=category,
            search_query=clean_q,
        )

    def get_public_article(self, *, slug_or_id: str) -> EducationalArticle:
        """Obtém artigo público por slug ou UUID (nunca expõe DRAFT/ARCHIVED)."""
        clean_key = clean_optional_text(slug_or_id, max_len=120)
        if clean_key is None:
            raise EducationalArticleNotFoundError(
                "Conteúdo educativo não encontrado.",
                code="EDUCATION_ARTICLE_NOT_FOUND",
            )
        found = self._repository.get_published_article_by_slug_or_id(clean_key)
        if found is None:
            raise EducationalArticleNotFoundError(
                "Conteúdo educativo não encontrado ou não publicado.",
                code="EDUCATION_ARTICLE_NOT_FOUND",
            )
        return found

    def list_admin_articles(
        self, *, status_filter: ArticleStatus | None = None
    ) -> tuple[EducationalArticle, ...]:
        """Lista todos os conteúdos para moderação administrativa."""
        return self._repository.list_admin_articles(status_filter=status_filter)

    def create_article(
        self,
        *,
        actor: AuthenticatedUser,
        slug: str,
        title: str,
        subtitle: str,
        category: ArticleCategory,
        tag: str,
        badge_tone: BadgeTone,
        icon_type: ArticleIconType,
        summary: str,
        body_paragraphs: list[str],
        key_recommendations: list[str],
        safety_alert: str | None,
        source_reference: str,
        technical_validation_note: str,
        publish_immediately: bool = False,
    ) -> EducationalArticle:
        """Cria novo conteúdo educativo validado (DRAFT por padrão ou PUBLISHED explícito)."""
        try:
            clean_slug = normalize_and_validate_slug(slug)
            clean_title = clean_required_text(title, field_name="title", min_len=5, max_len=180)
            clean_subtitle = clean_required_text(
                subtitle, field_name="subtitle", min_len=5, max_len=260
            )
            clean_tag = clean_required_text(tag, field_name="tag", min_len=2, max_len=60)
            clean_summary = clean_required_text(
                summary, field_name="summary", min_len=10, max_len=500
            )
            clean_paragraphs = validate_text_list(
                body_paragraphs,
                min_items=1,
                max_items=20,
                max_item_len=1500,
            )
            clean_recs = validate_text_list(
                key_recommendations,
                min_items=0,
                max_items=10,
                max_item_len=300,
            )
            clean_alert = clean_optional_text(safety_alert, max_len=400)
            clean_source = clean_required_text(
                source_reference, field_name="source_reference", min_len=4, max_len=240
            )
            clean_validation = clean_required_text(
                technical_validation_note,
                field_name="technical_validation_note",
                min_len=4,
                max_len=240,
            )
        except ValueError as exc:
            raise InvalidArticlePayloadError(
                (
                    "Verifique os campos obrigatórios, slug URL-safe, fonte verificável e "
                    "parágrafos do artigo."
                ),
                code="INVALID_EDUCATION_ARTICLE_PAYLOAD",
            ) from exc

        article_id = uuid4()
        initial_status = ArticleStatus.PUBLISHED if publish_immediately else ArticleStatus.DRAFT
        published_at = datetime.now(UTC) if publish_immediately else None
        event = EducationArticleSaved(
            article_id=article_id,
            slug=clean_slug,
            publication_status=initial_status.value,
            actor_user_id=actor.id,
        )
        return self._repository.create_article(
            article_id=article_id,
            slug=clean_slug,
            title=clean_title,
            subtitle=clean_subtitle,
            category=category,
            tag=clean_tag,
            badge_tone=badge_tone,
            icon_type=icon_type,
            summary=clean_summary,
            body_paragraphs=clean_paragraphs,
            key_recommendations=clean_recs,
            safety_alert=clean_alert,
            source_reference=clean_source,
            technical_validation_note=clean_validation,
            publication_status=initial_status,
            published_at=published_at,
            actor_user_id=actor.id,
            events=(event,),
        )

    def update_article(
        self,
        *,
        actor: AuthenticatedUser,
        article_id: UUID,
        title: str,
        subtitle: str,
        category: ArticleCategory,
        tag: str,
        badge_tone: BadgeTone,
        icon_type: ArticleIconType,
        summary: str,
        body_paragraphs: list[str],
        key_recommendations: list[str],
        safety_alert: str | None,
        source_reference: str,
        technical_validation_note: str,
    ) -> EducationalArticle:
        """Atualiza conteúdo e metadados de referência de um artigo existente."""
        existing = self._repository.get_admin_article_by_id(article_id)
        if existing is None:
            raise EducationalArticleNotFoundError(
                "Artigo educativo não encontrado.",
                code="EDUCATION_ARTICLE_NOT_FOUND",
            )

        try:
            clean_title = clean_required_text(title, field_name="title", min_len=5, max_len=180)
            clean_subtitle = clean_required_text(
                subtitle, field_name="subtitle", min_len=5, max_len=260
            )
            clean_tag = clean_required_text(tag, field_name="tag", min_len=2, max_len=60)
            clean_summary = clean_required_text(
                summary, field_name="summary", min_len=10, max_len=500
            )
            clean_paragraphs = validate_text_list(
                body_paragraphs,
                min_items=1,
                max_items=20,
                max_item_len=1500,
            )
            clean_recs = validate_text_list(
                key_recommendations,
                min_items=0,
                max_items=10,
                max_item_len=300,
            )
            clean_alert = clean_optional_text(safety_alert, max_len=400)
            clean_source = clean_required_text(
                source_reference, field_name="source_reference", min_len=4, max_len=240
            )
            clean_validation = clean_required_text(
                technical_validation_note,
                field_name="technical_validation_note",
                min_len=4,
                max_len=240,
            )
        except ValueError as exc:
            raise InvalidArticlePayloadError(
                "Verifique os campos obrigatórios, fonte verificável e parágrafos do artigo.",
                code="INVALID_EDUCATION_ARTICLE_PAYLOAD",
            ) from exc

        updated_at = datetime.now(UTC)
        event = EducationArticleSaved(
            article_id=article_id,
            slug=existing.slug,
            publication_status=existing.publication_status.value,
            actor_user_id=actor.id,
        )
        return self._repository.update_article(
            article_id=article_id,
            title=clean_title,
            subtitle=clean_subtitle,
            category=category,
            tag=clean_tag,
            badge_tone=badge_tone,
            icon_type=icon_type,
            summary=clean_summary,
            body_paragraphs=clean_paragraphs,
            key_recommendations=clean_recs,
            safety_alert=clean_alert,
            source_reference=clean_source,
            technical_validation_note=clean_validation,
            actor_user_id=actor.id,
            updated_at=updated_at,
            events=(event,),
        )

    def set_publication_status(
        self,
        *,
        actor: AuthenticatedUser,
        article_id: UUID,
        publication_status: ArticleStatus,
    ) -> EducationalArticle:
        """Altera publicação (DRAFT / PUBLISHED / ARCHIVED) com trilha administrativa."""
        existing = self._repository.get_admin_article_by_id(article_id)
        if existing is None:
            raise EducationalArticleNotFoundError(
                "Artigo educativo não encontrado.",
                code="EDUCATION_ARTICLE_NOT_FOUND",
            )

        now = datetime.now(UTC)
        published_at = (
            (existing.published_at or now)
            if publication_status == ArticleStatus.PUBLISHED
            else existing.published_at
        )
        event = EducationArticleSaved(
            article_id=article_id,
            slug=existing.slug,
            publication_status=publication_status.value,
            actor_user_id=actor.id,
        )
        return self._repository.update_publication_status(
            article_id=article_id,
            publication_status=publication_status,
            published_at=published_at,
            actor_user_id=actor.id,
            updated_at=now,
            events=(event,),
        )
