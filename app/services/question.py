"""Сервис для работы с вопросами."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.core.loggers import log
from app.db.models.auth import User
from app.db.models.question import Question
from app.repositories.question import QuestionRepository
from app.schemas.base import PaginationParams
from app.schemas.question import (
    QuestionBySlugResponse,
    QuestionCreate,
    QuestionFacets,
    QuestionFilterParams,
    QuestionListItem,
    QuestionResponse,
    QuestionSortParams,
    QuestionUpdate,
    QuestionUpdateResponse,
)
from app.services.content_guard import ensure_editable


class QuestionService:
    """Сервис для работы с вопросами."""

    def __init__(
        self,
        repository: QuestionRepository,
    ):
        """Инициализация сервиса.

        Args:
            repository: Репозиторий вопросов
        """
        self.repository = repository

    @classmethod
    def from_session(cls, session: AsyncSession) -> "QuestionService":
        """Создать сервис из сессии."""
        repository = QuestionRepository(session)
        return cls(repository)

    async def create_question(
        self,
        data: QuestionCreate,
        current_user: User,
    ) -> QuestionResponse:
        """Создание нового вопроса.

        Args:
            data: Данные для создания вопроса

        Returns:
            QuestionResponse с созданным вопросом

        Raises:
            ValueError: Если вопрос с таким слагом уже существует
        """
        question = await self.repository.create(
            obj_in=data,
            created_by=current_user.id,
        )
        # После flush server_default-поля истекли, а связи не загружены:
        # без явной подгрузки model_validate запустит ленивую загрузку вне greenlet.
        await self.repository.session.refresh(
            question,
            attribute_names=[
                "created_at",
                "updated_at",
                "answers",
                "category",
                "company_links",
            ],
        )
        log.info(f"✅ Вопрос успешно создан: {question.id}")
        return QuestionResponse.model_validate(question)

    async def get_many(
        self,
        current_user: User,
        filters: QuestionFilterParams,
        sort: QuestionSortParams,
        pagination: PaginationParams,
        include_content: bool = False,
    ) -> tuple[list[QuestionListItem], int]:
        """Страница вопросов без content и answers (content — по ``include=content``)."""
        question_list, total = await self.repository.get_questions_list(
            current_user=current_user,
            filters=filters,
            sort=sort,
            pagination=pagination,
            include_content=include_content,
        )
        log.debug(f"📖 Получено {len(question_list)} из {total} вопросов")
        return question_list, total

    async def get_facets(self, current_user: User, filters: QuestionFilterParams) -> QuestionFacets:
        return await self.repository.get_facets(current_user, filters)

    async def get_one(
        self,
        question_id: UUID,
        current_user: User,
    ) -> QuestionResponse | None:
        """Получение вопроса по ID.

        Args:
            question_id: UUID вопроса

        Returns:
            QuestionResponse или None
        """
        question = await self.repository.get_by_id(question_id, current_user)

        if not question:
            log.warning(f"⚠️ Вопрос не найден: {question_id}")
            return None

        return QuestionResponse.model_validate(question)

    async def get_by_slug(self, slug: str, current_user: User) -> QuestionBySlugResponse:
        """Карточка вопроса по slug: вопрос, ответы, категория, next/prev. Невидимый — 404."""
        question = await self.repository.get_by_slug(slug, current_user)
        if question is None:
            raise NotFoundError(f"Вопрос {slug} не найден")
        neighbors = await self.repository.get_neighbors(question, current_user)
        response = QuestionBySlugResponse.model_validate(question)
        for key, value in neighbors.items():
            setattr(response, key, value)
        return response

    async def update_question(
        self,
        question_id: UUID,
        data: QuestionUpdate,
        current_user: User,
    ) -> QuestionUpdateResponse | None:
        """Обновление вопроса.

        Args:
            question_id: UUID вопроса
            data: Данные для обновления

        Returns:
            QuestionResponse с обновленным вопросом или None

        Raises:
            ValueError: Если новый слаг уже существует
        """
        # Проверка существования вопроса
        existing_question = await self.repository.get_by_id(
            question_id,
            current_user,
        )
        if not existing_question:
            log.warning(f"⚠️ Вопрос не найден для обновления: {question_id}")
            return None
        ensure_editable(existing_question)

        # Подготовка данных для обновления
        update_data = data.model_dump(exclude_unset=True)

        # Обновление в БД
        updated_question = await self.repository.update(
            question_id,
            current_user,
            **update_data,
        )

        if updated_question:
            log.info(f"✅ Вопрос успешно обновлен: {question_id}")
            return QuestionUpdateResponse.model_validate(updated_question)

        return None

    async def delete_question(
        self,
        question_id: UUID,
    ) -> bool:
        """Удаление вопроса.

        Args:
            question_id: UUID вопроса

        Returns:
            True если вопрос удален, False если не найден
        """

        ensure_editable(await self.repository.session.get(Question, question_id))
        deleted = await self.repository.delete(question_id)

        if deleted:
            log.info(f"✅ Вопрос успешно удален: {question_id}")
        else:
            log.warning(f"⚠️ Вопрос не найден для удаления: {question_id}")

        return deleted
