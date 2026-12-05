"""Сбор вакансий в админке: ход запуска, зависшие запуски, ошибки источников по типам."""

from datetime import UTC, datetime, timedelta

import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.db.models.jobs import JobCollectionRun, JobPosting, JobSource
from app.services.jobs import admin, collect, errors, runs
from app.services.jobs.vacpar import core

API = "/api/v1"
PY = "Python FastAPI PostgreSQL Kafka Docker"


def job(slug: str, title: str, url: str) -> core.Job:
    return core.Job(
        company=slug, title=title, location="Berlin, Germany", url=url, source="ashby",
        description=PY,
    )  # fmt: skip


@pytest_asyncio.fixture(loop_scope="function")
async def sources(session):
    rows = [
        JobSource(platform="ashby", slug="acme", company="ACME AI", enabled=True, jobs_count=0),
        JobSource(platform="greenhouse", slug="beta", company="Beta", enabled=True, jobs_count=0),
    ]
    session.add_all(rows)
    await session.commit()
    return rows


async def save(session, sources, states, *, auto_disable_after=0):
    results = [
        collect.SourceResult(s.id, s.platform, s.slug, state, error, None, jobs)
        for s, (state, error, jobs) in zip(sources, states, strict=True)
    ]
    written = await collect.save(
        session,
        sources,
        results,
        collect.pick(results),
        datetime.now(UTC),
        auto_disable_after=auto_disable_after,
    )
    await session.commit()
    return written


# ---------------------------------------------------------------- ошибки по типам


def test_error_kinds_from_real_messages():
    cases = {
        "TimeoutError: The read operation timed out": "timeout",
        "GreenhouseUnavailable: Greenhouse временно пропущен после серии сетевых таймаутов": (
            "timeout"
        ),
        "HTTP 403: источник запретил доступ": "forbidden",
        "HTTP 403: доступ запрещён; ошибки проверки: greenhouse:revolut: TimeoutError": (
            "forbidden"
        ),
        "HTTP 404: адрес не найден; автоматический поиск не подтвердил замену": "not_found",
        "HTTP 422: ошибка ответа API": "bad_request",
        "HTTP 429: источник ограничил частоту запросов; повторите позже": "rate_limited",
        "HTTP 502: ошибка ответа API": "server_error",
        "источник вернул 0 вакансий; актуальный адрес не подтверждён": "empty",
        # ошибки проверки других площадок не меняют тип основной ошибки
        "источник вернул 0 вакансий; актуальный адрес не подтверждён; ошибки проверки: "
        "greenhouse:x: TimeoutError: timed out": "empty",
        "URLError: <urlopen error [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed>": (
            "ssl"
        ),
        "URLError: <urlopen error [Errno -2] Name or service not known>": "network",
        "ValueError: ITRelocate: каталог не распознан (/uae/python)": "parser",
        "KeyError: 'jobPostings'": "parser",
        "RuntimeError: что-то странное": "other",
    }
    for message, kind in cases.items():
        assert errors.classify(message) == kind, message
    assert errors.classify(None) is None
    assert all(k.label and k.hint for k in errors.KINDS.values())


def test_run_error_groups_cover_new_and_legacy_stats():
    new = admin.error_groups(
        {
            "error_items": [
                {"source_id": 1, "platform": "lever", "slug": "a", "company": "A",
                 "kind": "timeout", "error": "TimeoutError: timed out"},
                {"source_id": 2, "platform": "lever", "slug": "b", "company": "B",
                 "kind": "timeout", "error": "TimeoutError: timed out"},
                {"source_id": 3, "platform": "smartrecruiters", "slug": "Visa", "company": "Visa",
                 "kind": "forbidden", "error": "HTTP 403: источник запретил доступ"},
            ]
        }
    )  # fmt: skip
    assert [(g.kind, g.count) for g in new] == [("timeout", 2), ("forbidden", 1)]
    assert new[0].label == errors.KINDS["timeout"].label and new[0].items[0].company == "A"

    # Запуски до этой версии хранили строки «platform:slug — текст»
    legacy = admin.error_groups(
        {"errors": ["workday:walmart — HTTP 422: ошибка ответа API", "непонятная строка"]}
    )
    assert {(g.kind, g.items[0].slug) for g in legacy} == {
        ("bad_request", "walmart"),
        ("other", "?"),
    }


# ---------------------------------------------------------------- ошибки подряд


async def test_fail_streak_and_auto_disable_keep_postings(session, sources):
    acme, beta = sources
    ok = ("ok", None, [job("beta", "Senior Python Engineer", "https://jobs.example/beta/1")])
    await save(session, sources, [("ok", None, []), ok])
    forbidden = ("error", "HTTP 403: источник запретил доступ", [])
    timeout = ("error", "TimeoutError: The read operation timed out", [])

    # Таймауты считаются в серии, но источник не выключают: это обычно проходит само
    for _ in range(3):
        await save(session, sources, [timeout, timeout], auto_disable_after=3)
    await session.refresh(acme)
    assert (acme.fail_streak, acme.enabled, acme.auto_disabled_at) == (3, True, None)

    # Ответ сбрасывает серию
    await save(session, sources, [("ok", None, []), ok], auto_disable_after=3)
    await session.refresh(acme)
    assert acme.fail_streak == 0 and acme.last_ok_at is not None

    # 403 три раза подряд — выключаем, вакансии остаются открытыми
    written = None
    for _ in range(3):
        written = await save(session, sources, [forbidden, forbidden], auto_disable_after=3)
    assert set(written["auto_disabled"]) == {acme.id, beta.id}
    await session.refresh(beta)
    assert beta.enabled is False and beta.auto_disabled_at is not None and beta.fail_streak == 3
    still_open = await session.scalar(
        select(JobPosting).where(JobPosting.source_id == beta.id, JobPosting.closed_at.is_(None))
    )
    assert still_open is not None and beta.jobs_count == 1

    # 0 — автовыключение отключено
    acme.enabled, acme.auto_disabled_at, acme.fail_streak = True, None, 0
    await session.commit()
    for _ in range(5):
        await save(session, [acme], [forbidden], auto_disable_after=0)
    await session.refresh(acme)
    assert acme.enabled is True and acme.fail_streak == 5


# ---------------------------------------------------------------- ход сбора


async def test_progress_is_written_while_running(session, engine):
    run = JobCollectionRun(
        trigger="manual", status="running", stats={}, started_at=datetime.now(UTC)
    )
    session.add(run)
    await session.commit()
    progress = runs.Progress(total=3)
    progress.add(collect.SourceResult(1, "ashby", "a", "ok"))
    progress.add(collect.SourceResult(2, "lever", "b", "error", "TimeoutError: timed out"))
    factory = async_sessionmaker(engine, expire_on_commit=False)
    await runs.write_progress(factory, run.id, progress)
    await session.refresh(run)
    snap = run.stats["progress"]
    assert (snap["total"], snap["done"], snap["ok"], snap["failed"]) == (3, 2, 1, 1)
    assert snap["last"] == "lever:b" and snap["phase"] == "fetching"
    assert runs.heartbeat_at(run) > datetime.now(UTC) - timedelta(minutes=1)

    out = admin.run_out(run)
    assert out.progress.done == 2 and out.stalled is None and out.heartbeat_at is not None

    # Завершённый запуск отметки хода больше не принимает
    run.status = "succeeded"
    await session.commit()
    progress.add(collect.SourceResult(3, "ashby", "c", "ok"))
    await runs.write_progress(factory, run.id, progress)
    await session.refresh(run)
    assert run.stats["progress"]["done"] == 2


async def test_execute_reports_each_source_and_final_stats(session, sources, engine, monkeypatch):
    seen = []

    def fake_fetch(pairs, workers, on_result=None):
        results = []
        for source_id, platform, slug in pairs:
            r = collect.SourceResult(source_id, platform, slug, "error", "HTTP 403: запрещено")
            results.append(r)
            on_result(r)
            seen.append(slug)
        return results

    monkeypatch.setattr(collect, "fetch_sources", fake_fetch)
    run = await runs.enqueue(session, "manual")
    await runs.claim_next(session)
    await session.commit()
    factory = async_sessionmaker(engine, expire_on_commit=False)
    await runs.execute(factory, run.id, workers=2, timeout=timedelta(minutes=5))
    await session.refresh(run)
    assert run.status == "succeeded" and sorted(seen) == ["acme", "beta"]
    assert run.stats["failed"] == 2 and run.stats["error_kinds"] == {"forbidden": 2}
    assert {i["company"] for i in run.stats["error_items"]} == {"ACME AI", "Beta"}
    groups = admin.run_out(run).error_groups
    assert [(g.kind, g.count) for g in groups] == [("forbidden", 2)]


async def test_execute_times_out(session, sources, engine, monkeypatch):
    import time

    def slow(pairs, workers, on_result=None):
        time.sleep(1.5)
        return []

    monkeypatch.setattr(collect, "fetch_sources", slow)
    run = await runs.enqueue(session, "manual")
    await runs.claim_next(session)
    await session.commit()
    factory = async_sessionmaker(engine, expire_on_commit=False)
    await runs.execute(factory, run.id, workers=1, timeout=timedelta(seconds=0.2))
    await session.refresh(run)
    assert run.status == "failed" and "дольше" in run.error and run.finished_at


# ---------------------------------------------------------------- зависшие запуски


async def test_stale_by_heartbeat_and_by_total_time(session):
    now = datetime.now(UTC)
    silent = JobCollectionRun(
        trigger="schedule",
        status="running",
        started_at=now - timedelta(minutes=30),
        stats={"heartbeat_at": (now - timedelta(minutes=15)).isoformat()},
    )
    alive = JobCollectionRun(
        trigger="manual",
        status="running",
        started_at=now - timedelta(minutes=30),
        stats={"heartbeat_at": (now - timedelta(seconds=10)).isoformat()},
    )
    session.add_all([silent, alive])
    await session.commit()
    timeout, heartbeat = timedelta(minutes=120), timedelta(minutes=10)
    assert "не отмечался 15 мин" in runs.stale_reason(silent, timeout, heartbeat)
    assert runs.stale_reason(alive, timeout, heartbeat) is None
    assert await runs.fail_stale(session, timeout, heartbeat) == 1
    await session.commit()
    await session.refresh(silent)
    await session.refresh(alive)
    assert silent.status == "failed" and "jobs-worker" in silent.error
    assert alive.status == "running"
    # Отмечается, но идёт дольше общего лимита
    assert "дольше 20 мин" in runs.stale_reason(alive, timedelta(minutes=20), heartbeat)


async def test_worker_start_fails_orphans_and_requeues_once(session, sources):
    orphan = JobCollectionRun(
        trigger="manual",
        status="running",
        started_at=datetime.now(UTC) - timedelta(minutes=2),
        source_ids=[sources[0].id],
        stats={"progress": {"done": 10, "total": 267}},
    )
    session.add(orphan)
    await session.commit()
    assert await runs.recover_orphans(session) == 1
    await session.commit()
    await session.refresh(orphan)
    assert orphan.status == "failed" and "перезапустился" in orphan.error
    retry = await session.scalar(
        select(JobCollectionRun).where(JobCollectionRun.status == "queued")
    )
    assert retry.source_ids == [sources[0].id] and retry.stats["retry_of"] == str(orphan.id)

    # Повтор тоже прервали — второй раз не повторяем
    retry.status, retry.started_at = "running", datetime.now(UTC)
    await session.commit()
    assert await runs.recover_orphans(session) == 1
    await session.commit()
    queued = await session.scalars(
        select(JobCollectionRun).where(JobCollectionRun.status == "queued")
    )
    assert queued.all() == []


# ---------------------------------------------------------------- API админки


async def test_admin_overview_shows_progress_errors_and_last_success(
    session, sources, admin_client
):
    acme, beta = sources
    acme.last_status, acme.last_error, acme.fail_streak = "error", "HTTP 403: запрещено", 4
    beta.last_status, beta.last_error = "error", "TimeoutError: timed out"
    now = datetime.now(UTC)
    done = JobCollectionRun(
        trigger="schedule",
        status="succeeded",
        stats={"selected": 1795, "fetched": 23559, "new": 1795, "closed": 0,
               "errors": ["greenhouse:beta — TimeoutError: timed out"]},
        started_at=now - timedelta(hours=2),
        finished_at=now - timedelta(hours=2) + timedelta(seconds=643),
    )  # fmt: skip
    running = JobCollectionRun(
        trigger="manual",
        status="running",
        started_at=now - timedelta(minutes=40),
        stats={
            "progress": {"total": 267, "done": 120, "ok": 100, "empty": 5, "failed": 15},
            "heartbeat_at": (now - timedelta(minutes=25)).isoformat(),
        },
    )
    session.add_all([done, running])
    await session.commit()

    o = (await admin_client.get(f"{API}/admin/jobs")).json()
    assert o["active_run"]["id"] == str(running.id)
    assert o["active_run"]["progress"]["done"] == 120
    assert "не отмечался" in o["active_run"]["stalled"]
    assert o["last_success"]["stats"]["fetched"] == 23559
    kinds = {k["kind"]: k for k in o["error_kinds"]}
    assert kinds["forbidden"]["count"] == 1 and kinds["timeout"]["count"] == 1
    assert kinds["forbidden"]["side"] == "site" and kinds["forbidden"]["label"]
    old = next(r for r in o["runs"] if r["id"] == str(done.id))
    assert old["error_groups"][0]["kind"] == "timeout"

    listed = await admin_client.get(f"{API}/admin/jobs/sources", params={"kind": "forbidden"})
    assert [s["slug"] for s in listed.json()] == ["acme"]
    row = listed.json()[0]
    assert row["error_kind"] == "forbidden" and row["fail_streak"] == 4

    # «Собрать всё» при зависшем запуске: зависший помечается ошибкой, новый встаёт в очередь
    r = await admin_client.post(f"{API}/admin/jobs/runs", json={})
    assert r.status_code == 201 and r.json()["status"] == "queued"
    await session.refresh(running)
    assert running.status == "failed"


async def test_admin_move_and_reenable_reset_source_health(session, sources, admin_client):
    acme = sources[0]
    acme.last_status, acme.last_error, acme.moved_to = "error", "HTTP 404: нет", "lever:acme"
    acme.fail_streak, acme.enabled, acme.auto_disabled_at = 6, False, datetime.now(UTC)
    await session.commit()

    r = await admin_client.patch(f"{API}/admin/jobs/sources/{acme.id}", json={"enabled": True})
    body = r.json()
    assert body["enabled"] is True and body["fail_streak"] == 0
    assert body["auto_disabled_at"] is None and body["last_status"] == "error"

    # Перенос на площадку из подсказки: прежняя ошибка к новому адресу не относится
    r = await admin_client.patch(
        f"{API}/admin/jobs/sources/{acme.id}", json={"platform": "lever", "slug": "acme"}
    )
    body = r.json()
    assert (body["platform"], body["slug"]) == ("lever", "acme")
    assert body["last_status"] is None and body["moved_to"] is None and body["error_kind"] is None


# ---------------------------------------------------------------- исправления сборщика


def test_workday_pauses_after_cloudflare_429(monkeypatch):
    import io
    import urllib.error
    import urllib.request

    import pytest

    calls = []

    def limited(request, timeout=None, context=None):
        calls.append(request.full_url)
        raise urllib.error.HTTPError(request.full_url, 429, "Too Many", {}, io.BytesIO(b""))

    monkeypatch.setattr(urllib.request, "urlopen", limited)
    monkeypatch.setattr(core, "WORKDAY_BACKOFF", core.WorkdayBackoff())
    request = urllib.request.Request("https://x.wd1.myworkdayjobs.com/wday/cxs/x/Ext/jobs", b"{}")
    with pytest.raises(core.WorkdayUnavailable) as first:
        core.read_workday(request, 10)
    # Следующие борды Workday в этом сборе не запрашиваются вовсе
    with pytest.raises(core.WorkdayUnavailable):
        core.read_workday(request, 10)
    assert len(calls) == 1
    assert errors.classify(f"WorkdayUnavailable: {first.value}") == "rate_limited"


def test_workday_without_matching_titles_is_empty_not_error(monkeypatch):
    monkeypatch.setitem(core.FETCHERS, "workday", lambda slug: [])
    jobs, found, probe_errors, status = core.fetch_company("workday", "autodesk")
    assert (jobs, found, status) == ([], None, None)

    class Done:
        def result(self):
            return jobs, found, probe_errors, status

    assert collect._classify("workday", "autodesk", Done())[0] == "empty"


def test_itrelocate_empty_listing_is_not_a_parser_error():
    from app.services.jobs.vacpar import itrelocate

    page = (
        "<div>Работа для Python-разработчика в ОАЭ: 0 вакансий</div>"
        "<p>По этим фильтрам вакансий нет</p>"
    )
    assert itrelocate.is_empty_listing(page)
    assert itrelocate.is_empty_listing('"@type":"ItemList","itemListElement": []')
    assert not itrelocate.is_empty_listing("<html>совсем другая вёрстка</html>")
