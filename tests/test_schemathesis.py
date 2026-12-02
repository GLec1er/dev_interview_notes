"""Fuzz по OpenAPI: ни один запрос не должен давать 5xx (T1.2)."""

import asyncio
import uuid

import pytest
import schemathesis
from hypothesis import HealthCheck, settings
from schemathesis.checks import not_a_server_error
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

import app.db.models  # noqa: F401
from app.core.auth import SecurityUtils
from app.core.main import create_app
from app.db import database
from app.db.models.auth import User, UserRole

application = create_app()
schema = schemathesis.openapi.from_asgi("/openapi.json", application)
# Выход из системы и сброс пароля не имеют смысла в fuzz-прогоне с общей учёткой
schema = schema.exclude(path_regex=r".*/auth/(logout|forgot-password)$")


@pytest.fixture
def no_smtp(monkeypatch):
    """Письма не отправляем: недоступный SMTP — не ошибка API, а внешний сбой."""
    from unittest.mock import AsyncMock

    from app.services.feedback import feedback_service

    monkeypatch.setattr(feedback_service, "send_feedback", AsyncMock(return_value=True))


@pytest.fixture
def admin_headers(engine):
    async def _make():
        from sqlalchemy.ext.asyncio import async_sessionmaker

        eng = create_async_engine(database.settings.database.database_url, poolclass=NullPool)
        async with async_sessionmaker(eng, expire_on_commit=False)() as s:
            user = User(
                first_name="Fuzz",
                last_name="Admin",
                email=f"{uuid.uuid4().hex[:8]}@example.com",
                password="x",
                is_admin=True,
                role=UserRole.ADMIN,
            )
            s.add(user)
            await s.commit()
            uid = user.id
        await eng.dispose()
        return uid

    uid = asyncio.run(_make())
    token = SecurityUtils.create_access_token({"sub": str(uid), "tv": 0})
    return {"Authorization": f"Bearer {token}"}


@schema.parametrize()
@settings(max_examples=15, deadline=None, suppress_health_check=list(HealthCheck))
def test_no_server_errors(case, admin_headers, no_smtp):
    _check(case, admin_headers)


def _check(case, admin_headers):
    from app.routers import auth as auth_router
    from app.routers import users as users_router

    auth_router.limiter.enabled = False
    users_router.limiter.enabled = False
    response = case.call(headers=admin_headers)
    case.validate_response(response, checks=[not_a_server_error])
