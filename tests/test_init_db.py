"""init_db на пустой базе создаёт схему и (best effort) pg_stat_statements."""

import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import create_async_engine

from tests.conftest import TEST_DATABASE_URL

ADMIN_URL = TEST_DATABASE_URL.replace("+asyncpg", "+psycopg")


async def test_fresh_database_gets_schema_and_pg_stat_statements(monkeypatch):
    from app.db import init_db

    name = f"init_{uuid.uuid4().hex[:10]}"
    admin = create_engine(ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'CREATE DATABASE "{name}"'))
    url = ADMIN_URL.rsplit("/", 1)[0] + f"/{name}"
    try:
        with create_engine(url).connect() as c:
            available = c.execute(
                text("SELECT 1 FROM pg_available_extensions WHERE name='pg_stat_statements'")
            ).first()
        if not available:
            pytest.skip("pg_stat_statements not available in this Postgres")
        monkeypatch.setattr(
            init_db, "engine", create_async_engine(url.replace("+psycopg", "+asyncpg"))
        )
        assert await init_db._create_schema_if_fresh() is True
        with create_engine(url).connect() as c:
            ext = c.execute(
                text("SELECT 1 FROM pg_extension WHERE extname='pg_stat_statements'")
            ).first()
            has_users = c.execute(text("SELECT to_regclass('public.users')")).scalar()
        assert has_users == "users"
        assert ext is not None
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        admin.dispose()
