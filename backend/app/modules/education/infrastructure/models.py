from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import ENUM as PG_ENUM
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.modules.education.domain.entities import (
    ArticleCategory,
    ArticleIconType,
    ArticleStatus,
    BadgeTone,
    EducationalArticle,
)

ARTICLE_STATUS_ENUM = PG_ENUM(
    ArticleStatus.DRAFT.value,
    ArticleStatus.PUBLISHED.value,
    ArticleStatus.ARCHIVED.value,
    name="article_status",
    schema="education",
    create_type=False,
)

ARTICLE_CATEGORY_ENUM = PG_ENUM(
    ArticleCategory.MEIO_AMBIENTE.value,
    ArticleCategory.SAUDE_SEGURANCA.value,
    ArticleCategory.ECONOMIA_CIRCULAR.value,
    ArticleCategory.SEPARACAO_MATERIAIS.value,
    ArticleCategory.SEGURANCA_DADOS.value,
    name="article_category",
    schema="education",
    create_type=False,
)


class EducationalArticleModel(Base):
    """Artigo de educação ambiental persistido em education.articles."""

    __tablename__ = "articles"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_education_articles_slug"),
        Index(
            "ix_education_articles_status_category",
            "publication_status",
            "category",
            "published_at",
        ),
        {"schema": "education"},
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(260), nullable=False)
    category: Mapped[str] = mapped_column(ARTICLE_CATEGORY_ENUM, nullable=False)
    tag: Mapped[str] = mapped_column(String(60), nullable=False)
    badge_tone: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'eco'")
    )
    icon_type: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'environment'")
    )
    summary: Mapped[str] = mapped_column(String(500), nullable=False)
    body_paragraphs: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    key_recommendations: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    safety_alert: Mapped[str | None] = mapped_column(String(400), nullable=True)
    source_reference: Mapped[str] = mapped_column(String(240), nullable=False)
    technical_validation_note: Mapped[str] = mapped_column(String(240), nullable=False)
    publication_status: Mapped[str] = mapped_column(
        ARTICLE_STATUS_ENUM,
        nullable=False,
        server_default=text("'DRAFT'"),
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    created_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    updated_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def to_domain(self) -> EducationalArticle:
        return EducationalArticle(
            id=self.id,
            slug=self.slug,
            title=self.title,
            subtitle=self.subtitle,
            category=ArticleCategory(self.category),
            tag=self.tag,
            badge_tone=BadgeTone(self.badge_tone),
            icon_type=ArticleIconType(self.icon_type),
            summary=self.summary,
            body_paragraphs=tuple(str(p) for p in (self.body_paragraphs or [])),
            key_recommendations=tuple(str(r) for r in (self.key_recommendations or [])),
            safety_alert=self.safety_alert,
            source_reference=self.source_reference,
            technical_validation_note=self.technical_validation_note,
            publication_status=ArticleStatus(self.publication_status),
            published_at=self.published_at,
            reviewed_by=self.reviewed_by,
            created_by=self.created_by,
            updated_by=self.updated_by,
            created_at=self.created_at,
            updated_at=self.updated_at,
        )
