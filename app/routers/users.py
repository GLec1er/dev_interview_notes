from typing import Annotated, Literal
from uuid import UUID

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    status,
)
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.authorizer import require_access
from app.core.configs import settings
from app.core.errors import ForbiddenError, NotFoundError
from app.db.database import SessionDep
from app.db.models.auth import Feedback, UserAvatar, UserRole
from app.schemas.feedback import (
    MESSAGE_MAX_LENGTH,
    PAGE_MAX_LENGTH,
    SUBJECT_MAX_LENGTH,
    FeedbackResponse,
    FeedbackType,
)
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
    sort_by: Annotated[
        Literal["created_at", "last_seen_at", "last_login", "email"], Query()
    ] = "created_at",
    sort_dir: Annotated[Literal["asc", "desc"], Query()] = "asc",
    status_filter: Annotated[
        Literal["active", "blocked", "locked", "admins", "no_mfa_admins"] | None,
        Query(alias="status", description="Быстрый фильтр"),
    ] = None,
):
    users, total = await service.list_users(
        q=q,
        limit=limit,
        page_number=page_number,
        sort_by=sort_by,
        sort_dir=sort_dir,
        status=status_filter,
    )
    return {"items": [UserAdminBase.model_validate(u) for u in users], "total": total}


@router.get(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Получение пользователя по ID (только для админа)",
    dependencies=[ADMIN_ONLY],
)
async def get_user(user_id: UUID, service: UserServiceDep):
    return UserAdminBase.model_validate(await service.get_user(user_id))


@router.get(
    "/{user_id}/avatar",
    response_class=Response,
    responses={200: {"content": {"image/webp": {}, "image/jpeg": {}, "image/png": {}}}},
    description="Фото профиля: своё — любому пользователю, чужое — только админу",
)
async def get_avatar(user_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    if user_id != current_user.id and not current_user.is_admin:
        raise ForbiddenError("Нет доступа к чужому фото")
    avatar = await session.get(UserAvatar, user_id)
    if avatar is None:
        raise NotFoundError("Фото не загружено")
    return Response(
        content=avatar.content,
        media_type=avatar.content_type,
        headers={
            # Ссылка меняется (?v=) при каждой загрузке, поэтому кэшируем надолго
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    )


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
    status_code=status.HTTP_202_ACCEPTED,
    description=(
        "Отправка отзыва или предложения. Отзыв сохраняется, письмо уходит в фоне: "
        "ответ 202 не зависит от доступности SMTP"
    ),
)
@limiter.limit("2/minute")
async def send_feedback(
    request: Request,
    current_user: CurrentActiveUser,
    session: SessionDep,
    background_tasks: BackgroundTasks,
    feedback_type: FeedbackType = Form(...),
    subject: str = Form("", max_length=SUBJECT_MAX_LENGTH),
    message: str = Form("пусто", max_length=MESSAGE_MAX_LENGTH),
    rating: int | None = Form(None, ge=1, le=5),
    page: str | None = Form(None, max_length=PAGE_MAX_LENGTH),
):
    """Принять отзыв: сохранить в БД и отправить письмо в фоновой задаче.

    Args:
        subject: Тема отзыва (до 200 символов); пустая — берётся начало сообщения
        message: Сообщение отзыва (до 5000 символов)
        feedback_type: Тип отзыва (bug report, feature request и т.д.)
        rating: Оценка сервиса 1..5 (необязательно)
        page: Путь страницы, с которой открыта форма (необязательно)

    Returns:
        202 и сообщение о принятии; сбой SMTP логируется, отзыв остаётся в таблице feedback
    """
    from app.services.feedback import feedback_service

    subject = " ".join(subject.split()) or feedback_subject(message)
    feedback = Feedback(
        user_id=current_user.id,
        feedback_type=feedback_type.value,
        subject=subject,
        message=message,
        rating=rating,
        page=page or None,
    )
    session.add(feedback)
    await session.flush()
    background_tasks.add_task(
        feedback_service.deliver,
        feedback.id,
        current_user.first_name,
        current_user.email,
        subject,
        feedback_email_body(message, rating, page),
        feedback_type.value,
    )
    return FeedbackResponse()


def feedback_subject(message: str, limit: int = 60) -> str:
    """Тема по умолчанию — начало сообщения: форма не заставляет придумывать заголовок."""
    text = " ".join(message.split())
    if len(text) <= limit:
        return text or "Без темы"
    return text[:limit].rsplit(" ", 1)[0].rstrip(",.;:—-") + "…"


def feedback_email_body(message: str, rating: int | None, page: str | None) -> str:
    """Текст письма: сообщение и строка контекста (оценка, страница), если они есть."""
    extra = []
    if rating is not None:
        extra.append(f"Оценка сервиса: {rating}/5")
    if page:
        extra.append(f"Страница: {page}")
    return f"{message}\n\n— {' · '.join(extra)}" if extra else message
