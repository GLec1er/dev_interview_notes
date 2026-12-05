"""Проверка задач с запуском кода (practice) в CI: эталон проходит все тесты, заготовка — нет.

Тесты прогоняет тот же харнесс, что и браузер. Python — frontend/src/components/practice/harness.py,
каждый вопрос в отдельном процессе с тайм-аутом. SQL — sqlHarness.ts на PGlite той же версии,
что в браузере: все задачи одним вызовом node (frontend/scripts/check-sql-practice.mjs),
нужны node и `yarn install` в frontend/.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from app.content.loader import Content, QuestionEntry

FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
HARNESS_PATH = FRONTEND_DIR / "src/components/practice/harness.py"
SQL_SCRIPT = FRONTEND_DIR / "scripts/check-sql-practice.mjs"
QUESTION_TIMEOUT = 30
# Все SQL-задачи — один процесс node: PGlite поднимается около секунды
SQL_TIMEOUT = 300
# В браузере Pyodide медленнее CPython в 2–3 раза, а тайм-аут теста там 4 с: эталону хватает запаса
CASE_BUDGET_MS = 800
# PGlite в node и в браузере работает с той же скоростью, но телефоны медленнее
SQL_CASE_BUDGET_MS = 500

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


class SqlRunError(RuntimeError):
    """node или PGlite недоступны, либо скрипт проверки упал."""


def run_sql(runs: list[dict]) -> list[list[dict]]:
    """Прогоняет SQL-код на тестах в PGlite: на каждый прогон — список результатов тестов."""
    node = shutil.which("node")
    if node is None:
        raise SqlRunError(
            "нет node: SQL-задачи проверяются на PGlite (нужны node и yarn install в frontend/)"
        )
    try:
        proc = subprocess.run(
            [node, str(SQL_SCRIPT)],
            input=json.dumps(runs, ensure_ascii=False),
            capture_output=True,
            text=True,
            timeout=SQL_TIMEOUT,
            cwd=FRONTEND_DIR,
        )
    except subprocess.TimeoutExpired as e:
        raise SqlRunError(f"проверка SQL-задач дольше {SQL_TIMEOUT} с") from e
    if proc.returncode != 0:
        raise SqlRunError(proc.stderr.strip()[-1500:] or f"node: код {proc.returncode}")
    return json.loads(proc.stdout.strip().splitlines()[-1])


def _sql_run(code: str, q: QuestionEntry) -> dict:
    task = q.practice
    assert task is not None and task.columns is not None
    return {
        "schema": task.schema_sql,
        "code": code,
        "compare": task.compare,
        "width": len(task.columns),
        "cases": [{"setup": c.setup or "", "expected": c.expected} for c in task.cases],
    }


def _sql_errors(q: QuestionEntry, ref: list[dict], starter: list[dict]) -> list[str]:
    task = q.practice
    assert task is not None
    where = f"{q.category}/{q.slug} practice"
    errors: list[str] = []
    for i, (case, result) in enumerate(zip(task.cases, ref, strict=True)):
        if not result["ok"]:
            detail = (
                result["error"]
                or result["note"]
                or f"получено {json.dumps(result['rows'], ensure_ascii=False)[:300]}"
            )
            errors.append(
                f"{where}: тест {i + 1}: эталон не прошёл: ожидалось "
                f"{json.dumps(case.expected, ensure_ascii=False)[:300]}, {detail}"
            )
        elif result["ms"] > SQL_CASE_BUDGET_MS:
            errors.append(
                f"{where}: тест {i + 1}: эталон выполняется {result['ms']} мс > {SQL_CASE_BUDGET_MS} мс — уменьшите данные"
            )
    if all(r["ok"] for r in starter):
        errors.append(f"{where}: заготовка проходит все тесты — тесты ничего не проверяют")
    return errors


def check_sql_questions(questions: list[QuestionEntry]) -> dict[str, list[str]]:
    """Ошибки SQL-задач по slug: эталон проходит все тесты быстро, заготовка — не все."""
    runs = []
    for q in questions:
        task = q.practice
        assert task is not None and task.solution is not None
        runs += [_sql_run(task.solution, q), _sql_run(task.starter, q)]
    try:
        reports = run_sql(runs)
    except SqlRunError as e:
        return {q.slug: [f"{q.category}/{q.slug} practice: {e}"] for q in questions}
    return {
        q.slug: _sql_errors(q, reports[2 * i], reports[2 * i + 1]) for i, q in enumerate(questions)
    }


def check_question(q: QuestionEntry) -> list[str]:
    """Ошибки practice-задачи вопроса: эталон должен пройти все тесты быстро, заготовка — не все."""
    task = q.practice
    if task is None:
        return []
    if task.lang == "sql":
        return check_sql_questions([q])[q.slug]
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
    sql = [q for q in tasks if q.practice and q.practice.lang == "sql"]
    sql_errors = check_sql_questions(sql) if sql else {}
    for q in tasks:
        errors = sql_errors[q.slug] if q.slug in sql_errors else check_question(q)
        for e in errors:
            print(f"FAIL {e}")
        failures += bool(errors)
    print(f"practice: {len(tasks) - failures}/{len(tasks)} задач с тестами прошли проверку")
    return failures
