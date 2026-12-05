from __future__ import annotations

import json
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.modules.education.domain.entities import (
    ArticleCategory,
    ArticleIconType,
    ArticleStatus,
    BadgeTone,
    EducationalArticle,
)
from app.modules.education.domain.errors import (
    DuplicateArticleSlugError,
    EducationalArticleNotFoundError,
)
from app.modules.education.infrastructure.models import EducationalArticleModel
from app.shared.domain.events import DomainEvent


def _insert_education_outbox_events(
    session: Session,
    *,
    article_id: UUID,
    events: tuple[DomainEvent, ...],
) -> None:
    stmt = text(
        """
        INSERT INTO shared.outbox_events (
            id,
            event_type,
            aggregate_type,
            aggregate_id,
            payload_json,
            occurred_at
        ) VALUES (
            :id,
            :event_type,
            :aggregate_type,
            :aggregate_id,
            CAST(:payload_json AS jsonb),
            :occurred_at
        )
        """
    )
    for event in events:
        payload: dict[str, Any] = {}
        for field_name in event.__dataclass_fields__:
            val = getattr(event, field_name)
            payload[field_name] = str(val) if isinstance(val, (UUID, datetime)) else val
        session.execute(
            stmt,
            {
                "id": event.event_id,
                "event_type": event.event_type,
                "aggregate_type": "education_article",
                "aggregate_id": article_id,
                "payload_json": json.dumps(payload, ensure_ascii=False),
                "occurred_at": event.occurred_at,
            },
        )


class SqlAlchemyEducationRepository:
    """Repositório PostgreSQL do módulo education."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def list_published_articles(
        self,
        *,
        category: ArticleCategory | None,
        search_query: str | None,
    ) -> tuple[EducationalArticle, ...]:
        with self._session_factory() as session:
            stmt = select(EducationalArticleModel).where(
                EducationalArticleModel.publication_status == ArticleStatus.PUBLISHED.value
            )
            if category is not None:
                stmt = stmt.where(EducationalArticleModel.category == category.value)
            if search_query:
                pattern = f"%{search_query}%"
                stmt = stmt.where(
                    or_(
                        EducationalArticleModel.title.ilike(pattern),
                        EducationalArticleModel.subtitle.ilike(pattern),
                        EducationalArticleModel.summary.ilike(pattern),
                        EducationalArticleModel.tag.ilike(pattern),
                    )
                )
            stmt = stmt.order_by(
                EducationalArticleModel.published_at.desc().nullslast(),
                EducationalArticleModel.created_at.asc(),
            )
            rows = session.scalars(stmt).all()
            return tuple(row.to_domain() for row in rows)

    def get_published_article_by_slug_or_id(
        self, slug_or_id: str
    ) -> EducationalArticle | None:
        with self._session_factory() as session:
            try:
                parsed_uuid = UUID(slug_or_id)
            except ValueError:
                parsed_uuid = None

            stmt = select(EducationalArticleModel).where(
                EducationalArticleModel.publication_status == ArticleStatus.PUBLISHED.value
            )
            if parsed_uuid is not None:
                stmt = stmt.where(
                    or_(
                        EducationalArticleModel.id == parsed_uuid,
                        EducationalArticleModel.slug == slug_or_id,
                    )
                )
            else:
                stmt = stmt.where(EducationalArticleModel.slug == slug_or_id)

            model = session.scalar(stmt)
            return model.to_domain() if model is not None else None

    def list_admin_articles(
        self, *, status_filter: ArticleStatus | None
    ) -> tuple[EducationalArticle, ...]:
        with self._session_factory() as session:
            stmt = select(EducationalArticleModel)
            if status_filter is not None:
                stmt = stmt.where(
                    EducationalArticleModel.publication_status == status_filter.value
                )
            stmt = stmt.order_by(EducationalArticleModel.updated_at.desc())
            rows = session.scalars(stmt).all()
            return tuple(row.to_domain() for row in rows)

    def get_admin_article_by_id(self, article_id: UUID) -> EducationalArticle | None:
        with self._session_factory() as session:
            model = session.scalar(
                select(EducationalArticleModel).where(EducationalArticleModel.id == article_id)
            )
            return model.to_domain() if model is not None else None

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
    ) -> EducationalArticle:
        with self._session_factory() as session:
            try:
                with session.begin():
                    model = EducationalArticleModel(
                        id=article_id,
                        slug=slug,
                        title=title,
                        subtitle=subtitle,
                        category=category.value,
                        tag=tag,
                        badge_tone=badge_tone.value,
                        icon_type=icon_type.value,
                        summary=summary,
                        body_paragraphs=list(body_paragraphs),
                        key_recommendations=list(key_recommendations),
                        safety_alert=safety_alert,
                        source_reference=source_reference,
                        technical_validation_note=technical_validation_note,
                        publication_status=publication_status.value,
                        published_at=published_at,
                        reviewed_by=(
                        actor_user_id
                        if publication_status == ArticleStatus.PUBLISHED
                        else None
                    ),
                        created_by=actor_user_id,
                        updated_by=actor_user_id,
                    )
                    session.add(model)
                    session.flush()
                    _insert_education_outbox_events(
                        session,
                        article_id=article_id,
                        events=events,
                    )
                    session.refresh(model)
                    return model.to_domain()
            except IntegrityError as exc:
                raise DuplicateArticleSlugError(
                    f"Já existe um conteúdo educativo com o slug '{slug}'.",
                    code="DUPLICATE_EDUCATION_ARTICLE_SLUG",
                ) from exc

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
    ) -> EducationalArticle:
        with self._session_factory() as session:
            with session.begin():
                model = session.scalar(
                    select(EducationalArticleModel).where(EducationalArticleModel.id == article_id)
                )
                if model is None:
                    raise EducationalArticleNotFoundError(
                        "Artigo educativo não encontrado.",
                        code="EDUCATION_ARTICLE_NOT_FOUND",
                    )
                model.title = title
                model.subtitle = subtitle
                model.category = category.value
                model.tag = tag
                model.badge_tone = badge_tone.value
                model.icon_type = icon_type.value
                model.summary = summary
                model.body_paragraphs = list(body_paragraphs)
                model.key_recommendations = list(key_recommendations)
                model.safety_alert = safety_alert
                model.source_reference = source_reference
                model.technical_validation_note = technical_validation_note
                model.updated_by = actor_user_id
                model.updated_at = updated_at
                session.flush()
                _insert_education_outbox_events(
                    session,
                    article_id=article_id,
                    events=events,
                )
                session.refresh(model)
                return model.to_domain()

    def update_publication_status(
        self,
        *,
        article_id: UUID,
        publication_status: ArticleStatus,
        published_at: datetime | None,
        actor_user_id: UUID,
        updated_at: datetime,
        events: tuple[DomainEvent, ...],
    ) -> EducationalArticle:
        with self._session_factory() as session:
            with session.begin():
                model = session.scalar(
                    select(EducationalArticleModel).where(EducationalArticleModel.id == article_id)
                )
                if model is None:
                    raise EducationalArticleNotFoundError(
                        "Artigo educativo não encontrado.",
                        code="EDUCATION_ARTICLE_NOT_FOUND",
                    )
                model.publication_status = publication_status.value
                model.published_at = published_at
                model.reviewed_by = actor_user_id
                model.updated_by = actor_user_id
                model.updated_at = updated_at
                session.flush()
                _insert_education_outbox_events(
                    session,
                    article_id=article_id,
                    events=events,
                )
                session.refresh(model)
                return model.to_domain()
