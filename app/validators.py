from typing import Any

from app.db.models.question import ContentType, ProgrammingLanguage


def validate_content_structure(contents: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Валидирует структуру блоков контента."""
    if not isinstance(contents, list):
        raise ValueError("contents должен быть списком")

    for block in contents:
        if not isinstance(block, dict):
            raise ValueError("Каждый блок должен быть словарем")

        # Проверка обязательных полей
        if "type" not in block:
            raise ValueError("Блок должен иметь поле 'type'")

        # Проверка типа блока
        if block["type"] not in [t.value for t in ContentType]:
            raise ValueError(f"Неверный тип блока: {block['type']}")

        # Валидация специфичных полей для разных типов
        if block["type"] == ContentType.CODE.value:
            # Проверка наличия data
            if "data" not in block or not isinstance(block["data"], dict):
                raise ValueError("Code-блок должен содержать поле 'data' (словарь)")

            # Проверка наличия кода в data
            if "code" not in block["data"]:
                raise ValueError("Code-блок должен содержать поле 'data.code'")

            # Установка языка по умолчанию
            if "language" not in block["data"]:
                raise ValueError(f"Нет блока language: {block['language']}")
            elif block["data"]["language"] not in [lang.value for lang in ProgrammingLanguage]:
                raise ValueError(f"Неверный язык программирования: {block['language']}")

        if block["type"] == ContentType.IMAGE.value:
            data = block.get("data")
            if not isinstance(data, dict) or not data.get("url"):
                raise ValueError("Image-блок должен содержать поле 'data.url'")

        if block["type"] == ContentType.DIAGRAM.value:
            data = block.get("data")
            if not isinstance(data, dict) or not str(data.get("code", "")).strip():
                raise ValueError("Diagram-блок должен содержать поле 'data.code' (схема Mermaid)")

        if block["type"] == ContentType.CONSTRUCTOR.value:
            _validate_constructor(block.get("data"))

        if block["type"] == ContentType.PRACTICE.value:
            _validate_practice(block.get("data"))

    return contents


PRACTICE_COMPARE = ("exact", "unordered", "unordered_deep", "float")
SQL_PRACTICE_COMPARE = ("unordered", "ordered")


def _validate_practice(data: Any) -> None:
    """Задача с запуском кода. Python: функция entry и тесты {args, expected}.
    SQL: schema, columns и тесты {setup?, expected: строки}."""
    lang = data.get("lang") if isinstance(data, dict) else None
    if lang not in ("python", "sql"):
        raise ValueError("Practice-блок: data.lang должен быть python или sql")
    required = ("entry", "starter") if lang == "python" else ("schema_sql", "starter")
    for key in required:
        if not isinstance(data.get(key), str) or not data[key].strip():
            raise ValueError(f"Practice-блок должен содержать data.{key}")
    allowed = PRACTICE_COMPARE if lang == "python" else SQL_PRACTICE_COMPARE
    if data.get("compare", allowed[0]) not in allowed:
        raise ValueError(f"Practice-блок: data.compare должен быть одним из {allowed}")
    cases = data.get("cases")
    if not isinstance(cases, list) or not cases:
        raise ValueError("Practice-блок должен содержать непустой data.cases")
    if lang == "python":
        for case in cases:
            if (
                not isinstance(case, dict)
                or not isinstance(case.get("args"), list)
                or "expected" not in case
            ):
                raise ValueError(
                    "Каждый тест practice-блока должен содержать args (список) и expected"
                )
        return
    columns = data.get("columns")
    if not isinstance(columns, list) or not columns or not all(isinstance(c, str) for c in columns):
        raise ValueError("SQL practice-блок должен содержать data.columns (имена колонок)")
    for case in cases:
        rows = case.get("expected") if isinstance(case, dict) else None
        if (
            not isinstance(rows, list)
            or not all(isinstance(r, list) and len(r) == len(columns) for r in rows)
            or not isinstance(case.get("setup", ""), str)
        ):
            raise ValueError(
                "Каждый тест SQL practice-блока: setup (строка) и expected — строки по числу колонок"
            )


CONSTRUCTOR_KINDS = ("sequence", "schema")
CONSTRUCTOR_MODES = ("replace", "with_text")


def _validate_constructor(data: Any) -> None:
    """Блок конструктора: в вопросе — перемешанные куски (pieces), в ответе — эталон.

    Эталон sequence — шаги (solution), эталон schema — таблицы с полями (schema).
    """
    if not isinstance(data, dict) or data.get("kind") not in CONSTRUCTOR_KINDS:
        raise ValueError(f"Constructor-блок: data.kind должен быть одним из {CONSTRUCTOR_KINDS}")
    mode = data.get("mode", "replace")
    if mode not in CONSTRUCTOR_MODES:
        raise ValueError(f"Constructor-блок: data.mode должен быть одним из {CONSTRUCTOR_MODES}")
    if mode == "with_text" and not str(data.get("text_prompt", "")).strip():
        raise ValueError("Constructor-блок with_text должен содержать data.text_prompt")
    if "pieces" not in data and data["kind"] == "schema":
        _validate_schema(data.get("schema"))
        return
    if "pieces" in data and data["kind"] == "schema":
        tables = data.get("tables")
        if (
            not isinstance(tables, list)
            or not tables
            or not all(isinstance(t, str) and t.strip() for t in tables)
        ):
            raise ValueError("Constructor-блок schema должен содержать непустой data.tables")
    items = data.get("pieces") if "pieces" in data else data.get("solution")
    if not isinstance(items, list) or not items:
        raise ValueError("Constructor-блок должен содержать непустой data.pieces или data.solution")
    ids = []
    for item in items:
        if (
            not isinstance(item, dict)
            or not str(item.get("id", "")).strip()
            or not str(item.get("text", "")).strip()
        ):
            raise ValueError("Каждый кусок конструктора должен содержать id и text")
        ids.append(item["id"])
    if len(set(ids)) != len(ids):
        raise ValueError("id кусков конструктора должны быть уникальны")


def _validate_schema(schema: Any) -> None:
    """Эталонная схема: таблицы с непустыми полями, ref — на таблицу из этой же схемы."""
    if not isinstance(schema, list) or not schema:
        raise ValueError("Constructor-блок schema должен содержать непустой data.schema")
    names = [t.get("name") if isinstance(t, dict) else None for t in schema]
    if not all(isinstance(n, str) and n.strip() for n in names) or len(set(names)) != len(names):
        raise ValueError("Таблицы схемы должны иметь уникальные непустые имена")
    for table in schema:
        fields = table.get("fields")
        if not isinstance(fields, list) or not fields:
            raise ValueError(f"Таблица {table['name']}: нужны поля")
        for f in fields:
            if not isinstance(f, dict) or not str(f.get("name", "")).strip():
                raise ValueError(f"Таблица {table['name']}: у поля нет имени")
            if f.get("ref") is not None and f["ref"] not in names:
                raise ValueError(f"Таблица {table['name']}: ссылка на неизвестную таблицу")
