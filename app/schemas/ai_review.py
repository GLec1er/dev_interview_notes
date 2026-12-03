"""Схемы ИИ-проверки ответа на собеседовании."""

from pydantic import BaseModel, Field, field_validator

ANSWER_MAX_LENGTH = 5000


class AIReviewRequest(BaseModel):
    answer: str = Field(min_length=1, max_length=ANSWER_MAX_LENGTH, description="Ответ кандидата")

    @field_validator("answer")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Ответ не должен быть пустым")
        return value.strip()


class AIReviewResponse(BaseModel):
    score: int = Field(ge=0, le=10, description="Оценка 0..10")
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
