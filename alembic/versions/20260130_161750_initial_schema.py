"""initial_schema

Revision ID: eb7522cc711c
Revises:
Create Date: 2026-01-30 16:17:50.909636

ВАЖНО (T1.3, DB-1): исторически эта ревизия была пустой — базовые таблицы создавались
через ``create_all``, а прод поднимался как ``create_all`` + ``alembic stamp head``. Из-за
этого ``alembic upgrade head`` на пустой БД падал на второй же ревизии. Тело ``upgrade``
теперь воспроизводит схему, существовавшую к моменту этой ревизии (users, categories,
questions, answers, question_completions, question_favorites) — без колонок и таблиц,
которые добавляют последующие ревизии. Для уже развёрнутых БД ничего не меняется: они
находятся на более поздней ревизии и эту функцию никогда не выполнят.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = 'eb7522cc711c'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Ревизия 521b54d43083 делает add_column с этим ENUM, но сама тип не создаёт
    # (на проде он появился через create_all). Создаём заранее, чтобы цепочка работала с нуля.
    op.execute(
        "DO $$ BEGIN CREATE TYPE levelcompanyinterview AS ENUM ('JUNIOR', 'MIDDLE', 'SENIOR'); "
        "EXCEPTION WHEN duplicate_object THEN NULL; END $$"
    )
    op.create_table('categories',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False, comment='Название категории'),
    sa.Column('description', sa.TEXT(), nullable=True, comment='Описание категории'),
    sa.Column('slug', sa.String(length=100), nullable=False, comment='Уникальный слаг категории'),
    sa.Column('is_active', sa.Boolean(), nullable=False, comment='Активна ли категория'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_categories_is_active'), 'categories', ['is_active'], unique=False)
    op.create_index(op.f('ix_categories_name'), 'categories', ['name'], unique=True)
    op.create_index(op.f('ix_categories_slug'), 'categories', ['slug'], unique=True)
    op.create_table('users',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('first_name', sa.String(length=100), nullable=False),
    sa.Column('last_name', sa.String(length=100), nullable=False),
    sa.Column('email', sa.String(length=255), nullable=False),
    sa.Column('avatar_url', sa.String(length=500), nullable=True),
    sa.Column('password', sa.Text(), nullable=False),
    sa.Column('email_verified', sa.Boolean(), nullable=True),
    sa.Column('last_login', sa.DateTime(timezone=True), nullable=True),
    sa.Column('failed_login_attempts', sa.Integer(), nullable=False),
    sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True),
    sa.Column('role', sa.Enum('USER', 'ADMIN', name='userrole'), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('is_admin', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)
    op.create_index(op.f('ix_users_first_name'), 'users', ['first_name'], unique=False)
    op.create_index(op.f('ix_users_is_active'), 'users', ['is_active'], unique=False)
    op.create_index(op.f('ix_users_last_name'), 'users', ['last_name'], unique=False)
    op.create_table('questions',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('title', sa.String(length=500), nullable=False, comment='Заголовок вопроса'),
    sa.Column('slug', sa.String(length=255), nullable=False, comment='Уникальный слаг вопроса'),
    sa.Column('content', postgresql.JSONB(astext_type=sa.Text()), nullable=False, comment='Блоки контента в структурированном формате'),
    sa.Column('difficulty', sa.Enum('EASY', 'MEDIUM', 'HARD', name='difficultyquestionlevel'), nullable=False),
    sa.Column('is_published', sa.Boolean(), nullable=False),
    sa.Column('category_id', sa.UUID(), nullable=False, comment='ID категории вопроса'),
    sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['category_id'], ['categories.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('idx_questions_category', 'questions', ['category_id', 'is_published', 'created_at'], unique=False)
    op.create_index('idx_questions_content_gin', 'questions', ['content'], unique=False, postgresql_using='gin')
    op.create_index('idx_questions_difficulty_published', 'questions', ['difficulty', 'is_published', 'created_at'], unique=False)
    op.create_index(op.f('ix_questions_category_id'), 'questions', ['category_id'], unique=False)
    op.create_index(op.f('ix_questions_difficulty'), 'questions', ['difficulty'], unique=False)
    op.create_index(op.f('ix_questions_is_published'), 'questions', ['is_published'], unique=False)
    op.create_index(op.f('ix_questions_slug'), 'questions', ['slug'], unique=True)
    op.create_index(op.f('ix_questions_title'), 'questions', ['title'], unique=False)
    op.create_table('answers',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('question_id', sa.UUID(), nullable=False),
    sa.Column('content', postgresql.JSONB(astext_type=sa.Text()), nullable=False, comment='Блоки контента в структурированном формате'),
    sa.Column('is_published', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_answers_is_published'), 'answers', ['is_published'], unique=False)
    op.create_index(op.f('ix_answers_question_id'), 'answers', ['question_id'], unique=False)
    op.create_table('question_completions',
    sa.Column('id', sa.UUID(), nullable=False, comment='Уникальный идентификатор записи'),
    sa.Column('user_id', sa.UUID(), nullable=False, comment='ID пользователя'),
    sa.Column('question_id', sa.UUID(), nullable=False, comment='ID вопроса'),
    sa.Column('completed_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False, comment='Дата и время отметки выполнения'),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'question_id', name='uq_user_question_completion')
    )
    op.create_index('idx_completions_active_users', 'question_completions', ['user_id', 'question_id'], unique=False, postgresql_where=sa.text('user_id IS NOT NULL'))
    op.create_index('idx_completions_question_count', 'question_completions', ['question_id', 'completed_at'], unique=False)
    op.create_index('idx_completions_user_completed_at', 'question_completions', ['user_id', 'completed_at'], unique=False)
    op.create_index(op.f('ix_question_completions_completed_at'), 'question_completions', ['completed_at'], unique=False)
    op.create_index(op.f('ix_question_completions_question_id'), 'question_completions', ['question_id'], unique=False)
    op.create_index(op.f('ix_question_completions_user_id'), 'question_completions', ['user_id'], unique=False)
    op.create_table('question_favorites',
    sa.Column('id', sa.UUID(), nullable=False, comment='Уникальный идентификатор записи'),
    sa.Column('user_id', sa.UUID(), nullable=False, comment='ID пользователя'),
    sa.Column('question_id', sa.UUID(), nullable=False, comment='ID вопроса'),
    sa.Column('added_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False, comment='Дата и время добавления в избранное'),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'question_id', name='uq_user_question_favorite')
    )
    op.create_index('idx_favorites_question_count', 'question_favorites', ['question_id', 'added_at'], unique=False)
    op.create_index('idx_favorites_user_added_at', 'question_favorites', ['user_id', 'added_at'], unique=False)
    op.create_index('idx_favorites_user_question', 'question_favorites', ['user_id', 'question_id'], unique=True)
    op.create_index(op.f('ix_question_favorites_added_at'), 'question_favorites', ['added_at'], unique=False)
    op.create_index(op.f('ix_question_favorites_question_id'), 'question_favorites', ['question_id'], unique=False)
    op.create_index(op.f('ix_question_favorites_user_id'), 'question_favorites', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('question_favorites')
    op.drop_table('question_completions')
    op.drop_table('answers')
    op.drop_table('questions')
    op.drop_table('users')
    op.drop_table('categories')
    for enum_name in ('userrole', 'difficultyquestionlevel', 'levelcompanyinterview'):
        op.execute(f'DROP TYPE IF EXISTS {enum_name}')
