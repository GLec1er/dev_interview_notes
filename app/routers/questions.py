from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.base import PaginationParams
from app.schemas.question import (
    QuestionBySlugResponse,
    QuestionCreate,
    QuestionFilterParams,
    QuestionListResponse,
    QuestionResponse,
    QuestionSortParams,
    QuestionUpdate,
    QuestionUpdateResponse,
)
from app.services.auth import CurrentActiveUser
from app.services.deps import QuestionServiceDep

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/questions",
    tags=["Questions"],
)


# ==================== Question Endpoints ====================


@router.post(
    "/",
    response_model=QuestionResponse,
    description="Создание нового вопроса - таблица Question",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def create_question(
    current_user: CurrentActiveUser,
    data: QuestionCreate,
    session: SessionDep,
    service: QuestionServiceDep,
):
    """Создание нового вопроса.

    Args:
        data: Данные для создания вопроса
        session: Сессия БД

    Returns:
        QuestionResponse с созданным вопросом

    Raises:
        HTTPException: Если вопрос с таким слагом уже существует
    """
    try:
        return await service.create_question(data, current_user)

    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при создании вопроса: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.get(
    "/",
    response_model=QuestionListResponse,
    description="Получение списка вопросов с фильтрацией, сортировкой и пагинацией",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def get_questions(
    current_user: CurrentActiveUser,
    session: SessionDep,
    service: QuestionServiceDep,
    filters: QuestionFilterParams = Depends(),
    sort: QuestionSortParams = Depends(),
    pagination: PaginationParams = Depends(),
    include: Annotated[
        Literal["content"] | None,
        Query(description="content — добавить блоки вопроса в элементы (режим интервью)"),
    ] = None,
):
    """Получить страницу вопросов: лёгкие элементы без content и answers."""
    question_list, total = await service.get_many(
        current_user=current_user,
        filters=filters,
        sort=sort,
        pagination=pagination,
        include_content=include == "content",
    )
    return QuestionListResponse(
        items=question_list,
        total=total,
        facets=await service.get_facets(current_user, filters),
    )


@router.get(
    "/by-slug/{slug}",
    response_model=QuestionBySlugResponse,
    description="Карточка вопроса по slug: вопрос, опубликованные ответы, категория, next/prev",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def get_question_by_slug(
    current_user: CurrentActiveUser,
    slug: str,
    session: SessionDep,
    service: QuestionServiceDep,
):
    return await service.get_by_slug(slug, current_user)


@router.get(
    "/{question_id}",
    response_model=QuestionResponse,
    description="Получение вопроса по ID",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def get_question(
    current_user: CurrentActiveUser,
    question_id: UUID,
    session: SessionDep,
    service: QuestionServiceDep,
):
    """Получить вопрос по ID.

    Args:
        question_id: UUID вопроса
        session: Сессия БД

    Returns:
        QuestionResponse

    Raises:
        HTTPException: Если вопрос не найден
    """
    question = await service.get_one(question_id, current_user)

    if not question:
        log.warning(f"⚠️ Вопрос не найден: {question_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Вопрос с ID {question_id} не найден",
        )

    return question


@router.put(
    "/{question_id}",
    response_model=QuestionUpdateResponse,
    description="Обновление вопроса по ID",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def update_question(
    current_user: CurrentActiveUser,
    question_id: UUID,
    data: QuestionUpdate,
    session: SessionDep,
    service: QuestionServiceDep,
):
    """Обновить вопрос.

    Args:
        question_id: UUID вопроса
        data: Данные для обновления
        session: Сессия БД

    Returns:
        QuestionResponse с обновленным вопросом

    Raises:
        HTTPException: Если вопрос не найден или ошибка валидации
    """
    try:
        question = await service.update_question(
            question_id,
            data,
            current_user,
        )

        if not question:
            log.warning(f"⚠️ Вопрос не найден для обновления: {question_id}")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Вопрос с ID {question_id} не найден",
            )

        return question
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при обновлении вопроса: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.delete(
    "/{question_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удаление вопроса по ID",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def delete_question(
    current_user: CurrentActiveUser,
    question_id: UUID,
    session: SessionDep,
    service: QuestionServiceDep,
) -> None:
    """Удалить вопрос.

    Args:
        question_id: UUID вопроса
        session: Сессия БД

    Raises:
        HTTPException: Если вопрос не найден
    """
    deleted = await service.delete_question(question_id)

    if not deleted:
        log.warning(f"⚠️ Вопрос не найден для удаления: {question_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Вопрос с ID {question_id} не найден",
        )
