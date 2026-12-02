from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.answer import (
    AnswerCreate,
    AnswerFilterParams,
    AnswerResponse,
    AnswerSortParams,
    AnswerUpdate,
    AnswerUpdateResponse,
)
from app.schemas.base import PaginationParams
from app.services.auth import CurrentActiveUser
from app.services.deps import AnswerServiceDep

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/questions",
    tags=["Answers"],
)


@router.post(
    "/{question_id}/answers/",
    response_model=AnswerResponse,
    status_code=status.HTTP_201_CREATED,
    description="Создание нового ответа на вопрос",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def create_answer(
    current_user: CurrentActiveUser,
    question_id: UUID,
    data: AnswerCreate,
    session: SessionDep,
    service: AnswerServiceDep,
):
    """Создать ответ на вопрос.

    Args:
        question_id: UUID вопроса
        data: Данные для создания ответа
        session: Сессия БД

    Returns:
        AnswerResponse с созданным ответом

    Raises:
        HTTPException: Если вопрос не найден
    """
    try:
        answer = await service.create_answer(
            question_id,
            data,
            current_user,
        )
        return answer
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при создании ответа: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.get(
    "/{question_id}/answers/",
    response_model=list[AnswerResponse],
    description="Получение всех ответов на вопрос",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.ANSWER,
        )
    ],
)
async def get_answers(
    current_user: CurrentActiveUser,
    session: SessionDep,
    question_id: UUID,
    service: AnswerServiceDep,
    filters: AnswerFilterParams = Depends(),
    sort: AnswerSortParams = Depends(),
    pagination: PaginationParams = Depends(),
) -> list[AnswerResponse]:
    """Получить все ответы на вопрос.

    Args:
        question_id: UUID вопроса
        session: Сессия БД
        filters: Параметры фильтрации
        sort: Параметры сортировки
        pagination: Параметры пагинации

    Returns:
        Список AnswerResponse

    Raises:
        HTTPException: Если вопрос не найден
    """
    try:
        answers = await service.get_answers_by_question(
            question_id=question_id,
            current_user=current_user,
            filters=filters,
            sort=sort,
            pagination=pagination,
        )
        return answers
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при получении ответов: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.get(
    "/{question_id}/answers/{answer_id}",
    response_model=AnswerResponse,
    description="Получение ответа по ID",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.ANSWER,
        )
    ],
)
async def get_answer(
    current_user: CurrentActiveUser,
    question_id: UUID,
    answer_id: UUID,
    session: SessionDep,
    service: AnswerServiceDep,
) -> AnswerResponse:
    """Получить ответ по ID.

    Args:
        question_id: UUID вопроса
        answer_id: UUID ответа
        session: Сессия БД

    Returns:
        AnswerResponse

    Raises:
        HTTPException: Если ответ не найден или не принадлежит вопросу
    """
    answer = await service.get_answer(
        answer_id,
        question_id=question_id,
        current_user=current_user,
    )

    if not answer:
        log.warning(f"⚠️ Ответ не найден: {answer_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ответ с ID {answer_id} не найден",
        )

    # Проверка, что ответ принадлежит вопросу
    if answer.question_id != question_id:
        log.warning(f"⚠️ Ответ {answer_id} не принадлежит вопросу {question_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ответ с ID {answer_id} не найден для вопроса {question_id}",
        )

    return answer


@router.put(
    "/{question_id}/answers/{answer_id}",
    response_model=AnswerUpdateResponse,
    description="Обновление ответа по ID",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def update_answer(
    current_user: CurrentActiveUser,
    question_id: UUID,
    answer_id: UUID,
    data: AnswerUpdate,
    session: SessionDep,
    service: AnswerServiceDep,
):
    """Обновить ответ.

    Args:
        question_id: UUID вопроса
        answer_id: UUID ответа
        data: Данные для обновления
        session: Сессия БД

    Returns:
        AnswerUpdateResponse с обновленным ответом

    Raises:
        HTTPException: Если ответ не найден или не принадлежит вопросу
    """

    # Проверка, что ответ принадлежит вопросу
    answer = await service.get_answer(answer_id)
    if not answer or answer.question_id != question_id:
        log.warning(f"⚠️ Ответ {answer_id} не найден для вопроса {question_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ответ с ID {answer_id} не найден для вопроса {question_id}",
        )

    updated_answer = await service.update_answer(
        answer_id,
        data,
    )

    if not updated_answer:
        log.warning(f"⚠️ Ответ не найден для обновления: {answer_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ответ с ID {answer_id} не найден",
        )

    return updated_answer


@router.delete(
    "/{question_id}/answers/{answer_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удаление ответа по ID",
    dependencies=[require_access(required_role=UserRole.ADMIN)],
)
async def delete_answer(
    current_user: CurrentActiveUser,
    question_id: UUID,
    answer_id: UUID,
    session: SessionDep,
    service: AnswerServiceDep,
) -> None:
    """Удалить ответ.

    Args:
        question_id: UUID вопроса
        answer_id: UUID ответа
        session: Сессия БД

    Raises:
        HTTPException: Если ответ не найден или не принадлежит вопросу
    """

    # Проверка, что ответ принадлежит вопросу
    answer = await service.get_answer(answer_id)
    if not answer or answer.question_id != question_id:
        log.warning(f"⚠️ Ответ {answer_id} не найден для вопроса {question_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ответ с ID {answer_id} не найден для вопроса {question_id}",
        )

    deleted = await service.delete_answer(answer_id)

    if not deleted:
        log.warning(f"⚠️ Ответ не найден для удаления: {answer_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ответ с ID {answer_id} не найден",
        )
