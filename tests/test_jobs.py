"""Раздел «Вакансии»: сбор в базу, лента, резюме, очередь, трекер, админка сбора."""

from datetime import UTC, datetime, timedelta

import pytest
import pytest_asyncio
from sqlalchemy import func, select

from app.db.models.auth import AdminAuditLog
from app.db.models.billing import FeatureAccess
from app.db.models.jobs import JobCollectionRun, JobPosting, JobSource
from app.services.jobs import collect, runs
from app.services.jobs.skills import find_skills, match
from app.services.jobs.sources import seed_sources, sync_sources
from app.services.jobs.vacpar import core

API = "/api/v1"
PY = "Python FastAPI PostgreSQL Kafka Docker"


def job(slug: str, title: str, url: str, *, location="Berlin, Germany", desc=PY, source="ashby"):
    return core.Job(
        company=slug, title=title, location=location, url=url, source=source, description=desc
    )


@pytest_asyncio.fixture(loop_scope="function")
async def sources(session):
    rows = [
        JobSource(platform="ashby", slug="acme", company="ACME AI", enabled=True, jobs_count=0),
        JobSource(platform="greenhouse", slug="beta", company="Beta", enabled=True, jobs_count=0),
    ]
    session.add_all(rows)
    await session.commit()
    return rows


async def run_collect(session, sources, results_by_source):
    """Сохраняет готовые ответы источников, как это делает воркер после опроса."""
    results = [
        collect.SourceResult(s.id, s.platform, s.slug, state, error, None, jobs)
        for s, (state, error, jobs) in zip(sources, results_by_source, strict=True)
    ]
    picked = collect.pick(results)
    seen_at = datetime.now(UTC)
    written = await collect.save(session, sources, results, picked, seen_at)
    await session.commit()
    return written


async def make_posting(session, source=None, **kw):
    title = kw.pop("title", "Senior Python Backend Engineer")
    description = kw.pop("description", PY)
    defaults = dict(
        source_id=source.id if source else None,
        url_key=kw.get("url", f"https://jobs.example/{title}").lower(),
        url=f"https://jobs.example/{title}",
        company="ACME AI",
        title=title,
        location="Berlin, Germany",
        description=description,
        platform="ashby",
        regions=["eu"],
        score=50,
        matched=["Python"],
        warnings=[],
        skills=find_skills(f"{title} {description}"),
        role_evidence=[],
        compensation=[],
        mobility={},
        visa="unknown",
        relocation="unknown",
    )
    defaults.update(kw)
    posting = JobPosting(**defaults)
    session.add(posting)
    await session.commit()
    return posting


# ==================== Сбор ====================


async def test_collect_upserts_closes_missing_and_keeps_failed_sources(session, sources):
    acme, beta = sources
    first = await run_collect(
        session,
        sources,
        [
            (
                "ok",
                None,
                [
                    job(
                        "acme", "Senior Python Backend Engineer", "https://jobs.ashbyhq.com/acme/1"
                    ),
                    job("acme", "Staff Python Engineer", "https://jobs.ashbyhq.com/acme/2"),
                    job("acme", "Senior Frontend Engineer", "https://jobs.ashbyhq.com/acme/3"),
                ],
            ),
            (
                "ok",
                None,
                [
                    job(
                        "beta",
                        "Python Backend Developer",
                        "https://boards.greenhouse.io/beta/1",
                        source="greenhouse",
                    )
                ],
            ),
        ],
    )
    # фронтенд отсеян фильтром VacPar
    assert first == {"new": 3, "updated": 0, "closed": 0, "auto_disabled": []}
    stored = (await session.scalars(select(JobPosting).order_by(JobPosting.title))).all()
    assert {p.company for p in stored} == {"ACME AI", "Beta"}  # slug заменён названием компании
    assert all("Python" in p.skills and "PostgreSQL" in p.skills for p in stored)
    assert all(p.regions == ["eu"] for p in stored)

    # Второй сбор: у acme пропала одна вакансия, beta ответила ошибкой
    second = await run_collect(
        session,
        sources,
        [
            (
                "ok",
                None,
                [job("acme", "Senior Python Backend Engineer", "https://jobs.ashbyhq.com/acme/1")],
            ),
            ("error", "HTTP 403: доступ запрещён", []),
        ],
    )
    assert second == {"new": 0, "updated": 1, "closed": 1, "auto_disabled": []}
    await session.refresh(acme)
    await session.refresh(beta)
    assert (acme.last_status, acme.jobs_count) == ("ok", 1)
    # При ошибке источника его вакансии остаются открытыми
    assert (beta.last_status, beta.last_error, beta.jobs_count) == (
        "error",
        "HTTP 403: доступ запрещён",
        1,
    )
    open_titles = set(
        await session.scalars(select(JobPosting.title).where(JobPosting.closed_at.is_(None)))
    )
    assert open_titles == {"Senior Python Backend Engineer", "Python Backend Developer"}

    # Закрытая вакансия снова появилась — открывается, first_seen не меняется
    reopened = await run_collect(
        session,
        sources,
        [
            ("ok", None, [job("acme", "Staff Python Engineer", "https://jobs.ashbyhq.com/acme/2")]),
            ("ok", None, []),
        ],
    )
    assert reopened["closed"] == 2


async def test_collect_classifies_source_errors():
    class Future:
        def __init__(self, value=None, exc=None):
            self.value, self.exc = value, exc

        def result(self):
            if self.exc:
                raise self.exc
            return self.value

    assert collect._classify("ashby", "x", Future(([], None, [], None)))[0] == "error"
    assert collect._classify("regional", "x", Future(([], None, [], None)))[0] == "empty"
    state, error, moved, _ = collect._classify(
        "ashby", "x", Future(([object()], ("lever", "x"), [], None))
    )
    assert (state, error, moved) == ("ok", None, "lever:x")
    state, error, *_ = collect._classify("ashby", "x", Future(exc=TimeoutError("read timed out")))
    assert state == "error" and "TimeoutError" in error


async def test_worker_runs_queue_and_schedule(session, sources, engine, monkeypatch):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    calls = []

    def fake_fetch(pairs, workers, on_result=None):
        calls.append(sorted(p[2] for p in pairs))
        return [
            collect.SourceResult(
                pairs[0][0],
                "ashby",
                "acme",
                "ok",
                None,
                None,
                [job("acme", "Senior Python Engineer", "https://jobs.ashbyhq.com/acme/9")],
            )
        ]

    monkeypatch.setattr(collect, "fetch_sources", fake_fetch)
    # Ручной запуск по одному источнику, повторный запрос возвращает тот же запуск
    run = await runs.enqueue(session, "manual", source_ids=[sources[0].id])
    again = await runs.enqueue(session, "manual", source_ids=[sources[0].id])
    assert run.id == again.id
    # Пока в очереди есть запуск, плановый не ставится
    assert await runs.ensure_scheduled(session, timedelta(hours=12)) is None
    claimed = await runs.claim_next(session)
    assert claimed.id == run.id and claimed.status == "running"
    assert await runs.claim_next(session) is None  # один сбор одновременно
    await session.commit()

    factory = async_sessionmaker(engine, expire_on_commit=False)
    await runs.execute(factory, run.id, workers=2)
    await session.refresh(claimed)
    assert claimed.status == "succeeded" and claimed.stats["new"] == 1
    assert calls == [["acme"]]

    scheduled = await runs.ensure_scheduled(session, timedelta(hours=12))
    assert (
        scheduled is not None and scheduled.trigger == "schedule" and scheduled.source_ids is None
    )
    await session.commit()
    assert await runs.ensure_scheduled(session, timedelta(hours=12)) is None


async def test_manual_full_run_postpones_schedule(session, sources):
    # «Собрать всё» из админки сдвигает плановый сбор: второй полный подряд не нужен
    manual = await runs.enqueue(session, "manual")
    manual.status = "succeeded"
    await session.flush()
    assert await runs.ensure_scheduled(session, timedelta(hours=12)) is None
    # Сбор по одному источнику расписание не сдвигает
    manual.created_at = manual.created_at - timedelta(hours=13)
    single = await runs.enqueue(session, "manual", source_ids=[sources[0].id])
    single.status = "succeeded"
    await session.flush()
    scheduled = await runs.ensure_scheduled(session, timedelta(hours=12))
    assert scheduled is not None and scheduled.trigger == "schedule"


async def test_failed_collection_is_recorded(session, sources, engine, monkeypatch):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    def boom(pairs, workers, on_result=None):
        raise RuntimeError("network down")

    monkeypatch.setattr(collect, "fetch_sources", boom)
    run = await runs.enqueue(session, "manual")
    await runs.claim_next(session)
    await session.commit()
    await runs.execute(async_sessionmaker(engine, expire_on_commit=False), run.id, workers=1)
    await session.refresh(run)
    assert run.status == "failed" and "network down" in run.error and run.finished_at


async def test_stale_running_runs_are_failed(session):
    run = JobCollectionRun(
        trigger="schedule",
        status="running",
        stats={},
        started_at=datetime.now(UTC) - timedelta(hours=5),
    )
    session.add(run)
    await session.commit()
    assert await runs.fail_stale(session, timedelta(minutes=120)) == 1
    await session.commit()
    await session.refresh(run)
    assert run.status == "failed"


async def test_sync_sources_is_idempotent_and_keeps_admin_changes(session):
    added = await sync_sources(session)
    await session.commit()
    assert added == len(seed_sources()) > 300
    openai = await session.scalar(select(JobSource).where(JobSource.slug == "openai"))
    openai.enabled = False
    await session.commit()
    assert await sync_sources(session) == 0
    await session.refresh(openai)
    assert openai.enabled is False
    manual = await session.scalar(
        select(func.count())
        .select_from(JobSource)
        .where(JobSource.platform == "manual", JobSource.enabled.is_(True))
    )
    assert manual == 0  # у компаний без площадки нет автосбора


def test_skills_match():
    skills = find_skills("Senior Python engineer: FastAPI, Postgres, Kubernetes")
    assert skills == ["Python", "FastAPI", "PostgreSQL", "Kubernetes"]
    m = match(skills, ["Python", "PostgreSQL", "Django"])
    assert (m.percent, m.matched, m.missing) == (
        50,
        ["Python", "PostgreSQL"],
        ["FastAPI", "Kubernetes"],
    )
    assert match([], ["Python"]).percent is None


# ==================== Доступ ====================


async def test_section_hidden_from_users_in_admin_mode(session, user_client, admin_client):
    for path in ("/jobs", "/jobs/meta", "/jobs/resumes", "/jobs/applications", "/jobs/queue"):
        assert (await user_client.get(f"{API}{path}")).status_code == 404, path
        assert (await admin_client.get(f"{API}{path}")).status_code == 200, path


async def test_paid_mode_requires_subscription(session, user_client):
    session.add(FeatureAccess(id=1, jobs_mode="paid"))
    await session.commit()
    assert (await user_client.get(f"{API}/jobs")).status_code == 402


# ==================== Лента ====================


async def test_feed_filters_sorting_and_match(session, sources, admin_client):
    acme, beta = sources
    await make_posting(session, acme, title="Senior Python Backend Engineer", score=70)
    await make_posting(
        session,
        beta,
        company="Beta",
        title="ML Engineer",
        description="LLM RAG Kafka",
        regions=["us", "remote"],
        remote=True,
        score=40,
        visa="yes",
        compensation=[{"text": "$150k–$200k", "currency": "USD", "min": 150000, "max": 200000}],
        has_salary=True,
    )
    await make_posting(session, acme, title="Old Python role", closed_at=datetime.now(UTC))

    r = await admin_client.get(f"{API}/jobs")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 2  # закрытая не показывается
    assert [i["title"] for i in body["items"]] == ["Senior Python Backend Engineer", "ML Engineer"]
    assert body["items"][0]["match"] is None  # резюме ещё нет

    async def titles(**params):
        res = await admin_client.get(f"{API}/jobs", params=params)
        assert res.status_code == 200, res.text
        return [i["title"] for i in res.json()["items"]]

    assert await titles(regions=["us"]) == ["ML Engineer"]
    assert await titles(workplace=["remote"]) == ["ML Engineer"]
    assert await titles(mobility=True) == ["ML Engineer"]
    assert await titles(with_salary=True) == ["ML Engineer"]
    assert await titles(q="backend") == ["Senior Python Backend Engineer"]
    assert await titles(companies=["Beta"]) == ["ML Engineer"]
    assert await titles(min_score=50) == ["Senior Python Backend Engineer"]

    # Резюме про LLM: сортировка по совпадению ставит ML-вакансию первой
    r = await admin_client.post(
        f"{API}/jobs/resumes", json={"title": "AI", "text": "LLM, RAG, Kafka"}
    )
    assert r.status_code == 201, r.text
    items = (await admin_client.get(f"{API}/jobs", params={"sort": "match"})).json()["items"]
    assert [i["title"] for i in items] == ["ML Engineer", "Senior Python Backend Engineer"]
    assert items[0]["match"]["percent"] == 100
    assert items[1]["match"]["missing"][:2] == ["Python", "FastAPI"]
    assert await titles(min_match=80) == ["ML Engineer"]

    # Выключенный источник пропадает из ленты
    beta.enabled = False
    await session.commit()
    assert await titles() == ["Senior Python Backend Engineer"]

    meta = (await admin_client.get(f"{API}/jobs/meta")).json()
    assert meta["total_open"] == 1 and meta["has_resume"] is True
    assert meta["companies"] == [{"company": "ACME AI", "count": 1}]


async def test_hide_and_detail(session, sources, admin_client):
    posting = await make_posting(
        session,
        sources[0],
        mobility={
            "visa": "yes",
            "evidence": [{"axis": "visa", "text": "We sponsor visas", "url": "https://x"}],
            "russia_assessment": {"text": "Есть сигнал поддержки"},
        },
        visa="yes",
    )
    await admin_client.post(
        f"{API}/jobs/resumes", json={"title": "Основное", "text": "Python Django"}
    )
    await admin_client.post(
        f"{API}/jobs/resumes", json={"title": "AI", "text": "Python FastAPI Kafka"}
    )

    detail = (await admin_client.get(f"{API}/jobs/postings/{posting.id}")).json()
    assert detail["source_company"] == "ACME AI"
    assert detail["mobility"]["visa"] == "yes"
    assert detail["mobility"]["evidence"][0]["text"] == "We sponsor visas"
    assert detail["mobility"]["russia_note"] == "Есть сигнал поддержки"
    by_title = {r["title"]: r for r in detail["resumes"]}
    assert by_title["Основное"]["is_primary"] and by_title["Основное"]["percent"] == 20
    assert by_title["AI"]["percent"] == 60

    assert (await admin_client.post(f"{API}/jobs/postings/{posting.id}/hide")).status_code == 204
    assert (await admin_client.get(f"{API}/jobs")).json()["total"] == 0
    hidden = (await admin_client.get(f"{API}/jobs", params={"show_hidden": True})).json()
    assert hidden["items"][0]["hidden"] is True
    assert (await admin_client.delete(f"{API}/jobs/postings/{posting.id}/hide")).status_code == 204
    assert (await admin_client.get(f"{API}/jobs")).json()["total"] == 1


# ==================== Резюме ====================


async def test_resume_versions_and_primary(admin_client):
    first = (
        await admin_client.post(
            f"{API}/jobs/resumes", json={"title": "Backend", "text": "Python, Postgres"}
        )
    ).json()
    assert first["is_primary"] is True and first["skills"] == ["Python", "PostgreSQL"]
    second = (
        await admin_client.post(f"{API}/jobs/resumes", json={"title": "AI", "text": "LLM"})
    ).json()
    assert second["is_primary"] is False

    r = await admin_client.patch(
        f"{API}/jobs/resumes/{second['id']}", json={"is_primary": True, "text": "LLM RAG"}
    )
    assert r.json()["is_primary"] is True and r.json()["skills"] == ["LLM", "RAG"]
    listed = (await admin_client.get(f"{API}/jobs/resumes")).json()
    assert [x["title"] for x in listed] == ["AI", "Backend"]
    assert [x["is_primary"] for x in listed] == [True, False]

    # Удалили основную — основной стала оставшаяся
    assert (await admin_client.delete(f"{API}/jobs/resumes/{second['id']}")).status_code == 204
    listed = (await admin_client.get(f"{API}/jobs/resumes")).json()
    assert [(x["title"], x["is_primary"]) for x in listed] == [("Backend", True)]

    assert (
        await admin_client.post(f"{API}/jobs/resumes", json={"title": " ", "text": "x"})
    ).status_code == 422


async def test_resume_of_another_user_is_not_found(session, admin_client, make_user, app):
    from tests.conftest import _login

    mine = (
        await admin_client.post(f"{API}/jobs/resumes", json={"title": "A", "text": "Python"})
    ).json()
    await make_user(admin=True, email="other-admin@example.com")
    other = await _login(app, "other-admin@example.com")
    try:
        assert (
            await other.patch(f"{API}/jobs/resumes/{mine['id']}", json={"title": "x"})
        ).status_code == 404
        assert (await other.delete(f"{API}/jobs/resumes/{mine['id']}")).status_code == 404
    finally:
        await other.aclose()


# ==================== Трекер и очередь ====================


async def test_tracker_stages_history_and_views(session, sources, admin_client):
    posting = await make_posting(session, sources[0])
    r = await admin_client.post(f"{API}/jobs/applications", json={"posting_id": str(posting.id)})
    assert r.status_code == 201, r.text
    app_id = r.json()["id"]
    assert r.json()["stage"] == "planned" and r.json()["company"] == "ACME AI"
    dup = await admin_client.post(f"{API}/jobs/applications", json={"posting_id": str(posting.id)})
    assert dup.status_code == 409

    r = await admin_client.patch(
        f"{API}/jobs/applications/{app_id}",
        json={"stage": "applied", "next_contact_on": "2026-12-20", "notes": "Написал рекрутеру"},
    )
    body = r.json()
    assert body["stage"] == "applied" and body["applied_on"] is not None
    assert [h["stage"] for h in body["history"]] == ["planned", "applied"]
    assert body["next_contact_on"] == "2026-12-20" and body["notes"] == "Написал рекрутеру"

    # Лента показывает этап
    item = (await admin_client.get(f"{API}/jobs")).json()["items"][0]
    assert item["stage"] == "applied" and item["application_id"] == app_id

    # Вакансия с другого сайта
    r = await admin_client.post(
        f"{API}/jobs/applications",
        json={
            "url": "https://hh.ru/vacancy/1",
            "company": "Яндекс",
            "title": "Python-разработчик",
            "stage": "applied",
        },
    )
    assert r.status_code == 201 and r.json()["posting_id"] is None

    await admin_client.patch(f"{API}/jobs/applications/{app_id}", json={"stage": "rejected"})
    active = (await admin_client.get(f"{API}/jobs/applications")).json()
    closed = (await admin_client.get(f"{API}/jobs/applications", params={"view": "closed"})).json()
    every = (await admin_client.get(f"{API}/jobs/applications", params={"view": "all"})).json()
    assert [a["company"] for a in active] == ["Яндекс"]
    assert [a["stage"] for a in closed] == ["rejected"]
    assert len(every) == 2

    back = await admin_client.patch(f"{API}/jobs/applications/{app_id}", json={"stage": "queued"})
    assert back.status_code == 400
    assert (await admin_client.delete(f"{API}/jobs/applications/{app_id}")).status_code == 204


async def test_queue_fill_limit_and_sent(session, sources, admin_client):
    for i in range(12):
        await make_posting(session, sources[0], title=f"Python Engineer {i:02}", score=90 - i)
    r = await admin_client.post(f"{API}/jobs/queue/fill", json={})
    assert r.status_code == 200, r.text
    queue = r.json()
    assert queue["limit"] == 10 and queue["used_today"] == 10
    assert [i["title"] for i in queue["items"]][:2] == ["Python Engineer 00", "Python Engineer 01"]

    full = await admin_client.post(f"{API}/jobs/queue/fill", json={})
    assert full.status_code == 409
    eleventh = (await admin_client.get(f"{API}/jobs", params={"q": "Engineer 10"})).json()["items"][
        0
    ]
    over = await admin_client.post(
        f"{API}/jobs/applications", json={"posting_id": eleventh["id"], "stage": "queued"}
    )
    assert over.status_code == 409
    # В трекер (не в очередь) лимит не действует
    planned = await admin_client.post(
        f"{API}/jobs/applications", json={"posting_id": eleventh["id"]}
    )
    assert planned.status_code == 201

    # «Я отправил»: из очереди в трекер
    first = queue["items"][0]
    sent = await admin_client.patch(
        f"{API}/jobs/applications/{first['id']}", json={"stage": "applied"}
    )
    assert sent.json()["stage"] == "applied"
    after = (await admin_client.get(f"{API}/jobs/queue")).json()
    assert len(after["items"]) == 9 and after["used_today"] == 10
    tracker = (await admin_client.get(f"{API}/jobs/applications")).json()
    assert {a["stage"] for a in tracker} == {"applied", "planned"}


# ==================== Админка ====================


async def test_admin_sources_runs_and_audit(session, sources, admin_client):
    overview = (await admin_client.get(f"{API}/admin/jobs")).json()
    assert overview["sources_total"] == 2 and overview["sources_enabled"] == 2
    assert "greenhouse" in overview["platforms"] and "manual" in overview["platforms"]

    created = await admin_client.post(
        f"{API}/admin/jobs/sources",
        json={"platform": "lever", "slug": "spotify", "company": "Spotify"},
    )
    assert created.status_code == 201, created.text
    assert created.json()["origin"] == "admin" and created.json()["enabled"] is True
    assert (
        await admin_client.post(
            f"{API}/admin/jobs/sources",
            json={"platform": "lever", "slug": "spotify", "company": "x"},
        )
    ).status_code == 409
    assert (
        await admin_client.post(
            f"{API}/admin/jobs/sources", json={"platform": "myspace", "slug": "x", "company": "x"}
        )
    ).status_code == 400

    source_id = created.json()["id"]
    r = await admin_client.patch(f"{API}/admin/jobs/sources/{source_id}", json={"enabled": False})
    assert r.json()["enabled"] is False
    audit = await session.scalar(
        select(AdminAuditLog)
        .where(AdminAuditLog.entity_id == str(source_id))
        .order_by(AdminAuditLog.created_at.desc())
        .limit(1)
    )
    assert audit is not None and audit.diff == {"enabled": {"from": True, "to": False}}

    listed = (await admin_client.get(f"{API}/admin/jobs/sources", params={"q": "spot"})).json()
    assert [s["slug"] for s in listed] == ["spotify"]
    assert (await admin_client.get(f"{API}/admin/jobs/sources", params={"enabled": False})).json()[
        0
    ]["slug"] == "spotify"

    run = await admin_client.post(f"{API}/admin/jobs/runs", json={"source_ids": [sources[0].id]})
    assert run.status_code == 201 and run.json()["status"] == "queued"
    same = await admin_client.post(f"{API}/admin/jobs/runs", json={"source_ids": [sources[0].id]})
    assert same.json()["id"] == run.json()["id"]
    assert (await admin_client.get(f"{API}/admin/jobs/runs/{run.json()['id']}")).json()[
        "trigger"
    ] == "manual"
    missing = await admin_client.post(f"{API}/admin/jobs/runs", json={"source_ids": [999999]})
    assert missing.status_code == 404


@pytest.mark.parametrize("platform", ["manual"])
async def test_manual_source_cannot_be_enabled(admin_client, platform):
    created = (
        await admin_client.post(
            f"{API}/admin/jobs/sources",
            json={
                "platform": platform,
                "slug": "google",
                "company": "Google",
                "careers_url": "https://careers.google.com",
            },
        )
    ).json()
    assert created["enabled"] is False
    r = await admin_client.patch(
        f"{API}/admin/jobs/sources/{created['id']}", json={"enabled": True}
    )
    assert r.status_code == 400
