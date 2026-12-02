"""Сервис для работы с избранными вопросами."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.core.loggers import log
from app.db.models.question_utils import QuestionFavorite
from app.repositories.question_favorite import QuestionFavoriteRepository
from app.schemas.base import PaginationParams


class QuestionFavoriteService:
    """Сервис для работы с избранными вопросами."""

    def __init__(
        self,
        repository: QuestionFavoriteRepository,
    ):
        """Инициализация сервиса.

        Args:
            repository: Репозиторий избранных вопросов
        """
        self.repository = repository

    @classmethod
    def from_session(cls, session: AsyncSession) -> "QuestionFavoriteService":
        """Создать сервис из сессии."""
        repository = QuestionFavoriteRepository(session)
        return cls(repository)

    async def add_to_favorites(
        self,
        user_id: UUID,
        question_id: UUID,
        current_user,
    ) -> QuestionFavorite | None:
        """Добавить вопрос в избранное.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            QuestionFavorite или None

        Raises:
            ValueError: Если пользователь или вопрос не найдены
        """
        if not await self.repository.question_visible(question_id, current_user):
            raise NotFoundError("Вопрос не найден")
        favorite = await self.repository.add_to_favorites(user_id, question_id)

        if favorite:
            log.info(f"✅ Вопрос {question_id} добавлен в избранное для пользователя {user_id}")

        return favorite

    async def remove_from_favorites(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> bool:
        """Удалить вопрос из избранного.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            True если удалено, False если не было в избранном
        """
        deleted = await self.repository.remove_from_favorites(user_id, question_id)

        if deleted:
            log.info(f"✅ Вопрос {question_id} удален из избранного пользователя {user_id}")
        else:
            log.warning(f"⚠️ Вопрос {question_id} не был в избранном пользователя {user_id}")

        return deleted

    async def is_question_favorited(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> bool:
        """Проверить, находится ли вопрос в избранном у пользователя.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            True если вопрос в избранном, False иначе
        """
        is_favorited = await self.repository.is_question_favorited(user_id, question_id)
        return is_favorited

    async def get_user_favorite_questions(
        self,
        user_id: UUID,
        pagination: PaginationParams | None = None,
        q: str | None = None,
        category_id: UUID | None = None,
        sort_by: str = "added_at",
        sort_dir: str = "desc",
        current_user=None,
    ) -> tuple[list[QuestionFavorite], int]:
        """Получить список избранных вопросов пользователя.

        Args:
            user_id: UUID пользователя
            pagination: Параметры пагинации

        Returns:
            Кортеж (список избранных вопросов, общее количество)
        """
        favorites, total = await self.repository.get_user_favorite_questions(
            user_id,
            pagination,
            q=q,
            category_id=category_id,
            sort_by=sort_by,
            sort_dir=sort_dir,
            current_user=current_user,
        )

        log.debug(f"📖 Получено {len(favorites)} избранных вопросов для пользователя {user_id}")
        return favorites, total
