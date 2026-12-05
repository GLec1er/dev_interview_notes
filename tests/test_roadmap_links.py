"""Шаги-ссылки роадмапа (link: /system-design/ch7) и ручные отметки по ним."""

from sqlalchemy import select

from app.content.importer import apply_content
from app.content.loader import load_content
from app.db.models.question import RoadmapItem
from tests.test_content_import import make_catalog, write

API = "/api/v1"

ROADMAP = """\
slug: python
title: Python путь
profession: Разработчик
description: Дорожная карта
steps:
  - title: Основы
    category: python
    questions: [gil, decorators]
{extra}
"""

LINK_STEP = """\
  - title: Глава симулятора
    link: /system-design/ch7
    about: Разобрать двойное бронирование.
"""


def with_steps(root, extra: str):
    make_catalog(root)
    write(root, "roadmaps/python.yaml", ROADMAP.format(extra=extra))
    return load_content(root)


def test_loader_accepts_link_step_without_questions(tmp_path):
    content = with_steps(tmp_path, LINK_STEP)
    assert content.errors == []
    step = content.roadmaps[0].steps[1]
    assert step.link == "/system-design/ch7"
    assert step.category is None and step.questions == []


def test_loader_rejects_step_without_questions_and_link(tmp_path):
    errors = with_steps(tmp_path, "  - title: Пустой шаг\n").errors
    assert any("нужны вопросы (questions) или ссылка (link)" in e for e in errors)


def test_loader_rejects_category_without_questions(tmp_path):
    errors = with_steps(
        tmp_path, "  - {title: Ссылка, category: python, link: /system-design/ch7}\n"
    ).errors
    assert any("category без questions" in e for e in errors)


def test_loader_rejects_external_and_duplicate_links(tmp_path):
    bad = with_steps(tmp_path, "  - {title: Наружу, link: 'https://example.com'}\n").errors
    assert any("roadmaps/python.yaml" in e for e in bad)
    dup = with_steps(
        tmp_path,
        LINK_STEP + "  - {title: Ещё раз, link: /system-design/ch7}\n",
    ).errors
    assert any("ссылка /system-design/ch7 встречается в роадмапе дважды" in e for e in dup)


async def test_import_keeps_link_and_detail_returns_it(engine, session, user_client, tmp_path):
    await apply_content(with_steps(tmp_path, LINK_STEP))
    item = await session.scalar(select(RoadmapItem).where(RoadmapItem.link.is_not(None)))
    assert item.category_id is None and item.question_ids == []
    assert item.about == "Разобрать двойное бронирование."

    detail = (await user_client.get(f"{API}/roadmaps/python/detail")).json()
    assert [s["link"] for s in detail["steps"]] == [None, "/system-design/ch7"]
    assert detail["steps"][1]["about"] == "Разобрать двойное бронирование."
    # У шага-ссылки нет вопросов: в items только вопросы первого шага
    assert detail["questions_count"] == 2


async def test_link_mark_round_trip(engine, user_client, tmp_path):
    await apply_content(with_steps(tmp_path, LINK_STEP))
    url = f"{API}/me/roadmap-links"

    r = await user_client.put(url, json={"link": "/system-design/ch7", "done": True})
    assert r.status_code == 200, r.text
    # Повторная отметка идемпотентна
    assert (
        await user_client.put(url, json={"link": "/system-design/ch7", "done": True})
    ).status_code == 200
    progress = (await user_client.get(f"{API}/me/progress")).json()
    assert progress["done_links"] == ["/system-design/ch7"]

    r = await user_client.put(url, json={"link": "/system-design/ch7", "done": False})
    assert r.status_code == 200
    assert (await user_client.get(f"{API}/me/progress")).json()["done_links"] == []


async def test_link_mark_rejects_unknown_and_malformed_links(engine, user_client, tmp_path):
    await apply_content(with_steps(tmp_path, LINK_STEP))
    url = f"{API}/me/roadmap-links"
    assert (
        await user_client.put(url, json={"link": "/system-design/ch99", "done": True})
    ).status_code == 404
    assert (
        await user_client.put(url, json={"link": "https://evil", "done": True})
    ).status_code == 422
