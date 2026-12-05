from __future__ import annotations

import os
from logging.config import fileConfig
from typing import Any

from sqlalchemy import engine_from_config, pool

from alembic import context
from app.core.database import Base
from app.modules.auth.infrastructure import models as _auth_models  # noqa: F401
from app.modules.capacity.infrastructure import models as _capacity_models  # noqa: F401
from app.modules.search.infrastructure import models as _search_models  # noqa: F401

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)


def build_migration_connect_args(url: str) -> dict[str, Any]:
    """Define timeouts obrigatórios para evitar travamento em conexão ou locks."""
    connect_args: dict[str, Any] = {"connect_timeout": 5}
    if url.startswith("postgresql"):
        connect_args["options"] = "-c lock_timeout=10000 -c statement_timeout=30000"
    return connect_args


def get_migration_url() -> str:
    """Resolve a URL privilegiada de migração sem usar segredos hardcoded."""
    url = os.getenv("MIGRATION_DATABASE_URL") or os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError(
            "MIGRATION_DATABASE_URL ou DATABASE_URL deve estar definida para rodar migrações."
        )
    return url


target_metadata = Base.metadata


def run_migrations_offline() -> None:
    url = get_migration_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        include_schemas=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    url = get_migration_url()
    configuration = config.get_section(config.config_ini_section) or {}
    configuration["sqlalchemy.url"] = url

    connectable = engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
        connect_args=build_migration_connect_args(url),
    )

    try:
        with connectable.connect() as connection:
            context.configure(
                connection=connection,
                target_metadata=target_metadata,
                include_schemas=True,
            )

            with context.begin_transaction():
                context.run_migrations()
    finally:
        connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

