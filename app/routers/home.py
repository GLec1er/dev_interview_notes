"""Публичная витрина вопросов и компаний."""

from fastapi import APIRouter

from app.core.configs import settings
from app.schemas.home import HomeResponse
from app.services.deps import HomeServiceDep

router = APIRouter(prefix=f"{settings.app.api_prefix}/home", tags=["Home"])


@router.get("/", response_model=HomeResponse)
async def get_home(service: HomeServiceDep):
    return await service.get_home()
