"""Кто и к каким платным функциям имеет доступ.

Режим ``feature_access.jobs_mode`` (пока строки нет — ``admin``):

* ``off``   — раздела нет ни для кого, кроме админа (404);
* ``admin`` — только админ, остальным 404: раздел скрыт, пока он в разработке;
* ``paid``  — по действующей подписке с нужной фичей, без неё 402;
* ``all``   — всем вошедшим.

Админ проходит любую проверку. Подписка «действует», если статус active/trialing и период
не закончился; истёкшие по времени подписки не дают доступа даже до ``billing_tick``.
"""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.errors import NotFoundError, PaymentRequiredError
from app.db.database import SessionDep
from app.db.models.auth import User, UserRole
from app.db.models.billing import LIVE_SUBSCRIPTION_STATUSES, FeatureAccess, Subscription
from app.schemas.billing import AccessOut, SubscriptionOut
from app.services.auth import CurrentActiveUser

ALL_FEATURES: tuple[str, ...] = ("jobs.feed", "jobs.queue")
DEFAULT_LIMITS: dict[str, int] = {"jobs.queue.daily": 10}
EFFECTIVE_STATUSES = ("trialing", "active")
DEFAULT_JOBS_MODE = "admin"


def utcnow() -> datetime:
    return datetime.now(UTC)


def is_effective(sub: Subscription | None, now: datetime | None = None) -> bool:
    if sub is None:
        return False
    return sub.status in EFFECTIVE_STATUSES and sub.current_period_end > (now or utcnow())


def subscription_out(sub: Subscription, now: datetime | None = None) -> SubscriptionOut:
    return SubscriptionOut(
        id=sub.id,
        plan_code=sub.plan_code,
        plan_title=sub.plan.title,
        status=sub.status,
        current_period_start=sub.current_period_start,
        current_period_end=sub.current_period_end,
        cancel_at_period_end=sub.cancel_at_period_end,
        provider=sub.provider,
        is_effective=is_effective(sub, now),
    )


async def get_feature_access(session: AsyncSession) -> FeatureAccess | None:
    return await session.scalar(select(FeatureAccess).where(FeatureAccess.id == 1))


async def get_jobs_mode(session: AsyncSession) -> str:
    row = await get_feature_access(session)
    return row.jobs_mode if row is not None else DEFAULT_JOBS_MODE


async def live_subscription(
    session: AsyncSession, user_id, *, for_update: bool = False
) -> Subscription | None:
    stmt = (
        select(Subscription)
        .options(joinedload(Subscription.plan, innerjoin=True))
        .where(
            Subscription.user_id == user_id,
            Subscription.status.in_(LIVE_SUBSCRIPTION_STATUSES),
        )
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    if for_update:
        stmt = stmt.with_for_update(of=Subscription)
    return await session.scalar(stmt)


async def get_access(session: AsyncSession, user: User) -> AccessOut:
    now = utcnow()
    mode = await get_jobs_mode(session)
    sub = await live_subscription(session, user.id)
    effective = is_effective(sub, now)
    plan_features = list(sub.plan.features) if effective else []
    plan_limits = dict(sub.plan.limits) if effective else {}
    is_admin = user.role == UserRole.ADMIN

    if is_admin or mode == "all":
        features, limits = list(ALL_FEATURES), {**DEFAULT_LIMITS, **plan_limits}
    elif mode == "paid":
        features, limits = [f for f in ALL_FEATURES if f in plan_features], plan_limits
    else:
        features, limits = [], {}

    return AccessOut(
        features=features,
        limits=limits,
        subscription=subscription_out(sub, now) if sub is not None else None,
        can_purchase=is_admin or mode == "paid",
        jobs_mode=mode if is_admin else None,
    )


def require_feature(feature: str):
    """Зависимость: пропускает, только если ``feature`` доступна пользователю."""
    if feature not in ALL_FEATURES:
        raise ValueError(f"Unknown feature: {feature}")

    async def dependency(current_user: CurrentActiveUser, session: SessionDep) -> User:
        if current_user.role == UserRole.ADMIN:
            return current_user
        mode = await get_jobs_mode(session)
        if mode in ("off", "admin"):
            raise NotFoundError("Раздел не найден")
        if mode == "paid":
            access = await get_access(session, current_user)
            if feature not in access.features:
                raise PaymentRequiredError("Эта функция доступна по подписке")
        return current_user

    return Depends(dependency)
