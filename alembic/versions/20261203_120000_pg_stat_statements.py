"""pg_stat_statements extension (best effort)

Revision ID: e4f2a7b91c53
Revises: d3e8f1a64c27
Create Date: 2026-12-03 12:00:00

Расширение нужно для baseline производительности (T1.12). Если сервер его не поддерживает
или у пользователя нет прав, миграция не падает — статистики просто не будет.
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'e4f2a7b91c53'
down_revision: Union[str, Sequence[str], None] = 'd3e8f1a64c27'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS pg_stat_statements; "
        "EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'pg_stat_statements unavailable: %', SQLERRM; END $$"
    )


def downgrade() -> None:
    # расширение могло существовать до этой ревизии: не удаляем
    pass
