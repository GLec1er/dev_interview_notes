"""Личный прогресс одним запросом."""

from uuid import UUID

from sqlalchemy import func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.auth import User
from app.db.models.question import Question
from app.db.models.question_utils import QuestionCompletion, QuestionFavorite
from app.repositories.question import visible_questions_clause


async def get_progress_ids(session: AsyncSession, user: User) -> dict[str, list[UUID]]:
    """Идентификаторы по степени знания и избранное, только по вопросам, видимым пользователю.

    Ключи: ``passed``, ``partial``, ``failed``, ``favorite`` и ``due`` — вопросы, которые пора
    повторить (они же есть и в своём уровне).
    """
    mine = (QuestionCompletion.user_id == user.id, visible_questions_clause(user))
    joined = (Question, Question.id == QuestionCompletion.question_id)
    completed = (
        select(QuestionCompletion.level.label("kind"), QuestionCompletion.question_id.label("qid"))
        .join(*joined)
        .where(*mine)
    )
    due = (
        select(literal("d").label("kind"), QuestionCompletion.question_id.label("qid"))
        .join(*joined)
        .where(*mine, QuestionCompletion.next_review_at <= func.now())
    )
    favorites = (
        select(literal("f").label("kind"), QuestionFavorite.question_id.label("qid"))
        .join(Question, Question.id == QuestionFavorite.question_id)
        .where(QuestionFavorite.user_id == user.id, visible_questions_clause(user))
    )
    rows = (await session.execute(union_all(completed, due, favorites))).all()
    result: dict[str, list[UUID]] = {
        "passed": [],
        "partial": [],
        "failed": [],
        "due": [],
        "favorite": [],
    }
    kinds = {"f": "favorite", "d": "due"}
    for kind, qid in rows:
        result[kinds.get(kind, kind)].append(qid)
    return result
