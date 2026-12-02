"""Репозиторий для работы с отметками выполнения вопросов."""

from typing import Any
from uuid import UUID

from sqlalchemy import and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.loggers import log
from app.db.models.auth import User
from app.db.models.question import Category, Question
from app.db.models.question_utils import QuestionCompletion
from app.repositories.base import BaseRepository
from app.repositories.question import visible_questions_clause


class QuestionCompletionRepository(BaseRepository[QuestionCompletion, dict, dict]):
    """Репозиторий для работы с отметками выполнения вопросов в БД."""

    def __init__(self, session: AsyncSession):
        super().__init__(QuestionCompletion, session)

    async def question_visible(self, question_id: UUID, user) -> bool:
        """Вопрос существует и виден пользователю (для не-админа черновик == не найден)."""
        return (
            await self.session.scalar(
                select(Question.id).where(
                    Question.id == question_id, visible_questions_clause(user)
                )
            )
        ) is not None

    async def mark_question_complete(self, user_id: UUID, question_id: UUID) -> bool:
        """Отметить вопрос выполненным; идемпотентно, в том числе при параллельных запросах.

        Returns:
            True, если запись создана этим вызовом; False, если отметка уже была.
        """
        result = await self.session.execute(
            pg_insert(QuestionCompletion)
            .values(user_id=user_id, question_id=question_id)
            .on_conflict_do_nothing(index_elements=["user_id", "question_id"])
        )
        created = bool(result.rowcount)
        if created:
            log.info(f"✅ Вопрос {question_id} отмечен как выполненный для пользователя {user_id}")
        return created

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
        stmt = delete(QuestionCompletion).where(
            (QuestionCompletion.user_id == user_id)
            & (QuestionCompletion.question_id == question_id)
        )
        result = await self.session.execute(stmt)

        if result.rowcount > 0:
            log.info(
                f"✅ Отметка выполнения удалена для вопроса {question_id} пользователя {user_id}"
            )
            return True
        else:
            log.warning(
                f"⚠️ Отметка выполнения не найдена для вопроса {question_id} пользователя {user_id}"
            )
            return False

    async def get_completion(
        self,
        user_id: UUID,
        question_id: UUID,
    ) -> QuestionCompletion | None:
        """Получить отметку выполнения вопроса.

        Args:
            user_id: UUID пользователя
            question_id: UUID вопроса

        Returns:
            Объект QuestionCompletion или None
        """
        stmt = select(QuestionCompletion).where(
            (QuestionCompletion.user_id == user_id)
            & (QuestionCompletion.question_id == question_id)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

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
        completion = await self.get_completion(user_id, question_id)
        return completion is not None

    async def get_user_completion_stats(self, user: User) -> dict[str, Any]:
        """Статистика выполнения одним запросом.

        Знаменатель и числитель считаются по одному набору «видимых вопросов»
        (``visible_questions_clause``), поэтому процент не превышает 100.
        """
        rows = (
            await self.session.execute(
                select(
                    Question.difficulty,
                    func.count(Question.id),
                    func.count(QuestionCompletion.id),
                )
                .select_from(Question)
                .outerjoin(
                    QuestionCompletion,
                    and_(
                        QuestionCompletion.question_id == Question.id,
                        QuestionCompletion.user_id == user.id,
                    ),
                )
                .where(visible_questions_clause(user))
                .group_by(Question.difficulty)
            )
        ).all()
        total = {"easy": 0, "medium": 0, "hard": 0}
        done = {"easy": 0, "medium": 0, "hard": 0}
        for difficulty, count, completed in rows:
            key = difficulty.value if hasattr(difficulty, "value") else difficulty
            total[key], done[key] = count, completed
        all_total, all_done = sum(total.values()), sum(done.values())
        return {
            "total": all_total,
            "total_completed": all_done,
            "total_easy": total["easy"],
            "easy_completed": done["easy"],
            "total_medium": total["medium"],
            "medium_completed": done["medium"],
            "total_hard": total["hard"],
            "hard_completed": done["hard"],
            "overall_percentage": percentage(all_done, all_total),
        }

    async def get_user_completion_stats_by_category(self, user: User) -> list[dict[str, Any]]:
        """Выполнение по категориям одним GROUP BY (только категории с видимыми вопросами)."""
        stmt = (
            select(
                Category.id,
                Category.name,
                func.count(Question.id).label("total_count"),
                func.count(QuestionCompletion.id).label("completed_count"),
            )
            .select_from(Category)
            .join(
                Question, and_(Question.category_id == Category.id, visible_questions_clause(user))
            )
            .outerjoin(
                QuestionCompletion,
                and_(
                    QuestionCompletion.question_id == Question.id,
                    QuestionCompletion.user_id == user.id,
                ),
            )
            .group_by(Category.id, Category.name)
            .order_by(Category.name, Category.id)
        )
        rows = (await self.session.execute(stmt)).all()
        return [
            {
                "category_id": str(category_id),
                "category_name": name,
                "completed_count": completed,
                "total_count": total,
                "percentage": percentage(completed, total),
            }
            for category_id, name, total, completed in rows
        ]


def percentage(done: int, total: int) -> float:
    """Процент выполнения, не больше 100 и 0 при пустом знаменателе."""
    if total <= 0:
        return 0.0
    return round(min(done, total) / total * 100, 2)
