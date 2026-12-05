"""Личный прогресс одним запросом."""

from sqlalchemy import String, func, literal, null, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.auth import User
from app.db.models.question import Question
from app.db.models.question_utils import QuestionCompletion, QuestionFavorite
from app.db.models.roadmap_link_mark import RoadmapLinkMark
from app.repositories.question import visible_questions_clause


async def get_progress_ids(session: AsyncSession, user: User) -> dict[str, list]:
    """Идентификаторы по степени знания и избранное, только по вопросам, видимым пользователю.

    Ключи: ``passed``, ``partial``, ``failed``, ``favorite`` и ``due`` — вопросы, которые пора
    повторить (они же есть и в своём уровне); ``links`` — ссылки шагов роадмапов, отмеченных
    вручную (главы симулятора). Всё одним запросом.
    """
    no_link = null().cast(String).label("link")
    mine = (QuestionCompletion.user_id == user.id, visible_questions_clause(user))
    joined = (Question, Question.id == QuestionCompletion.question_id)
    completed = (
        select(
            QuestionCompletion.level.label("kind"),
            QuestionCompletion.question_id.label("qid"),
            no_link,
        )
        .join(*joined)
        .where(*mine)
    )
    due = (
        select(literal("d").label("kind"), QuestionCompletion.question_id.label("qid"), no_link)
        .join(*joined)
        .where(*mine, QuestionCompletion.next_review_at <= func.now())
    )
    favorites = (
        select(literal("f").label("kind"), QuestionFavorite.question_id.label("qid"), no_link)
        .join(Question, Question.id == QuestionFavorite.question_id)
        .where(QuestionFavorite.user_id == user.id, visible_questions_clause(user))
    )
    links = select(
        literal("l").label("kind"),
        null().cast(QuestionCompletion.question_id.type).label("qid"),
        RoadmapLinkMark.link.label("link"),
    ).where(RoadmapLinkMark.user_id == user.id)
    rows = (await session.execute(union_all(completed, due, favorites, links))).all()
    result: dict[str, list] = {
        "passed": [],
        "partial": [],
        "failed": [],
        "due": [],
        "favorite": [],
        "links": [],
    }
    kinds = {"f": "favorite", "d": "due"}
    for kind, qid, link in rows:
        if kind == "l":
            result["links"].append(link)
        else:
            result[kinds.get(kind, kind)].append(qid)
    result["links"].sort()
    return result
