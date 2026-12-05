"""Личный прогресс: выполненные и избранные вопросы одним запросом."""

from fastapi import APIRouter

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.repositories.question_progress import get_progress_ids
from app.schemas.progress import ProgressResponse
from app.services.auth import CurrentActiveUser

router = APIRouter(prefix=f"{settings.app.api_prefix}/me", tags=["Progress"])


@router.get(
    "/progress",
    response_model=ProgressResponse,
    description="Степень знания (прошёл/частично/не прошёл) и избранные вопросы (только видимые)",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.QUESTION,
        )
    ],
)
async def get_my_progress(current_user: CurrentActiveUser, session: SessionDep):
    ids = await get_progress_ids(session, current_user)
    return ProgressResponse(
        completed_ids=ids["passed"],
        partial_ids=ids["partial"],
        failed_ids=ids["failed"],
        due_ids=ids["due"],
        favorite_ids=ids["favorite"],
    )
