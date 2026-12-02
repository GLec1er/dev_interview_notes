"""Router для работы с компаниями."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.db.models.question import LevelCompanyInterview
from app.schemas.base import PaginationParams
from app.schemas.company import (
    CompanyCreate,
    CompanyListResponse,
    CompanyQuestionsResponse,
    CompanyResponse,
    CompanyUpdate,
)
from app.services.auth import CurrentActiveUser
from app.services.deps import CompanyServiceDep
from app.utils.search import MAX_QUERY_LENGTH

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/companies",
    tags=["Companies"],
)


@router.post(
    "/",
    response_model=CompanyResponse,
    status_code=status.HTTP_201_CREATED,
    description="Создание новой компании",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def create_company(
    current_user: CurrentActiveUser,
    data: CompanyCreate,
    session: SessionDep,
    service: CompanyServiceDep,
):
    """Создать новую компанию.

    Args:
        data: Данные для создания компании

    Returns:
        CompanyResponse с созданной компанией

    Raises:
        HTTPException: Если компания с таким слагом уже существует
    """
    try:
        return await service.create_company(data)
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при создании компании: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.get(
    "/",
    response_model=CompanyListResponse,
    description="Получение списка компаний с пагинацией",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.COMPANY,
        )
    ],
)
async def get_companies(
    current_user: CurrentActiveUser,
    session: SessionDep,
    service: CompanyServiceDep,
    pagination: PaginationParams = Depends(),
    include_inactive: bool = False,
    q: Annotated[str | None, Query(max_length=MAX_QUERY_LENGTH)] = None,
):
    """Получить список компаний.

    Args:
        pagination: Параметры пагинации
        include_inactive: Включать неактивные компании
        q: Поиск по подстроке в названии

    Returns:
        CompanyListResponse со списком компаний
    """
    return await service.get_many(
        pagination=pagination,
        include_inactive=include_inactive and current_user.is_admin,
        q=(q or "").strip() or None,
    )


@router.get(
    "/with-questions",
    response_model=CompanyListResponse,
    description="Получение списка компаний с информацией о количестве вопросов",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.COMPANY,
        )
    ],
)
async def get_companies_with_questions(
    current_user: CurrentActiveUser,
    session: SessionDep,
    service: CompanyServiceDep,
    pagination: PaginationParams = Depends(),
    include_inactive: bool = False,
    level: LevelCompanyInterview = None,
    q: str | None = None,
    has_questions: bool | None = None,
):
    """Получить список компаний с информацией о количестве вопросов.

    Args:
        pagination: Параметры пагинации
        include_inactive: Включать неактивные компании

    Returns:
        CompanyListResponse со списком компаний с информацией о вопросах
    """
    normalized_query = (q or "").strip()
    if len(normalized_query) > 200:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="q must be at most 200 characters",
        )
    return await service.get_with_questions(
        level=level,
        current_user=current_user,
        pagination=pagination,
        include_inactive=include_inactive and current_user.is_admin,
        q=normalized_query or None,
        has_questions=has_questions,
    )


@router.get(
    "/{company_id}",
    response_model=CompanyResponse,
    description="Получение компании по ID",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.COMPANY,
        )
    ],
)
async def get_company(
    current_user: CurrentActiveUser,
    session: SessionDep,
    company_id: UUID,
    service: CompanyServiceDep,
):
    """Получить компанию по ID.

    Args:
        company_id: UUID компании

    Returns:
        CompanyResponse с информацией о компании

    Raises:
        HTTPException: Если компания не найдена
    """
    company = await service.get_one(company_id, is_admin=current_user.is_admin)
    if not company:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Компания с ID {company_id} не найдена",
        )
    return company


@router.patch(
    "/{company_id}",
    response_model=CompanyResponse,
    description="Обновление компании",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def update_company(
    current_user: CurrentActiveUser,
    session: SessionDep,
    company_id: UUID,
    data: CompanyUpdate,
    service: CompanyServiceDep,
):
    """Обновить компанию.

    Args:
        company_id: UUID компании
        data: Данные для обновления

    Returns:
        CompanyResponse с обновленной компанией

    Raises:
        HTTPException: Если компания не найдена или слаг не уникален
    """
    try:
        return await service.update_company(company_id, data)
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при обновлении компании: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.delete(
    "/{company_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удаление компании",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def delete_company(
    current_user: CurrentActiveUser,
    session: SessionDep,
    company_id: UUID,
    service: CompanyServiceDep,
):
    """Удалить компанию.

    Args:
        company_id: UUID компании

    Raises:
        HTTPException: Если компания не найдена
    """
    try:
        await service.delete_company(company_id)
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при удалении компании: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.get(
    "/{company_id}/questions",
    response_model=CompanyQuestionsResponse,
    description="Получение вопросов компании с пагинацией",
)
async def get_company_questions(
    current_user: CurrentActiveUser,
    session: SessionDep,
    company_id: UUID,
    service: CompanyServiceDep,
    pagination: PaginationParams = Depends(),
    include: Annotated[
        Literal["content"] | None,
        Query(description="content — добавить блоки вопроса в элементы (режим интервью)"),
    ] = None,
):
    """Получить вопросы компании (лёгкие элементы без content и answers).

    Args:
        company_id: UUID компании
        pagination: Параметры пагинации

    Returns:
        Список вопросов компании

    Raises:
        HTTPException: Если компания не найдена
    """
    try:
        questions, total = await service.get_company_questions(
            company_id=company_id,
            pagination=pagination,
            is_admin=current_user.is_admin,
            include_content=include == "content",
        )
        return CompanyQuestionsResponse(
            items=questions,
            total=total,
            page=pagination.page_number,
            page_size=pagination.limit,
        )
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )
