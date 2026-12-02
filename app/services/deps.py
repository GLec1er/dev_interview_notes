"""Зависимости FastAPI для сервисов: ``service: Annotated[XService, Depends(get_x_service)]``.

Сервис получает ту же сессию, что и остальные зависимости запроса (кэш зависимостей).
"""

from typing import Annotated

from fastapi import Depends

from app.db.database import SessionDep
from app.services.answer import AnswerService
from app.services.category import CategoryService
from app.services.company import CompanyService
from app.services.home import HomeService
from app.services.question import QuestionService
from app.services.question_completion import QuestionCompletionService
from app.services.question_favorite import QuestionFavoriteService
from app.services.roadmap import RoadmapService
from app.services.user import AuthService
from app.services.user_admin import UserService


def get_home_service(session: SessionDep) -> HomeService:
    return HomeService.from_session(session)


def get_answer_service(session: SessionDep) -> AnswerService:
    return AnswerService.from_session(session)


def get_category_service(session: SessionDep) -> CategoryService:
    return CategoryService.from_session(session)


def get_company_service(session: SessionDep) -> CompanyService:
    return CompanyService.from_session(session)


def get_question_service(session: SessionDep) -> QuestionService:
    return QuestionService.from_session(session)


def get_completion_service(session: SessionDep) -> QuestionCompletionService:
    return QuestionCompletionService.from_session(session)


def get_favorite_service(session: SessionDep) -> QuestionFavoriteService:
    return QuestionFavoriteService.from_session(session)


def get_roadmap_service(session: SessionDep) -> RoadmapService:
    return RoadmapService.from_session(session)


def get_user_service(session: SessionDep) -> UserService:
    return UserService.from_session(session)


def get_auth_service(session: SessionDep) -> AuthService:
    return AuthService.from_session(session)


AnswerServiceDep = Annotated[AnswerService, Depends(get_answer_service)]
CategoryServiceDep = Annotated[CategoryService, Depends(get_category_service)]
CompanyServiceDep = Annotated[CompanyService, Depends(get_company_service)]
QuestionServiceDep = Annotated[QuestionService, Depends(get_question_service)]
CompletionServiceDep = Annotated[QuestionCompletionService, Depends(get_completion_service)]
FavoriteServiceDep = Annotated[QuestionFavoriteService, Depends(get_favorite_service)]
RoadmapServiceDep = Annotated[RoadmapService, Depends(get_roadmap_service)]
AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
HomeServiceDep = Annotated[HomeService, Depends(get_home_service)]
UserServiceDep = Annotated[UserService, Depends(get_user_service)]
