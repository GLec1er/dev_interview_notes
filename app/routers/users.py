from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Query, Request, status
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.authorizer import require_access
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.feedback import FeedbackResponse, FeedbackType
from app.schemas.user import (
    UserAdminBase,
    UserPatchAdmin,
    UserUpdateAdminBase,
)
from app.services.auth import CurrentActiveUser
from app.services.deps import UserServiceDep
from app.utils.search import MAX_QUERY_LENGTH

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/users",
    tags=["Users"],
)

limiter = Limiter(key_func=get_remote_address)


class UserListResponse:
    """Response model for user list"""

    items: list[UserAdminBase]
    total: int


ADMIN_ONLY = require_access(required_role=UserRole.ADMIN)


@router.get(
    "/",
    response_model=dict,
    description="Получение списка всех пользователей (только для админа)",
    dependencies=[ADMIN_ONLY],
)
async def get_users(
    service: UserServiceDep,
    q: Annotated[
        str | None,
        Query(max_length=MAX_QUERY_LENGTH, description="Поиск по имени, фамилии и email"),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 1000,
    page_number: Annotated[int, Query(ge=1, le=1_000_000)] = 1,
):
    users, total = await service.list_users(q=q, limit=limit, page_number=page_number)
    return {"items": [UserAdminBase.model_validate(u) for u in users], "total": total}


@router.get(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Получение пользователя по ID (только для админа)",
    dependencies=[ADMIN_ONLY],
)
async def get_user(user_id: UUID, service: UserServiceDep):
    return UserAdminBase.model_validate(await service.get_user(user_id))


@router.put(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Обновление пользователя по ID (только для админа)",
    dependencies=[ADMIN_ONLY],
)
async def update_user(
    request: Request,
    current_user: CurrentActiveUser,
    user_id: UUID,
    data: UserUpdateAdminBase,
    service: UserServiceDep,
):
    user, diff = await service.update_user(
        current_user, user_id, data.model_dump(exclude={"email_verified", "last_login"})
    )
    request.state.audit_diff = diff
    return UserAdminBase.model_validate(user)


@router.patch(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Частичное обновление: меняются только переданные поля (только для админа)",
    dependencies=[ADMIN_ONLY],
)
async def patch_user(
    request: Request,
    current_user: CurrentActiveUser,
    user_id: UUID,
    data: UserPatchAdmin,
    service: UserServiceDep,
):
    update_data = data.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No fields provided for update"
        )
    user, diff = await service.update_user(current_user, user_id, update_data)
    request.state.audit_diff = diff
    return UserAdminBase.model_validate(user)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удаление пользователя по ID (только для админа)",
    dependencies=[ADMIN_ONLY],
)
async def delete_user(
    request: Request, current_user: CurrentActiveUser, user_id: UUID, service: UserServiceDep
) -> None:
    request.state.audit_diff = await service.delete_user(current_user, user_id)


@router.post(
    "/feedback",
    response_model=FeedbackResponse,
    description="Отправка отзыва или предложения по развитию сервиса",
)
@limiter.limit("2/minute")
async def send_feedback(
    request: Request,
    current_user: CurrentActiveUser,
    session: SessionDep,
    feedback_type: FeedbackType = Form(...),
    subject: str = Form("пусто"),
    message: str = Form("пусто"),
):
    """Отправить отзыв или предложение по развитию сервиса.

    Args:
        subject: Тема отзыва
        message: Сообщение отзыва
        feedback_type: Тип отзыва (bug report, feature request и т.д.)

    Returns:
        Сообщение об успешной отправке

    Raises:
        HTTPException: Если произошла ошибка при отправке
    """
    from app.services.feedback import feedback_service

    sent = await feedback_service.send_feedback(
        name=current_user.first_name,
        email=current_user.email,
        subject=subject,
        message=message,
        feedback_type=feedback_type,
    )

    if not sent:
        log.error("❌ Ошибка при отправке отзыва")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Не удалось отправить отзыв, попробуйте позже",
        )

    return {"message": "Feedback sent successfully"}
