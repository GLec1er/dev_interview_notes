"""Проверка решения задачи на тестах (practice в YAML вопроса).

Один и тот же файл выполняет браузер (Pyodide в Web Worker) и CI
(``python -m app.scripts.import_content --run-practice``), поэтому вердикт
«тест пройден» везде одинаковый. Только стандартная библиотека.

Обмен — JSON-строками: аргументы и ожидаемое значение приходят JSON, результат
уходит JSON, чтобы не возиться с прокси Pyodide.
"""

import contextlib
import io
import json
import math
import time
import traceback

SOLUTION_FILE = "solution.py"
STDOUT_LIMIT = 4000
SHOW_LIMIT = 2000
FLOAT_TOL = 1e-6
COMPARE_MODES = ("exact", "unordered", "unordered_deep", "float")


class _Unshowable(Exception):
    pass


def _plain(value):
    """Результат функции в JSON-совместимом виде: кортеж — список, множество — отсортированный список."""
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return repr(value)
        return value
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    if isinstance(value, (set, frozenset)):
        return sorted((_plain(v) for v in value), key=_key)
    if isinstance(value, dict):
        return {str(k): _plain(v) for k, v in value.items()}
    raise _Unshowable(type(value).__name__)


def _key(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False)


def _deep_sorted(value):
    if isinstance(value, list):
        return sorted((_deep_sorted(v) for v in value), key=_key)
    if isinstance(value, dict):
        return {k: _deep_sorted(v) for k, v in value.items()}
    return value


def _same(a, b, tol):
    """Строгое равенство: True не равно 1, но 2 и 2.0 равны; с допуском — для float."""
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if tol:
            return math.isclose(a, b, rel_tol=tol, abs_tol=tol)
        return a == b
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_same(x, y, tol) for x, y in zip(a, b, strict=True))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_same(a[k], b[k], tol) for k in a)
    return type(a) is type(b) and a == b


def matches(got, expected, mode="exact"):
    """Совпадает ли результат (уже в JSON-виде) с ожидаемым при данном способе сравнения."""
    if mode == "unordered":
        if not (isinstance(got, list) and isinstance(expected, list)):
            return False
        got, expected = sorted(got, key=_key), sorted(expected, key=_key)
    elif mode == "unordered_deep":
        got, expected = _deep_sorted(got), _deep_sorted(expected)
    return _same(got, expected, FLOAT_TOL if mode == "float" else 0)


def _show(value):
    try:
        text = json.dumps(_plain(value), ensure_ascii=False)
    except (_Unshowable, TypeError, ValueError, RecursionError):
        text = repr(value)
    return text if len(text) <= SHOW_LIMIT else text[:SHOW_LIMIT] + "…"


def _error_text(exc):
    """Трассировка только по строкам решения: внутренности проверки кандидату не нужны."""
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == SOLUTION_FILE]
    lines = ["Traceback (most recent call last):\n"] if frames else []
    lines += traceback.format_list(frames)
    lines += traceback.format_exception_only(type(exc), exc)
    return "".join(lines).rstrip()


class _Capped(io.StringIO):
    def write(self, s):
        if self.tell() < STDOUT_LIMIT:
            super().write(s[: STDOUT_LIMIT - self.tell()])
        return len(s)


_solution = {}


def load_solution(code, entry):
    """Выполняет код кандидата. Возвращает JSON {ok, error, stdout}."""
    _solution.clear()
    out = _Capped()
    namespace = {"__name__": "solution"}
    try:
        compiled = compile(code, SOLUTION_FILE, "exec")
        with contextlib.redirect_stdout(out):
            exec(compiled, namespace)
    except BaseException as exc:  # noqa: BLE001 — любая ошибка кода кандидата
        if isinstance(exc, KeyboardInterrupt):
            raise
        return json.dumps({"ok": False, "error": _error_text(exc), "stdout": out.getvalue()})
    func = namespace.get(entry)
    if not callable(func):
        return json.dumps(
            {"ok": False, "error": f"Не найдена функция {entry}(...)", "stdout": out.getvalue()}
        )
    _solution["func"] = func
    return json.dumps({"ok": True, "error": None, "stdout": out.getvalue()})


def run_case(args_json, expected_json, mode="exact"):
    """Один тест: вызывает функцию решения с аргументами. Возвращает JSON {ok, got, error, stdout, ms}."""
    func = _solution.get("func")
    if func is None:
        return json.dumps(
            {"ok": False, "got": None, "error": "Решение не загружено", "stdout": "", "ms": 0}
        )
    args = json.loads(args_json)
    expected = json.loads(expected_json)
    out = _Capped()
    started = time.perf_counter()
    try:
        with contextlib.redirect_stdout(out):
            value = func(*args)
    except BaseException as exc:  # noqa: BLE001
        if isinstance(exc, KeyboardInterrupt):
            raise
        ms = round((time.perf_counter() - started) * 1000)
        return json.dumps(
            {
                "ok": False,
                "got": None,
                "error": _error_text(exc),
                "stdout": out.getvalue(),
                "ms": ms,
            }
        )
    ms = round((time.perf_counter() - started) * 1000)
    try:
        ok = matches(_plain(value), expected, mode)
    except (_Unshowable, RecursionError):
        ok = False
    return json.dumps(
        {"ok": ok, "got": _show(value), "error": None, "stdout": out.getvalue(), "ms": ms},
        ensure_ascii=False,
    )
