"""Репозиторий для работы с категориями."""

from typing import List, Optional
from uuid import UUID

from sqlalchemy import func, select, delete, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import SQLAlchemyError

from app.db.models.question import Category, Question, RoadmapItem
from app.core.loggers import log
from app.repositories.base import BaseRepository
from app.schemas.base import PaginationParams
from app.schemas.category import CategoryCreate, CategoryUpdate


class CategoryRepository(BaseRepository[Category, CategoryCreate, CategoryUpdate]):
    """Репозиторий для работы с категориями в БД."""

    def __init__(self, session: AsyncSession):
        super().__init__(Category, session)

    async def get_many(
        self,
        pagination: PaginationParams,
        include_inactive: bool = False,
        current_user_id: Optional[UUID] = None,
    ) -> tuple[List[Category], int]:
        """Получить список категорий.
        
        Args:
            pagination: Параметры пагинации
            include_inactive: Включать неактивные категории
            
        Returns:
            Кортеж (список категорий, общее количество)
        """
        try:
            # Подсчет общего количества
            count_query = select(func.count()).select_from(Category)
            if not include_inactive:
                count_query = count_query.where(Category.is_active == True)
            
            total_result = await self.session.execute(count_query)
            total = total_result.scalar_one()

            # Получение данных с пагинацией
            query = select(Category)
            if not include_inactive:
                query = query.where(Category.is_active == True)
            
            query = query.order_by(Category.name)
            
            if pagination:
                query = query.offset((pagination.page_number - 1) * pagination.limit)
                query = query.limit(pagination.limit)
            
            result = await self.session.execute(query)
            categories = result.scalars().all()
            
            return categories, total
            
        except SQLAlchemyError as e:
            log.error(f"Ошибка при получении списка категорий: {e}")
            raise

    async def get_by_id(self, category_id: UUID) -> Optional[Category]:
        """Получение категории по ID.
        
        Args:
            category_id: UUID категории
            
        Returns:
            Объект Category или None
        """
        try:
            stmt = select(Category).where(Category.id == category_id)
            result = await self.session.execute(stmt)
            category = result.scalar_one_or_none()
            
            if category:
                log.debug(f"📖 Категория найдена: {category_id}")
            else:
                log.warning(f"⚠️ Категория не найдена: {category_id}")
            
            return category
        except Exception as e:
            log.error(f"❌ Ошибка при получении категории: {str(e)}")
            raise

    async def get_by_slug(self, slug: str) -> Optional[Category]:
        """Получение категории по слагу.
        
        Args:
            slug: Слаг категории
            
        Returns:
            Объект Category или None
        """
        try:
            stmt = select(Category).where(Category.slug == slug)
            result = await self.session.execute(stmt)
            category = result.scalar_one_or_none()
            
            if category:
                log.debug(f"📖 Категория найдена по слагу: {slug}")
            
            return category
        except Exception as e:
            log.error(f"❌ Ошибка при получении категории по слагу: {str(e)}")
            raise

    async def get_by_name(self, name: str) -> Optional[Category]:
        """Получение категории по имени.
        
        Args:
            name: Название категории
            
        Returns:
            Объект Category или None
        """
        try:
            stmt = select(Category).where(func.lower(Category.name) == name.lower())
            result = await self.session.execute(stmt)
            category = result.scalar_one_or_none()
            
            return category
        except Exception as e:
            log.error(f"❌ Ошибка при получении категории по имени: {str(e)}")
            raise

    async def get_question_count(
        self, 
        category_id: UUID,
        current_user_id: Optional[UUID] = None,
    ) -> int:
        """Получить количество вопросов в категории.
        
        Args:
            category_id: UUID категории
            current_user_id: UUID текущего пользователя (опционально)
            only_my_questions: Если True, считать только вопросы пользователя
        
        Returns:
            Количество вопросов
        """
        try:
            conditions = [
                Question.category_id == category_id,
                Question.is_published == True,
            ]
            
            # Добавляем фильтр по пользователю, если указан
            if current_user_id:
                conditions.append(
                    or_(
                        Question.user_id == current_user_id,
                        Question.user_id.is_(None)
                    )
                )
            
            stmt = select(func.count()).select_from(Question).where(
                *conditions
            )
            result = await self.session.execute(stmt)
            return result.scalar_one()
        except Exception as e:
            log.error(f"❌ Ошибка при подсчете вопросов в категории: {str(e)}")
            raise

    async def update(
        self,
        category_id: UUID,
        **kwargs,
    ) -> Optional[Category]:
        """Обновление категории.
        
        Args:
            category_id: UUID категории
            **kwargs: Поля для обновления
            
        Returns:
            Обновленный объект Category или None
        """
        try:
            category = await self.get_by_id(category_id)
            
            if not category:
                log.warning(f"⚠️ Категория не найдена для обновления: {category_id}")
                return None
            
            for key, value in kwargs.items():
                if value is not None and hasattr(category, key):
                    setattr(category, key, value)
            
            await self.session.flush()
            log.info(f"✅ Категория обновлена: {category_id}")
            return category
        except Exception as e:
            log.error(f"❌ Ошибка при обновлении категории: {str(e)}")
            raise

    async def count_dependents(self, category_id: UUID) -> tuple[int, int]:
        """Все вопросы (включая черновики) и шаги роадмапов, ссылающиеся на категорию."""
        questions = await self.session.scalar(
            select(func.count()).select_from(Question).where(Question.category_id == category_id)
        )
        steps = await self.session.scalar(
            select(func.count()).select_from(RoadmapItem).where(RoadmapItem.category_id == category_id)
        )
        return questions or 0, steps or 0

    async def delete(self, category_id: UUID) -> bool:
        """Удаление категории (вопросы не трогаем: проверка зависимостей в сервисе).

        Returns:
            True если категория удалена, False если не найдена
        """
        try:
            stmt = delete(Category).where(Category.id == category_id)
            result = await self.session.execute(stmt)
            
            if result.rowcount > 0:
                log.info(f"✅ Категория удалена: {category_id}")
                return True
            else:
                log.warning(f"⚠️ Категория не найдена для удаления: {category_id}")
                return False
        except Exception as e:
            log.error(f"❌ Ошибка при удалении категории: {str(e)}")
            raise

    async def get_categories_for_question(
        self, 
        question_id: UUID,
    ) -> List[Category]:
        """Получить категории для вопроса.
        
        Args:
            question_id: UUID вопроса
            
        Returns:
            Список категорий
        """
        try:
            stmt = (
                select(Category)
                .join(Question, Category.id == Question.category_id)
                .where(Question.id == question_id)
            )
            result = await self.session.execute(stmt)
            return result.scalars().all()
        except Exception as e:
            log.error(f"❌ Ошибка при получении категорий для вопроса: {str(e)}")
            raise
