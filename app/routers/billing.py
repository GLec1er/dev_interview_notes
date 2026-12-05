"""Подписка и оплата: тарифы, оформление, отмена, страница-заглушка оплаты, админка."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, status

from app.core.authorizer import Permission, ResourceType, require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import UserRole
from app.schemas.billing import (
    AccessOut,
    AdminPaymentPage,
    AdminSubscriptionOut,
    AdminSubscriptionPage,
    CheckoutRequest,
    FeatureAccessOut,
    FeatureAccessUpdate,
    GrantSubscriptionRequest,
    MockPaymentOutcome,
    PaymentOut,
    PlanOut,
    PlanUpdate,
    SubscriptionOut,
    SubscriptionStatus,
)
from app.services.auth import CurrentActiveUser
from app.services.billing import service
from app.services.billing.access import get_access, subscription_out

router = APIRouter(prefix=settings.app.api_prefix, tags=["Billing"])

_signed_in = require_access(
    required_role=UserRole.USER,
    required_permission=Permission.READ,
    resource_type=ResourceType.USER,
)
_admin_only = require_access(required_role=UserRole.ADMIN)


@router.get(
    "/me/access",
    response_model=AccessOut,
    description=(
        "Платные функции, доступные пользователю, лимиты и текущая подписка. "
        "Фронтенд показывает разделы по `features`."
    ),
    dependencies=[_signed_in],
)
async def get_my_access(current_user: CurrentActiveUser, session: SessionDep):
    return await get_access(session, current_user)


@router.get(
    "/billing/plans",
    response_model=list[PlanOut],
    description="Тарифы. Пустой список, пока оформить подписку нельзя (раздел скрыт)",
    dependencies=[_signed_in],
)
async def get_plans(current_user: CurrentActiveUser, session: SessionDep):
    return await service.visible_plans(session, current_user)


@router.post(
    "/billing/checkout",
    response_model=PaymentOut,
    status_code=status.HTTP_201_CREATED,
    description=(
        "Выставить счёт за тариф. Ответ содержит `confirmation_url` — туда нужно отправить "
        "пользователя. Повторный вызов в течение часа возвращает тот же незавершённый счёт."
    ),
    responses={404: {"description": "Тариф не найден или оформление недоступно"}},
    dependencies=[_signed_in],
)
async def checkout(body: CheckoutRequest, current_user: CurrentActiveUser, session: SessionDep):
    payment = await service.checkout(session, current_user, body.plan_code)
    return service.payment_out(payment)


@router.get(
    "/billing/payments",
    response_model=list[PaymentOut],
    description="Последние 50 платежей пользователя",
    dependencies=[_signed_in],
)
async def get_my_payments(current_user: CurrentActiveUser, session: SessionDep):
    return [service.payment_out(p) for p in await service.list_own_payments(session, current_user)]


@router.get(
    "/billing/payments/{payment_id}",
    response_model=PaymentOut,
    description="Статус своего платежа (страница возврата после оплаты)",
    dependencies=[_signed_in],
)
async def get_my_payment(payment_id: UUID, current_user: CurrentActiveUser, session: SessionDep):
    return service.payment_out(await service.get_own_payment(session, current_user, payment_id))


@router.post(
    "/billing/payments/{payment_id}/mock-complete",
    response_model=PaymentOut,
    description=(
        "Только при PAYMENTS_PROVIDER=mock: завершить свой платёж на странице-заглушке "
        "так, как это сделал бы платёжный провайдер."
    ),
    responses={409: {"description": "Платёж уже завершён"}},
    dependencies=[_signed_in],
)
async def complete_mock_payment(
    payment_id: UUID,
    body: MockPaymentOutcome,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    payment = await service.complete_mock_payment(session, current_user, payment_id, body.outcome)
    return service.payment_out(payment)


@router.post(
    "/billing/subscription/cancel",
    response_model=SubscriptionOut,
    description="Не продлевать подписку: доступ сохраняется до конца оплаченного периода",
    dependencies=[_signed_in],
)
async def cancel_subscription(current_user: CurrentActiveUser, session: SessionDep):
    return await service.cancel(session, current_user)


@router.post(
    "/billing/subscription/resume",
    response_model=SubscriptionOut,
    description="Вернуть продление подписки, отменённое ранее",
    dependencies=[_signed_in],
)
async def resume_subscription(current_user: CurrentActiveUser, session: SessionDep):
    return await service.resume(session, current_user)


# ==================== Админка ====================


@router.get(
    "/admin/billing/subscriptions",
    response_model=AdminSubscriptionPage,
    description="Подписки, новые сверху",
    dependencies=[_admin_only],
)
async def admin_subscriptions(
    session: SessionDep,
    status_filter: Annotated[SubscriptionStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
):
    return await service.admin_list_subscriptions(
        session, limit=limit, offset=offset, status=status_filter
    )


@router.post(
    "/admin/billing/subscriptions",
    response_model=AdminSubscriptionOut,
    status_code=status.HTTP_201_CREATED,
    description=("Выдать подписку вручную (без оплаты) или продлить действующую на `days` дней"),
    dependencies=[_admin_only],
)
async def admin_grant_subscription(
    request: Request,
    body: GrantSubscriptionRequest,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    out, request.state.audit_diff = await service.admin_grant(
        session, current_user, email=body.email, plan_code=body.plan_code, days=body.days
    )
    return out


@router.post(
    "/admin/billing/subscriptions/{subscription_id}/revoke",
    response_model=SubscriptionOut,
    description="Отозвать подписку: доступ пропадает сразу",
    responses={409: {"description": "Подписка уже не действует"}},
    dependencies=[_admin_only],
)
async def admin_revoke_subscription(subscription_id: UUID, session: SessionDep):
    return subscription_out(await service.admin_revoke(session, subscription_id))


@router.get(
    "/admin/billing/payments",
    response_model=AdminPaymentPage,
    description="Платежи, новые сверху",
    dependencies=[_admin_only],
)
async def admin_payments(
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
):
    return await service.admin_list_payments(session, limit=limit, offset=offset)


@router.get(
    "/admin/billing/plans",
    response_model=list[PlanOut],
    description="Все тарифы, включая выключенные",
    dependencies=[_admin_only],
)
async def admin_plans(session: SessionDep):
    return await service.list_plans(session, include_inactive=True)


@router.patch(
    "/admin/billing/plans/{plan_code}",
    response_model=PlanOut,
    description="Изменить название, описание, цену или видимость тарифа",
    dependencies=[_admin_only],
)
async def admin_update_plan(
    request: Request, plan_code: str, body: PlanUpdate, session: SessionDep
):
    plan, request.state.audit_diff = await service.admin_update_plan(session, plan_code, body)
    return plan


@router.get(
    "/admin/feature-access",
    response_model=FeatureAccessOut,
    description="Кто видит платные разделы: off, admin, paid или all",
    dependencies=[_admin_only],
)
async def get_feature_access(session: SessionDep):
    return await service.admin_feature_access(session)


@router.put(
    "/admin/feature-access",
    response_model=FeatureAccessOut,
    description=(
        "Сменить режим доступа к разделу «Вакансии»: off — выключен, admin — только админ, "
        "paid — по подписке, all — всем вошедшим"
    ),
    dependencies=[_admin_only],
)
async def set_feature_access(
    request: Request,
    body: FeatureAccessUpdate,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    request.state.audit_diff = await service.admin_set_feature_access(
        session, current_user, body.jobs_mode
    )
    return await service.admin_feature_access(session)
