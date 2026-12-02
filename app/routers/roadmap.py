"""Маршруты для работы с roadmaps."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException, status

from app.core.authorizer import require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.roadmap import (
    RoadmapCreate,
    RoadmapItemCreate,
    RoadmapItemResponse,
    RoadmapListResponse,
    RoadmapResponse,
    RoadmapUpdate,
)
from app.services.auth import CurrentActiveUser
from app.services.deps import RoadmapServiceDep

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/roadmaps",
    tags=["Roadmaps"],
)


# ==================== Public Roadmap Endpoints ====================


@router.get(
    "/",
    response_model=list[RoadmapListResponse],
    description="Получить список всех активных дорожных карт",
)
async def get_all_roadmaps(session: SessionDep, service: RoadmapServiceDep):
    """Получить список всех активных дорожных карт."""
    return await service.get_all_roadmaps(is_active=True)


@router.get("/professions", response_model=list[str], description="Получить список всех профессий")
async def get_professions(session: SessionDep, service: RoadmapServiceDep):
    """Получить список всех профессий."""
    return await service.get_professions()


@router.get(
    "/profession/{profession}",
    response_model=list[RoadmapResponse],
    description="Получить дорожные карты по профессии",
)
async def get_roadmaps_by_profession(
    profession: str, session: SessionDep, service: RoadmapServiceDep
):
    """Получить дорожные карты по профессии."""
    try:
        return await service.get_roadmaps_by_profession(profession)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.get(
    "/{roadmap_slug}", response_model=RoadmapResponse, description="Получить дорожную карту по slug"
)
async def get_roadmap_by_slug(roadmap_slug: str, session: SessionDep, service: RoadmapServiceDep):
    """Получить дорожную карту с элементами по slug."""
    try:
        return await service.get_roadmap_by_slug(roadmap_slug)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.get(
    "/{roadmap_slug}/detail",
    response_model=dict[str, Any],
    description="Получить детали дорожной карты с вопросами по slug",
)
async def get_roadmap_detail_by_slug(
    roadmap_slug: str, session: SessionDep, service: RoadmapServiceDep
):
    """Получить дорожную карту с деталями вопросов по slug."""
    try:
        return await service.get_roadmap_detail_by_slug(roadmap_slug)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


# ==================== Admin Roadmap Endpoints ====================


@router.post(
    "/",
    response_model=RoadmapResponse,
    description="Создать новую дорожную карту (только для админа)",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def create_roadmap(
    current_user: CurrentActiveUser,
    data: RoadmapCreate,
    session: SessionDep,
    service: RoadmapServiceDep,
):
    """Создать новую дорожную карту."""
    try:
        return await service.create_roadmap(data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put(
    "/{roadmap_id}",
    response_model=RoadmapResponse,
    description="Обновить дорожную карту (только для админа)",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def update_roadmap(
    roadmap_id: UUID,
    current_user: CurrentActiveUser,
    data: RoadmapUpdate,
    session: SessionDep,
    service: RoadmapServiceDep,
):
    """Обновить дорожную карту."""
    try:
        return await service.update_roadmap(roadmap_id, data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.delete(
    "/{roadmap_id}",
    response_model=dict[str, str],
    description="Удалить дорожную карту (только для админа)",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def delete_roadmap(
    roadmap_id: UUID,
    current_user: CurrentActiveUser,
    session: SessionDep,
    service: RoadmapServiceDep,
):
    """Удалить дорожную карту."""
    if await service.delete_roadmap(roadmap_id):
        return {"message": "Дорожная карта успешно удалена"}
    else:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Дорожная карта не найдена"
        )


# ==================== Roadmap Items Endpoints ====================


@router.post(
    "/{roadmap_id}/items",
    response_model=RoadmapItemResponse,
    description="Добавить элемент в дорожную карту (только для админа)",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def add_roadmap_item(
    roadmap_id: UUID,
    current_user: CurrentActiveUser,
    item_data: RoadmapItemCreate,
    session: SessionDep,
    service: RoadmapServiceDep,
):
    """Добавить элемент в дорожную карту."""
    try:
        return await service.add_roadmap_item(roadmap_id, item_data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.put(
    "/items/{item_id}",
    response_model=RoadmapItemResponse,
    description="Обновить элемент дорожной карты (только для админа)",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def update_roadmap_item(
    item_id: UUID,
    current_user: CurrentActiveUser,
    data: dict,
    session: SessionDep,
    service: RoadmapServiceDep,
):
    """Обновить элемент дорожной карты."""
    try:
        return await service.update_roadmap_item(item_id, data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.delete(
    "/items/{item_id}",
    response_model=dict[str, str],
    description="Удалить элемент дорожной карты (только для админа)",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def delete_roadmap_item(
    item_id: UUID, current_user: CurrentActiveUser, session: SessionDep, service: RoadmapServiceDep
):
    """Удалить элемент дорожной карты."""
    if await service.delete_roadmap_item(item_id):
        return {"message": "Элемент успешно удален"}
    else:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Элемент не найден")
