"""Репозиторий для работы с вопросами."""

from typing import Any
from uuid import UUID

from sqlalchemy import delete, exists, func, select, true
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, noload, selectinload

from app.core.errors import NotFoundError
from app.core.loggers import log
from app.db.models.auth import User
from app.db.models.question import (
    Answer,
    Category,
    Company,
    DifficultyQuestionLevel,
    Question,
    QuestionCompany,
)
from app.db.models.question_utils import QuestionCompletion
from app.repositories.base import BaseRepository
from app.schemas.base import PaginationParams
from app.schemas.question import (
    DifficultyFacet,
    QuestionCategoryBrief,
    QuestionCompanyResponse,
    QuestionCreate,
    QuestionFacets,
    QuestionFilterParams,
    QuestionListItem,
    QuestionListItemWithContent,
    QuestionSortParams,
    QuestionUpdate,
)
from app.utils.search import ESCAPE_CHAR, like_pattern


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

    Админ видит всё (в том числе черновики), остальные — только опубликованные.
    Авторство (created_by) видимость не определяет.
    """
    if user.is_admin:
        return true()
    return Question.is_published.is_(True)


def answers_loader(user: User):
    """Подгрузка ответов: не-админу — только опубликованные."""
    # Автор ответа (Answer.user) в ответах API не нужен: не тянем users вместе с ответами
    if user.is_admin:
        return selectinload(Question.answers).options(noload(Answer.user))
    return selectinload(Question.answers.and_(Answer.is_published.is_(True))).options(
        noload(Answer.user)
    )


def _filters_for(user: User, filters: dict[str, Any] | None) -> dict[str, Any]:
    """is_published из query учитывается только для админа."""
    result = dict(filters or {})
    if not user.is_admin:
        result.pop("is_published", None)
    return result


class QuestionRepository(
    BaseRepository[
        Question,  # Модель вопроса
        QuestionCreate,  # Схема создания вопроса
        QuestionUpdate,  # Схема обновления вопроса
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
            if not data.get("position"):
                # вручную созданный вопрос встаёт в конец своей категории
                data["position"] = (
                    await self.session.scalar(
                        select(func.coalesce(func.max(Question.position), 0) + 1).where(
                            Question.category_id == data["category_id"]
                        )
                    )
                    or 1
                )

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
        company_ids: list[UUID],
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
                raise NotFoundError(f"Компании не найдены: {', '.join(missing)}")

        existing = await self.session.execute(
            select(QuestionCompany).where(QuestionCompany.question_id == question.id)
        )
        sources = {link.company_id: link.source_url for link in existing.scalars()}
        await self.session.execute(
            delete(QuestionCompany).where(QuestionCompany.question_id == question.id)
        )
        for cid in unique_ids:
            self.session.add(
                QuestionCompany(
                    question_id=question.id,
                    company_id=cid,
                    source_url=sources.get(cid),
                )
            )
        await self.session.flush()

    def _filter_clauses(
        self,
        current_user: User,
        filters: dict[str, Any],
        skip: tuple[str, ...] = (),
    ) -> list:
        """WHERE-условия списка: видимость + фильтры (без JOIN, поэтому строки не дублируются)."""
        filters = _filters_for(current_user, filters)
        clauses: list = [visible_questions_clause(current_user)]
        if "is_published" not in skip and filters.get("is_published") is not None:
            clauses.append(Question.is_published == filters["is_published"])
        if "difficulty" not in skip and filters.get("difficulty") is not None:
            clauses.append(Question.difficulty == filters["difficulty"])
        if filters.get("category_id") is not None:
            clauses.append(Question.category_id == filters["category_id"])
        if filters.get("q"):
            clauses.append(Question.title.ilike(like_pattern(filters["q"]), escape=ESCAPE_CHAR))
        if filters.get("exclude_inactive_categories"):
            clauses.append(Category.is_active.is_(True))
        if filters.get("company_id") is not None:
            clauses.append(
                exists().where(
                    QuestionCompany.question_id == Question.id,
                    QuestionCompany.company_id == filters["company_id"],
                )
            )
        if filters.get("is_completed") is not None:
            done = exists().where(
                QuestionCompletion.question_id == Question.id,
                QuestionCompletion.user_id == current_user.id,
            )
            clauses.append(done if filters["is_completed"] else ~done)
        return clauses

    async def list_page(
        self,
        clauses: list,
        order_by: list,
        pagination: PaginationParams | None,
        include_content: bool = False,
    ) -> tuple[list[QuestionListItem], int]:
        """Страница вопросов лёгкой проекцией: колонки, без ORM-сущностей и связей.

        Запросов: страница вместе с категорией и общим счётчиком (``count(*) OVER()``),
        затем компании страницы одним запросом.
        """
        columns = [
            Question.id,
            Question.title,
            Question.slug,
            Question.difficulty,
            Question.is_published,
            Question.category_id,
            Question.created_at,
            Question.updated_at,
            Question.created_by,
            Question.source,
            Category.name.label("category_name"),
            Category.slug.label("category_slug"),
            func.count().over().label("total_count"),
        ]
        if include_content:
            columns.append(Question.content)
        stmt = (
            select(*columns)
            .select_from(Question)
            .join(Category, Category.id == Question.category_id)
            .where(*clauses)
            .order_by(*order_by)
        )
        offset = 0
        if pagination:
            offset = (pagination.page_number - 1) * pagination.limit
            stmt = stmt.offset(offset).limit(pagination.limit)
        rows = (await self.session.execute(stmt)).all()

        if rows:
            total = rows[0].total_count
        elif offset:
            # страница за последней: счётчик из пустой страницы недоступен
            total = (
                await self.session.scalar(
                    select(func.count())
                    .select_from(Question)
                    .join(Category, Category.id == Question.category_id)
                    .where(*clauses)
                )
                or 0
            )
        else:
            total = 0

        companies = await self._companies_for([r.id for r in rows])
        item_cls = QuestionListItemWithContent if include_content else QuestionListItem
        items = []
        for r in rows:
            extra = {"content": r.content} if include_content else {}
            items.append(
                item_cls(
                    id=r.id,
                    title=r.title,
                    slug=r.slug,
                    difficulty=r.difficulty,
                    is_published=r.is_published,
                    category_id=r.category_id,
                    created_at=r.created_at,
                    updated_at=r.updated_at,
                    user_id=r.created_by,
                    source=r.source,
                    category=QuestionCategoryBrief(
                        id=r.category_id, name=r.category_name, slug=r.category_slug
                    ),
                    companies=companies.get(r.id, []),
                    **extra,
                )
            )
        return items, total

    async def _companies_for(self, question_ids: list[UUID]) -> dict[UUID, list]:
        if not question_ids:
            return {}
        rows = await self.session.execute(
            select(
                QuestionCompany.question_id,
                Company.id,
                Company.name,
                Company.slug,
                QuestionCompany.source_url,
            )
            .join(Company, Company.id == QuestionCompany.company_id)
            .where(QuestionCompany.question_id.in_(question_ids))
            .order_by(QuestionCompany.created_at, QuestionCompany.company_id)
        )
        result: dict[UUID, list] = {}
        for qid, cid, name, slug, source_url in rows.all():
            result.setdefault(qid, []).append(
                QuestionCompanyResponse(id=cid, name=name, slug=slug, source_url=source_url)
            )
        return result

    async def get_facets(self, current_user: User, filters: QuestionFilterParams) -> QuestionFacets:
        """Счётчики по сложности: те же фильтры, что у списка, кроме самой сложности."""
        clauses = self._filter_clauses(current_user, filters.get_filters(), skip=("difficulty",))
        rows = await self.session.execute(
            select(Question.difficulty, func.count())
            .select_from(Question)
            .join(Category, Category.id == Question.category_id)
            .where(*clauses)
            .group_by(Question.difficulty)
        )
        counts = {DifficultyQuestionLevel(d).value: n for d, n in rows.all()}
        return QuestionFacets(difficulty=DifficultyFacet(**counts))

    async def get_questions_list(
        self,
        current_user: User,
        filters: QuestionFilterParams,
        sort: QuestionSortParams,
        pagination: PaginationParams,
        include_content: bool = False,
    ) -> tuple[list[QuestionListItem], int]:
        """Страница вопросов (без content и answers, если не запрошен include=content)."""
        clauses = self._filter_clauses(current_user, filters.get_filters())
        column = getattr(Question, sort.sort_by)
        direction = column.desc() if sort.sort_dir.value.lower() == "desc" else column.asc()
        # Уникальный tie-breaker: пагинация стабильна при равных значениях сортировки
        return await self.list_page(
            clauses, [direction, Question.id.asc()], pagination, include_content
        )

    async def get_by_id(
        self,
        question_id: UUID,
        current_user: User,
    ) -> Question | None:
        """Получение вопроса по ID (только видимого пользователю).

        Args:
            question_id: UUID вопроса

        Returns:
            Объект Question или None
        """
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

    async def get_by_slug(self, slug: str, current_user: User) -> Question | None:
        """Вопрос по slug (только видимый пользователю) с ответами, категорией и компаниями.

        Запросов: вопрос с категорией, ответы, компании.
        """
        stmt = (
            select(Question)
            .where(Question.slug == slug, visible_questions_clause(current_user))
            .options(
                joinedload(Question.category),
                noload(Question.user),
                noload(Question.company),
                answers_loader(current_user),
                selectinload(Question.company_links),
            )
        )
        return (await self.session.execute(stmt)).unique().scalar_one_or_none()

    async def get_neighbors(self, question: Question, current_user: User) -> dict[str, Any]:
        """Соседи вопроса в категории по ``(position, id)`` среди видимых пользователю: один запрос."""
        order = (Question.position, Question.id)
        ordered = (
            select(
                Question.id.label("id"),
                func.lag(Question.id).over(order_by=order).label("prev_id"),
                func.lag(Question.slug).over(order_by=order).label("prev_slug"),
                func.lead(Question.id).over(order_by=order).label("next_id"),
                func.lead(Question.slug).over(order_by=order).label("next_slug"),
            )
            .where(
                Question.category_id == question.category_id,
                visible_questions_clause(current_user),
            )
            .subquery()
        )
        row = (
            await self.session.execute(select(ordered).where(ordered.c.id == question.id))
        ).one_or_none()
        if row is None:
            return {}
        return {k: getattr(row, k) for k in ("prev_id", "prev_slug", "next_id", "next_slug")}

    async def get_by_ids(
        self,
        question_ids: list[str],
    ) -> list[Question]:
        """Получение вопросов по списку ID.

        Args:
            question_ids: Список ID вопросов

        Returns:
            Список объектов Question
        """
        if not question_ids:
            return []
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

    async def get_by_category_id(
        self,
        category_id: UUID,
    ) -> list[Question]:
        """Получение вопросов по категории.

        Args:
            category_id: ID категории

        Returns:
            Список объектов Question
        """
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

    async def update(self, question_id: UUID, current_user: User, **kwargs) -> Question | None:
        """Обновление вопроса.

        Args:
            question_id: UUID вопроса
            **kwargs: Поля для обновления

        Returns:
            Обновленный объект Question или None
        """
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
        stmt = delete(Question).where(Question.id == question_id)
        result = await self.session.execute(stmt)

        if result.rowcount > 0:
            log.info(f"✅ Вопрос удален: {question_id}")
            return True
        else:
            log.warning(f"⚠️ Вопрос не найден для удаления: {question_id}")
            return False
