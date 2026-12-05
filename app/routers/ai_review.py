"""ИИ-проверка ответа в режиме собеседования."""

from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Request

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.ai_review import (
    AIReviewRequest,
    AIReviewResponse,
    AIReviewStatus,
    FollowUpRequest,
    FollowUpResponse,
)
from app.schemas.ai_settings import (
    AIAdminSettings,
    AIAdminSettingsUpdate,
    AITestRequest,
    AITestResult,
)
from app.services import ai_review, ai_settings
from app.services.auth import CurrentActiveUser

router = APIRouter(prefix=settings.app.api_prefix, tags=["AI review"])

_read_questions = require_access(
    required_role=UserRole.USER,
    required_permission=Permission.READ,
    resource_type=ResourceType.QUESTION,
)
_admin_only = require_access(required_role=UserRole.ADMIN)


async def get_ai_client() -> AsyncIterator[httpx.AsyncClient]:
    """HTTP-клиент провайдера; в тестах подменяется через dependency_overrides."""
    async with httpx.AsyncClient(follow_redirects=False) as client:
        yield client


AIClientDep = Annotated[httpx.AsyncClient, Depends(get_ai_client)]


@router.get(
    "/me/ai-review/status",
    response_model=AIReviewStatus,
    description="Включена ли ИИ-проверка и сколько проверок осталось на сегодня (UTC)",
    dependencies=[_read_questions],
)
async def get_ai_review_status(current_user: CurrentActiveUser, session: SessionDep):
    return await ai_review.get_status(session, current_user)


@router.post(
    "/questions/{question_id}/ai-review",
    response_model=AIReviewResponse,
    description=(
        "Беспристрастная оценка ответа кандидата моделью (0..10, сильные стороны, пробелы, "
        "ошибки, улучшенный ответ). Суточный лимит на пользователя; ответ не сохраняется. "
        "hints — сколько подсказок взято: модель видит их текст, балл ограничен 10 / 8 / 6."
    ),
    responses={
        409: {"description": "Предыдущая проверка ещё идёт"},
        429: {"description": "Суточный лимит исчерпан"},
        502: {"description": "Провайдер ИИ не ответил или вернул неполный ответ"},
        503: {"description": "ИИ-проверка не настроена"},
    },
    dependencies=[_read_questions],
)
async def review_answer(
    question_id: UUID,
    body: AIReviewRequest,
    current_user: CurrentActiveUser,
    session: SessionDep,
    client: AIClientDep,
):
    return await ai_review.review_answer(
        session, client, current_user, question_id, body.answer, hints=body.hints
    )


@router.post(
    "/ai-reviews/{review_id}/follow-up",
    response_model=FollowUpResponse,
    description=(
        "Ответ на уточняющий вопрос интервьюера после ИИ-проверки: оценка ответа, итоговый балл "
        "вопроса и, возможно, ещё одно уточнение (не больше двух). Суточный лимит не расходует; "
        "answer=null — «не знаю», 0 баллов без вызова ИИ."
    ),
    responses={
        404: {"description": "Проверка не найдена или чужая"},
        409: {"description": "Уточнений больше нет, ответ устарел или идёт другая проверка"},
        502: {"description": "Провайдер ИИ не ответил или вернул неполный ответ"},
        503: {"description": "ИИ-проверка не настроена"},
    },
    dependencies=[_read_questions],
)
async def answer_follow_up(
    review_id: UUID,
    body: FollowUpRequest,
    current_user: CurrentActiveUser,
    session: SessionDep,
    client: AIClientDep,
):
    return await ai_review.answer_follow_up(session, client, current_user, review_id, body)


# ==================== Админка: управление ИИ-проверкой ====================


@router.get(
    "/admin/ai-settings",
    response_model=AIAdminSettings,
    description="Настройки ИИ-проверки и расходы (ключ не отдаётся, только последние символы)",
    dependencies=[_admin_only],
)
async def get_ai_settings(session: SessionDep):
    return await ai_settings.admin_view(session)


@router.put(
    "/admin/ai-settings",
    response_model=AIAdminSettings,
    description=(
        "Изменить настройки ИИ-проверки. Неотправленное поле не меняется, null — «как в .env». "
        "Ключ хранится зашифрованным."
    ),
    dependencies=[_admin_only],
)
async def update_ai_settings(
    request: Request,
    body: AIAdminSettingsUpdate,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    request.state.audit_diff = await ai_settings.update_settings(session, current_user, body)
    return await ai_settings.admin_view(session)


@router.post(
    "/admin/ai-settings/test",
    response_model=AITestResult,
    description="Проверить ключ и модель коротким запросом к провайдеру (лимиты не расходует)",
    dependencies=[_admin_only],
)
async def test_ai_settings(body: AITestRequest, session: SessionDep, client: AIClientDep):
    return await ai_settings.check_connection(session, client, body.api_key, body.model)
