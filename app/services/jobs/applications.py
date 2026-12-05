"""Очередь откликов на сегодня и трекер этапов (перенос из localStorage VacPar).

Отклик пока не отправляется автоматически: пользователь открывает форму работодателя и
отмечает «Я отправил» — запись переходит в этап applied.
"""

from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, DomainValidationError, NotFoundError
from app.db.models.auth import User
from app.db.models.jobs import CLOSED_STAGES, JobApplication, JobPosting, Resume
from app.schemas.jobs import (
    ApplicationCreate,
    ApplicationOut,
    ApplicationUpdate,
    JobMatch,
    QueueFill,
    QueueOut,
)
from app.services.billing.access import DEFAULT_LIMITS, get_access
from app.services.jobs.feed import FeedFilters, feed_query, primary_resume, with_profile
from app.services.jobs.skills import match
from app.services.jobs.vacpar.itrelocate import canonical_job_url

QUEUE_LIMIT_KEY = "jobs.queue.daily"


def utcnow() -> datetime:
    return datetime.now(UTC)


def today() -> date:
    return utcnow().date()


def _history(stage: str) -> dict[str, Any]:
    return {"stage": stage, "at": utcnow().isoformat()}


async def _out(
    session: AsyncSession, user: User, rows: list[JobApplication]
) -> list[ApplicationOut]:
    posting_ids = [r.posting_id for r in rows if r.posting_id]
    postings: dict[UUID, JobPosting] = {}
    if posting_ids:
        postings = {
            p.id: p
            for p in await session.scalars(select(JobPosting).where(JobPosting.id.in_(posting_ids)))
        }
    resume = await primary_resume(session, user.id)
    out = []
    for row in rows:
        posting = postings.get(row.posting_id) if row.posting_id else None
        item = ApplicationOut.model_validate(row)
        if posting is not None:
            item.apply_url = posting.apply_url
            item.posting_closed = posting.closed_at is not None
            item.score = posting.score
            if resume is not None:
                m = match(posting.skills, list(resume.skills))
                item.match = JobMatch(percent=m.percent, matched=m.matched, missing=m.missing)
        out.append(item)
    return out


async def _own(session: AsyncSession, user: User, application_id: UUID) -> JobApplication:
    row = await session.get(JobApplication, application_id)
    if row is None or row.user_id != user.id:
        raise NotFoundError("Отклик не найден")
    return row


async def _check_resume(session: AsyncSession, user: User, resume_id: UUID | None) -> None:
    if resume_id is None:
        return
    owner = await session.scalar(select(Resume.user_id).where(Resume.id == resume_id))
    if owner != user.id:
        raise NotFoundError("Резюме не найдено")


async def queue_limit(session: AsyncSession, user: User) -> int:
    access = await get_access(session, user)
    return int(access.limits.get(QUEUE_LIMIT_KEY, DEFAULT_LIMITS[QUEUE_LIMIT_KEY]))


async def _used_today(session: AsyncSession, user: User) -> int:
    used = await session.scalar(
        select(func.count())
        .select_from(JobApplication)
        .where(JobApplication.user_id == user.id, JobApplication.queued_on == today())
    )
    return used or 0


async def _existing_keys(session: AsyncSession, user: User) -> set[str]:
    return set(
        await session.scalars(
            select(JobApplication.url_key).where(JobApplication.user_id == user.id)
        )
    )


def _from_posting(user: User, posting: JobPosting, stage: str) -> JobApplication:
    return JobApplication(
        user_id=user.id,
        posting_id=posting.id,
        url_key=posting.url_key,
        url=posting.url,
        company=posting.company,
        title=posting.title,
        location=posting.location,
        stage=stage,
        queued_on=today() if stage == "queued" else None,
        applied_on=today() if stage == "applied" else None,
        notes="",
        history=[_history(stage)],
    )


async def create(session: AsyncSession, user: User, data: ApplicationCreate) -> ApplicationOut:
    await _check_resume(session, user, data.resume_id)
    if data.posting_id is not None:
        posting = await session.get(JobPosting, data.posting_id)
        if posting is None:
            raise NotFoundError("Вакансия не найдена")
        row = _from_posting(user, posting, data.stage)
    else:
        if data.url is None or not data.company or not data.title:
            raise DomainValidationError("Укажите вакансию из ленты или ссылку, компанию и название")
        url = str(data.url)
        row = JobApplication(
            user_id=user.id,
            url_key=canonical_job_url(url)[:1000],
            url=url,
            company=data.company.strip(),
            title=data.title.strip(),
            location=data.location.strip(),
            stage=data.stage,
            queued_on=today() if data.stage == "queued" else None,
            applied_on=today() if data.stage == "applied" else None,
            history=[_history(data.stage)],
            notes="",
        )
    row.resume_id = data.resume_id
    row.notes = data.notes
    row.letter_subject = data.letter_subject
    row.letter = data.letter
    if row.url_key in await _existing_keys(session, user):
        raise ConflictError("Эта вакансия уже в очереди или трекере")
    if data.stage == "queued":
        limit = await queue_limit(session, user)
        if await _used_today(session, user) >= limit:
            raise ConflictError(f"Сегодня в очередь уже взято {limit} вакансий — это дневной лимит")
    session.add(row)
    await session.flush()
    await session.refresh(row)
    return (await _out(session, user, [row]))[0]


async def update(
    session: AsyncSession, user: User, application_id: UUID, data: ApplicationUpdate
) -> ApplicationOut:
    row = await _own(session, user, application_id)
    fields = data.model_fields_set
    if "resume_id" in fields:
        await _check_resume(session, user, data.resume_id)
        row.resume_id = data.resume_id
    if data.stage is not None and data.stage != row.stage:
        if data.stage == "queued":
            raise DomainValidationError("Вернуть отклик в очередь нельзя")
        row.stage = data.stage
        row.history = [*row.history, _history(data.stage)]
        if data.stage == "applied" and row.applied_on is None and "applied_on" not in fields:
            row.applied_on = today()
    if "applied_on" in fields:
        row.applied_on = data.applied_on
    if "next_contact_on" in fields:
        row.next_contact_on = data.next_contact_on
    if data.notes is not None:
        row.notes = data.notes
    if data.letter_subject is not None:
        row.letter_subject = data.letter_subject
    if data.letter is not None:
        row.letter = data.letter
    await session.flush()
    await session.refresh(row)
    return (await _out(session, user, [row]))[0]


async def delete(session: AsyncSession, user: User, application_id: UUID) -> None:
    row = await _own(session, user, application_id)
    await session.delete(row)
    await session.flush()


async def tracker(session: AsyncSession, user: User, view: str) -> list[ApplicationOut]:
    stmt = select(JobApplication).where(
        JobApplication.user_id == user.id, JobApplication.stage != "queued"
    )
    if view == "active":
        stmt = stmt.where(JobApplication.stage.not_in(CLOSED_STAGES))
    elif view == "closed":
        stmt = stmt.where(JobApplication.stage.in_(CLOSED_STAGES))
    rows = list(
        (
            await session.scalars(
                stmt.order_by(
                    JobApplication.next_contact_on.asc().nulls_last(),
                    JobApplication.updated_at.desc(),
                )
            )
        ).all()
    )
    return await _out(session, user, rows)


async def queue(session: AsyncSession, user: User) -> QueueOut:
    rows = list(
        (
            await session.scalars(
                select(JobApplication)
                .where(JobApplication.user_id == user.id, JobApplication.stage == "queued")
                .order_by(JobApplication.created_at)
            )
        ).all()
    )
    return QueueOut(
        limit=await queue_limit(session, user),
        used_today=await _used_today(session, user),
        items=await _out(session, user, rows),
    )


async def fill_queue(session: AsyncSession, user: User, data: QueueFill) -> QueueOut:
    """Добирает в очередь лучшие вакансии ленты до дневного лимита."""
    limit = await queue_limit(session, user)
    free = limit - await _used_today(session, user)
    if free <= 0:
        raise ConflictError(f"Сегодня в очередь уже взято {limit} вакансий — это дневной лимит")
    resume = await primary_resume(session, user.id)
    filters = await with_profile(session, user, FeedFilters.from_query(data))
    taken = await _existing_keys(session, user)
    candidates = (
        await session.scalars(
            feed_query(filters, user.id, list(resume.skills) if resume else None)
            .where(JobPosting.url_key.not_in(taken) if taken else JobPosting.url_key.isnot(None))
            .limit(free)
        )
    ).all()
    for posting in candidates:
        session.add(_from_posting(user, posting, "queued"))
    await session.flush()
    return await queue(session, user)
