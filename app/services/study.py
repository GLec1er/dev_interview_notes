"""Удобства для регулярных занятий: заметки к вопросам, цель на день и серия, история оценок."""

from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.db.models.ai_review import AIReview
from app.db.models.auth import User
from app.db.models.question import Question
from app.db.models.question_utils import QuestionAttempt, QuestionNote
from app.repositories.question import visible_questions_clause
from app.schemas.study import (
    ActivityDay,
    ActivityResponse,
    AttemptItem,
    NoteResponse,
    StreakResponse,
    StudyDay,
)
from app.services.spaced_repetition import REVIEW_TZ

#: Сколько дней показывать в полоске активности.
RECENT_DAYS = 14
#: Окно аналитики профиля: 26 недель (тепловая карта и недельный график).
ACTIVITY_DAYS = 182
#: ИИ-проверка относится к оценке, если оценка поставлена не позже чем через столько после неё
#: (проверка пишется до запроса к модели, оценка — сразу после ответа).
AI_MATCH_WINDOW = timedelta(minutes=10)


async def _ensure_visible(session: AsyncSession, question_id: UUID, user: User) -> None:
    found = await session.scalar(
        select(Question.id).where(Question.id == question_id, visible_questions_clause(user))
    )
    if found is None:
        raise NotFoundError("Вопрос не найден")


# ==================== Заметки ====================


async def list_notes(session: AsyncSession, user: User) -> list[NoteResponse]:
    rows = await session.execute(
        select(QuestionNote.question_id, QuestionNote.text, QuestionNote.updated_at)
        .join(Question, Question.id == QuestionNote.question_id)
        .where(QuestionNote.user_id == user.id, visible_questions_clause(user))
        .order_by(QuestionNote.updated_at.desc())
    )
    return [NoteResponse(question_id=q, text=t, updated_at=u) for q, t, u in rows]


async def save_note(
    session: AsyncSession, user: User, question_id: UUID, text: str
) -> NoteResponse:
    """Сохранить заметку; пустой текст (или одни пробелы) удаляет её. Невидимый вопрос — 404."""
    await _ensure_visible(session, question_id, user)
    text = text.strip()
    if not text:
        await session.execute(
            delete(QuestionNote).where(
                QuestionNote.user_id == user.id, QuestionNote.question_id == question_id
            )
        )
        return NoteResponse(question_id=question_id, text="", updated_at=None)
    now = datetime.now(timezone.utc)
    stmt = pg_insert(QuestionNote).values(
        user_id=user.id, question_id=question_id, text=text, updated_at=now
    )
    await session.execute(
        stmt.on_conflict_do_update(
            constraint="uq_user_question_note",
            set_={"text": stmt.excluded.text, "updated_at": stmt.excluded.updated_at},
        )
    )
    return NoteResponse(question_id=question_id, text=text, updated_at=now)


# ==================== Цель на день и серия ====================


def moscow_today(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).astimezone(REVIEW_TZ).date()


def compute_streak(counts: dict[date, int], today: date, daily_goal: int | None) -> StreakResponse:
    """Серия и полоска активности по числу оценённых вопросов за каждый день."""
    active = {d for d, n in counts.items() if n > 0}
    day = today if today in active else today - timedelta(days=1)
    streak = 0
    while day in active:
        streak += 1
        day -= timedelta(days=1)

    best = run = 0
    prev: date | None = None
    for d in sorted(active):
        run = run + 1 if prev is not None and d - prev == timedelta(days=1) else 1
        best = max(best, run)
        prev = d

    recent = [today - timedelta(days=i) for i in range(RECENT_DAYS - 1, -1, -1)]
    return StreakResponse(
        daily_goal=daily_goal,
        today_count=counts.get(today, 0),
        streak=streak,
        best_streak=best,
        active_today=today in active,
        days=[StudyDay(date=d, count=counts.get(d, 0)) for d in recent],
    )


async def get_streak(
    session: AsyncSession, user: User, now: datetime | None = None
) -> StreakResponse:
    day = func.date(func.timezone(REVIEW_TZ.key, QuestionAttempt.created_at)).label("day")
    rows = await session.execute(
        select(day, func.count(QuestionAttempt.question_id.distinct()))
        .where(QuestionAttempt.user_id == user.id)
        .group_by(day)
    )
    counts = {d: n for d, n in rows}
    return compute_streak(counts, moscow_today(now), user.daily_goal)


async def set_daily_goal(session: AsyncSession, user: User, goal: int | None) -> StreakResponse:
    await session.execute(update(User).where(User.id == user.id).values(daily_goal=goal))
    user.daily_goal = goal
    return await get_streak(session, user)


# ==================== Аналитика профиля ====================


async def get_activity(
    session: AsyncSession, user: User, now: datetime | None = None
) -> ActivityResponse:
    """Оценки по дням за полгода, итоги за всё время и средний балл ИИ — три запроса."""
    today = moscow_today(now)
    since = today - timedelta(days=ACTIVITY_DAYS - 1)
    day = func.date(func.timezone(REVIEW_TZ.key, QuestionAttempt.created_at)).label("day")
    qid = QuestionAttempt.question_id
    level = QuestionAttempt.level
    rows = await session.execute(
        select(
            day,
            func.count(qid.distinct()),
            func.count(qid.distinct()).filter(level == "passed"),
            func.count(qid.distinct()).filter(level == "partial"),
            func.count(qid.distinct()).filter(level == "failed"),
        )
        .where(QuestionAttempt.user_id == user.id, day >= since)
        .group_by(day)
    )
    by_day = {d: (n, p, pa, f) for d, n, p, pa, f in rows}

    total, rated, active = (
        await session.execute(
            select(func.count(), func.count(qid.distinct()), func.count(day.distinct())).where(
                QuestionAttempt.user_id == user.id
            )
        )
    ).one()
    reviews, avg = (
        await session.execute(
            select(func.count(), func.avg(AIReview.score)).where(
                AIReview.user_id == user.id,
                AIReview.kind == "answer",
                AIReview.status == "completed",
                AIReview.score.is_not(None),
            )
        )
    ).one()

    days = []
    for i in range(ACTIVITY_DAYS):
        d = since + timedelta(days=i)
        n, p, pa, f = by_day.get(d, (0, 0, 0, 0))
        days.append(ActivityDay(date=d, count=n, passed=p, partial=pa, failed=f))
    created = user.created_at.astimezone(REVIEW_TZ).date() if user.created_at else today
    return ActivityResponse(
        days=days,
        total_attempts=total,
        rated_questions=rated,
        active_days=active,
        ai_reviews=reviews,
        ai_avg_score=round(float(avg), 1) if avg is not None else None,
        member_since=created,
    )


# ==================== История оценок ====================


def attach_ai_scores(
    attempts: list[tuple[str, datetime]], reviews: list[tuple[int, datetime]]
) -> list[AttemptItem]:
    """К каждой оценке — балл последней ИИ-проверки перед ней (в окне, после прошлой оценки).

    Оба списка отсортированы по времени. Проверка без последующей оценки (та же оценка до срока,
    часть задачи в конструкторе) в историю не попадает.
    """
    items: list[AttemptItem] = []
    prev_at: datetime | None = None
    for level, at in attempts:
        candidates = [
            score
            for score, reviewed_at in reviews
            if reviewed_at <= at
            and at - reviewed_at <= AI_MATCH_WINDOW
            and (prev_at is None or reviewed_at > prev_at)
        ]
        items.append(
            AttemptItem(level=level, created_at=at, ai_score=candidates[-1] if candidates else None)
        )
        prev_at = at
    return items


async def get_history(session: AsyncSession, user: User, question_id: UUID) -> list[AttemptItem]:
    await _ensure_visible(session, question_id, user)
    attempts = (
        await session.execute(
            select(QuestionAttempt.level, QuestionAttempt.created_at)
            .where(QuestionAttempt.user_id == user.id, QuestionAttempt.question_id == question_id)
            .order_by(QuestionAttempt.created_at)
        )
    ).all()
    if not attempts:
        return []
    reviews = (
        await session.execute(
            select(AIReview.score, AIReview.created_at)
            .where(
                AIReview.user_id == user.id,
                AIReview.question_id == question_id,
                AIReview.status == "completed",
                AIReview.score.is_not(None),
            )
            .order_by(AIReview.created_at)
        )
    ).all()
    return attach_ai_scores([tuple(a) for a in attempts], [tuple(r) for r in reviews])
