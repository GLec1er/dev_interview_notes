"""reconcile baseline drift

Revision ID: a1f4c9d27b60
Revises: d9e2b6a35c18
Create Date: 2026-12-03 09:00:00

Приводит схему, собранную цепочкой миграций с нуля, к схеме моделей (и к проду, который
поднимался через create_all): индекс ``ix_questions_company_id`` и комментарий колонки
``questions.company_id``. Операции идемпотентны — на проде, где это уже есть, ничего не
меняется.
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'a1f4c9d27b60'
down_revision: Union[str, Sequence[str], None] = 'd9e2b6a35c18'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE INDEX IF NOT EXISTS ix_questions_company_id ON questions (company_id)")
    op.execute(
        "COMMENT ON COLUMN questions.company_id IS "
        "'ID компании, связанной с вопросом'"
    )


def downgrade() -> None:
    # Индекс и комментарий присутствуют на проде независимо от этой ревизии: не удаляем.
    pass
