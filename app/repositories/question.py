"""Репозиторий для работы с вопросами."""

from typing import Any, Dict, List, Optional
from uuid import UUID

from sqlalchemy import and_, func, or_, select, delete
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import SQLAlchemyError

from app.db.models.auth import User
from app.db.models.question import Answer, Company, Question, QuestionCompany
from app.core.loggers import log
from app.repositories.base import BaseRepository
from app.schemas.base import PaginationParams
from app.schemas.question import QuestionCreate,QuestionUpdate, QuestionFilterParams, QuestionSortParams


class QuestionNotFound(Exception):
    """Вопрос не существует или не виден пользователю (для не-админа черновик == не найден)."""


async def ensure_question_visible(session: AsyncSession, question_id: UUID, user: User) -> None:
    found = await session.scalar(
        select(Question.id).where(Question.id == question_id, visible_questions_clause(user))
    )
    if found is None:
        raise QuestionNotFound(str(question_id))


def visible_questions_clause(user: User):
    """Единственное место, где решается, какие вопросы видит пользователь.

    Админ: глобальные и свои вопросы (любой статус публикации).
    Остальные: то же, но только опубликованные (свои черновики владельцу видны).
    """
    own_or_global = or_(Question.user_id == user.id, Question.user_id.is_(None))
    if user.is_admin:
        return own_or_global
    return and_(
        own_or_global,
        or_(Question.is_published.is_(True), Question.user_id == user.id),
    )


def answers_loader(user: User):
    """Подгрузка ответов: не-админу — только опубликованные."""
    if user.is_admin:
        return selectinload(Question.answers)
    return selectinload(Question.answers.and_(Answer.is_published.is_(True)))


def _filters_for(user: User, filters: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """is_published из query учитывается только для админа."""
    result = dict(filters or {})
    if not user.is_admin:
        result.pop("is_published", None)
    return result


class QuestionRepository(
    BaseRepository[
        Question, # Модель вопроса
        QuestionCreate, # Схема создания вопроса
        QuestionUpdate, # Схема обновления вопроса
    ]
):
    """Репозиторий для работы с вопросами в БД."""

    def __init__(self, session: AsyncSession):
        super().__init__(Question, session)

    async def create(
        self,
        obj_in: QuestionCreate,
        **extra_data,
    ) -> Question:
        """Создать вопрос и связать его с компаниями через question_companies."""
        try:
            data = obj_in.model_dump()
            company_ids = list(data.pop("company_ids", None) or [])
            legacy_company_id = data.pop("company_id", None)
            if not company_ids and legacy_company_id:
                # Совместимость со старыми клиентами, которые шлют одиночный company_id.
                company_ids = [legacy_company_id]
            data.update(extra_data)

            db_obj = self.model(**data)
            self.session.add(db_obj)
            await self.session.flush()
            await self._sync_company_links(db_obj, company_ids)
            log.info(f"✅ {self.model.__name__} создан: {db_obj.id}")
            return db_obj
        except SQLAlchemyError as e:
            log.error(f"Ошибка при создании {self.model.__name__}: {e}")
            await self.session.rollback()
            raise

    async def _sync_company_links(
        self,
        question: Question,
        company_ids: List[UUID],
    ) -> None:
        """Заменить связи вопроса с компаниями, сохраняя source_url у существующих."""
        unique_ids = list(dict.fromkeys(company_ids))
        if unique_ids:
            result = await self.session.execute(
                select(Company.id).where(Company.id.in_(unique_ids))
            )
            found = {row[0] for row in result.all()}
            missing = [str(cid) for cid in unique_ids if cid not in found]
            if missing:
                raise ValueError(f"Компании не найдены: {', '.join(missing)}")

        existing = await self.session.execute(
            select(QuestionCompany).where(QuestionCompany.question_id == question.id)
        )
        sources = {link.company_id: link.source_url for link in existing.scalars()}
        await self.session.execute(
            delete(QuestionCompany).where(QuestionCompany.question_id == question.id)
        )
        for cid in unique_ids:
            self.session.add(QuestionCompany(
                question_id=question.id,
                company_id=cid,
                source_url=sources.get(cid),
            ))
        await self.session.flush()

    async def _apply_filters(
        self,
        query,
        filters: Dict[str, Any],
        current_user_id: UUID = None,
    ):
        """Фильтр по компании идет через question_companies, остальное — как в базовом."""
        filters = dict(filters)
        company_id = filters.pop("company_id", None)
        query = await super()._apply_filters(query, filters, current_user_id)
        if company_id is not None:
            query = (
                query.join(QuestionCompany, QuestionCompany.question_id == self.model.id)
                .where(QuestionCompany.company_id == company_id)
            )
        return query

    async def count_filtered(
        self,
        filters: Optional[Dict[str, Any]] = None,
        current_user: User = None,
    ) -> int:
        """Посчитать количество отфильтрованных записей."""
        try:
            query = select(func.count()).select_from(self.model).where(
                visible_questions_clause(current_user)
            )
            
            filters = _filters_for(current_user, filters)
            if filters:
                query = await self._apply_filters(query, filters, current_user.id)
            
            result = await self.session.execute(query)
            return result.scalar_one()
            
        except SQLAlchemyError as e:
            log.error(f"Ошибка при подсчете {self.model.__name__}: {e}")
            raise

    async def get_questions_list(
        self,
        current_user: User,
        filters: QuestionFilterParams,
        sort: QuestionSortParams,
        pagination: PaginationParams,
    ) -> tuple[List[Question], int]:
        """Получить отфильтрованный список вопросов."""
        try:
            query = select(self.model).where(visible_questions_clause(current_user))
            
            # Применяем фильтры
            if filters:
                query = await self._apply_filters(
                    query, 
                    _filters_for(current_user, filters.get_filters()),
                    current_user_id=current_user.id,
                )
            
            # Применяем сортировку
            query = await self._apply_sorting(
                query, 
                sort.sort_by, 
                sort.sort_dir.value,
            )
            # A unique tie-breaker keeps pagination and the next-question
            # lookup consistent when multiple questions share a sort value.
            query = query.order_by(self.model.id.asc())
            
            # Применяем пагинацию
            if pagination:
                query = query.offset((pagination.page_number - 1) * pagination.limit).limit(pagination.limit)
            
            result = await self.session.execute(query.options(
                answers_loader(current_user),
                selectinload(Question.company_links),
            ))
            question_list = result.scalars().all()
            
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка при фильтрации {self.model.__name__}: {e}")
            raise
        
        total = await self.count_filtered(filters=filters.get_filters(), current_user=current_user)
        
        return question_list, total

    async def get_by_id(
        self, 
        question_id: UUID,
        current_user: User,
    ) -> Optional[Question]:
        """Получение вопроса по ID (только видимого пользователю).
        
        Args:
            question_id: UUID вопроса
            
        Returns:
            Объект Question или None
        """
        try:
            stmt = (
                select(Question)
                .where(
                    Question.id == question_id,
                    visible_questions_clause(current_user),
                )
                .options(
                    answers_loader(current_user),
                    selectinload(Question.company_links),
                )
            )
            result = await self.session.execute(stmt)
            question = result.scalar_one_or_none()
            
            if question:
                log.debug(f"📖 Вопрос найден: {question_id}")
            else:
                log.warning(f"⚠️ Вопрос не найден: {question_id}")
            
            return question
        except Exception as e:
            log.error(f"❌ Ошибка при получении вопроса: {str(e)}")
            raise

    async def get_by_slug(
        self, 
        slug: str,
    ) -> Optional[Question]:
        """Получение вопроса по слагу.
        
        Args:
            slug: Слаг вопроса
            
        Returns:
            Объект Question или None
        """
        try:
            stmt = (
                select(Question)
                .where(Question.slug == slug)
                .options(
                    selectinload(Question.answers),
                    selectinload(Question.company_links),
                )
            )
            result = await self.session.execute(stmt)
            question = result.scalar_one_or_none()
            
            if question:
                log.debug(f"📖 Вопрос найден по слагу: {slug}")
            
            return question
        except Exception as e:
            log.error(f"❌ Ошибка при получении вопроса по слагу: {str(e)}")
            raise

    async def get_by_ids(
        self,
        question_ids: List[str],
    ) -> List[Question]:
        """Получение вопросов по списку ID.
        
        Args:
            question_ids: Список ID вопросов
            
        Returns:
            Список объектов Question
        """
        if not question_ids:
            return []
        
        try:
            # Конвертируем строковые ID в UUID
            uuid_ids = [UUID(id_str) if isinstance(id_str, str) else id_str for id_str in question_ids]
            
            stmt = (
                select(Question)
                .where(Question.id.in_(uuid_ids))
                .options(
                    selectinload(Question.answers),
                    selectinload(Question.company_links),
                )
            )
            result = await self.session.execute(stmt)
            questions = result.scalars().all()
            
            log.debug(f"📖 Найдено {len(questions)} вопросов из {len(question_ids)} запрошенных")
            return questions
        except Exception as e:
            log.error(f"❌ Ошибка при получении вопросов по ID: {str(e)}")
            raise

    async def get_by_category_id(
        self,
        category_id: UUID,
    ) -> List[Question]:
        """Получение вопросов по категории.
        
        Args:
            category_id: ID категории
            
        Returns:
            Список объектов Question
        """
        try:
            stmt = (
                select(Question)
                .where(Question.category_id == category_id)
                .order_by(Question.created_at.desc())
                .options(
                    selectinload(Question.answers),
                    selectinload(Question.company_links),
                )
            )
            result = await self.session.execute(stmt)
            questions = result.scalars().all()
            
            log.debug(f"📖 Найдено {len(questions)} вопросов для категории {category_id}")
            return questions
        except Exception as e:
            log.error(f"❌ Ошибка при получении вопросов по категории: {str(e)}")
            raise

    async def update(
        self, 
        question_id: UUID,
        current_user: User,
        **kwargs
    ) -> Optional[Question]:
        """Обновление вопроса.
        
        Args:
            question_id: UUID вопроса
            **kwargs: Поля для обновления
            
        Returns:
            Обновленный объект Question или None
        """
        try:
            question = await self.get_by_id(question_id, current_user)
            
            if not question:
                log.warning(f"⚠️ Вопрос не найден для обновления: {question_id}")
                return None
            
            # Связи с компаниями обновляются отдельно от скалярных полей.
            company_ids = kwargs.pop("company_ids", None)
            kwargs.pop("company_id", None)

            for key, value in kwargs.items():
                if value is not None and hasattr(question, key):
                    setattr(question, key, value)
            
            await self.session.flush()
            if company_ids is not None:
                await self._sync_company_links(question, company_ids)
            log.info(f"✅ Вопрос обновлен: {question_id}")
            return question
        except Exception as e:
            log.error(f"❌ Ошибка при обновлении вопроса: {str(e)}")
            raise

    async def delete(
        self, 
        question_id: UUID,
    ) -> bool:
        """Удаление вопроса.
        
        Args:
            question_id: UUID вопроса
            
        Returns:
            True если вопрос удален, False если не найден
        """
        try:
            stmt = delete(Question).where(Question.id == question_id)
            result = await self.session.execute(stmt)
            
            if result.rowcount > 0:
                log.info(f"✅ Вопрос удален: {question_id}")
                return True
            else:
                log.warning(f"⚠️ Вопрос не найден для удаления: {question_id}")
                return False
        except Exception as e:
            log.error(f"❌ Ошибка при удалении вопроса: {str(e)}")
            raise
