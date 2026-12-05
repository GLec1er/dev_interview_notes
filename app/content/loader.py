"""Загрузка и проверка контента из каталога content/ (без обращения к БД)."""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, ValidationError, model_validator

from app.validators import validate_content_structure

CONTENT_DIR = Path(__file__).resolve().parents[2] / "content"
SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
CODE_LANGUAGES = {
    "python",
    "sql",
    "bash",
    "html",
    "css",
    "json",
    "yaml",
    "markdown",
    "text",
    "other",
}
# Короче этого ответ считается заготовкой, а не разбором.
MIN_ANSWER_CHARS = 600
# Картинки лежат в content/images/ и отдаются API по адресу {API_PREFIX}/media/<путь>.
IMAGES_DIR = "images"
MEDIA_URL_PREFIX = "media/"
IMAGE_PATH_RE = re.compile(
    r"^[a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*)*\.(png|jpe?g|webp|svg|gif)$"
)
BLOCK_KINDS = ("p", "h", "code", "info", "warning", "image", "diagram")
TEXT_KINDS = ("p", "h", "code", "info", "warning")
# Строка заголовка GFM-таблицы и следующая за ней строка-разделитель |---|---|
GFM_TABLE_RE = re.compile(
    r"^[ \t]*\|.*\|[ \t]*\n[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$", re.M
)


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CategoryEntry(Strict):
    slug: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=100)
    description: str
    renamed_from: str | None = None  # прежний slug: переименование только явной картой


class CompanyEntry(Strict):
    slug: str = Field(min_length=1, max_length=255)
    source_slug: str
    name: str = Field(min_length=1, max_length=200)
    description: str
    renamed_from: str | None = None


class Block(Strict):
    """Блок контента в авторском формате: ровно одно из p / h / code / info / warning / image / diagram."""

    p: str | None = None
    h: str | None = None
    code: str | None = None
    info: str | None = None
    warning: str | None = None
    # image: путь внутри content/images/ (например python/names-and-objects.svg), alt обязателен
    image: str | None = None
    # diagram: схема в синтаксисе Mermaid (flowchart, sequenceDiagram, ...), рисуется в браузере
    diagram: str | None = None
    alt: str | None = None
    caption: str | None = None
    lang: str | None = None
    runnable: bool = False
    expect: str | None = None

    @model_validator(mode="after")
    def check_kind(self) -> Block:
        kinds = [k for k in BLOCK_KINDS if getattr(self, k) is not None]
        if len(kinds) != 1:
            raise ValueError(
                f"блок должен содержать ровно один из {'/'.join(BLOCK_KINDS)}, найдено: {kinds}"
            )
        text = getattr(self, kinds[0])
        if not text.strip():
            raise ValueError(f"пустой блок {kinds[0]}")
        if self.image is not None:
            if not IMAGE_PATH_RE.match(self.image):
                raise ValueError(
                    "image: путь внутри content/images/ из a-z, 0-9, -, _ и расширение png/jpg/webp/svg/gif"
                )
            if not (self.alt and self.alt.strip()):
                raise ValueError("image: нужен alt — текстовое описание картинки")
        elif self.alt is not None:
            raise ValueError("alt допустим только в image-блоке")
        if self.caption is not None and self.image is None and self.diagram is None:
            raise ValueError("caption допустим только в image- и diagram-блоках")
        if self.code is not None:
            if self.lang not in CODE_LANGUAGES:
                raise ValueError(f"code-блок: lang должен быть одним из {sorted(CODE_LANGUAGES)}")
            if self.runnable and self.lang not in ("python", "sql"):
                raise ValueError("runnable поддерживается только для python и sql")
        elif self.lang or self.runnable or self.expect is not None:
            raise ValueError("lang/runnable/expect допустимы только в code-блоке")
        if self.expect is not None and not self.runnable:
            raise ValueError("expect требует runnable: true")
        return self

    @property
    def kind(self) -> str:
        return next(k for k in BLOCK_KINDS if getattr(self, k) is not None)

    @property
    def is_visual(self) -> bool:
        """Схема, картинка или абзац с GFM-таблицей: визуал, который обязателен в каждом ответе."""
        return self.kind in ("image", "diagram") or (
            self.p is not None and GFM_TABLE_RE.search(self.p) is not None
        )

    @property
    def text_chars(self) -> int:
        """Длина текста блока для проверки объёма ответа (картинки и схемы не считаются)."""
        return len(getattr(self, self.kind)) if self.kind in TEXT_KINDS else 0

    def to_api(self) -> dict[str, Any]:
        if self.p is not None:
            return {"type": "paragraph", "data": {"text": self.p.strip()}}
        if self.h is not None:
            return {"type": "heading", "data": {"text": self.h.strip(), "level": 2}}
        if self.code is not None:
            return {"type": "code", "data": {"code": self.code.rstrip("\n"), "language": self.lang}}
        if self.info is not None:
            return {"type": "info", "data": {"text": self.info.strip()}}
        if self.image is not None:
            data = {"url": MEDIA_URL_PREFIX + self.image, "alt": self.alt.strip()}
            if self.caption:
                data["caption"] = self.caption.strip()
            return {"type": "image", "data": data}
        if self.diagram is not None:
            data = {"code": self.diagram.strip()}
            if self.caption:
                data["caption"] = self.caption.strip()
            return {"type": "diagram", "data": data}
        return {"type": "warning", "data": {"text": self.warning.strip()}}


class BuildStep(Strict):
    text: str = Field(min_length=1, max_length=200)
    # Вложенность: тело цикла или ветки — на уровень глубже заголовка
    indent: int = Field(0, ge=0, le=3)


IDENT_RE = re.compile(r"^[a-z_][a-z0-9_]*$")


class SchemaField(Strict):
    name: str = Field(min_length=1, max_length=40)
    # ref: внешний ключ — на какую таблицу ссылается поле
    ref: str | None = None


class SchemaTable(Strict):
    name: str = Field(min_length=1, max_length=40)
    # Поле — строка (имя) или {name, ref} для внешнего ключа
    fields: list[str | SchemaField] = Field(min_length=1, max_length=8)

    @property
    def columns(self) -> list[SchemaField]:
        return [f if isinstance(f, SchemaField) else SchemaField(name=f) for f in self.fields]


class BuildTask(Strict):
    """Задание-конструктор: решение собирается из блоков.

    sequence — алгоритм из шагов (задача Парсонса): шаги пишутся в правильном порядке,
    в вопрос уходят перемешанные куски, в эталон — решение с вложенностью.
    schema — схема БД: таблицы заданы, кандидат раскладывает по ним поля и отмечает
    внешние ключи; в вопрос уходят имена таблиц и перемешанные поля, в эталон — схема.
    """

    kind: Literal["sequence", "schema"] = "sequence"
    # replace — конструктор вместо текстового ответа; with_text — рядом с ним
    mode: Literal["replace", "with_text"] = "replace"
    prompt: str = Field(min_length=5, max_length=300)
    # with_text: что кандидат объясняет словами (ИИ оценивает только эту часть)
    text_prompt: str | None = Field(None, min_length=5, max_length=300)
    steps: list[BuildStep] = Field(default_factory=list, max_length=12)
    tables: list[SchemaTable] = Field(default_factory=list, max_length=6)
    distractors: list[str] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def check_task(self) -> BuildTask:
        if (self.mode == "with_text") != (self.text_prompt is not None):
            raise ValueError("text_prompt нужен для mode: with_text и только для него")
        if any(not d.strip() for d in self.distractors):
            raise ValueError("пустой отвлекающий блок")
        if self.kind == "sequence":
            self._check_sequence()
        else:
            self._check_schema()
        return self

    def _check_sequence(self) -> None:
        if self.tables:
            raise ValueError("tables допустимы только для kind: schema")
        if not 3 <= len(self.steps) <= 12:
            raise ValueError("steps: от 3 до 12 шагов")
        if self.steps[0].indent != 0:
            raise ValueError("первый шаг конструктора должен быть без отступа")
        for prev, cur in zip(self.steps, self.steps[1:], strict=False):
            if cur.indent > prev.indent + 1:
                raise ValueError(f"шаг «{cur.text}»: отступ растёт больше чем на один уровень")
        texts = [_norm(s.text) for s in self.steps] + [_norm(d) for d in self.distractors]
        if len(set(texts)) != len(texts):
            raise ValueError("тексты шагов и отвлекающих блоков должны различаться")

    def _check_schema(self) -> None:
        if self.steps:
            raise ValueError("steps допустимы только для kind: sequence")
        if not 2 <= len(self.tables) <= 6:
            raise ValueError("tables: от 2 до 6 таблиц")
        names = [t.name for t in self.tables]
        if len(set(names)) != len(names):
            raise ValueError("имена таблиц повторяются")
        field_names: set[str] = set()
        for t in self.tables:
            cols = [c.name for c in t.columns]
            for ident in (t.name, *cols):
                if not IDENT_RE.match(ident):
                    raise ValueError(f"«{ident}»: имя из a-z, 0-9 и _, начинается с буквы или _")
            if len(set(cols)) != len(cols):
                raise ValueError(f"таблица {t.name}: поля повторяются")
            for c in t.columns:
                if c.ref is not None and c.ref not in names:
                    raise ValueError(f"{t.name}.{c.name}: ссылка на неизвестную таблицу {c.ref}")
            field_names.update(cols)
        for d in self.distractors:
            if not IDENT_RE.match(d.strip()):
                raise ValueError(f"«{d}»: имя из a-z, 0-9 и _, начинается с буквы или _")
            if d.strip() in field_names:
                raise ValueError(f"отвлекающее поле {d} совпадает с настоящим")
        if len(set(self.distractors)) != len(self.distractors):
            raise ValueError("отвлекающие поля повторяются")

    def _piece_id(self, slug: str, text: str) -> str:
        # id не выдаёт позицию шага или таблицу поля: короткий хэш
        return hashlib.sha1(f"{slug}:{_norm(text)}".encode()).hexdigest()[:8]

    def _shuffle(self, slug: str, pieces: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Порядок кусков стабилен между импортами и не совпадает с ответом."""
        shuffled = sorted(
            pieces, key=lambda p: hashlib.sha1(f"{slug}:{p['id']}".encode()).hexdigest()
        )
        real = [p["id"] for p in pieces if not p.get("distractor")]
        if [p["id"] for p in shuffled if p["id"] in real] == real:
            shuffled.reverse()
        return [{"id": p["id"], "text": p["text"]} for p in shuffled]

    def question_block(self, slug: str) -> dict[str, Any]:
        """Куски для сборки: правильные и отвлекающие вперемешку."""
        data: dict[str, Any] = {"kind": self.kind, "mode": self.mode, "prompt": self.prompt.strip()}
        if self.text_prompt:
            data["text_prompt"] = self.text_prompt.strip()
        if self.kind == "sequence":
            texts = [s.text.strip() for s in self.steps]
            pieces = [{"id": self._piece_id(slug, t), "text": t} for t in texts]
        else:
            data["tables"] = [t.name for t in self.tables]
            # поле с одинаковым именем (id) в разных таблицах — разные куски
            pieces = [
                {"id": self._piece_id(slug, f"{t.name}.{c.name}"), "text": c.name}
                for t in self.tables
                for c in t.columns
            ]
        pieces += [
            {"id": self._piece_id(slug, d), "text": d.strip(), "distractor": True}
            for d in self.distractors
        ]
        data["pieces"] = self._shuffle(slug, pieces)
        return {"type": "constructor", "data": data}

    def answer_block(self, slug: str) -> dict[str, Any]:
        """Эталон: шаги в правильном порядке с вложенностью или схема с внешними ключами."""
        if self.kind == "schema":
            schema = [
                {
                    "name": t.name,
                    "fields": [
                        {"name": c.name, **({"ref": c.ref} if c.ref else {})} for c in t.columns
                    ],
                }
                for t in self.tables
            ]
            return {"type": "constructor", "data": {"kind": "schema", "schema": schema}}
        solution = [
            {"id": self._piece_id(slug, s.text), "text": s.text.strip(), "indent": s.indent}
            for s in self.steps
        ]
        return {"type": "constructor", "data": {"kind": self.kind, "solution": solution}}


PRACTICE_COMPARE = ("exact", "unordered", "unordered_deep", "float")
# SQL: порядок строк важен (в условии есть сортировка) или нет
SQL_PRACTICE_COMPARE = ("unordered", "ordered")
# Тесты едут в браузер вместе с вопросом: держим их компактными
PRACTICE_MAX_JSON = 20_000


class PracticeCase(Strict):
    """Тест. Python: аргументы вызова и ожидаемый результат (JSON-значения).
    SQL: данные (setup — INSERT поверх общей схемы) и ожидаемые строки результата."""

    args: list[Any] | None = None
    setup: str | None = Field(default=None, max_length=5000)
    expected: Any
    # Пример из условия: виден сразу и запускается кнопкой «Запустить»
    example: bool = False


class PracticeTask(Strict):
    """Задача с запуском кода. Python: кандидат пишет функцию entry, браузер проверяет её на тестах.
    SQL: кандидат пишет запрос к таблицам из schema, PGlite в браузере сверяет строки результата.

    Эталон для проверки тестов в CI. Python: последний runnable python-блок ответа, где определена
    функция entry (или поле solution). SQL: поле solution.
    """

    lang: Literal["python", "sql"] = "python"
    entry: str | None = Field(default=None, min_length=1, max_length=60)
    starter: str = Field(min_length=1, max_length=2000)
    compare: str | None = None
    # SQL: общая схема (CREATE TABLE …) и имена колонок результата для заголовков таблиц
    schema_sql: str | None = Field(default=None, alias="schema", min_length=1, max_length=5000)
    columns: list[str] | None = Field(default=None, min_length=1, max_length=12)
    cases: list[PracticeCase] = Field(min_length=3, max_length=30)
    # Эталон, если в ответе нет блока с функцией entry; для SQL — обязателен
    solution: str | None = None

    @model_validator(mode="after")
    def check_task(self) -> PracticeTask:
        if self.lang == "python":
            self._check_python()
        else:
            self._check_sql()
        if not any(c.example for c in self.cases):
            raise ValueError("нужен хотя бы один тест-пример (example: true) из условия")
        if all(c.example for c in self.cases):
            raise ValueError("кроме примеров нужны дополнительные тесты (краевые случаи)")
        try:
            size = len(json.dumps(self._api_cases(), ensure_ascii=False, allow_nan=False))
        except (TypeError, ValueError) as e:
            hint = (
                " (даты и время пишите строкой в кавычках: '2024-01-05')"
                if self.lang == "sql"
                else ""
            )
            raise ValueError(f"тесты должны быть JSON-значениями{hint}: {e}") from e
        if size > PRACTICE_MAX_JSON:
            raise ValueError(f"тесты слишком большие ({size} > {PRACTICE_MAX_JSON} символов JSON)")
        return self

    def _check_python(self) -> None:
        if self.schema_sql is not None or self.columns is not None:
            raise ValueError("schema и columns — только для lang: sql")
        if self.entry is None or not re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", self.entry):
            raise ValueError("entry: имя функции Python")
        if not re.search(rf"^def {re.escape(self.entry)}\(", self.starter, re.M):
            raise ValueError(f"starter должен объявлять def {self.entry}(...)")
        self.compare = self.compare or "exact"
        if self.compare not in PRACTICE_COMPARE:
            raise ValueError(f"compare для python: одно из {', '.join(PRACTICE_COMPARE)}")
        for c in self.cases:
            if c.args is None or c.setup is not None:
                raise ValueError(
                    "тест python-задачи: args (список аргументов) и expected, без setup"
                )

    def _check_sql(self) -> None:
        if self.entry is not None:
            raise ValueError("entry — только для python: SQL-задача проверяет результат запроса")
        if not self.schema_sql or not self.columns:
            raise ValueError(
                "SQL-задаче нужны schema (CREATE TABLE …) и columns (колонки результата)"
            )
        if not self.solution:
            raise ValueError("SQL-задаче нужен эталон в поле solution")
        self.compare = self.compare or "unordered"
        if self.compare not in SQL_PRACTICE_COMPARE:
            raise ValueError(f"compare для sql: одно из {', '.join(SQL_PRACTICE_COMPARE)}")
        if self.compare == "ordered" and not re.search(r"\border\s+by\b", self.solution, re.I):
            raise ValueError(
                "compare: ordered, а в solution нет ORDER BY — порядок строк не определён"
            )
        width = len(self.columns)
        for i, c in enumerate(self.cases, 1):
            if c.args is not None:
                raise ValueError("тест SQL-задачи: setup (данные) и expected (строки), без args")
            rows = c.expected
            if not isinstance(rows, list) or not all(isinstance(r, list) for r in rows):
                raise ValueError(f"тест {i}: expected — список строк, строка — список значений")
            for row in rows:
                if len(row) != width:
                    raise ValueError(
                        f"тест {i}: строка {row} — {len(row)} значений, а колонок {width}"
                    )
                for cell in row:
                    if cell is not None and not isinstance(cell, str | int | float | bool):
                        raise ValueError(
                            f"тест {i}: значение {cell!r} — пишите текст, число, true/false или null "
                            "(даты — строкой в кавычках: '2024-01-05')"
                        )

    def _api_cases(self) -> list[dict[str, Any]]:
        if self.lang == "sql":
            return [
                {
                    **({"setup": c.setup.rstrip("\n") + "\n"} if c.setup else {}),
                    "expected": c.expected,
                    **({"example": True} if c.example else {}),
                }
                for c in self.cases
            ]
        return [
            {"args": c.args, "expected": c.expected, **({"example": True} if c.example else {})}
            for c in self.cases
        ]

    def reference(self, answer: list[Block]) -> str | None:
        """Код эталона для проверки тестов: поле solution или блок ответа с функцией entry."""
        if self.solution or self.lang == "sql":
            return self.solution
        pattern = re.compile(rf"^def {re.escape(self.entry or '')}\(", re.M)
        found = [
            b.code
            for b in answer
            if b.code is not None and b.lang == "python" and b.runnable and pattern.search(b.code)
        ]
        return found[-1] if found else None

    def question_block(self) -> dict[str, Any]:
        data: dict[str, Any] = {"lang": self.lang}
        if self.lang == "sql":
            data["schema_sql"] = self.schema_sql.rstrip("\n") + "\n"  # type: ignore[union-attr]
            data["columns"] = self.columns
        else:
            data["entry"] = self.entry
        data["starter"] = self.starter.rstrip("\n") + "\n"
        data["compare"] = self.compare
        data["cases"] = self._api_cases()
        return {"type": "practice", "data": data}


def _norm(text: str) -> str:
    return " ".join(text.split()).lower()


class CompanyLink(Strict):
    company: str
    source: HttpUrl


# Подсказка 1 — одна фраза-направление, подсказка 2 — план из 2–4 пунктов.
HINT_LIMITS = ((20, 220), (60, 500))


class QuestionEntry(Strict):
    slug: str = Field(min_length=1, max_length=255)
    renamed_from: str | None = None
    published: bool = True
    title: str = Field(min_length=5, max_length=500)
    category: str
    difficulty: Literal["easy", "medium", "hard"]
    companies: list[CompanyLink] = Field(default_factory=list)
    question: list[Block] = Field(min_length=1)
    answer: list[Block] = Field(min_length=2)
    # Подсказки перед эталоном: [с чего зайти, план ответа]; пусто — кнопки подсказки нет
    hints: list[str] = Field(default_factory=list)
    # Необязательное задание-конструктор (собирается в режиме собеседования)
    build: BuildTask | None = None
    # Необязательная задача с запуском кода и тестами (редактор на странице вопроса)
    practice: PracticeTask | None = None
    sources: list[HttpUrl] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_hints(self) -> QuestionEntry:
        if not self.hints:
            return self
        if len(self.hints) != len(HINT_LIMITS):
            raise ValueError("hints: ровно две подсказки — «с чего зайти» и «план ответа»")
        for i, (text, (lo, hi)) in enumerate(zip(self.hints, HINT_LIMITS, strict=True), 1):
            if not lo <= len(text.strip()) <= hi:
                raise ValueError(
                    f"hints[{i}]: от {lo} до {hi} символов, сейчас {len(text.strip())}"
                )
        return self


ROADMAP_LINK_RE = r"^/[a-z0-9][a-z0-9/_-]*$"


class RoadmapStep(Strict):
    """Шаг роадмапа: вопросы одной категории и/или ссылка на раздел приложения.

    Шаг-ссылка (``link: /system-design/ch7``) может быть без вопросов и категории:
    его отмечают пройденным вручную. ``about`` — пара фраз о том, что разобрать в шаге.
    """

    title: str = Field(min_length=1, max_length=200)
    category: str | None = None
    questions: list[str] = Field(default_factory=list)
    link: str | None = Field(None, max_length=255, pattern=ROADMAP_LINK_RE)
    about: str | None = Field(None, min_length=1, max_length=600)

    @model_validator(mode="after")
    def _questions_or_link(self) -> RoadmapStep:
        if not self.questions and not self.link:
            raise ValueError("у шага нужны вопросы (questions) или ссылка (link)")
        if self.questions and not self.category:
            raise ValueError("у шага с вопросами нужна категория (category)")
        if self.category and not self.questions:
            raise ValueError("category без questions: укажите вопросы шага или уберите категорию")
        return self


class RoadmapEntry(Strict):
    slug: str = Field(min_length=1, max_length=255)
    renamed_from: str | None = None
    title: str = Field(min_length=1, max_length=255)
    profession: str = Field(min_length=1, max_length=100)
    description: str
    steps: list[RoadmapStep] = Field(min_length=1)


@dataclass
class Content:
    categories: list[CategoryEntry] = field(default_factory=list)
    companies: list[CompanyEntry] = field(default_factory=list)
    questions: list[QuestionEntry] = field(default_factory=list)
    roadmaps: list[RoadmapEntry] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    root: Path | None = None

    def company_names(self) -> dict[str, str]:
        return {c.slug: c.name for c in self.companies}


def _load_yaml(path: Path) -> Any:
    with path.open(encoding="utf-8") as f:
        return yaml.safe_load(f)


def _load_yaml_safe(path: Path, root: Path, errors: list[str]) -> Any:
    """Читает YAML; синтаксическая ошибка или отсутствие файла попадают в errors."""
    try:
        return _load_yaml(path)
    except yaml.YAMLError as e:
        errors.append(f"{path.relative_to(root)}: YAML: {e}")
    except OSError as e:
        errors.append(f"{path.relative_to(root)}: {e.strerror or e}")
    return None


def _parse(model, data, where: str, errors: list[str]):
    try:
        return model.model_validate(data)
    except ValidationError as e:
        for err in e.errors():
            loc = ".".join(str(x) for x in err["loc"])
            errors.append(f"{where}: {loc}: {err['msg']}")
        return None


def load_content(root: Path = CONTENT_DIR) -> Content:
    content = Content(root=root)
    errors = content.errors

    for i, raw in enumerate(_load_yaml_safe(root / "categories.yaml", root, errors) or []):
        item = _parse(CategoryEntry, raw, f"categories.yaml[{i}]", errors)
        if item:
            content.categories.append(item)
    for i, raw in enumerate(_load_yaml_safe(root / "companies.yaml", root, errors) or []):
        item = _parse(CompanyEntry, raw, f"companies.yaml[{i}]", errors)
        if item:
            content.companies.append(item)

    for path in sorted((root / "questions").glob("*/*.yaml")):
        rel = path.relative_to(root)
        raw = _load_yaml_safe(path, root, errors)
        if raw is None:
            continue
        item = _parse(QuestionEntry, raw, str(rel), errors)
        if not item:
            continue
        if path.stem != item.slug:
            errors.append(f"{rel}: имя файла должно совпадать со slug ({item.slug})")
        if path.parent.name != item.category:
            errors.append(f"{rel}: файл лежит в {path.parent.name}/, а category = {item.category}")
        content.questions.append(item)

    for path in sorted((root / "roadmaps").glob("*.yaml")):
        rel = path.relative_to(root)
        raw = _load_yaml_safe(path, root, errors)
        if raw is None:
            continue
        item = _parse(RoadmapEntry, raw, str(rel), errors)
        if item:
            if path.stem != item.slug:
                errors.append(f"{rel}: имя файла должно совпадать со slug ({item.slug})")
            content.roadmaps.append(item)

    _cross_check(content)
    return content


def _dupes(values: list[str]) -> list[str]:
    seen, out = set(), set()
    for v in values:
        (out if v in seen else seen).add(v)
    return sorted(out)


def _cross_check(content: Content) -> None:
    errors = content.errors
    cat_slugs = {c.slug for c in content.categories}
    company_slugs = {c.slug for c in content.companies}
    q_by_slug = {q.slug: q for q in content.questions}

    for kind, slugs in (
        ("категорий", [c.slug for c in content.categories]),
        ("компаний", [c.slug for c in content.companies]),
        ("вопросов", [q.slug for q in content.questions]),
        ("роадмапов", [r.slug for r in content.roadmaps]),
    ):
        for d in _dupes(slugs):
            errors.append(f"повтор slug среди {kind}: {d}")
        for s in slugs:
            if not SLUG_RE.match(s):
                errors.append(f"slug {s!r} ({kind}) должен состоять из a-z, 0-9 и дефисов")
    for d in _dupes([q.title.strip().lower() for q in content.questions]):
        errors.append(f"повтор заголовка вопроса: {d}")
    # name уникален в БД (категории) и служит ключом связей; дубли названий ломают импорт
    for d in _dupes([c.name.strip().lower() for c in content.categories]):
        errors.append(f"повтор названия категории: {d}")
    for d in _dupes([c.name.strip().lower() for c in content.companies]):
        errors.append(f"повтор названия компании: {d}")

    for q in content.questions:
        where = f"questions/{q.category}/{q.slug}.yaml"
        if q.category not in cat_slugs:
            errors.append(f"{where}: неизвестная категория {q.category}")
        linked = [link.company for link in q.companies]
        for d in _dupes(linked):
            errors.append(f"{where}: компания {d} указана дважды")
        for c in linked:
            if c not in company_slugs:
                errors.append(f"{where}: неизвестная компания {c}")
        if q.build and q.practice:
            errors.append(f"{where}: build и practice в одном вопросе не поддерживаются")
        if q.practice and q.practice.reference(q.answer) is None:
            errors.append(
                f"{where}: practice: нет эталона — runnable python-блока в ответе с def {q.practice.entry}(...) или поля solution"
            )
        if q.answer[0].kind != "p":
            errors.append(f"{where}: ответ должен начинаться с абзаца-сути (p)")
        if not any(b.is_visual for b in q.answer):
            errors.append(
                f"{where}: в ответе нет схемы, картинки или таблицы (diagram, image или GFM-таблица в p)"
            )
        answer_chars = sum(b.text_chars for b in q.answer)
        if answer_chars < MIN_ANSWER_CHARS:
            errors.append(
                f"{where}: ответ слишком короткий ({answer_chars} < {MIN_ANSWER_CHARS} символов)"
            )
        for part, blocks in (("question", q.question), ("answer", q.answer)):
            for b in blocks:
                if b.image and content.root and not (content.root / IMAGES_DIR / b.image).is_file():
                    errors.append(f"{where}: {part}: нет файла {IMAGES_DIR}/{b.image}")
        for part, api_blocks in (
            ("question", build_question_blocks(q)),
            ("answer", build_answer_blocks(q, {c.company: c.company for c in q.companies})),
        ):
            try:
                validate_content_structure(api_blocks)
            except ValueError as e:
                errors.append(f"{where}: {part}: {e}")

    for r in content.roadmaps:
        where = f"roadmaps/{r.slug}.yaml"
        all_q = [s for step in r.steps for s in step.questions]
        for d in _dupes(all_q):
            errors.append(f"{where}: вопрос {d} встречается в роадмапе дважды")
        for d in _dupes([step.title for step in r.steps]):
            errors.append(f"{where}: повтор названия шага {d}")
        for d in _dupes([step.link for step in r.steps if step.link]):
            errors.append(f"{where}: ссылка {d} встречается в роадмапе дважды")
        for step in r.steps:
            if step.category is not None and step.category not in cat_slugs:
                errors.append(f"{where}: шаг «{step.title}»: неизвестная категория {step.category}")
            for s in step.questions:
                q = q_by_slug.get(s)
                if not q:
                    errors.append(f"{where}: шаг «{step.title}»: нет вопроса {s}")
                elif q.category != step.category:
                    errors.append(
                        f"{where}: шаг «{step.title}»: вопрос {s} из категории {q.category}, а шаг из {step.category}"
                    )


def question_positions(content: Content) -> dict[str, int]:
    """Позиция вопроса внутри категории (с 1): порядок роадмапов, затем slug.

    Ранг вопроса — минимум по роадмапам от ``(номер шага, место в шаге)``; роадмапы берутся
    в порядке файлов. Вопросы вне роадмапов идут после них по slug. Порядок не зависит от того,
    что ещё есть в каталоге, поэтому «следующий вопрос» стабилен между импортами.
    """
    rank: dict[str, tuple[int, int]] = {}
    for roadmap in content.roadmaps:
        for step_no, step in enumerate(roadmap.steps):
            for place, slug in enumerate(step.questions):
                rank[slug] = min(rank.get(slug, (step_no, place)), (step_no, place))
    by_category: dict[str, list[QuestionEntry]] = {}
    for q in content.questions:
        by_category.setdefault(q.category, []).append(q)
    positions: dict[str, int] = {}
    for questions in by_category.values():
        ordered = sorted(questions, key=lambda q: (q.slug not in rank, rank.get(q.slug), q.slug))
        positions.update({q.slug: i for i, q in enumerate(ordered, start=1)})
    return positions


def build_question_blocks(q: QuestionEntry) -> list[dict[str, Any]]:
    """Блоки вопроса для API: текст условия, затем куски конструктора или задача с тестами."""
    blocks = [b.to_api() for b in q.question]
    if q.build:
        blocks.append(q.build.question_block(q.slug))
    if q.practice:
        blocks.append(q.practice.question_block())
    return blocks


def build_answer_blocks(q: QuestionEntry, company_names: dict[str, str]) -> list[dict[str, Any]]:
    """Блоки ответа для API: суть, эталон конструктора, остальной текст, затем источники."""
    blocks = [b.to_api() for b in q.answer]
    if q.build:
        blocks.insert(1, q.build.answer_block(q.slug))
    lines = [f"- {company_names[c.company]}: {c.source}" for c in q.companies]
    lines += [f"- {url}" for url in q.sources]
    if lines:
        blocks.append({"type": "heading", "data": {"text": "Источники", "level": 2}})
        blocks.append({"type": "paragraph", "data": {"text": "\n".join(lines)}})
    return blocks
