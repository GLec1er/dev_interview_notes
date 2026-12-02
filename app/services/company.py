"""Сервис для работы с компаниями."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.core.loggers import log
from app.repositories.company import CompanyRepository
from app.schemas.base import PaginationParams
from app.schemas.company import (
    CompanyCreate,
    CompanyListResponse,
    CompanyResponse,
    CompanyUpdate,
    CompanyWithQuestionsResponse,
)
from app.schemas.question import QuestionListItem
from app.services.content_guard import ensure_editable


class CompanyService:
    """Сервис для работы с компаниями."""

    def __init__(self, repository: CompanyRepository):
        """Инициализация сервиса.

        Args:
            repository: Репозиторий компаний
        """
        self.repository = repository

    @classmethod
    def from_session(cls, session: AsyncSession) -> "CompanyService":
        """Создать сервис из сессии."""
        repository = CompanyRepository(session)
        return cls(repository)

    async def create_company(self, data: CompanyCreate) -> CompanyResponse:
        """Создание новой компании.

        Args:
            data: Данные для создания компании

        Returns:
            CompanyResponse с созданной компанией

        Raises:
            ValueError: Если компания с таким слагом уже существует
        """
        # Проверяем уникальность слага
        is_unique = await self.repository.is_slug_unique(data.slug)
        if not is_unique:
            raise ConflictError(f"Компания с слагом '{data.slug}' уже существует")

        company = await self.repository.create(data)
        log.info(f"✅ Компания успешно создана: {company.id}")
        return CompanyResponse.model_validate(company)

    async def get_many(
        self,
        pagination: PaginationParams,
        include_inactive: bool = False,
        q: str | None = None,
    ) -> CompanyListResponse:
        """Получить список компаний с пагинацией.

        Args:
            pagination: Параметры пагинации
            include_inactive: Включать неактивные компании

        Returns:
            CompanyListResponse
        """
        companies, total = await self.repository.get_many(
            pagination=pagination,
            include_inactive=include_inactive,
            q=q,
        )

        log.debug(f"📖 Получено {len(companies)} из {total} компаний")
        return CompanyListResponse(
            items=[CompanyResponse.model_validate(c) for c in companies],
            total=total,
            page=pagination.page_number,
            page_size=pagination.limit,
        )

    async def get_one(self, company_id: UUID, is_admin: bool = False) -> CompanyResponse | None:
        """Получение компании по ID.

        Args:
            company_id: UUID компании

        Returns:
            CompanyResponse или None
        """
        company = await self.repository.get_by_id(company_id)
        if company and (company.is_active or is_admin):
            return CompanyResponse.model_validate(company)
        return None

    async def get_all(self, include_inactive: bool = False) -> list[CompanyResponse]:
        """Получить все компании.

        Args:
            include_inactive: Включать неактивные компании

        Returns:
            Список CompanyResponse
        """
        companies = await self.repository.get_all(include_inactive=include_inactive)
        return [CompanyResponse.model_validate(c) for c in companies]

    async def get_with_questions(
        self,
        level: str | None,
        current_user: UUID | None,
        pagination: PaginationParams,
        include_inactive: bool = False,
        q: str | None = None,
        has_questions: bool | None = None,
    ) -> CompanyListResponse:
        """Получить список компаний с информацией о количестве вопросов.

        Args:
            pagination: Параметры пагинации
            include_inactive: Включать неактивные компании

        Returns:
            CompanyListResponse
        """
        companies, total = await self.repository.get_many(
            level=level,
            pagination=pagination,
            include_inactive=include_inactive,
            q=q,
            has_questions=has_questions,
        )

        items = []
        counts = await self.repository.get_question_counts_for_companies(
            [company.id for company in companies], current_user.id
        )
        for company in companies:
            questions_count, completed_questions_count = counts.get(company.id, (0, 0))
            response = CompanyWithQuestionsResponse(
                **CompanyResponse.model_validate(company).model_dump(),
                questions_count=questions_count,
                completed_questions_count=completed_questions_count,
            )
            items.append(response)

        log.debug(f"📖 Получено {len(items)} из {total} компаний с информацией о вопросах")
        return CompanyListResponse(
            items=items,
            total=total,
            page=pagination.page_number,
            page_size=pagination.limit,
        )

    async def update_company(self, company_id: UUID, data: CompanyUpdate) -> CompanyResponse:
        """Обновление компании.

        Args:
            company_id: UUID компании
            data: Данные для обновления

        Returns:
            CompanyResponse с обновленной компанией

        Raises:
            ValueError: Если компания не найдена или слаг не уникален
        """
        # Проверяем существование компании
        company = await self.repository.get_by_id(company_id)
        if not company:
            raise NotFoundError(f"Компания с ID {company_id} не найдена")

        ensure_editable(company)

        # Проверяем уникальность нового слага (если был изменен)
        if data.slug and data.slug != company.slug:
            is_unique = await self.repository.is_slug_unique(data.slug, exclude_id=company_id)
            if not is_unique:
                raise ConflictError(f"Компания с слагом '{data.slug}' уже существует")

        # Преобразуем Pydantic модель в словарь, исключая неустановленные значения
        update_data = data.model_dump(exclude_unset=True)

        # Обновляем компанию
        updated_company = await self.repository.update_company(company_id, **update_data)

        if not updated_company:
            raise NotFoundError(f"Не удалось обновить компанию с ID {company_id}")

        log.info(f"✅ Компания успешно обновлена: {company_id}")
        return CompanyResponse.model_validate(updated_company)

    async def delete_company(self, company_id: UUID) -> bool:
        """Удаление компании.

        Args:
            company_id: UUID компании

        Returns:
            True если компания была удалена

        Raises:
            ValueError: Если компания не найдена
        """
        company = await self.repository.get_by_id(company_id)
        if not company:
            raise NotFoundError(f"Компания с ID {company_id} не найдена")

        ensure_editable(company)
        result = await self.repository.delete_company(company_id)
        if result:
            log.info(f"✅ Компания успешно удалена: {company_id}")
        return result

    async def get_company_questions(
        self,
        company_id: UUID,
        pagination: PaginationParams | None = None,
        is_admin: bool = False,
        include_content: bool = False,
    ) -> tuple[list[QuestionListItem], int]:
        """Получить вопросы компании.

        Args:
            company_id: UUID компании
            pagination: Параметры пагинации

        Returns:
            Кортеж (список вопросов, общее количество)
        """
        # Проверяем существование компании
        company = await self.repository.get_by_id(company_id)
        if not company or not (company.is_active or is_admin):
            raise NotFoundError(f"Компания с ID {company_id} не найдена")

        questions, total = await self.repository.get_company_questions(
            company_id=company_id,
            pagination=pagination,
            include_content=include_content,
        )

        log.debug(f"📖 Получено {len(questions)} из {total} вопросов для компании {company_id}")
        return questions, total
