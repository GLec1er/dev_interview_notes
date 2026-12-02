"""add question_companies and roadmap_items.title

Revision ID: b7c3e51a92f4
Revises: 521b54d43083
Create Date: 2026-12-01 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'b7c3e51a92f4'
down_revision: Union[str, Sequence[str], None] = '521b54d43083'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'question_companies',
        sa.Column('question_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('company_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('source_url', sa.String(length=1000), nullable=True,
                  comment='Публичный источник, где вопрос связан с компанией'),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True),
                  server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['company_id'], ['companies.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('question_id', 'company_id'),
    )
    op.create_index(op.f('ix_question_companies_company_id'),
                    'question_companies', ['company_id'], unique=False)

    # Переносим существующие связи один-ко-многим в новую таблицу.
    op.execute(
        "INSERT INTO question_companies (question_id, company_id) "
        "SELECT id, company_id FROM questions WHERE company_id IS NOT NULL"
    )

    with op.batch_alter_table('roadmap_items', schema=None) as batch_op:
        batch_op.add_column(sa.Column(
            'title', sa.String(length=200), nullable=True,
            comment='Название шага; если пусто, показывается название категории',
        ))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('roadmap_items', schema=None) as batch_op:
        batch_op.drop_column('title')

    op.drop_index(op.f('ix_question_companies_company_id'), table_name='question_companies')
    op.drop_table('question_companies')
