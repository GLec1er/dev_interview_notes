"""jobs: match profile answers and onboarding mark in job_preferences

Revision ID: e7b3c5a91d24
Revises: c4e8a2f62c51
Create Date: 2026-12-13 09:00:00

Ответы подбора (страны и регионы, формат, направления) и отметка, что пользователь
прошёл или пропустил знакомство с разделом «Вакансии».
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'e7b3c5a91d24'
down_revision: Union[str, Sequence[str], None] = 'c4e8a2f62c51'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'job_preferences',
        sa.Column('profile', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False),
    )
    op.add_column('job_preferences', sa.Column('onboarded_at', sa.TIMESTAMP(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('job_preferences', 'onboarded_at')
    op.drop_column('job_preferences', 'profile')
