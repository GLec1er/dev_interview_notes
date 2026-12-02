"""content ownership columns (source, content_hash, imported_at) and content_imports journal

Revision ID: d3e8f1a64c27
Revises: c7a91e3b5d02
Create Date: 2026-12-03 11:00:00

Записи с source='content' управляются каталогом content/: импортёр обновляет только их
(и «усыновляет» записи с совпавшим slug), а API отвечает 409 на их правку. Исторически
«глобальными» (created_by IS NULL) вопросами владел импортёр, поэтому они помечаются
source='content'; категории, компании и роадмапы остаются 'admin' и усыновляются
импортёром по slug при первом запуске.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'd3e8f1a64c27'
down_revision: Union[str, Sequence[str], None] = 'c7a91e3b5d02'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("questions", "answers", "categories", "companies", "roadmaps", "roadmap_items")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column(
            "source", sa.String(length=20), server_default="admin", nullable=False,
            comment="content — запись управляется content/, admin — создана вручную",
        ))
        op.add_column(table, sa.Column(
            "content_hash", sa.String(length=64), nullable=True,
            comment="sha256 контентной части записи при импорте",
        ))
        op.add_column(table, sa.Column(
            "imported_at", sa.TIMESTAMP(timezone=True), nullable=True,
            comment="Когда запись последний раз менял импорт",
        ))

    op.execute("UPDATE questions SET source = 'content' WHERE created_by IS NULL")
    op.execute(
        "UPDATE answers SET source = 'content' "
        "WHERE question_id IN (SELECT id FROM questions WHERE source = 'content') "
        "AND created_by IS NULL"
    )

    op.create_table(
        "content_imports",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("git_sha", sa.String(length=64), nullable=True),
        sa.Column("stats", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_content_imports_created_at", "content_imports", ["created_at"])


def downgrade() -> None:
    op.drop_table("content_imports")
    for table in reversed(TABLES):
        op.drop_column(table, "imported_at")
        op.drop_column(table, "content_hash")
        op.drop_column(table, "source")
