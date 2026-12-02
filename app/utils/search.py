"""Поиск по подстроке: экранирование спецсимволов LIKE."""

ESCAPE_CHAR = "/"
MAX_QUERY_LENGTH = 200


def like_pattern(q: str) -> str:
    """Шаблон ``%q%`` для ILIKE ... ESCAPE '/': ``%``, ``_`` и ``/`` из ввода — обычные символы."""
    literal = q.strip().replace("/", "//").replace("%", "/%").replace("_", "/_")
    return f"%{literal}%"
