"""Запуски сбора: очередь (админка ставит, jobs-worker выполняет) и плановый сбор."""

import asyncio
import contextlib
import threading
import time
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import exists, func, literal, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.loggers import log
from app.db.models.jobs import JobCollectionRun
from app.services.jobs import collect
from app.services.jobs.sources import collectable_sources

ACTIVE = ("queued", "running")
# Как часто идущий сбор пишет ход в job_collection_runs.stats
PROGRESS_SECONDS = 5.0
ORPHANED = "Сбор прерван: jobs-worker перезапустился посреди сбора (деплой или рестарт контейнера)"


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


def heartbeat_at(run: JobCollectionRun) -> datetime | None:
    """Последний признак жизни идущего сбора: отметка хода или начало."""
    value = (run.stats or {}).get("heartbeat_at")
    if isinstance(value, str):
        with contextlib.suppress(ValueError):
            return datetime.fromisoformat(value)
    return run.started_at


def stale_reason(
    run: JobCollectionRun, timeout: timedelta, heartbeat: timedelta, now: datetime | None = None
) -> str | None:
    """Почему идущий сбор считается зависшим; ``None`` — не завис."""
    if run.status != "running":
        return None
    now = now or utcnow()
    beat = heartbeat_at(run)
    if beat is not None and beat < now - heartbeat:
        minutes = int((now - beat).total_seconds() // 60)
        return (
            f"Сбор прерван: jobs-worker не отмечался {minutes} мин "
            "(контейнер остановлен, перезапущен или завис)"
        )
    if run.started_at is not None and run.started_at < now - timeout:
        return f"Сбор прерван: идёт дольше {int(timeout.total_seconds() // 60)} мин"
    return None


async def fail_stale(
    session: AsyncSession, timeout: timedelta, heartbeat: timedelta | None = None
) -> int:
    """Помечает failed зависшие запуски: воркер давно не отмечал ход или сбор идёт слишком долго."""
    heartbeat = heartbeat or timeout
    running = await session.scalars(
        select(JobCollectionRun).where(JobCollectionRun.status == "running")
    )
    count = 0
    for run in running:
        reason = stale_reason(run, timeout, heartbeat)
        if reason is None:
            continue
        run.status, run.finished_at, run.error = "failed", utcnow(), reason
        count += 1
    await session.flush()
    return count


async def recover_orphans(session: AsyncSession) -> int:
    """Старт воркера: всё, что «идёт», осталось от прошлого процесса (воркер один).

    Такие запуски помечаются failed, а вместо каждого ставится повтор с теми же
    источниками — деплой посреди сбора не должен оставлять базу без свежего сбора.
    Повтор повтора не ставится, чтобы падающий сбор не крутился по кругу.
    """
    orphans = list(
        await session.scalars(select(JobCollectionRun).where(JobCollectionRun.status == "running"))
    )
    for run in orphans:
        run.status, run.finished_at, run.error = "failed", utcnow(), ORPHANED
        await session.flush()
        if (run.stats or {}).get("retry_of"):
            continue
        retry = await enqueue(
            session, run.trigger, requested_by=run.requested_by, source_ids=run.source_ids
        )
        retry.stats = {**(retry.stats or {}), "retry_of": str(run.id)}
    await session.flush()
    return len(orphans)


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


class Progress:
    """Ход сбора: обновляется из потока опроса, пишется в базу из event loop."""

    def __init__(self, total: int):
        self.lock = threading.Lock()
        self.total = total
        self.done = self.ok = self.empty = self.failed = 0
        self.phase = "fetching"
        self.last: str | None = None
        self.started = time.monotonic()

    def add(self, result: collect.SourceResult) -> None:
        with self.lock:
            self.done += 1
            if result.state == "ok":
                self.ok += 1
            elif result.state == "empty":
                self.empty += 1
            else:
                self.failed += 1
            self.last = f"{result.platform}:{result.slug}"

    def set_phase(self, phase: str) -> None:
        with self.lock:
            self.phase = phase

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            return {
                "phase": self.phase,
                "total": self.total,
                "done": self.done,
                "ok": self.ok,
                "empty": self.empty,
                "failed": self.failed,
                "last": self.last,
                "seconds": round(time.monotonic() - self.started, 1),
            }


async def write_progress(
    factory: async_sessionmaker[AsyncSession], run_id: UUID, progress: Progress
) -> None:
    """Пишет ход и отметку жизни в stats идущего запуска (своя короткая транзакция)."""
    stats = {"progress": progress.snapshot(), "heartbeat_at": utcnow().isoformat()}
    async with factory() as session:
        await session.execute(
            update(JobCollectionRun)
            .where(JobCollectionRun.id == run_id, JobCollectionRun.status == "running")
            .values(stats=JobCollectionRun.stats.op("||")(literal(stats, type_=JSONB)))
        )
        await session.commit()


async def _report(
    factory: async_sessionmaker[AsyncSession], run_id: UUID, progress: Progress
) -> None:
    while True:
        try:
            await write_progress(factory, run_id, progress)
        except Exception:  # noqa: BLE001 — сбой отметки не должен ронять сбор
            log.exception(f"jobs collection {run_id}: progress write failed")
        await asyncio.sleep(PROGRESS_SECONDS)


async def execute(
    factory: async_sessionmaker[AsyncSession],
    run_id: UUID,
    workers: int,
    *,
    auto_disable_after: int = 0,
    timeout: timedelta | None = None,
) -> None:
    """Выполняет запуск и фиксирует итог (succeeded / failed).

    Список источников читается и транзакция закрывается до опроса: сбор идёт минуты.
    Пока идёт опрос, каждые ``PROGRESS_SECONDS`` в ``stats`` пишется ход и отметка жизни.
    """
    async with factory() as session:
        run = await session.get(JobCollectionRun, run_id)
        if run is None:
            return
        sources = await collectable_sources(session, run.source_ids)
        pairs = [(s.id, s.platform, s.slug) for s in sources]
        retry_of = (run.stats or {}).get("retry_of")
        await session.rollback()
        progress = Progress(len(pairs))
        reporter = asyncio.create_task(_report(factory, run_id, progress))
        deadline = asyncio.timeout(timeout.total_seconds() if timeout else None)
        try:
            async with deadline:
                stats = await collect.collect(
                    session,
                    pairs,
                    workers,
                    on_result=progress.add,
                    on_phase=progress.set_phase,
                    auto_disable_after=auto_disable_after,
                )
            status, error = "succeeded", None
        except Exception as exc:  # noqa: BLE001 — запуск должен завершиться записью об ошибке
            await session.rollback()
            stats, status = {"progress": progress.snapshot()}, "failed"
            if isinstance(exc, TimeoutError) and deadline.expired() and timeout:
                minutes = int(timeout.total_seconds() // 60)
                error = f"Сбор прерван: идёт дольше {minutes} мин (JOBS_RUN_TIMEOUT_MINUTES)"
                log.error(f"jobs collection {run_id} timed out")
            else:
                error = f"{type(exc).__name__}: {exc}"[:2000]
                log.exception(f"jobs collection {run_id} failed")
        finally:
            reporter.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await reporter
        run = await session.get(JobCollectionRun, run_id)
        if run is None:
            return
        if retry_of:
            stats["retry_of"] = retry_of
        run.status, run.stats, run.error, run.finished_at = status, stats, error, utcnow()
        await session.commit()
    log.info(f"jobs collection {run_id}: {status}, selected {stats.get('selected', 0)}")
