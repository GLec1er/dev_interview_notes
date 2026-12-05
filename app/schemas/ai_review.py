"""Схемы ИИ-проверки ответа на собеседовании."""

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
    score: int = Field(ge=0, le=10, description="Оценка 0..10 с учётом потолка за подсказки")
    raw_score: int = Field(ge=0, le=10, description="Оценка модели до потолка за подсказки")
    hints: int = Field(0, description="Сколько подсказок учтено")
    summary: str
    strengths: list[str]
    gaps: list[str]
    mistakes: list[str]
    improved_answer: str
    follow_up: str
    model: str
    used_today: int
    daily_limit: int


class AIReviewStatus(BaseModel):
    enabled: bool
    model: str | None
    daily_limit: int
    used_today: int
