"""Раздел «Вакансии»: источники и вакансии (общие), резюме и отклики пользователя.

Сбор живёт на сервере (сервис jobs-worker, app/scripts/jobs_worker.py): код VacPar в
app/services/jobs/vacpar, сохранение в базу — app/services/jobs/collect.py.
"""

from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    TIMESTAMP,
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base

SOURCE_STATUSES = ("ok", "empty", "error")
RUN_TRIGGERS = ("schedule", "manual")
RUN_STATUSES = ("queued", "running", "succeeded", "failed")
# Очередь (queued) — вакансии, отобранные на сегодня; дальше этапы трекера VacPar
APPLICATION_STAGES = (
    "queued",
    "planned",
    "applied",
    "screening",
    "interview",
    "test",
    "offer",
    "rejected",
    "closed",
)
CLOSED_STAGES = ("rejected", "closed")
MOBILITY_STATUSES = ("yes", "no", "conditional", "mixed", "unknown")
# Площадка без автосбора: компания из каталога, вакансии смотрим на карьерном сайте
MANUAL_PLATFORM = "manual"


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def _ts(**kw: Any) -> Any:
    return mapped_column(TIMESTAMP(timezone=True), **kw)


class JobSource(Base):
    """Компания и площадка, с которой собираются её вакансии (``greenhouse:stripe``)."""

    __tablename__ = "job_sources"
    __table_args__ = (
        UniqueConstraint("platform", "slug", name="uq_job_sources_platform_slug"),
        CheckConstraint(
            f"last_status IS NULL OR {_in('last_status', SOURCE_STATUSES)}", name="last_status"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    platform: Mapped[str] = mapped_column(String(40), nullable=False)
    slug: Mapped[str] = mapped_column(String(200), nullable=False)
    company: Mapped[str] = mapped_column(String(200), nullable=False)
    # Каталог, из которого пришла компания (Forbes AI 50, Outtalent US50…), и заметка о ней
    catalog: Mapped[str | None] = mapped_column(String(160), nullable=True)
    careers_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Источник появился из списка в репозитории (seed) или добавлен в админке (admin)
    origin: Mapped[str] = mapped_column(String(10), nullable=False, default="seed")
    last_status: Mapped[str | None] = mapped_column(String(10), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Компания нашлась на другой площадке: подсказка «platform:slug» для правки источника
    moved_to: Mapped[str | None] = mapped_column(String(240), nullable=True)
    last_checked_at: Mapped[datetime | None] = _ts(nullable=True)
    last_ok_at: Mapped[datetime | None] = _ts(nullable=True)
    jobs_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)


class JobPosting(Base):
    """Вакансия, прошедшая фильтры VacPar. Ключ — нормализованная ссылка."""

    __tablename__ = "job_postings"
    __table_args__ = (
        UniqueConstraint("url_key", name="uq_job_postings_url_key"),
        CheckConstraint("score BETWEEN 0 AND 100", name="score_range"),
        CheckConstraint(_in("visa", MOBILITY_STATUSES), name="visa"),
        CheckConstraint(_in("relocation", MOBILITY_STATUSES), name="relocation"),
        Index("ix_job_postings_open_score", "score", postgresql_where=text("closed_at IS NULL")),
        Index("ix_job_postings_source_id", "source_id"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    source_id: Mapped[int | None] = mapped_column(
        ForeignKey("job_sources.id", ondelete="SET NULL"), nullable=True
    )
    url_key: Mapped[str] = mapped_column(String(1000), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    apply_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    listing_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    company: Mapped[str] = mapped_column(String(200), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    location: Mapped[str] = mapped_column(Text, nullable=False, default="")
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    posted: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # Площадка, с которой пришла вакансия (может отличаться от источника после поиска замены)
    platform: Mapped[str] = mapped_column(String(40), nullable=False)
    remote: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    workplace: Mapped[str | None] = mapped_column(String(20), nullable=True)
    regions: Mapped[list[str]] = mapped_column(ARRAY(String(10)), nullable=False, default=list)
    score: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    matched: Mapped[list[str]] = mapped_column(ARRAY(String(80)), nullable=False, default=list)
    warnings: Mapped[list[str]] = mapped_column(ARRAY(String(160)), nullable=False, default=list)
    # Навыки из словаря резюме, найденные в вакансии: база для процента совпадения с резюме
    skills: Mapped[list[str]] = mapped_column(ARRAY(String(80)), nullable=False, default=list)
    role_group: Mapped[str | None] = mapped_column(String(20), nullable=True)
    role_evidence: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    compensation: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    mobility: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    has_salary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    visa: Mapped[str] = mapped_column(String(12), nullable=False, default="unknown")
    relocation: Mapped[str] = mapped_column(String(12), nullable=False, default="unknown")
    details_unavailable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Подборки VacPar, считаются при сборе (analysis.move_axes / fx_currencies).
    # NULL — ещё не посчитано: досчитывает app/scripts/jobs_sources.py после миграции.
    move_axes: Mapped[list[str] | None] = mapped_column(ARRAY(String(12)), nullable=True)
    fx_currencies: Mapped[list[str] | None] = mapped_column(ARRAY(String(3)), nullable=True)
    # Страны (ISO 3166-1 alpha-2) для карты и фильтра — app/services/jobs/geo.py
    countries: Mapped[list[str] | None] = mapped_column(ARRAY(String(2)), nullable=True)
    first_seen_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)
    last_seen_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)
    # Источник успешно опрошен, а вакансии в ответе нет — закрыта
    closed_at: Mapped[datetime | None] = _ts(nullable=True)


class JobCollectionRun(Base):
    """Запуск сбора: плановый (worker) или из админки. ``source_ids`` NULL — все включённые."""

    __tablename__ = "job_collection_runs"
    __table_args__ = (
        CheckConstraint(_in("trigger", RUN_TRIGGERS), name="trigger"),
        CheckConstraint(_in("status", RUN_STATUSES), name="status"),
        Index("ix_job_collection_runs_created_at", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    trigger: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="queued")
    source_ids: Mapped[list[int] | None] = mapped_column(ARRAY(Integer), nullable=True)
    requested_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    stats: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)
    started_at: Mapped[datetime | None] = _ts(nullable=True)
    finished_at: Mapped[datetime | None] = _ts(nullable=True)


class Resume(Base):
    """Версия резюме пользователя (только текст). Одна версия — основная."""

    __tablename__ = "resumes"
    __table_args__ = (
        Index(
            "uq_resumes_user_primary",
            "user_id",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
        Index("ix_resumes_user_id", "user_id"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    skills: Mapped[list[str]] = mapped_column(ARRAY(String(80)), nullable=False, default=list)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = _ts(
        server_default=func.now(), onupdate=func.now(), nullable=False
    )


class JobApplication(Base):
    """Отклик пользователя: очередь на сегодня и этапы трекера.

    Название, компания и ссылка копируются из вакансии: запись остаётся, даже если
    вакансию закрыли или удалили. Ручные записи (вакансия с другого сайта) без ``posting_id``.
    """

    __tablename__ = "job_applications"
    __table_args__ = (
        UniqueConstraint("user_id", "url_key", name="uq_job_applications_user_url"),
        CheckConstraint(_in("stage", APPLICATION_STAGES), name="stage"),
        Index("ix_job_applications_user_stage", "user_id", "stage"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    posting_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("job_postings.id", ondelete="SET NULL"), nullable=True
    )
    resume_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True
    )
    url_key: Mapped[str] = mapped_column(String(1000), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    company: Mapped[str] = mapped_column(String(200), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    location: Mapped[str] = mapped_column(Text, nullable=False, default="")
    stage: Mapped[str] = mapped_column(String(12), nullable=False)
    # День постановки в очередь: по нему считается дневной лимит
    queued_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    applied_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    next_contact_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    # Сопроводительное письмо, с которым откликнулись (или черновик)
    letter_subject: Mapped[str] = mapped_column(
        String(300), nullable=False, default="", server_default=""
    )
    letter: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    history: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    created_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = _ts(
        server_default=func.now(), onupdate=func.now(), nullable=False
    )


class HiddenJob(Base):
    """Вакансия, скрытая пользователем из ленты."""

    __tablename__ = "job_hidden"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    posting_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("job_postings.id", ondelete="CASCADE"),
        primary_key=True,
    )
    created_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)


class JobSearch(Base):
    """Сохранённый поиск: набор фильтров ленты под именем (подборки VacPar)."""

    __tablename__ = "job_searches"
    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_job_searches_user_name"),)

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    filters: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = _ts(server_default=func.now(), nullable=False)


class JobPreference(Base):
    """Настройки раздела у пользователя: ответы подбора и автоподбор очереди раз в день."""

    __tablename__ = "job_preferences"

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    auto_queue: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Поиск для автоподбора; NULL — фильтры ленты по умолчанию
    search_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("job_searches.id", ondelete="SET NULL"), nullable=True
    )
    last_auto_fill_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Ответы подбора (MatchProfile): страны, регионы, формат, направления; лента применяет
    # их, если в запросе personal=true
    profile: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    # Когда пользователь прошёл или пропустил знакомство с разделом; NULL — ещё не видел
    onboarded_at: Mapped[datetime | None] = _ts(nullable=True)
    updated_at: Mapped[datetime] = _ts(
        server_default=func.now(), onupdate=func.now(), nullable=False
    )
