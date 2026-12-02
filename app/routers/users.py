from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request, status
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.authorizer import check_permission
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.repositories.user import UserRepository
from app.schemas.feedback import FeedbackResponse, FeedbackType
from app.schemas.user import (
    UserAdminBase,
    UserPatchAdmin,
    UserUpdateAdminBase,
)
from app.services.auth import CurrentActiveUser

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/users",
    tags=["Users"],
)

limiter = Limiter(key_func=get_remote_address)


class UserListResponse:
    """Response model for user list"""

    items: list[UserAdminBase]
    total: int


@router.get(
    "/",
    response_model=dict,
    description="Получение списка всех пользователей (только для админа)",
)
@check_permission(required_role=UserRole.ADMIN)
async def get_users(
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    """Получить список всех пользователей.

    Args:
        page_number: Номер страницы
        limit: Количество элементов на странице
        sort_by: Поле для сортировки
        sort_dir: Направление сортировки (asc/desc)

    Returns:
        Список пользователей с общим количеством

    Raises:
        HTTPException: Если пользователь не админ
    """
    user_repo = UserRepository(session)

    total = len(await user_repo.get_multi())
    users = await user_repo.get_multi()

    users_data = [UserAdminBase.model_validate(user.__dict__) for user in users]

    return {
        "items": users_data,
        "total": total,
    }


@router.get(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Получение пользователя по ID (только для админа)",
)
@check_permission(required_role=UserRole.ADMIN)
async def get_user(
    current_user: CurrentActiveUser,
    user_id: UUID,
    session: SessionDep,
):
    """Получить пользователя по ID.

    Args:
        user_id: UUID пользователя
        session: Сессия БД

    Returns:
        UserAdminBase

    Raises:
        HTTPException: Если пользователь не найден
    """
    user_repo = UserRepository(session)
    user = await user_repo.get(user_id)

    if not user:
        log.warning(f"⚠️ Пользователь не найден: {user_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Пользователь с ID {user_id} не найден",
        )

    return UserAdminBase.model_validate(user.__dict__)


@router.put(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Обновление пользователя по ID (только для админа)",
)
@check_permission(required_role=UserRole.ADMIN)
async def update_user(
    current_user: CurrentActiveUser,
    user_id: UUID,
    data: UserUpdateAdminBase,
    session: SessionDep,
):
    """Обновить пользователя.

    Args:
        user_id: UUID пользователя
        data: Данные для обновления
        session: Сессия БД

    Returns:
        UserAdminBase с обновленным пользователем

    Raises:
        HTTPException: Если пользователь не найден или ошибка валидации
    """
    try:
        user_repo = UserRepository(session)
        user = await user_repo.get(user_id)

        if not user:
            log.warning(f"⚠️ Пользователь не найден для обновления: {user_id}")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Пользователь с ID {user_id} не найден",
            )

        # Обновляем пользователя
        updated_user = await user_repo.update(user, data)
        await session.commit()

        log.info(f"✅ Пользователь обновлен: {user_id}")
        return UserAdminBase.model_validate(updated_user.__dict__)
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при обновлении пользователя: {str(e)}")
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.patch(
    "/{user_id}",
    response_model=UserAdminBase,
    description="Частичное обновление пользователя: меняются только переданные поля (только для админа)",
)
@check_permission(required_role=UserRole.ADMIN)
async def patch_user(
    current_user: CurrentActiveUser,
    user_id: UUID,
    data: UserPatchAdmin,
    session: SessionDep,
):
    update_data = data.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided for update",
        )
    user_repo = UserRepository(session)
    user = await user_repo.get(user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Пользователь с ID {user_id} не найден",
        )
    updated_user = await user_repo.update(user, update_data)
    await session.commit()
    log.info(f"✅ Пользователь частично обновлен: {user_id}")
    return UserAdminBase.model_validate(updated_user.__dict__)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удаление пользователя по ID (только для админа)",
)
@check_permission(required_role=UserRole.ADMIN)
async def delete_user(
    current_user: CurrentActiveUser,
    user_id: UUID,
    session: SessionDep,
) -> None:
    """Удалить пользователя.

    Args:
        user_id: UUID пользователя
        session: Сессия БД

    Raises:
        HTTPException: Если пользователь не найден
    """
    user_repo = UserRepository(session)
    deleted = await user_repo.delete(user_id)

    if not deleted:
        log.warning(f"⚠️ Пользователь не найден для удаления: {user_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Пользователь с ID {user_id} не найден",
        )

    await session.commit()
    log.info(f"✅ Пользователь удален: {user_id}")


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
