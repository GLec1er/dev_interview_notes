"""mock_interviews: собеседование «как в компании на грейд»

Revision ID: f2b9d5e83c27
Revises: e1a8c4d72b16
Create Date: 2026-12-09 09:00:00

Новые таблицы, существующие данные не затрагиваются. mock_interviews — собеседование
по компании и грейду (лимиты времени, режим таймера), mock_interview_questions — план
и итог по каждому вопросу для отчёта и истории. Текст ответов не хранится.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f2b9d5e83c27"
down_revision: Union[str, Sequence[str], None] = "e1a8c4d72b16"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "mock_interviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "grade", sa.String(length=16), nullable=False, comment="junior | middle | senior"
        ),
        sa.Column(
            "timer_mode", sa.String(length=16), nullable=False, comment="off | soft | strict"
        ),
        sa.Column(
            "follow_ups", sa.Boolean(), nullable=False, comment="Уточняющие вопросы ИИ включены"
        ),
        sa.Column(
            "question_seconds",
            sa.Integer(),
            nullable=False,
            comment="Время на ответ на один вопрос",
        ),
        sa.Column(
            "total_seconds", sa.Integer(), nullable=False, comment="Время на всё собеседование"
        ),
        sa.Column(
            "extra_seconds",
            sa.Integer(),
            server_default="0",
            nullable=False,
            comment="Добавлено «Ещё 10 минут»",
        ),
        sa.Column(
            "started_at",
            sa.TIMESTAMP(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("finished_at", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_mock_interviews_user_company_started",
        "mock_interviews",
        ["user_id", "company_id", "started_at"],
    )
    op.create_table(
        "mock_interview_questions",
        sa.Column("interview_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column(
            "source",
            sa.String(length=16),
            nullable=False,
            comment="company — вопрос компании, bank — похожий из банка",
        ),
        sa.Column("review_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("score", sa.SmallInteger(), nullable=True, comment="0..10"),
        sa.Column(
            "self_mark", sa.String(length=16), nullable=True, comment="knew | partial | missed"
        ),
        sa.Column("answered", sa.Boolean(), nullable=False),
        sa.Column("revealed", sa.Boolean(), nullable=False),
        sa.Column("seconds_spent", sa.Integer(), nullable=False),
        sa.Column("overtime", sa.Boolean(), nullable=False),
        sa.Column(
            "gaps",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
            comment="Главные пробелы из оценки ИИ для отчёта",
        ),
        sa.ForeignKeyConstraint(["interview_id"], ["mock_interviews.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["question_id"], ["questions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["review_id"], ["ai_reviews.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("interview_id", "question_id"),
    )


def downgrade() -> None:
    op.drop_table("mock_interview_questions")
    op.drop_index("ix_mock_interviews_user_company_started", table_name="mock_interviews")
    op.drop_table("mock_interviews")
