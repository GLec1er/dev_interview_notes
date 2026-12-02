"""Репозиторий для работы с избранными вопросами."""

from uuid import UUID

from sqlalchemy import Row, case, delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.loggers import log
from app.db.models.question import Category, DifficultyQuestionLevel, Question
from app.db.models.question_utils import QuestionFavorite
from app.repositories.base import BaseRepository
from app.schemas.base import PaginationParams
from app.utils.search import ESCAPE_CHAR, like_pattern


class QuestionFavoriteRepository(BaseRepository[QuestionFavorite, dict, dict]):
    """Репозиторий для работы с избранными вопросами в БД."""

    def __init__(self, session: AsyncSession):
        super().__init__(QuestionFavorite, session)

    async def question_visible(self, question_id: UUID, user) -> bool:
        """Вопрос существует и виден пользователю (для не-админа черновик == не найден)."""
        from app.db.models.question import Question
        from app.repositories.question import visible_questions_clause

        return (
            await self.session.scalar(
                select(Question.id).where(
                    Question.id == question_id, visible_questions_clause(user)
                )
            )
        ) is not None

    async def add_to_favorites(self, user_id: UUID, question_id: UUID) -> bool:
        """Добавить вопрос в избранное; идемпотентно, в том числе при параллельных запросах.

        Returns:
            True, если запись создана этим вызовом; False, если уже была.
        """
        result = await self.session.execute(
            pg_insert(QuestionFavorite)
            .values(user_id=user_id, question_id=question_id)
            .on_conflict_do_nothing(index_elements=["user_id", "question_id"])
        )
        created = bool(result.rowcount)
        if created:
            log.info(f"✅ Вопрос {question_id} добавлен в избранное для пользователя {user_id}")
        return created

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
        stmt = delete(QuestionFavorite).where(
            (QuestionFavorite.user_id == user_id) & (QuestionFavorite.question_id == question_id)
        )
        result = await self.session.execute(stmt)

        if result.rowcount > 0:
            log.info(f"✅ Вопрос {question_id} удален из избранного пользователя {user_id}")
            return True
        else:
            log.warning(f"⚠️ Вопрос {question_id} не был в избранном пользователя {user_id}")
            return False

    async def get_favorite(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> QuestionFavorite | None:
        """Получить запись избранного вопроса.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            Объект QuestionFavorite или None
        """
        stmt = select(QuestionFavorite).where(
            (QuestionFavorite.user_id == user_id) & (QuestionFavorite.question_id == question_id)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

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
        favorite = await self.get_favorite(user_id, question_id)
        return favorite is not None

    async def get_user_favorite_questions(
        self,
        user_id: UUID,
        pagination: PaginationParams | None = None,
        q: str | None = None,
        category_id: UUID | None = None,
        sort_by: str = "added_at",
        sort_dir: str = "desc",
        current_user=None,
    ) -> tuple[list[Row], int]:
        """Избранное одной проекцией с ``count(*) OVER()``: без ORM-сущностей и связей."""
        conditions = [QuestionFavorite.user_id == user_id]
        if current_user is not None:
            from app.repositories.question import visible_questions_clause

            conditions.append(visible_questions_clause(current_user))
        if q and q.strip():
            conditions.append(Question.title.ilike(like_pattern(q), escape=ESCAPE_CHAR))
        if category_id:
            conditions.append(Question.category_id == category_id)
        difficulty_order = case(
            (Question.difficulty == DifficultyQuestionLevel.EASY, 1),
            (Question.difficulty == DifficultyQuestionLevel.MEDIUM, 2),
            (Question.difficulty == DifficultyQuestionLevel.HARD, 3),
            else_=4,
        )
        sort_column = {
            "added_at": QuestionFavorite.added_at,
            "title": Question.title,
            "difficulty": difficulty_order,
        }.get(sort_by, QuestionFavorite.added_at)
        order = sort_column.asc() if sort_dir == "asc" else sort_column.desc()
        stmt = (
            select(
                QuestionFavorite.id.label("favorite_id"),
                QuestionFavorite.question_id,
                QuestionFavorite.user_id,
                QuestionFavorite.added_at,
                Question.title.label("question_title"),
                Question.difficulty.label("question_difficulty"),
                Question.category_id.label("question_category_id"),
                Category.name.label("question_category_name"),
                func.count().over().label("total_count"),
            )
            .select_from(QuestionFavorite)
            .join(Question, Question.id == QuestionFavorite.question_id)
            .join(Category, Category.id == Question.category_id)
            .where(*conditions)
            .order_by(order, QuestionFavorite.id.asc())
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
                    .select_from(QuestionFavorite)
                    .join(Question, Question.id == QuestionFavorite.question_id)
                    .join(Category, Category.id == Question.category_id)
                    .where(*conditions)
                )
                or 0
            )
        else:
            total = 0
        return list(rows), total
