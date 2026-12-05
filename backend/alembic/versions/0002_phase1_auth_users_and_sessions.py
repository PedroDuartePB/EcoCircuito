"""Fase 1: cria enum auth.user_role, auth.users e auth.auth_sessions.

Revision ID: 0002_phase1_auth_users_sessions
Revises: 0001_phase0_postgis_schemas
Create Date: 2026-12-02
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0002_phase1_auth_users_sessions"
down_revision: str | Sequence[str] | None = "0001_phase0_postgis_schemas"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

USER_ROLE_ENUM = postgresql.ENUM(
    "CITIZEN",
    "POINT_MANAGER",
    "ADMIN",
    name="user_role",
    schema="auth",
    create_type=False,
)


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1
                    FROM pg_type t
                    JOIN pg_namespace n ON n.oid = t.typnamespace
                    WHERE t.typname = 'user_role' AND n.nspname = 'auth'
                ) THEN
                    CREATE TYPE auth.user_role AS ENUM ('CITIZEN', 'POINT_MANAGER', 'ADMIN');
                END IF;
            END
            $$;
            """
        )
    )

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=True),
        sa.Column("role", USER_ROLE_ENUM, nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("consent_privacy_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "email = lower(btrim(email)) AND length(email) > 3",
            name="email_normalized",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        schema="auth",
    )

    op.create_index(
        "uq_auth_users_email_active_lower",
        "users",
        [sa.text("lower(email)")],
        unique=True,
        schema="auth",
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "ix_auth_users_role_active",
        "users",
        ["role", "active"],
        unique=False,
        schema="auth",
    )

    op.create_table(
        "auth_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("refresh_hash", sa.String(length=64), nullable=False),
        sa.Column("refresh_family_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["auth.users.id"],
            name="fk_auth_sessions_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_auth_sessions"),
        sa.UniqueConstraint("refresh_hash", name="uq_auth_sessions_refresh_hash"),
        schema="auth",
    )

    op.create_index(
        "ix_auth_sessions_user_id",
        "auth_sessions",
        ["user_id"],
        unique=False,
        schema="auth",
    )
    op.create_index(
        "ix_auth_sessions_family_id",
        "auth_sessions",
        ["refresh_family_id"],
        unique=False,
        schema="auth",
    )
    op.create_index(
        "ix_auth_sessions_expires_at",
        "auth_sessions",
        ["expires_at"],
        unique=False,
        schema="auth",
    )

    op.execute(
        sa.text(
            """
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'ecocircuito_app') THEN
                    GRANT USAGE ON TYPE auth.user_role TO ecocircuito_app;
                    GRANT SELECT, INSERT, UPDATE, DELETE
                        ON TABLE auth.users, auth.auth_sessions
                        TO ecocircuito_app;
                END IF;
            END
            $$;
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_auth_sessions_expires_at", table_name="auth_sessions", schema="auth")
    op.drop_index("ix_auth_sessions_family_id", table_name="auth_sessions", schema="auth")
    op.drop_index("ix_auth_sessions_user_id", table_name="auth_sessions", schema="auth")
    op.drop_table("auth_sessions", schema="auth")

    op.drop_index("ix_auth_users_role_active", table_name="users", schema="auth")
    op.drop_index(
        "uq_auth_users_email_active_lower",
        table_name="users",
        schema="auth",
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.drop_table("users", schema="auth")

    op.execute(sa.text("DROP TYPE IF EXISTS auth.user_role"))
