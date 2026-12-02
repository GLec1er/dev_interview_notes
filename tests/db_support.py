"""Совместимость: unittest-классы, использующие общую сетку из conftest.py."""

import unittest

import httpx
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from tests.conftest import _ensure_schema

# БД теперь есть всегда (testcontainers или TEST_DATABASE_URL), декоратор оставлен для читаемости
requires_db = lambda cls: cls  # noqa: E731


class ApiTestCase(unittest.IsolatedAsyncioTestCase):
    """Каждый тест — свой engine (NullPool); очистку данных делает autouse-фикстура."""

    async def asyncSetUp(self):
        import app.db.models  # noqa: F401
        from app.core.main import create_app
        from app.db import database
        from app.routers import auth as auth_router
        from app.routers import users as users_router

        _ensure_schema()
        self.engine = create_async_engine(
            database.settings.database.database_url, poolclass=NullPool
        )
        database.AsyncSessionFactory.configure(bind=self.engine)
        auth_router.limiter.enabled = False
        users_router.limiter.enabled = False
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=create_app()), base_url="http://test"
        )
        self.session_factory = database.AsyncSessionFactory

    async def asyncTearDown(self):
        await self.client.aclose()
        await self.engine.dispose()
