"""Админка: обзор, лента активности, журналы безопасности и действий, отзывы, контроль сессий.

Всё только для роли ADMIN. Мутации автоматически попадают в admin_audit_log
(require_access), действия над сессиями и 2FA — ещё и в security_events.
"""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy import update

from app.core.authorizer import require_access
from app.core.configs import settings
from app.db.database import SessionDep
from app.db.models.auth import Feedback, User, UserRole
from app.repositories.user import UserRepository
from app.schemas.security import (
    ActivityItem,
    ActivityPage,
    AuditLogOut,
    FeedbackOut,
    OverviewStats,
    Page,
    RevokeResult,
    SecurityEventOut,
    SecurityReviewResult,
    UserDetails,
)
from app.services import admin_monitor
from app.services.auth import CurrentActiveUser
from app.services.security_events import RequestMeta, SecurityEventType, record_event

router = APIRouter(prefix=f"{settings.app.api_prefix}/admin", tags=["Admin"])

ADMIN_ONLY = require_access(required_role=UserRole.ADMIN)

Limit = Annotated[int, Query(ge=1, le=200)]
Offset = Annotated[int, Query(ge=0, le=1_000_000)]
Search = Annotated[str | None, Query(max_length=200)]


@router.get(
    "/overview",
    response_model=OverviewStats,
    summary="Сводка: пользователи, активность, безопасность и графики за 30 дней",
    dependencies=[ADMIN_ONLY],
)
async def get_overview(session: SessionDep, current_user: CurrentActiveUser):
    return await admin_monitor.overview(session, current_user)


@router.get(
    "/activity",
    response_model=ActivityPage,
    summary="Лента действий пользователей (новые сверху)",
    dependencies=[ADMIN_ONLY],
)
async def get_activity(
    session: SessionDep,
    user_id: UUID | None = None,
    kind: Annotated[list[str] | None, Query(description="Фильтр по типам")] = None,
    since: datetime | None = None,
    until: datetime | None = None,
    limit: Limit = 50,
    offset: Offset = 0,
):
    kinds = {k for k in (kind or []) if k in admin_monitor.ACTIVITY_KINDS}
    if kind and not kinds:
        return ActivityPage(items=[], has_more=False)
    items, has_more = await admin_monitor.activity_feed(
        session,
        user_id=user_id,
        kinds=kinds,
        since=since,
        until=until,
        limit=limit,
        offset=offset,
    )
    return ActivityPage(items=[ActivityItem(**i) for i in items], has_more=has_more)


@router.get(
    "/security-events",
    response_model=Page[SecurityEventOut],
    summary="Журнал событий безопасности",
    dependencies=[ADMIN_ONLY],
)
async def get_security_events(
    session: SessionDep,
    event_type: Annotated[str | None, Query(max_length=40)] = None,
    severity: Annotated[str | None, Query(pattern="^(info|warning|critical)$")] = None,
    user_id: UUID | None = None,
    q: Search = None,
    since: datetime | None = None,
    limit: Limit = 50,
    offset: Offset = 0,
):
    rows, total = await admin_monitor.security_events(
        session,
        event_type=event_type,
        severity=severity,
        user_id=user_id,
        q=q,
        since=since,
        limit=limit,
        offset=offset,
    )
    return Page[SecurityEventOut](
        items=[SecurityEventOut.model_validate(r) for r in rows], total=total
    )


@router.post(
    "/security-events/review",
    response_model=SecurityReviewResult,
    summary="Отметить критические события просмотренными (для текущего админа)",
    description=(
        "Журнал не меняется: у администратора запоминается момент просмотра, и счётчик "
        "на «Обзоре» дальше считает только события после него"
    ),
    dependencies=[ADMIN_ONLY],
)
async def review_security_events(
    request: Request, session: SessionDep, current_user: CurrentActiveUser
):
    previous = current_user.security_reviewed_at
    now = datetime.now(timezone.utc)
    await session.execute(
        update(User)
        .where(User.id == current_user.id)
        .values(security_reviewed_at=now, updated_at=User.updated_at)
    )
    request.state.audit_diff = {
        "security_reviewed_at": {
            "from": previous.isoformat() if previous else None,
            "to": now.isoformat(),
        }
    }
    return SecurityReviewResult(reviewed_at=now)


@router.get(
    "/audit-log",
    response_model=Page[AuditLogOut],
    summary="Журнал действий администраторов",
    dependencies=[ADMIN_ONLY],
)
async def get_audit_log(
    session: SessionDep,
    actor_id: UUID | None = None,
    entity: Annotated[str | None, Query(max_length=50)] = None,
    entity_id: Annotated[str | None, Query(max_length=64)] = None,
    method: Annotated[str | None, Query(pattern="^(POST|PUT|PATCH|DELETE)$")] = None,
    q: Search = None,
    since: datetime | None = None,
    limit: Limit = 50,
    offset: Offset = 0,
):
    rows, total = await admin_monitor.audit_log(
        session,
        actor_id=actor_id,
        entity=entity,
        entity_id=entity_id,
        method=method,
        q=q,
        since=since,
        limit=limit,
        offset=offset,
    )
    return Page[AuditLogOut](items=[AuditLogOut.model_validate(r) for r in rows], total=total)


@router.get(
    "/audit-log/entities",
    response_model=list[str],
    summary="Сущности, встречающиеся в журнале действий",
    dependencies=[ADMIN_ONLY],
)
async def get_audit_entities(session: SessionDep):
    return await admin_monitor.audit_entities(session)


@router.get(
    "/feedback",
    response_model=Page[FeedbackOut],
    summary="Отзывы пользователей",
    dependencies=[ADMIN_ONLY],
)
async def get_feedback(
    session: SessionDep, unread: bool = False, limit: Limit = 50, offset: Offset = 0
):
    items, total = await admin_monitor.feedback_list(
        session, unread_only=unread, limit=limit, offset=offset
    )
    return Page[FeedbackOut](items=[FeedbackOut(**i) for i in items], total=total)


@router.post(
    "/feedback/{feedback_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Отметить отзыв прочитанным",
    dependencies=[ADMIN_ONLY],
)
async def mark_feedback_read(feedback_id: UUID, session: SessionDep) -> None:
    feedback = await session.get(Feedback, feedback_id)
    if feedback is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Отзыв не найден")
    if feedback.read_at is None:
        feedback.read_at = datetime.now(timezone.utc)


# ------------------------------------------------------------------ пользователи
async def _target(session, user_id: UUID):
    user = await UserRepository(session).get(user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Пользователь не найден")
    return user


@router.get(
    "/users/{user_id}",
    response_model=UserDetails,
    summary="Карточка пользователя: статистика, сессии, история",
    dependencies=[ADMIN_ONLY],
)
async def get_user_details(user_id: UUID, session: SessionDep):
    return await admin_monitor.user_details(session, await _target(session, user_id))


@router.post(
    "/users/{user_id}/revoke-sessions",
    response_model=RevokeResult,
    summary="Разлогинить пользователя на всех устройствах",
    dependencies=[ADMIN_ONLY],
)
async def revoke_sessions(
    user_id: UUID, request: Request, session: SessionDep, current_user: CurrentActiveUser
):
    user = await _target(session, user_id)
    version = await UserRepository(session).revoke_sessions(user.id)
    request.state.audit_diff = {"sessions_revoked": True, "email": user.email}
    await record_event(
        SecurityEventType.SESSIONS_REVOKED,
        RequestMeta.from_request(request),
        user_id=user.id,
        email=user.email,
        details={"by": current_user.email},
    )
    return RevokeResult(token_version=version)


@router.post(
    "/users/{user_id}/unlock",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Снять блокировку после неудачных входов",
    dependencies=[ADMIN_ONLY],
)
async def unlock_user(
    user_id: UUID, request: Request, session: SessionDep, current_user: CurrentActiveUser
) -> None:
    user = await _target(session, user_id)
    await UserRepository(session).unlock(user.id)
    request.state.audit_diff = {
        "unlocked": True,
        "email": user.email,
        "failed_login_attempts": {"from": user.failed_login_attempts, "to": 0},
    }
    await record_event(
        SecurityEventType.ACCOUNT_UNLOCKED,
        RequestMeta.from_request(request),
        user_id=user.id,
        email=user.email,
        details={"by": current_user.email},
    )


@router.delete(
    "/users/{user_id}/mfa",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Сбросить 2FA другого пользователя (потерян телефон) и отозвать его сессии",
    dependencies=[ADMIN_ONLY],
)
async def reset_user_mfa(
    user_id: UUID, request: Request, session: SessionDep, current_user: CurrentActiveUser
) -> None:
    user = await _target(session, user_id)
    if user.id == current_user.id:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail="Свою 2FA выключайте в разделе «Безопасность» с кодом из приложения",
        )
    if user.totp_enabled_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="У пользователя 2FA не включена")
    repo = UserRepository(session)
    await repo.set_totp(user.id, None, None)
    await repo.revoke_sessions(user.id)
    request.state.audit_diff = {"mfa_reset": True, "email": user.email}
    await record_event(
        SecurityEventType.MFA_DISABLED,
        RequestMeta.from_request(request),
        user_id=user.id,
        email=user.email,
        details={"by": current_user.email, "reset_by_admin": True},
    )
