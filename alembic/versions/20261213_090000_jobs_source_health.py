"""jobs: source failure streak and auto-disable mark

Revision ID: e7b3c1d9a254
Revises: c4e8a2f62c51
Create Date: 2026-12-13 09:00:00

fail_streak — сколько проверок подряд источник отвечает ошибкой; auto_disabled_at —
когда сборщик сам выключил источник после JOBS_AUTO_DISABLE_AFTER ошибок подряд.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'e7b3c1d9a254'
down_revision: Union[str, Sequence[str], None] = 'c4e8a2f62c51'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'job_sources',
        sa.Column('fail_streak', sa.Integer(), server_default=sa.text('0'), nullable=False),
    )
    op.add_column(
        'job_sources', sa.Column('auto_disabled_at', sa.TIMESTAMP(timezone=True), nullable=True)
    )
    # Источник, упавший при последней проверке, уже упал хотя бы один раз подряд
    op.execute("UPDATE job_sources SET fail_streak = 1 WHERE last_status = 'error'")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('job_sources', 'auto_disabled_at')
    op.drop_column('job_sources', 'fail_streak')
