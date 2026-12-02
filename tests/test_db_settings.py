"""T2.8: таймауты соединений, application_name, dispose в lifespan, чтение без commit."""

from unittest.mock import AsyncMock

import pytest
from sqlalchemy import event, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.core.configs.database import DatabaseSettings
from tests.factories import make_category, make_question


def test_connect_args_defaults():
    args = DatabaseSettings().connect_args
    assert args["command_timeout"] == 10
    assert args["server_settings"] == {
        "statement_timeout": "5000",
        "idle_in_transaction_session_timeout": "15000",
        "application_name": "interviewbox-api",
    }


async def test_application_engine_uses_the_settings(engine):
    """Боевой engine приложения подключается с таймаутами и application_name."""
    from app.db import database

    async with database.engine.connect() as conn:
        assert await conn.scalar(text("SHOW application_name")) == "interviewbox-api"
        assert await conn.scalar(text("SHOW statement_timeout")) == "5s"
        assert await conn.scalar(text("SHOW idle_in_transaction_session_timeout")) == "15s"
        visible = await conn.scalar(
            text(
                "SELECT count(*) FROM pg_stat_activity WHERE application_name = 'interviewbox-api'"
            )
        )
        assert visible >= 1
    await database.engine.dispose()


async def test_slow_statement_is_cancelled():
    from app.db import database

    cfg = DatabaseSettings(db_statement_timeout_ms=300)
    eng = create_async_engine(
        database.settings.database.database_url, poolclass=NullPool, connect_args=cfg.connect_args
    )
    try:
        async with eng.connect() as conn:
            with pytest.raises(DBAPIError, match="statement timeout"):
                await conn.execute(text("SELECT pg_sleep(3)"))
    finally:
        await eng.dispose()


async def test_lifespan_disposes_the_engine(app, monkeypatch):
    from app.core import main

    fake = AsyncMock()
    monkeypatch.setattr(main, "engine", fake)
    async with main.lifespan(app):
        fake.dispose.assert_not_awaited()
    fake.dispose.assert_awaited_once()


async def test_read_only_requests_do_not_commit(user_client, session, engine):
    cat = await make_category(session)
    q = await make_question(session, cat)
    commits = []
    event.listen(engine.sync_engine, "commit", lambda conn: commits.append(1))

    assert (await user_client.get("/api/v1/questions/")).status_code == 200
    assert (await user_client.get(f"/api/v1/questions/by-slug/{q.slug}")).status_code == 200
    assert (await user_client.get("/api/v1/me/progress")).status_code == 200
    assert commits == []

    assert (await user_client.post(f"/api/v1/questions/{q.id}/complete")).status_code == 200
    assert commits == [1]
    # и записанное действительно сохранено
    assert (await user_client.get("/api/v1/me/progress")).json()["completed_ids"] == [str(q.id)]
