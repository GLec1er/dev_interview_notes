"""Каталог источников вакансий: начальный список из репозитория и правки админа."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.jobs import MANUAL_PLATFORM, JobPosting, JobSource
from app.services.jobs.vacpar.core import FETCHERS

SOURCES_FILE = Path(__file__).parent / "data" / "sources.json"
PLATFORMS = (*FETCHERS.keys(), MANUAL_PLATFORM)


@lru_cache
def seed_sources() -> list[dict[str, Any]]:
    return json.loads(SOURCES_FILE.read_text(encoding="utf-8"))


async def sync_sources(session: AsyncSession) -> int:
    """Добавляет источники из sources.json, которых ещё нет в базе.

    Существующие строки не трогает: админ мог выключить источник или поправить название.
    Возвращает число добавленных.
    """
    rows = [
        {
            "platform": row["platform"],
            "slug": row["slug"],
            "company": row["company"],
            "catalog": row.get("catalog"),
            "careers_url": row.get("careers_url"),
            "note": row.get("note"),
            "enabled": row["enabled"] and row["platform"] != MANUAL_PLATFORM,
            "origin": "seed",
            "jobs_count": 0,
        }
        for row in seed_sources()
    ]
    if not rows:
        return 0
    result = await session.execute(
        insert(JobSource)
        .values(rows)
        .on_conflict_do_nothing(constraint="uq_job_sources_platform_slug")
        .returning(JobSource.id)
    )
    return len(result.all())


async def collectable_sources(
    session: AsyncSession, source_ids: list[int] | None = None
) -> list[JobSource]:
    """Включённые источники с автосбором (все или выбранные)."""
    stmt = select(JobSource).where(
        JobSource.enabled.is_(True), JobSource.platform != MANUAL_PLATFORM
    )
    if source_ids is not None:
        stmt = stmt.where(JobSource.id.in_(source_ids))
    return list((await session.scalars(stmt.order_by(JobSource.id))).all())


async def backfill_signals(session: AsyncSession, batch: int = 500) -> int:
    """Досчитывает подборки у вакансий, собранных до их появления. Только flush."""
    from app.services.jobs.analysis import collection_signals

    done = 0
    while True:
        jobs = list(
            (
                await session.scalars(
                    select(JobPosting)
                    .where(or_(JobPosting.move_axes.is_(None), JobPosting.countries.is_(None)))
                    .limit(batch)
                )
            ).all()
        )
        if not jobs:
            return done
        for job in jobs:
            for key, value in collection_signals(job).items():
                setattr(job, key, value)
        await session.flush()
        done += len(jobs)
