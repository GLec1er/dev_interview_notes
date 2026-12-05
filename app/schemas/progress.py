"""Личный прогресс пользователя одним ответом."""

from uuid import UUID

from pydantic import BaseModel, Field


class ProgressResponse(BaseModel):
    """Идентификаторы видимых пользователю вопросов по степени знания и избранные.

    ``completed_ids`` — «прошёл» (полный ответ); вопросов без отметки здесь нет.
    """

    completed_ids: list[UUID] = Field(default_factory=list)
    partial_ids: list[UUID] = Field(default_factory=list)
    failed_ids: list[UUID] = Field(default_factory=list)
    due_ids: list[UUID] = Field(
        default_factory=list, description="Пора повторить: срок интервального повторения наступил"
    )
    favorite_ids: list[UUID] = Field(default_factory=list)
