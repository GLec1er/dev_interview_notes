"""admin security: security_events, 2FA, last_seen, audit context, immutable journals

Revision ID: b7d3f1a9c2e4
Revises: f2b6d8e41a57
Create Date: 2026-12-10 09:00:00

Только добавления: новые nullable-колонки и таблица security_events, данные не меняются.

* users: totp_secret_encrypted / totp_enabled_at / totp_last_step (2FA), last_seen_at / last_seen_ip.
* admin_audit_log: ip, user_agent, request_id.
* feedback: read_at (входящие отзывы в админке).
* security_events: входы, блокировки, отказы в доступе, 2FA, отзыв сессий.
* Триггер journal_immutable: строки admin_audit_log и security_events нельзя менять и удалять.
  Разрешено только обнулить ссылку на пользователя (ON DELETE SET NULL при удалении аккаунта).
  TRUNCATE (очистка в тестах) построчные триггеры не вызывает.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "b7d3f1a9c2e4"
down_revision: str | Sequence[str] | None = "f2b6d8e41a57"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JOURNALS = {"admin_audit_log": "actor_id", "security_events": "user_id"}


def upgrade() -> None:
    op.add_column("users", sa.Column("totp_secret_encrypted", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("totp_enabled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("totp_last_step", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("last_seen_ip", sa.String(length=64), nullable=True))
    op.create_index("ix_users_last_seen_at", "users", ["last_seen_at"])

    op.add_column("admin_audit_log", sa.Column("ip", sa.String(length=64), nullable=True))
    op.add_column("admin_audit_log", sa.Column("user_agent", sa.String(length=300), nullable=True))
    op.add_column("admin_audit_log", sa.Column("request_id", sa.String(length=64), nullable=True))

    op.add_column(
        "feedback",
        sa.Column(
            "read_at",
            sa.TIMESTAMP(timezone=True),
            nullable=True,
            comment="Когда админ отметил прочитанным",
        ),
    )

    op.create_table(
        "security_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("event_type", sa.String(length=40), nullable=False),
        sa.Column(
            "severity", sa.String(length=10), nullable=False, comment="info | warning | critical"
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("ip", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=300), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("details", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_security_events_created_at", "security_events", ["created_at"])
    op.create_index("ix_security_events_user_id", "security_events", ["user_id"])
    op.create_index("ix_security_events_ip", "security_events", ["ip"])
    op.create_index(
        "ix_security_events_type_created", "security_events", ["event_type", "created_at"]
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION journal_immutable() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
            END IF;
            -- единственное разрешённое изменение: ссылка на пользователя -> NULL
            IF (to_jsonb(NEW) - TG_ARGV[0]) IS DISTINCT FROM (to_jsonb(OLD) - TG_ARGV[0])
               OR (to_jsonb(NEW) ->> TG_ARGV[0]) IS NOT NULL THEN
                RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    for table, user_column in JOURNALS.items():
        op.execute(
            f"CREATE TRIGGER {table}_immutable BEFORE UPDATE OR DELETE ON {table} "
            f"FOR EACH ROW EXECUTE FUNCTION journal_immutable('{user_column}')"
        )


def downgrade() -> None:
    for table in JOURNALS:
        op.execute(f"DROP TRIGGER IF EXISTS {table}_immutable ON {table}")
    op.execute("DROP FUNCTION IF EXISTS journal_immutable()")
    op.drop_index("ix_security_events_type_created", table_name="security_events")
    op.drop_index("ix_security_events_ip", table_name="security_events")
    op.drop_index("ix_security_events_user_id", table_name="security_events")
    op.drop_index("ix_security_events_created_at", table_name="security_events")
    op.drop_table("security_events")
    op.drop_column("feedback", "read_at")
    op.drop_column("admin_audit_log", "request_id")
    op.drop_column("admin_audit_log", "user_agent")
    op.drop_column("admin_audit_log", "ip")
    op.drop_index("ix_users_last_seen_at", table_name="users")
    op.drop_column("users", "last_seen_ip")
    op.drop_column("users", "last_seen_at")
    op.drop_column("users", "totp_last_step")
    op.drop_column("users", "totp_enabled_at")
    op.drop_column("users", "totp_secret_encrypted")
