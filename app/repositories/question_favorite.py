"""Репозиторий для работы с избранными вопросами."""

from typing import Optional, List, Dict, Any
from uuid import UUID

from sqlalchemy import case, func, select, delete
from app.db.models.question import DifficultyQuestionLevel, Question
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import SQLAlchemyError

from app.db.models.auth import User
from app.db.models.question_utils import QuestionFavorite
from app.repositories.question import ensure_question_visible, visible_questions_clause
from app.core.loggers import log
from app.repositories.base import BaseRepository
from app.schemas.base import PaginationParams


class QuestionFavoriteRepository(
    BaseRepository[
        QuestionFavorite, 
        dict, 
        dict
    ]
):
    """Репозиторий для работы с избранными вопросами в БД."""

    def __init__(self, session: AsyncSession):
        super().__init__(QuestionFavorite, session)
    
    async def add_to_favorites(
        self,
        user_id: UUID,
        question_id: UUID,
        current_user: Optional[User] = None,
    ) -> Optional[QuestionFavorite]:
        """Добавить вопрос в избранное (вопрос должен быть виден current_user).
        
        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса
            
        Returns:
            Объект QuestionFavorite или None если уже в избранном
        """
        try:
            if current_user is not None:
                await ensure_question_visible(self.session, question_id, current_user)
            # Проверяем, не в избранном ли уже вопрос
            existing = await self.get_favorite(user_id, question_id)
            if existing:
                log.warning(f"⚠️ Вопрос {question_id} уже в избранном у пользователя {user_id}")
                return existing
            
            # Создаем новую запись
            favorite = QuestionFavorite(
                user_id=user_id,
                question_id=question_id,
            )
            self.session.add(favorite)
            await self.session.flush()
            
            log.info(f"✅ Вопрос {question_id} добавлен в избранное для пользователя {user_id}")
            return favorite
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка при добавлении вопроса в избранное: {e}")
            raise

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
        try:
            stmt = delete(QuestionFavorite).where(
                (QuestionFavorite.user_id == user_id) &
                (QuestionFavorite.question_id == question_id)
            )
            result = await self.session.execute(stmt)
            
            if result.rowcount > 0:
                log.info(f"✅ Вопрос {question_id} удален из избранного пользователя {user_id}")
                return True
            else:
                log.warning(f"⚠️ Вопрос {question_id} не был в избранном пользователя {user_id}")
                return False
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка при удалении вопроса из избранного: {e}")
            raise

    async def get_favorite(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> Optional[QuestionFavorite]:
        """Получить запись избранного вопроса.
        
        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса
            
        Returns:
            Объект QuestionFavorite или None
        """
        try:
            stmt = select(QuestionFavorite).where(
                (QuestionFavorite.user_id == user_id) &
                (QuestionFavorite.question_id == question_id)
            )
            result = await self.session.execute(stmt)
            return result.scalar_one_or_none()
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка при получении записи избранного: {e}")
            raise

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
        try:
            favorite = await self.get_favorite(user_id, question_id)
            return favorite is not None
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка при проверке избранного вопроса: {e}")
            raise

    async def get_user_favorite_questions(
        self,
        user_id: UUID,
        pagination: Optional[PaginationParams] = None,
        q: Optional[str] = None,
        category_id: Optional[UUID] = None,
        sort_by: str = "added_at",
        sort_dir: str = "desc",
        current_user: Optional[User] = None,
    ) -> tuple[List[QuestionFavorite], int]:
        conditions = [QuestionFavorite.user_id == user_id]
        if current_user is not None:
            conditions.append(visible_questions_clause(current_user))
        if q and q.strip():
            literal = q.strip().replace("/", "//").replace("%", "/%").replace("_", "/_")
            conditions.append(Question.title.ilike(f"%{literal}%", escape="/"))
        if category_id:
            conditions.append(Question.category_id == category_id)
        difficulty_order = case(
            (Question.difficulty == DifficultyQuestionLevel.EASY, 1),
            (Question.difficulty == DifficultyQuestionLevel.MEDIUM, 2),
            (Question.difficulty == DifficultyQuestionLevel.HARD, 3),
            else_=4,
        )
        sort_column = {"added_at": QuestionFavorite.added_at, "title": Question.title,
                       "difficulty": difficulty_order}.get(sort_by, QuestionFavorite.added_at)
        order = sort_column.asc() if sort_dir == "asc" else sort_column.desc()
        stmt = (select(QuestionFavorite).join(Question, Question.id == QuestionFavorite.question_id)
                .where(*conditions).order_by(order, QuestionFavorite.id.asc())
                .options(selectinload(QuestionFavorite.question).selectinload(Question.category)))
        count_stmt = (select(func.count()).select_from(QuestionFavorite)
                      .join(Question, Question.id == QuestionFavorite.question_id).where(*conditions))
        total = (await self.session.execute(count_stmt)).scalar_one()
        if pagination:
            stmt = stmt.offset((pagination.page_number - 1) * pagination.limit).limit(pagination.limit)
        favorites = (await self.session.execute(stmt)).scalars().all()
        return list(favorites), total
