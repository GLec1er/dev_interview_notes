"""Схемы раздела «Вакансии»: лента, резюме, очередь и трекер откликов, админка сбора."""

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator

Region = Literal["us", "eu", "ca", "cis", "ru", "ge", "kz", "am", "cy", "ae", "vn", "remote"]
Workplace = Literal["remote", "hybrid", "onsite"]
RoleGroup = Literal["backend", "platform", "data", "applied-ai"]
MobilityStatus = Literal["yes", "no", "conditional", "mixed", "unknown"]
Stage = Literal[
    "queued", "planned", "applied", "screening", "interview", "test", "offer", "rejected", "closed"
]
TrackerView = Literal["active", "closed", "all"]
FeedSort = Literal["score", "new", "match"]
SourceStatus = Literal["ok", "empty", "error"]
RunStatus = Literal["queued", "running", "succeeded", "failed"]


# ==================== Лента ====================


class JobMatch(BaseModel):
    percent: int | None = Field(
        description="Доля навыков вакансии, найденных в резюме; None — нет навыков для сравнения"
    )
    matched: list[str]
    missing: list[str]


class Compensation(BaseModel):
    text: str
    currency: str | None = None
    period: str | None = None
    kind: str | None = None
    min: float | None = None
    max: float | None = None


class JobListItem(BaseModel):
    id: UUID
    company: str
    title: str
    location: str
    regions: list[str]
    workplace: str | None
    remote: bool
    score: int
    matched: list[str]
    warnings: list[str]
    role_group: str | None
    compensation: list[Compensation]
    visa: MobilityStatus
    relocation: MobilityStatus
    url: str
    apply_url: str | None
    platform: str
    first_seen_at: datetime
    is_new: bool = Field(description="Найдена за последние 3 дня")
    closed: bool
    hidden: bool
    match: JobMatch | None = Field(description="Совпадение с основным резюме; None — резюме нет")
    application_id: UUID | None
    stage: Stage | None


class JobPage(BaseModel):
    items: list[JobListItem]
    total: int


class Evidence(BaseModel):
    axis: str
    text: str
    url: str | None = None
    context: str | None = None


class Mobility(BaseModel):
    relocation: MobilityStatus = "unknown"
    visa: MobilityStatus = "unknown"
    work_authorization_required: MobilityStatus = "unknown"
    citizenship_required: MobilityStatus = "unknown"
    evidence: list[Evidence] = []
    russia_note: str | None = None


class ResumeMatch(JobMatch):
    resume_id: UUID
    title: str
    is_primary: bool


class JobDetail(JobListItem):
    description: str
    listing_url: str | None
    posted: str | None
    skills: list[str]
    role_evidence: list[str]
    mobility: Mobility
    resumes: list[ResumeMatch] = Field(description="Совпадение с каждой версией резюме")
    last_seen_at: datetime
    source_company: str | None


class CompanyCount(BaseModel):
    company: str
    count: int


class JobsMeta(BaseModel):
    total_open: int
    companies: list[CompanyCount]
    last_collected_at: datetime | None
    has_resume: bool


# ==================== Резюме ====================


class ResumeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    text: str
    skills: list[str]
    is_primary: bool
    created_at: datetime
    updated_at: datetime


class ResumeCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=1, max_length=60_000)
    is_primary: bool = False

    @field_validator("title", "text")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Поле не может быть пустым")
        return value


class ResumeUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    text: str | None = Field(default=None, min_length=1, max_length=60_000)
    is_primary: Literal[True] | None = Field(default=None, description="Сделать основной")


# ==================== Очередь и трекер ====================


class HistoryEntry(BaseModel):
    stage: Stage
    at: datetime


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    posting_id: UUID | None
    resume_id: UUID | None
    url: str
    apply_url: str | None = None
    company: str
    title: str
    location: str
    stage: Stage
    queued_on: date | None
    applied_on: date | None
    next_contact_on: date | None
    notes: str
    history: list[HistoryEntry]
    created_at: datetime
    updated_at: datetime
    posting_closed: bool = False
    score: int | None = None
    match: JobMatch | None = None


class ApplicationCreate(BaseModel):
    """Из ленты — ``posting_id``; вакансия с другого сайта — ``url``, ``company``, ``title``."""

    posting_id: UUID | None = None
    url: HttpUrl | None = None
    company: str | None = Field(default=None, max_length=200)
    title: str | None = Field(default=None, max_length=500)
    location: str = Field(default="", max_length=500)
    stage: Literal["queued", "planned", "applied"] = "planned"
    resume_id: UUID | None = None
    notes: str = Field(default="", max_length=10_000)


class ApplicationUpdate(BaseModel):
    stage: Stage | None = None
    resume_id: UUID | None = None
    applied_on: date | None = None
    next_contact_on: date | None = None
    notes: str | None = Field(default=None, max_length=10_000)


class QueueOut(BaseModel):
    limit: int = Field(description="Сколько вакансий можно взять в очередь за день")
    used_today: int
    items: list[ApplicationOut]


class QueueFill(BaseModel):
    """Фильтры ленты, из которой берутся лучшие вакансии в очередь."""

    q: str | None = Field(default=None, max_length=200)
    regions: list[Region] = []
    workplace: list[Workplace] = []
    roles: list[RoleGroup] = []
    min_score: int = Field(default=0, ge=0, le=100)
    with_salary: bool = False
    mobility: bool = False
    companies: list[str] = Field(default=[], max_length=50)
    sort: FeedSort = "score"


# ==================== Админка ====================


class JobSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    platform: str
    slug: str
    company: str
    catalog: str | None
    careers_url: str | None
    note: str | None
    enabled: bool
    origin: str
    last_status: SourceStatus | None
    last_error: str | None
    moved_to: str | None
    last_checked_at: datetime | None
    last_ok_at: datetime | None
    jobs_count: int


class JobSourceCreate(BaseModel):
    platform: str = Field(min_length=1, max_length=40)
    slug: str = Field(min_length=1, max_length=200)
    company: str = Field(min_length=1, max_length=200)
    careers_url: HttpUrl | None = None
    note: str | None = Field(default=None, max_length=2000)

    @field_validator("platform", "slug", "company")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()


class JobSourceUpdate(BaseModel):
    enabled: bool | None = None
    platform: str | None = Field(default=None, min_length=1, max_length=40)
    slug: str | None = Field(default=None, min_length=1, max_length=200)
    company: str | None = Field(default=None, min_length=1, max_length=200)
    careers_url: HttpUrl | None = None
    note: str | None = Field(default=None, max_length=2000)


class JobRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    trigger: Literal["schedule", "manual"]
    status: RunStatus
    source_ids: list[int] | None
    stats: dict[str, Any]
    error: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class JobRunCreate(BaseModel):
    source_ids: list[int] | None = Field(
        default=None, max_length=500, description="Пусто — все включённые источники"
    )


class JobsAdminOverview(BaseModel):
    platforms: list[str]
    sources_total: int
    sources_enabled: int
    sources_failing: int
    postings_open: int
    interval_hours: float
    next_scheduled_at: datetime | None
    runs: list[JobRunOut]
