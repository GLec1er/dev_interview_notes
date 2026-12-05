"""Сохранённые поиски, ежедневная автоочередь и воронка трекера."""

from __future__ import annotations

import logging
from collections import Counter
from datetime import UTC, date, datetime
from urllib.parse import urlsplit
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, DomainError, NotFoundError
from app.db.models.auth import User
from app.db.models.jobs import JobApplication, JobPosting, JobPreference, JobSearch, Resume
from app.schemas.jobs import (
    FeedQuery,
    FunnelOption,
    FunnelOut,
    FunnelStage,
    PreferencesOut,
    PreferencesUpdate,
    QueueFill,
    SavedSearchCreate,
    SavedSearchOut,
)
from app.services.billing.access import get_access
from app.services.jobs import analysis, applications

logger = logging.getLogger(__name__)

MAX_SEARCHES = 20


def today() -> date:
    return datetime.now(UTC).date()


# ==================== Сохранённые поиски ====================


def _search_out(row: JobSearch) -> SavedSearchOut:
    return SavedSearchOut(
        id=row.id,
        name=row.name,
        filters=FeedQuery.model_validate(row.filters or {}),
        created_at=row.created_at,
    )


async def list_searches(session: AsyncSession, user: User) -> list[SavedSearchOut]:
    rows = await session.scalars(
        select(JobSearch).where(JobSearch.user_id == user.id).order_by(JobSearch.created_at)
    )
    return [_search_out(r) for r in rows]


async def create_search(
    session: AsyncSession, user: User, data: SavedSearchCreate
) -> SavedSearchOut:
    rows = list(
        (await session.scalars(select(JobSearch).where(JobSearch.user_id == user.id))).all()
    )
    if len(rows) >= MAX_SEARCHES:
        raise ConflictError(f"Можно сохранить до {MAX_SEARCHES} поисков")
    if any(r.name.casefold() == data.name.casefold() for r in rows):
        raise ConflictError("Поиск с таким названием уже есть")
    row = JobSearch(
        user_id=user.id, name=data.name, filters=data.filters.model_dump(exclude_defaults=True)
    )
    session.add(row)
    await session.flush()
    await session.refresh(row)
    return _search_out(row)


async def _own_search(session: AsyncSession, user: User, search_id: UUID) -> JobSearch:
    row = await session.get(JobSearch, search_id)
    if row is None or row.user_id != user.id:
        raise NotFoundError("Поиск не найден")
    return row


async def delete_search(session: AsyncSession, user: User, search_id: UUID) -> None:
    row = await _own_search(session, user, search_id)
    await session.delete(row)
    await session.flush()


# ==================== Автоочередь ====================


async def get_preferences(session: AsyncSession, user: User) -> PreferencesOut:
    row = await session.get(JobPreference, user.id)
    if row is None:
        return PreferencesOut(auto_queue=False, search_id=None, last_auto_fill_on=None)
    return PreferencesOut(
        auto_queue=row.auto_queue, search_id=row.search_id, last_auto_fill_on=row.last_auto_fill_on
    )


async def update_preferences(
    session: AsyncSession, user: User, data: PreferencesUpdate
) -> PreferencesOut:
    if data.search_id is not None:
        await _own_search(session, user, data.search_id)
    row = await session.get(JobPreference, user.id)
    if row is None:
        row = JobPreference(user_id=user.id)
        session.add(row)
    row.auto_queue = data.auto_queue
    row.search_id = data.search_id
    await session.flush()
    return await get_preferences(session, user)


async def auto_fill(session: AsyncSession) -> int:
    """Раз в день добирает очередь тем, кто включил автоочередь. Возвращает число пользователей.

    Вызывается из jobs-worker; коммитит после каждого пользователя, чтобы сбой одного
    не откатывал остальных.
    """
    day = today()
    rows = list(
        (
            await session.execute(
                select(JobPreference, User)
                .join(User, User.id == JobPreference.user_id)
                .where(
                    JobPreference.auto_queue.is_(True),
                    User.is_active.is_(True),
                    or_(
                        JobPreference.last_auto_fill_on.is_(None),
                        JobPreference.last_auto_fill_on < day,
                    ),
                )
            )
        ).all()
    )
    filled = 0
    for pref, user in rows:
        pref.last_auto_fill_on = day
        access = await get_access(session, user)
        if "jobs.queue" not in access.features:
            await session.commit()
            continue
        filters = QueueFill(personal=True)  # без поиска — по ответам подбора
        if pref.search_id is not None:
            search = await session.get(JobSearch, pref.search_id)
            if search is not None:
                filters = QueueFill.model_validate(search.filters or {})
        try:
            await applications.fill_queue(session, user, filters)
            filled += 1
        except DomainError as exc:  # лимит дня уже выбран вручную — это не ошибка
            logger.info("jobs auto queue for %s skipped: %s", user.id, exc)
        await session.commit()
    return filled


# ==================== Воронка ====================

_FUNNEL = (
    ("applied", "Отправлено"),
    ("screening", "Скрининг"),
    ("interview", "Собеседование"),
    ("offer", "Оффер"),
)
_DEPTH = {"applied": 1, "screening": 2, "test": 2, "interview": 3, "offer": 4}


def _depth(row: JobApplication) -> int:
    stages = [h.get("stage") for h in row.history or [] if isinstance(h, dict)]
    depth = max((_DEPTH.get(s, 0) for s in [*stages, row.stage]), default=0)
    return max(depth, 1 if row.applied_on else 0)


def _source(row: JobApplication, posting: JobPosting | None) -> str:
    if posting is not None and posting.platform:
        return posting.platform
    host = urlsplit(row.url).hostname or ""
    return host.removeprefix("www.") or "—"


def _countries(row: JobApplication, posting: JobPosting | None) -> list[str]:
    if posting is not None:
        return analysis.countries(posting)
    return analysis.countries(JobPosting(regions=[], location=row.location), row.location)


async def funnel(
    session: AsyncSession,
    user: User,
    *,
    country: str | None = None,
    source: str | None = None,
    resume_id: UUID | None = None,
) -> FunnelOut:
    """Сколько отправленных откликов дошли до скрининга, собеседования и оффера."""
    rows = [
        r
        for r in (
            await session.scalars(
                select(JobApplication).where(
                    JobApplication.user_id == user.id, JobApplication.stage != "queued"
                )
            )
        ).all()
        if _depth(r) >= 1
    ]
    posting_ids = [r.posting_id for r in rows if r.posting_id]
    postings: dict[UUID, JobPosting] = {}
    if posting_ids:
        postings = {
            p.id: p
            for p in await session.scalars(select(JobPosting).where(JobPosting.id.in_(posting_ids)))
        }
    facts = []
    for r in rows:
        posting = postings.get(r.posting_id) if r.posting_id else None
        facts.append((r, _countries(r, posting), _source(r, posting)))

    all_countries = Counter(c for _, cs, _ in facts for c in cs)
    all_sources = Counter(s for _, _, s in facts)
    resume_ids = {r.resume_id for r, _, _ in facts if r.resume_id}
    titles = {}
    if resume_ids:
        titles = dict(
            (
                await session.execute(
                    select(Resume.id, Resume.title).where(Resume.id.in_(resume_ids))
                )
            ).all()
        )

    picked = [
        r
        for r, cs, s in facts
        if (country is None or country in cs)
        and (source is None or s == source)
        and (resume_id is None or r.resume_id == resume_id)
    ]
    depths = [_depth(r) for r in picked]
    return FunnelOut(
        total=len(picked),
        stages=[
            FunnelStage(key=key, label=label, count=sum(1 for d in depths if d >= level))  # type: ignore[arg-type]
            for level, (key, label) in enumerate(_FUNNEL, start=1)
        ],
        countries=[c for c, _ in all_countries.most_common()],
        sources=[s for s, _ in all_sources.most_common()],
        resumes=[
            FunnelOption(value=str(rid), label=title)
            for rid, title in sorted(titles.items(), key=lambda kv: kv[1].casefold())
        ],
    )
