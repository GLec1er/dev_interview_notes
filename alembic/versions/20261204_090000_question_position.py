"""questions.position: stable order of questions inside a category

Revision ID: f5a3c8d27b61
Revises: e4f2a7b91c53
Create Date: 2026-12-04 09:00:00

Колонка нужна для стабильного «следующий/предыдущий вопрос» (ключ (category_id, position, id)).

Данные: колонка добавляется с константным DEFAULT 0 (без перезаписи таблицы), затем каждому
существующему вопросу ставится позиция внутри его категории: сначала в порядке роадмапов
(min(order шага * 100000 + место в шаге) по всем роадмапам), остальные по created_at, id.
Строки не удаляются и другие колонки не меняются. Импортёр дальше выставляет позиции сам.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'f5a3c8d27b61'
down_revision: Union[str, Sequence[str], None] = 'e4f2a7b91c53'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

BACKFILL = """
WITH roadmap_rank AS (
    SELECT e.qid AS qid, min(ri."order" * 100000 + e.ord) AS rank
    FROM roadmap_items ri
    CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(ri.question_ids) = 'array' THEN ri.question_ids ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS e(qid, ord)
    GROUP BY e.qid
),
ranked AS (
    SELECT q.id,
           row_number() OVER (
               PARTITION BY q.category_id
               ORDER BY rr.rank NULLS LAST, q.created_at, q.id
           ) AS pos
    FROM questions q
    LEFT JOIN roadmap_rank rr ON rr.qid = q.id::text
)
UPDATE questions SET position = ranked.pos
FROM ranked WHERE questions.id = ranked.id
"""


def upgrade() -> None:
    op.add_column(
        "questions",
        sa.Column(
            "position", sa.Integer(), server_default="0", nullable=False,
            comment="Порядок вопроса внутри категории (стабильный «следующий вопрос»)",
        ),
    )
    op.execute(BACKFILL)
    op.create_index(
        "idx_questions_category_position", "questions", ["category_id", "position", "id"]
    )


def downgrade() -> None:
    op.drop_index("idx_questions_category_position", table_name="questions")
    op.drop_column("questions", "position")
