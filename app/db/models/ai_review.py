from datetime import datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import (
    TIMESTAMP,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base


class AIReview(Base):
    """Журнал ИИ-проверок ответа: суточный лимит на пользователя и учёт расходов.

    Строка пишется до вызова провайдера (status=pending), поэтому оборванный запрос тоже
    расходует лимит. Текст ответа кандидата не хранится.

    Уточняющие вопросы (kind=follow_up) — дочерние строки проверки ответа (parent_id), лимит
    не расходуют: их не больше двух на проверку. «Не знаю» пишется строкой status=skipped
    с баллом 0 без вызова провайдера. ``follow_up`` — вопрос, который ИИ задал следующим.
    """

    __tablename__ = "ai_reviews"
    __table_args__ = (
        Index("ix_ai_reviews_user_created", "user_id", "created_at"),
        Index("ix_ai_reviews_parent_id", "parent_id"),
    )

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    question_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="SET NULL"), nullable=True
    )
    parent_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ai_reviews.id", ondelete="CASCADE"), nullable=True
    )
    kind: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="answer",
        server_default="answer",
        comment="answer | follow_up",
    )
    model: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="pending",
        comment="pending | completed | failed | skipped",
    )
    score: Mapped[int | None] = mapped_column(SmallInteger, nullable=True, comment="0..10")
    hints: Mapped[int] = mapped_column(
        SmallInteger,
        nullable=False,
        default=0,
        server_default="0",
        comment="Сколько подсказок взято до ответа: потолок балла 10 / 8 / 6",
    )
    follow_up: Mapped[str | None] = mapped_column(
        Text, nullable=True, comment="Уточняющий вопрос, который ИИ задал после этой проверки"
    )
    prompt_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cost_rub: Mapped[Decimal | None] = mapped_column(Numeric(12, 6), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False
    )
