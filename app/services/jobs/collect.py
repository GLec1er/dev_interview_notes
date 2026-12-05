"""Сбор вакансий VacPar и сохранение в базу.

Порядок как в ``collect_report`` VacPar:
1. опросить источники (потоки, только stdlib) — ``fetch_sources``;
2. для вакансий без загруженных подробностей взять описание из прошлого сбора;
3. отфильтровать и оценить (``select_jobs``: название, регион, score ≥ 20, сигналы виз и зарплат);
4. сохранить: upsert по нормализованной ссылке. Вакансии успешно опрошенного источника,
   которых нет в ответе, закрываются. При ошибке источника прежние вакансии остаются.
"""

import asyncio
import logging
import time
import urllib.error
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, literal_column, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.jobs import MOBILITY_STATUSES, JobPosting, JobSource
from app.services.jobs import analysis, errors
from app.services.jobs.skills import find_skills
from app.services.jobs.vacpar import core
from app.services.jobs.vacpar.itrelocate import canonical_job_url

logger = logging.getLogger(__name__)

# Источники, для которых пустой ответ — норма, а не признак переезда компании
_EMPTY_IS_OK = {
    "plata",
    "regional",
    "pinpoint",
    "smartrecruiters-vn",
    "itrelocate",
    "uscareers",
    "workday",
}
_UPSERT_CHUNK = 200
_MAX_RUN_ERRORS = 400


@dataclass
class SourceResult:
    source_id: int
    platform: str
    slug: str
    state: str  # ok | empty | error
    error: str | None = None
    moved_to: str | None = None
    jobs: list[core.Job] = field(default_factory=list)


def _classify(platform: str, slug: str, future) -> tuple[str, str | None, str | None, list]:
    """Состояние источника по результату ``fetch_company`` (логика collect_report VacPar)."""
    try:
        jobs, found, probe_errors, status = future.result()
    except urllib.error.HTTPError as exc:
        reason = {
            403: "источник запретил доступ",
            429: "источник ограничил частоту запросов; повторите позже",
        }.get(exc.code, "ошибка ответа API")
        return "error", f"HTTP {exc.code}: {reason}", None, []
    except Exception as exc:  # noqa: BLE001 — любая ошибка источника не должна ронять сбор
        return "error", f"{type(exc).__name__}: {exc}"[:2000], None, []

    moved = f"{found[0]}:{found[1]}" if found else None
    if jobs:
        return "ok", None, moved, jobs
    if status is not None:
        reason = (
            "доступ запрещён"
            if status == 403
            else "адрес не найден; автоматический поиск не подтвердил замену"
        )
        message = f"HTTP {status}: {reason}"
    elif platform in _EMPTY_IS_OK:
        return "empty", None, moved, []
    else:
        message = "источник вернул 0 вакансий; актуальный адрес не подтверждён"
    if probe_errors:
        message += f"; ошибки проверки: {'; '.join(probe_errors)}"
    return "error", message[:2000], moved, []


def fetch_sources(
    sources: list[tuple[int, str, str]],
    workers: int,
    on_result: Callable[[SourceResult], None] | None = None,
) -> list[SourceResult]:
    """Опрашивает источники ``(id, platform, slug)``. Синхронно: вызывать через to_thread.

    ``on_result`` вызывается после каждого опрошенного источника (ход сбора в админке).
    """
    ids = {(platform, slug): source_id for source_id, platform, slug in sources}
    pairs = list(ids)
    results: list[SourceResult] = []
    if not pairs:
        return results
    for (platform, slug), future in core.collect_company_results(pairs, workers):
        state, error, moved, jobs = _classify(platform, slug, future)
        result = SourceResult(ids[(platform, slug)], platform, slug, state, error, moved, jobs)
        results.append(result)
        logger.info("jobs source %s:%s → %s (%d)", platform, slug, state, len(jobs))
        if on_result is not None:
            on_result(result)
    return results


def pick(results: list[SourceResult]) -> list[tuple[int, core.Job]]:
    """Фильтр и оценка VacPar. Возвращает пары (id источника, вакансия)."""
    owner: dict[int, int] = {}
    all_jobs: list[core.Job] = []
    for result in results:
        for job in result.jobs:
            owner[id(job)] = result.source_id
            all_jobs.append(job)
    picked = core.select_jobs(all_jobs)
    return [(owner[id(job)], job) for job in picked]


async def _retain_previous_details(session: AsyncSession, results: list[SourceResult]) -> None:
    """Подробности, которые не загрузились в этот раз, берём из прошлого сбора."""
    incomplete = [job for r in results for job in r.jobs if job.details_unavailable]
    if not incomplete:
        return
    keys = {canonical_job_url(job.url) for job in incomplete}
    rows = await session.execute(
        select(
            JobPosting.url_key,
            JobPosting.description,
            JobPosting.compensation,
            JobPosting.mobility,
        ).where(JobPosting.url_key.in_(keys))
    )
    previous = {row.url_key: row for row in rows}
    for job in incomplete:
        row = previous.get(canonical_job_url(job.url))
        if row:
            job.description = job.description or row.description
            job.compensation = job.compensation or row.compensation
            job.mobility = row.mobility or {}


def _status(value: Any) -> str:
    return value if value in MOBILITY_STATUSES else "unknown"


def _row(source: JobSource | None, job: core.Job, seen_at: datetime) -> dict[str, Any]:
    company = job.company
    if source is not None and company.casefold() == source.slug.casefold():
        company = source.company
    mobility = job.mobility or {}
    row = {
        "source_id": source.id if source else None,
        "url_key": canonical_job_url(job.url)[:1000],
        "url": job.url,
        "apply_url": job.apply_url or None,
        "listing_url": job.listing_url or None,
        "company": company[:200],
        "title": job.title[:500],
        "location": job.location or "",
        "description": job.description or "",
        "posted": (job.posted or None) and str(job.posted)[:40],
        "platform": job.source[:40],
        "remote": bool(job.remote),
        "workplace": core.normalize_workplace(job.workplace) or None,
        "regions": list(job.regions),
        "score": max(0, min(100, int(job.score))),
        "matched": list(job.matched),
        "warnings": list(job.warnings),
        "skills": find_skills(f"{job.title}\n{job.description}"),
        "role_group": job.role_group or None,
        "role_evidence": list(job.role_evidence),
        "compensation": list(job.compensation or []),
        "mobility": mobility,
        "has_salary": bool(job.compensation),
        "visa": _status(mobility.get("visa")),
        "relocation": _status(mobility.get("relocation")),
        "details_unavailable": bool(job.details_unavailable),
        "first_seen_at": seen_at,
        "last_seen_at": seen_at,
        "closed_at": None,
    }
    return row | analysis.collection_signals(JobPosting(**row))


async def save(
    session: AsyncSession,
    sources: list[JobSource],
    results: list[SourceResult],
    picked: list[tuple[int, core.Job]],
    seen_at: datetime,
    *,
    auto_disable_after: int = 0,
) -> dict[str, Any]:
    """Записывает вакансии и статусы источников. Только flush — commit делает вызывающий.

    Источник, который ``auto_disable_after`` проверок подряд падает с «постоянной»
    ошибкой (403, 404, сертификат…), выключается; его вакансии остаются открытыми.
    """
    by_id = {s.id: s for s in sources}
    inserted = updated = 0
    rows = [_row(by_id.get(source_id), job, seen_at) for source_id, job in picked]
    # Одна ссылка — одна строка (select_jobs уже убрал дубли, но url_key обрезается до 1000)
    rows = list({row["url_key"]: row for row in rows}.values())
    for start in range(0, len(rows), _UPSERT_CHUNK):
        chunk = rows[start : start + _UPSERT_CHUNK]
        stmt = insert(JobPosting).values(chunk)
        keep = {"id", "url_key", "first_seen_at"}
        stmt = stmt.on_conflict_do_update(
            constraint="uq_job_postings_url_key",
            set_={
                c.name: stmt.excluded[c.name] for c in JobPosting.__table__.c if c.name not in keep
            },
        ).returning(literal_column("xmax = 0").label("inserted"))
        flags = (await session.execute(stmt)).scalars().all()
        inserted += sum(1 for f in flags if f)
        updated += sum(1 for f in flags if not f)

    # Успешно опрошенные источники: всё, чего не было в ответе, закрываем
    answered = [r.source_id for r in results if r.state != "error"]
    closed = 0
    if answered:
        result = await session.execute(
            update(JobPosting)
            .where(
                JobPosting.source_id.in_(answered),
                JobPosting.closed_at.is_(None),
                JobPosting.last_seen_at < seen_at,
            )
            .values(closed_at=seen_at)
        )
        closed = result.rowcount or 0

    disabled: list[int] = []
    for r in results:
        source = by_id.get(r.source_id)
        if source is None:
            continue
        source.last_checked_at = seen_at
        source.last_status = r.state
        source.last_error = r.error
        source.moved_to = r.moved_to
        if r.state != "error":
            source.last_ok_at = seen_at
            source.fail_streak = 0
            continue
        source.fail_streak = (source.fail_streak or 0) + 1
        kind = errors.describe(errors.classify(r.error) or "other")
        if (
            auto_disable_after
            and source.enabled
            and kind.persistent
            and source.fail_streak >= auto_disable_after
        ):
            source.enabled = False
            source.auto_disabled_at = seen_at
            disabled.append(source.id)
            logger.warning(
                "jobs source %s:%s disabled after %d errors in a row",
                source.platform,
                source.slug,
                source.fail_streak,
            )

    # Число открытых вакансий у источников этого запуска
    counts = dict(
        (
            await session.execute(
                select(JobPosting.source_id, func.count())
                .where(JobPosting.source_id.in_(by_id), JobPosting.closed_at.is_(None))
                .group_by(JobPosting.source_id)
            )
        ).all()
    )
    for source in sources:
        source.jobs_count = counts.get(source.id, 0)
    await session.flush()
    return {"new": inserted, "updated": updated, "closed": closed, "auto_disabled": disabled}


def error_items(results: list[SourceResult], sources: list[JobSource]) -> list[dict[str, Any]]:
    """Ошибки запуска для админки: источник, тип и исходный текст."""
    by_id = {s.id: s for s in sources}
    items = []
    for r in results:
        if r.state != "error":
            continue
        source = by_id.get(r.source_id)
        items.append(
            {
                "source_id": r.source_id,
                "platform": r.platform,
                "slug": r.slug,
                "company": source.company if source else r.slug,
                "kind": errors.classify(r.error) or "other",
                "error": r.error,
            }
        )
    return items


async def collect(
    session: AsyncSession,
    pairs: list[tuple[int, str, str]],
    workers: int,
    *,
    on_result: Callable[[SourceResult], None] | None = None,
    on_phase: Callable[[str], None] | None = None,
    auto_disable_after: int = 0,
) -> dict[str, Any]:
    """Полный цикл сбора для источников ``(id, platform, slug)``. Возвращает статистику.

    Опрос источников идёт минуты, поэтому вызывающий не должен держать открытую
    транзакцию (Postgres закроет соединение по idle_in_transaction_timeout): сессия
    используется только после опроса, для короткой записи результата.
    """
    started = time.monotonic()
    results = await asyncio.to_thread(fetch_sources, pairs, workers, on_result)
    if on_phase is not None:
        on_phase("saving")
    await _retain_previous_details(session, results)
    picked = await asyncio.to_thread(pick, results)
    sources = list(
        (
            await session.scalars(select(JobSource).where(JobSource.id.in_([p[0] for p in pairs])))
        ).all()
    )
    seen_at = datetime.now(UTC)
    written = await save(
        session, sources, results, picked, seen_at, auto_disable_after=auto_disable_after
    )
    items = error_items(results, sources)
    return {
        "sources": len(results),
        "ok": sum(r.state == "ok" for r in results),
        "empty": sum(r.state == "empty" for r in results),
        "failed": len(items),
        "fetched": sum(len(r.jobs) for r in results),
        "selected": len(picked),
        **written,
        "seconds": round(time.monotonic() - started, 1),
        "error_kinds": dict(Counter(item["kind"] for item in items)),
        "error_items": items[:_MAX_RUN_ERRORS],
    }
