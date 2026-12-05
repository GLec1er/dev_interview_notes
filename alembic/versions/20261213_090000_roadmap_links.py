"""roadmap links: шаги-ссылки в роадмапах и ручные отметки по ним

Revision ID: e7b3c5a90d14
Revises: c4e8a2f62c51
Create Date: 2026-12-13 09:00:00

roadmap_items: новые необязательные link и about, category_id становится необязательным
(у шага-ссылки нет вопросов, а значит и категории). Новая таблица roadmap_link_marks.
Существующие данные не меняются.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "e7b3c5a90d14"
down_revision: str | Sequence[str] | None = "c4e8a2f62c51"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "roadmap_items",
        sa.Column(
            "link",
            sa.String(length=255),
            nullable=True,
            comment="Раздел приложения, куда ведёт шаг (например /system-design/ch7)",
        ),
    )
    op.add_column(
        "roadmap_items",
        sa.Column(
            "about", sa.TEXT(), nullable=True, comment="Короткое пояснение к шагу: что разобрать"
        ),
    )
    op.alter_column(
        "roadmap_items",
        "category_id",
        existing_type=sa.UUID(),
        nullable=True,
        comment="ID категории; пусто у шага-ссылки без вопросов",
        existing_comment="ID категории",
    )
    op.create_table(
        "roadmap_link_marks",
        sa.Column("user_id", sa.UUID(), nullable=False, comment="ID пользователя"),
        sa.Column("link", sa.String(length=255), nullable=False, comment="Ссылка шага роадмапа"),
        sa.Column(
            "created_at",
            sa.TIMESTAMP(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
            comment="Когда отмечено",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "link"),
    )


def downgrade() -> None:
    op.drop_table("roadmap_link_marks")
    # Шаги-ссылки без категории не влезут в NOT NULL: удаляем их вместе с откатом
    op.execute("DELETE FROM roadmap_items WHERE category_id IS NULL")
    op.alter_column(
        "roadmap_items",
        "category_id",
        existing_type=sa.UUID(),
        nullable=False,
        comment="ID категории",
        existing_comment="ID категории; пусто у шага-ссылки без вопросов",
    )
    op.drop_column("roadmap_items", "about")
    op.drop_column("roadmap_items", "link")
