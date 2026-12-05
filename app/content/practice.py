"""Проверка задач с запуском кода (practice) в CI: эталон проходит все тесты, заготовка — нет.

Тесты прогоняет тот же харнесс, что и браузер (frontend/src/components/practice/harness.py),
каждый вопрос — в отдельном процессе с тайм-аутом.
"""

from __future__ import annotations

import json
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from app.content.loader import Content, QuestionEntry

HARNESS_PATH = (
    Path(__file__).resolve().parents[2] / "frontend/src/components/practice/harness.py"
)
QUESTION_TIMEOUT = 30
# В браузере Pyodide медленнее CPython в 2–3 раза, а тайм-аут теста там 4 с: эталону хватает запаса
CASE_BUDGET_MS = 800

_DRIVER = """
import json, sys
ns = {"__name__": "harness"}
exec(compile(open(sys.argv[1], encoding="utf-8").read(), "harness.py", "exec"), ns)
task = json.load(sys.stdin)
report = {"load": json.loads(ns["load_solution"](task["code"], task["entry"])), "cases": []}
if report["load"]["ok"]:
    for case in task["cases"]:
        report["cases"].append(json.loads(ns["run_case"](
            json.dumps(case["args"]), json.dumps(case["expected"]), task["compare"])))
print(json.dumps(report))
"""


@dataclass
class RunReport:
    load_error: str | None
    results: list[dict]

    @property
    def passed(self) -> int:
        return sum(1 for r in self.results if r["ok"])


def run_cases(code: str, q: QuestionEntry) -> RunReport:
    """Прогоняет код на тестах вопроса в отдельном процессе."""
    task = q.practice
    assert task is not None
    payload = {
        "code": code,
        "entry": task.entry,
        "compare": task.compare,
        "cases": [{"args": c.args, "expected": c.expected} for c in task.cases],
    }
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", _DRIVER, str(HARNESS_PATH)],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            timeout=QUESTION_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        return RunReport(f"тайм-аут {QUESTION_TIMEOUT} с", [])
    if proc.returncode != 0:
        return RunReport(proc.stderr.strip()[-800:] or f"код {proc.returncode}", [])
    report = json.loads(proc.stdout.strip().splitlines()[-1])
    load = report["load"]
    return RunReport(None if load["ok"] else load["error"], report["cases"])


def check_question(q: QuestionEntry) -> list[str]:
    """Ошибки practice-задачи вопроса: эталон должен пройти все тесты быстро, заготовка — не все."""
    task = q.practice
    if task is None:
        return []
    where = f"{q.category}/{q.slug} practice"
    reference = task.reference(q.answer)
    if reference is None:
        return [f"{where}: нет эталона с def {task.entry}(...)"]
    errors: list[str] = []
    ref = run_cases(reference, q)
    if ref.load_error:
        errors.append(f"{where}: эталон не запустился\n{ref.load_error}")
    else:
        for i, (case, result) in enumerate(zip(task.cases, ref.results, strict=True)):
            if not result["ok"]:
                detail = result["error"] or f"получено {result['got']}"
                errors.append(
                    f"{where}: тест {i + 1} {json.dumps(case.args, ensure_ascii=False)[:200]}: "
                    f"ожидалось {json.dumps(case.expected, ensure_ascii=False)[:200]}, {detail}"
                )
            elif result["ms"] > CASE_BUDGET_MS:
                errors.append(
                    f"{where}: тест {i + 1}: эталон считает {result['ms']} мс > {CASE_BUDGET_MS} мс — "
                    "в браузере упрётся в тайм-аут, уменьшите вход"
                )
    starter = run_cases(task.starter, q)
    if not starter.load_error and starter.passed == len(task.cases):
        errors.append(f"{where}: заготовка проходит все тесты — тесты ничего не проверяют")
    return errors


def run_practice(content: Content) -> int:
    failures = 0
    tasks = [q for q in content.questions if q.practice]
    for q in tasks:
        errors = check_question(q)
        for e in errors:
            print(f"FAIL {e}")
        failures += bool(errors)
    print(f"practice: {len(tasks) - failures}/{len(tasks)} задач с тестами прошли проверку")
    return failures
