from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.modules.education.domain.entities import (
    ArticleCategory,
    ArticleIconType,
    ArticleStatus,
    BadgeTone,
    EducationalArticle,
)


class EducationalArticleResponse(BaseModel):
    """Representação pública ou administrativa de um artigo educativo."""

    id: UUID
    slug: str
    title: str
    subtitle: str
    category: ArticleCategory
    tag: str
    badge_tone: BadgeTone
    icon_type: ArticleIconType
    summary: str
    body_paragraphs: list[str]
    key_recommendations: list[str]
    safety_alert: str | None
    source_reference: str
    technical_validation_note: str
    publication_status: ArticleStatus
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_domain(cls, article: EducationalArticle) -> EducationalArticleResponse:
        return cls(
            id=article.id,
            slug=article.slug,
            title=article.title,
            subtitle=article.subtitle,
            category=article.category,
            tag=article.tag,
            badge_tone=article.badge_tone,
            icon_type=article.icon_type,
            summary=article.summary,
            body_paragraphs=list(article.body_paragraphs),
            key_recommendations=list(article.key_recommendations),
            safety_alert=article.safety_alert,
            source_reference=article.source_reference,
            technical_validation_note=article.technical_validation_note,
            publication_status=article.publication_status,
            published_at=article.published_at,
            created_at=article.created_at,
            updated_at=article.updated_at,
        )


class AdminCreateArticlePayload(BaseModel):
    """Payload administrativo para criação de conteúdo educativo."""

    slug: str = Field(min_length=3, max_length=120)
    title: str = Field(min_length=5, max_length=180)
    subtitle: str = Field(min_length=5, max_length=260)
    category: ArticleCategory
    tag: str = Field(min_length=2, max_length=60)
    badge_tone: BadgeTone = BadgeTone.ECO
    icon_type: ArticleIconType = ArticleIconType.ENVIRONMENT
    summary: str = Field(min_length=10, max_length=500)
    body_paragraphs: list[str] = Field(min_length=1, max_length=20)
    key_recommendations: list[str] = Field(default_factory=list, max_length=10)
    safety_alert: str | None = Field(default=None, max_length=400)
    source_reference: str = Field(min_length=4, max_length=240)
    technical_validation_note: str = Field(min_length=4, max_length=240)
    publish_immediately: bool = False


class AdminUpdateArticlePayload(BaseModel):
    """Payload administrativo para atualização de conteúdo educativo."""

    title: str = Field(min_length=5, max_length=180)
    subtitle: str = Field(min_length=5, max_length=260)
    category: ArticleCategory
    tag: str = Field(min_length=2, max_length=60)
    badge_tone: BadgeTone = BadgeTone.ECO
    icon_type: ArticleIconType = ArticleIconType.ENVIRONMENT
    summary: str = Field(min_length=10, max_length=500)
    body_paragraphs: list[str] = Field(min_length=1, max_length=20)
    key_recommendations: list[str] = Field(default_factory=list, max_length=10)
    safety_alert: str | None = Field(default=None, max_length=400)
    source_reference: str = Field(min_length=4, max_length=240)
    technical_validation_note: str = Field(min_length=4, max_length=240)


class AdminArticlePublicationPayload(BaseModel):
    """Transição explícita de status editorial pelo ADMIN."""

    publication_status: ArticleStatus
