"""Собеседование «как в компании X на грейд Y».

Подбор вопросов: сначала вопросы самой компании под нужную сложность (приоритет — ещё не
отвеченные, затем слабые), при нехватке — соседняя сложность, затем похожие вопросы из
общего банка по тем же категориям. У Middle и Senior последний вопрос — поведенческий.
Данные о вопросах компаний редкие (медиана 6 вопросов, почти все — алгоритмы), поэтому
источник каждого вопроса хранится и честно показывается: «свой» или «похожий».

Отчёт считается на лету из ``mock_interview_questions`` и ``ai_reviews``: итог вопроса с ИИ
сервер берёт из проверки и её уточнений (клиенту не доверяем), балл конструктора и
самооценку — с клиента.
"""

from __future__ import annotations

import random
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.db.models.ai_review import AIReview
from app.db.models.auth import User
from app.db.models.mock_interview import MockInterview, MockInterviewQuestion
from app.db.models.question import Category, Company, Question, QuestionCompany, RoadmapItem
from app.db.models.question_utils import QuestionCompletion
from app.schemas.mock_interview import (
    FollowUpBrief,
    GradePreset,
    MockAnswerUpdate,
    MockInterviewCreate,
    MockInterviewOut,
    MockInterviewPreview,
    MockInterviewSummary,
    MockQuestionOut,
    MockReport,
    TopicScore,
)
from app.services.ai_review import thread_score
from app.services.hints import cap_score

BEHAVIORAL = "behavioral"
DIFFICULTIES = ("easy", "medium", "hard")
# Если вопросов нужной сложности не хватает — в каком порядке брать соседние
FALLBACK = {
    "easy": ("easy", "medium", "hard"),
    "medium": ("medium", "easy", "hard"),
    "hard": ("hard", "medium", "easy"),
}
SELF_SCORE = {"knew": 9, "partial": 6, "missed": 2}
WEAK_TOPIC = 7.0
EXTEND_SECONDS = 600
MAX_EXTRA_SECONDS = 3 * EXTEND_SECONDS
HISTORY_LIMIT = 20


@dataclass(frozen=True)
class Preset:
    questions: int
    minutes: int
    question_minutes: int
    pass_score: float
    # технические вопросы по сложности; поведенческий, если есть, идёт последним сверх них
    mix: tuple[tuple[str, int], ...]
    behavioral: str | None


PRESETS: dict[str, Preset] = {
    "junior": Preset(6, 45, 5, 6.0, (("easy", 3), ("medium", 3)), None),
    "middle": Preset(7, 60, 6, 7.0, (("easy", 1), ("medium", 3), ("hard", 2)), "medium"),
    "senior": Preset(7, 75, 8, 7.5, (("medium", 2), ("hard", 4)), "hard"),
}


def preset_out(grade: str) -> GradePreset:
    p = PRESETS[grade]
    return GradePreset(
        grade=grade,  # type: ignore[arg-type]
        questions=p.questions,
        minutes=p.minutes,
        question_minutes=p.question_minutes,
        pass_score=p.pass_score,
    )


# ==================== Подбор вопросов ====================


@dataclass(frozen=True)
class Candidate:
    id: UUID
    difficulty: str
    category: str
    tier: int  # 0 — ещё не отвечал, 1 — слабый, 2 — освоен


@dataclass(frozen=True)
class Picked:
    id: UUID
    difficulty: str
    source: str
    behavioral: bool


def _diff(value: Any) -> str:
    return str(getattr(value, "value", value))


def pick_plan(
    grade: str,
    company: list[Candidate],
    bank: list[Candidate],
    rng: random.Random,
) -> list[Picked]:
    """План собеседования из пулов компании и банка. Чистая функция — проверяется тестами."""
    preset = PRESETS[grade]
    used: set[UUID] = set()
    order = {c.id: (c.tier, rng.random()) for c in [*company, *bank]}

    def take(pool: list[Candidate], difficulties: tuple[str, ...], n: int) -> list[Candidate]:
        out: list[Candidate] = []
        for d in difficulties:
            options = sorted(
                (c for c in pool if c.difficulty == d and c.id not in used),
                key=lambda c: order[c.id],
            )
            for c in options[: n - len(out)]:
                used.add(c.id)
                out.append(c)
            if len(out) == n:
                break
        return out

    tech_company = [c for c in company if c.category != BEHAVIORAL]
    tech_bank = [c for c in bank if c.category != BEHAVIORAL]
    need = dict(preset.mix)
    tech: list[Picked] = []
    # проходы: своя точная сложность → своя соседняя → банк точной → банк соседней;
    # так сложный вопрос компании не уйдёт в слот среднего, пока его ждёт слот сложного
    for pool, source, neighbours in (
        (tech_company, "company", False),
        (tech_company, "company", True),
        (tech_bank, "bank", False),
        (tech_bank, "bank", True),
    ):
        for difficulty, _ in preset.mix:
            if need[difficulty] <= 0:
                continue
            order_ = FALLBACK[difficulty][1:] if neighbours else (difficulty,)
            got = take(pool, order_, need[difficulty])
            need[difficulty] -= len(got)
            tech += [Picked(c.id, c.difficulty, source, False) for c in got]
    rank = {d: i for i, d in enumerate(DIFFICULTIES)}
    # как на живом собеседовании: от разминки к сложному
    tech.sort(key=lambda p: rank.get(p.difficulty, 1))

    if preset.behavioral:
        prefer = FALLBACK[preset.behavioral]
        own = take([c for c in company if c.category == BEHAVIORAL], prefer, 1)
        if own:
            tech.append(Picked(own[0].id, own[0].difficulty, "company", True))
        else:
            similar = take([c for c in bank if c.category == BEHAVIORAL], prefer, 1)
            if similar:
                tech.append(Picked(similar[0].id, similar[0].difficulty, "bank", True))
    return tech


async def _candidates(
    session: AsyncSession, user: User, company_id: UUID
) -> tuple[list[Candidate], list[Candidate]]:
    """Опубликованные вопросы компании и банк похожих: те же категории плюс поведенческие."""
    levels = dict(
        (
            await session.execute(
                select(QuestionCompletion.question_id, QuestionCompletion.level).where(
                    QuestionCompletion.user_id == user.id
                )
            )
        ).all()
    )

    def tier(qid: UUID) -> int:
        level = levels.get(qid)
        return 0 if level is None else 2 if level == "passed" else 1

    base = (
        select(Question.id, Question.difficulty, Category.slug)
        .join(Category, Category.id == Question.category_id)
        .where(Question.is_published.is_(True), Category.is_active.is_(True))
    )
    own_rows = (
        await session.execute(
            base.join(QuestionCompany, QuestionCompany.question_id == Question.id).where(
                QuestionCompany.company_id == company_id
            )
        )
    ).all()
    company = [Candidate(r[0], _diff(r[1]), r[2], tier(r[0])) for r in own_rows]
    own_ids = {c.id for c in company}
    categories = {c.category for c in company if c.category != BEHAVIORAL}
    bank_rows = (await session.execute(base)).all()
    bank = [
        Candidate(r[0], _diff(r[1]), r[2], tier(r[0]))
        for r in bank_rows
        if r[0] not in own_ids and (not categories or r[2] in categories or r[2] == BEHAVIORAL)
    ]
    return company, bank


async def _company(session: AsyncSession, company_id: UUID) -> Company:
    company = await session.get(Company, company_id)
    if company is None or not company.is_active:
        raise NotFoundError(f"Компания с ID {company_id} не найдена")
    return company


async def preview(
    session: AsyncSession,
    user: User,
    company_id: UUID,
    grade: str,
    rng: random.Random | None = None,
) -> MockInterviewPreview:
    await _company(session, company_id)
    company, bank = await _candidates(session, user, company_id)
    plan = pick_plan(grade, company, bank, rng or random.Random())
    return MockInterviewPreview(
        preset=preset_out(grade),
        total=len(plan),
        company_count=sum(p.source == "company" for p in plan),
        bank_count=sum(p.source == "bank" for p in plan),
        behavioral=any(p.behavioral for p in plan),
        company_questions_total=len(company),
    )


async def create(
    session: AsyncSession,
    user: User,
    company_id: UUID,
    body: MockInterviewCreate,
    rng: random.Random | None = None,
) -> MockInterviewOut:
    await _company(session, company_id)
    company, bank = await _candidates(session, user, company_id)
    plan = pick_plan(body.grade, company, bank, rng or random.Random())
    if not plan:
        raise ConflictError("Для собеседования не нашлось ни одного вопроса")
    preset = PRESETS[body.grade]
    interview = MockInterview(
        user_id=user.id,
        company_id=company_id,
        grade=body.grade,
        timer_mode=body.timer_mode,
        follow_ups=body.follow_ups,
        question_seconds=preset.question_minutes * 60,
        total_seconds=preset.minutes * 60,
        extra_seconds=0,
    )
    session.add(interview)
    await session.flush()
    session.add_all(
        MockInterviewQuestion(
            interview_id=interview.id,
            question_id=p.id,
            position=i,
            source=p.source,
            answered=False,
            revealed=False,
            seconds_spent=0,
            overtime=False,
        )
        for i, p in enumerate(plan)
    )
    await session.commit()
    return await get(session, user, interview.id)


# ==================== Чтение и ответы ====================


async def _own(session: AsyncSession, user: User, interview_id: UUID) -> MockInterview:
    interview = await session.get(MockInterview, interview_id)
    if interview is None or interview.user_id != user.id:
        raise NotFoundError("Собеседование не найдено")
    return interview


async def _topics(session: AsyncSession, ids: list[UUID]) -> dict[UUID, str]:
    """Тема вопроса для отчёта: название шага роадмапа, где он есть."""
    wanted = {str(i) for i in ids}
    rows = (
        await session.execute(
            select(RoadmapItem.title, RoadmapItem.question_ids)
            .where(RoadmapItem.title.is_not(None))
            .order_by(RoadmapItem.roadmap_id, RoadmapItem.order)
        )
    ).all()
    topics: dict[UUID, str] = {}
    for title, qids in rows:
        for qid in qids or []:
            if qid in wanted and UUID(qid) not in topics:
                topics[UUID(qid)] = title
    return topics


async def _threads(
    session: AsyncSession, review_ids: list[UUID]
) -> dict[UUID, tuple[AIReview | None, list[FollowUpBrief]]]:
    """Завершённая проверка ИИ (None — не завершена) и её уточнения по каждому id."""
    if not review_ids:
        return {}
    rows = (
        (
            await session.execute(
                select(AIReview)
                .where((AIReview.id.in_(review_ids)) | (AIReview.parent_id.in_(review_ids)))
                .order_by(AIReview.created_at, AIReview.id)
            )
        )
        .scalars()
        .all()
    )
    roots = {r.id: r for r in rows if r.id in review_ids}
    children: dict[UUID, list[AIReview]] = defaultdict(list)
    for r in rows:
        if r.parent_id in roots and r.status in ("completed", "skipped"):
            children[r.parent_id].append(r)
    out: dict[UUID, tuple[AIReview | None, list[FollowUpBrief]]] = {}
    for rid, root in roots.items():
        question = root.follow_up
        briefs: list[FollowUpBrief] = []
        for child in children[rid]:
            if question is None:
                break
            briefs.append(
                FollowUpBrief(
                    question=question, score=child.score or 0, skipped=child.status == "skipped"
                )
            )
            question = child.follow_up
        out[rid] = (root if root.status == "completed" else None, briefs)
    return out


async def _questions_out(session: AsyncSession, interview: MockInterview) -> list[MockQuestionOut]:
    rows = (
        await session.execute(
            select(
                MockInterviewQuestion,
                Question.title,
                Question.slug,
                Question.difficulty,
                Category.name,
            )
            .join(Question, Question.id == MockInterviewQuestion.question_id)
            .outerjoin(Category, Category.id == Question.category_id)
            .where(MockInterviewQuestion.interview_id == interview.id)
            .order_by(MockInterviewQuestion.position)
        )
    ).all()
    topics = await _topics(session, [r[0].question_id for r in rows])
    threads = await _threads(session, [r[0].review_id for r in rows if r[0].review_id])
    out: list[MockQuestionOut] = []
    for item, title, slug, difficulty, category in rows:
        root, follow_ups = threads.get(item.review_id, (None, [])) if item.review_id else (None, [])
        self_assessed = False
        # балл ИИ — под потолком за подсказки, уточнения его не поднимают
        main = cap_score(root.score or 0, root.hints or 0) if root is not None else None
        if root is not None:
            score: int | None = thread_score(root, [f.score for f in follow_ups])
        elif item.score is not None:
            score = item.score
        elif item.self_mark in SELF_SCORE:
            score, self_assessed = SELF_SCORE[item.self_mark], True
        elif item.revealed:
            score = 0
        else:
            score = None
        out.append(
            MockQuestionOut(
                question_id=item.question_id,
                position=item.position,
                source=item.source,  # type: ignore[arg-type]
                title=title,
                slug=slug,
                difficulty=_diff(difficulty),
                category=category,
                topic=topics.get(item.question_id) or category or "Без темы",
                review_id=item.review_id,
                score=score,
                main_score=main,
                follow_ups=follow_ups,
                self_mark=item.self_mark,  # type: ignore[arg-type]
                self_assessed=self_assessed,
                answered=item.answered or score is not None,
                revealed=item.revealed,
                seconds_spent=item.seconds_spent,
                overtime=item.overtime,
                gaps=list(item.gaps or []),
            )
        )
    return out


async def _out(session: AsyncSession, interview: MockInterview) -> MockInterviewOut:
    company = await session.get(Company, interview.company_id)
    return MockInterviewOut(
        id=interview.id,
        company_id=interview.company_id,
        company_name=company.name if company else "",
        grade=interview.grade,  # type: ignore[arg-type]
        timer_mode=interview.timer_mode,  # type: ignore[arg-type]
        follow_ups=interview.follow_ups,
        question_seconds=interview.question_seconds,
        total_seconds=interview.total_seconds,
        extra_seconds=interview.extra_seconds,
        started_at=interview.started_at,
        finished_at=interview.finished_at,
        questions=await _questions_out(session, interview),
    )


async def get(session: AsyncSession, user: User, interview_id: UUID) -> MockInterviewOut:
    return await _out(session, await _own(session, user, interview_id))


def _ensure_open(interview: MockInterview) -> None:
    """После завершения отчёт зафиксирован: ни итоги, ни время уже не меняются."""
    if interview.finished_at is not None:
        raise ConflictError("Собеседование уже завершено")


async def save_answer(
    session: AsyncSession, user: User, interview_id: UUID, question_id: UUID, body: MockAnswerUpdate
) -> MockQuestionOut:
    """Итог по вопросу. Проверка ИИ должна быть своей и по этому же вопросу."""
    interview = await _own(session, user, interview_id)
    _ensure_open(interview)
    item = await session.get(MockInterviewQuestion, (interview.id, question_id))
    if item is None:
        raise NotFoundError("Вопроса нет в этом собеседовании")
    if body.review_id is not None:
        review = await session.get(AIReview, body.review_id)
        if (
            review is None
            or review.user_id != user.id
            or review.question_id != question_id
            or review.kind != "answer"
        ):
            raise NotFoundError("Проверка ответа не найдена")
    item.review_id = body.review_id
    item.score = body.score
    item.self_mark = body.self_mark
    item.answered = body.answered
    item.revealed = body.revealed
    item.seconds_spent = body.seconds_spent
    item.overtime = body.overtime
    item.gaps = body.gaps or None
    await session.commit()
    questions = await _questions_out(session, interview)
    return next(q for q in questions if q.question_id == question_id)


async def extend(session: AsyncSession, user: User, interview_id: UUID) -> MockInterviewOut:
    """«Ещё 10 минут» к общему лимиту, не больше получаса сверху."""
    interview = await _own(session, user, interview_id)
    _ensure_open(interview)
    if interview.extra_seconds + EXTEND_SECONDS > MAX_EXTRA_SECONDS:
        raise ConflictError("Больше времени добавить нельзя")
    interview.extra_seconds += EXTEND_SECONDS
    await session.commit()
    return await _out(session, interview)


# ==================== Отчёт и история ====================


def _verdict(grade: str, average: float, questions: list[MockQuestionOut]) -> str:
    preset = PRESETS[grade]
    hard_fail = grade == "senior" and any(
        q.difficulty == "hard" and (q.score or 0) < 5 for q in questions
    )
    if average >= preset.pass_score and not hard_fail:
        return "pass"
    return "borderline" if average >= preset.pass_score - 1 else "fail"


def _average(questions: list[MockQuestionOut]) -> float:
    return round(sum(q.score or 0 for q in questions) / len(questions), 2) if questions else 0.0


def build_report(interview: MockInterviewOut) -> MockReport:
    questions = interview.questions
    average = _average(questions)
    by_topic: dict[str, list[int]] = defaultdict(list)
    for q in questions:
        by_topic[q.topic].append(q.score or 0)
    topics = [
        TopicScore(topic=t, average=round(sum(s) / len(s), 2), count=len(s))
        for t, s in by_topic.items()
    ]
    return MockReport(
        interview=interview,
        verdict=_verdict(interview.grade, average, questions),  # type: ignore[arg-type]
        pass_score=PRESETS[interview.grade].pass_score,
        average=average,
        answered=sum(q.answered for q in questions),
        scored=sum(q.score is not None for q in questions),
        self_assessed=sum(q.self_assessed for q in questions),
        duration_seconds=sum(q.seconds_spent for q in questions),
        time_limit_seconds=interview.total_seconds + interview.extra_seconds,
        overtime_questions=sum(q.overtime for q in questions),
        company_count=sum(q.source == "company" for q in questions),
        bank_count=sum(q.source == "bank" for q in questions),
        weak_topics=sorted((t for t in topics if t.average < WEAK_TOPIC), key=lambda t: t.average),
        strong_topics=sorted(
            (t for t in topics if t.average >= WEAK_TOPIC), key=lambda t: -t.average
        ),
        to_repeat=sorted(
            (q for q in questions if q.score is None or q.score < WEAK_TOPIC),
            key=lambda q: (q.score if q.score is not None else -1, q.position),
        ),
    )


async def report(session: AsyncSession, user: User, interview_id: UUID) -> MockReport:
    return build_report(await get(session, user, interview_id))


async def finish(session: AsyncSession, user: User, interview_id: UUID) -> MockReport:
    interview = await _own(session, user, interview_id)
    if interview.finished_at is None:
        interview.finished_at = datetime.now(UTC)
        await session.commit()
    return build_report(await _out(session, interview))


async def history(
    session: AsyncSession, user: User, company_id: UUID
) -> list[MockInterviewSummary]:
    interviews = (
        (
            await session.execute(
                select(MockInterview)
                .where(MockInterview.user_id == user.id, MockInterview.company_id == company_id)
                .order_by(MockInterview.started_at.desc())
                .limit(HISTORY_LIMIT)
            )
        )
        .scalars()
        .all()
    )
    out: list[MockInterviewSummary] = []
    for interview in interviews:
        questions = await _questions_out(session, interview)
        average = _average(questions)
        out.append(
            MockInterviewSummary(
                id=interview.id,
                grade=interview.grade,  # type: ignore[arg-type]
                started_at=interview.started_at,
                finished_at=interview.finished_at,
                total=len(questions),
                answered=sum(q.answered for q in questions),
                average=average,
                verdict=_verdict(interview.grade, average, questions),  # type: ignore[arg-type]
            )
        )
    return out
