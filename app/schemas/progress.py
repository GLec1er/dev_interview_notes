"""Личный прогресс пользователя одним ответом."""

from uuid import UUID

from pydantic import BaseModel, Field


class ProgressResponse(BaseModel):
    """Идентификаторы видимых пользователю вопросов, отмеченных выполненными и избранными."""

    completed_ids: list[UUID] = Field(default_factory=list)
    favorite_ids: list[UUID] = Field(default_factory=list)
