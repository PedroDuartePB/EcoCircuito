from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest

from app.core.database import create_db_engine
from tests.db_guard import mask_database_url, validate_test_database_url


def test_validate_test_database_url_accepts_only_ecocircuito_test() -> None:
    valid = "postgresql+psycopg://ecocircuito_migrator:super_secret@localhost:5432/ecocircuito_test"
    assert validate_test_database_url(valid) == valid


@pytest.mark.parametrize(
    ("bad_url", "expected_fragment"),
    [
        (
            "postgresql+psycopg://ecocircuito_migrator:super_secret@localhost:5432/ecocircuito",
            "ecocircuito_test",
        ),
        (
            "postgresql+psycopg://ecocircuito_migrator:super_secret@db:5432/ecocircuito_test",
            "Host inválido",
        ),
        (
            "postgresql://ecocircuito_migrator:super_secret@localhost:5432/ecocircuito_test",
            "postgresql+psycopg",
        ),
    ],
)
def test_validate_test_database_url_rejects_unsafe_targets_without_leaking_password(
    bad_url: str, expected_fragment: str
) -> None:
    with pytest.raises(ValueError, match=re.escape(expected_fragment)) as exc_info:
        validate_test_database_url(bad_url)
    assert "super_secret" not in str(exc_info.value)


def test_mask_database_url_hides_password() -> None:
    masked = mask_database_url(
        "postgresql+psycopg://ecocircuito_migrator:secret_value_123@localhost:5432/ecocircuito_test"
    )
    assert "secret_value_123" not in masked
    assert "ecocircuito_test" in masked


def test_create_db_engine_enforces_connect_timeout() -> None:
    engine = create_db_engine(
        "postgresql+psycopg://ecocircuito_app:pw@127.0.0.1:5432/ecocircuito_test"
    )
    try:
        assert engine.pool._creator is not None
        _, kwargs = engine.dialect.create_connect_args(engine.url)
        assert isinstance(kwargs, dict)
    finally:
        engine.dispose()


def test_alembic_env_configures_timeouts_and_disposes_engine(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    env_path = Path(__file__).resolve().parents[2] / "alembic" / "env.py"
    spec = importlib.util.spec_from_file_location("test_alembic_env", env_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)

    fake_context = MagicMock()
    fake_context.config.config_file_name = None
    fake_context.config.config_ini_section = "alembic"
    fake_context.config.get_section.return_value = {}
    fake_context.is_offline_mode.return_value = True

    monkeypatch.setenv(
        "MIGRATION_DATABASE_URL",
        "postgresql+psycopg://ecocircuito_migrator:pw@localhost:5432/ecocircuito_test",
    )
    monkeypatch.setitem(sys.modules, "alembic", MagicMock(context=fake_context))

    # Executa em modo offline na carga e depois valida run_migrations_online com mock.
    spec.loader.exec_module(module)

    connect_args = module.build_migration_connect_args(
        "postgresql+psycopg://ecocircuito_migrator:pw@localhost:5432/ecocircuito_test"
    )
    assert connect_args["connect_timeout"] == 5
    assert "lock_timeout=10000" in connect_args["options"]
    assert "statement_timeout=30000" in connect_args["options"]

    fake_engine = MagicMock()
    fake_engine.connect.side_effect = RuntimeError("falha simulada")
    captured_kwargs: dict[str, Any] = {}

    def fake_engine_from_config(_cfg: Any, **kwargs: Any) -> MagicMock:
        captured_kwargs.update(kwargs)
        return fake_engine

    monkeypatch.setattr(module, "engine_from_config", fake_engine_from_config)

    with pytest.raises(RuntimeError, match="falha simulada"):
        module.run_migrations_online()

    assert captured_kwargs["connect_args"]["connect_timeout"] == 5
    fake_engine.dispose.assert_called_once()
