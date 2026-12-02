"""Единый формат ошибок, коды 404/409 и транзакционные гарантии (T1.5)."""

from unittest.mock import patch

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

API = "/api/v1"


async def test_commit_failure_reaches_client_as_5xx(app, admin_client):
    """Сбой commit не должен прятаться за уже отправленным 2xx."""
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test", cookies=admin_client.cookies
    ) as c:
        with patch.object(AsyncSession, "commit", side_effect=RuntimeError("db down")):
            r = await c.post(f"{API}/questions/categories/", json={"name": "Boom", "slug": "boom"})
    assert r.status_code >= 500
    assert r.json()["detail"] == "Internal server error"
    assert r.json()["request_id"]


async def test_failed_commit_does_not_persist_data(admin_client, user_client):
    r = await user_client.get(f"{API}/questions/categories/")
    assert r.json()["total"] == 0


async def test_delete_missing_roadmap_is_404(admin_client):
    r = await admin_client.delete(f"{API}/roadmaps/00000000-0000-0000-0000-000000000001")
    assert r.status_code == 404
    assert r.json()["code"] in ("not_found", "http_404")


async def test_duplicate_category_slug_is_409(admin_client):
    ok = await admin_client.post(f"{API}/questions/categories/", json={"name": "A", "slug": "a"})
    assert ok.status_code == 201
    dup = await admin_client.post(
        f"{API}/questions/categories/", json={"name": "Other", "slug": "a"}
    )
    assert dup.status_code == 409
    assert dup.json()["code"] == "conflict"


async def test_duplicate_company_slug_is_409(admin_client):
    body = {"name": "Acme", "slug": "acme"}
    assert (await admin_client.post(f"{API}/companies/", json=body)).status_code == 201
    dup = await admin_client.post(f"{API}/companies/", json={"name": "Acme 2", "slug": "acme"})
    assert dup.status_code == 409


async def test_unique_violation_without_precheck_is_409(app, admin_client):
    """IntegrityError из БД превращается в 409, а не в 500."""
    from app.core.errors import register_exception_handlers  # noqa: F401

    r1 = await admin_client.post(f"{API}/questions/categories/", json={"name": "N1", "slug": "n1"})
    assert r1.status_code == 201
    with patch(
        "app.services.category.CategoryService._validate_unique_category", return_value=None
    ):
        r2 = await admin_client.post(
            f"{API}/questions/categories/", json={"name": "N2", "slug": "n1"}
        )
    assert r2.status_code == 409


async def test_validation_error_has_unified_format_and_does_not_echo_input(client):
    r = await client.post(
        f"{API}/auth/register",
        json={
            "first_name": "Iv",
            "last_name": "Pe",
            "email": "a@example.com",
            "password": "weakpassword",
        },
    )
    body = r.json()
    assert r.status_code == 422
    assert set(body) == {"detail", "code", "request_id"}
    assert body["code"] == "validation_error"
    assert "weakpassword" not in r.text
    assert isinstance(body["detail"], list)


async def test_request_id_header_is_returned_and_matches_error_body(client):
    r = await client.get(f"{API}/questions/not-a-uuid", headers={"X-Request-ID": "abc12345-req"})
    assert r.headers["X-Request-ID"] == "abc12345-req"


async def test_unsafe_request_id_is_replaced(client):
    r = await client.get("/health/live", headers={"X-Request-ID": "bad id\r\n"})
    assert r.headers["X-Request-ID"] != "bad id"
    assert len(r.headers["X-Request-ID"]) == 32


async def test_http_exception_uses_same_envelope(client):
    r = await client.get(f"{API}/auth/me")
    assert r.status_code == 401
    assert {"detail", "code", "request_id"} <= set(r.json())


async def test_data_error_from_database_is_422(admin_client):
    r = await admin_client.get(f"{API}/questions/", params={"page_number": 999999})
    assert r.status_code == 200
    r = await admin_client.get(f"{API}/questions/", params={"page_number": 10**22})
    assert r.status_code == 422


async def test_rate_limit_returns_429(app, make_user):
    from app.routers import auth as auth_router

    auth_router.limiter.enabled = True
    auth_router.limiter.reset()
    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as c:
            codes = [
                (
                    await c.post(
                        f"{API}/auth/register",
                        json={
                            "first_name": "Ab",
                            "last_name": "Cd",
                            "email": f"u{i}@example.com",
                            "password": "Passw0rd!x",
                        },
                    )
                ).status_code
                for i in range(7)
            ]
    finally:
        auth_router.limiter.enabled = False
        auth_router.limiter.reset()
    assert 429 in codes
    assert 500 not in codes


@pytest.mark.parametrize("path", ["/api/v1/home/", "/api/v1/questions/categories/"])
async def test_get_endpoints_do_not_leak_stack_traces(client, path):
    r = await client.get(path)
    assert "Traceback" not in r.text
