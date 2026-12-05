"""Оформление и продление подписки, обработка событий провайдера, админские операции.

Один запрос — одна транзакция (ADR 0001): функции только ``flush``, коммитит зависимость.
Повторная доставка события провайдера ничего не меняет: событие сначала пишется в
``payment_events`` с уникальным ``(provider, provider_event_id)``, платёж блокируется
``FOR UPDATE`` и меняется только из статуса ``pending``.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased, joinedload

from app.core.configs import settings
from app.core.errors import ConflictError, NotFoundError
from app.core.loggers import log
from app.db.models.auth import User
from app.db.models.billing import (
    LIVE_SUBSCRIPTION_STATUSES,
    FeatureAccess,
    Payment,
    PaymentEvent,
    Plan,
    Subscription,
)
from app.schemas.billing import (
    AdminPaymentOut,
    AdminPaymentPage,
    AdminSubscriptionOut,
    AdminSubscriptionPage,
    FeatureAccessOut,
    PaymentOut,
    PlanUpdate,
)
from app.services.billing.access import (
    get_access,
    get_feature_access,
    get_jobs_mode,
    is_effective,
    live_subscription,
    subscription_out,
    utcnow,
)
from app.services.billing.providers import MockProvider, ProviderEvent, get_provider

_PAYMENT_PLAN = joinedload(Payment.plan, innerjoin=True)
_SUBSCRIPTION_PLAN = joinedload(Subscription.plan, innerjoin=True)


def payment_out(p: Payment) -> PaymentOut:
    return PaymentOut(
        id=p.id,
        plan_code=p.plan_code,
        plan_title=p.plan.title,
        amount_minor=p.amount_minor,
        currency=p.currency,
        status=p.status,
        provider=p.provider,
        confirmation_url=p.confirmation_url if p.status == "pending" else None,
        created_at=p.created_at,
        paid_at=p.paid_at,
    )


# ==================== Тарифы ====================


async def list_plans(session: AsyncSession, *, include_inactive: bool = False) -> list[Plan]:
    stmt = select(Plan).order_by(Plan.sort, Plan.code)
    if not include_inactive:
        stmt = stmt.where(Plan.is_active.is_(True))
    return list((await session.scalars(stmt)).all())


async def _plan(session: AsyncSession, code: str, *, active_only: bool = True) -> Plan:
    plan = await session.get(Plan, code)
    if plan is None or (active_only and not plan.is_active):
        raise NotFoundError("Тариф не найден")
    return plan


async def visible_plans(session: AsyncSession, user: User) -> list[Plan]:
    """Тарифы видны тем, кому можно оформить подписку; остальным — пустой список."""
    access = await get_access(session, user)
    return await list_plans(session) if access.can_purchase else []


# ==================== Подписка ====================


async def _extend(
    session: AsyncSession,
    user_id: UUID,
    plan: Plan,
    *,
    days: int,
    provider: str,
    granted_by: UUID | None = None,
) -> Subscription:
    """Продлевает действующую подписку на ``days`` или открывает новую с текущего момента."""
    now = utcnow()
    live = await live_subscription(session, user_id, for_update=True)
    if live is not None and is_effective(live, now):
        live.current_period_end = live.current_period_end + timedelta(days=days)
        live.plan = plan
        live.status = "active"
        live.cancel_at_period_end = False
        if granted_by is not None:
            live.granted_by = granted_by
        await session.flush()
        return live
    if live is not None:
        # Период закончился, а billing_tick ещё не успел: закрываем, чтобы открыть новую
        live.status = "expired"
        await session.flush()
    sub = Subscription(
        id=uuid4(),
        user_id=user_id,
        plan=plan,
        status="active",
        current_period_start=now,
        current_period_end=now + timedelta(days=days),
        cancel_at_period_end=False,
        provider=provider,
        granted_by=granted_by,
    )
    session.add(sub)
    await session.flush()
    return sub


async def _effective_subscription(session: AsyncSession, user: User) -> Subscription:
    sub = await live_subscription(session, user.id, for_update=True)
    if not is_effective(sub):
        raise NotFoundError("Действующей подписки нет")
    return sub


async def cancel(session: AsyncSession, user: User):
    """Отмена продления: доступ сохраняется до конца оплаченного периода."""
    sub = await _effective_subscription(session, user)
    sub.cancel_at_period_end = True
    await session.flush()
    return subscription_out(sub)


async def resume(session: AsyncSession, user: User):
    sub = await _effective_subscription(session, user)
    sub.cancel_at_period_end = False
    await session.flush()
    return subscription_out(sub)


# ==================== Оплата ====================


async def checkout(session: AsyncSession, user: User, plan_code: str) -> Payment:
    access = await get_access(session, user)
    if not access.can_purchase:
        raise NotFoundError("Тариф не найден")
    plan = await _plan(session, plan_code)

    # Повторное нажатие «Оплатить» возвращает тот же незавершённый счёт
    since = utcnow() - timedelta(minutes=settings.billing.pending_payment_ttl_minutes)
    pending = await session.scalar(
        select(Payment)
        .options(_PAYMENT_PLAN)
        .where(
            Payment.user_id == user.id,
            Payment.plan_code == plan.code,
            Payment.status == "pending",
            Payment.amount_minor == plan.price_minor,
            Payment.created_at >= since,
        )
        .order_by(Payment.created_at.desc())
        .limit(1)
    )
    if pending is not None:
        return pending

    provider = get_provider(settings.billing.payments_provider)
    payment = Payment(
        id=uuid4(),
        user_id=user.id,
        plan=plan,
        amount_minor=plan.price_minor,
        currency=plan.currency,
        status="pending",
        provider=provider.name,
        idempotency_key=uuid4().hex,
    )
    session.add(payment)
    await session.flush()
    created = await provider.create_payment(payment, description=f"InterviewBox: {plan.title}")
    payment.provider_payment_id = created.provider_payment_id
    payment.confirmation_url = created.confirmation_url
    payment.raw = created.raw
    await session.flush()
    return payment


async def apply_event(session: AsyncSession, event: ProviderEvent) -> Payment | None:
    """Применяет событие провайдера. Повторное или запоздалое событие ничего не меняет."""
    inserted = await session.scalar(
        insert(PaymentEvent)
        .values(
            id=uuid4(),
            provider=event.provider,
            provider_event_id=event.event_id,
            event_type=event.type,
            provider_payment_id=event.provider_payment_id,
            payload=event.payload,
        )
        .on_conflict_do_nothing(index_elements=["provider", "provider_event_id"])
        .returning(PaymentEvent.id)
    )
    if inserted is None:
        log.info(f"billing: duplicate event {event.provider}:{event.event_id}")
        return None

    payment = await session.scalar(
        select(Payment)
        .options(_PAYMENT_PLAN)
        .where(
            Payment.provider == event.provider,
            Payment.provider_payment_id == event.provider_payment_id,
        )
        .with_for_update(of=Payment)
    )
    if payment is None:
        log.warning(f"billing: event {event.event_id} for unknown payment")
        return None
    if payment.status != "pending":
        return payment

    payment.raw = {"event": event.type, **event.payload}
    if event.type == "payment.succeeded":
        payment.status = "succeeded"
        payment.paid_at = utcnow()
        sub = await _extend(
            session,
            payment.user_id,
            payment.plan,
            days=payment.plan.period_days,
            provider=payment.provider,
        )
        payment.subscription_id = sub.id
    else:
        payment.status = "canceled"
    await session.flush()
    return payment


async def get_own_payment(session: AsyncSession, user: User, payment_id: UUID) -> Payment:
    payment = await session.get(Payment, payment_id, options=[_PAYMENT_PLAN])
    if payment is None or payment.user_id != user.id:
        raise NotFoundError("Платёж не найден")
    return payment


async def list_own_payments(session: AsyncSession, user: User, limit: int = 50) -> list[Payment]:
    return list(
        (
            await session.scalars(
                select(Payment)
                .options(_PAYMENT_PLAN)
                .where(Payment.user_id == user.id)
                .order_by(Payment.created_at.desc())
                .limit(limit)
            )
        ).all()
    )


async def complete_mock_payment(
    session: AsyncSession,
    user: User,
    payment_id: UUID,
    outcome: Literal["succeeded", "canceled"],
) -> Payment:
    """Страница-заглушка оплаты: пользователь сам решает исход своего платежа."""
    if settings.billing.payments_provider != "mock":
        raise NotFoundError("Платёж не найден")
    payment = await get_own_payment(session, user, payment_id)
    if payment.provider != "mock" or payment.provider_payment_id is None:
        raise NotFoundError("Платёж не найден")
    if payment.status != "pending":
        raise ConflictError("Платёж уже завершён")
    await apply_event(session, MockProvider().event(payment.provider_payment_id, outcome))
    return payment


# ==================== Админка ====================


async def admin_list_subscriptions(
    session: AsyncSession, *, limit: int, offset: int, status: str | None
) -> AdminSubscriptionPage:
    granter = aliased(User)
    base = select(Subscription)
    if status:
        base = base.where(Subscription.status == status)
    total = await session.scalar(select(func.count()).select_from(base.subquery()))
    rows = (
        await session.execute(
            base.add_columns(User.email, granter.email)
            .options(_SUBSCRIPTION_PLAN)
            .join(User, User.id == Subscription.user_id)
            .outerjoin(granter, granter.id == Subscription.granted_by)
            .order_by(Subscription.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    now = utcnow()
    return AdminSubscriptionPage(
        items=[
            AdminSubscriptionOut(
                **subscription_out(sub, now).model_dump(),
                user_id=sub.user_id,
                user_email=email,
                granted_by_email=granter_email,
            )
            for sub, email, granter_email in rows
        ],
        total=total or 0,
    )


async def admin_list_payments(
    session: AsyncSession, *, limit: int, offset: int
) -> AdminPaymentPage:
    total = await session.scalar(select(func.count(Payment.id)))
    rows = (
        await session.execute(
            select(Payment, User.email)
            .options(_PAYMENT_PLAN)
            .join(User, User.id == Payment.user_id)
            .order_by(Payment.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return AdminPaymentPage(
        items=[
            AdminPaymentOut(**payment_out(p).model_dump(), user_id=p.user_id, user_email=email)
            for p, email in rows
        ],
        total=total or 0,
    )


async def admin_grant(
    session: AsyncSession, admin: User, *, email: str, plan_code: str, days: int
) -> tuple[AdminSubscriptionOut, dict[str, object]]:
    user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
    if user is None:
        raise NotFoundError("Пользователь с таким email не найден")
    plan = await _plan(session, plan_code, active_only=False)
    sub = await _extend(session, user.id, plan, days=days, provider="manual", granted_by=admin.id)
    out = AdminSubscriptionOut(
        **subscription_out(sub).model_dump(),
        user_id=user.id,
        user_email=user.email,
        granted_by_email=admin.email,
    )
    diff = {
        "user": user.email,
        "plan": plan.code,
        "days": days,
        "until": str(sub.current_period_end),
    }
    return out, diff


async def admin_revoke(session: AsyncSession, subscription_id: UUID) -> Subscription:
    sub = await session.scalar(
        select(Subscription)
        .options(_SUBSCRIPTION_PLAN)
        .where(Subscription.id == subscription_id)
        .with_for_update(of=Subscription)
    )
    if sub is None:
        raise NotFoundError("Подписка не найдена")
    if sub.status not in LIVE_SUBSCRIPTION_STATUSES:
        raise ConflictError("Подписка уже не действует")
    sub.status = "canceled"
    sub.cancel_at_period_end = True
    await session.flush()
    return sub


async def admin_update_plan(
    session: AsyncSession, code: str, body: PlanUpdate
) -> tuple[Plan, dict[str, object]]:
    plan = await _plan(session, code, active_only=False)
    diff: dict[str, object] = {}
    for field in body.model_fields_set:
        value = getattr(body, field)
        if field in ("title", "price_minor", "is_active") and value is None:
            continue
        if getattr(plan, field) != value:
            diff[field] = {"from": getattr(plan, field), "to": value}
            setattr(plan, field, value)
    await session.flush()
    return plan, diff


async def admin_feature_access(session: AsyncSession) -> FeatureAccessOut:
    row = await get_feature_access(session)
    return FeatureAccessOut(
        jobs_mode=await get_jobs_mode(session), updated_at=row.updated_at if row else None
    )


async def admin_set_feature_access(
    session: AsyncSession, admin: User, jobs_mode: str
) -> dict[str, object]:
    row = await get_feature_access(session)
    previous = await get_jobs_mode(session)
    if row is None:
        row = FeatureAccess(id=1)
        session.add(row)
    row.jobs_mode = jobs_mode
    row.updated_by = admin.id
    await session.flush()
    await session.refresh(row)
    return {"jobs_mode": {"from": previous, "to": jobs_mode}}


# ==================== Фоновые задачи ====================


async def expire_due(session: AsyncSession) -> int:
    """Закрывает подписки, у которых закончился период (billing_tick по cron)."""
    result = await session.execute(
        update(Subscription)
        .where(
            Subscription.status.in_(LIVE_SUBSCRIPTION_STATUSES),
            Subscription.current_period_end <= utcnow(),
        )
        .values(status="expired")
    )
    return result.rowcount or 0
