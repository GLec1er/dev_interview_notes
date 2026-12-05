"""Идемпотентная запись контента из content/ в базу одной транзакцией.

Принципы (T1.9):
* импортёр владеет только записями ``source='content'``; запись с совпавшим slug,
  созданная вручную (``source='admin'``), «усыновляется» (счётчик ``adopted``) — так раньше
  и работал импорт, но теперь это видно в статистике;
* неизменённые записи (совпал ``content_hash``) не пишутся: повторный импорт даёт 0 изменений;
* переименование slug — только явной картой ``renamed_from`` в YAML;
* на время транзакции берётся ``pg_advisory_xact_lock``: два импорта не идут параллельно;
* каждый реальный запуск пишется в ``content_imports`` (git sha, статистика).
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import delete, func, select, text

from app.content.loader import (
    Content,
    build_answer_blocks,
    build_question_blocks,
    question_positions,
)
from app.db.database import AsyncSessionFactory
from app.db.models.question import (
    Answer,
    Category,
    Company,
    ContentImport,
    DifficultyQuestionLevel,
    Question,
    QuestionCompany,
    Roadmap,
    RoadmapItem,
)
from app.db.models.question_utils import QuestionCompletion, QuestionFavorite

CONTENT_LOCK_ID = 7_351_001


class LegacyDeleteAborted(Exception):
    """Пользователь не подтвердил удаление устаревших вопросов."""


def ask_confirmation(prompt: str) -> bool:
    return input(f"{prompt} [введите 'yes' для подтверждения]: ").strip().lower() == "yes"


def digest(payload: Any) -> str:
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def current_git_sha() -> str | None:
    sha = os.environ.get("GIT_SHA")
    if sha:
        return sha[:64]
    try:
        out = subprocess.run(
            ["git", "rev-parse", "HEAD"], capture_output=True, text=True, timeout=5, check=False
        )
        return out.stdout.strip() or None
    except (OSError, subprocess.SubprocessError):
        return None


class Counter(dict):
    """created / updated / unchanged / adopted по одному виду сущностей."""

    def __init__(self) -> None:
        super().__init__(created=0, updated=0, unchanged=0, adopted=0)
        self.adopted_slugs: list[str] = []

    @property
    def changed(self) -> int:
        return self["created"] + self["updated"] + self["adopted"]


async def apply_content(
    content: Content,
    dry_run: bool = False,
    delete_legacy: bool = False,
    confirm: Callable[[str], bool] | None = ask_confirmation,
    git_sha: str | None = None,
) -> dict[str, Any]:
    """confirm=None пропускает вопрос (--yes); в dry-run вопрос не задаётся.

    Подтверждение запрашивается ДО открытия транзакции записи (и до advisory lock),
    чтобы ожидание ответа человека не держало блокировку и транзакцию.
    """
    if delete_legacy:
        await _confirm_legacy_delete(content, dry_run, confirm)
    async with AsyncSessionFactory() as session:
        try:
            # импорт — не веб-запрос: statement_timeout приложения (5 с) для него слишком мал,
            # а ожидание advisory lock параллельного импорта не должно обрываться им
            await session.execute(text("SET LOCAL statement_timeout = '120s'"))
            await session.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": CONTENT_LOCK_ID})
            stats = await _apply(session, content, delete_legacy)
            if dry_run:
                await session.rollback()
                print(f"dry-run, транзакция откатена: {stats}")
            else:
                session.add(ContentImport(git_sha=git_sha or current_git_sha(), stats=stats))
                await session.commit()
                print(f"готово: {stats}")
            return stats
        except Exception:
            await session.rollback()
            raise


def _upsert(existing: dict[str, Any], slug: str, renamed_from: str | None):
    obj = existing.get(slug)
    if obj is None and renamed_from:
        obj = existing.get(renamed_from)
    return obj


def _sync(obj, fields: dict[str, Any], h: str, counter: Counter, now: datetime) -> bool:
    """Применяет поля к существующей записи. True — запись изменена."""
    if (
        obj.source == "content"
        and obj.content_hash == h
        and obj.slug == fields.get("slug", obj.slug)
    ):
        counter["unchanged"] += 1
        return False
    if obj.source != "content":
        counter["adopted"] += 1
        counter.adopted_slugs.append(obj.slug)
    else:
        counter["updated"] += 1
    for k, v in fields.items():
        setattr(obj, k, v)
    obj.source, obj.content_hash, obj.imported_at = "content", h, now
    return True


async def _by_slug(session, model) -> dict[str, Any]:
    return {o.slug: o for o in (await session.execute(select(model))).scalars().all()}


async def _apply(
    session,
    content: Content,
    delete_legacy: bool,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    kinds = {k: Counter() for k in ("categories", "companies", "questions", "roadmaps")}
    links = 0

    # ---- категории
    existing = await _by_slug(session, Category)
    categories: dict[str, Category] = {}
    for c in content.categories:
        fields = dict(slug=c.slug, name=c.name, description=c.description, is_active=True)
        h = digest(fields)
        obj = _upsert(existing, c.slug, c.renamed_from)
        if obj is None:
            obj = Category(**fields, source="content", content_hash=h, imported_at=now)
            session.add(obj)
            kinds["categories"]["created"] += 1
        else:
            _sync(obj, fields, h, kinds["categories"], now)
        categories[c.slug] = obj
    await session.flush()

    # ---- компании (level существующей компании импорт не трогает)
    existing = await _by_slug(session, Company)
    companies: dict[str, Company] = {}
    for c in content.companies:
        fields = dict(slug=c.slug, name=c.name, description=c.description, is_active=True)
        h = digest(fields)
        obj = _upsert(existing, c.slug, c.renamed_from)
        if obj is None:
            obj = Company(**fields, level=None, source="content", content_hash=h, imported_at=now)
            session.add(obj)
            kinds["companies"]["created"] += 1
        else:
            _sync(obj, fields, h, kinds["companies"], now)
        companies[c.slug] = obj
    await session.flush()

    # ---- вопросы, ответы, связи с компаниями
    names = content.company_names()
    existing = await _by_slug(session, Question)
    answers_by_question: dict[Any, list[Answer]] = {}
    for a in (await session.execute(select(Answer).order_by(Answer.created_at))).scalars().all():
        answers_by_question.setdefault(a.question_id, []).append(a)

    positions = question_positions(content)
    reordered = 0
    questions: dict[str, Question] = {}
    for q in content.questions:
        answer_blocks = build_answer_blocks(q, names)
        fields = dict(
            slug=q.slug,
            title=q.title,
            content=build_question_blocks(q),
            hints=[h.strip() for h in q.hints],
            difficulty=DifficultyQuestionLevel(q.difficulty),
            category_id=categories[q.category].id,
            is_published=q.published,
            company_id=None,
        )
        link_rows = [(companies[link.company].id, str(link.source)) for link in q.companies]
        h = digest(
            {
                **{k: (v.value if hasattr(v, "value") else v) for k, v in fields.items()},
                "category_id": str(fields["category_id"]),
                "answer": answer_blocks,
                "links": [(str(cid), url) for cid, url in link_rows],
            }
        )
        obj = _upsert(existing, q.slug, q.renamed_from)
        if obj is None:
            obj = Question(**fields, source="content", content_hash=h, imported_at=now)
            session.add(obj)
            kinds["questions"]["created"] += 1
            changed = True
        else:
            changed = _sync(obj, fields, h, kinds["questions"], now)
        questions[q.slug] = obj
        # позиция не входит в content_hash: порядок меняется без «обновления» вопроса
        if obj.position != positions[q.slug]:
            obj.position = positions[q.slug]
            reordered += 1
        if not changed:
            continue
        await session.flush()

        answers = answers_by_question.get(obj.id, [])
        a_hash = digest(answer_blocks)
        if answers:
            first = answers[0]
            first.content, first.is_published = answer_blocks, True
            first.source, first.content_hash, first.imported_at = "content", a_hash, now
            for extra in answers[1:]:
                await session.delete(extra)
        else:
            session.add(
                Answer(
                    question_id=obj.id,
                    content=answer_blocks,
                    is_published=True,
                    source="content",
                    content_hash=a_hash,
                    imported_at=now,
                )
            )

        await session.execute(delete(QuestionCompany).where(QuestionCompany.question_id == obj.id))
        for company_id, url in link_rows:
            session.add(QuestionCompany(question_id=obj.id, company_id=company_id, source_url=url))
            links += 1
    await session.flush()

    # ---- роадмапы (шаги пересоздаются целиком, когда изменился хеш роадмапа)
    existing = await _by_slug(session, Roadmap)
    for r in content.roadmaps:
        steps = [
            dict(
                title=step.title,
                category_id=str(categories[step.category].id) if step.category else None,
                question_ids=[str(questions[s].id) for s in step.questions],
                # Пустые link/about не попадают в хеш: шаги старых роадмапов не пересоздаются
                **{k: v for k, v in (("link", step.link), ("about", step.about)) if v},
            )
            for step in r.steps
        ]
        fields = dict(
            slug=r.slug,
            title=r.title,
            profession=r.profession,
            description=r.description,
            is_active=True,
        )
        h = digest({**fields, "steps": steps})
        rm = _upsert(existing, r.slug, r.renamed_from)
        if rm is None:
            rm = Roadmap(**fields, source="content", content_hash=h, imported_at=now)
            session.add(rm)
            kinds["roadmaps"]["created"] += 1
        elif not _sync(rm, fields, h, kinds["roadmaps"], now):
            continue
        await session.flush()
        await session.execute(delete(RoadmapItem).where(RoadmapItem.roadmap_id == rm.id))
        for order, step in enumerate(steps, start=1):
            session.add(
                RoadmapItem(
                    roadmap_id=rm.id,
                    category_id=step["category_id"],
                    question_ids=step["question_ids"],
                    order=order,
                    title=step["title"],
                    link=step.get("link"),
                    about=step.get("about"),
                    source="content",
                    content_hash=digest(step),
                    imported_at=now,
                )
            )
    await session.flush()

    stats: dict[str, Any] = {k: dict(v) for k, v in kinds.items()}
    stats["links"] = links
    stats["reordered"] = reordered
    stats["changed"] = sum(c.changed for c in kinds.values())
    stats["deleted"] = 0
    adopted = {k: sorted(c.adopted_slugs) for k, c in kinds.items() if c.adopted_slugs}
    if adopted:
        # вручную созданные записи, у которых в content/ нашёлся такой же slug, переходят под импорт
        stats["adopted_slugs"] = adopted

    if delete_legacy:
        legacy, _, _ = await _find_legacy(session, [q.slug for q in content.questions])
        if legacy:
            res = await session.execute(
                delete(Question).where(Question.id.in_([r.id for r in legacy]))
            )
            stats["deleted"] = res.rowcount or 0
    return stats


async def _find_legacy(session, keep: list[str]):
    """Вопросы с source='content', которых больше нет в content/, и затрагиваемый прогресс."""
    legacy = (
        await session.execute(
            select(Question.id, Question.slug)
            .where(Question.slug.not_in(keep), Question.source == "content")
            .order_by(Question.slug)
        )
    ).all()
    ids = [row.id for row in legacy]
    completions = favorites = 0
    if ids:
        completions = await session.scalar(
            select(func.count())
            .select_from(QuestionCompletion)
            .where(QuestionCompletion.question_id.in_(ids))
        )
        favorites = await session.scalar(
            select(func.count())
            .select_from(QuestionFavorite)
            .where(QuestionFavorite.question_id.in_(ids))
        )
    return legacy, completions, favorites


async def _confirm_legacy_delete(
    content: Content, dry_run: bool, confirm: Callable[[str], bool] | None
) -> None:
    """Короткая read-only сессия: печатает отчёт и спрашивает подтверждение до записи."""
    if not content.questions:
        raise ValueError(
            "--delete-legacy отклонён: в content/ нет ни одного вопроса, "
            "иначе были бы удалены все вопросы из content"
        )
    async with AsyncSessionFactory() as session:
        legacy, completions, favorites = await _find_legacy(
            session, [q.slug for q in content.questions]
        )
        await session.rollback()
    print(
        f"--delete-legacy: будет удалено вопросов: {len(legacy)}, "
        f"затронуто completions: {completions}, favorites: {favorites}"
    )
    for row in legacy:
        print(f"  - {row.slug}")
    if legacy and not dry_run and confirm is not None:
        if not confirm(f"Удалить {len(legacy)} вопросов вместе с прогрессом пользователей?"):
            raise LegacyDeleteAborted("удаление отменено, ничего не записано")
