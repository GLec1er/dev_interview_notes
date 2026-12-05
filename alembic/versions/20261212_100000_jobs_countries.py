"""jobs: countries of postings for the map and filter

Revision ID: c4e8a2f62c51
Revises: d2a6f9c41e07
Create Date: 2026-12-12 10:00:00

Страны вакансии (ISO 3166-1 alpha-2) для карты и фильтра ленты. NULL — ещё не
посчитано: досчитывает python -m app.scripts.jobs_sources (backfill_signals).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'c4e8a2f62c51'
down_revision: Union[str, Sequence[str], None] = 'd2a6f9c41e07'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('job_postings', sa.Column('countries', postgresql.ARRAY(sa.String(length=2)), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('job_postings', 'countries')
