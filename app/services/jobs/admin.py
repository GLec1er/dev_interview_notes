"""Админка сбора: источники, запуски, обзор."""

import re
from collections import Counter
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
    JobErrorKindOut,
    JobRunErrorGroup,
    JobRunErrorItem,
    JobRunOut,
    JobRunProgress,
    JobsAdminOverview,
    JobSourceCreate,
    JobSourceUpdate,
)
from app.services.jobs import errors, runs
from app.services.jobs.sources import PLATFORMS

# Строка ошибки запуска до появления error_items: «platform:slug — текст»
_LEGACY_ERROR = re.compile(r"^(?P<platform>[^:\s]+):(?P<slug>\S+) — (?P<error>.*)$", re.S)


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
    kind: str | None = None,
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
    if kind:
        stmt = stmt.where(JobSource.last_status == "error")
    stmt = stmt.order_by(
        (JobSource.last_status == "error").desc().nulls_last(),
        JobSource.fail_streak.desc(),
        JobSource.company,
        JobSource.id,
    )
    rows = list((await session.scalars(stmt)).all())
    if kind:
        # Тип выводится из текста ошибки, поэтому фильтр — после запроса (источников сотни)
        rows = [s for s in rows if (errors.classify(s.last_error) or "other") == kind]
    return rows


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
    moved = (platform, slug) != (source.platform, source.slug)
    diff: dict[str, Any] = {}
    for key, value in changes.items():
        if getattr(source, key) != value:
            diff[key] = {"from": getattr(source, key), "to": value}
            setattr(source, key, value)
    if moved:
        # Новый адрес ещё не проверялся: прежняя ошибка и подсказка о переезде к нему не относятся
        source.last_status = source.last_error = source.moved_to = None
        source.last_checked_at = None
        source.fail_streak = 0
        source.auto_disabled_at = None
    if "enabled" in diff and source.enabled:
        # Админ включил источник вручную: счёт ошибок подряд начинается заново
        source.fail_streak = 0
        source.auto_disabled_at = None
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
    # Зависший запуск (воркер умер) иначе заблокирует очередь до таймаута
    cfg = settings.jobs
    await runs.fail_stale(
        session,
        timedelta(minutes=cfg.run_timeout_minutes),
        timedelta(minutes=cfg.run_heartbeat_minutes),
    )
    return await runs.enqueue(session, "manual", requested_by=admin.id, source_ids=source_ids)


def _error_items(stats: dict[str, Any]) -> list[tuple[str, JobRunErrorItem]]:
    items = stats.get("error_items")
    if isinstance(items, list):
        return [
            (
                str(item.get("kind") or errors.classify(item.get("error")) or "other"),
                JobRunErrorItem.model_validate(item),
            )
            for item in items
            if isinstance(item, dict) and item.get("error")
        ]
    result = []
    for line in stats.get("errors") or []:
        match = _LEGACY_ERROR.match(str(line))
        item = (
            JobRunErrorItem(**match.groupdict())
            if match
            else JobRunErrorItem(platform="?", slug="?", error=str(line))
        )
        result.append((errors.classify(item.error) or "other", item))
    return result


def error_groups(stats: dict[str, Any]) -> list[JobRunErrorGroup]:
    """Ошибки запуска по типам: сначала самые частые."""
    grouped: dict[str, list[JobRunErrorItem]] = {}
    for kind, item in _error_items(stats):
        grouped.setdefault(kind, []).append(item)
    groups = []
    for kind, items in sorted(grouped.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        info = errors.describe(kind)
        groups.append(
            JobRunErrorGroup(
                kind=info.kind,  # type: ignore[arg-type]
                label=info.label,
                hint=info.hint,
                side=info.side,
                count=len(items),
                items=items,
            )
        )
    return groups


def run_out(run: JobCollectionRun) -> JobRunOut:
    """Запуск для админки: ход, признак зависания, ошибки по типам."""
    cfg = settings.jobs
    stats = run.stats or {}
    progress = stats.get("progress")
    out = JobRunOut.model_validate(run)
    return out.model_copy(
        update={
            "progress": JobRunProgress.model_validate(progress)
            if isinstance(progress, dict)
            else None,
            "heartbeat_at": runs.heartbeat_at(run) if run.status == "running" else None,
            "stalled": runs.stale_reason(
                run,
                timedelta(minutes=cfg.run_timeout_minutes),
                timedelta(minutes=cfg.run_heartbeat_minutes),
            ),
            "retry_of": stats.get("retry_of"),
            "error_groups": error_groups(stats),
        }
    )


async def overview(session: AsyncSession) -> JobsAdminOverview:
    total, enabled, failing, manual, auto_disabled = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(
                    JobSource.enabled.is_(True), JobSource.platform != MANUAL_PLATFORM
                ),
                func.count().filter(JobSource.enabled.is_(True), JobSource.last_status == "error"),
                func.count().filter(JobSource.platform == MANUAL_PLATFORM),
                func.count().filter(
                    JobSource.enabled.is_(False), JobSource.auto_disabled_at.is_not(None)
                ),
            ).select_from(JobSource)
        )
    ).one()
    failing_errors = await session.scalars(
        select(JobSource.last_error).where(
            JobSource.enabled.is_(True), JobSource.last_status == "error"
        )
    )
    counts = Counter(errors.classify(e) or "other" for e in failing_errors)
    active = await session.scalar(
        select(JobCollectionRun)
        .where(JobCollectionRun.status.in_(runs.ACTIVE))
        .order_by(JobCollectionRun.status.desc(), JobCollectionRun.created_at)  # running раньше
        .limit(1)
    )
    last_success = await session.scalar(
        select(JobCollectionRun)
        .where(JobCollectionRun.status == "succeeded", JobCollectionRun.source_ids.is_(None))
        .order_by(JobCollectionRun.finished_at.desc())
        .limit(1)
    )
    postings = await session.scalar(
        select(func.count()).select_from(JobPosting).where(JobPosting.closed_at.is_(None))
    )
    last_full = await runs.last_full_run_at(session)
    interval = settings.jobs.collect_interval_hours
    next_at = last_full + timedelta(hours=interval) if last_full else None
    return JobsAdminOverview(
        platforms=list(PLATFORMS),
        sources_total=total,
        sources_enabled=enabled,
        sources_failing=failing,
        sources_manual=manual,
        sources_auto_disabled=auto_disabled,
        postings_open=postings or 0,
        interval_hours=interval,
        schedule_enabled=settings.jobs.schedule_enabled,
        next_scheduled_at=next_at if settings.jobs.schedule_enabled else None,
        auto_disable_after=settings.jobs.auto_disable_after,
        active_run=run_out(active) if active else None,
        last_success=run_out(last_success) if last_success else None,
        error_kinds=[
            JobErrorKindOut(
                kind=k.kind,  # type: ignore[arg-type]
                label=k.label,
                hint=k.hint,
                side=k.side,
                persistent=k.persistent,
                count=counts.get(k.kind, 0),
            )
            for k in errors.KINDS.values()
        ],
        runs=[run_out(r) for r in await list_runs(session)],
    )


async def get_run(session: AsyncSession, run_id: UUID) -> JobCollectionRun:
    run = await session.get(JobCollectionRun, run_id)
    if run is None:
        raise NotFoundError("Запуск не найден")
    return run
