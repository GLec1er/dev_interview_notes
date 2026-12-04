"""Личный прогресс одним запросом."""

from uuid import UUID

from sqlalchemy import literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.auth import User
from app.db.models.question import Question
from app.db.models.question_utils import QuestionCompletion, QuestionFavorite
from app.repositories.question import visible_questions_clause


async def get_progress_ids(session: AsyncSession, user: User) -> dict[str, list[UUID]]:
    """Идентификаторы по степени знания и избранное, только по вопросам, видимым пользователю.

    Ключи: ``passed``, ``partial``, ``failed``, ``favorite``.
    """
    completed = (
        select(QuestionCompletion.level.label("kind"), QuestionCompletion.question_id.label("qid"))
        .join(Question, Question.id == QuestionCompletion.question_id)
        .where(QuestionCompletion.user_id == user.id, visible_questions_clause(user))
    )
    favorites = (
        select(literal("f").label("kind"), QuestionFavorite.question_id.label("qid"))
        .join(Question, Question.id == QuestionFavorite.question_id)
        .where(QuestionFavorite.user_id == user.id, visible_questions_clause(user))
    )
    rows = (await session.execute(union_all(completed, favorites))).all()
    result: dict[str, list[UUID]] = {"passed": [], "partial": [], "failed": [], "favorite": []}
    for kind, qid in rows:
        result["favorite" if kind == "f" else kind].append(qid)
    return result
