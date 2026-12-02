"""Фабрики тестовых данных для pytest-тестов (прямая запись в БД через session)."""

from __future__ import annotations

from uuid import uuid4

from app.db.models.question import (
    Answer,
    Category,
    Company,
    DifficultyQuestionLevel,
    Question,
    QuestionCompany,
)

BLOCKS = [{"type": "paragraph", "data": {"text": "Текст вопроса"}}]


async def make_category(session, name: str | None = None, **kw) -> Category:
    name = name or f"Cat {uuid4().hex[:6]}"
    cat = Category(name=name, slug=kw.pop("slug", name.lower().replace(" ", "-")), **kw)
    session.add(cat)
    await session.commit()
    return cat


async def make_company(session, name: str | None = None, **kw) -> Company:
    name = name or f"Co {uuid4().hex[:6]}"
    co = Company(name=name, slug=kw.pop("slug", name.lower().replace(" ", "-")), **kw)
    session.add(co)
    await session.commit()
    return co


async def make_question(
    session,
    category,
    title: str | None = None,
    *,
    difficulty: str = "easy",
    published: bool = True,
    companies=(),
    answers: int = 0,
    **kw,
) -> Question:
    title = title or f"Question {uuid4().hex[:8]}"
    q = Question(
        title=title,
        slug=kw.pop("slug", f"q-{uuid4().hex[:10]}"),
        content=kw.pop("content", BLOCKS),
        difficulty=DifficultyQuestionLevel(difficulty),
        is_published=published,
        category_id=category.id,
        **kw,
    )
    session.add(q)
    await session.flush()
    for c in companies:
        session.add(QuestionCompany(question_id=q.id, company_id=c.id))
    for _ in range(answers):
        session.add(Answer(question_id=q.id, content=BLOCKS, is_published=True))
    await session.commit()
    return q
