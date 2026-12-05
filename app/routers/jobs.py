"""Раздел «Вакансии»: лента, подготовка отклика, резюме, очередь и трекер, админка сбора.

Пользовательские маршруты закрыты ``require_feature``: пока режим доступа «только админ»,
остальные получают 404.
"""

import asyncio
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Query, Request, Response, UploadFile, status

from app.core.authorizer import require_access
from app.core.configs import settings
from app.core.errors import DomainValidationError
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.routers.ai_review import AIClientDep
from app.schemas.jobs import (
    ApplicationCreate,
    ApplicationOut,
    ApplicationUpdate,
    CountryCode,
    FeedQuery,
    FeedSort,
    FeedView,
    FunnelOut,
    JobDetail,
    JobPage,
    JobPrepare,
    JobRunCreate,
    JobRunOut,
    JobsAdminOverview,
    JobsMeta,
    JobSourceCreate,
    JobSourceOut,
    JobSourceUpdate,
    LetterAIOut,
    LetterAIRequest,
    MatchProfile,
    MatchProfileOut,
    MoveAxis,
    PreferencesOut,
    PreferencesUpdate,
    QueueFill,
    QueueOut,
    Region,
    ResumeCreate,
    ResumeImportOut,
    ResumeOut,
    ResumeUpdate,
    RoleGroup,
    SavedSearchCreate,
    SavedSearchOut,
    SourceStatus,
    TrackerView,
    Workplace,
)
from app.services.auth import CurrentActiveUser
from app.services.billing.access import require_feature
from app.services.jobs import admin, applications, feed, prepare, resumes, searches
from app.services.jobs import profile as match_profile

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
    countries: Annotated[
        list[CountryCode],
        Query(max_length=50, description="Страны ISO 3166-1 alpha-2: US, DE…"),
    ] = [],  # noqa: B006
    workplace: Annotated[list[Workplace], Query()] = [],  # noqa: B006
    roles: Annotated[list[RoleGroup], Query()] = [],  # noqa: B006
    companies: Annotated[list[str], Query(max_length=50)] = [],  # noqa: B006
    min_score: Annotated[int, Query(ge=0, le=100)] = 0,
    min_match: Annotated[int, Query(ge=0, le=100)] = 0,
    with_salary: bool = False,
    mobility: Annotated[bool, Query(description="Есть сигнал визы или релокации")] = False,
    new_only: Annotated[bool, Query(description="Найдены за последние 3 дня")] = False,
    show_hidden: Annotated[bool, Query(description="Показать только скрытые")] = False,
    view: Annotated[
        FeedView, Query(description="move — «Для переезда», fx — «Валютная удалёнка»")
    ] = "all",
    move_axis: Annotated[MoveAxis | None, Query(description="Для view=move")] = None,
    currency: Annotated[str | None, Query(pattern=r"^[A-Z]{3}$", description="Для view=fx")] = None,
    sort: FeedSort = "score",
    personal: Annotated[
        bool, Query(description="Применить ответы подбора пользователя (GET /jobs/profile)")
    ] = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    query = FeedQuery(
        q=q,
        regions=list(regions),
        countries=list(countries),
        workplace=list(workplace),
        roles=list(roles),
        companies=list(companies),
        min_score=min_score,
        with_salary=with_salary,
        mobility=mobility,
        view=view,
        move_axis=move_axis,
        currency=currency,
        sort=sort,
        personal=personal,
    )
    filters = feed.FeedFilters.from_query(
        query, min_match=min_match, new_only=new_only, show_hidden=show_hidden
    )
    return await feed.list_jobs(session, current_user, filters, limit=limit, offset=offset)


@router.get(
    "/jobs/meta",
    response_model=JobsMeta,
    description=("Компании и валюты для фильтров, число открытых вакансий, время последнего сбора"),
    dependencies=[_feed],
)
async def jobs_meta(current_user: CurrentActiveUser, session: SessionDep):
    return await feed.meta(session, current_user)


@router.get(
    "/jobs/profile",
    response_model=MatchProfileOut,
    description=(
        "Ответы подбора: страны и регионы, формат, направления. `onboarded=false` — "
        "пользователь ещё не проходил знакомство с разделом"
    ),
    dependencies=[_feed],
)
async def get_profile(current_user: CurrentActiveUser, session: SessionDep):
    return await match_profile.get_profile(session, current_user)


@router.put(
    "/jobs/profile",
    response_model=MatchProfileOut,
    description=(
        "Сохранить ответы подбора; лента применяет их при `personal=true`. "
        "Пустые ответы — «просто покажите вакансии»"
    ),
    dependencies=[_feed],
)
async def save_profile(body: MatchProfile, current_user: CurrentActiveUser, session: SessionDep):
    return await match_profile.save_profile(session, current_user, body)


@router.get(
    "/jobs/postings/{posting_id}",
    response_model=JobDetail,
    description="Вакансия целиком: описание, сигналы визы и релокации, совпадение с каждым резюме",
    dependencies=[_feed],
)
async def get_job(posting_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    return await feed.get_job(session, current_user, posting_id)


@router.get(
    "/jobs/postings/{posting_id}/prepare",
    response_model=JobPrepare,
    description=(
        "Подготовка отклика: требования против резюме (по умолчанию — лучшая версия), "
        "условия найма для кандидата из РФ, совет, черновик письма, правки резюме, "
        "план собеседования и ссылки на вопросы InterviewBox"
    ),
    dependencies=[_feed],
)
async def prepare_job(
    posting_id: UUID,
    current_user: CurrentActiveUser,
    session: SessionDep,
    resume_id: UUID | None = None,
):
    return await prepare.prepare(session, current_user, posting_id, resume_id)


@router.post(
    "/jobs/postings/{posting_id}/letter-ai",
    response_model=LetterAIOut,
    description=(
        "Письмо работодателю от ИИ по вакансии и версии резюме. Ключ и модель — из "
        "«ИИ-проверки»; свой дневной лимит jobs.ai.daily. Письмо не сохраняется: "
        "сохраните его в отклик через PATCH /jobs/applications/{id}"
    ),
    responses={
        409: {"description": "Предыдущий запрос к ИИ ещё выполняется"},
        429: {"description": "Дневной лимит писем исчерпан"},
        502: {"description": "Провайдер ИИ не ответил"},
        503: {"description": "ИИ не настроен или выключен"},
    },
    dependencies=[_feed],
)
async def letter_ai(
    posting_id: UUID,
    body: LetterAIRequest,
    current_user: CurrentActiveUser,
    session: SessionDep,
    client: AIClientDep,
):
    return await prepare.letter_ai(session, client, current_user, posting_id, body)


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


@router.post(
    "/jobs/resumes/import",
    response_model=ResumeImportOut,
    description=(
        f"Текст резюме из PDF (до {resumes.PDF_MAX_BYTES // 1024 // 1024} МБ и "
        f"{resumes.PDF_MAX_PAGES} страниц). Ничего не сохраняет: проверьте текст и сохраните "
        "версию через POST /jobs/resumes"
    ),
    dependencies=[_feed],
)
async def import_resume(file: Annotated[UploadFile, File()]):
    data = await file.read(resumes.PDF_MAX_BYTES + 1)
    if len(data) > resumes.PDF_MAX_BYTES:
        raise DomainValidationError(f"Файл больше {resumes.PDF_MAX_BYTES // 1024 // 1024} МБ")
    text, pages = await asyncio.to_thread(resumes.pdf_text, data)
    name = (file.filename or "").rsplit("/", 1)[-1]
    title = (name[:-4] if name.lower().endswith(".pdf") else name).strip() or "Резюме из PDF"
    return ResumeImportOut(title=title[:120], text=text, pages=pages)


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


@router.get(
    "/jobs/funnel",
    response_model=FunnelOut,
    description=(
        "Воронка откликов: сколько отправленных дошли до скрининга, собеседования и оффера. "
        "Фильтры — страна, источник (площадка или сайт), версия резюме"
    ),
    dependencies=[_feed],
)
async def get_funnel(
    current_user: CurrentActiveUser,
    session: SessionDep,
    country: Annotated[str | None, Query(max_length=80)] = None,
    source: Annotated[str | None, Query(max_length=200)] = None,
    resume_id: UUID | None = None,
):
    return await searches.funnel(
        session, current_user, country=country, source=source, resume_id=resume_id
    )


# ==================== Сохранённые поиски ====================


@router.get(
    "/jobs/searches",
    response_model=list[SavedSearchOut],
    description="Сохранённые поиски ленты",
    dependencies=[_feed],
)
async def list_searches(current_user: CurrentActiveUser, session: SessionDep):
    return await searches.list_searches(session, current_user)


@router.post(
    "/jobs/searches",
    response_model=SavedSearchOut,
    status_code=status.HTTP_201_CREATED,
    description=f"Сохранить фильтры ленты под названием (до {searches.MAX_SEARCHES})",
    responses={409: {"description": "Такое название уже есть или достигнут предел"}},
    dependencies=[_feed],
)
async def create_search(
    body: SavedSearchCreate, current_user: CurrentActiveUser, session: SessionDep
):
    return await searches.create_search(session, current_user, body)


@router.delete(
    "/jobs/searches/{search_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    description="Удалить сохранённый поиск. Если по нему шла автоочередь, она возьмёт всю ленту",
    dependencies=[_feed],
)
async def delete_search(search_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    await searches.delete_search(session, current_user, search_id)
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


@router.get(
    "/jobs/preferences",
    response_model=PreferencesOut,
    description="Автоочередь: раз в день сервер добирает очередь по выбранному поиску",
    dependencies=[_queue],
)
async def get_preferences(current_user: CurrentActiveUser, session: SessionDep):
    return await searches.get_preferences(session, current_user)


@router.put(
    "/jobs/preferences",
    response_model=PreferencesOut,
    description="Включить или выключить автоочередь и выбрать сохранённый поиск (пусто — вся лента)",
    dependencies=[_queue],
)
async def update_preferences(
    body: PreferencesUpdate, current_user: CurrentActiveUser, session: SessionDep
):
    return await searches.update_preferences(session, current_user, body)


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
