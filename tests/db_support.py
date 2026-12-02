"""Helpers for tests that need a real Postgres (see TEST_DB_PORT in conftest.py)."""

import os
import unittest

import httpx
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

DB_AVAILABLE = bool(os.environ.get("TEST_DB_PORT"))
requires_db = unittest.skipUnless(DB_AVAILABLE, "set TEST_DB_PORT to run DB integration tests")


class ApiTestCase(unittest.IsolatedAsyncioTestCase):
    """Fresh schema per test, NullPool engine (each test has its own event loop)."""

    async def asyncSetUp(self):
        import app.db.models  # noqa: F401
        from app.core.main import app
        from app.db import database
        from app.db.models.base import Base
        from app.routers import auth as auth_router

        self.engine = create_async_engine(
            database.settings.database.database_url, poolclass=NullPool
        )
        database.AsyncSessionFactory.configure(bind=self.engine)
        auth_router.limiter.enabled = False
        async with self.engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        )
        self.session_factory = database.AsyncSessionFactory

    async def asyncTearDown(self):
        await self.client.aclose()
        await self.engine.dispose()
