"""Лента вакансий: фильтры, сортировка, совпадение с резюме, скрытие."""

from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    String,
    and_,
    any_,
    case,
    delete,
    exists,
    func,
    literal,
    or_,
    select,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import NotFoundError
from app.db.models.auth import User
from app.db.models.jobs import (
    HiddenJob,
    JobApplication,
    JobCollectionRun,
    JobPosting,
    JobSource,
    Resume,
)
from app.schemas.jobs import (
    CompanyCount,
    CountryCount,
    CurrencyCount,
    FeedQuery,
    JobDetail,
    JobListItem,
    JobMatch,
    JobPage,
    JobsMeta,
    MatchProfile,
    Mobility,
    ResumeMatch,
    ScorePart,
)
from app.services.jobs import profile as match_profile
from app.services.jobs.analysis import score_parts
from app.services.jobs.skills import match

NEW_DAYS = 3
_GOOD = ("yes", "conditional")


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class FeedFilters:
    q: str | None = None
    regions: list[str] = field(default_factory=list)
    countries: list[str] = field(default_factory=list)
    workplace: list[str] = field(default_factory=list)
    roles: list[str] = field(default_factory=list)
    min_score: int = 0
    min_match: int = 0
    with_salary: bool = False
    mobility: bool = False
    companies: list[str] = field(default_factory=list)
    new_only: bool = False
    show_hidden: bool = False
    view: str = "all"
    move_axis: str | None = None
    currency: str | None = None
    sort: str = "score"
    personal: bool = False
    # Ответы подбора, подставляются with_profile() при personal=True
    profile: MatchProfile | None = None

    @classmethod
    def from_query(cls, data: FeedQuery, **extra: Any) -> "FeedFilters":
        """Фильтры сохранённого поиска или «Добрать» — в фильтры ленты."""
        return cls(**data.model_dump(), **extra)


async def primary_resume(session: AsyncSession, user_id: UUID) -> Resume | None:
    return await session.scalar(
        select(Resume).where(Resume.user_id == user_id, Resume.is_primary.is_(True))
    )


async def with_profile(session: AsyncSession, user: User, f: FeedFilters) -> FeedFilters:
    """Подставляет ответы подбора пользователя, если лента их просит (personal=True)."""
    if not f.personal:
        return f
    return replace(f, profile=await match_profile.load(session, user))


def _profile_conditions(p: MatchProfile) -> list[ColumnElement[Any]]:
    """География — «или» по странам и регионам; формат и направления — как фильтры ленты."""
    cond: list[ColumnElement[Any]] = []
    geo: list[ColumnElement[Any]] = []
    if p.countries:
        geo.append(JobPosting.countries.overlap(literal(p.countries, ARRAY(String))))
    if p.regions:
        geo.append(JobPosting.regions.overlap(literal(p.regions, ARRAY(String))))
    if geo:
        cond.append(or_(*geo))
    if p.workplace:
        places = [JobPosting.workplace.in_(p.workplace)]
        if "remote" in p.workplace:
            places.append(JobPosting.remote.is_(True))
        cond.append(or_(*places))
    if p.roles:
        cond.append(JobPosting.role_group.in_(p.roles))
    return cond


def _match_percent(resume_skills: list[str]) -> ColumnElement[Any]:
    """Процент навыков вакансии, найденных в резюме (SQL; NULL — у вакансии нет навыков)."""
    skills = func.unnest(JobPosting.skills).table_valued("value").render_derived()
    have = literal(resume_skills, ARRAY(String))
    matched = (
        select(func.count()).select_from(skills).where(skills.c.value == any_(have))
    ).scalar_subquery()
    total = func.cardinality(JobPosting.skills)
    return case((total > 0, matched * 100 / total), else_=None)


def _conditions(
    f: FeedFilters, user_id: UUID, resume_skills: list[str] | None
) -> list[ColumnElement[Any]]:
    hidden = exists().where(HiddenJob.user_id == user_id, HiddenJob.posting_id == JobPosting.id)
    disabled_source = exists().where(
        JobSource.id == JobPosting.source_id, JobSource.enabled.is_(False)
    )
    cond: list[ColumnElement[Any]] = [JobPosting.closed_at.is_(None), ~disabled_source]
    cond.append(hidden if f.show_hidden else ~hidden)
    if f.q and f.q.strip():
        like = f"%{f.q.strip()}%"
        cond.append(
            or_(
                JobPosting.title.ilike(like),
                JobPosting.company.ilike(like),
                JobPosting.location.ilike(like),
            )
        )
    if f.regions:
        cond.append(JobPosting.regions.overlap(literal(f.regions, ARRAY(String))))
    if f.countries:
        cond.append(JobPosting.countries.overlap(literal(f.countries, ARRAY(String))))
    if f.workplace:
        places = [JobPosting.workplace.in_(f.workplace)]
        if "remote" in f.workplace:
            places.append(JobPosting.remote.is_(True))
        cond.append(or_(*places))
    if f.roles:
        cond.append(JobPosting.role_group.in_(f.roles))
    if f.min_score:
        cond.append(JobPosting.score >= f.min_score)
    if f.with_salary:
        cond.append(JobPosting.has_salary.is_(True))
    if f.mobility:
        cond.append(or_(JobPosting.visa.in_(_GOOD), JobPosting.relocation.in_(_GOOD)))
    if f.companies:
        cond.append(JobPosting.company.in_(f.companies))
    if f.new_only:
        cond.append(JobPosting.first_seen_at >= utcnow() - timedelta(days=NEW_DAYS))
    if f.view == "move":
        cond.append(func.cardinality(JobPosting.move_axes) > 0)
        if f.move_axis:
            cond.append(literal(f.move_axis) == any_(JobPosting.move_axes))
    elif f.view == "fx":
        cond.append(func.cardinality(JobPosting.fx_currencies) > 0)
        if f.currency:
            cond.append(literal(f.currency) == any_(JobPosting.fx_currencies))
    if f.min_match and resume_skills is not None:
        cond.append(_match_percent(resume_skills) >= f.min_match)
    if f.profile is not None:
        cond.extend(_profile_conditions(f.profile))
    return cond


def _order(f: FeedFilters, resume_skills: list[str] | None) -> list[Any]:
    if f.sort == "new":
        return [JobPosting.first_seen_at.desc(), JobPosting.score.desc(), JobPosting.id]
    if f.sort == "match" and resume_skills is not None:
        return [
            _match_percent(resume_skills).desc().nulls_last(),
            JobPosting.score.desc(),
            JobPosting.id,
        ]
    return [JobPosting.score.desc(), JobPosting.company, JobPosting.id]


def feed_query(f: FeedFilters, user_id: UUID, resume_skills: list[str] | None):
    """Вакансии ленты в порядке сортировки (используется и очередью)."""
    return (
        select(JobPosting)
        .where(*_conditions(f, user_id, resume_skills))
        .order_by(*_order(f, resume_skills))
    )


def _match_out(job_skills: list[str], resume_skills: list[str] | None) -> JobMatch | None:
    if resume_skills is None:
        return None
    m = match(job_skills, resume_skills)
    return JobMatch(percent=m.percent, matched=m.matched, missing=m.missing)


def _item_fields(
    job: JobPosting,
    *,
    resume_skills: list[str] | None,
    application: tuple[UUID, str] | None,
    hidden: bool,
    now: datetime,
) -> dict[str, Any]:
    return {
        "id": job.id,
        "company": job.company,
        "title": job.title,
        "location": job.location,
        "regions": job.regions,
        "countries": job.countries or [],
        "workplace": job.workplace,
        "remote": job.remote,
        "score": job.score,
        "score_parts": [
            ScorePart(label=label, points=points)
            for label, points in score_parts(job.title, job.matched, job.warnings)
        ],
        "matched": job.matched,
        "warnings": job.warnings,
        "role_group": job.role_group,
        "compensation": job.compensation,
        "visa": job.visa,
        "relocation": job.relocation,
        "url": job.url,
        "apply_url": job.apply_url,
        "platform": job.platform,
        "first_seen_at": job.first_seen_at,
        "is_new": job.first_seen_at >= now - timedelta(days=NEW_DAYS),
        "closed": job.closed_at is not None,
        "hidden": hidden,
        "match": _match_out(job.skills, resume_skills),
        "application_id": application[0] if application else None,
        "stage": application[1] if application else None,
    }


async def _applications(
    session: AsyncSession, user_id: UUID, posting_ids: list[UUID]
) -> dict[UUID, tuple[UUID, str]]:
    if not posting_ids:
        return {}
    rows = await session.execute(
        select(JobApplication.posting_id, JobApplication.id, JobApplication.stage).where(
            JobApplication.user_id == user_id, JobApplication.posting_id.in_(posting_ids)
        )
    )
    return {r.posting_id: (r.id, r.stage) for r in rows}


async def _hidden_ids(session: AsyncSession, user_id: UUID, posting_ids: list[UUID]) -> set[UUID]:
    if not posting_ids:
        return set()
    rows = await session.scalars(
        select(HiddenJob.posting_id).where(
            HiddenJob.user_id == user_id, HiddenJob.posting_id.in_(posting_ids)
        )
    )
    return set(rows)


async def list_jobs(
    session: AsyncSession, user: User, f: FeedFilters, *, limit: int, offset: int
) -> JobPage:
    f = await with_profile(session, user, f)
    resume = await primary_resume(session, user.id)
    resume_skills = list(resume.skills) if resume else None
    cond = _conditions(f, user.id, resume_skills)
    total = await session.scalar(select(func.count()).select_from(JobPosting).where(*cond))
    jobs = list(
        (
            await session.scalars(
                select(JobPosting)
                .where(*cond)
                .order_by(*_order(f, resume_skills))
                .limit(limit)
                .offset(offset)
            )
        ).all()
    )
    ids = [j.id for j in jobs]
    apps = await _applications(session, user.id, ids)
    hidden = await _hidden_ids(session, user.id, ids) if f.show_hidden else set()
    now = utcnow()
    items = [
        JobListItem(
            **_item_fields(
                j,
                resume_skills=resume_skills,
                application=apps.get(j.id),
                hidden=j.id in hidden,
                now=now,
            )
        )
        for j in jobs
    ]
    countries, without_country = await _country_counts(
        session, _conditions(replace(f, countries=[]), user.id, resume_skills)
    )
    return JobPage(
        items=items, total=total or 0, countries=countries, without_country=without_country
    )


async def _country_counts(
    session: AsyncSession, cond: list[ColumnElement[Any]]
) -> tuple[list[CountryCount], int]:
    """Вакансии по странам для карты: те же фильтры, кроме самих стран."""
    sub = select(func.unnest(JobPosting.countries).label("country")).where(*cond).subquery()
    rows = await session.execute(
        select(sub.c.country, func.count())
        .group_by(sub.c.country)
        .order_by(func.count().desc(), sub.c.country)
    )
    without = await session.scalar(
        select(func.count())
        .select_from(JobPosting)
        .where(*cond, func.coalesce(func.cardinality(JobPosting.countries), 0) == 0)
    )
    return [CountryCount(country=c, count=n) for c, n in rows], without or 0


async def get_posting(session: AsyncSession, posting_id: UUID) -> JobPosting:
    job = await session.get(JobPosting, posting_id)
    if job is None:
        raise NotFoundError("Вакансия не найдена")
    return job


async def get_job(session: AsyncSession, user: User, posting_id: UUID) -> JobDetail:
    job = await get_posting(session, posting_id)
    resumes = list(
        (
            await session.scalars(
                select(Resume)
                .where(Resume.user_id == user.id)
                .order_by(Resume.is_primary.desc(), Resume.updated_at.desc())
            )
        ).all()
    )
    primary = next((r for r in resumes if r.is_primary), None)
    apps = await _applications(session, user.id, [job.id])
    hidden = await _hidden_ids(session, user.id, [job.id])
    source_company = None
    if job.source_id is not None:
        source_company = await session.scalar(
            select(JobSource.company).where(JobSource.id == job.source_id)
        )
    mobility = job.mobility or {}
    per_resume = []
    for r in resumes:
        m = match(job.skills, list(r.skills))
        per_resume.append(
            ResumeMatch(
                resume_id=r.id,
                title=r.title,
                is_primary=r.is_primary,
                percent=m.percent,
                matched=m.matched,
                missing=m.missing,
            )
        )
    return JobDetail(
        **_item_fields(
            job,
            resume_skills=list(primary.skills) if primary else None,
            application=apps.get(job.id),
            hidden=job.id in hidden,
            now=utcnow(),
        ),
        description=job.description,
        listing_url=job.listing_url,
        posted=job.posted,
        skills=job.skills,
        role_evidence=job.role_evidence,
        mobility=Mobility(
            relocation=job.relocation,
            visa=job.visa,
            work_authorization_required=_status(mobility.get("work_authorization_required")),
            citizenship_required=_status(mobility.get("citizenship_required")),
            evidence=[
                e for e in mobility.get("evidence", []) if isinstance(e, dict) and e.get("text")
            ],
            russia_note=(mobility.get("russia_assessment") or {}).get("text"),
        ),
        resumes=per_resume,
        last_seen_at=job.last_seen_at,
        source_company=source_company,
    )


def _status(value: Any) -> str:
    return value if value in ("yes", "no", "conditional", "mixed", "unknown") else "unknown"


async def meta(session: AsyncSession, user: User) -> JobsMeta:
    disabled_source = exists().where(
        JobSource.id == JobPosting.source_id, JobSource.enabled.is_(False)
    )
    open_jobs = and_(JobPosting.closed_at.is_(None), ~disabled_source)
    rows = await session.execute(
        select(JobPosting.company, func.count())
        .where(open_jobs)
        .group_by(JobPosting.company)
        .order_by(func.count().desc(), JobPosting.company)
    )
    companies = [CompanyCount(company=c, count=n) for c, n in rows]
    currency = func.unnest(JobPosting.fx_currencies).label("currency")
    inner = select(currency).where(open_jobs).subquery()
    currencies = [
        CurrencyCount(currency=c, count=n)
        for c, n in await session.execute(
            select(inner.c.currency, func.count())
            .group_by(inner.c.currency)
            .order_by(func.count().desc(), inner.c.currency)
        )
    ]
    last = await session.scalar(
        select(func.max(JobCollectionRun.finished_at)).where(JobCollectionRun.status == "succeeded")
    )
    has_resume = await session.scalar(select(exists().where(Resume.user_id == user.id)))
    return JobsMeta(
        total_open=sum(c.count for c in companies),
        companies=companies,
        currencies=currencies,
        last_collected_at=last,
        has_resume=bool(has_resume),
    )


async def hide(session: AsyncSession, user: User, posting_id: UUID) -> None:
    await get_posting(session, posting_id)
    await session.execute(
        insert(HiddenJob)
        .values(user_id=user.id, posting_id=posting_id)
        .on_conflict_do_nothing(index_elements=["user_id", "posting_id"])
    )


async def unhide(session: AsyncSession, user: User, posting_id: UUID) -> None:
    await session.execute(
        delete(HiddenJob).where(HiddenJob.user_id == user.id, HiddenJob.posting_id == posting_id)
    )
