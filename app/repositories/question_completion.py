"""Репозиторий для работы с отметками выполнения вопросов."""

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import and_, case, delete, extract, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.loggers import log
from app.db.models.auth import User
from app.db.models.question import Category, Question
from app.db.models.question_utils import PASSED, QuestionAttempt, QuestionCompletion
from app.repositories.base import BaseRepository
from app.repositories.question import visible_questions_clause
from app.services.spaced_repetition import ReviewState, schedule

#: Вклад оценки в готовность, пока срок повторения не прошёл.
LEVEL_WEIGHT = {PASSED: 1.0, "partial": 0.5, "failed": 0.0}


def strength_expr():
    """Насколько вопрос «держится» сейчас, 0..1 (NULL — отметки нет).

    До срока повторения — вес оценки. После срока знание тает вдвое за каждый пропущенный
    интервал: ``0.5 ** (просрочка / интервал)``. Ответ, повторённый через 7 дней, но
    просроченный на неделю, весит 0.5; на две недели — 0.25.
    """
    weight = case(
        *((QuestionCompletion.level == lvl, w) for lvl, w in LEVEL_WEIGHT.items()), else_=0.0
    )
    overdue = extract("epoch", func.now() - QuestionCompletion.next_review_at)
    interval = func.greatest(
        extract("epoch", QuestionCompletion.next_review_at - QuestionCompletion.completed_at),
        86400,
    )
    decay = case(
        (
            and_(
                QuestionCompletion.next_review_at.is_not(None),
                QuestionCompletion.next_review_at < func.now(),
            ),
            func.power(0.5, overdue / interval),
        ),
        else_=1.0,
    )
    return weight * decay


def due_clause():
    """Отметка, которую пора повторить (срок наступил)."""
    return QuestionCompletion.next_review_at <= func.now()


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

    async def mark_question_complete(self, user_id: UUID, question_id: UUID) -> None:
        """Отметить вопрос пройденным (идемпотентно); «частично»/«не прошёл» меняется на passed."""
        await self.set_level(user_id, question_id, PASSED)

    async def set_level(
        self,
        user_id: UUID,
        question_id: UUID,
        level: str,
        now: datetime | None = None,
        hints: int = 0,
    ) -> datetime | None:
        """Поставить оценку и назначить следующее повторение; вернуть его срок.

        Строка блокируется (``FOR UPDATE``), поэтому параллельные запросы не продвинут серию
        дважды. Повторная та же оценка до срока ничего не меняет и в историю не пишется.
        """
        now = now or datetime.now(timezone.utc)
        row = await self._locked(user_id, question_id)
        if row is None:
            first = schedule(None, level, now)
            assert first is not None
            inserted = await self.session.scalar(
                pg_insert(QuestionCompletion)
                .values(
                    user_id=user_id,
                    question_id=question_id,
                    level=first.level,
                    stage=first.stage,
                    next_review_at=first.next_review_at,
                    completed_at=now,
                )
                .on_conflict_do_nothing(index_elements=["user_id", "question_id"])
                .returning(QuestionCompletion.id)
            )
            if inserted is not None:
                self._log_attempt(user_id, question_id, level, now, hints)
                return first.next_review_at
            # параллельный запрос успел вставить строку — дальше как с существующей
            row = await self._locked(user_id, question_id)
            assert row is not None

        prev = ReviewState(row.level, row.stage, row.next_review_at)
        nxt = schedule(prev, level, now)
        if nxt is None:
            return row.next_review_at
        row.level, row.stage, row.next_review_at = nxt.level, nxt.stage, nxt.next_review_at
        row.completed_at = now
        self._log_attempt(user_id, question_id, level, now, hints)
        log.info(f"✅ Вопрос {question_id}: {level}, повторить {nxt.next_review_at:%Y-%m-%d}")
        return nxt.next_review_at

    async def _locked(self, user_id: UUID, question_id: UUID) -> QuestionCompletion | None:
        return await self.session.scalar(
            select(QuestionCompletion)
            .where(
                QuestionCompletion.user_id == user_id,
                QuestionCompletion.question_id == question_id,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    def _log_attempt(
        self, user_id: UUID, question_id: UUID, level: str, now: datetime, hints: int = 0
    ) -> None:
        self.session.add(
            QuestionAttempt(
                user_id=user_id,
                question_id=question_id,
                level=level,
                hints_used=hints,
                created_at=now,
            )
        )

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
        return completion is not None and completion.level == PASSED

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
                    func.count(QuestionCompletion.id).filter(QuestionCompletion.level == PASSED),
                    func.count(QuestionCompletion.id).filter(QuestionCompletion.level == "partial"),
                    func.count(QuestionCompletion.id).filter(QuestionCompletion.level == "failed"),
                    func.coalesce(func.sum(strength_expr()), 0.0),
                    func.count(QuestionCompletion.id).filter(due_clause()),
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
        partial = failed = due = 0
        strength = 0.0
        for difficulty, count, completed, part, fail, held, due_now in rows:
            key = difficulty.value if hasattr(difficulty, "value") else difficulty
            total[key], done[key] = count, completed
            partial, failed = partial + part, failed + fail
            strength, due = strength + float(held), due + due_now
        all_total, all_done = sum(total.values()), sum(done.values())
        return {
            "total": all_total,
            "total_completed": all_done,
            "total_partial": partial,
            "total_failed": failed,
            "total_easy": total["easy"],
            "easy_completed": done["easy"],
            "total_medium": total["medium"],
            "medium_completed": done["medium"],
            "total_hard": total["hard"],
            "hard_completed": done["hard"],
            "overall_percentage": percentage(all_done, all_total),
            "readiness": readiness(strength, all_total),
            "due_count": due,
        }

    async def get_user_completion_stats_by_category(self, user: User) -> list[dict[str, Any]]:
        """Выполнение по категориям одним GROUP BY (только категории с видимыми вопросами)."""
        stmt = (
            select(
                Category.id,
                Category.name,
                Category.slug,
                func.count(Question.id).label("total_count"),
                func.count(QuestionCompletion.id)
                .filter(QuestionCompletion.level == PASSED)
                .label("completed_count"),
                func.count(QuestionCompletion.id)
                .filter(QuestionCompletion.level == "partial")
                .label("partial_count"),
                func.count(QuestionCompletion.id)
                .filter(QuestionCompletion.level == "failed")
                .label("failed_count"),
                func.coalesce(func.sum(strength_expr()), 0.0).label("strength"),
                func.count(QuestionCompletion.id).filter(due_clause()).label("due_count"),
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
            .group_by(Category.id, Category.name, Category.slug)
            .order_by(Category.name, Category.id)
        )
        rows = (await self.session.execute(stmt)).all()
        return [
            {
                "category_id": str(category_id),
                "category_name": name,
                "category_slug": slug,
                "completed_count": completed,
                "partial_count": partial,
                "failed_count": failed,
                "total_count": total,
                "percentage": percentage(completed, total),
                "readiness": readiness(float(strength), total),
                "due_count": due,
            }
            for category_id, name, slug, total, completed, partial, failed, strength, due in rows
        ]


def percentage(done: int, total: int) -> float:
    """Процент выполнения, не больше 100 и 0 при пустом знаменателе."""
    if total <= 0:
        return 0.0
    return round(min(done, total) / total * 100, 2)


def readiness(strength: float, total: int) -> float:
    """Готовность, %: сумма «силы» ответов (см. ``strength_expr``) от числа вопросов."""
    if total <= 0:
        return 0.0
    return round(min(strength, total) / total * 100, 1)
