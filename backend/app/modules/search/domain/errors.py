from __future__ import annotations


class SearchDomainError(Exception):
    """Base de erros de domínio do módulo de busca e sugestões públicas."""

    def __init__(self, message: str, *, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class InvalidSearchParametersError(SearchDomainError):
    def __init__(self, message: str) -> None:
        super().__init__(message, code="INVALID_SEARCH_PARAMETERS")


class SearchPointNotFoundError(SearchDomainError):
    def __init__(self, message: str = "Ponto de coleta não encontrado.") -> None:
        super().__init__(message, code="POINT_NOT_FOUND")


class InvalidSuggestionError(SearchDomainError):
    def __init__(self, message: str) -> None:
        super().__init__(message, code="INVALID_SUGGESTION")


class DuplicateSuggestionError(SearchDomainError):
    def __init__(self, message: str) -> None:
        super().__init__(message, code="SUGGESTION_DUPLICATE_PENDING")


class SuggestionNotFoundError(SearchDomainError):
    def __init__(self, message: str = "Sugestão de ponto não encontrada.") -> None:
        super().__init__(message, code="SUGGESTION_NOT_FOUND")


class SuggestionAlreadyDecidedError(SearchDomainError):
    def __init__(self, message: str = "Esta sugestão já foi analisada anteriormente.") -> None:
        super().__init__(message, code="SUGGESTION_ALREADY_DECIDED")
