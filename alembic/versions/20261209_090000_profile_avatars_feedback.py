"""profile: user_avatars, feedback.rating and feedback.page

Revision ID: f2b6d8e41a57
Revises: e4a1c7d92b16
Create Date: 2026-12-09 09:00:00

1. Новая таблица user_avatars — загруженное фото профиля (байты, тип), одна строка на пользователя.
   users.avatar_url указывает на /users/{id}/avatar?v=..., когда фото загружено.
2. feedback.rating — оценка сервиса 1..5 (необязательно), feedback.page — откуда отправлен отзыв.
Downgrade удаляет таблицу вместе с фото и обе колонки.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'f2b6d8e41a57'
down_revision: Union[str, Sequence[str], None] = 'e4a1c7d92b16'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "user_avatars",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("content_type", sa.String(length=20), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("now()"),
                  nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.add_column(
        "feedback",
        sa.Column("rating", sa.SmallInteger(), nullable=True,
                  comment="Оценка сервиса 1..5; NULL — не поставлена"),
    )
    op.add_column(
        "feedback",
        sa.Column("page", sa.String(length=300), nullable=True,
                  comment="Страница, с которой отправлен отзыв"),
    )


def downgrade() -> None:
    op.drop_column("feedback", "page")
    op.drop_column("feedback", "rating")
    op.drop_table("user_avatars")
