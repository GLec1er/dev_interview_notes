"""Загрузчик и импортёр контента (T1.9)."""

import asyncio
import textwrap
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.content.importer import apply_content
from app.content.loader import load_content
from app.db.models.question import (
    Answer,
    Category,
    Company,
    ContentImport,
    Question,
    QuestionCompany,
    Roadmap,
    RoadmapItem,
)
from app.db.models.question_utils import QuestionCompletion

LONG = "Развёрнутое объяснение механизма и его границ применимости. " * 14


def write(root: Path, rel: str, body: str) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(textwrap.dedent(body), encoding="utf-8")


def make_catalog(root: Path, *, title="Что такое GIL в Python?", extra_company=False) -> Path:
    write(
        root,
        "categories.yaml",
        """\
        - {slug: python, name: Python, description: Язык}
        """,
    )
    companies = "- {slug: yandex, source_slug: yandex, name: Яндекс, description: Поиск}\n"
    if extra_company:
        companies += "- {slug: avito, source_slug: avito, name: Авито, description: Объявления}\n"
    write(root, "companies.yaml", companies)
    for slug, t in (("gil", title), ("decorators", "Как работают декораторы в Python?")):
        write(
            root,
            f"questions/python/{slug}.yaml",
            f"""\
            slug: {slug}
            title: {t}
            category: python
            difficulty: medium
            companies:
              - {{company: yandex, source: "https://example.com/{slug}"}}
            question:
              - p: Объясните тему подробно.
            answer:
              - p: "{LONG}"
              - h: Детали
              - p: "| Было | Стало |\\n|---|---|\\n| 1 | 2 |"
            """,
        )
    write(
        root,
        "roadmaps/python.yaml",
        """\
        slug: python
        title: Python путь
        profession: Разработчик
        description: Дорожная карта
        steps:
          - title: Основы
            category: python
            questions: [gil, decorators]
        """,
    )
    return root


async def counts(session) -> dict:
    return {
        m.__tablename__: await session.scalar(select(func.count()).select_from(m))
        for m in (Category, Company, Question, Answer, QuestionCompany, Roadmap, RoadmapItem)
    }


# ------------------------------------------------------------------ loader
def test_loader_accepts_fixture_catalog(tmp_path):
    content = load_content(make_catalog(tmp_path))
    assert content.errors == []
    assert len(content.questions) == 2


def test_real_catalog_loads_without_errors():
    assert load_content().errors == []


def test_loader_collects_yaml_syntax_errors_for_every_file_kind(tmp_path):
    make_catalog(tmp_path)
    (tmp_path / "categories.yaml").write_text("- [unclosed", encoding="utf-8")
    (tmp_path / "companies.yaml").write_text("a: b: c: [", encoding="utf-8")
    (tmp_path / "roadmaps/python.yaml").write_text("steps: [", encoding="utf-8")
    (tmp_path / "questions/python/gil.yaml").write_text("title: [", encoding="utf-8")
    errors = load_content(tmp_path).errors
    joined = "\n".join(errors)
    for needle in ("categories.yaml", "companies.yaml", "roadmaps/python.yaml", "gil.yaml"):
        assert needle in joined, joined


def test_loader_rejects_duplicate_names(tmp_path):
    make_catalog(tmp_path)
    write(
        tmp_path,
        "categories.yaml",
        """\
        - {slug: python, name: Python, description: a}
        - {slug: python2, name: python, description: b}
        """,
    )
    assert any("повтор названия категории" in e for e in load_content(tmp_path).errors)


def test_loader_enforces_model_length_limits(tmp_path):
    make_catalog(tmp_path)
    write(
        tmp_path,
        "categories.yaml",
        f"""\
        - {{slug: python, name: "{"x" * 101}", description: a}}
        """,
    )
    assert any("categories.yaml" in e and "100" in e for e in load_content(tmp_path).errors)


def test_loader_rejects_unknown_references(tmp_path):
    make_catalog(tmp_path)
    write(
        tmp_path,
        "roadmaps/python.yaml",
        """\
        slug: python
        title: P
        profession: Dev
        description: d
        steps:
          - {title: s, category: python, questions: [missing]}
        """,
    )
    assert any("нет вопроса missing" in e for e in load_content(tmp_path).errors)


# ------------------------------------------------------------------ importer
@pytest.fixture
def catalog(tmp_path):
    return load_content(make_catalog(tmp_path))


async def test_first_import_creates_everything_and_second_changes_nothing(engine, session, catalog):
    stats = await apply_content(catalog)
    assert stats["changed"] > 0
    assert stats["questions"]["created"] == 2
    first = await counts(session)
    assert first["questions"] == 2 and first["answers"] == 2 and first["question_companies"] == 2
    assert first["roadmap_items"] == 1

    again = await apply_content(catalog)
    assert again["changed"] == 0
    assert again["questions"]["unchanged"] == 2
    assert await counts(session) == first


async def test_imported_rows_are_marked_as_content_with_hash(engine, session, catalog):
    await apply_content(catalog)
    rows = (await session.execute(select(Question))).scalars().all()
    assert {q.source for q in rows} == {"content"}
    assert all(q.content_hash and q.imported_at for q in rows)
    answers = (await session.execute(select(Answer))).scalars().all()
    assert {a.source for a in answers} == {"content"}


async def test_changed_yaml_updates_only_that_question(engine, session, tmp_path):
    await apply_content(load_content(make_catalog(tmp_path)))
    changed = load_content(make_catalog(tmp_path, title="Что такое GIL и зачем он нужен?"))
    stats = await apply_content(changed)
    assert stats["questions"]["updated"] == 1
    assert stats["questions"]["unchanged"] == 1
    title = await session.scalar(select(Question.title).where(Question.slug == "gil"))
    assert title == "Что такое GIL и зачем он нужен?"


async def test_progress_survives_reimport(engine, session, make_user, tmp_path):
    await apply_content(load_content(make_catalog(tmp_path)))
    user = await make_user()
    qid = await session.scalar(select(Question.id).where(Question.slug == "gil"))
    session.add(QuestionCompletion(user_id=user.id, question_id=qid))
    await session.commit()
    await apply_content(load_content(make_catalog(tmp_path, title="Что такое GIL подробнее?")))
    assert await session.scalar(select(func.count()).select_from(QuestionCompletion)) == 1


async def test_dry_run_writes_nothing(engine, session, catalog):
    stats = await apply_content(catalog, dry_run=True)
    assert stats["questions"]["created"] == 2
    assert all(v == 0 for v in (await counts(session)).values())
    assert await session.scalar(select(func.count()).select_from(ContentImport)) == 0


async def test_import_is_journaled_with_git_sha_and_stats(engine, session, catalog):
    await apply_content(catalog, git_sha="abc123")
    row = (await session.execute(select(ContentImport))).scalar_one()
    assert row.git_sha == "abc123"
    assert row.stats["questions"]["created"] == 2


async def test_manual_record_with_same_slug_is_adopted_and_counted(engine, session, catalog):
    session.add(Category(slug="python", name="Python", description="ручная", is_active=True))
    await session.commit()
    stats = await apply_content(catalog)
    assert stats["categories"]["adopted"] == 1
    cat = (await session.execute(select(Category))).scalar_one()
    assert cat.source == "content" and cat.description == "Язык"


async def test_import_does_not_touch_admin_records_with_other_slugs(engine, session, catalog):
    session.add(Category(slug="mine", name="Моя", description="x", is_active=True))
    await session.commit()
    await apply_content(catalog)
    mine = await session.scalar(select(Category).where(Category.slug == "mine"))
    assert mine is not None and mine.source == "admin"


async def test_renamed_from_renames_instead_of_duplicating(engine, session, tmp_path):
    await apply_content(load_content(make_catalog(tmp_path)))
    write(
        tmp_path,
        "categories.yaml",
        """\
        - {slug: python-lang, name: Python язык, description: Язык, renamed_from: python}
        """,
    )
    for p in (tmp_path / "questions/python").glob("*.yaml"):
        p.write_text(p.read_text(encoding="utf-8"), encoding="utf-8")
    # вопросы ссылаются на slug категории: переносим их в новую категорию
    (tmp_path / "questions/python-lang").mkdir()
    for p in (tmp_path / "questions/python").glob("*.yaml"):
        data = p.read_text(encoding="utf-8").replace("category: python", "category: python-lang")
        (tmp_path / "questions/python-lang" / p.name).write_text(data, encoding="utf-8")
        p.unlink()
    (tmp_path / "questions/python").rmdir()
    rm = (tmp_path / "roadmaps/python.yaml").read_text(encoding="utf-8")
    (tmp_path / "roadmaps/python.yaml").write_text(
        rm.replace("category: python", "category: python-lang"), encoding="utf-8"
    )
    content = load_content(tmp_path)
    assert content.errors == []
    await apply_content(content)
    slugs = (await session.execute(select(Category.slug))).scalars().all()
    assert slugs == ["python-lang"]


async def test_unpublished_flag_comes_from_yaml(engine, session, tmp_path):
    make_catalog(tmp_path)
    p = tmp_path / "questions/python/gil.yaml"
    p.write_text(
        p.read_text(encoding="utf-8").replace(
            "difficulty: medium", "difficulty: medium\npublished: false"
        ),
        encoding="utf-8",
    )
    await apply_content(load_content(tmp_path))
    published = await session.scalar(select(Question.is_published).where(Question.slug == "gil"))
    assert published is False


async def test_concurrent_imports_are_serialized_by_advisory_lock(engine, session, catalog):
    results = await asyncio.gather(apply_content(catalog), apply_content(catalog))
    created = sum(r["questions"]["created"] for r in results)
    assert created == 2  # второй импорт увидел результат первого
    assert await session.scalar(select(func.count()).select_from(Question)) == 2


async def test_advisory_lock_is_requested(engine, session, catalog, monkeypatch):
    seen = []
    from sqlalchemy.ext.asyncio import AsyncSession

    original = AsyncSession.execute

    async def spy(self, statement, *a, **kw):
        if "pg_advisory_xact_lock" in str(statement):
            seen.append(str(statement))
        return await original(self, statement, *a, **kw)

    monkeypatch.setattr(AsyncSession, "execute", spy)
    await apply_content(catalog, dry_run=True)
    assert seen


# ------------------------------------------------------------------ API: content records are read-only
async def test_api_returns_409_when_editing_content_question(
    engine, admin_client, session, catalog
):
    await apply_content(catalog)
    q = await session.scalar(select(Question).where(Question.slug == "gil"))
    r = await admin_client.put(
        f"/api/v1/questions/{q.id}",
        json={
            "title": "Другой заголовок",
            "slug": "gil",
            "content": [],
            "difficulty": "easy",
            "category_id": str(q.category_id),
        },
    )
    assert r.status_code == 409
    assert "content/" in r.json()["detail"]
    assert (await admin_client.delete(f"/api/v1/questions/{q.id}")).status_code == 409


async def test_api_blocks_changes_to_content_category_company_roadmap_answer(
    engine, admin_client, session, catalog
):
    await apply_content(catalog)
    cat = await session.scalar(select(Category))
    company = await session.scalar(select(Company))
    rm = await session.scalar(select(Roadmap))
    ans = await session.scalar(select(Answer))
    q_id = ans.question_id
    api = "/api/v1"
    assert (
        await admin_client.put(f"{api}/questions/categories/{cat.id}", json={"name": "X"})
    ).status_code == 409
    assert (await admin_client.delete(f"{api}/questions/categories/{cat.id}")).status_code == 409
    assert (
        await admin_client.patch(f"{api}/companies/{company.id}", json={"description": "x"})
    ).status_code == 409
    assert (await admin_client.delete(f"{api}/companies/{company.id}")).status_code == 409
    assert (
        await admin_client.put(f"{api}/roadmaps/{rm.id}", json={"title": "New"})
    ).status_code == 409
    assert (await admin_client.delete(f"{api}/roadmaps/{rm.id}")).status_code == 409
    assert (
        await admin_client.put(
            f"{api}/questions/{q_id}/answers/{ans.id}", json={"is_published": False}
        )
    ).status_code == 409
    assert (
        await admin_client.delete(f"{api}/questions/{q_id}/answers/{ans.id}")
    ).status_code == 409


async def test_admin_lists_expose_content_source_for_read_only_ui(
    engine, admin_client, session, catalog
):
    """Админка отключает правку по полю source: оно нужно во всех списках, которые она читает."""
    await apply_content(catalog)
    api = "/api/v1"
    cats = (await admin_client.get(f"{api}/questions/categories/?include_inactive=true")).json()
    assert {c["source"] for c in cats["items"]} == {"content"}
    companies = (await admin_client.get(f"{api}/companies/")).json()
    assert {c["source"] for c in companies["items"]} == {"content"}
    roadmaps = (await admin_client.get(f"{api}/roadmaps/")).json()
    assert [r["source"] for r in roadmaps] == ["content"]
    detail = (await admin_client.get(f"{api}/roadmaps/python")).json()
    assert detail["source"] == "content"
    assert {i["source"] for i in detail["roadmap_items"]} == {"content"}
    ans = await session.scalar(select(Answer))
    answers = (await admin_client.get(f"{api}/questions/{ans.question_id}/answers/")).json()
    items = answers["items"] if isinstance(answers, dict) else answers
    assert {a["source"] for a in items} == {"content"}


async def test_admin_created_records_stay_editable_and_expose_source(admin_client):
    r = await admin_client.post(
        "/api/v1/questions/categories/", json={"name": "Ручная", "slug": "manual"}
    )
    assert r.status_code == 201
    assert r.json()["source"] == "admin"
    upd = await admin_client.put(
        f"/api/v1/questions/categories/{r.json()['id']}", json={"name": "Ручная 2"}
    )
    assert upd.status_code == 200


async def test_source_is_exposed_for_content_records(engine, user_client, catalog):
    await apply_content(catalog)
    listing = await user_client.get("/api/v1/questions/")
    assert {q["source"] for q in listing.json()["items"]} == {"content"}


async def test_real_catalog_import_is_idempotent(engine, session):
    content = load_content()
    first = await apply_content(content)
    assert first["questions"]["created"] == len(content.questions)
    second = await apply_content(content)
    assert second["changed"] == 0
    assert second["questions"]["unchanged"] == len(content.questions)
    assert await session.scalar(select(func.count()).select_from(Question)) == len(
        content.questions
    )
