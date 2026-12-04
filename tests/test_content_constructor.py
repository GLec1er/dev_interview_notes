"""Задание-конструктор (build: в YAML вопроса): загрузка, проверка формата, импорт."""

import textwrap

import pytest
from sqlalchemy import select

from app.content.importer import apply_content
from app.content.loader import build_answer_blocks, build_question_blocks, load_content
from app.db.models.question import Answer, Question
from app.validators import validate_content_structure
from tests.test_content_import import make_catalog

BUILD = """\
build:
  kind: sequence
  prompt: Соберите алгоритм из блоков
  steps:
    - text: Завести пустой стек
    - text: Для каждого символа
    - text: Если скобка закрывающая — сверить с вершиной
      indent: 1
    - text: Иначе положить в стек
      indent: 1
    - text: Вернуть True, если стек пуст
  distractors:
    - Отсортировать строку
"""


def add_build(root, body: str = BUILD) -> None:
    path = root / "questions/python/gil.yaml"
    path.write_text(path.read_text(encoding="utf-8") + textwrap.dedent(body), encoding="utf-8")


def gil(content):
    return next(q for q in content.questions if q.slug == "gil")


def test_build_goes_to_question_as_shuffled_pieces_and_to_answer_as_solution(tmp_path):
    root = make_catalog(tmp_path)
    add_build(root)
    content = load_content(root)
    assert content.errors == []
    q = gil(content)

    question_block = build_question_blocks(q)[-1]
    assert question_block["type"] == "constructor"
    data = question_block["data"]
    assert data["kind"] == "sequence" and data["mode"] == "replace"
    texts = [p["text"] for p in data["pieces"]]
    # куски вопроса: все шаги и отвлекающий блок, без порядка и вложенности
    assert sorted(texts) == sorted([s.text for s in q.build.steps] + ["Отсортировать строку"])
    assert texts[:5] != [s.text for s in q.build.steps]
    assert all(set(p) == {"id", "text"} for p in data["pieces"])

    answer = build_answer_blocks(q, content.company_names())
    assert answer[0]["type"] == "paragraph"  # суть остаётся первой
    solution = answer[1]["data"]["solution"]
    assert [s["text"] for s in solution] == [s.text for s in q.build.steps]
    assert [s["indent"] for s in solution] == [0, 0, 1, 1, 0]
    # id шагов совпадают в вопросе и ответе, отвлекающий блок в эталон не попадает
    piece_ids = {p["text"]: p["id"] for p in data["pieces"]}
    assert all(piece_ids[s["text"]] == s["id"] for s in solution)


def test_pieces_order_is_stable_between_loads(tmp_path):
    root = make_catalog(tmp_path)
    add_build(root)
    first = build_question_blocks(gil(load_content(root)))[-1]
    second = build_question_blocks(gil(load_content(root)))[-1]
    assert first == second


@pytest.mark.parametrize(
    ("body", "needle"),
    [
        (
            BUILD.replace(
                "    - text: Завести пустой стек\n",
                "    - text: Завести пустой стек\n      indent: 1\n",
            ),
            "первый шаг",
        ),
        (
            BUILD.replace(
                "      indent: 1\n    - text: Иначе", "      indent: 3\n    - text: Иначе"
            ),
            "больше чем на один уровень",
        ),
        (BUILD.replace("Отсортировать строку", "завести  пустой стек"), "должны различаться"),
        (BUILD.replace("kind: sequence", "kind: schema"), "kind"),
        ("build:\n  prompt: Соберите\n  steps:\n    - text: один\n", "steps"),
    ],
)
def test_loader_rejects_broken_build(tmp_path, body, needle):
    root = make_catalog(tmp_path)
    add_build(root, body)
    errors = load_content(root).errors
    assert any("gil.yaml" in e and needle in e for e in errors), errors


def test_with_text_mode_passes_the_written_task_to_the_question(tmp_path):
    root = make_catalog(tmp_path)
    add_build(
        root,
        BUILD.replace(
            "  prompt: Соберите алгоритм из блоков\n",
            "  mode: with_text\n  prompt: Соберите алгоритм из блоков\n  text_prompt: Объясните сложность\n",
        ),
    )
    content = load_content(root)
    assert content.errors == []
    data = build_question_blocks(gil(content))[-1]["data"]
    assert data["mode"] == "with_text" and data["text_prompt"] == "Объясните сложность"


@pytest.mark.parametrize(
    "body",
    [
        BUILD.replace("kind: sequence", "kind: sequence\n  mode: with_text"),
        BUILD.replace("kind: sequence", "kind: sequence\n  text_prompt: Объясните сложность"),
    ],
)
def test_text_prompt_is_required_exactly_for_with_text(tmp_path, body):
    root = make_catalog(tmp_path)
    add_build(root, body)
    assert any("text_prompt" in e for e in load_content(root).errors)


@pytest.mark.parametrize(
    "data",
    [
        None,
        {"kind": "sequence", "mode": "mixed", "pieces": [{"id": "a", "text": "x"}]},
        {"kind": "sequence", "mode": "with_text", "pieces": [{"id": "a", "text": "x"}]},
        {"kind": "graph", "pieces": [{"id": "a", "text": "x"}]},
        {"kind": "sequence", "pieces": []},
        {"kind": "sequence", "solution": [{"id": "a", "text": " "}]},
        {"kind": "sequence", "pieces": [{"id": "a", "text": "x"}, {"id": "a", "text": "y"}]},
    ],
)
def test_validator_rejects_malformed_constructor_block(data):
    with pytest.raises(ValueError):
        validate_content_structure([{"type": "constructor", "data": data}])


def test_real_catalog_has_constructor_questions():
    content = load_content()
    with_build = [q.slug for q in content.questions if q.build]
    assert "algo-valid-parentheses" in with_build
    # задание видно в режиме собеседования только у вопросов с компаниями
    assert all(q.companies for q in content.questions if q.build)


async def test_import_stores_constructor_in_question_and_answer(engine, session, tmp_path):
    root = make_catalog(tmp_path)
    add_build(root)
    await apply_content(load_content(root))
    question = await session.scalar(select(Question).where(Question.slug == "gil"))
    assert question.content[-1]["type"] == "constructor"
    answer = await session.scalar(select(Answer).where(Answer.question_id == question.id))
    assert answer.content[1]["type"] == "constructor"
    assert len(answer.content[1]["data"]["solution"]) == 5
