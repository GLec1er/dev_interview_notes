from datetime import datetime
from uuid import uuid4

from sqlalchemy import (
    TIMESTAMP,
    CheckConstraint,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.models.base import Base

# Степень знания вопроса. Нет строки — «не выполнял»; «выполнен» в статистике — только passed.
MASTERY_LEVELS = ("passed", "partial", "failed")
PASSED = "passed"


class QuestionCompletion(Base):
    """Отметка пользователя о вопросе: прошёл, частично или не прошёл."""

    __tablename__ = "question_completions"

    ############# Main fields #############
    id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        comment="Уникальный идентификатор записи",
    )
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID пользователя",
    )
    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID вопроса",
    )

    level: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default=PASSED,
        server_default=PASSED,
        comment="passed | partial | failed",
    )
    stage: Mapped[int] = mapped_column(
        SmallInteger,
        nullable=False,
        default=0,
        server_default="0",
        comment="Ступень интервального повторения: сколько раз подряд «прошёл»",
    )
    next_review_at: Mapped[datetime | None] = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=True,
        comment="Когда вопрос снова пора повторить",
    )

    ############# Metadata #############
    completed_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
        comment="Дата и время отметки выполнения",
    )

    ############# Relationships #############
    user: Mapped["User"] = relationship(
        "User",
        back_populates="completed_questions",
        lazy="raise",
    )
    question: Mapped["Question"] = relationship(
        "Question",
        back_populates="completions",
        lazy="raise",
    )

    __table_args__ = (
        # Уникальная комбинация пользователь-вопрос
        UniqueConstraint("user_id", "question_id", name="uq_user_question_completion"),
        CheckConstraint(
            "level IN ('passed', 'partial', 'failed')", name="ck_question_completions_level"
        ),
        # Индекс для быстрого поиска по пользователю и дате
        Index("idx_completions_user_completed_at", "user_id", "completed_at"),
        Index("idx_completions_user_next_review", "user_id", "next_review_at"),
        # Индекс для быстрого подсчета выполненных вопросов
        Index("idx_completions_question_count", "question_id", "completed_at"),
        # Частичный индекс для активных пользователей
        Index(
            "idx_completions_active_users",
            "user_id",
            "question_id",
            postgresql_where=user_id.is_not(None),
        ),
    )


class QuestionAttempt(Base):
    """История оценок вопроса: каждая засчитанная отметка (для динамики знаний)."""

    __tablename__ = "question_attempts"

    id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        comment="Уникальный идентификатор записи",
    )
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        comment="ID пользователя",
    )
    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID вопроса",
    )
    level: Mapped[str] = mapped_column(
        String(16), nullable=False, comment="passed | partial | failed"
    )
    hints_used: Mapped[int] = mapped_column(
        SmallInteger,
        nullable=False,
        default=0,
        server_default="0",
        comment="Сколько подсказок взято перед этой оценкой (0..2)",
    )
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
        comment="Когда поставлена оценка",
    )

    __table_args__ = (
        CheckConstraint(
            "level IN ('passed', 'partial', 'failed')", name="ck_question_attempts_level"
        ),
        CheckConstraint("hints_used BETWEEN 0 AND 2", name="ck_question_attempts_hints_used"),
        Index("idx_attempts_user_question_created", "user_id", "question_id", "created_at"),
    )


#: Длина личной заметки к вопросу.
NOTE_MAX_LENGTH = 2000


class QuestionNote(Base):
    """Личная заметка пользователя к вопросу: «путаю с …», «спросили на собесе в X»."""

    __tablename__ = "question_notes"

    id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        comment="Уникальный идентификатор записи",
    )
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        comment="ID пользователя",
    )
    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID вопроса",
    )
    text: Mapped[str] = mapped_column(Text, nullable=False, comment="Текст заметки")
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
        comment="Когда заметка изменена",
    )

    __table_args__ = (UniqueConstraint("user_id", "question_id", name="uq_user_question_note"),)


class QuestionFavorite(Base):
    """Модель добавления вопросов в избранное пользователями."""

    __tablename__ = "question_favorites"

    ############# Main fields #############
    id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        comment="Уникальный идентификатор записи",
    )
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID пользователя",
    )
    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID вопроса",
    )

    ############# Metadata #############
    added_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
        comment="Дата и время добавления в избранное",
    )

    ############# Relationships #############
    user: Mapped["User"] = relationship(
        "User",
        back_populates="favorite_questions",
        lazy="raise",
    )
    question: Mapped["Question"] = relationship(
        "Question",
        back_populates="favorites",
        lazy="raise",
    )

    __table_args__ = (
        # Уникальная комбинация пользователь-вопрос
        UniqueConstraint("user_id", "question_id", name="uq_user_question_favorite"),
        # Индекс для быстрого поиска по пользователю
        Index("idx_favorites_user_added_at", "user_id", "added_at"),
        # Индекс для быстрого подсчета избранных вопросов
        Index("idx_favorites_question_count", "question_id", "added_at"),
        # Комбинированный индекс для частых запросов
        Index(
            "idx_favorites_user_question",
            "user_id",
            "question_id",
            unique=True,  # Дублирует UniqueConstraint, но улучшает производительность
        ),
    )
