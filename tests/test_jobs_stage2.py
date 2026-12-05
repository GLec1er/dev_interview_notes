"""Вакансии, этап 2: подготовка отклика, письмо с ИИ, подборки, поиски, автоочередь, воронка."""

import io
import json
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from pypdf import PdfWriter
from sqlalchemy import select

from app.core.configs import settings
from app.core.configs.ai import AISettings
from app.db.models.ai_review import AIReview
from app.db.models.jobs import JobApplication, JobPosting, JobPreference
from app.routers.ai_review import get_ai_client
from app.services.jobs import analysis, prep, searches
from app.services.jobs.sources import backfill_signals
from tests.factories import make_category, make_company, make_question
from tests.test_jobs import make_posting

API = "/api/v1"

DESC = """About the role
We are hiring a backend engineer.
Requirements:
- 5+ years of experience with Python
- Strong experience with PostgreSQL and SQL query optimization
- Experience with Kafka or RabbitMQ
- Kubernetes in production
Send your resume to jobs@acme.example
We sponsor visas and offer relocation support to Berlin.
"""
RESUME = """Jane Doe
Skills: Docker, Python, PostgreSQL
Experience
Backend Engineer, Foo (2019-2024)
- Built FastAPI services on Python and PostgreSQL, optimized slow SQL queries
- Maintained Kafka consumers for billing events
"""
MOBILITY = {
    "visa": "yes",
    "relocation": "yes",
    "evidence": [
        {"axis": "visa", "text": "We sponsor visas"},
        {"axis": "relocation", "text": "relocation support to Berlin"},
    ],
}


def posting(**kw) -> JobPosting:
    defaults = dict(
        company="Stripe",
        title="Senior Backend Engineer",
        location="Berlin, Germany",
        description=DESC,
        regions=["eu"],
        workplace="onsite",
        remote=False,
        mobility=MOBILITY,
        compensation=[{"kind": "salary", "currency": "EUR", "min": 90000}],
        matched=["Python"],
        skills=["Python", "PostgreSQL", "Kafka", "Kubernetes"],
        role_group="backend",
    )
    return JobPosting(**(defaults | kw))


# ==================== Разбор (без базы) ====================


def test_requirements_against_resume():
    fit = analysis.fit_for(DESC, RESUME)
    kinds = {d.requirement: d.kind for d in fit.details}
    assert kinds == {
        "5+ years of experience with Python": "partial",  # навык есть, стаж не указан
        "Strong experience with PostgreSQL and SQL query optimization": "found",
        "Experience with Kafka or RabbitMQ": "found",
        "Kubernetes in production": "missing",
    }
    verdict = analysis.resume_readiness(posting(), "v1", RESUME, fit)
    assert verdict.tone == "partial" and "2 подтверждено" in verdict.note
    first = analysis.advice(fit)[0]
    assert first.requirement == "Kubernetes in production" and "Kubernetes" in first.action


def test_hiring_scope_letter_and_email():
    job = posting()
    hiring = analysis.hiring_readiness(job)
    assert hiring.tone == "partial" and "виз" in hiring.label
    assert analysis.countries(job) == ["Германия"]
    fit = analysis.fit_for(DESC, RESUME)
    proof = analysis.resume_proof(job, fit, RESUME)
    subject, body = analysis.template_letter(job.company, job.title, proof)
    assert subject == "Application for Senior Backend Engineer"
    assert body.startswith("Hi Stripe hiring team") and "• Built FastAPI services" in body
    assert analysis.application_email(DESC) == "jobs@acme.example"
    # адрес для спецусловий — не адрес отклика
    assert (
        analysis.application_email("For disability accommodation email your resume to a@b.com")
        is None
    )


def test_tailor_only_reorders_and_highlights():
    fit = analysis.fit_for(DESC, RESUME)
    edits = analysis.tailor_edits(fit, RESUME)
    assert edits[0].after == "Skills: Python, PostgreSQL, Docker"
    tailored = analysis.apply_edits(RESUME, edits)
    assert "Relevant experience\n• Built FastAPI services" in tailored
    # исходные строки на месте, новых фактов нет
    for line in RESUME.strip().splitlines()[2:]:
        assert line in tailored


def test_collection_signals():
    assert analysis.collection_signals(posting()) == {
        "move_axes": ["visa", "relocation"],
        "fx_currencies": [],  # офис, не удалёнка
        "countries": ["DE"],
    }
    remote = posting(workplace="remote", mobility={})
    assert analysis.collection_signals(remote) == {
        "move_axes": [],
        "fx_currencies": ["EUR"],
        "countries": ["DE"],
    }
    rub = posting(workplace="remote", compensation=[{"kind": "salary", "currency": "RUB"}])
    assert analysis.fx_currencies(rub) == []


def test_interview_plan_and_links():
    plan = prep.plan(posting(company="OpenAI"), None, "Built APIs", ["Kubernetes in production"])
    assert plan.track == "Python Backend и API"
    assert plan.published is not None and plan.published.stages
    assert plan.steps[2].title == "System design"  # senior
    assert "Опора в резюме: «Built APIs»" in plan.steps[0].check
    assert "Kubernetes" in [t.topic for t in plan.topics]
    stripe = prep.links("Stripe")
    assert stripe.levels_embed is True and "company=Stripe" in stripe.levels_url
    unknown = prep.links("Tiny Startup Ltd")
    assert unknown.levels_embed is False and "google.com/search" in unknown.levels_url


# ==================== Подготовка через API ====================


async def add_resume(client, title, text, primary=False):
    r = await client.post(
        f"{API}/jobs/resumes", json={"title": title, "text": text, "is_primary": primary}
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_prepare_picks_best_resume_and_links_interviewbox(session, admin_client):
    job = await make_posting(session, description=DESC, company="Stripe", mobility=MOBILITY)
    weak = await add_resume(admin_client, "Общее", "Jane Doe\nSkills: Excel\nПродажи", True)
    strong = await add_resume(admin_client, "Бэкенд", RESUME)
    company = await make_company(session, "Stripe, Inc.")
    cat = await make_category(session, "SQL")
    await make_question(session, cat, companies=[company])
    await make_question(session, cat, companies=[company], published=False)

    r = await admin_client.get(f"{API}/jobs/postings/{job.id}/prepare")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["resume"]["id"] == strong["id"] == body["best_resume_id"]
    assert [x["kind"] for x in body["requirements"]] == ["partial", "found", "found", "missing"]
    assert body["hiring"]["tone"] == "partial"
    assert body["email"] == "jobs@acme.example"
    assert body["letter_saved"] is False and "Stripe hiring team" in body["letter"]["body"]
    assert body["tailor"] and body["plan"]["topics"]
    assert body["plan"]["company"] == {
        "id": str(company.id),
        "name": "Stripe, Inc.",
        "questions": 1,
    }
    assert body["ai"]["enabled"] is False and body["ai"]["daily_limit"] == 10

    # явный выбор версии
    r = await admin_client.get(f"{API}/jobs/postings/{job.id}/prepare?resume_id={weak['id']}")
    assert r.json()["resume"]["title"] == "Общее" and r.json()["best_resume_id"] == strong["id"]

    # сохранённое в отклик письмо приходит вместо шаблона
    app = await admin_client.post(f"{API}/jobs/applications", json={"posting_id": str(job.id)})
    r = await admin_client.patch(
        f"{API}/jobs/applications/{app.json()['id']}",
        json={"letter_subject": "Hello", "letter": "My letter"},
    )
    assert r.json()["letter"] == "My letter"
    r = await admin_client.get(f"{API}/jobs/postings/{job.id}/prepare")
    assert r.json()["letter"] == {"subject": "Hello", "body": "My letter"}
    assert r.json()["letter_saved"] is True


async def test_prepare_without_resume(session, admin_client):
    job = await make_posting(session, description=DESC)
    body = (await admin_client.get(f"{API}/jobs/postings/{job.id}/prepare")).json()
    assert body["resume"] is None and body["resume_verdict"]["label"] == "Нет резюме"
    assert {x["kind"] for x in body["requirements"]} == {"missing"}
    assert body["tailor"] == [] and body["proof"] == []


# ==================== Письмо с ИИ ====================


@pytest.fixture
def ai_provider(app, monkeypatch):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY="test-key"))

    class Provider:
        letter = {"subject": "Backend role at Stripe", "body": "Hi Stripe hiring team, " * 3}
        status = 200
        calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        Provider.calls.append(request)
        return httpx.Response(
            Provider.status,
            json={
                "choices": [
                    {
                        "finish_reason": "stop",
                        "message": {"content": json.dumps(Provider.letter)},
                    }
                ],
                "usage": {"prompt_tokens": 800, "completion_tokens": 300},
            },
        )

    async def override():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            yield c

    app.dependency_overrides[get_ai_client] = override
    yield Provider
    app.dependency_overrides.pop(get_ai_client, None)


async def test_letter_ai_logs_usage_and_respects_limit(
    session, admin_client, ai_provider, monkeypatch
):
    job = await make_posting(session, description=DESC, company="Stripe")
    url = f"{API}/jobs/postings/{job.id}/letter-ai"

    r = await admin_client.post(url, json={})
    assert r.status_code == 503  # без резюме письмо не строится

    await add_resume(admin_client, "Бэкенд", RESUME)
    r = await admin_client.post(url, json={"notes": "Короче и по делу"})
    assert r.status_code == 200, r.text
    assert r.json()["subject"] == "Backend role at Stripe"
    assert r.json()["used_today"] == 1 and r.json()["daily_limit"] == 10

    (req,) = ai_provider.calls
    sent = json.loads(req.content)
    assert sent["response_format"]["json_schema"]["name"] == "cover_letter"
    data = json.loads(sent["messages"][1]["content"])
    assert data["candidate_notes"] == "Короче и по делу"
    assert "Kafka consumers" in data["resume"]
    assert "Kubernetes in production" in data["job"]["requirements"]

    (row,) = (await session.scalars(select(AIReview))).all()
    assert row.kind == "job_letter" and row.status == "completed" and row.question_id is None
    assert row.prompt_tokens == 800

    # провайдер упал: строка помечена failed, лимит потрачен
    ai_provider.status = 500
    r = await admin_client.post(url, json={})
    assert r.status_code == 502
    assert {r.status for r in (await session.scalars(select(AIReview))).all()} == {
        "completed",
        "failed",
    }

    # дневной лимит писем (по умолчанию 10; здесь 2 уже потрачено)
    monkeypatch.setattr("app.services.jobs.prepare.AI_LIMIT_DEFAULT", 2)
    ai_provider.status = 200
    r = await admin_client.post(url, json={})
    assert r.status_code == 429 and "Лимит писем" in r.json()["detail"]
    status = (await admin_client.get(f"{API}/me/ai-review/status")).json()
    assert status["used_today"] == 0  # письма не тратят лимит проверок ответов


async def test_letter_ai_disabled_without_key(session, admin_client):
    job = await make_posting(session, description=DESC)
    await add_resume(admin_client, "Бэкенд", RESUME)
    r = await admin_client.post(f"{API}/jobs/postings/{job.id}/letter-ai", json={})
    assert r.status_code == 503


# ==================== Подборки ленты ====================


async def test_feed_views_move_and_fx(session, admin_client):
    await make_posting(session, title="Move visa", move_axes=["visa"], fx_currencies=[])
    await make_posting(
        session, title="Move both", move_axes=["visa", "relocation"], fx_currencies=[]
    )
    await make_posting(session, title="FX eur", move_axes=[], fx_currencies=["EUR"])
    await make_posting(session, title="FX usd", move_axes=[], fx_currencies=["EUR", "USD"])
    await make_posting(session, title="Plain", move_axes=[], fx_currencies=[])

    async def titles(query):
        r = await admin_client.get(f"{API}/jobs?{query}")
        assert r.status_code == 200, r.text
        return sorted(i["title"] for i in r.json()["items"])

    assert await titles("view=move") == ["Move both", "Move visa"]
    assert await titles("view=move&move_axis=relocation") == ["Move both"]
    assert await titles("view=fx") == ["FX eur", "FX usd"]
    assert await titles("view=fx&currency=USD") == ["FX usd"]
    assert len(await titles("view=all")) == 5
    assert (await admin_client.get(f"{API}/jobs?view=fx&currency=usd")).status_code == 422

    meta = (await admin_client.get(f"{API}/jobs/meta")).json()
    assert meta["currencies"] == [
        {"currency": "EUR", "count": 2},
        {"currency": "USD", "count": 1},
    ]


async def test_backfill_signals_fills_old_postings(session):
    old = await make_posting(
        session,
        mobility=MOBILITY,
        workplace="remote",
        compensation=[{"kind": "salary", "currency": "USD"}],
    )
    assert old.move_axes is None
    assert await backfill_signals(session) == 1
    await session.commit()
    await session.refresh(old)
    assert old.move_axes == ["visa", "relocation"] and old.fx_currencies == ["USD"]
    assert old.countries == ["DE"]
    assert await backfill_signals(session) == 0


# ==================== Сохранённые поиски и автоочередь ====================


async def test_saved_searches_crud(admin_client, user_client):
    url = f"{API}/jobs/searches"
    filters = {"view": "fx", "currency": "EUR", "regions": ["eu"], "min_score": 30}
    r = await admin_client.post(url, json={"name": "  Евро удалёнка ", "filters": filters})
    assert r.status_code == 201, r.text
    saved = r.json()
    assert saved["name"] == "Евро удалёнка"
    assert saved["filters"]["currency"] == "EUR" and saved["filters"]["sort"] == "score"

    dup = await admin_client.post(url, json={"name": "евро удалёнка", "filters": {}})
    assert dup.status_code == 409
    assert (await admin_client.post(url, json={"name": " ", "filters": {}})).status_code == 422

    assert [s["id"] for s in (await admin_client.get(url)).json()] == [saved["id"]]
    assert (await user_client.get(url)).status_code == 404  # раздел скрыт от пользователей

    r = await admin_client.delete(f"{url}/{saved['id']}")
    assert r.status_code == 204
    assert (await admin_client.get(url)).json() == []


async def test_preferences_validate_search_owner(session, admin_client, make_user):
    other = await make_user()
    from app.db.models.jobs import JobSearch

    foreign = JobSearch(user_id=other.id, name="чужой", filters={})
    session.add(foreign)
    await session.commit()

    url = f"{API}/jobs/preferences"
    assert (await admin_client.get(url)).json() == {
        "auto_queue": False,
        "search_id": None,
        "last_auto_fill_on": None,
    }
    r = await admin_client.put(url, json={"auto_queue": True, "search_id": str(foreign.id)})
    assert r.status_code == 404

    mine = await admin_client.post(
        f"{API}/jobs/searches", json={"name": "Мой", "filters": {"view": "move"}}
    )
    r = await admin_client.put(url, json={"auto_queue": True, "search_id": mine.json()["id"]})
    assert r.status_code == 200 and r.json()["auto_queue"] is True

    # удаление поиска оставляет автоочередь включённой — по всей ленте
    await admin_client.delete(f"{API}/jobs/searches/{mine.json()['id']}")
    assert (await admin_client.get(url)).json()["search_id"] is None


async def test_auto_fill_once_a_day_by_saved_search(session, admin_client, user_client):
    for i in range(3):
        await make_posting(session, title=f"Move {i}", move_axes=["visa"], fx_currencies=[])
    await make_posting(session, title="Plain", move_axes=[], fx_currencies=[])
    search = await admin_client.post(
        f"{API}/jobs/searches", json={"name": "Переезд", "filters": {"view": "move"}}
    )
    await admin_client.put(
        f"{API}/jobs/preferences", json={"auto_queue": True, "search_id": search.json()["id"]}
    )
    # у пользователя раздел закрыт: настройку пишем напрямую, воркер должен его пропустить
    session.add(JobPreference(user_id=user_client.user.id, auto_queue=True))
    await session.commit()

    assert await searches.auto_fill(session) == 1
    queue = (await admin_client.get(f"{API}/jobs/queue")).json()
    assert sorted(i["title"] for i in queue["items"]) == ["Move 0", "Move 1", "Move 2"]
    assert await searches.auto_fill(session) == 0  # сегодня уже добирали

    session.expire_all()
    prefs = (await session.scalars(select(JobPreference))).all()
    assert {p.last_auto_fill_on for p in prefs} == {datetime.now(UTC).date()}
    users_apps = await session.scalars(
        select(JobApplication).where(JobApplication.user_id == user_client.user.id)
    )
    assert users_apps.all() == []

    # на следующий день — снова
    for p in prefs:
        p.last_auto_fill_on = datetime.now(UTC).date() - timedelta(days=1)
    await session.commit()
    assert await searches.auto_fill(session) == 1  # новых вакансий нет, но попытка засчитана


# ==================== Воронка ====================


async def test_funnel_by_deepest_stage_and_filters(session, admin_client):
    berlin = await make_posting(session, title="Berlin job", platform="ashby", regions=["eu"])
    resume = await add_resume(admin_client, "Бэкенд", RESUME)

    async def apply(body, *stages):
        r = await admin_client.post(f"{API}/jobs/applications", json=body)
        assert r.status_code == 201, r.text
        for stage in stages:
            r = await admin_client.patch(
                f"{API}/jobs/applications/{r.json()['id']}", json={"stage": stage}
            )
            assert r.status_code == 200, r.text

    await apply(
        {"posting_id": str(berlin.id), "stage": "applied", "resume_id": resume["id"]},
        "screening",
        "interview",
        "rejected",
    )
    await apply(
        {
            "url": "https://www.linkedin.com/jobs/view/1",
            "company": "Tbilisi Co",
            "title": "Python dev",
            "location": "Tbilisi, Georgia",
            "stage": "applied",
        },
        "offer",
    )
    await apply(
        {"url": "https://boards.example/2", "company": "X", "title": "Y", "stage": "applied"}
    )
    await apply({"url": "https://plan.example/3", "company": "P", "title": "Q", "stage": "planned"})

    body = (await admin_client.get(f"{API}/jobs/funnel")).json()
    assert body["total"] == 3  # «запланировано» ещё не отправлено
    assert [s["count"] for s in body["stages"]] == [3, 2, 2, 1]
    assert set(body["countries"]) == {"Германия", "Грузия"}
    assert set(body["sources"]) == {"ashby", "linkedin.com", "boards.example"}
    assert body["resumes"] == [{"value": resume["id"], "label": "Бэкенд"}]

    by_country = (await admin_client.get(f"{API}/jobs/funnel?country=Грузия")).json()
    assert by_country["total"] == 1 and [s["count"] for s in by_country["stages"]] == [1, 1, 1, 1]
    by_resume = (await admin_client.get(f"{API}/jobs/funnel?resume_id={resume['id']}")).json()
    assert [s["count"] for s in by_resume["stages"]] == [1, 1, 1, 0]
    by_source = (await admin_client.get(f"{API}/jobs/funnel?source=boards.example")).json()
    assert [s["count"] for s in by_source["stages"]] == [1, 0, 0, 0]


# ==================== PDF ====================


def text_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]"
        b"/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
        b"<</Length %d>>stream\n" % len(stream) + stream + b"\nendstream",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for n, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % n + body + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for off in offsets:
        out.write(b"%010d 00000 n \n" % off)
    out.write(
        b"trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    )
    return out.getvalue()


def blank_pdf(pages: int) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=612, height=792)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


async def test_resume_pdf_import(admin_client):
    url = f"{API}/jobs/resumes/import"

    async def upload(data, name="Jane CV.pdf"):
        return await admin_client.post(url, files={"file": (name, data, "application/pdf")})

    r = await upload(text_pdf("Senior Python developer"))
    assert r.status_code == 200, r.text
    assert r.json() == {"title": "Jane CV", "text": "Senior Python developer", "pages": 1}

    r = await upload(blank_pdf(1))
    assert r.status_code == 400 and "скан" in r.json()["detail"]
    r = await upload(blank_pdf(11))
    assert r.status_code == 400 and "10 страниц" in r.json()["detail"]
    r = await upload(b"hello", name="cv.pdf")
    assert r.status_code == 400 and "не PDF" in r.json()["detail"]
    r = await upload(b"%PDF-1.4 garbage")
    assert r.status_code == 400
    r = await upload(b"%PDF-" + b"0" * (5 * 1024 * 1024))
    assert r.status_code == 400 and "5 МБ" in r.json()["detail"]
