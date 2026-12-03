from __future__ import annotations

import argparse
import getpass
import os
import sys

from app.core.config import get_settings
from app.core.database import create_db_engine, create_session_factory
from app.modules.auth.application.use_cases import AuthService
from app.modules.auth.domain.errors import AuthDomainError
from app.modules.auth.infrastructure.security import (
    Argon2PasswordHasher,
    JwtAndRefreshTokenService,
)
from app.shared.domain.auth import UserRole


def _read_password(args: argparse.Namespace) -> str:
    if args.password_stdin:
        return sys.stdin.readline().rstrip("\r\n")
    if args.password_env:
        value = os.getenv(args.password_env)
        if not value:
            raise ValueError(
                f"A variável de ambiente '{args.password_env}' está vazia ou não definida."
            )
        return value
    first = getpass.getpass("Senha para a conta administrativa: ")
    second = getpass.getpass("Confirme a senha: ")
    if first != second:
        raise ValueError("As senhas informadas não conferem.")
    return first


def main(argv: list[str] | None = None) -> int:
    """CLI explícita e idempotente para provisionar ADMIN ou POINT_MANAGER (nunca em runtime)."""
    parser = argparse.ArgumentParser(
        prog="python -m app.modules.auth.infrastructure.cli",
        description="Provisionamento administrativo seguro de contas privilegiadas do EcoCircuito.",
    )
    parser.add_argument("--email", required=True, help="E-mail da conta privilegiada.")
    parser.add_argument(
        "--role",
        choices=[UserRole.ADMIN.value, UserRole.POINT_MANAGER.value],
        default=UserRole.ADMIN.value,
        help="Papel atribuído (ADMIN ou POINT_MANAGER). Padrão: ADMIN.",
    )
    parser.add_argument("--display-name", default=None, help="Nome de exibição opcional.")
    parser.add_argument(
        "--inactive",
        action="store_true",
        help="Provisiona ou atualiza a conta como desativada (active=false).",
    )
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help="Permite redefinir explicitamente a senha caso a conta já exista (revoga sessões).",
    )
    parser.add_argument(
        "--password-stdin",
        action="store_true",
        help="Lê a senha com segurança a partir de stdin (sem expor em linha de comando).",
    )
    parser.add_argument(
        "--password-env",
        default=None,
        help="Nome da variável de ambiente temporária contendo a senha inicial.",
    )

    args = parser.parse_args(argv)
    settings = get_settings()
    engine = create_db_engine(settings.database_url)
    session_factory = create_session_factory(engine)

    try:
        password = _read_password(args)
        service = AuthService(
            session_factory=session_factory,
            settings=settings,
            password_hasher=Argon2PasswordHasher(),
            token_service=JwtAndRefreshTokenService(settings),
        )
        user, created = service.provision_privileged_account(
            email=args.email,
            password=password,
            role=UserRole(args.role),
            display_name=args.display_name,
            active=not args.inactive,
            allow_password_reset=bool(args.reset_password),
        )
        action_label = "criada" if created else "atualizada"
        print(
            f"Conta {action_label} com sucesso: id={user.id} role={user.role.value} "
            f"active={user.active}"
        )
        return 0
    except (AuthDomainError, ValueError) as exc:
        print(f"Erro no provisionamento administrativo: {exc}", file=sys.stderr)
        return 1
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
