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


class MasteryResponse(BaseModel):
    question_id: UUID
    level: MasteryLevel | None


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


class CategoryCompletionStats(BaseModel):
    """Статистика выполнения по категории."""

    category_id: str
    category_name: str
    completed_count: int
    partial_count: int = 0
    failed_count: int = 0
    total_count: int
    percentage: float


class CategoryCompletionStatsListResponse(BaseModel):
    """Список статистики выполнения по категориям."""

    items: list[CategoryCompletionStats]
