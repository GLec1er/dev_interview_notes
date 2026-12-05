"""Интервальные повторения: когда вопрос снова пора повторить.

Правила:

- «Не прошёл» — повторить завтра, «Частично» — через 3 дня; серия успешных ответов обнуляется.
- «Прошёл» — следующая ступень серии: 7 → 21 → 60 → 150 дней (дальше 150).
- Повторение назначается на начало дня по Москве: вопрос, отмеченный вечером, появится
  в «На сегодня» с утра нужного дня, а не в тот же час.
- Та же оценка до срока ничего не меняет (двойной клик, повторная проверка ИИ):
  серия не растёт от того, что вопрос открыли дважды за день.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

PASSED, PARTIAL, FAILED = "passed", "partial", "failed"

REVIEW_TZ = ZoneInfo("Europe/Moscow")
#: Интервалы для «Прошёл» по номеру ступени (1-я успешная отметка — 7 дней).
PASSED_INTERVALS_DAYS = (7, 21, 60, 150)
RESET_INTERVAL_DAYS = {PARTIAL: 3, FAILED: 1}


@dataclass(frozen=True)
class ReviewState:
    """Состояние вопроса у пользователя: оценка, ступень серии и срок повторения."""

    level: str
    stage: int
    next_review_at: datetime | None


def review_day(now: datetime, days: int) -> datetime:
    """Начало дня (по Москве) через ``days`` дней от ``now``, в UTC."""
    local = now.astimezone(REVIEW_TZ) + timedelta(days=days)
    start = local.replace(hour=0, minute=0, second=0, microsecond=0)
    return start.astimezone(timezone.utc)


def is_due(state: ReviewState, now: datetime) -> bool:
    return state.next_review_at is None or state.next_review_at <= now


def schedule(prev: ReviewState | None, level: str, now: datetime) -> ReviewState | None:
    """Новое состояние после оценки ``level`` или ``None``, если оценка ничего не меняет."""
    if prev is not None and prev.level == level and not is_due(prev, now):
        return None
    if level == PASSED:
        streak = prev.stage if prev is not None and prev.level == PASSED else 0
        stage = min(streak + 1, len(PASSED_INTERVALS_DAYS))
        days = PASSED_INTERVALS_DAYS[stage - 1]
        return ReviewState(PASSED, stage, review_day(now, days))
    return ReviewState(level, 0, review_day(now, RESET_INTERVAL_DAYS[level]))
