"""Журнал событий безопасности и отметка «последней активности» пользователя.

События пишутся ОТДЕЛЬНОЙ сессией и коммитятся сразу: неудачный вход, отказ в доступе
и т.п. заканчиваются исключением, транзакция запроса откатывается, а событие должно
остаться. Запись никогда не роняет запрос: ошибка БД только логируется.
"""

import time
from dataclasses import dataclass
from enum import Enum
from typing import Any
from uuid import UUID

from fastapi import Request
from sqlalchemy import func, select, update

from app.core.loggers import log
from app.db.database import AsyncSessionFactory
from app.db.models.auth import SecurityEvent, User

USER_AGENT_MAX = 300
LAST_SEEN_THROTTLE_SECONDS = 300


class SecurityEventType(str, Enum):
    LOGIN_SUCCESS = "login_success"
    LOGIN_FAILED = "login_failed"
    ACCOUNT_LOCKED = "account_locked"
    LOGOUT = "logout"
    REGISTER = "register"
    PASSWORD_RESET_REQUESTED = "password_reset_requested"
    PASSWORD_RESET_COMPLETED = "password_reset_completed"
    REVOKED_TOKEN_USED = "revoked_token_used"
    ADMIN_ACCESS_DENIED = "admin_access_denied"
    ADMIN_LOGIN_NEW_IP = "admin_login_new_ip"
    MFA_ENABLED = "mfa_enabled"
    MFA_DISABLED = "mfa_disabled"
    MFA_FAILED = "mfa_failed"
    SESSIONS_REVOKED = "sessions_revoked"
    ACCOUNT_UNLOCKED = "account_unlocked"
    ORIGIN_REJECTED = "origin_rejected"


DEFAULT_SEVERITY: dict[SecurityEventType, str] = {
    SecurityEventType.LOGIN_FAILED: "warning",
    SecurityEventType.ACCOUNT_LOCKED: "critical",
    SecurityEventType.REVOKED_TOKEN_USED: "warning",
    SecurityEventType.ADMIN_ACCESS_DENIED: "critical",
    SecurityEventType.ADMIN_LOGIN_NEW_IP: "warning",
    SecurityEventType.MFA_DISABLED: "warning",
    SecurityEventType.MFA_FAILED: "warning",
    SecurityEventType.SESSIONS_REVOKED: "warning",
    SecurityEventType.ORIGIN_REJECTED: "critical",
}


@dataclass(frozen=True)
class RequestMeta:
    """IP, User-Agent и request_id запроса (IP — после --proxy-headers uvicorn)."""

    ip: str | None = None
    user_agent: str | None = None
    request_id: str | None = None

    @classmethod
    def from_request(cls, request: Request | None) -> "RequestMeta":
        if request is None:
            return cls()
        ua = request.headers.get("user-agent")
        return cls(
            ip=request.client.host if request.client else None,
            user_agent=ua[:USER_AGENT_MAX] if ua else None,
            request_id=getattr(request.state, "request_id", None),
        )


async def record_event(
    event_type: SecurityEventType,
    meta: RequestMeta | None = None,
    *,
    user_id: UUID | None = None,
    email: str | None = None,
    severity: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Сохранить событие отдельной транзакцией. Никогда не бросает исключений."""
    meta = meta or RequestMeta()
    try:
        async with AsyncSessionFactory() as session:
            session.add(
                SecurityEvent(
                    event_type=event_type.value,
                    severity=severity or DEFAULT_SEVERITY.get(event_type, "info"),
                    user_id=user_id,
                    email=(email or "")[:255] or None,
                    ip=meta.ip,
                    user_agent=meta.user_agent,
                    request_id=meta.request_id,
                    details=details,
                )
            )
            await session.commit()
    except Exception as e:  # журнал не должен ронять запрос
        log.error(f"❌ Не удалось записать событие безопасности {event_type.value}: {e}")


async def ip_seen_for_user(user_id: UUID, ip: str | None, days: int = 30) -> bool:
    """Был ли успешный вход этого пользователя с этого IP за последние ``days`` дней."""
    if not ip:
        return True
    try:
        async with AsyncSessionFactory() as session:
            found = await session.scalar(
                select(SecurityEvent.id)
                .where(
                    SecurityEvent.user_id == user_id,
                    SecurityEvent.ip == ip,
                    SecurityEvent.event_type == SecurityEventType.LOGIN_SUCCESS.value,
                    SecurityEvent.created_at >= func.now() - func.make_interval(0, 0, 0, days),
                )
                .limit(1)
            )
            return found is not None
    except Exception as e:
        log.error(f"❌ Не удалось проверить IP входа: {e}")
        return True


_last_seen_written: dict[UUID, float] = {}


def prime_last_seen(user_id: UUID) -> None:
    """Активность только что записана (вход): ближайшие запросы не пишут её снова."""
    _last_seen_written[user_id] = time.monotonic()


async def touch_last_seen(user_id: UUID, ip: str | None) -> None:
    """Отметить активность: не чаще раза в LAST_SEEN_THROTTLE_SECONDS на процесс.

    Отдельная сессия: GET-запросы откатывают свою транзакцию. updated_at не трогаем —
    это не правка профиля.
    """
    now = time.monotonic()
    last = _last_seen_written.get(user_id)
    if last is not None and now - last < LAST_SEEN_THROTTLE_SECONDS:
        return
    _last_seen_written[user_id] = now
    if len(_last_seen_written) > 10_000:  # страховка от роста словаря
        _last_seen_written.clear()
    try:
        async with AsyncSessionFactory() as session:
            await session.execute(
                update(User)
                .where(User.id == user_id)
                .values(last_seen_at=func.now(), last_seen_ip=ip, updated_at=User.updated_at)
            )
            await session.commit()
    except Exception as e:
        log.error(f"❌ Не удалось обновить last_seen: {e}")
