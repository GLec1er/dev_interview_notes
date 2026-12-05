"""Вакансии: страны для карты и фильтра, из чего сложился score."""

import pytest

from app.services.jobs import analysis
from app.services.jobs.geo import country_codes
from tests.test_jobs import make_posting

API = "/api/v1"


@pytest.mark.parametrize(
    ("location", "regions", "expected"),
    [
        ("San Francisco, United States", ["us"], ["US"]),
        ("г Москва, Russia", ["ru", "cis"], ["RU"]),
        ("US-CA-Menlo Park, United States", [], ["US"]),
        ("Charlotte, NC", [], ["US"]),
        ("CZE - Central Bohemian - Prague (Five)", ["eu"], ["CZ"]),
        ("CA-Ontario-Toronto, Canada", ["ca"], ["CA"]),
        ("Toronto, ON", [], ["CA"]),
        ("London, UK, Berlin, Germany", ["eu"], ["DE", "GB"]),
        ("Belgrade, London, Dublin, Serbia", ["eu"], ["GB", "IE", "RS"]),
        ("Kyiv, Ukraine", ["eu"], ["UA"]),
        ("Tokyo, Japan, Japan", ["remote"], ["JP"]),
        ("Thành phố Hồ Chí Minh, Vietnam", ["vn"], ["VN"]),
        ("Алматы (Головной офис), Kazakhstan", ["kz", "cis"], ["KZ"]),
        ("Тбилиси", ["ge", "cis"], ["GE"]),
        # Омонимы: американские Дублин и Джорджия, Новая Мексика, Новый Южный Уэльс
        ("US-CA-Dublin, United States", ["us"], ["US"]),
        ("Atlanta, Georgia, USA", ["us"], ["US"]),
        ("Albuquerque, New Mexico", [], []),
        ("Sydney, New South Wales", [], ["AU"]),
        ("Indiana", [], []),
        # Без страны
        ("Remote - Global", ["remote"], []),
        ("Europe, European Union", ["eu", "remote"], []),
    ],
)
def test_country_codes(location, regions, expected):
    assert country_codes(location, regions) == expected


def test_score_parts_explain_score():
    parts = analysis.score_parts(
        "Senior Python Backend Engineer", ["Python", "FastAPI"], ["Нужно гражданство США"]
    )
    assert parts == [
        ("Python в названии", 15),
        ("Backend в названии", 12),
        ("Senior", 8),
        ("Python", 12),
        ("FastAPI", 10),
        ("Нужно гражданство США", -30),
    ]


async def test_feed_filters_by_country_and_counts_countries(session, admin_client):
    await make_posting(session, title="Berlin", countries=["DE"])
    await make_posting(session, title="Berlin or London", countries=["DE", "GB"])
    await make_posting(session, title="NYC", countries=["US"], regions=["us"])
    await make_posting(session, title="Anywhere", countries=[], regions=["remote"])

    r = await admin_client.get(f"{API}/jobs?countries=DE&countries=GB")
    assert r.status_code == 200, r.text
    page = r.json()
    assert sorted(i["title"] for i in page["items"]) == ["Berlin", "Berlin or London"]
    # Счётчики стран не зависят от выбранных стран — иначе на карте нельзя добавить вторую
    assert page["countries"] == [
        {"country": "DE", "count": 2},
        {"country": "GB", "count": 1},
        {"country": "US", "count": 1},
    ]
    assert page["without_country"] == 1
    item = next(i for i in page["items"] if i["title"] == "Berlin or London")
    assert item["countries"] == ["DE", "GB"]
    assert {"label": "Python", "points": 12} in item["score_parts"]

    # Остальные фильтры счётчики учитывают
    eu = (await admin_client.get(f"{API}/jobs?regions=eu")).json()
    assert {c["country"] for c in eu["countries"]} == {"DE", "GB"}
    assert eu["without_country"] == 0

    assert (await admin_client.get(f"{API}/jobs?countries=de")).status_code == 422
    assert (await admin_client.get(f"{API}/jobs?countries=DEU")).status_code == 422


async def test_saved_search_keeps_countries(admin_client):
    r = await admin_client.post(
        f"{API}/jobs/searches", json={"name": "Германия", "filters": {"countries": ["DE"]}}
    )
    assert r.status_code == 201, r.text
    assert r.json()["filters"]["countries"] == ["DE"]
    bad = await admin_client.post(
        f"{API}/jobs/searches", json={"name": "Плохо", "filters": {"countries": ["de"]}}
    )
    assert bad.status_code == 422
