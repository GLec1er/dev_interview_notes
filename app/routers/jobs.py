"""Раздел «Вакансии»: лента, резюме, очередь и трекер откликов, админка сбора.

Пользовательские маршруты закрыты ``require_feature``: пока режим доступа «только админ»,
остальные получают 404.
"""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response, status

from app.core.authorizer import require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.jobs import (
    ApplicationCreate,
    ApplicationOut,
    ApplicationUpdate,
    FeedSort,
    JobDetail,
    JobPage,
    JobRunCreate,
    JobRunOut,
    JobsAdminOverview,
    JobsMeta,
    JobSourceCreate,
    JobSourceOut,
    JobSourceUpdate,
    QueueFill,
    QueueOut,
    Region,
    ResumeCreate,
    ResumeOut,
    ResumeUpdate,
    RoleGroup,
    SourceStatus,
    TrackerView,
    Workplace,
)
from app.services.auth import CurrentActiveUser
from app.services.billing.access import require_feature
from app.services.jobs import admin, applications, feed, resumes

router = APIRouter(prefix=settings.app.api_prefix, tags=["Jobs"])

_feed = require_feature("jobs.feed")
_queue = require_feature("jobs.queue")
_admin_only = require_access(required_role=UserRole.ADMIN)

# ==================== Лента ====================


@router.get(
    "/jobs",
    response_model=JobPage,
    description=(
        "Лента вакансий, собранных на сервере. По умолчанию — открытые, без скрытых, "
        "по убыванию score. `match` — совпадение с основным резюме."
    ),
    dependencies=[_feed],
)
async def list_jobs(
    current_user: CurrentActiveUser,
    session: SessionDep,
    q: Annotated[str | None, Query(max_length=200)] = None,
    regions: Annotated[list[Region], Query()] = [],  # noqa: B006 — FastAPI копирует значение
    workplace: Annotated[list[Workplace], Query()] = [],  # noqa: B006
    roles: Annotated[list[RoleGroup], Query()] = [],  # noqa: B006
    companies: Annotated[list[str], Query(max_length=50)] = [],  # noqa: B006
    min_score: Annotated[int, Query(ge=0, le=100)] = 0,
    min_match: Annotated[int, Query(ge=0, le=100)] = 0,
    with_salary: bool = False,
    mobility: Annotated[bool, Query(description="Есть сигнал визы или релокации")] = False,
    new_only: Annotated[bool, Query(description="Найдены за последние 3 дня")] = False,
    show_hidden: Annotated[bool, Query(description="Показать только скрытые")] = False,
    sort: FeedSort = "score",
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    filters = feed.FeedFilters(
        q=q,
        regions=list(regions),
        workplace=list(workplace),
        roles=list(roles),
        companies=list(companies),
        min_score=min_score,
        min_match=min_match,
        with_salary=with_salary,
        mobility=mobility,
        new_only=new_only,
        show_hidden=show_hidden,
        sort=sort,
    )
    return await feed.list_jobs(session, current_user, filters, limit=limit, offset=offset)


@router.get(
    "/jobs/meta",
    response_model=JobsMeta,
    description="Компании для фильтра, число открытых вакансий, время последнего сбора",
    dependencies=[_feed],
)
async def jobs_meta(current_user: CurrentActiveUser, session: SessionDep):
    return await feed.meta(session, current_user)


@router.get(
    "/jobs/postings/{posting_id}",
    response_model=JobDetail,
    description="Вакансия целиком: описание, сигналы визы и релокации, совпадение с каждым резюме",
    dependencies=[_feed],
)
async def get_job(posting_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    return await feed.get_job(session, current_user, posting_id)


@router.post(
    "/jobs/postings/{posting_id}/hide",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Скрыть вакансию из ленты",
    dependencies=[_feed],
)
async def hide_job(posting_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    await feed.hide(session, current_user, posting_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/jobs/postings/{posting_id}/hide",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Вернуть скрытую вакансию в ленту",
    dependencies=[_feed],
)
async def unhide_job(posting_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    await feed.unhide(session, current_user, posting_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ==================== Резюме ====================


@router.get(
    "/jobs/resumes",
    response_model=list[ResumeOut],
    description="Версии резюме; основная — первой",
    dependencies=[_feed],
)
async def list_resumes(current_user: CurrentActiveUser, session: SessionDep):
    return await resumes.list_resumes(session, current_user)


@router.post(
    "/jobs/resumes",
    response_model=ResumeOut,
    status_code=status.HTTP_201_CREATED,
    description="Добавить версию резюме (текст). Первая версия становится основной",
    dependencies=[_feed],
)
async def create_resume(body: ResumeCreate, current_user: CurrentActiveUser, session: SessionDep):
    return await resumes.create_resume(session, current_user, body)


@router.patch(
    "/jobs/resumes/{resume_id}",
    response_model=ResumeOut,
    description="Изменить название или текст, сделать основной",
    dependencies=[_feed],
)
async def update_resume(
    resume_id: UUID, body: ResumeUpdate, current_user: CurrentActiveUser, session: SessionDep
):
    return await resumes.update_resume(session, current_user, resume_id, body)


@router.delete(
    "/jobs/resumes/{resume_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удалить версию резюме. Если она была основной, основной станет последняя изменённая",
    dependencies=[_feed],
)
async def delete_resume(resume_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    await resumes.delete_resume(session, current_user, resume_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ==================== Трекер ====================


@router.get(
    "/jobs/applications",
    response_model=list[ApplicationOut],
    description="Трекер откликов (без очереди). active — в работе, closed — отказ и завершённые",
    dependencies=[_feed],
)
async def list_applications(
    current_user: CurrentActiveUser, session: SessionDep, view: TrackerView = "active"
):
    return await applications.tracker(session, current_user, view)


@router.post(
    "/jobs/applications",
    response_model=ApplicationOut,
    status_code=status.HTTP_201_CREATED,
    description=(
        "Добавить вакансию в трекер или очередь: из ленты (`posting_id`) или с другого сайта "
        "(`url`, `company`, `title`). Очередь ограничена дневным лимитом"
    ),
    responses={409: {"description": "Вакансия уже добавлена или дневной лимит очереди исчерпан"}},
    dependencies=[_feed],
)
async def create_application(
    body: ApplicationCreate, current_user: CurrentActiveUser, session: SessionDep
):
    return await applications.create(session, current_user, body)


@router.patch(
    "/jobs/applications/{application_id}",
    response_model=ApplicationOut,
    description="Этап, даты, заметки, версия резюме. Смена этапа пишется в историю",
    dependencies=[_feed],
)
async def update_application(
    application_id: UUID,
    body: ApplicationUpdate,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    return await applications.update(session, current_user, application_id, body)


@router.delete(
    "/jobs/applications/{application_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удалить запись из трекера или очереди",
    dependencies=[_feed],
)
async def delete_application(
    application_id: UUID, current_user: CurrentActiveUser, session: SessionDep
):
    await applications.delete(session, current_user, application_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ==================== Очередь ====================


@router.get(
    "/jobs/queue",
    response_model=QueueOut,
    description="Очередь откликов: вакансии, отобранные для отправки, и дневной лимит",
    dependencies=[_queue],
)
async def get_queue(current_user: CurrentActiveUser, session: SessionDep):
    return await applications.queue(session, current_user)


@router.post(
    "/jobs/queue/fill",
    response_model=QueueOut,
    description="Добрать в очередь лучшие вакансии по фильтрам ленты до дневного лимита",
    responses={409: {"description": "Дневной лимит исчерпан"}},
    dependencies=[_queue],
)
async def fill_queue(body: QueueFill, current_user: CurrentActiveUser, session: SessionDep):
    return await applications.fill_queue(session, current_user, body)


# ==================== Админка ====================


@router.get(
    "/admin/jobs",
    response_model=JobsAdminOverview,
    description="Сбор вакансий: источники, расписание, последние запуски",
    dependencies=[_admin_only],
)
async def admin_overview(session: SessionDep):
    return await admin.overview(session)


@router.get(
    "/admin/jobs/sources",
    response_model=list[JobSourceOut],
    description="Источники вакансий. Сначала — с ошибкой последней проверки",
    dependencies=[_admin_only],
)
async def admin_sources(
    session: SessionDep,
    q: Annotated[str | None, Query(max_length=200)] = None,
    last_status: Annotated[
        SourceStatus | None, Query(alias="status", description="ok | empty | error")
    ] = None,
    never: Annotated[bool, Query(description="Только ещё не проверенные")] = False,
    platform: Annotated[str | None, Query(max_length=40)] = None,
    enabled: bool | None = None,
):
    return await admin.list_sources(
        session,
        q=q,
        status="never" if never else last_status,
        platform=platform,
        enabled=enabled,
    )


@router.post(
    "/admin/jobs/sources",
    response_model=JobSourceOut,
    status_code=status.HTTP_201_CREATED,
    description="Добавить компанию: площадка и идентификатор из адреса страницы вакансий",
    responses={409: {"description": "Такой источник уже есть"}},
    dependencies=[_admin_only],
)
async def admin_create_source(body: JobSourceCreate, session: SessionDep):
    return await admin.create_source(session, body)


@router.patch(
    "/admin/jobs/sources/{source_id}",
    response_model=JobSourceOut,
    description="Включить/выключить источник, поправить площадку, идентификатор, название",
    dependencies=[_admin_only],
)
async def admin_update_source(
    request: Request, source_id: int, body: JobSourceUpdate, session: SessionDep
):
    source, request.state.audit_diff = await admin.update_source(session, source_id, body)
    return source


@router.post(
    "/admin/jobs/runs",
    response_model=JobRunOut,
    status_code=status.HTTP_201_CREATED,
    description=(
        "Запустить сбор (все включённые источники или выбранные). Сбор выполняет сервис "
        "jobs-worker в течение минуты; повторный запрос вернёт ещё не начатый запуск"
    ),
    dependencies=[_admin_only],
)
async def admin_start_run(body: JobRunCreate, current_user: CurrentActiveUser, session: SessionDep):
    return await admin.start_run(session, current_user, body.source_ids)


@router.get(
    "/admin/jobs/runs/{run_id}",
    response_model=JobRunOut,
    description="Запуск сбора: статус и статистика",
    dependencies=[_admin_only],
)
async def admin_get_run(run_id: UUID, session: SessionDep):
    return await admin.get_run(session, run_id)
