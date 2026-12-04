from __future__ import annotations


class RegistryDomainError(Exception):
    """Exceção base para violações de regra de negócio do módulo registry."""

    def __init__(self, message: str, *, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class InvalidDisposalSubmissionError(RegistryDomainError):
    """Dados inválidos ou incompatíveis na submissão de descarte."""


class PointNotEligibleForDisposalError(RegistryDomainError):
    """Ponto de coleta inexistente ou não verificado para recebimento."""


class MaterialNotAcceptedByPointError(RegistryDomainError):
    """Material selecionado não faz parte dos materiais aceitos pelo ponto."""


class InvalidProtocolFormatError(RegistryDomainError):
    """Formato de código de protocolo inválido na consulta ou validação."""


class DisposalRecordNotFoundError(RegistryDomainError):
    """Registro de descarte não encontrado ou inacessível para o ator."""


class DisposalIdempotencyConflictError(RegistryDomainError):
    """Chave Idempotency-Key reutilizada com parâmetros diferentes."""


class DisposalStatusTransitionError(RegistryDomainError):
    """Transição de estado não permitida para o registro de descarte."""


class DisposalValidationPermissionError(RegistryDomainError):
    """Gestor sem vínculo com o ponto ou impedido de validar auto-submissão."""


class DisposalClaimDeniedError(RegistryDomainError):
    """Credencial de reivindicação inválida, expirada, consumida ou registro inelegível."""


class ScoringRuleValidationError(RegistryDomainError):
    """Parâmetros inválidos na configuração de pontuação pelo ADMIN."""


class InsufficientPointsBalanceError(RegistryDomainError):
    """Estorno impedido por resultar em saldo de pontos indevidamente negativo."""


class DailyQuotaExceededError(RegistryDomainError):
    """Cota diária de criação de protocolos atingida para conta ou sessão anônima."""
