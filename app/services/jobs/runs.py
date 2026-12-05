"""Запуски сбора: очередь (админка ставит, jobs-worker выполняет) и плановый сбор."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.loggers import log
from app.db.models.jobs import JobCollectionRun
from app.services.jobs import collect
from app.services.jobs.sources import collectable_sources

ACTIVE = ("queued", "running")


def utcnow() -> datetime:
    return datetime.now(UTC)


async def enqueue(
    session: AsyncSession,
    trigger: str,
    *,
    requested_by: UUID | None = None,
    source_ids: list[int] | None = None,
) -> JobCollectionRun:
    """Ставит запуск в очередь. Такой же ещё не начатый запуск переиспользуется."""
    ids = sorted(set(source_ids)) if source_ids else None
    queued = await session.scalars(
        select(JobCollectionRun).where(JobCollectionRun.status == "queued")
    )
    for run in queued:
        if run.source_ids is None or (ids is not None and set(ids) <= set(run.source_ids)):
            return run
    run = JobCollectionRun(
        trigger=trigger, status="queued", source_ids=ids, requested_by=requested_by, stats={}
    )
    session.add(run)
    await session.flush()
    await session.refresh(run)
    return run


async def fail_stale(session: AsyncSession, timeout: timedelta) -> int:
    """Запуски, «зависшие» в running (контейнер перезапустили посреди сбора)."""
    stale = await session.scalars(
        select(JobCollectionRun).where(
            JobCollectionRun.status == "running",
            JobCollectionRun.started_at < utcnow() - timeout,
        )
    )
    count = 0
    for run in stale:
        run.status, run.finished_at = "failed", utcnow()
        run.error = "Сбор прерван: воркер перезапустился или превысил время"
        count += 1
    await session.flush()
    return count


async def last_full_run_at(session: AsyncSession) -> datetime | None:
    """Когда ставили последний полный сбор — плановый или ручной «Собрать всё»."""
    return await session.scalar(
        select(func.max(JobCollectionRun.created_at)).where(JobCollectionRun.source_ids.is_(None))
    )


async def ensure_scheduled(session: AsyncSession, interval: timedelta) -> JobCollectionRun | None:
    """Ставит плановый сбор, если очередь пуста и с прошлого полного прошло ``interval``.

    Ручной «Собрать всё» тоже сдвигает расписание: иначе сразу после него воркер
    повторил бы весь сбор. Сбор по отдельным источникам расписание не сдвигает.
    """
    busy = await session.scalar(select(exists().where(JobCollectionRun.status.in_(ACTIVE))))
    if busy:
        return None
    last = await last_full_run_at(session)
    if last is not None and last > utcnow() - interval:
        return None
    return await enqueue(session, "schedule")


async def claim_next(session: AsyncSession) -> JobCollectionRun | None:
    """Берёт самый старый запуск из очереди. Пока идёт другой сбор — ничего."""
    running = await session.scalar(select(exists().where(JobCollectionRun.status == "running")))
    if running:
        return None
    run = await session.scalar(
        select(JobCollectionRun)
        .where(JobCollectionRun.status == "queued")
        .order_by(JobCollectionRun.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if run is None:
        return None
    run.status, run.started_at = "running", utcnow()
    await session.flush()
    return run


async def execute(factory: async_sessionmaker[AsyncSession], run_id: UUID, workers: int) -> None:
    """Выполняет запуск и фиксирует итог (succeeded / failed).

    Список источников читается и транзакция закрывается до опроса: сбор идёт минуты.
    """
    async with factory() as session:
        run = await session.get(JobCollectionRun, run_id)
        if run is None:
            return
        sources = await collectable_sources(session, run.source_ids)
        pairs = [(s.id, s.platform, s.slug) for s in sources]
        await session.rollback()
        try:
            stats = await collect.collect(session, pairs, workers)
            status, error = "succeeded", None
        except Exception as exc:  # noqa: BLE001 — запуск должен завершиться записью об ошибке
            await session.rollback()
            stats, status, error = {}, "failed", f"{type(exc).__name__}: {exc}"[:2000]
            log.exception(f"jobs collection {run_id} failed")
        run = await session.get(JobCollectionRun, run_id)
        if run is None:
            return
        run.status, run.stats, run.error, run.finished_at = status, stats, error, utcnow()
        await session.commit()
    log.info(f"jobs collection {run_id}: {status}, selected {stats.get('selected', 0)}")
