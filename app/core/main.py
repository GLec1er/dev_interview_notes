"""Основная точка входа FastAPI приложения."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.auth import check_password_backend
from app.core.configs import settings
from app.core.errors import register_exception_handlers
from app.core.loggers import configure_logger, log
from app.core.media import media_app
from app.core.middleware import (
    CookieAuthMiddleware,
    OriginCheckMiddleware,
    RequestIdMiddleware,
    ServerTimingMiddleware,
)
from app.db.database import engine
from app.routers.admin import router as admin_router
from app.routers.ai_review import router as ai_review_router
from app.routers.answers import router as answer_router
from app.routers.auth import router as auth_router
from app.routers.billing import router as billing_router
from app.routers.category import router as category_router
from app.routers.companies import router as companies_router
from app.routers.home import router as home_router
from app.routers.jobs import router as jobs_router
from app.routers.mfa import router as mfa_router
from app.routers.mock_interviews import router as mock_interviews_router
from app.routers.progress import router as progress_router
from app.routers.question_completion import router as question_completion_router
from app.routers.question_favorite import router as question_favorite_router
from app.routers.questions import router as question_router
from app.routers.roadmap import router as roadmap_router
from app.routers.sd_lab import router as sd_lab_router
from app.routers.study import router as study_router
from app.routers.users import router as users_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logger()
    check_password_backend()  # падаем на старте, если нет bcrypt
    yield
    log.info("Завершение работы приложения...")
    await engine.dispose()  # закрыть соединения пула до остановки процесса


ROUTERS = (
    home_router,
    question_router,
    answer_router,
    category_router,
    companies_router,
    question_completion_router,
    question_favorite_router,
    progress_router,
    study_router,
    ai_review_router,
    billing_router,
    jobs_router,
    mock_interviews_router,
    roadmap_router,
    sd_lab_router,
    auth_router,
    mfa_router,
    users_router,
    admin_router,
)


async def _origin_rejected(scope, origin: str) -> None:
    from app.services.security_events import RequestMeta, SecurityEventType, record_event

    client = scope.get("client")
    await record_event(
        SecurityEventType.ORIGIN_REJECTED,
        RequestMeta(ip=client[0] if client else None),
        details={"origin": origin[:200], "path": scope.get("path"), "method": scope.get("method")},
    )


def create_app(app_settings=None) -> FastAPI:
    """Фабрика приложения: без побочных эффектов при импорте."""
    cfg = app_settings or settings
    docs_enabled = not cfg.is_production
    application = FastAPI(
        title=cfg.app.app_name,
        description=cfg.app.app_description,
        version=cfg.app.app_version,
        lifespan=lifespan,
        # В production документация и схема отключены
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.app.cors_origins,
        allow_credentials=cfg.app.cors_allow_credentials,
        allow_methods=cfg.app.cors_allow_methods,
        allow_headers=cfg.app.cors_allow_headers,
    )
    application.add_middleware(
        OriginCheckMiddleware, allowed_origins=cfg.app.cors_origins, on_reject=_origin_rejected
    )
    application.add_middleware(CookieAuthMiddleware)
    if cfg.app.server_timing:
        application.add_middleware(ServerTimingMiddleware)
    application.add_middleware(RequestIdMiddleware)
    register_exception_handlers(application)
    for router in ROUTERS:
        application.include_router(router)
    application.mount(f"{cfg.app.api_prefix}/media", media_app(), name="media")

    @application.get("/", response_model=dict[str, str])
    async def root():
        """Root endpoint."""
        return {
            "message": "Welcome to Interview Notes API",
            "docs": "/docs",
            "openapi": "/openapi.json",
        }

    @application.get("/health/live", response_model=dict[str, str])
    async def health_live():
        """Liveness: процесс жив и отвечает. Не ходит в БД."""
        return {"status": "ok"}

    @application.get("/health/ready", response_model=dict[str, str])
    async def health_ready():
        """Readiness: БД доступна. При сбое 503 без деталей (текст ошибки только в лог)."""
        try:
            async with engine.connect() as conn:
                await conn.scalar(text("SELECT 1"))
        except Exception as e:
            log.error(f"Readiness check failed: {e}")
            return JSONResponse(status_code=503, content={"status": "unavailable"})
        return {"status": "ok"}

    return application


app = create_app()
