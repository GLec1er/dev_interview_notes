"""notes and daily goal: question_notes, users.daily_goal

Revision ID: e1a4b7c92d36
Revises: d9e7a3b61f05
Create Date: 2026-12-08 09:00:00

1. Новая таблица question_notes — личные заметки пользователя к вопросам (одна на вопрос).
2. users.daily_goal — цель на день: сколько вопросов оценить; NULL — цели нет.
Серия дней считается по question_attempts и отдельного хранения не требует.
Downgrade удаляет таблицу и колонку вместе с заметками и целями.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'e1a4b7c92d36'
down_revision: Union[str, Sequence[str], None] = 'd9e7a3b61f05'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "question_notes",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False,
                  comment="Уникальный идентификатор записи"),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False,
                  comment="ID пользователя"),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=False,
                  comment="ID вопроса"),
        sa.Column("text", sa.Text(), nullable=False, comment="Текст заметки"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("now()"),
                  nullable=False, comment="Когда заметка изменена"),
        sa.ForeignKeyConstraint(["question_id"], ["questions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "question_id", name="uq_user_question_note"),
    )
    op.create_index("ix_question_notes_question_id", "question_notes", ["question_id"])
    op.add_column(
        "users",
        sa.Column("daily_goal", sa.SmallInteger(), nullable=True,
                  comment="Цель на день: сколько вопросов оценить (NULL — без цели)"),
    )


def downgrade() -> None:
    op.drop_column("users", "daily_goal")
    op.drop_index("ix_question_notes_question_id", table_name="question_notes")
    op.drop_table("question_notes")
