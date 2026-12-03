"""ai_reviews table

Revision ID: b7c5e1f49d83
Revises: a6b4d9e38c72
Create Date: 2026-12-05 09:00:00

Новая таблица, существующие данные не затрагиваются. Журнал ИИ-проверок ответов
на собеседовании: суточный лимит на пользователя и учёт расходов. Текст ответа не хранится.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'b7c5e1f49d83'
down_revision: Union[str, Sequence[str], None] = 'a6b4d9e38c72'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "ai_reviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("model", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False,
                  comment="pending | completed | failed"),
        sa.Column("score", sa.SmallInteger(), nullable=True, comment="0..10"),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False),
        sa.Column("completion_tokens", sa.Integer(), nullable=False),
        sa.Column("cost_rub", sa.Numeric(precision=12, scale=6), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["question_id"], ["questions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_reviews_user_created", "ai_reviews", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_ai_reviews_user_created", table_name="ai_reviews")
    op.drop_table("ai_reviews")
