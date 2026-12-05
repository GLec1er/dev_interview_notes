"""SQL-задача (practice: lang: sql): формат, блок вопроса, проверка тестов в CI на PGlite."""

import pytest

from app.content import practice
from app.content.loader import build_question_blocks, load_content
from app.content.practice import FRONTEND_DIR, check_question, run_sql
from app.validators import validate_content_structure
from tests.test_content_import import make_catalog

PRACTICE = """\
practice:
  lang: sql
  schema: |
    CREATE TABLE departments (id int PRIMARY KEY, name text NOT NULL);
    CREATE TABLE employees (id int PRIMARY KEY, dept_id int REFERENCES departments (id));
  columns: [name]
  starter: |
    SELECT d.name FROM departments d;
  solution: |
    SELECT d.name FROM departments d
    WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.dept_id = d.id);
  cases:
    - example: true
      setup: |
        INSERT INTO departments VALUES (10, 'Разработка'), (30, 'Аналитика');
        INSERT INTO employees VALUES (1, 10), (2, NULL);
      expected: [[Аналитика]]
    - setup: INSERT INTO departments VALUES (10, 'Разработка'), (20, 'Продажи');
      expected: [[Разработка], [Продажи]]
    - setup: ''
      expected: []
"""

HAS_PGLITE = (FRONTEND_DIR / "node_modules/@electric-sql/pglite").exists()
needs_pglite = pytest.mark.skipif(not HAS_PGLITE, reason="нужен yarn install в frontend/")


def add_practice(root, practice: str = PRACTICE):
    path = root / "questions/python/gil.yaml"
    path.write_text(path.read_text(encoding="utf-8") + practice, encoding="utf-8")


def gil(content):
    return next(q for q in content.questions if q.slug == "gil")


def errors_for(tmp_path, practice: str) -> list[str]:
    root = make_catalog(tmp_path)
    add_practice(root, practice)
    return load_content(root).errors


def test_sql_practice_goes_to_question_as_block(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root)
    content = load_content(root)
    assert content.errors == []
    block = build_question_blocks(gil(content))[-1]
    data = block["data"]
    assert block["type"] == "practice" and data["lang"] == "sql"
    assert data["compare"] == "unordered" and data["columns"] == ["name"]
    assert data["schema_sql"].startswith("CREATE TABLE departments")
    assert "entry" not in data and "solution" not in data
    assert data["cases"][0]["example"] is True and data["cases"][0]["expected"] == [["Аналитика"]]
    # пустой setup не едет в браузер
    assert data["cases"][2] == {"expected": []}
    validate_content_structure([block])


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (("  columns: [name]\n", ""), "нужны schema"),
        (("  solution: |", "  other: |"), "Extra inputs"),
        (("  lang: sql\n", "  lang: sql\n  compare: ordered\n"), "нет ORDER BY"),
        (("  lang: sql\n", "  lang: sql\n  compare: exact\n"), "compare для sql"),
        (("expected: [[Аналитика]]", "expected: [[Аналитика, 1]]"), "колонок 1"),
        (("expected: [[Аналитика]]", "expected: [Аналитика]"), "список строк"),
        (("expected: []", "expected: [[2024-01-05]]"), "строкой в кавычках"),
        (("  lang: sql\n", "  lang: sql\n  entry: f\n"), "entry — только для python"),
    ],
)
def test_sql_practice_format_errors(tmp_path, change, message):
    errors = errors_for(tmp_path, PRACTICE.replace(*change))
    assert any(message in e for e in errors), errors


def test_sql_block_validator_rejects_broken_blocks():
    good = {
        "lang": "sql",
        "schema_sql": "CREATE TABLE t (x int);",
        "starter": "SELECT 1",
        "columns": ["x"],
        "cases": [{"expected": [[1]]}],
    }
    validate_content_structure([{"type": "practice", "data": good}])
    for broken in (
        {**good, "columns": []},
        {**good, "compare": "float"},
        {**good, "cases": [{"expected": [[1, 2]]}]},
        {**good, "schema_sql": " "},
    ):
        with pytest.raises(ValueError):
            validate_content_structure([{"type": "practice", "data": broken}])


def test_sql_errors_from_reports(tmp_path, monkeypatch):
    """Логика проверки без node: эталон обязан пройти всё и быстро, заготовка — не всё."""
    root = make_catalog(tmp_path)
    add_practice(root)
    q = gil(load_content(root))
    passed = {"ok": True, "error": None, "note": None, "rows": [], "ms": 3}
    failed = {"ok": False, "error": None, "note": None, "rows": [["Продажи"]], "ms": 1}
    slow = {**passed, "ms": practice.SQL_CASE_BUDGET_MS + 1}

    monkeypatch.setattr(practice, "run_sql", lambda runs: [[passed] * 3, [passed, failed, passed]])
    assert check_question(q) == []

    monkeypatch.setattr(practice, "run_sql", lambda runs: [[passed, failed, slow], [passed] * 3])
    errors = check_question(q)
    assert any("тест 2: эталон не прошёл" in e and "Продажи" in e for e in errors)
    assert any("тест 3: эталон выполняется" in e for e in errors)
    assert any("заготовка проходит все тесты" in e for e in errors)

    def unavailable(runs):
        raise practice.SqlRunError("нет node")

    monkeypatch.setattr(practice, "run_sql", unavailable)
    assert check_question(q) == ["python/gil practice: нет node"]


@needs_pglite
def test_ci_check_on_pglite(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root)
    assert check_question(gil(load_content(root))) == []

    root2 = make_catalog(tmp_path / "wrong")
    add_practice(
        root2, PRACTICE.replace("expected: [[Разработка], [Продажи]]", "expected: [[Продажи]]")
    )
    errors = check_question(gil(load_content(root2)))
    assert len(errors) == 1 and "тест 2" in errors[0] and "Разработка" in errors[0]


@needs_pglite
def test_pglite_harness_compares_postgres_text_values():
    schema = "CREATE TABLE t (id int, n numeric, b bool, d date, s text);"
    setup = "INSERT INTO t VALUES (1, 10.5, true, '2024-01-05', 'x'), (2, NULL, false, NULL, NULL);"
    run = {"schema": schema, "compare": "unordered", "width": 5}
    reports = run_sql(
        [
            {
                **run,
                "code": "SELECT id, round(n, 2), b, d, s FROM t",
                "cases": [
                    {
                        "setup": setup,
                        "expected": [
                            [2, None, False, None, None],
                            [1, 10.5, True, "2024-01-05", "x"],
                        ],
                    }
                ],
            },
            {**run, "code": "SELEC 1", "cases": [{"setup": setup, "expected": []}]},
            {**run, "code": "SELECT id FROM t", "cases": [{"setup": setup, "expected": []}]},
            {
                **run,
                "compare": "ordered",
                "code": "SELECT id, n, b, d, s FROM t ORDER BY id DESC",
                "cases": [
                    {
                        "setup": setup,
                        "expected": [
                            [1, 10.5, True, "2024-01-05", "x"],
                            [2, None, False, None, None],
                        ],
                    }
                ],
            },
        ]
    )
    typed, syntax, narrow, wrong_order = (r[0] for r in reports)
    # numeric '10.50' равно 10.5, bool 't' — true, дата сравнивается строкой
    assert typed["ok"] and typed["rows"][0] == ["1", "10.50", "t", "2024-01-05", "x"]
    assert not syntax["ok"] and 'syntax error at or near "SELEC"' in syntax["error"]
    assert "строка 1: SELEC 1" in syntax["error"]
    assert not narrow["ok"] and narrow["note"] == "В результате колонок: 1, а нужно 5"
    assert not wrong_order["ok"]
