"""Блоки image/diagram в контенте и раздача картинок по {API_PREFIX}/media/."""

import textwrap

import httpx
import pytest

from app.content.loader import Block, load_content
from tests.test_content_import import LONG, make_catalog, write


def add_question(root, answer_extra: str) -> None:
    write(
        root,
        "questions/python/media.yaml",
        textwrap.dedent(f"""\
        slug: media
        title: Вопрос с картинкой и схемой
        category: python
        difficulty: easy
        companies: []
        question:
          - p: Объясните на схеме.
        answer:
          - p: "{LONG}"
        """)
        + textwrap.indent(textwrap.dedent(answer_extra), "  "),
    )


def test_image_and_diagram_blocks_are_converted_for_api(tmp_path):
    make_catalog(tmp_path)
    (tmp_path / "images/python").mkdir(parents=True)
    (tmp_path / "images/python/scheme.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>")
    add_question(
        tmp_path,
        """\
        - image: python/scheme.svg
          alt: Схема
          caption: Подпись
        - diagram: |
            flowchart LR
              A --> B
        """,
    )
    content = load_content(tmp_path)
    assert content.errors == []
    q = next(q for q in content.questions if q.slug == "media")
    image, diagram = (b.to_api() for b in q.answer[1:])
    assert image == {
        "type": "image",
        "data": {"url": "media/python/scheme.svg", "alt": "Схема", "caption": "Подпись"},
    }
    assert diagram == {"type": "diagram", "data": {"code": "flowchart LR\n  A --> B"}}


def test_missing_image_file_is_reported(tmp_path):
    make_catalog(tmp_path)
    add_question(tmp_path, "- image: python/nope.png\n  alt: Нет файла\n")
    assert any("нет файла images/python/nope.png" in e for e in load_content(tmp_path).errors)


@pytest.mark.parametrize(
    ("block", "message"),
    [
        ({"image": "python/a.png"}, "нужен alt"),
        ({"image": "../secret.png", "alt": "x"}, "путь внутри content/images"),
        ({"image": "python/a.exe", "alt": "x"}, "путь внутри content/images"),
        ({"p": "текст", "caption": "подпись"}, "caption допустим только"),
        ({"diagram": "flowchart LR", "alt": "x"}, "alt допустим только"),
        ({"diagram": "   "}, "пустой блок diagram"),
    ],
)
def test_invalid_media_blocks_are_rejected(block, message):
    with pytest.raises(ValueError, match=message):
        Block.model_validate(block)


def test_media_blocks_do_not_count_towards_answer_length():
    assert Block(image="python/a.png", alt="x" * 1000).text_chars == 0
    assert Block(diagram="flowchart LR\n" * 100).text_chars == 0
    assert Block(p="абв").text_chars == 3


async def test_media_is_served_with_restrictive_headers(tmp_path, monkeypatch):
    from app.core import media
    from app.core.main import create_app

    (tmp_path / "python").mkdir()
    (tmp_path / "python/scheme.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'/>")
    monkeypatch.setattr(media, "MEDIA_DIR", tmp_path)
    app = create_app()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        ok = await client.get("/api/v1/media/python/scheme.svg")
        assert ok.status_code == 200
        assert ok.headers["content-type"].startswith("image/svg+xml")
        assert "default-src 'none'" in ok.headers["content-security-policy"]
        assert "sandbox" in ok.headers["content-security-policy"]
        assert ok.headers["cache-control"] == "public, max-age=86400"
        assert (await client.get("/api/v1/media/python/missing.svg")).status_code == 404
        assert (await client.get("/api/v1/media/../loader.py")).status_code == 404


def test_answer_without_visual_is_rejected(tmp_path):
    make_catalog(tmp_path)
    add_question(tmp_path, "- warning: Только текст без схемы.\n")
    errors = load_content(tmp_path).errors
    assert any("media.yaml" in e and "нет схемы, картинки или таблицы" in e for e in errors)


@pytest.mark.parametrize(
    "block, visual",
    [
        ({"diagram": "flowchart LR\n  A --> B"}, True),
        ({"image": "python/a.svg", "alt": "Схема"}, True),
        ({"p": "Сравнение:\n\n| list | tuple |\n|---|:---:|\n| да | нет |"}, True),
        ({"p": "| a | b |\n| --- | --- |"}, True),
        ({"p": "Просто текст с символом | внутри"}, False),
        ({"code": "| a | b |\n|---|---|", "lang": "text"}, False),
        ({"info": "| a | b |\n|---|---|\n| 1 | 2 |"}, False),
    ],
)
def test_visual_blocks_are_detected(block, visual):
    assert Block.model_validate(block).is_visual is visual
