"""Схемы подписки, оплаты и режима доступа к платным разделам."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

SubscriptionStatus = Literal["trialing", "active", "past_due", "canceled", "expired"]
PaymentStatus = Literal["pending", "succeeded", "canceled", "refunded"]
JobsMode = Literal["off", "admin", "paid", "all"]
Feature = Literal["jobs.feed", "jobs.queue"]


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    title: str
    description: str | None
    price_minor: int = Field(description="Цена в копейках")
    currency: str
    period_days: int
    features: list[str]
    limits: dict[str, int]
    is_active: bool


class SubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    plan_code: str
    plan_title: str
    status: SubscriptionStatus
    current_period_start: datetime
    current_period_end: datetime
    cancel_at_period_end: bool
    provider: str
    is_effective: bool = Field(description="Даёт ли подписка доступ прямо сейчас")


class AccessOut(BaseModel):
    """Что доступно текущему пользователю. Фронтенд прячет разделы по ``features``."""

    features: list[str]
    limits: dict[str, int]
    subscription: SubscriptionOut | None
    can_purchase: bool = Field(description="Показывать ли тарифы и оформление")
    jobs_mode: JobsMode | None = Field(None, description="Режим доступа (только для админа)")


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plan_code: str = Field(min_length=1, max_length=40)


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    plan_code: str
    plan_title: str
    amount_minor: int
    currency: str
    status: PaymentStatus
    provider: str
    confirmation_url: str | None
    created_at: datetime
    paid_at: datetime | None


class MockPaymentOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid")

    outcome: Literal["succeeded", "canceled"]


# ==================== Админка ====================


class AdminSubscriptionOut(SubscriptionOut):
    user_id: UUID
    user_email: str
    granted_by_email: str | None


class AdminPaymentOut(PaymentOut):
    user_id: UUID
    user_email: str


class AdminSubscriptionPage(BaseModel):
    items: list[AdminSubscriptionOut]
    total: int


class AdminPaymentPage(BaseModel):
    items: list[AdminPaymentOut]
    total: int


class GrantSubscriptionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    plan_code: str = Field(min_length=1, max_length=40)
    days: int = Field(ge=1, le=366, description="На сколько дней выдать или продлить доступ")


class PlanUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(None, min_length=1, max_length=120)
    description: str | None = Field(None, max_length=2000)
    price_minor: int | None = Field(None, ge=0, le=100_000_000)
    is_active: bool | None = None


class FeatureAccessOut(BaseModel):
    jobs_mode: JobsMode
    updated_at: datetime | None


class FeatureAccessUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    jobs_mode: JobsMode
