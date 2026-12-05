"""Сервис для работы с отметками выполнения вопросов."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.core.loggers import log
from app.repositories.question_completion import QuestionCompletionRepository
from app.services.hints import cap_level


class QuestionCompletionService:
    """Сервис для работы с отметками выполнения вопросов."""

    def __init__(
        self,
        repository: QuestionCompletionRepository,
    ):
        """Инициализация сервиса.

        Args:
            repository: Репозиторий отметок выполнения вопросов
        """
        self.repository = repository

    @classmethod
    def from_session(cls, session: AsyncSession) -> "QuestionCompletionService":
        """Создать сервис из сессии."""
        repository = QuestionCompletionRepository(session)
        return cls(repository)

    async def mark_question_complete(self, user_id: UUID, question_id: UUID, current_user) -> None:
        """Отметить вопрос пройденным (идемпотентно). Невидимый вопрос — 404."""
        if not await self.repository.question_visible(question_id, current_user):
            raise NotFoundError("Вопрос не найден")
        await self.repository.mark_question_complete(user_id, question_id)

    async def set_level(
        self, current_user, question_id: UUID, level: str | None, hints: int = 0
    ) -> tuple[str | None, datetime | None]:
        """Поставить степень знания или снять отметку (``None``).

        С двумя взятыми подсказками «прошёл» засчитывается как «частично». Возвращает
        засчитанный уровень и срок повторения. Невидимый вопрос — 404.
        """
        if not await self.repository.question_visible(question_id, current_user):
            raise NotFoundError("Вопрос не найден")
        if level is None:
            await self.repository.unmark_question_complete(current_user.id, question_id)
            return None, None
        level = cap_level(level, hints)
        next_review_at = await self.repository.set_level(
            current_user.id, question_id, level, hints=hints
        )
        return level, next_review_at

    async def get_level(self, user_id: UUID, question_id: UUID) -> str | None:
        completion = await self.repository.get_completion(user_id, question_id)
        return completion.level if completion is not None else None

    async def unmark_question_complete(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> bool:
        """Снять отметку выполнения с вопроса.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            True если отметка была удалена, False если не найдена
        """
        deleted = await self.repository.unmark_question_complete(user_id, question_id)

        if deleted:
            log.info(
                f"✅ Отметка выполнения удалена для вопроса {question_id} пользователя {user_id}"
            )
        else:
            log.warning(
                f"⚠️ Отметка выполнения не найдена для вопроса {question_id} пользователя {user_id}"
            )

        return deleted

    async def is_question_completed(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> bool:
        """Проверить, выполнен ли вопрос пользователем.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            True если вопрос выполнен, False иначе
        """
        is_completed = await self.repository.is_question_completed(user_id, question_id)
        return is_completed

    async def get_user_completion_stats(self, user) -> dict[str, Any]:
        """Статистика выполнения вопросов пользователем (один запрос)."""
        return await self.repository.get_user_completion_stats(user)

    async def get_user_completion_stats_by_category(self, user) -> list[dict[str, Any]]:
        """Статистика выполнения вопросов по категориям (один запрос)."""
        return await self.repository.get_user_completion_stats_by_category(user)
