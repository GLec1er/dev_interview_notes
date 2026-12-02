"""Основная точка входа FastAPI приложения."""

from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.configs import settings
from app.core.middleware import CookieAuthMiddleware
from app.db.models.base import Base
from app.db.database import engine
from app.core.auth import check_password_backend
from app.core.loggers import log
from app.routers.home import router as home_router
from app.routers.questions import router as question_router
from app.routers.answers import router as answer_router
from app.routers.category import router as category_router
from app.routers.companies import router as companies_router
from app.routers.auth import router as auth_router
from app.routers.users import router as users_router
from app.routers.question_completion import router as question_completion_router
from app.routers.question_favorite import router as question_favorite_router
from app.routers.roadmap import router as roadmap_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_password_backend()  # падаем на старте, если нет bcrypt
    # log.info("Создание таблиц в БД...")
    # async with engine.begin() as conn:
    #     await conn.run_sync(Base.metadata.create_all)
    # log.info("Таблицы успешно созданы/проверены")
    yield
    log.info("Завершение работы приложения...")


_docs_enabled = not settings.is_production
app = FastAPI(
    title=settings.app.app_name,
    description=settings.app.app_description,
    version=settings.app.app_version,
    lifespan=lifespan,
    # В production документация и схема отключены
    docs_url="/docs" if _docs_enabled else None,
    redoc_url="/redoc" if _docs_enabled else None,
    openapi_url="/openapi.json" if _docs_enabled else None,
)


# Add middlewares
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.app.cors_origins,
    allow_credentials=settings.app.cors_allow_credentials,
    allow_methods=settings.app.cors_allow_methods,
    allow_headers=settings.app.cors_allow_headers,
)
app.add_middleware(CookieAuthMiddleware)


# Root endpoint
app.include_router(home_router)
app.include_router(question_router)
app.include_router(answer_router)
app.include_router(category_router)
app.include_router(companies_router)
app.include_router(question_completion_router)
app.include_router(question_favorite_router)
app.include_router(roadmap_router)
app.include_router(auth_router)
app.include_router(users_router)


@app.get("/", response_model=dict[str, str])
async def root():
    """Root endpoint."""
    return {
        "message": "Welcome to Interview Notes API",
        "docs": "/docs",
        "openapi": "/openapi.json",
    }


@app.get("/health/live", response_model=dict[str, str])
async def health_live():
    """Liveness: процесс жив и отвечает. Не ходит в БД."""
    return {"status": "ok"}


@app.get("/health/ready", response_model=dict[str, str])
async def health_ready():
    """Readiness: БД доступна. При сбое 503 без деталей (текст ошибки только в лог)."""
    try:
        async with engine.connect() as conn:
            await conn.scalar(text("SELECT 1"))
    except Exception as e:
        log.error(f"Readiness check failed: {e}")
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return {"status": "ok"}
