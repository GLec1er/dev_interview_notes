"""Сборщик вакансий — сервис ``jobs-worker`` в docker-compose.prod.yml.

Раз в ``JOBS_WORKER_POLL_SECONDS`` проверяет очередь запусков (кнопка в админке) и ставит
плановый сбор раз в ``JOBS_COLLECT_INTERVAL_HOURS``. Одновременно идёт один сбор; ход
сбора пишется в ``job_collection_runs.stats`` каждые несколько секунд. При старте
запуски, оставшиеся «идущими» от прошлого процесса (деплой посреди сбора), помечаются
failed и ставятся повтором. Воркер должен быть один.
Раз в сутки добирает очередь откликов тем, кто включил автоочередь.

    python -m app.scripts.jobs_worker           # постоянный процесс
    python -m app.scripts.jobs_worker --once    # один сбор всех источников и выход
"""

import argparse
import asyncio
import signal
from datetime import timedelta

from app.core.configs import settings
from app.core.loggers import log
from app.db.database import AsyncSessionFactory
from app.services.jobs import runs, searches
from app.services.jobs.sources import sync_sources


async def tick() -> bool:
    """Один шаг: автоочередь, зависшие запуски, плановый сбор, выполнение следующего.

    True — что-то собрали.
    """
    cfg = settings.jobs
    async with AsyncSessionFactory() as session:
        filled = await searches.auto_fill(session)
    if filled:
        log.info(f"jobs auto queue filled for {filled} user(s)")
    async with AsyncSessionFactory() as session:
        await runs.fail_stale(
            session,
            timedelta(minutes=cfg.run_timeout_minutes),
            timedelta(minutes=cfg.run_heartbeat_minutes),
        )
        if cfg.schedule_enabled:
            await runs.ensure_scheduled(session, timedelta(hours=cfg.collect_interval_hours))
        run = await runs.claim_next(session)
        await session.commit()
    if run is None:
        return False
    log.info(f"jobs collection {run.id} started ({run.trigger})")
    await runs.execute(
        AsyncSessionFactory,
        run.id,
        cfg.collect_workers,
        auto_disable_after=cfg.auto_disable_after,
        timeout=timedelta(minutes=cfg.run_timeout_minutes),
    )
    return True


async def run_once() -> None:
    async with AsyncSessionFactory() as session:
        await sync_sources(session)
        run = await runs.enqueue(session, "manual")
        await session.commit()
    while await tick():
        pass
    log.info(f"jobs collection {run.id} done")


async def serve() -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    log.info("jobs-worker started")
    try:
        async with AsyncSessionFactory() as session:
            recovered = await runs.recover_orphans(session)
            await session.commit()
        if recovered:
            log.warning(f"jobs-worker: {recovered} interrupted run(s) failed and re-queued")
    except Exception:  # noqa: BLE001 — без базы воркер всё равно будет пробовать в tick
        log.exception("jobs-worker: orphan recovery failed")
    while not stop.is_set():
        try:
            await tick()
        except Exception:  # noqa: BLE001 — воркер не должен падать из-за одного сбоя базы
            log.exception("jobs-worker tick failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=settings.jobs.worker_poll_seconds)
        except TimeoutError:
            pass
    log.info("jobs-worker stopped")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Сбор вакансий InterviewBox")
    parser.add_argument("--once", action="store_true", help="собрать один раз и выйти")
    asyncio.run(run_once() if parser.parse_args().once else serve())
