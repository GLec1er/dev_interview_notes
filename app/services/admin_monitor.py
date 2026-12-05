"""Мониторинг для админки: обзор, лента активности, журналы, карточка пользователя.

Лента активности собирается на лету из таблиц, где у действий уже есть время
(оценки вопросов, избранное, заметки, ИИ-проверки, собеседования, платежи, отзывы,
входы, действия админов) — отдельного трекинга не нужно. Объёмы маленькие (≤100
пользователей), поэтому UNION ALL с фильтрами в каждой ветке достаточно быстрый.
"""

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import Select, String, and_, cast, distinct, func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.ai_review import AIReview
from app.db.models.auth import AdminAuditLog, Feedback, SecurityEvent, User, UserRole
from app.db.models.billing import LIVE_SUBSCRIPTION_STATUSES, Payment, Subscription
from app.db.models.mock_interview import MockInterview
from app.db.models.question import Company, Question
from app.db.models.question_utils import (
    QuestionAttempt,
    QuestionCompletion,
    QuestionFavorite,
    QuestionNote,
)
from app.services.security_events import SecurityEventType
from app.utils.search import ESCAPE_CHAR, like_pattern

#: Дни в графиках считаются по московскому времени (аудитория сайта)
TZ = "Europe/Moscow"
SERIES_DAYS = 30
ONLINE_MINUTES = 15

#: События входа/выхода, которые попадают в общую ленту (остальные — во вкладке «Безопасность»)
FEED_AUTH_EVENTS = (
    SecurityEventType.LOGIN_SUCCESS.value,
    SecurityEventType.LOGOUT.value,
    SecurityEventType.PASSWORD_RESET_COMPLETED.value,
)

ACTIVITY_KINDS = (
    "register",
    "login_success",
    "logout",
    "password_reset_completed",
    "attempt",
    "favorite",
    "note",
    "ai_review",
    "mock_interview",
    "payment",
    "feedback",
    "admin_action",
)


def _s(value: Any):
    return cast(value, String)


def _activity_sources(
    user_id: UUID | None, since: datetime | None, until: datetime | None, kinds: set[str]
) -> list[Select]:
    """Ветки UNION: (at, kind, user_id, title, detail) с фильтрами внутри каждой ветки."""

    def bounded(stmt: Select, ts, uid) -> Select:
        if user_id is not None:
            stmt = stmt.where(uid == user_id)
        if since is not None:
            stmt = stmt.where(ts >= since)
        if until is not None:
            stmt = stmt.where(ts < until)
        return stmt

    def want(*names: str) -> bool:
        return not kinds or bool(kinds.intersection(names))

    sources: list[Select] = []
    if want("register"):
        sources.append(
            bounded(
                select(
                    User.created_at.label("at"),
                    literal("register").label("kind"),
                    User.id.label("user_id"),
                    _s(literal(None)).label("title"),
                    _s(literal(None)).label("detail"),
                ),
                User.created_at,
                User.id,
            )
        )
    auth_kinds = [k for k in FEED_AUTH_EVENTS if not kinds or k in kinds]
    if auth_kinds:
        sources.append(
            bounded(
                select(
                    SecurityEvent.created_at.label("at"),
                    _s(SecurityEvent.event_type).label("kind"),
                    SecurityEvent.user_id.label("user_id"),
                    _s(SecurityEvent.ip).label("title"),
                    _s(SecurityEvent.user_agent).label("detail"),
                ).where(
                    SecurityEvent.event_type.in_(auth_kinds), SecurityEvent.user_id.is_not(None)
                ),
                SecurityEvent.created_at,
                SecurityEvent.user_id,
            )
        )
    if want("attempt"):
        sources.append(
            bounded(
                select(
                    QuestionAttempt.created_at.label("at"),
                    literal("attempt").label("kind"),
                    QuestionAttempt.user_id.label("user_id"),
                    _s(Question.title).label("title"),
                    _s(func.concat(QuestionAttempt.level, ":", QuestionAttempt.hints_used)).label(
                        "detail"
                    ),
                ).join(Question, Question.id == QuestionAttempt.question_id),
                QuestionAttempt.created_at,
                QuestionAttempt.user_id,
            )
        )
    if want("favorite"):
        sources.append(
            bounded(
                select(
                    QuestionFavorite.added_at.label("at"),
                    literal("favorite").label("kind"),
                    QuestionFavorite.user_id.label("user_id"),
                    _s(Question.title).label("title"),
                    _s(literal(None)).label("detail"),
                ).join(Question, Question.id == QuestionFavorite.question_id),
                QuestionFavorite.added_at,
                QuestionFavorite.user_id,
            )
        )
    if want("note"):
        sources.append(
            bounded(
                select(
                    QuestionNote.updated_at.label("at"),
                    literal("note").label("kind"),
                    QuestionNote.user_id.label("user_id"),
                    _s(Question.title).label("title"),
                    _s(func.left(QuestionNote.text, 120)).label("detail"),
                ).join(Question, Question.id == QuestionNote.question_id),
                QuestionNote.updated_at,
                QuestionNote.user_id,
            )
        )
    if want("ai_review"):
        sources.append(
            bounded(
                select(
                    AIReview.created_at.label("at"),
                    literal("ai_review").label("kind"),
                    AIReview.user_id.label("user_id"),
                    _s(Question.title).label("title"),
                    _s(
                        func.concat(
                            AIReview.kind,
                            ":",
                            AIReview.status,
                            ":",
                            func.coalesce(_s(AIReview.score), ""),
                        )
                    ).label("detail"),
                ).outerjoin(Question, Question.id == AIReview.question_id),
                AIReview.created_at,
                AIReview.user_id,
            )
        )
    if want("mock_interview"):
        sources.append(
            bounded(
                select(
                    MockInterview.started_at.label("at"),
                    literal("mock_interview").label("kind"),
                    MockInterview.user_id.label("user_id"),
                    _s(Company.name).label("title"),
                    _s(
                        func.concat(
                            MockInterview.grade,
                            ":",
                            func.coalesce(
                                _s(func.to_char(MockInterview.finished_at, "YYYY-MM-DD HH24:MI")),
                                "",
                            ),
                        )
                    ).label("detail"),
                ).join(Company, Company.id == MockInterview.company_id),
                MockInterview.started_at,
                MockInterview.user_id,
            )
        )
    if want("payment"):
        sources.append(
            bounded(
                select(
                    Payment.created_at.label("at"),
                    literal("payment").label("kind"),
                    Payment.user_id.label("user_id"),
                    _s(Payment.plan_code).label("title"),
                    _s(
                        func.concat(
                            Payment.status, ":", Payment.amount_minor, ":", Payment.currency
                        )
                    ).label("detail"),
                ),
                Payment.created_at,
                Payment.user_id,
            )
        )
    if want("feedback"):
        sources.append(
            bounded(
                select(
                    Feedback.created_at.label("at"),
                    literal("feedback").label("kind"),
                    Feedback.user_id.label("user_id"),
                    _s(Feedback.subject).label("title"),
                    _s(Feedback.feedback_type).label("detail"),
                ),
                Feedback.created_at,
                Feedback.user_id,
            )
        )
    if want("admin_action"):
        sources.append(
            bounded(
                select(
                    AdminAuditLog.created_at.label("at"),
                    literal("admin_action").label("kind"),
                    AdminAuditLog.actor_id.label("user_id"),
                    _s(AdminAuditLog.action).label("title"),
                    _s(AdminAuditLog.entity_id).label("detail"),
                ),
                AdminAuditLog.created_at,
                AdminAuditLog.actor_id,
            )
        )
    return sources


async def activity_feed(
    session: AsyncSession,
    *,
    user_id: UUID | None = None,
    kinds: set[str] | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], bool]:
    """Лента действий, новые сверху. Возвращает (элементы, есть ли ещё)."""
    sources = _activity_sources(user_id, since, until, kinds or set())
    if not sources:
        return [], False
    feed = union_all(*sources).subquery("feed")
    rows = (
        await session.execute(
            select(
                feed.c.at,
                feed.c.kind,
                feed.c.user_id,
                feed.c.title,
                feed.c.detail,
                User.email,
                func.concat(User.first_name, " ", User.last_name).label("user_name"),
            )
            .outerjoin(User, User.id == feed.c.user_id)
            .order_by(feed.c.at.desc())
            .offset(offset)
            .limit(limit + 1)
        )
    ).all()
    items = [
        {
            "at": r.at,
            "kind": r.kind,
            "user_id": r.user_id,
            "user_email": r.email,
            "user_name": r.user_name if r.email else None,
            "title": r.title,
            "detail": r.detail,
        }
        for r in rows[:limit]
    ]
    return items, len(rows) > limit


# ------------------------------------------------------------------ журналы
async def security_events(
    session: AsyncSession,
    *,
    event_type: str | None = None,
    severity: str | None = None,
    user_id: UUID | None = None,
    q: str | None = None,
    since: datetime | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[SecurityEvent], int]:
    conditions = []
    if event_type:
        conditions.append(SecurityEvent.event_type == event_type)
    if severity:
        conditions.append(SecurityEvent.severity == severity)
    if user_id:
        conditions.append(SecurityEvent.user_id == user_id)
    if since:
        conditions.append(SecurityEvent.created_at >= since)
    if q and q.strip():
        pattern = like_pattern(q)
        conditions.append(
            or_(
                SecurityEvent.email.ilike(pattern, escape=ESCAPE_CHAR),
                SecurityEvent.ip.ilike(pattern, escape=ESCAPE_CHAR),
            )
        )
    total = await session.scalar(select(func.count(SecurityEvent.id)).where(*conditions)) or 0
    rows = await session.scalars(
        select(SecurityEvent)
        .where(*conditions)
        .order_by(SecurityEvent.created_at.desc(), SecurityEvent.id)
        .offset(offset)
        .limit(limit)
    )
    return list(rows), total


async def audit_log(
    session: AsyncSession,
    *,
    actor_id: UUID | None = None,
    entity: str | None = None,
    entity_id: str | None = None,
    method: str | None = None,
    q: str | None = None,
    since: datetime | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AdminAuditLog], int]:
    conditions = []
    if actor_id:
        conditions.append(AdminAuditLog.actor_id == actor_id)
    if entity:
        conditions.append(AdminAuditLog.entity == entity)
    if entity_id:
        conditions.append(AdminAuditLog.entity_id == entity_id)
    if method:
        conditions.append(AdminAuditLog.action.startswith(f"{method.upper()} "))
    if since:
        conditions.append(AdminAuditLog.created_at >= since)
    if q and q.strip():
        pattern = like_pattern(q)
        conditions.append(
            or_(
                AdminAuditLog.action.ilike(pattern, escape=ESCAPE_CHAR),
                AdminAuditLog.actor_email.ilike(pattern, escape=ESCAPE_CHAR),
                AdminAuditLog.entity_id.ilike(pattern, escape=ESCAPE_CHAR),
            )
        )
    total = await session.scalar(select(func.count(AdminAuditLog.id)).where(*conditions)) or 0
    rows = await session.scalars(
        select(AdminAuditLog)
        .where(*conditions)
        .order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id)
        .offset(offset)
        .limit(limit)
    )
    return list(rows), total


async def audit_entities(session: AsyncSession) -> list[str]:
    rows = await session.scalars(
        select(AdminAuditLog.entity).distinct().order_by(AdminAuditLog.entity)
    )
    return list(rows)


async def feedback_list(
    session: AsyncSession, *, unread_only: bool = False, limit: int = 50, offset: int = 0
) -> tuple[list[dict[str, Any]], int]:
    conditions = [Feedback.read_at.is_(None)] if unread_only else []
    total = await session.scalar(select(func.count(Feedback.id)).where(*conditions)) or 0
    rows = (
        await session.execute(
            select(
                Feedback,
                User.email,
                func.concat(User.first_name, " ", User.last_name).label("user_name"),
            )
            .outerjoin(User, User.id == Feedback.user_id)
            .where(*conditions)
            .order_by(Feedback.created_at.desc(), Feedback.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    items = []
    for fb, email, name in rows:
        items.append(
            {
                "id": fb.id,
                "created_at": fb.created_at,
                "user_id": fb.user_id,
                "user_email": email,
                "user_name": name if email else None,
                "feedback_type": fb.feedback_type,
                "subject": fb.subject,
                "message": fb.message,
                "sent_at": fb.sent_at,
                "read_at": fb.read_at,
            }
        )
    return items, total


# ------------------------------------------------------------------ обзор
async def _count(session: AsyncSession, stmt) -> int:
    return int(await session.scalar(stmt) or 0)


def _day(column):
    return func.date(func.timezone(TZ, column))


async def _per_day(session: AsyncSession, column, since: datetime, *where, distinct_col=None):
    agg = func.count(distinct(distinct_col)) if distinct_col is not None else func.count()
    rows = await session.execute(
        select(_day(column).label("d"), agg).where(column >= since, *where).group_by("d")
    )
    return {str(d): int(n) for d, n in rows.all()}


async def overview(session: AsyncSession, viewer: User | None = None) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    h24 = now - timedelta(hours=24)
    d7 = now - timedelta(days=7)
    d30 = now - timedelta(days=30)
    login_ok = SecurityEvent.event_type == SecurityEventType.LOGIN_SUCCESS.value
    login_bad = SecurityEvent.event_type.in_(
        [SecurityEventType.LOGIN_FAILED.value, SecurityEventType.MFA_FAILED.value]
    )

    stats: dict[str, Any] = {
        "users_total": await _count(session, select(func.count(User.id))),
        "users_active": await _count(
            session, select(func.count(User.id)).where(User.is_active.is_(True))
        ),
        "users_blocked": await _count(
            session, select(func.count(User.id)).where(User.is_active.is_(False))
        ),
        "admins": await _count(
            session, select(func.count(User.id)).where(User.role == UserRole.ADMIN)
        ),
        "admins_without_mfa": await _count(
            session,
            select(func.count(User.id)).where(
                User.role == UserRole.ADMIN,
                User.is_active.is_(True),
                User.totp_enabled_at.is_(None),
            ),
        ),
        "new_users_7d": await _count(
            session, select(func.count(User.id)).where(User.created_at >= d7)
        ),
        "new_users_30d": await _count(
            session, select(func.count(User.id)).where(User.created_at >= d30)
        ),
        "online_now": await _count(
            session,
            select(func.count(User.id)).where(
                User.last_seen_at >= now - timedelta(minutes=ONLINE_MINUTES)
            ),
        ),
        "active_24h": await _count(
            session, select(func.count(User.id)).where(User.last_seen_at >= h24)
        ),
        "active_7d": await _count(
            session, select(func.count(User.id)).where(User.last_seen_at >= d7)
        ),
        "attempts_24h": await _count(
            session,
            select(func.count(QuestionAttempt.id)).where(QuestionAttempt.created_at >= h24),
        ),
        "ai_reviews_24h": await _count(
            session, select(func.count(AIReview.id)).where(AIReview.created_at >= h24)
        ),
        "mock_interviews_7d": await _count(
            session, select(func.count(MockInterview.id)).where(MockInterview.started_at >= d7)
        ),
        "feedback_unread": await _count(
            session, select(func.count(Feedback.id)).where(Feedback.read_at.is_(None))
        ),
        "failed_logins_24h": await _count(
            session,
            select(func.count(SecurityEvent.id)).where(login_bad, SecurityEvent.created_at >= h24),
        ),
        "locked_accounts": await _count(
            session, select(func.count(User.id)).where(User.locked_until > now)
        ),
        "critical_events_24h": await _count(
            session,
            select(func.count(SecurityEvent.id)).where(
                SecurityEvent.severity == "critical", SecurityEvent.created_at >= h24
            ),
        ),
        "critical_unreviewed": await _count(
            session,
            select(func.count(SecurityEvent.id)).where(
                SecurityEvent.severity == "critical",
                *(
                    [SecurityEvent.created_at > viewer.security_reviewed_at]
                    if viewer is not None and viewer.security_reviewed_at is not None
                    else []
                ),
            ),
        ),
        "security_reviewed_at": viewer.security_reviewed_at if viewer is not None else None,
        "admin_actions_24h": await _count(
            session,
            select(func.count(AdminAuditLog.id)).where(AdminAuditLog.created_at >= h24),
        ),
        "active_subscriptions": await _count(
            session,
            select(func.count(Subscription.id)).where(
                Subscription.status.in_(LIVE_SUBSCRIPTION_STATUSES),
                Subscription.current_period_end > now,
            ),
        ),
        "questions_total": await _count(session, select(func.count(Question.id))),
        "questions_published": await _count(
            session, select(func.count(Question.id)).where(Question.is_published.is_(True))
        ),
    }

    # --- графики за 30 дней (дни по Москве)
    start_day = (
        await session.scalar(select(func.date(func.timezone(TZ, func.now()))))
    ) - timedelta(days=SERIES_DAYS - 1)
    since = now - timedelta(days=SERIES_DAYS + 1)
    registrations = await _per_day(session, User.created_at, since)
    attempts = await _per_day(session, QuestionAttempt.created_at, since)
    logins = await _per_day(session, SecurityEvent.created_at, since, login_ok)
    failed = await _per_day(session, SecurityEvent.created_at, since, login_bad)

    activity = union_all(
        select(QuestionAttempt.user_id.label("uid"), QuestionAttempt.created_at.label("at")),
        select(AIReview.user_id, AIReview.created_at),
        select(MockInterview.user_id, MockInterview.started_at),
        select(SecurityEvent.user_id, SecurityEvent.created_at).where(
            login_ok, SecurityEvent.user_id.is_not(None)
        ),
    ).subquery("act")
    active_rows = await session.execute(
        select(_day(activity.c.at).label("d"), func.count(distinct(activity.c.uid)))
        .where(activity.c.at >= since)
        .group_by("d")
    )
    active = {str(d): int(n) for d, n in active_rows.all()}

    series = []
    for i in range(SERIES_DAYS):
        day = str(start_day + timedelta(days=i))
        series.append(
            {
                "day": day,
                "registrations": registrations.get(day, 0),
                "active_users": active.get(day, 0),
                "attempts": attempts.get(day, 0),
                "logins": logins.get(day, 0),
                "failed_logins": failed.get(day, 0),
            }
        )
    stats["series"] = series
    return stats


# ------------------------------------------------------------------ карточка пользователя
async def user_details(session: AsyncSession, user: User) -> dict[str, Any]:
    uid = user.id
    d7 = datetime.now(timezone.utc) - timedelta(days=7)
    stats = {
        "attempts_total": await _count(
            session, select(func.count(QuestionAttempt.id)).where(QuestionAttempt.user_id == uid)
        ),
        "attempts_7d": await _count(
            session,
            select(func.count(QuestionAttempt.id)).where(
                QuestionAttempt.user_id == uid, QuestionAttempt.created_at >= d7
            ),
        ),
        "questions_completed": await _count(
            session,
            select(func.count(QuestionCompletion.id)).where(QuestionCompletion.user_id == uid),
        ),
        "favorites": await _count(
            session,
            select(func.count(QuestionFavorite.id)).where(QuestionFavorite.user_id == uid),
        ),
        "notes": await _count(
            session, select(func.count(QuestionNote.id)).where(QuestionNote.user_id == uid)
        ),
        "ai_reviews": await _count(
            session, select(func.count(AIReview.id)).where(AIReview.user_id == uid)
        ),
        "mock_interviews": await _count(
            session, select(func.count(MockInterview.id)).where(MockInterview.user_id == uid)
        ),
        "feedback": await _count(
            session, select(func.count(Feedback.id)).where(Feedback.user_id == uid)
        ),
    }
    subscription = await session.scalar(
        select(Subscription.plan_code)
        .where(
            and_(
                Subscription.user_id == uid,
                Subscription.status.in_(LIVE_SUBSCRIPTION_STATUSES),
                Subscription.current_period_end > func.now(),
            )
        )
        .order_by(Subscription.current_period_end.desc())
        .limit(1)
    )
    recent_security, _ = await security_events(session, user_id=uid, limit=20)
    recent_activity, _ = await activity_feed(session, user_id=uid, limit=30)
    # действия админов над этим пользователем
    admin_actions = await session.scalars(
        select(AdminAuditLog)
        .where(AdminAuditLog.entity_id == str(uid))
        .order_by(AdminAuditLog.created_at.desc())
        .limit(20)
    )
    return {
        "id": user.id,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "role": user.role.value,
        "is_active": user.is_active,
        "email_verified": user.email_verified,
        "created_at": user.created_at,
        "last_login": user.last_login,
        "last_seen_at": user.last_seen_at,
        "last_seen_ip": user.last_seen_ip,
        "failed_login_attempts": user.failed_login_attempts or 0,
        "locked_until": user.locked_until,
        "mfa_enabled": user.mfa_enabled,
        "subscription": subscription,
        "stats": stats,
        "recent_security": recent_security,
        "recent_activity": recent_activity,
        "recent_admin_actions": list(admin_actions),
    }
