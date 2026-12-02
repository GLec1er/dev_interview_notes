"""Записи из content/ меняются только через YAML (T1.9)."""

from app.core.errors import ConflictError


def ensure_editable(obj) -> None:
    """409, если запись управляется каталогом content/ (source='content')."""
    if obj is not None and getattr(obj, "source", "admin") == "content":
        raise ConflictError(
            "Запись управляется каталогом content/ — правьте YAML-файл в репозитории, "
            "а не админку (следующий деплой перезапишет изменения)"
        )
