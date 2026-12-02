"""Prepare the database schema before the API starts.

The initial Alembic revision is empty (the base tables were once created by
create_all), so a fresh database cannot be built by migrations alone. For a
database without tables, create the current schema from the models and stamp it
as the latest revision. Otherwise apply pending migrations.
"""

import asyncio

from alembic.config import Config
from sqlalchemy import inspect

import app.db.models  # noqa: F401  (registers all tables on Base.metadata)
from alembic import command
from app.db.database import engine
from app.db.models.base import Base


async def _create_schema_if_fresh() -> bool:
    try:
        async with engine.begin() as conn:
            has_users = await conn.run_sync(lambda c: inspect(c).has_table("users"))
            if has_users:
                return False
            await conn.run_sync(Base.metadata.create_all)
            return True
    finally:
        await engine.dispose()


def main() -> None:
    cfg = Config("alembic.ini")
    fresh = asyncio.run(_create_schema_if_fresh())
    if fresh:
        print("Fresh database: schema created from models, stamping head")
        command.stamp(cfg, "head")
    else:
        print("Existing database: applying migrations")
        command.upgrade(cfg, "head")


if __name__ == "__main__":
    main()
