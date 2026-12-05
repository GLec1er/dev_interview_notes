"""Вакансии: ответы подбора (знакомство с разделом) и их применение в ленте и очереди."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.db.models.jobs import JobPreference
from app.services.jobs import searches
from tests.test_jobs import make_posting

API = "/api/v1"


async def _seed(session):
    await make_posting(
        session, title="Berlin backend", countries=["DE"], regions=["eu"], role_group="backend"
    )
    await make_posting(
        session,
        title="Amsterdam data",
        countries=["NL"],
        regions=["eu"],
        workplace="hybrid",
        role_group="data",
    )
    await make_posting(
        session,
        title="Remote anywhere",
        location="Remote",
        countries=[],
        regions=["remote"],
        workplace="remote",
        remote=True,
        role_group="backend",
    )
    await make_posting(
        session, title="NYC backend", countries=["US"], regions=["us"], role_group="backend"
    )


async def test_profile_defaults_and_save(admin_client, user_client):
    url = f"{API}/jobs/profile"
    assert (await admin_client.get(url)).json() == {
        "countries": [],
        "regions": [],
        "workplace": [],
        "roles": [],
        "onboarded": False,
        "updated_at": None,
    }
    # «Просто покажите вакансии»: пустые ответы, но знакомство пройдено
    r = await admin_client.put(url, json={})
    assert r.status_code == 200, r.text
    assert r.json()["onboarded"] is True and r.json()["countries"] == []

    body = {"countries": ["DE", "NL"], "regions": ["remote"], "workplace": ["remote"]}
    r = await admin_client.put(url, json=body)
    assert r.status_code == 200
    saved = r.json()
    assert saved["countries"] == ["DE", "NL"] and saved["roles"] == []
    assert (await admin_client.get(url)).json() == saved

    assert (await admin_client.put(url, json={"countries": ["de"]})).status_code == 422
    assert (await admin_client.put(url, json={"roles": ["java"]})).status_code == 422
    assert (await user_client.get(url)).status_code == 404  # раздел пока только у админа


async def test_feed_applies_profile_only_when_personal(session, admin_client):
    await _seed(session)
    await admin_client.put(
        f"{API}/jobs/profile",
        json={"countries": ["DE", "NL"], "regions": ["remote"], "roles": ["backend"]},
    )

    async def titles(query=""):
        r = await admin_client.get(f"{API}/jobs?{query}")
        assert r.status_code == 200, r.text
        return sorted(i["title"] for i in r.json()["items"])

    assert len(await titles()) == 4  # без personal подбор не применяется
    # география «или» (DE, NL, удалёнка), направление «и»
    assert await titles("personal=true") == ["Berlin backend", "Remote anywhere"]
    # фильтры ленты сужают подбор
    assert await titles("personal=true&workplace=remote") == ["Remote anywhere"]

    page = (await admin_client.get(f"{API}/jobs?personal=true")).json()
    assert page["countries"] == [{"country": "DE", "count": 1}]
    assert page["without_country"] == 1

    await admin_client.put(f"{API}/jobs/profile", json={"workplace": ["hybrid"]})
    assert await titles("personal=true") == ["Amsterdam data"]


async def test_queue_fill_and_auto_fill_use_profile(session, admin_client):
    await _seed(session)
    await admin_client.put(f"{API}/jobs/profile", json={"countries": ["US"]})

    r = await admin_client.post(f"{API}/jobs/queue/fill", json={"personal": True})
    assert r.status_code == 200, r.text
    assert [i["title"] for i in r.json()["items"]] == ["NYC backend"]
    for item in r.json()["items"]:
        await admin_client.delete(f"{API}/jobs/applications/{item['id']}")

    # автоочередь без сохранённого поиска берёт вакансии по подбору
    await admin_client.put(f"{API}/jobs/profile", json={"regions": ["remote"]})
    await admin_client.put(f"{API}/jobs/preferences", json={"auto_queue": True})
    pref = await session.scalar(select(JobPreference))
    pref.last_auto_fill_on = datetime.now(UTC).date() - timedelta(days=1)
    await session.commit()
    assert await searches.auto_fill(session) == 1
    queue = (await admin_client.get(f"{API}/jobs/queue")).json()
    assert [i["title"] for i in queue["items"]] == ["Remote anywhere"]

    # настройки автоочереди не стирают ответы подбора
    session.expire_all()
    pref = await session.scalar(select(JobPreference))
    assert pref.profile == {"regions": ["remote"]} and pref.onboarded_at is not None


async def test_saved_search_keeps_personal_flag(admin_client):
    r = await admin_client.post(
        f"{API}/jobs/searches",
        json={"name": "Мой подбор + зарплата", "filters": {"personal": True, "with_salary": True}},
    )
    assert r.status_code == 201, r.text
    assert r.json()["filters"]["personal"] is True
