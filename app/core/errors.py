"""Доменные ошибки и единые обработчики исключений (T1.5).

Сервисы поднимают ``DomainError``-наследников, роутеры их не ловят: превращает в ответ
обработчик, зарегистрированный в ``register_exception_handlers``. Формат ошибки:
``{"detail": <строка или список>, "code": "...", "request_id": "..."}`` — ``detail``
сохранён ради совместимости с фронтендом.
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import DBAPIError, IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.loggers import log


class DomainError(Exception):
    """Базовая ошибка предметной области; ``str(e)`` показывается клиенту."""

    status_code = 400
    code = "domain_error"

    def __init__(self, message: str = "") -> None:
        super().__init__(message or self.__class__.__name__)
        self.message = message or self.__class__.__name__


class NotFoundError(DomainError):
    status_code = 404
    code = "not_found"


class ConflictError(DomainError):
    status_code = 409
    code = "conflict"


class PaymentRequiredError(DomainError):
    """Функция платная, а активной подписки с ней нет."""

    status_code = 402
    code = "payment_required"


class ForbiddenError(DomainError):
    status_code = 403
    code = "forbidden"


class DomainValidationError(DomainError, ValueError):
    """Нарушено бизнес-правило. Наследует ValueError ради совместимости со старым кодом."""

    status_code = 400
    code = "validation_error"


def request_id_of(request: Request) -> str | None:
    return getattr(request.state, "request_id", None)


def error_body(request: Request, detail: Any, code: str) -> dict[str, Any]:
    return {"detail": detail, "code": code, "request_id": request_id_of(request)}


def _safe_validation_errors(exc: RequestValidationError) -> list[dict[str, Any]]:
    """Ошибки валидации без эха входных данных (там могут быть пароли и токены)."""
    cleaned = []
    for err in exc.errors():
        item = {k: v for k, v in err.items() if k not in ("input", "ctx", "url")}
        cleaned.append(jsonable_encoder(item))
    return cleaned


async def _unhandled(request: Request, exc: Exception):
    # Единственное место, где неожиданная ошибка логируется со стеком
    log.opt(exception=exc).error(
        f"Unhandled error on {request.method} {request.url.path} "
        f"request_id={request_id_of(request)}"
    )
    return JSONResponse(
        status_code=500,
        content=error_body(request, "Internal server error", "internal_error"),
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def _domain(request: Request, exc: DomainError):
        log.warning(f"{exc.code}: {exc.message}")
        return JSONResponse(
            status_code=exc.status_code, content=error_body(request, exc.message, exc.code)
        )

    @app.exception_handler(IntegrityError)
    async def _integrity(request: Request, exc: IntegrityError):
        # Параметры запроса в лог не пишем: там могут быть персональные данные
        log.warning(f"IntegrityError: {type(exc.orig).__name__}")
        return JSONResponse(
            status_code=409,
            content=error_body(request, "Конфликт данных: запись уже существует", "conflict"),
        )

    @app.exception_handler(DBAPIError)
    async def _dbapi(request: Request, exc: DBAPIError):
        # SQLSTATE класса 22 — «неверные данные» (значение вне диапазона, NUL-байт, плохой enum):
        # это ошибка клиента. Остальное — настоящий сбой БД.
        sqlstate = getattr(exc.orig, "sqlstate", None) or getattr(
            getattr(exc.orig, "__cause__", None), "sqlstate", None
        )
        if isinstance(sqlstate, str) and sqlstate.startswith("22"):
            log.warning(f"Некорректные данные запроса: sqlstate={sqlstate}")
            return JSONResponse(
                status_code=422,
                content=error_body(request, "Некорректные данные запроса", "invalid_data"),
            )
        return await _unhandled(request, exc)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content=error_body(request, _safe_validation_errors(exc), "validation_error"),
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content=error_body(request, exc.detail, f"http_{exc.status_code}"),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RateLimitExceeded)
    async def _rate(request: Request, exc: RateLimitExceeded):
        return JSONResponse(
            status_code=429,
            content=error_body(request, "Слишком много запросов, попробуйте позже", "rate_limited"),
        )

    app.add_exception_handler(Exception, _unhandled)
