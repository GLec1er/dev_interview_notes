# alembic/env.py
import asyncio
import os
import sys
from logging.config import fileConfig
from pathlib import Path

from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from alembic import context

# Добавляем корень проекта в Python path
sys.path.append(str(Path(__file__).parent.parent))

from app.core.configs import settings
from app.db.models.base import Base

# Загружаем конфигурацию Alembic
config = context.config

# Настраиваем логирование
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# URL базы данных: ALEMBIC_DATABASE_URL (тесты, одноразовые БД) или настройки приложения
config.set_main_option(
    "sqlalchemy.url", os.environ.get("ALEMBIC_DATABASE_URL") or settings.database.database_url
)

# Указываем метаданные
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Запуск миграций в офлайн-режиме."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """Запуск миграций."""
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        # Важные опции для работы с существующими таблицами
        include_object=lambda object, name, type_, reflected, compare_to: (
            # Исключаем таблицу alembic_version из сравнения
            not (type_ == "table" and name == "alembic_version")
        ),
        compare_type=True,
        compare_server_default=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Асинхронный запуск миграций."""
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Запуск миграций в онлайн-режиме."""
    # Тесты (pytest-alembic) передают готовое синхронное соединение
    connection = config.attributes.get("connection")
    if connection is not None:
        if hasattr(connection, "connect"):  # Engine
            with connection.connect() as conn:
                do_run_migrations(conn)
                conn.commit()
        else:
            do_run_migrations(connection)
        return
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
