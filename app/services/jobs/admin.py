"""Админка сбора: источники, запуски, обзор."""

from datetime import timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.configs import settings
from app.core.errors import ConflictError, DomainValidationError, NotFoundError
from app.db.models.auth import User
from app.db.models.jobs import MANUAL_PLATFORM, JobCollectionRun, JobPosting, JobSource
from app.schemas.jobs import (
    JobRunOut,
    JobsAdminOverview,
    JobSourceCreate,
    JobSourceUpdate,
)
from app.services.jobs import runs
from app.services.jobs.sources import PLATFORMS


def _check_platform(platform: str) -> None:
    if platform not in PLATFORMS:
        raise DomainValidationError(
            f"Неизвестная площадка «{platform}». Доступны: {', '.join(PLATFORMS)}"
        )


async def _unique(session: AsyncSession, platform: str, slug: str, skip_id: int | None) -> None:
    stmt = select(exists().where(JobSource.platform == platform, JobSource.slug == slug))
    if skip_id is not None:
        stmt = select(
            exists().where(
                JobSource.platform == platform, JobSource.slug == slug, JobSource.id != skip_id
            )
        )
    if await session.scalar(stmt):
        raise ConflictError(f"Источник {platform}:{slug} уже есть")


async def list_sources(
    session: AsyncSession,
    *,
    q: str | None,
    status: str | None,
    platform: str | None,
    enabled: bool | None,
) -> list[JobSource]:
    stmt = select(JobSource)
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                JobSource.company.ilike(like),
                JobSource.slug.ilike(like),
                JobSource.catalog.ilike(like),
            )
        )
    if status == "never":
        stmt = stmt.where(JobSource.last_status.is_(None))
    elif status:
        stmt = stmt.where(JobSource.last_status == status)
    if platform:
        stmt = stmt.where(JobSource.platform == platform)
    if enabled is not None:
        stmt = stmt.where(JobSource.enabled.is_(enabled))
    stmt = stmt.order_by(
        (JobSource.last_status == "error").desc().nulls_last(), JobSource.company, JobSource.id
    )
    return list((await session.scalars(stmt)).all())


async def create_source(session: AsyncSession, data: JobSourceCreate) -> JobSource:
    _check_platform(data.platform)
    await _unique(session, data.platform, data.slug, None)
    source = JobSource(
        platform=data.platform,
        slug=data.slug,
        company=data.company,
        careers_url=str(data.careers_url) if data.careers_url else None,
        note=data.note,
        enabled=data.platform != MANUAL_PLATFORM,
        origin="admin",
        jobs_count=0,
    )
    session.add(source)
    await session.flush()
    await session.refresh(source)
    return source


async def update_source(
    session: AsyncSession, source_id: int, data: JobSourceUpdate
) -> tuple[JobSource, dict[str, Any]]:
    source = await session.get(JobSource, source_id)
    if source is None:
        raise NotFoundError("Источник не найден")
    changes = data.model_dump(exclude_unset=True)
    if "careers_url" in changes and changes["careers_url"] is not None:
        changes["careers_url"] = str(changes["careers_url"])
    platform = changes.get("platform", source.platform)
    slug = changes.get("slug", source.slug)
    if "platform" in changes:
        _check_platform(platform)
    if (platform, slug) != (source.platform, source.slug):
        await _unique(session, platform, slug, source.id)
    if changes.get("enabled") and platform == MANUAL_PLATFORM:
        raise DomainValidationError("У источника без площадки нет автосбора: укажите площадку")
    diff: dict[str, Any] = {}
    for key, value in changes.items():
        if getattr(source, key) != value:
            diff[key] = {"from": getattr(source, key), "to": value}
            setattr(source, key, value)
    await session.flush()
    await session.refresh(source)
    return source, diff


async def list_runs(session: AsyncSession, limit: int = 20) -> list[JobCollectionRun]:
    return list(
        (
            await session.scalars(
                select(JobCollectionRun).order_by(JobCollectionRun.created_at.desc()).limit(limit)
            )
        ).all()
    )


async def start_run(
    session: AsyncSession, admin: User, source_ids: list[int] | None
) -> JobCollectionRun:
    if source_ids:
        found = set(
            await session.scalars(
                select(JobSource.id).where(
                    JobSource.id.in_(source_ids), JobSource.platform != MANUAL_PLATFORM
                )
            )
        )
        missing = set(source_ids) - found
        if missing:
            raise NotFoundError(f"Нет источников с автосбором: {sorted(missing)}")
    return await runs.enqueue(session, "manual", requested_by=admin.id, source_ids=source_ids)


async def overview(session: AsyncSession) -> JobsAdminOverview:
    total, enabled, failing = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(
                    JobSource.enabled.is_(True), JobSource.platform != MANUAL_PLATFORM
                ),
                func.count().filter(JobSource.enabled.is_(True), JobSource.last_status == "error"),
            ).select_from(JobSource)
        )
    ).one()
    postings = await session.scalar(
        select(func.count()).select_from(JobPosting).where(JobPosting.closed_at.is_(None))
    )
    last_scheduled = await session.scalar(
        select(func.max(JobCollectionRun.created_at)).where(JobCollectionRun.trigger == "schedule")
    )
    interval = settings.jobs.collect_interval_hours
    next_at = last_scheduled + timedelta(hours=interval) if last_scheduled else None
    return JobsAdminOverview(
        platforms=list(PLATFORMS),
        sources_total=total,
        sources_enabled=enabled,
        sources_failing=failing,
        postings_open=postings or 0,
        interval_hours=interval,
        next_scheduled_at=next_at if settings.jobs.schedule_enabled else None,
        runs=[JobRunOut.model_validate(r) for r in await list_runs(session)],
    )


async def get_run(session: AsyncSession, run_id: UUID) -> JobCollectionRun:
    run = await session.get(JobCollectionRun, run_id)
    if run is None:
        raise NotFoundError("Запуск не найден")
    return run
