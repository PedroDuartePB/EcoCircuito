from __future__ import annotations


class EducationDomainError(Exception):
    """Exceção base para erros de negócio do módulo education."""

    def __init__(self, message: str, *, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class InvalidArticlePayloadError(EducationDomainError):
    """Payload editorial inválido ou incompleto."""


class EducationalArticleNotFoundError(EducationDomainError):
    """Artigo não encontrado ou indisponível ao público."""


class DuplicateArticleSlugError(EducationDomainError):
    """Já existe um conteúdo educativo com este slug."""
