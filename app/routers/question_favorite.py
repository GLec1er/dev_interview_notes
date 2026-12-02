"""Маршруты для работы с избранными вопросами."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.base import PaginationParams
from app.schemas.question_favorite import (
    FavoriteQuestionInfo,
    FavoriteResponse,
    IsFavoritedResponse,
    UserFavoritesListResponse,
)
from app.services.auth import CurrentActiveUser
from app.services.deps import FavoriteServiceDep

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/questions",
    tags=["Question Favorites"],
)

# ==================== Favorite Management ====================


@router.post(
    "/{question_id}/favorite",
    response_model=FavoriteResponse,
    status_code=status.HTTP_200_OK,
    description="Добавить вопрос в избранное",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def add_to_favorites(
    current_user: CurrentActiveUser,
    question_id: UUID,
    session: SessionDep,
    service: FavoriteServiceDep,
):
    """Добавить вопрос в избранное.

    Args:
        question_id: UUID вопроса
        session: Сессия БД

    Returns:
        FavoriteResponse

    Raises:
        HTTPException: Если вопрос не найден или уже в избранном
    """

    # Добавляем вопрос в избранное
    favorite = await service.add_to_favorites(
        user_id=current_user.id,
        question_id=question_id,
        current_user=current_user,
    )

    if not favorite:
        log.warning(f"⚠️ Не удалось добавить вопрос {question_id} в избранное")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Не удалось добавить вопрос в избранное",
        )

    return FavoriteResponse(
        success=True,
        message="Вопрос успешно добавлен в избранное",
        question_id=question_id,
        user_id=current_user.id,
    )


@router.delete(
    "/{question_id}/favorite",
    response_model=FavoriteResponse,
    status_code=status.HTTP_200_OK,
    description="Удалить вопрос из избранного",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def remove_from_favorites(
    current_user: CurrentActiveUser,
    question_id: UUID,
    session: SessionDep,
    service: FavoriteServiceDep,
):
    """Удалить вопрос из избранного.

    Args:
        question_id: UUID вопроса
        session: Сессия БД

    Returns:
        FavoriteResponse

    Raises:
        HTTPException: Если вопрос не был в избранном
    """

    # Удаляем вопрос из избранного
    deleted = await service.remove_from_favorites(
        user_id=current_user.id,
        question_id=question_id,
    )

    if not deleted:
        log.warning(f"⚠️ Вопрос {question_id} не был в избранном пользователя {current_user.id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Вопрос не найден в избранном",
        )

    return FavoriteResponse(
        success=True,
        message="Вопрос успешно удален из избранного",
        question_id=question_id,
        user_id=current_user.id,
    )


@router.get(
    "/{question_id}/is-favorited",
    response_model=IsFavoritedResponse,
    status_code=status.HTTP_200_OK,
    description="Проверить, находится ли вопрос в избранном",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def is_question_favorited(
    current_user: CurrentActiveUser,
    question_id: UUID,
    session: SessionDep,
    service: FavoriteServiceDep,
):
    """Проверить, находится ли вопрос в избранном пользователя.

    Args:
        question_id: UUID вопроса
        session: Сессия БД

    Returns:
        IsFavoritedResponse с информацией о статусе
    """

    is_favorited = await service.is_question_favorited(
        user_id=current_user.id,
        question_id=question_id,
    )

    return IsFavoritedResponse(
        question_id=question_id,
        is_favorited=is_favorited,
    )


# ==================== Favorites List ====================


@router.get(
    "/favorites/list",
    response_model=UserFavoritesListResponse,
    status_code=status.HTTP_200_OK,
    description="Получить список избранных вопросов пользователя",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def get_user_favorites(
    current_user: CurrentActiveUser,
    session: SessionDep,
    service: FavoriteServiceDep,
    pagination: PaginationParams = Depends(),
    q: str | None = None,
    category_id: UUID | None = None,
    sort_by: Literal["added_at", "title", "difficulty"] = "added_at",
    sort_dir: Literal["asc", "desc"] = "desc",
):
    """Получить список избранных вопросов пользователя.

    Args:
        current_user: Текущий пользователь
        session: Сессия БД

    Returns:
        UserFavoritesListResponse со списком избранных вопросов
    """
    favorites, total = await service.get_user_favorite_questions(
        user_id=current_user.id,
        pagination=pagination,
        q=q,
        category_id=category_id,
        sort_by=sort_by,
        sort_dir=sort_dir,
        current_user=current_user,
    )

    items = [
        FavoriteQuestionInfo(
            favorite_id=favorite.id,
            question_id=favorite.question_id,
            question_title=favorite.question.title,
            question_difficulty=favorite.question.difficulty,
            question_category_id=favorite.question.category_id,
            question_category_name=favorite.question.category.name
            if favorite.question.category
            else None,
            user_id=favorite.user_id,
            added_at=favorite.added_at,
        )
        for favorite in favorites
    ]

    return UserFavoritesListResponse(
        items=items,
        total=total,
    )
