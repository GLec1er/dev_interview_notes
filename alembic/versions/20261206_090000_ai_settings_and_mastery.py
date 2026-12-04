"""ai_settings table, question_completions.level

Revision ID: c8d6f2a50e94
Revises: b7c5e1f49d83
Create Date: 2026-12-06 09:00:00

1. Новая таблица ai_settings (одна строка): настройки ИИ-проверки из админки, ключ
   провайдера зашифрован. Пока строки нет, действуют AI_* из окружения.
2. question_completions.level: степень знания вопроса (passed | partial | failed).
   Все существующие отметки «выполнено» становятся passed (server_default), так что
   прогресс пользователей не меняется. Downgrade удаляет partial/failed и колонку:
   «выполненными» остаются только passed, как и было до миграции.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'c8d6f2a50e94'
down_revision: Union[str, Sequence[str], None] = 'b7c5e1f49d83'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_settings",
        sa.Column("id", sa.SmallInteger(), autoincrement=False, nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("api_key_encrypted", sa.Text(), nullable=True),
        sa.Column("api_key_hint", sa.String(length=16), nullable=True,
                  comment="Последние символы ключа для отображения"),
        sa.Column("model", sa.String(length=80), nullable=True),
        sa.Column("daily_limit_per_user", sa.Integer(), nullable=True),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.CheckConstraint("id = 1", name="ck_ai_settings_single_row"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.add_column(
        "question_completions",
        sa.Column("level", sa.String(length=16), server_default="passed", nullable=False,
                  comment="passed | partial | failed"),
    )
    op.create_check_constraint(
        "ck_question_completions_level",
        "question_completions",
        "level IN ('passed', 'partial', 'failed')",
    )


def downgrade() -> None:
    op.execute("DELETE FROM question_completions WHERE level <> 'passed'")
    op.drop_constraint("ck_question_completions_level", "question_completions", type_="check")
    op.drop_column("question_completions", "level")
    op.drop_table("ai_settings")
