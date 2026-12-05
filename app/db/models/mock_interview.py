from datetime import datetime
from uuid import uuid4

from sqlalchemy import (
    TIMESTAMP,
    Boolean,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base


class MockInterview(Base):
    """Собеседование «как в компании X на грейд Y»: план вопросов, лимиты времени, итоги.

    Отчёт и история строятся из этой таблицы и строк ``mock_interview_questions``.
    Текст ответов кандидата не хранится (как и в ``ai_reviews``).
    """

    __tablename__ = "mock_interviews"
    __table_args__ = (
        Index("ix_mock_interviews_user_company_started", "user_id", "company_id", "started_at"),
    )

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    company_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False
    )
    grade: Mapped[str] = mapped_column(
        String(16), nullable=False, comment="junior | middle | senior"
    )
    timer_mode: Mapped[str] = mapped_column(
        String(16), nullable=False, default="soft", comment="off | soft | strict"
    )
    follow_ups: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, comment="Уточняющие вопросы ИИ включены"
    )
    question_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, comment="Время на ответ на один вопрос"
    )
    total_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, comment="Время на всё собеседование"
    )
    extra_seconds: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0", comment="Добавлено «Ещё 10 минут»"
    )
    started_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False
    )
    finished_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True), nullable=True)


class MockInterviewQuestion(Base):
    """Вопрос в плане собеседования и итог по нему.

    ``score`` — балл, присланный клиентом для конструктора и самооценки; если есть
    ``review_id``, итог сервер считает сам по ``ai_reviews`` (основной балл и уточнения).
    """

    __tablename__ = "mock_interview_questions"

    interview_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mock_interviews.id", ondelete="CASCADE"), primary_key=True
    )
    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    source: Mapped[str] = mapped_column(
        String(16), nullable=False, comment="company — вопрос компании, bank — похожий из банка"
    )
    review_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ai_reviews.id", ondelete="SET NULL"), nullable=True
    )
    score: Mapped[int | None] = mapped_column(SmallInteger, nullable=True, comment="0..10")
    self_mark: Mapped[str | None] = mapped_column(
        String(16), nullable=True, comment="knew | partial | missed"
    )
    answered: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    revealed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    seconds_spent: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    overtime: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    gaps: Mapped[list[str] | None] = mapped_column(
        JSONB, nullable=True, comment="Главные пробелы из оценки ИИ для отчёта"
    )
