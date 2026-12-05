"""Собеседование «как в компании X на грейд Y»: план, ответы, отчёт и история."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

Grade = Literal["junior", "middle", "senior"]
TimerMode = Literal["off", "soft", "strict"]
Source = Literal["company", "bank"]
SelfMark = Literal["knew", "partial", "missed"]
Verdict = Literal["pass", "borderline", "fail"]


class MockInterviewCreate(BaseModel):
    grade: Grade
    timer_mode: TimerMode = "soft"
    follow_ups: bool = True


class GradePreset(BaseModel):
    grade: Grade
    questions: int
    minutes: int
    question_minutes: int
    pass_score: float


class MockInterviewPreview(BaseModel):
    """Состав собеседования до старта: сколько своих вопросов компании и сколько похожих."""

    preset: GradePreset
    total: int
    company_count: int = Field(description="Вопросов из тех, что спрашивала компания")
    bank_count: int = Field(description="Похожих вопросов из общего банка")
    behavioral: bool = Field(description="Последний вопрос — поведенческий")
    company_questions_total: int


class FollowUpBrief(BaseModel):
    question: str
    score: int
    skipped: bool


class MockQuestionOut(BaseModel):
    question_id: UUID
    position: int
    source: Source
    title: str
    slug: str
    difficulty: str
    category: str | None
    topic: str
    review_id: UUID | None
    score: int | None = Field(description="Итог по вопросу 0..10 (null — нет оценки)")
    main_score: int | None = Field(description="Оценка ИИ основного ответа")
    follow_ups: list[FollowUpBrief]
    self_mark: SelfMark | None
    self_assessed: bool = Field(description="Балл — самооценка, а не ИИ или конструктор")
    answered: bool
    revealed: bool
    seconds_spent: int
    overtime: bool
    gaps: list[str]


class MockInterviewOut(BaseModel):
    id: UUID
    company_id: UUID
    company_name: str
    grade: Grade
    timer_mode: TimerMode
    follow_ups: bool
    question_seconds: int
    total_seconds: int
    extra_seconds: int
    started_at: datetime
    finished_at: datetime | None
    questions: list[MockQuestionOut]


class MockAnswerUpdate(BaseModel):
    """Итог по вопросу с клиента. Балл ИИ сервер берёт из ``ai_reviews`` по ``review_id``."""

    review_id: UUID | None = None
    score: int | None = Field(default=None, ge=0, le=10, description="Конструктор или самооценка")
    self_mark: SelfMark | None = None
    answered: bool = False
    revealed: bool = False
    seconds_spent: int = Field(default=0, ge=0, le=6 * 3600)
    overtime: bool = False
    gaps: list[str] = Field(default_factory=list, max_length=8)

    @field_validator("gaps")
    @classmethod
    def trim_gaps(cls, value: list[str]) -> list[str]:
        return [g.strip()[:300] for g in value if g.strip()][:3]


class TopicScore(BaseModel):
    topic: str
    average: float
    count: int


class MockReport(BaseModel):
    interview: MockInterviewOut
    verdict: Verdict
    pass_score: float
    average: float = Field(description="Средний итог; вопрос без оценки считается как 0")
    answered: int
    scored: int
    self_assessed: int
    duration_seconds: int = Field(description="Время на ответы (сумма по вопросам)")
    time_limit_seconds: int
    overtime_questions: int
    company_count: int
    bank_count: int
    weak_topics: list[TopicScore]
    strong_topics: list[TopicScore]
    to_repeat: list[MockQuestionOut] = Field(description="Вопросы с итогом ниже 7 и без оценки")


class MockInterviewSummary(BaseModel):
    id: UUID
    grade: Grade
    started_at: datetime
    finished_at: datetime | None
    total: int
    answered: int
    average: float
    verdict: Verdict
