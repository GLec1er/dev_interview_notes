"""ИИ-проверка ответа в режиме собеседования."""

from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.ai_review import AIReviewRequest, AIReviewResponse, AIReviewStatus
from app.services import ai_review
from app.services.auth import CurrentActiveUser

router = APIRouter(prefix=settings.app.api_prefix, tags=["AI review"])

_read_questions = require_access(
    required_role=UserRole.USER,
    required_permission=Permission.READ,
    resource_type=ResourceType.QUESTION,
)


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
        "ошибки, улучшенный ответ). Суточный лимит на пользователя; ответ не сохраняется."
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
    return await ai_review.review_answer(session, client, current_user, question_id, body.answer)
