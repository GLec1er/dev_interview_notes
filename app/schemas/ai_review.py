"""Схемы ИИ-проверки ответа на собеседовании."""

from uuid import UUID

from pydantic import BaseModel, Field, field_validator

ANSWER_MAX_LENGTH = 5000


class AIReviewRequest(BaseModel):
    answer: str = Field(min_length=1, max_length=ANSWER_MAX_LENGTH, description="Ответ кандидата")
    hints: int = Field(
        0, ge=0, le=2, description="Сколько подсказок кандидат взял: потолок оценки 10 / 8 / 6"
    )

    @field_validator("answer")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Ответ не должен быть пустым")
        return value.strip()


class AIReviewResponse(BaseModel):
    review_id: UUID = Field(description="Id проверки: по нему отвечают на уточняющий вопрос")
    score: int = Field(ge=0, le=10, description="Оценка 0..10 с учётом потолка за подсказки")
    raw_score: int = Field(ge=0, le=10, description="Оценка модели до потолка за подсказки")
    hints: int = Field(0, description="Сколько подсказок учтено")
    summary: str
    strengths: list[str]
    gaps: list[str]
    mistakes: list[str]
    improved_answer: str
    follow_up: str = Field(description="Уточняющий вопрос интервьюера (пусто — уточнений нет)")
    model: str
    used_today: int
    daily_limit: int


class AIReviewStatus(BaseModel):
    enabled: bool
    model: str | None
    daily_limit: int
    used_today: int


class FollowUpRequest(BaseModel):
    """Ответ на уточняющий вопрос. Вопрос сервер берёт у себя, клиент шлёт только свои ответы."""

    answer: str | None = Field(
        default=None,
        max_length=ANSWER_MAX_LENGTH,
        description="Ответ на уточнение; null — «не знаю» (0 баллов, без вызова ИИ)",
    )
    history: list[str] = Field(
        min_length=1,
        max_length=2,
        description="Прежние ответы кандидата по порядку: на вопрос и на прошлые уточнения",
    )

    @field_validator("answer")
    @classmethod
    def not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Ответ не должен быть пустым")
        return value.strip() if value is not None else None

    @field_validator("history")
    @classmethod
    def history_fits(cls, value: list[str]) -> list[str]:
        if any(len(item) > ANSWER_MAX_LENGTH for item in value):
            raise ValueError(f"Ответ длиннее {ANSWER_MAX_LENGTH} символов")
        return [item.strip() for item in value]


class FollowUpTurn(BaseModel):
    question: str
    score: int = Field(ge=0, le=10)
    skipped: bool


class FollowUpResponse(BaseModel):
    follow_up_id: UUID
    score: int = Field(ge=0, le=10, description="Оценка ответа на это уточнение")
    comment: str
    next_follow_up: str | None = Field(description="Следующее уточнение или null — хватит")
    follow_ups: list[FollowUpTurn] = Field(description="Все отвеченные уточнения по порядку")
    final_score: int = Field(
        ge=0, le=10, description="Итог вопроса: (2·основной + Σ уточнений) / (2 + n)"
    )
