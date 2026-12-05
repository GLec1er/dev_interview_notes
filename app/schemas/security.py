"""Схемы админки: безопасность, активность, журналы, обзор."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ------------------------------------------------------------------ 2FA
class MfaStatus(BaseModel):
    enabled: bool
    enabled_at: datetime | None = None
    pending: bool = Field(False, description="Секрет выдан, но 2FA ещё не подтверждена кодом")


class MfaSetupResponse(BaseModel):
    secret: str = Field(..., description="Секрет base32 для ручного ввода в приложение")
    otpauth_uri: str = Field(..., description="otpauth:// ссылка (для QR-кода)")


class MfaCodeRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=12, description="Код из приложения")


# ------------------------------------------------------------------ журналы
class SecurityEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    event_type: str
    severity: str
    user_id: UUID | None
    email: str | None
    ip: str | None
    user_agent: str | None
    request_id: str | None
    details: dict[str, Any] | None


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    actor_id: UUID | None
    actor_email: str | None
    action: str
    entity: str
    entity_id: str | None
    diff: dict[str, Any] | None
    ip: str | None
    user_agent: str | None
    request_id: str | None


class FeedbackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    user_id: UUID | None
    user_email: str | None = None
    user_name: str | None = None
    feedback_type: str
    subject: str
    message: str
    sent_at: datetime | None
    read_at: datetime | None


class ActivityItem(BaseModel):
    at: datetime
    kind: str = Field(..., description="Тип: register, login, attempt, favorite, note, ...")
    user_id: UUID | None
    user_email: str | None = None
    user_name: str | None = None
    title: str | None = Field(None, description="Вопрос, компания, тариф — смотря по типу")
    detail: str | None = Field(None, description="Оценка, статус, балл и т.п.")


class Page[T](BaseModel):
    items: list[T]
    total: int


class ActivityPage(BaseModel):
    items: list[ActivityItem]
    has_more: bool


# ------------------------------------------------------------------ обзор
class DayPoint(BaseModel):
    day: str = Field(..., description="Дата YYYY-MM-DD (UTC)")
    registrations: int
    active_users: int
    attempts: int
    logins: int
    failed_logins: int


class OverviewStats(BaseModel):
    users_total: int
    users_active: int
    users_blocked: int
    admins: int
    admins_without_mfa: int
    new_users_7d: int
    new_users_30d: int
    online_now: int = Field(..., description="Активны за последние 15 минут")
    active_24h: int
    active_7d: int
    attempts_24h: int
    ai_reviews_24h: int
    mock_interviews_7d: int
    feedback_unread: int
    failed_logins_24h: int
    locked_accounts: int
    critical_events_24h: int
    critical_unreviewed: int = Field(
        ..., description="Критические события после последней отметки «просмотрено» этим админом"
    )
    security_reviewed_at: datetime | None = Field(
        None, description="Когда этот админ в последний раз отметил события просмотренными"
    )
    admin_actions_24h: int
    active_subscriptions: int
    questions_total: int
    questions_published: int
    series: list[DayPoint]


# ------------------------------------------------------------------ карточка пользователя
class UserStats(BaseModel):
    attempts_total: int
    attempts_7d: int
    questions_completed: int
    favorites: int
    notes: int
    ai_reviews: int
    mock_interviews: int
    feedback: int


class UserDetails(BaseModel):
    id: UUID
    email: str
    first_name: str
    last_name: str
    role: str
    is_active: bool
    email_verified: bool | None
    created_at: datetime
    last_login: datetime | None
    last_seen_at: datetime | None
    last_seen_ip: str | None
    failed_login_attempts: int
    locked_until: datetime | None
    mfa_enabled: bool
    subscription: str | None = Field(None, description="Код тарифа активной подписки")
    stats: UserStats
    recent_security: list[SecurityEventOut]
    recent_activity: list[ActivityItem]
    recent_admin_actions: list[AuditLogOut]


class SecurityReviewResult(BaseModel):
    reviewed_at: datetime


class RevokeResult(BaseModel):
    token_version: int
