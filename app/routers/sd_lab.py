"""System Design симулятор (/system-design): прогресс глав залогиненного пользователя.

Гость хранит прогресс только в localStorage браузера; здесь — копия для входа с другого устройства.
"""

from fastapi import APIRouter

from app.core.configs import settings
from app.db.database import SessionDep
from app.schemas.sd_progress import (
    Chapter,
    SdProgressListResponse,
    SdProgressRequest,
    SdProgressResponse,
)
from app.services import sd_progress
from app.services.auth import CurrentActiveUser

router = APIRouter(prefix=f"{settings.app.api_prefix}/me/sd-progress", tags=["System Design Lab"])


@router.get(
    "",
    response_model=SdProgressListResponse,
    description="Начатые главы симулятора: шаг и сколько шагов пройдено, свежие сверху",
)
async def list_sd_progress(current_user: CurrentActiveUser, session: SessionDep):
    return SdProgressListResponse(items=await sd_progress.list_progress(session, current_user))


@router.get(
    "/{chapter}",
    response_model=SdProgressResponse,
    description="Сохранённое состояние главы симулятора; state = null, если глава не начата",
)
async def get_sd_progress(chapter: Chapter, current_user: CurrentActiveUser, session: SessionDep):
    return await sd_progress.get_progress(session, current_user, chapter)


@router.put(
    "/{chapter}",
    response_model=SdProgressResponse,
    description="Сохранить состояние главы симулятора (до 64 КБ JSON), перезаписывает прежнее",
)
async def put_sd_progress(
    chapter: Chapter, body: SdProgressRequest, current_user: CurrentActiveUser, session: SessionDep
):
    return await sd_progress.save_progress(session, current_user, chapter, body.state)
