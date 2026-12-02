"""role as single source of admin rights, created_by instead of user_id, admin_audit_log

Revision ID: c7a91e3b5d02
Revises: a1f4c9d27b60
Create Date: 2026-12-03 10:00:00

Expand-фаза (T1.6):
* users.role становится единственным источником прав: все is_admin=true получают role=ADMIN,
  колонка is_admin остаётся (синхронизируется приложением) и будет удалена следующей
  ревизией после того, как эта версия поработает на проде;
* questions.user_id / answers.user_id -> created_by, FK ON DELETE SET NULL (раньше CASCADE:
  удаление пользователя стирало его вопросы и ответы);
* таблица admin_audit_log.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'c7a91e3b5d02'
down_revision: Union[str, Sequence[str], None] = 'a1f4c9d27b60'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _fk_name(bind, table: str, column: str) -> str | None:
    for fk in sa.inspect(bind).get_foreign_keys(table):
        if fk["constrained_columns"] == [column]:
            return fk["name"]
    return None


def upgrade() -> None:
    bind = op.get_bind()

    op.execute("UPDATE users SET role = 'ADMIN' WHERE is_admin AND role <> 'ADMIN'")
    op.execute("UPDATE users SET is_admin = (role = 'ADMIN')")

    for table in ("questions", "answers"):
        old_fk = _fk_name(bind, table, "user_id")
        if old_fk:
            op.drop_constraint(old_fk, table, type_="foreignkey")
        op.alter_column(table, "user_id", new_column_name="created_by")
        op.execute(f"ALTER INDEX IF EXISTS ix_{table}_user_id RENAME TO ix_{table}_created_by")
        op.create_foreign_key(
            f"{table}_created_by_fkey", table, "users", ["created_by"], ["id"], ondelete="SET NULL"
        )
        op.alter_column(
            table,
            "created_by",
            existing_type=postgresql.UUID(as_uuid=True),
            comment="Кто создал запись (только для аудита; права на неё не даёт)",
            existing_nullable=True,
        )

    op.create_table(
        "admin_audit_log",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("actor_id", sa.UUID(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("action", sa.String(length=120), nullable=False),
        sa.Column("entity", sa.String(length=50), nullable=False),
        sa.Column("entity_id", sa.String(length=64), nullable=True),
        sa.Column("diff", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_admin_audit_log_created_at", "admin_audit_log", ["created_at"])
    op.create_index("ix_admin_audit_log_actor_id", "admin_audit_log", ["actor_id"])
    op.create_index("ix_admin_audit_log_entity", "admin_audit_log", ["entity"])


def downgrade() -> None:
    op.drop_table("admin_audit_log")
    bind = op.get_bind()
    for table in ("answers", "questions"):
        op.drop_constraint(f"{table}_created_by_fkey", table, type_="foreignkey")
        op.execute(f"ALTER INDEX IF EXISTS ix_{table}_created_by RENAME TO ix_{table}_user_id")
        op.alter_column(table, "created_by", new_column_name="user_id")
        op.create_foreign_key(
            f"{table}_user_id_fkey", table, "users", ["user_id"], ["id"], ondelete="CASCADE"
        )
    del bind
