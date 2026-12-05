"""sd_progress: прогресс глав System Design симулятора

Revision ID: d2a6f9c41e07
Revises: c4e8a2f17b93
Create Date: 2026-12-12 09:00:00

Новая таблица, существующие данные не меняются.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "d2a6f9c41e07"
down_revision: str | Sequence[str] | None = "c4e8a2f17b93"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "sd_progress",
        sa.Column("user_id", sa.UUID(), nullable=False, comment="ID пользователя"),
        sa.Column(
            "chapter", sa.String(length=16), nullable=False, comment="Глава симулятора: ch1…chN"
        ),
        sa.Column(
            "state",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            comment="Состояние главы из lab.js",
        ),
        sa.Column(
            "updated_at",
            sa.TIMESTAMP(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
            comment="Когда состояние сохранено",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "chapter"),
    )


def downgrade() -> None:
    op.drop_table("sd_progress")
