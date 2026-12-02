from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.db.models.question import Answer
from app.schemas.base import SortMixin


class AnswerCreate(BaseModel):
    """Схема для создания ответа."""

    content: list[dict[str, Any]] = Field(
        ...,
        description="Блоки контента ответа",
    )
    is_published: bool = Field(
        False,
        description="Опубликован ли ответ",
    )

    model_config = ConfigDict(from_attributes=True)


class AnswerUpdate(BaseModel):
    """Схема для обновления ответа."""

    content: list[dict[str, Any]] | None = None
    is_published: bool = Field(
        False,
        description="Опубликован ли ответ",
    )

    model_config = ConfigDict(from_attributes=True)


class AnswerUpdateResponse(BaseModel):
    """Схема для ответа с ответом."""

    id: UUID
    question_id: UUID
    content: list[dict[str, Any]]

    model_config = ConfigDict(from_attributes=True)


class AnswerResponse(BaseModel):
    """Схема для ответа с ответом."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    question_id: UUID
    content: list[dict[str, Any]]
    updated_at: datetime
    is_published: bool = Field(
        False,
        description="Опубликован ли ответ",
    )

    model_config = ConfigDict(from_attributes=True)


# ============== Additional Schemas for Pagination and Sorting and Filtering ==============


class AnswerFilterParams(BaseModel):
    """Параметры фильтрации ответов."""

    is_published: bool | None = None

    def get_filters(self) -> dict[str, Any]:
        """Получить словарь фильтров для SQLAlchemy."""
        filters = {}

        if self.is_published is not None:
            filters["is_published"] = self.is_published

        return filters


class AnswerSortParams(SortMixin):
    """Параметры сортировки ответов."""

    sort_by: Literal["created_at", "updated_at"] = Field(
        "created_at",
        description="Поле для сортировки",
    )

    @property
    def model(self):
        """Ссылка на модель вопроса."""
        return Answer
