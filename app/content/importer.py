"""Идемпотентная запись контента из content/ в базу одной транзакцией."""

from __future__ import annotations

from typing import Dict

from sqlalchemy import delete, select

from app.content.loader import Content, build_answer_blocks
from app.db.database import AsyncSessionFactory
from app.db.models.question import (
    Answer,
    Category,
    Company,
    DifficultyQuestionLevel,
    Question,
    QuestionCompany,
    Roadmap,
    RoadmapItem,
)


async def apply_content(content: Content, dry_run: bool = False, delete_legacy: bool = False) -> None:
    async with AsyncSessionFactory() as session:
        try:
            stats = await _apply(session, content, delete_legacy)
            if dry_run:
                await session.rollback()
                print(f"dry-run, транзакция откатена: {stats}")
            else:
                await session.commit()
                print(f"готово: {stats}")
        except Exception:
            await session.rollback()
            raise


async def _apply(session, content: Content, delete_legacy: bool) -> Dict[str, int]:
    stats = {"categories": 0, "companies": 0, "questions": 0, "links": 0, "roadmaps": 0, "deleted": 0}

    categories: Dict[str, Category] = {}
    for c in content.categories:
        obj = (await session.execute(select(Category).where(Category.slug == c.slug))).scalar_one_or_none()
        if obj is None:
            obj = (await session.execute(select(Category).where(Category.name == c.name))).scalar_one_or_none()
        if obj is None:
            obj = Category(slug=c.slug, name=c.name, description=c.description, is_active=True)
            session.add(obj)
        else:
            obj.slug, obj.name, obj.description, obj.is_active = c.slug, c.name, c.description, True
        categories[c.slug] = obj
        stats["categories"] += 1
    await session.flush()

    companies: Dict[str, Company] = {}
    for c in content.companies:
        obj = (await session.execute(select(Company).where(Company.slug == c.slug))).scalar_one_or_none()
        if obj is None:
            # Уровень существующей компании не трогаем, поэтому ищем и по названию.
            obj = (await session.execute(select(Company).where(Company.name == c.name))).scalar_one_or_none()
        if obj is None:
            obj = Company(slug=c.slug, name=c.name, description=c.description, level=None, is_active=True)
            session.add(obj)
        else:
            obj.slug, obj.name, obj.description, obj.is_active = c.slug, c.name, c.description, True
        companies[c.slug] = obj
        stats["companies"] += 1
    await session.flush()

    names = content.company_names()
    questions: Dict[str, Question] = {}
    for q in content.questions:
        obj = (await session.execute(select(Question).where(Question.slug == q.slug))).scalar_one_or_none()
        fields = dict(
            title=q.title,
            content=[b.to_api() for b in q.question],
            difficulty=DifficultyQuestionLevel(q.difficulty),
            category_id=categories[q.category].id,
            is_published=True,
            user_id=None,
            company_id=None,
        )
        if obj is None:
            obj = Question(slug=q.slug, **fields)
            session.add(obj)
        else:
            for k, v in fields.items():
                setattr(obj, k, v)
        await session.flush()
        questions[q.slug] = obj

        blocks = build_answer_blocks(q, names)
        answers = (await session.execute(
            select(Answer).where(Answer.question_id == obj.id).order_by(Answer.created_at)
        )).scalars().all()
        if answers:
            answers[0].content, answers[0].is_published = blocks, True
            for extra in answers[1:]:
                await session.delete(extra)
        else:
            session.add(Answer(question_id=obj.id, content=blocks, is_published=True, user_id=None))

        await session.execute(delete(QuestionCompany).where(QuestionCompany.question_id == obj.id))
        for link in q.companies:
            session.add(QuestionCompany(
                question_id=obj.id, company_id=companies[link.company].id, source_url=str(link.source)
            ))
            stats["links"] += 1
        stats["questions"] += 1
    await session.flush()

    for r in content.roadmaps:
        rm = (await session.execute(select(Roadmap).where(Roadmap.slug == r.slug))).scalar_one_or_none()
        if rm is None:
            rm = Roadmap(slug=r.slug, title=r.title, profession=r.profession, description=r.description, is_active=True)
            session.add(rm)
        else:
            rm.title, rm.profession, rm.description, rm.is_active = r.title, r.profession, r.description, True
        await session.flush()
        await session.execute(delete(RoadmapItem).where(RoadmapItem.roadmap_id == rm.id))
        for order, step in enumerate(r.steps, start=1):
            session.add(RoadmapItem(
                roadmap_id=rm.id,
                category_id=categories[step.category].id,
                question_ids=[str(questions[s].id) for s in step.questions],
                order=order,
                title=step.title,
            ))
        stats["roadmaps"] += 1
    await session.flush()

    if delete_legacy:
        keep = [q.slug for q in content.questions]
        res = await session.execute(delete(Question).where(Question.slug.not_in(keep)))
        stats["deleted"] = res.rowcount or 0

    return stats
