"""Удобства для регулярных занятий: заметки, цель на день и серия, история оценок."""

from uuid import UUID

from fastapi import APIRouter

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.study import (
    ActivityResponse,
    DailyGoalRequest,
    NoteRequest,
    NoteResponse,
    NotesListResponse,
    QuestionHistoryResponse,
    StreakResponse,
)
from app.services import study
from app.services.auth import CurrentActiveUser

router = APIRouter(prefix=settings.app.api_prefix, tags=["Study"])

_read_questions = require_access(
    required_role=UserRole.USER,
    required_permission=Permission.READ,
    resource_type=ResourceType.QUESTION,
)


@router.get(
    "/me/notes",
    response_model=NotesListResponse,
    description="Личные заметки к вопросам (только по видимым вопросам), свежие сверху",
    dependencies=[_read_questions],
)
async def list_my_notes(current_user: CurrentActiveUser, session: SessionDep):
    return NotesListResponse(items=await study.list_notes(session, current_user))


@router.put(
    "/questions/{question_id}/note",
    response_model=NoteResponse,
    description="Сохранить личную заметку к вопросу; пустой текст удаляет заметку",
    dependencies=[_read_questions],
)
async def save_my_note(
    question_id: UUID, body: NoteRequest, current_user: CurrentActiveUser, session: SessionDep
):
    return await study.save_note(session, current_user, question_id, body.text)


@router.get(
    "/questions/{question_id}/history",
    response_model=QuestionHistoryResponse,
    description=(
        "История оценок вопроса: каждая засчитанная отметка с баллом ИИ-проверки, "
        "если оценка поставлена по её итогам"
    ),
    dependencies=[_read_questions],
)
async def get_my_history(question_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    return QuestionHistoryResponse(
        items=await study.get_history(session, current_user, question_id)
    )


@router.get(
    "/me/streak",
    response_model=StreakResponse,
    description="Цель на день, сколько вопросов оценено сегодня и серия дней (день — по Москве)",
    dependencies=[_read_questions],
)
async def get_my_streak(current_user: CurrentActiveUser, session: SessionDep):
    return await study.get_streak(session, current_user)


@router.get(
    "/me/activity",
    response_model=ActivityResponse,
    description=(
        "Аналитика для профиля: оценки по дням за 26 недель, итоги за всё время "
        "и средний балл ИИ-проверок (день — по Москве)"
    ),
    dependencies=[_read_questions],
)
async def get_my_activity(current_user: CurrentActiveUser, session: SessionDep):
    return await study.get_activity(session, current_user)


@router.put(
    "/me/daily-goal",
    response_model=StreakResponse,
    description="Поставить цель на день (1..100 вопросов) или убрать её (null)",
    dependencies=[_read_questions],
)
async def set_my_daily_goal(
    body: DailyGoalRequest, current_user: CurrentActiveUser, session: SessionDep
):
    return await study.set_daily_goal(session, current_user, body.daily_goal)
