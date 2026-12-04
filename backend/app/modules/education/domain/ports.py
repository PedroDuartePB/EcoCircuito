from __future__ import annotations

from datetime import datetime
from typing import Protocol
from uuid import UUID

from app.shared.domain.events import DomainEvent

from .entities import (
    ArticleCategory,
    ArticleIconType,
    ArticleStatus,
    BadgeTone,
    EducationalArticle,
)


class EducationRepository(Protocol):
    """Contrato de persistência do módulo education."""

    def list_published_articles(
        self,
        *,
        category: ArticleCategory | None,
        search_query: str | None,
    ) -> tuple[EducationalArticle, ...]: ...

    def get_published_article_by_slug_or_id(
        self, slug_or_id: str
    ) -> EducationalArticle | None: ...

    def list_admin_articles(
        self, *, status_filter: ArticleStatus | None
    ) -> tuple[EducationalArticle, ...]: ...

    def get_admin_article_by_id(self, article_id: UUID) -> EducationalArticle | None: ...

    def create_article(
        self,
        *,
        article_id: UUID,
        slug: str,
        title: str,
        subtitle: str,
        category: ArticleCategory,
        tag: str,
        badge_tone: BadgeTone,
        icon_type: ArticleIconType,
        summary: str,
        body_paragraphs: tuple[str, ...],
        key_recommendations: tuple[str, ...],
        safety_alert: str | None,
        source_reference: str,
        technical_validation_note: str,
        publication_status: ArticleStatus,
        published_at: datetime | None,
        actor_user_id: UUID,
        events: tuple[DomainEvent, ...],
    ) -> EducationalArticle: ...

    def update_article(
        self,
        *,
        article_id: UUID,
        title: str,
        subtitle: str,
        category: ArticleCategory,
        tag: str,
        badge_tone: BadgeTone,
        icon_type: ArticleIconType,
        summary: str,
        body_paragraphs: tuple[str, ...],
        key_recommendations: tuple[str, ...],
        safety_alert: str | None,
        source_reference: str,
        technical_validation_note: str,
        actor_user_id: UUID,
        updated_at: datetime,
        events: tuple[DomainEvent, ...],
    ) -> EducationalArticle: ...

    def update_publication_status(
        self,
        *,
        article_id: UUID,
        publication_status: ArticleStatus,
        published_at: datetime | None,
        actor_user_id: UUID,
        updated_at: datetime,
        events: tuple[DomainEvent, ...],
    ) -> EducationalArticle: ...
