"""Server-Timing: длительность и число SQL-запросов (T1.12)."""

import re


async def test_header_has_app_and_db_durations_and_query_count(client):
    r = await client.get("/api/v1/home/")
    header = r.headers["Server-Timing"]
    m = re.fullmatch(r'app;dur=([\d.]+), db;dur=([\d.]+);desc="(\d+) queries"', header)
    assert m, header
    assert int(m.group(3)) >= 3  # home делает несколько агрегирующих запросов
    assert float(m.group(1)) >= float(m.group(2))


async def test_health_live_makes_no_sql(client):
    r = await client.get("/health/live")
    assert r.headers["Server-Timing"].endswith('desc="0 queries"')


async def test_query_count_is_per_request_not_cumulative(client):
    first = await client.get("/api/v1/home/")
    second = await client.get("/api/v1/home/")
    assert (
        first.headers["Server-Timing"].split('desc="')[1]
        == second.headers["Server-Timing"].split('desc="')[1]
    )


async def test_server_timing_can_be_disabled():
    from types import SimpleNamespace

    from app.core.configs import settings
    from app.core.main import create_app

    off = SimpleNamespace(
        app=SimpleNamespace(**{**settings.app.model_dump(), "server_timing": False}),
        is_production=False,
    )
    off.app.cors_origins = settings.app.cors_origins
    names = [m.cls.__name__ for m in create_app(off).user_middleware]
    assert "ServerTimingMiddleware" not in names
    assert "RequestIdMiddleware" in names


def test_server_timing_default_depends_on_environment(monkeypatch):
    from app.core.configs.app import AppSettings

    monkeypatch.delenv("SERVER_TIMING", raising=False)
    assert AppSettings(ENVIRONMENT="production").server_timing is False
    assert AppSettings(ENVIRONMENT="Production").server_timing is False
    assert AppSettings(ENVIRONMENT="development").server_timing is True
    assert AppSettings(ENVIRONMENT="production", SERVER_TIMING="true").server_timing is True
    assert AppSettings(ENVIRONMENT="development", SERVER_TIMING="false").server_timing is False
