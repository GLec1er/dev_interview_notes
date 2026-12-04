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

    return contents


CONSTRUCTOR_KINDS = ("sequence",)
CONSTRUCTOR_MODES = ("replace", "with_text")


def _validate_constructor(data: Any) -> None:
    """Блок конструктора: в вопросе — перемешанные куски (pieces), в ответе — эталон (solution)."""
    if not isinstance(data, dict) or data.get("kind") not in CONSTRUCTOR_KINDS:
        raise ValueError(f"Constructor-блок: data.kind должен быть одним из {CONSTRUCTOR_KINDS}")
    mode = data.get("mode", "replace")
    if mode not in CONSTRUCTOR_MODES:
        raise ValueError(f"Constructor-блок: data.mode должен быть одним из {CONSTRUCTOR_MODES}")
    if mode == "with_text" and not str(data.get("text_prompt", "")).strip():
        raise ValueError("Constructor-блок with_text должен содержать data.text_prompt")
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
