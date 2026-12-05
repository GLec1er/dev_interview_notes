"""users.security_reviewed_at: «критические события просмотрены» для админки

Revision ID: c4e8a2f17b93
Revises: b7c3e9a1d540
Create Date: 2026-12-11 09:00:00

Одна nullable-колонка, данные не меняются. Журнал security_events остаётся неизменяемым:
отметка просмотра хранится у администратора, а не в строках журнала.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c4e8a2f17b93"
down_revision: str | Sequence[str] | None = "b7c3e9a1d540"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "security_reviewed_at",
            sa.DateTime(timezone=True),
            nullable=True,
            comment="Критические события до этого момента админ отметил просмотренными",
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "security_reviewed_at")
