from __future__ import annotations


class AuthDomainError(Exception):
    """Exceção base de domínio do módulo de autenticação."""

    code: str = "AUTH_ERROR"

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code


class InvalidEmailError(AuthDomainError):
    code = "INVALID_EMAIL"


class WeakPasswordError(AuthDomainError):
    code = "WEAK_PASSWORD"


class ConsentRequiredError(AuthDomainError):
    code = "CONSENT_REQUIRED"


class DuplicateEmailError(AuthDomainError):
    code = "EMAIL_ALREADY_REGISTERED"


class InvalidCredentialsError(AuthDomainError):
    code = "INVALID_CREDENTIALS"


class AccountDisabledError(AuthDomainError):
    code = "ACCOUNT_DISABLED"


class InvalidTokenError(AuthDomainError):
    code = "INVALID_TOKEN"


class TokenReuseDetectedError(AuthDomainError):
    code = "TOKEN_REUSE_DETECTED"


class ForbiddenRoleError(AuthDomainError):
    code = "FORBIDDEN"


class AccountDeletionNotAllowedError(AuthDomainError):
    code = "ACCOUNT_DELETION_NOT_ALLOWED"
