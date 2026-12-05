"""question hints: questions.hints, question_attempts.hints_used

Revision ID: e1f4b7c93a26
Revises: d9e7a3b61f05
Create Date: 2026-12-08 09:00:00

1. questions.hints — две подсказки перед эталоном («с чего зайти», «план ответа»);
   заполняются импортом контента из поля ``hints:`` YAML. До импорта — пустой список.
2. question_attempts.hints_used — сколько подсказок кандидат взял перед оценкой; старые
   записи получают 0.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'e1f4b7c93a26'
down_revision: Union[str, Sequence[str], None] = 'd9e7a3b61f05'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "questions",
        sa.Column("hints", postgresql.JSONB(astext_type=sa.Text()), server_default="[]",
                  nullable=False, comment="Подсказки перед эталоном: [с чего зайти, план ответа]"),
    )
    op.add_column(
        "question_attempts",
        sa.Column("hints_used", sa.SmallInteger(), server_default="0", nullable=False,
                  comment="Сколько подсказок взято перед этой оценкой (0..2)"),
    )
    op.create_check_constraint(
        "ck_question_attempts_hints_used", "question_attempts", "hints_used BETWEEN 0 AND 2"
    )


def downgrade() -> None:
    op.drop_constraint("ck_question_attempts_hints_used", "question_attempts", type_="check")
    op.drop_column("question_attempts", "hints_used")
    op.drop_column("questions", "hints")
