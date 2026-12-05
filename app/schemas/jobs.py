"""Схемы раздела «Вакансии»: лента, резюме, очередь и трекер откликов, админка сбора."""

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, computed_field, field_validator

from app.services.jobs import errors as source_errors

Region = Literal["us", "eu", "ca", "cis", "ru", "ge", "kz", "am", "cy", "ae", "vn", "remote"]
Workplace = Literal["remote", "hybrid", "onsite"]
RoleGroup = Literal["backend", "platform", "data", "applied-ai"]
MobilityStatus = Literal["yes", "no", "conditional", "mixed", "unknown"]
Stage = Literal[
    "queued", "planned", "applied", "screening", "interview", "test", "offer", "rejected", "closed"
]
TrackerView = Literal["active", "closed", "all"]
FeedSort = Literal["score", "new", "match"]
FeedView = Literal["all", "move", "fx"]
MoveAxis = Literal["visa", "relocation"]
# Страна в формате ISO 3166-1 alpha-2 (US, DE, RU…)
CountryCode = Annotated[str, Field(pattern=r"^[A-Z]{2}$")]
Tone = Literal["found", "partial", "missing", "manual"]
SourceStatus = Literal["ok", "empty", "error"]
RunStatus = Literal["queued", "running", "succeeded", "failed"]
ErrorKind = Literal[
    "timeout",
    "rate_limited",
    "forbidden",
    "not_found",
    "bad_request",
    "empty",
    "server_error",
    "ssl",
    "network",
    "parser",
    "other",
]
ErrorSide = Literal["site", "ours", "temporary"]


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


class ScorePart(BaseModel):
    label: str
    points: int


class JobListItem(BaseModel):
    id: UUID
    company: str
    title: str
    location: str
    regions: list[str]
    countries: list[str] = Field(description="Страны ISO 3166-1 alpha-2")
    workplace: str | None
    remote: bool
    score: int
    score_parts: list[ScorePart] = Field(
        description="Из чего сложился score: слова в названии, навыки, штрафы"
    )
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


class CountryCount(BaseModel):
    country: str = Field(description="ISO 3166-1 alpha-2")
    count: int


class JobPage(BaseModel):
    items: list[JobListItem]
    total: int
    countries: list[CountryCount] = Field(
        description="Сколько вакансий по странам при тех же фильтрах, кроме фильтра стран"
    )
    without_country: int = Field(description="Вакансии без страны: «Remote», «Europe»")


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


class CurrencyCount(BaseModel):
    currency: str
    count: int


class JobsMeta(BaseModel):
    total_open: int
    companies: list[CompanyCount]
    currencies: list[CurrencyCount] = Field(
        default=[], description="Валюты зарплат удалённых вакансий — для «Валютной удалёнки»"
    )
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
    letter_subject: str = ""
    letter: str = ""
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
    letter_subject: str = Field(default="", max_length=300)
    letter: str = Field(default="", max_length=10_000)


class ApplicationUpdate(BaseModel):
    stage: Stage | None = None
    resume_id: UUID | None = None
    applied_on: date | None = None
    next_contact_on: date | None = None
    notes: str | None = Field(default=None, max_length=10_000)
    letter_subject: str | None = Field(default=None, max_length=300)
    letter: str | None = Field(default=None, max_length=10_000)


class QueueOut(BaseModel):
    limit: int = Field(description="Сколько вакансий можно взять в очередь за день")
    used_today: int
    items: list[ApplicationOut]


class FeedQuery(BaseModel):
    """Фильтры ленты: по ним «Добрать» берёт вакансии в очередь, их же хранит сохранённый поиск."""

    q: str | None = Field(default=None, max_length=200)
    regions: list[Region] = []
    countries: list[CountryCode] = Field(default=[], max_length=50)
    workplace: list[Workplace] = []
    roles: list[RoleGroup] = []
    min_score: int = Field(default=0, ge=0, le=100)
    with_salary: bool = False
    mobility: bool = False
    companies: list[str] = Field(default=[], max_length=50)
    view: FeedView = Field(
        default="all",
        description="move — «Для переезда», fx — «Валютная удалёнка»",
    )
    move_axis: MoveAxis | None = None
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    sort: FeedSort = "score"


class QueueFill(FeedQuery):
    """Фильтры ленты, из которой берутся лучшие вакансии в очередь."""


# ==================== Подготовка отклика ====================


class Verdict(BaseModel):
    tone: Tone
    label: str
    note: str = ""


class RequirementCheck(BaseModel):
    requirement: str
    kind: Tone = Field(
        description="found — подтверждено, partial — частично, missing — нет, manual — вручную"
    )
    evidence: list[str] = Field(description="Строки резюме, подтверждающие требование")
    labels: list[str]
    gaps: list[str] = Field(description="Навыки из требования, которых нет в найденных строках")
    min_years: int = 0
    has_duration: bool = False


class AdviceOut(BaseModel):
    requirement: str
    action: str


class ScopeOut(BaseModel):
    label: str
    quote: str = ""


class LetterOut(BaseModel):
    subject: str
    body: str


class TailorEdit(BaseModel):
    at: int = Field(description="Номер строки резюме, к которой относится правка")
    before: str
    after: str
    title: str
    evidence: str
    requirement: str | None = None
    highlight: bool = False
    section: str | None = None


class PrepStep(BaseModel):
    title: str
    question: str
    check: str


class PrepTopic(BaseModel):
    topic: str
    question: str
    check: str
    search: str = Field(description="Запрос для поиска вопросов InterviewBox по теме")


class PublishedProcess(BaseModel):
    scope: str
    stages: list[str]
    url: str | None


class PrepLinks(BaseModel):
    levels_url: str
    levels_embed: bool = Field(description="Levels.fyi отдаёт график компании для встраивания")
    h1b_url: str


class IBCompanyOut(BaseModel):
    id: UUID
    name: str
    questions: int


class InterviewPlan(BaseModel):
    track: str
    evidence: str
    published: PublishedProcess | None
    steps: list[PrepStep]
    topics: list[PrepTopic]
    links: PrepLinks
    company: IBCompanyOut | None = Field(description="Та же компания в InterviewBox")


class AIStatusOut(BaseModel):
    enabled: bool
    used_today: int
    daily_limit: int


class ResumeRef(BaseModel):
    id: UUID
    title: str


class JobPrepare(BaseModel):
    """Разбор вакансии под выбранную (или лучшую) версию резюме и под кандидата из РФ."""

    resume: ResumeRef | None = Field(description="Версия, по которой сделан разбор")
    best_resume_id: UUID | None = Field(description="Версия с наибольшим числом подтверждений")
    requirements: list[RequirementCheck]
    resume_verdict: Verdict
    hiring: Verdict = Field(description="Условия найма для кандидата из РФ")
    scope: ScopeOut = Field(description="Откуда можно работать")
    countries: list[str]
    advice: list[AdviceOut]
    proof: list[str] = Field(description="Строки резюме, которые стоит поднять выше")
    letter: LetterOut = Field(description="Черновик письма по шаблону; сохранённое — из трекера")
    letter_saved: bool
    email: str | None = Field(description="Адрес для отклика письмом, если указан в вакансии")
    tailor: list[TailorEdit]
    plan: InterviewPlan
    ai: AIStatusOut


class LetterAIRequest(BaseModel):
    resume_id: UUID | None = None
    notes: str = Field(default="", max_length=1000, description="Пожелания к письму")


class LetterAIOut(LetterOut):
    used_today: int
    daily_limit: int


class ResumeImportOut(BaseModel):
    title: str
    text: str
    pages: int


# ==================== Поиски, настройки, воронка ====================


class SavedSearchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    filters: FeedQuery
    created_at: datetime


class SavedSearchCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    filters: FeedQuery

    @field_validator("name")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Название не может быть пустым")
        return value


class PreferencesOut(BaseModel):
    auto_queue: bool
    search_id: UUID | None
    last_auto_fill_on: date | None


class PreferencesUpdate(BaseModel):
    auto_queue: bool
    search_id: UUID | None = None


class FunnelStage(BaseModel):
    key: Literal["applied", "screening", "interview", "offer"]
    label: str
    count: int


class FunnelOption(BaseModel):
    value: str
    label: str


class FunnelOut(BaseModel):
    total: int = Field(description="Отправленных откликов в выборке")
    stages: list[FunnelStage]
    countries: list[str]
    sources: list[str]
    resumes: list[FunnelOption]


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
    fail_streak: int = Field(description="Сколько проверок подряд закончились ошибкой")
    auto_disabled_at: datetime | None = Field(
        description="Когда сборщик сам выключил источник после серии ошибок"
    )
    jobs_count: int

    @computed_field  # type: ignore[prop-decorator]
    @property
    def error_kind(self) -> ErrorKind | None:
        """Тип ошибки последней проверки (подписи и советы — JobsAdminOverview.error_kinds)."""
        if self.last_status != "error":
            return None
        return source_errors.classify(self.last_error) or "other"  # type: ignore[return-value]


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


class JobErrorKindOut(BaseModel):
    kind: ErrorKind
    label: str
    hint: str = Field(description="Что это значит и что делать")
    side: ErrorSide = Field(
        description="site — мешает сайт, ours — правим мы, temporary — обычно проходит само"
    )
    persistent: bool = Field(description="Считается для автовыключения источника")
    count: int = Field(default=0, description="Включённых источников с такой ошибкой сейчас")


class JobRunErrorItem(BaseModel):
    source_id: int | None = None
    platform: str
    slug: str
    company: str | None = None
    error: str


class JobRunErrorGroup(BaseModel):
    kind: ErrorKind
    label: str
    hint: str
    side: ErrorSide
    count: int
    items: list[JobRunErrorItem]


class JobRunProgress(BaseModel):
    phase: Literal["fetching", "saving"] = "fetching"
    total: int = 0
    done: int = 0
    ok: int = 0
    empty: int = 0
    failed: int = 0
    last: str | None = Field(default=None, description="Последний опрошенный источник")
    seconds: float = 0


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
    progress: JobRunProgress | None = Field(
        default=None, description="Ход сбора: пишется воркером каждые несколько секунд"
    )
    heartbeat_at: datetime | None = Field(
        default=None, description="Последняя отметка жизни идущего сбора"
    )
    stalled: str | None = Field(
        default=None,
        description="Идущий сбор давно не отмечался: почему он будет помечен ошибкой",
    )
    retry_of: UUID | None = Field(
        default=None, description="Повтор запуска, прерванного перезапуском воркера"
    )
    error_groups: list[JobRunErrorGroup] = Field(
        default_factory=list, description="Ошибки источников, сгруппированные по типу"
    )


class JobRunCreate(BaseModel):
    source_ids: list[int] | None = Field(
        default=None, max_length=500, description="Пусто — все включённые источники"
    )


class JobsAdminOverview(BaseModel):
    platforms: list[str]
    sources_total: int
    sources_enabled: int
    sources_failing: int
    sources_manual: int = Field(description="Компании без автосбора (только ссылка)")
    sources_auto_disabled: int = Field(description="Выключены сборщиком после серии ошибок")
    postings_open: int
    interval_hours: float
    schedule_enabled: bool = Field(description="Плановый сбор включён (JOBS_SCHEDULE_ENABLED)")
    next_scheduled_at: datetime | None = Field(
        description="Следующий плановый; None — расписание выключено или полных сборов ещё не было"
    )
    auto_disable_after: int = Field(description="Ошибок подряд до автовыключения; 0 — выкл.")
    active_run: JobRunOut | None = Field(description="Запуск в очереди или идущий")
    last_success: JobRunOut | None = Field(description="Последний успешный полный сбор")
    error_kinds: list[JobErrorKindOut] = Field(
        description="Все типы ошибок с числом включённых источников, упавших с ними"
    )
    runs: list[JobRunOut]
