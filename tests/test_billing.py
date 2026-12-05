"""Подписка на моках: режимы доступа, оформление, идемпотентность событий, админка."""

from datetime import UTC, datetime, timedelta

import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select

from app.db.models.auth import AdminAuditLog
from app.db.models.billing import FeatureAccess, Payment, PaymentEvent, Plan, Subscription
from app.services.billing import service
from app.services.billing.access import require_feature
from app.services.billing.providers import MockProvider

API = "/api/v1"
FEATURES = ["jobs.feed", "jobs.queue"]


@pytest_asyncio.fixture(loop_scope="function")
async def plans(session):
    # Миграция кладёт стартовые тарифы, а TRUNCATE после теста их стирает: начинаем с чистого листа
    await session.execute(delete(Plan))
    session.add_all(
        [
            Plan(
                code="pro_month",
                title="Pro · месяц",
                price_minor=49000,
                currency="RUB",
                period_days=30,
                features=FEATURES,
                limits={"jobs.queue.daily": 10},
                is_active=True,
                sort=10,
            ),
            Plan(
                code="hidden",
                title="Старый тариф",
                price_minor=100,
                currency="RUB",
                period_days=7,
                features=["jobs.feed"],
                limits={},
                is_active=False,
                sort=20,
            ),
        ]
    )
    await session.commit()


@pytest.fixture
def set_mode(session):
    async def _set(mode: str):
        row = await session.get(FeatureAccess, 1)
        if row is None:
            session.add(FeatureAccess(id=1, jobs_mode=mode))
        else:
            row.jobs_mode = mode
        await session.commit()

    return _set


async def access(c):
    r = await c.get(f"{API}/me/access")
    assert r.status_code == 200, r.text
    return r.json()


async def pay(c, plan="pro_month", outcome="succeeded"):
    r = await c.post(f"{API}/billing/checkout", json={"plan_code": plan})
    assert r.status_code == 201, r.text
    payment = r.json()
    r = await c.post(
        f"{API}/billing/payments/{payment['id']}/mock-complete", json={"outcome": outcome}
    )
    assert r.status_code == 200, r.text
    return r.json()


async def test_default_mode_hides_section_from_users(plans, user_client, admin_client):
    body = await access(user_client)
    assert body == {
        "features": [],
        "limits": {},
        "subscription": None,
        "can_purchase": False,
        "jobs_mode": None,
    }
    assert (await user_client.get(f"{API}/billing/plans")).json() == []
    r = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "pro_month"})
    assert r.status_code == 404

    admin = await access(admin_client)
    assert admin["features"] == FEATURES and admin["can_purchase"] is True
    assert admin["jobs_mode"] == "admin"
    plans_seen = (await admin_client.get(f"{API}/billing/plans")).json()
    assert [p["code"] for p in plans_seen] == ["pro_month"]


async def test_mock_checkout_activates_subscription(plans, set_mode, user_client, session):
    await set_mode("paid")
    assert (await access(user_client))["features"] == []

    r = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "pro_month"})
    assert r.status_code == 201, r.text
    payment = r.json()
    assert payment["status"] == "pending" and payment["amount_minor"] == 49000
    assert payment["confirmation_url"] == f"/billing/mock-checkout/{payment['id']}"

    # Повторное нажатие не плодит счета
    again = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "pro_month"})
    assert again.json()["id"] == payment["id"]

    r = await user_client.post(
        f"{API}/billing/payments/{payment['id']}/mock-complete", json={"outcome": "succeeded"}
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "succeeded" and r.json()["confirmation_url"] is None

    body = await access(user_client)
    assert body["features"] == FEATURES and body["limits"] == {"jobs.queue.daily": 10}
    sub = body["subscription"]
    assert sub["status"] == "active" and sub["is_effective"] is True
    end = datetime.fromisoformat(sub["current_period_end"])
    assert timedelta(days=29) < end - datetime.now(UTC) <= timedelta(days=30)

    r = await user_client.post(
        f"{API}/billing/payments/{payment['id']}/mock-complete", json={"outcome": "succeeded"}
    )
    assert r.status_code == 409
    history = (await user_client.get(f"{API}/billing/payments")).json()
    assert [p["status"] for p in history] == ["succeeded"]


async def test_declined_payment_gives_no_access(plans, set_mode, user_client, session):
    await set_mode("paid")
    payment = await pay(user_client, outcome="canceled")
    assert payment["status"] == "canceled"
    assert (await access(user_client))["subscription"] is None
    assert await session.scalar(select(func.count(Subscription.id))) == 0


async def test_second_payment_extends_the_same_subscription(plans, set_mode, user_client, session):
    await set_mode("paid")
    await pay(user_client)
    first_end = datetime.fromisoformat(
        (await access(user_client))["subscription"]["current_period_end"]
    )
    await pay(user_client)
    sub = (await access(user_client))["subscription"]
    assert datetime.fromisoformat(sub["current_period_end"]) - first_end == timedelta(days=30)
    assert await session.scalar(select(func.count(Subscription.id))) == 1


async def test_duplicate_provider_event_is_ignored(plans, set_mode, user_client, session):
    await set_mode("paid")
    r = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "pro_month"})
    payment = await session.get(Payment, r.json()["id"])
    event = MockProvider().event(payment.provider_payment_id, "succeeded")

    assert (await service.apply_event(session, event)).status == "succeeded"
    assert await service.apply_event(session, event) is None
    await session.commit()
    assert await session.scalar(select(func.count(PaymentEvent.id))) == 1
    sub = await session.scalar(select(Subscription))
    assert sub.current_period_end - sub.current_period_start == timedelta(days=30)


async def test_foreign_payment_is_not_visible(plans, set_mode, user_client, admin_client):
    await set_mode("paid")
    r = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "pro_month"})
    pid = r.json()["id"]
    assert (await admin_client.get(f"{API}/billing/payments/{pid}")).status_code == 404
    r = await admin_client.post(
        f"{API}/billing/payments/{pid}/mock-complete", json={"outcome": "succeeded"}
    )
    assert r.status_code == 404


async def test_inactive_plan_cannot_be_bought(plans, set_mode, user_client):
    await set_mode("paid")
    r = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "hidden"})
    assert r.status_code == 404


async def test_cancel_keeps_access_until_period_end(plans, set_mode, user_client):
    await set_mode("paid")
    await pay(user_client)
    r = await user_client.post(f"{API}/billing/subscription/cancel")
    assert r.status_code == 200 and r.json()["cancel_at_period_end"] is True
    assert (await access(user_client))["features"] == FEATURES
    r = await user_client.post(f"{API}/billing/subscription/resume")
    assert r.json()["cancel_at_period_end"] is False


async def test_expired_period_closes_access_and_allows_new_subscription(
    plans, set_mode, user_client, session
):
    await set_mode("paid")
    await pay(user_client)
    sub = await session.scalar(select(Subscription))
    sub.current_period_start -= timedelta(days=40)
    sub.current_period_end -= timedelta(days=40)
    await session.commit()

    body = await access(user_client)
    assert body["features"] == [] and body["subscription"]["is_effective"] is False

    assert await service.expire_due(session) == 1
    await session.commit()
    await pay(user_client)
    statuses = (await session.scalars(select(Subscription.status))).all()
    assert sorted(statuses) == ["active", "expired"]


async def test_admin_grant_and_revoke(plans, set_mode, admin_client, user_client, session):
    await set_mode("paid")
    r = await admin_client.post(
        f"{API}/admin/billing/subscriptions",
        json={"email": user_client.user.email.upper(), "plan_code": "pro_month", "days": 14},
    )
    assert r.status_code == 201, r.text
    granted = r.json()
    assert (
        granted["provider"] == "manual" and granted["granted_by_email"] == admin_client.user.email
    )
    assert (await access(user_client))["features"] == FEATURES

    page = (await admin_client.get(f"{API}/admin/billing/subscriptions")).json()
    assert page["total"] == 1 and page["items"][0]["user_email"] == user_client.user.email

    audit = (await session.scalars(select(AdminAuditLog))).all()
    assert audit[-1].diff["plan"] == "pro_month" and audit[-1].diff["days"] == 14

    r = await admin_client.post(f"{API}/admin/billing/subscriptions/{granted['id']}/revoke")
    assert r.status_code == 200 and r.json()["status"] == "canceled"
    assert (await access(user_client))["features"] == []
    r = await admin_client.post(f"{API}/admin/billing/subscriptions/{granted['id']}/revoke")
    assert r.status_code == 409


async def test_admin_grant_unknown_email(plans, admin_client):
    r = await admin_client.post(
        f"{API}/admin/billing/subscriptions",
        json={"email": "nobody@example.com", "plan_code": "pro_month", "days": 14},
    )
    assert r.status_code == 404


async def test_admin_updates_plan_price(plans, set_mode, admin_client, user_client):
    await set_mode("paid")
    r = await admin_client.patch(
        f"{API}/admin/billing/plans/pro_month", json={"price_minor": 59000, "title": "Pro"}
    )
    assert r.status_code == 200 and r.json()["price_minor"] == 59000
    r = await user_client.post(f"{API}/billing/checkout", json={"plan_code": "pro_month"})
    assert r.json()["amount_minor"] == 59000 and r.json()["plan_title"] == "Pro"


async def test_feature_access_mode_switch_is_audited(admin_client, user_client, session):
    r = await admin_client.get(f"{API}/admin/feature-access")
    assert r.json()["jobs_mode"] == "admin"
    r = await admin_client.put(f"{API}/admin/feature-access", json={"jobs_mode": "all"})
    assert r.status_code == 200 and r.json()["jobs_mode"] == "all"
    assert (await access(user_client))["features"] == FEATURES
    audit = (await session.scalars(select(AdminAuditLog))).all()
    assert audit[-1].diff == {"jobs_mode": {"from": "admin", "to": "all"}}


@pytest.mark.parametrize(
    ("mode", "user_status", "subscribed_status"),
    [("off", 404, 404), ("admin", 404, 404), ("paid", 402, 200), ("all", 200, 200)],
)
async def test_require_feature_dependency(
    mode, user_status, subscribed_status, app, plans, set_mode, user_client, admin_client
):
    @app.get("/test-feature", dependencies=[require_feature("jobs.feed")])
    async def _feature_route():
        return {"ok": True}

    await set_mode(mode)
    assert (await admin_client.get("/test-feature")).status_code == 200
    r = await user_client.get("/test-feature")
    assert r.status_code == user_status
    if user_status == 402:
        assert r.json()["code"] == "payment_required"
    await admin_client.post(
        f"{API}/admin/billing/subscriptions",
        json={"email": user_client.user.email, "plan_code": "pro_month", "days": 1},
    )
    assert (await user_client.get("/test-feature")).status_code == subscribed_status
