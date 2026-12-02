"""Конфигурация базы данных и сессии."""

from contextlib import asynccontextmanager
from typing import Annotated, AsyncIterator

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.configs import settings

engine = create_async_engine(
    settings.database.database_url,
    echo=settings.database.db_echo,
    hide_parameters=True,  # значения параметров не попадают в тексты ошибок и логи
    pool_size=settings.database.db_pool_size,
    max_overflow=settings.database.db_max_overflow,
    pool_timeout=settings.database.db_pool_timeout,
    pool_recycle=settings.database.db_pool_recycle,
    pool_pre_ping=settings.database.db_pool_pre_ping,
    connect_args=settings.database.connect_args,
)


AsyncSessionFactory = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,  # чтобы объекты не становились "отсоединенными" после коммита
    autoflush=False,  # отключаем autoflush для явного контроля
    autocommit=False,  # отключаем autocommit для явного контроля
)


SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    """
    Зависимость для получения сессии базы данных.
    Принцип работы:
    - Создает новую сессию для каждого запроса.
    - Коммитит транзакцию, если запрос успешен; для безопасных методов (GET/HEAD/OPTIONS)
      коммита нет: транзакция чтения просто завершается.
    - Откатывает транзакцию в случае ошибки.
    - Закрывает сессию после завершения запроса.
    """
    async with AsyncSessionFactory() as session:
        try:
            yield session
            if request.method in SAFE_METHODS:
                await session.rollback()
            else:
                await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


# Тип для аннотации зависимостей сессии в FastAPI
# scope="function": коммит выполняется ДО отправки ответа, поэтому сбой commit
# превращается в 5xx, а не прячется за уже отправленным 2xx (ARC-6/DB-5).
SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]


# ---------------------------------------------------------------- #
# Контекстный менеджер для работы с сессией
@asynccontextmanager
async def session_ctx() -> AsyncIterator[AsyncSession]:
    """Контекстный менеджер для работы с сессией базы данных."""
    async with AsyncSessionFactory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
