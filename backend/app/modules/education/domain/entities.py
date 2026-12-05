from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from app.shared.domain.events import DomainEvent

SLUG_REGEX = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class ArticleCategory(StrEnum):
    """Categorias temáticas de educação ambiental baseadas no backlog EcoCircuito."""

    MEIO_AMBIENTE = "MEIO_AMBIENTE"
    SAUDE_SEGURANCA = "SAUDE_SEGURANCA"
    ECONOMIA_CIRCULAR = "ECONOMIA_CIRCULAR"
    SEPARACAO_MATERIAIS = "SEPARACAO_MATERIAIS"
    SEGURANCA_DADOS = "SEGURANCA_DADOS"


class ArticleStatus(StrEnum):
    """Ciclo editorial para curadoria administrativa antes da publicação pública."""

    DRAFT = "DRAFT"
    PUBLISHED = "PUBLISHED"
    ARCHIVED = "ARCHIVED"


class BadgeTone(StrEnum):
    """Tom visual semântico para classificação de artigos."""

    ECO = "eco"
    AMBER = "amber"
    TEAL = "teal"
    ALERT = "alert"


class ArticleIconType(StrEnum):
    """Tipo iconográfico neutro associado ao artigo."""

    ENVIRONMENT = "environment"
    SAFETY = "safety"
    CIRCULAR = "circular"
    SEPARATION = "separation"
    PRIVACY = "privacy"


@dataclass(frozen=True, slots=True)
class EducationalArticle:
    """Artigo educativo estruturado persistido em education.articles."""

    id: UUID
    slug: str
    title: str
    subtitle: str
    category: ArticleCategory
    tag: str
    badge_tone: BadgeTone
    icon_type: ArticleIconType
    summary: str
    body_paragraphs: tuple[str, ...]
    key_recommendations: tuple[str, ...]
    safety_alert: str | None
    source_reference: str
    technical_validation_note: str
    publication_status: ArticleStatus
    published_at: datetime | None
    reviewed_by: UUID | None
    created_by: UUID | None
    updated_by: UUID | None
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, kw_only=True)
class EducationArticleSaved(DomainEvent):
    """Evento emitido quando um conteúdo educativo é criado ou atualizado pelo ADMIN."""

    article_id: UUID
    slug: str
    publication_status: str
    actor_user_id: UUID


def normalize_and_validate_slug(raw_slug: str) -> str:
    """Normaliza e valida slug URL-safe único."""
    cleaned = raw_slug.strip().lower()
    if len(cleaned) < 3 or len(cleaned) > 120 or not SLUG_REGEX.match(cleaned):
        raise ValueError("INVALID_SLUG")
    return cleaned


def clean_required_text(raw_text: str, *, field_name: str, min_len: int, max_len: int) -> str:
    """Sanitiza string obrigatória preservando legibilidade editorial."""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", raw_text).strip()
    if len(cleaned) < min_len or len(cleaned) > max_len:
        raise ValueError(f"INVALID_{field_name.upper()}")
    return cleaned


def clean_optional_text(raw_text: str | None, *, max_len: int) -> str | None:
    """Sanitiza string opcional, retornando None quando vazia."""
    if raw_text is None:
        return None
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", raw_text).strip()
    if not cleaned:
        return None
    if len(cleaned) > max_len:
        raise ValueError("TEXT_TOO_LONG")
    return cleaned


def validate_text_list(
    items: list[str] | tuple[str, ...],
    *,
    min_items: int,
    max_items: int,
    max_item_len: int,
) -> tuple[str, ...]:
    """Valida lista de parágrafos ou recomendações com limites seguros."""
    cleaned_items: list[str] = []
    for item in items:
        cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", item).strip()
        if cleaned:
            if len(cleaned) > max_item_len:
                raise ValueError("ITEM_TOO_LONG")
            cleaned_items.append(cleaned)
    if len(cleaned_items) < min_items or len(cleaned_items) > max_items:
        raise ValueError("INVALID_ITEM_COUNT")
    return tuple(cleaned_items)
