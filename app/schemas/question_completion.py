from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

MasteryLevel = Literal["passed", "partial", "failed"]


class CompletionResponse(BaseModel):
    """Ответ при отметке вопроса как выполненного."""

    success: bool
    message: str
    question_id: UUID
    user_id: UUID


class MasteryRequest(BaseModel):
    """Степень знания вопроса; ``null`` — снять отметку («не выполнял»)."""

    level: MasteryLevel | None = Field(description="passed | partial | failed | null")
    hints: int = Field(
        0,
        ge=0,
        le=2,
        description="Сколько подсказок взято перед оценкой: с двумя «passed» засчитывается как «partial»",
    )


class MasteryResponse(BaseModel):
    question_id: UUID
    level: MasteryLevel | None
    next_review_at: datetime | None = Field(
        default=None, description="Когда вопрос снова пора повторить (null — отметки нет)"
    )


class CompletionStatsResponse(BaseModel):
    """Статистика выполнения вопросов."""

    total: int
    total_completed: int
    total_partial: int = 0
    total_failed: int = 0
    total_easy: int
    easy_completed: int
    total_medium: int
    medium_completed: int
    total_hard: int
    hard_completed: int
    overall_percentage: float
    readiness: float = Field(
        default=0.0, description="Готовность, %: оценки с учётом забывания после срока повторения"
    )
    due_count: int = Field(default=0, description="Вопросов, которые пора повторить сегодня")


class CategoryCompletionStats(BaseModel):
    """Статистика выполнения по категории."""

    category_id: str
    category_name: str
    category_slug: str | None = None
    completed_count: int
    partial_count: int = 0
    failed_count: int = 0
    total_count: int
    percentage: float
    readiness: float = 0.0
    due_count: int = 0


class CategoryCompletionStatsListResponse(BaseModel):
    """Список статистики выполнения по категориям."""

    items: list[CategoryCompletionStats]
