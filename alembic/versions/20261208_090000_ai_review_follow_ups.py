"""ai_reviews: уточняющие вопросы (parent_id, kind, follow_up, hints)

Revision ID: e1a8c4d72b16
Revises: e1f4b7c93a26
Create Date: 2026-12-08 09:00:00

Уточняющие вопросы интервьюера после ИИ-проверки. Ответ на уточнение — дочерняя строка
проверки (parent_id, kind=follow_up), суточный лимит считает только kind=answer.
follow_up — текст вопроса, который ИИ задал следующим: по нему сервер проверяет ответ
на уточнение, клиент его не присылает. Существующие строки получают kind=answer.
hints — сколько подсказок взято до ответа: итог с уточнениями не выше потолка за них.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e1a8c4d72b16"
down_revision: Union[str, Sequence[str], None] = "e1f4b7c93a26"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "ai_reviews", sa.Column("parent_id", postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.add_column(
        "ai_reviews",
        sa.Column(
            "kind",
            sa.String(length=16),
            server_default="answer",
            nullable=False,
            comment="answer | follow_up",
        ),
    )
    op.add_column(
        "ai_reviews",
        sa.Column(
            "follow_up",
            sa.Text(),
            nullable=True,
            comment="Уточняющий вопрос, который ИИ задал после этой проверки",
        ),
    )
    op.add_column(
        "ai_reviews",
        sa.Column(
            "hints",
            sa.SmallInteger(),
            server_default="0",
            nullable=False,
            comment="Сколько подсказок взято до ответа: потолок балла 10 / 8 / 6",
        ),
    )
    op.create_foreign_key(
        "ai_reviews_parent_id_fkey",
        "ai_reviews",
        "ai_reviews",
        ["parent_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index("ix_ai_reviews_parent_id", "ai_reviews", ["parent_id"])
    op.alter_column(
        "ai_reviews",
        "status",
        existing_type=sa.String(length=16),
        existing_nullable=False,
        comment="pending | completed | failed | skipped",
        existing_comment="pending | completed | failed",
    )


def downgrade() -> None:
    op.execute("DELETE FROM ai_reviews WHERE kind <> 'answer'")
    op.alter_column(
        "ai_reviews",
        "status",
        existing_type=sa.String(length=16),
        existing_nullable=False,
        comment="pending | completed | failed",
        existing_comment="pending | completed | failed | skipped",
    )
    op.drop_index("ix_ai_reviews_parent_id", table_name="ai_reviews")
    op.drop_constraint("ai_reviews_parent_id_fkey", "ai_reviews", type_="foreignkey")
    op.drop_column("ai_reviews", "hints")
    op.drop_column("ai_reviews", "follow_up")
    op.drop_column("ai_reviews", "kind")
    op.drop_column("ai_reviews", "parent_id")
