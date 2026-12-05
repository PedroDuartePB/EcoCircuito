from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy.engine import make_url

EXPECTED_TEST_DATABASE = "ecocircuito_test"
EXPECTED_TEST_DRIVER = "postgresql+psycopg"
ALLOWED_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def mask_database_url(raw_url: str) -> str:
    """Renderiza a URL mascarando a senha para uso seguro em logs e erros."""
    try:
        return make_url(raw_url).render_as_string(hide_password=True)
    except Exception:
        return "<URL inválida>"


def validate_test_database_url(raw_url: str) -> str:
    """Valida que a URL de teste aponta exclusivamente para o banco local ecocircuito_test."""
    if not raw_url or not raw_url.strip():
        raise ValueError("TEST_DATABASE_URL não está definida.")

    parsed = make_url(raw_url.strip())
    masked = parsed.render_as_string(hide_password=True)

    if parsed.drivername != EXPECTED_TEST_DRIVER:
        raise ValueError(
            f"Driver inválido em TEST_DATABASE_URL ({masked}): "
            f"esperado '{EXPECTED_TEST_DRIVER}'."
        )

    if parsed.database != EXPECTED_TEST_DATABASE:
        raise ValueError(
            f"Banco de testes inválido em TEST_DATABASE_URL ({masked}): "
            f"esperado exclusivamente '{EXPECTED_TEST_DATABASE}'."
        )

    if not parsed.host or parsed.host not in ALLOWED_LOCAL_HOSTS:
        raise ValueError(
            f"Host inválido em TEST_DATABASE_URL ({masked}): "
            "use host local ('localhost' ou '127.0.0.1')."
        )

    return raw_url.strip()


def _read_test_url_from_dotenv(env_file: Path) -> str | None:
    if not env_file.is_file():
        return None
    for line in env_file.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        if key.strip() == "TEST_DATABASE_URL":
            return value.strip().strip('"').strip("'")
    return None


def resolve_test_database_url(explicit_url: str | None = None) -> str:
    """Obtém e valida TEST_DATABASE_URL a partir do ambiente ou do .env da raiz."""
    raw_url = explicit_url or os.getenv("TEST_DATABASE_URL")
    if not raw_url:
        repo_root = Path(__file__).resolve().parents[2]
        raw_url = _read_test_url_from_dotenv(repo_root / ".env")
    if not raw_url:
        raise ValueError(
            "TEST_DATABASE_URL deve estar definida no ambiente ou no arquivo .env da raiz."
        )
    return validate_test_database_url(raw_url)
