from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.base import PaginationParams
from app.schemas.category import (
    CategoryCreate,
    CategoryListResponse,
    CategoryResponse,
    CategoryUpdate,
)
from app.services.auth import CurrentActiveUser
from app.services.category import CategoryInUseError
from app.services.deps import CategoryServiceDep

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/questions",
    tags=["Categories"],
)


@router.post(
    "/categories/",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED,
    description="Создание новой категории",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def create_category(
    current_user: CurrentActiveUser,
    data: CategoryCreate,
    session: SessionDep,
    service: CategoryServiceDep,
):
    """Создать новую категорию.

    Args:
        data: Данные для создания категории

    Returns:
        CategoryResponse с созданной категорией

    Raises:
        HTTPException: Если категория с таким именем или слагом уже существует
    """
    try:
        return await service.create_category(data)
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при создании категории: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.get(
    "/categories/",
    response_model=CategoryListResponse,
    description="Получение списка категорий с пагинацией",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.CATEGORY,
        )
    ],
)
async def get_categories(
    current_user: CurrentActiveUser,
    session: SessionDep,
    service: CategoryServiceDep,
    pagination: PaginationParams = Depends(),
    include_inactive: bool = False,
):
    """Получить список категорий.

    Args:
        pagination: Параметры пагинации
        include_inactive: Включать неактивные категории

    Returns:
        CategoryListResponse
    """
    return await service.get_many(
        pagination,
        include_inactive and current_user.is_admin,
        current_user.id,
    )


@router.get(
    "/categories/{category_id}",
    response_model=CategoryResponse,
    description="Получение категории по ID",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.CATEGORY,
        )
    ],
)
async def get_category(
    current_user: CurrentActiveUser,
    category_id: UUID,
    session: SessionDep,
    service: CategoryServiceDep,
):
    """Получить категорию по ID.

    Args:
        category_id: UUID категории

    Returns:
        CategoryResponse

    Raises:
        HTTPException: Если категория не найдена
    """
    category = await service.get_one(category_id)

    if not category:
        log.warning(f"⚠️ Категория не найдена: {category_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Категория с ID {category_id} не найдена",
        )

    return category


@router.put(
    "/categories/{category_id}",
    response_model=CategoryResponse,
    description="Обновление категории по ID",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def update_category(
    current_user: CurrentActiveUser,
    category_id: UUID,
    data: CategoryUpdate,
    session: SessionDep,
    service: CategoryServiceDep,
):
    """Обновить категорию.

    Args:
        category_id: UUID категории
        data: Данные для обновления

    Returns:
        CategoryResponse с обновленной категорией

    Raises:
        HTTPException: Если категория не найдена
    """
    try:
        category = await service.update_category(category_id, data)

        if not category:
            log.warning(f"⚠️ Категория не найдена для обновления: {category_id}")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Категория с ID {category_id} не найдена",
            )

        return category
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при обновлении категории: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.delete(
    "/categories/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удаление категории по ID",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def delete_category(
    current_user: CurrentActiveUser,
    category_id: UUID,
    session: SessionDep,
    service: CategoryServiceDep,
) -> None:
    """Удалить категорию.

    Args:
        category_id: UUID категории
        session: Сессия БД

    Raises:
        HTTPException: Если категория не найдена или содержит вопросы
    """
    try:
        deleted = await service.delete_category(category_id)

        if not deleted:
            log.warning(f"⚠️ Категория не найдена для удаления: {category_id}")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Категория с ID {category_id} не найдена",
            )
    except CategoryInUseError as e:
        log.warning(f"⚠️ Категория используется: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(e),
        )
    except ValueError as e:
        log.warning(f"⚠️ Ошибка при удалении категории: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
