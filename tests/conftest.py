"""Общая тестовая сетка.

* Postgres: либо ``TEST_DATABASE_URL`` (CI-сервис, локальная БД), либо одноразовый
  контейнер testcontainers. Поднимается ДО импорта приложения, чтобы engine приложения
  сразу смотрел на тестовую БД (настоящая БД разработчика не затрагивается).
* Схема строится один раз за сессию (``build_schema``).
* Изоляция: после каждого теста все таблицы очищаются TRUNCATE. Savepoint-схема не
  подходит: приложение, импортёр и скрипты открывают собственные сессии и коммитят.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Callable
from types import SimpleNamespace
from urllib.parse import urlparse
from uuid import uuid4

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

for key, value in {
    "SECRET_KEY": "test-access-secret-key-0123456789abcdef",
    "REFRESH_SECRET_KEY": "test-refresh-secret-key-fedcba9876543210",
    "SMTP_SERVER": "smtp.test.local",
    "SMTP_PORT": "465",
    "SMTP_USER": "test@test.local",
    "SMTP_PASSWORD": "test-password",
    "SENDER_EMAIL": "test@test.local",
    "SENDER_NAME": "Test",
    "PASSWORD_RESET_EXPIRE_MINUTES": "30",
    "FRONTEND_BASE_URL": "http://localhost:5173",
}.items():
    os.environ.setdefault(key, value)

_container = None


def _worker_database(url: str, worker: str) -> str:
    """pytest-xdist: у каждого воркера своя БД ``<имя>_<gw0>`` на том же сервере.

    Тесты чистят таблицы TRUNCATE после себя, поэтому одна общая БД на несколько
    процессов дала бы гонки. БД пересоздаётся с нуля: схему строит ``build_schema``.
    """
    from sqlalchemy import create_engine

    base, name = url.rsplit("/", 1)
    worker_name = f"{name}_{worker}"
    admin = create_engine(
        f"{base}/postgres".replace("+asyncpg", "+psycopg"), isolation_level="AUTOCOMMIT"
    )
    try:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{worker_name}" WITH (FORCE)'))
            c.execute(text(f'CREATE DATABASE "{worker_name}"'))
    finally:
        admin.dispose()
    return f"{base}/{worker_name}"


def _start_database() -> str:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        # без TEST_DATABASE_URL каждый процесс (и каждый воркер xdist) поднимает свой контейнер
        from testcontainers.postgres import PostgresContainer

        global _container
        _container = PostgresContainer("postgres:15-alpine", driver="asyncpg")
        _container.start()
        url = _container.get_connection_url()
    elif worker := os.environ.get("PYTEST_XDIST_WORKER"):
        url = _worker_database(url, worker)
    parsed = urlparse(url.replace("+asyncpg", ""))
    os.environ["DB_HOST"] = parsed.hostname or "localhost"
    os.environ["DB_PORT"] = str(parsed.port or 5432)
    os.environ["DB_USER"] = parsed.username or "postgres"
    os.environ["DB_PASSWORD"] = parsed.password or ""
    os.environ["DB_NAME"] = parsed.path.lstrip("/")
    os.environ["FAVORITES_TEST_DATABASE_URL"] = url
    return url


TEST_DATABASE_URL = _start_database()


def pytest_sessionfinish(session, exitstatus):
    if _container is not None:
        _container.stop()


def build_schema() -> None:
    """Строит схему тем же путём, что и прод: ``alembic upgrade head``."""
    from alembic.config import Config

    from alembic import command

    command.upgrade(Config("alembic.ini"), "head")


_schema_ready = False


def _ensure_schema() -> None:
    global _schema_ready
    if not _schema_ready:
        build_schema()
        _schema_ready = True


@pytest.fixture(scope="session", autouse=True)
def _schema():
    _ensure_schema()


@pytest.fixture(scope="session", autouse=True)
def _fast_hashing():
    """Дешёвые параметры argon2/bcrypt в тестах (прод остаётся на дефолтах)."""
    from pwdlib import PasswordHash
    from pwdlib.hashers.argon2 import Argon2Hasher
    from pwdlib.hashers.bcrypt import BcryptHasher

    from app.core import auth

    auth.password_hash = PasswordHash(
        (Argon2Hasher(time_cost=1, memory_cost=8, parallelism=1), BcryptHasher(rounds=4))
    )


@pytest_asyncio.fixture(autouse=True, loop_scope="function")
async def _clean_db():
    yield
    engine = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    try:
        async with engine.begin() as conn:
            tables = (
                (
                    await conn.execute(
                        text(
                            "SELECT quote_ident(tablename) FROM pg_tables "
                            "WHERE schemaname='public' AND tablename <> 'alembic_version'"
                        )
                    )
                )
                .scalars()
                .all()
            )
            if tables:
                await conn.execute(text(f"TRUNCATE {', '.join(tables)} RESTART IDENTITY CASCADE"))
    finally:
        await engine.dispose()


@pytest_asyncio.fixture(loop_scope="function")
async def engine():
    """NullPool: у каждого теста свой event loop, пул соединений не переиспользуется."""
    import app.db.models  # noqa: F401
    from app.db import database

    eng = create_async_engine(database.settings.database.database_url, poolclass=NullPool)
    database.AsyncSessionFactory.configure(bind=eng)
    database.engine.sync_engine.dispose()
    yield eng
    await eng.dispose()


@pytest.fixture
def app(engine):
    from app.core.main import create_app
    from app.routers import auth as auth_router
    from app.routers import mfa as mfa_router
    from app.routers import users as users_router

    auth_router.limiter.enabled = False
    mfa_router.limiter.enabled = False
    users_router.limiter.enabled = False
    return create_app()


@pytest_asyncio.fixture(loop_scope="function")
async def client(app) -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as c:
        yield c


@pytest_asyncio.fixture(loop_scope="function")
async def session(engine) -> AsyncIterator[AsyncSession]:
    async with async_sessionmaker(engine, expire_on_commit=False)() as s:
        yield s


PASSWORD = "Passw0rd!x"


@pytest_asyncio.fixture(loop_scope="function")
async def make_user(session) -> Callable:
    from app.core.auth import SecurityUtils
    from app.db.models.auth import User, UserRole

    hashed = await SecurityUtils.aget_password_hash(PASSWORD)

    async def _make(admin: bool = False, **kw) -> SimpleNamespace:
        email = kw.pop("email", f"{uuid4().hex[:10]}@example.com")
        user = User(
            first_name=kw.pop("first_name", "Test"),
            last_name=kw.pop("last_name", "User"),
            email=email,
            password=hashed,
            is_admin=admin,
            role=UserRole.ADMIN if admin else UserRole.USER,
            **kw,
        )
        session.add(user)
        await session.commit()
        return SimpleNamespace(id=user.id, email=email, password=PASSWORD, model=user)

    return _make


async def _login(app, email: str) -> httpx.AsyncClient:
    c = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
    r = await c.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return c


@pytest_asyncio.fixture(loop_scope="function")
async def user_client(app, make_user):
    u = await make_user()
    c = await _login(app, u.email)
    c.user = u
    yield c
    await c.aclose()


@pytest_asyncio.fixture(loop_scope="function")
async def admin_client(app, make_user):
    u = await make_user(admin=True)
    c = await _login(app, u.email)
    c.user = u
    yield c
    await c.aclose()


@pytest.fixture
def count_queries(engine):
    """Контекстный менеджер: считает SQL-запросы, выполненные внутри блока."""
    from contextlib import contextmanager

    from sqlalchemy import event

    @contextmanager
    def _count():
        statements: list[str] = []

        def _on_execute(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)

        event.listen(engine.sync_engine, "before_cursor_execute", _on_execute)
        try:
            yield statements
        finally:
            event.remove(engine.sync_engine, "before_cursor_execute", _on_execute)

    return _count
