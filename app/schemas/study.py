"""Удобства для регулярных занятий: заметки, цель на день и серия, история оценок."""

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.db.models.question_utils import NOTE_MAX_LENGTH
from app.schemas.question_completion import MasteryLevel

DAILY_GOAL_MAX = 100


class NoteRequest(BaseModel):
    """Текст заметки; пустая строка удаляет заметку."""

    text: str = Field(max_length=NOTE_MAX_LENGTH)


class NoteResponse(BaseModel):
    question_id: UUID
    text: str = Field(description="Текст заметки; пустая строка — заметки нет")
    updated_at: datetime | None = None


class NotesListResponse(BaseModel):
    """Все заметки пользователя (только по видимым ему вопросам), свежие сверху."""

    items: list[NoteResponse]


class DailyGoalRequest(BaseModel):
    daily_goal: int | None = Field(
        ge=1, le=DAILY_GOAL_MAX, description="Сколько вопросов оценить за день; null — без цели"
    )


class StudyDay(BaseModel):
    date: date
    count: int = Field(description="Сколько разных вопросов оценено в этот день")


class StreakResponse(BaseModel):
    """Цель на день и серия. День — по Москве, как у интервальных повторений."""

    daily_goal: int | None
    today_count: int = Field(description="Разных вопросов, оценённых сегодня")
    streak: int = Field(
        description="Дней подряд с хотя бы одной оценкой; если сегодня ещё не занимались, "
        "серия считается до вчера и не прерывается до конца дня"
    )
    best_streak: int
    active_today: bool
    days: list[StudyDay] = Field(description="Последние 14 дней, от старых к сегодняшнему")


class AttemptItem(BaseModel):
    level: MasteryLevel
    created_at: datetime
    ai_score: int | None = Field(
        default=None, description="Балл ИИ-проверки (0..10), после которой поставлена оценка"
    )


class QuestionHistoryResponse(BaseModel):
    """Все засчитанные оценки вопроса пользователем, от первой к последней."""

    items: list[AttemptItem]


class ActivityDay(BaseModel):
    date: date
    count: int = Field(description="Разных вопросов, оценённых в этот день")
    passed: int = Field(description="Из них с оценкой «Прошёл»")
    partial: int
    failed: int


class ActivityResponse(BaseModel):
    """Аналитика занятий для профиля. День — по Москве."""

    days: list[ActivityDay] = Field(description="Последние 182 дня, от старых к сегодняшнему")
    total_attempts: int = Field(description="Всего оценок за всё время")
    rated_questions: int = Field(description="Разных вопросов, оценённых хотя бы раз")
    active_days: int = Field(description="Дней с хотя бы одной оценкой за всё время")
    ai_reviews: int = Field(description="Завершённых ИИ-проверок с баллом")
    ai_avg_score: float | None = Field(description="Средний балл ИИ-проверок (0..10)")
    member_since: date
