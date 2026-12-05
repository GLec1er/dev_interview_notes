"""Собеседование «как в компании X на грейд Y»: план, ответы, отчёт и история."""

from uuid import UUID

from fastapi import APIRouter, Query

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.mock_interview import (
    Grade,
    MockAnswerUpdate,
    MockInterviewCreate,
    MockInterviewOut,
    MockInterviewPreview,
    MockInterviewSummary,
    MockQuestionOut,
    MockReport,
)
from app.services import mock_interview
from app.services.auth import CurrentActiveUser

router = APIRouter(prefix=settings.app.api_prefix, tags=["Mock interviews"])

_read_questions = require_access(
    required_role=UserRole.USER,
    required_permission=Permission.READ,
    resource_type=ResourceType.QUESTION,
)


@router.get(
    "/companies/{company_id}/mock-interviews/preview",
    response_model=MockInterviewPreview,
    description="Состав собеседования по грейду до старта: свои вопросы компании и похожие",
    dependencies=[_read_questions],
)
async def preview_mock_interview(
    company_id: UUID,
    current_user: CurrentActiveUser,
    session: SessionDep,
    grade: Grade = Query(...),
):
    return await mock_interview.preview(session, current_user, company_id, grade)


@router.post(
    "/companies/{company_id}/mock-interviews",
    response_model=MockInterviewOut,
    status_code=201,
    description=(
        "Начать собеседование «как в компании на грейд»: сервер подбирает вопросы "
        "(свои вопросы компании, при нехватке — похожие из банка) и лимиты времени"
    ),
    dependencies=[_read_questions],
)
async def create_mock_interview(
    company_id: UUID,
    body: MockInterviewCreate,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    return await mock_interview.create(session, current_user, company_id, body)


@router.get(
    "/companies/{company_id}/mock-interviews",
    response_model=list[MockInterviewSummary],
    description="История собеседований пользователя по компании (последние 20)",
    dependencies=[_read_questions],
)
async def list_mock_interviews(
    company_id: UUID, current_user: CurrentActiveUser, session: SessionDep
):
    return await mock_interview.history(session, current_user, company_id)


@router.get(
    "/mock-interviews/{interview_id}",
    response_model=MockInterviewOut,
    description="Собеседование: план вопросов, лимиты времени и итоги по вопросам",
    dependencies=[_read_questions],
)
async def get_mock_interview(
    interview_id: UUID, current_user: CurrentActiveUser, session: SessionDep
):
    return await mock_interview.get(session, current_user, interview_id)


@router.put(
    "/mock-interviews/{interview_id}/questions/{question_id}",
    response_model=MockQuestionOut,
    description=(
        "Итог по вопросу: проверка ИИ (балл сервер считает сам), балл конструктора или "
        "самооценка, время на ответ. Текст ответа не передаётся и не хранится."
    ),
    responses={409: {"description": "Собеседование уже завершено"}},
    dependencies=[_read_questions],
)
async def save_mock_answer(
    interview_id: UUID,
    question_id: UUID,
    body: MockAnswerUpdate,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    return await mock_interview.save_answer(session, current_user, interview_id, question_id, body)


@router.post(
    "/mock-interviews/{interview_id}/extend",
    response_model=MockInterviewOut,
    description="«Ещё 10 минут» к общему лимиту времени (не больше 30 минут сверху)",
    responses={409: {"description": "Лимит продлений исчерпан или собеседование завершено"}},
    dependencies=[_read_questions],
)
async def extend_mock_interview(
    interview_id: UUID, current_user: CurrentActiveUser, session: SessionDep
):
    return await mock_interview.extend(session, current_user, interview_id)


@router.post(
    "/mock-interviews/{interview_id}/finish",
    response_model=MockReport,
    description="Завершить собеседование и получить отчёт",
    dependencies=[_read_questions],
)
async def finish_mock_interview(
    interview_id: UUID, current_user: CurrentActiveUser, session: SessionDep
):
    return await mock_interview.finish(session, current_user, interview_id)


@router.get(
    "/mock-interviews/{interview_id}/report",
    response_model=MockReport,
    description=("Отчёт: вердикт по грейду, средний итог, слабые темы, что повторить, время"),
    dependencies=[_read_questions],
)
async def get_mock_report(interview_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    return await mock_interview.report(session, current_user, interview_id)
