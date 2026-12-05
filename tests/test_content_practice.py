"""Задача с запуском кода (practice: в YAML вопроса): формат, блок вопроса, проверка тестов в CI."""

import json

from app.content.loader import build_question_blocks, load_content
from app.content.practice import HARNESS_PATH, check_question, run_cases
from app.validators import validate_content_structure
from tests.test_content_import import make_catalog

REFERENCE = """\
  - code: |
      def two_sum(nums, target):
          seen = {}
          for i, x in enumerate(nums):
              if target - x in seen:
                  return [seen[target - x], i]
              seen[x] = i

      assert two_sum([2, 7, 11, 15], 9) == [0, 1]
    lang: python
    runnable: true
"""

PRACTICE = """\
practice:
  entry: two_sum
  starter: |
    def two_sum(nums, target):
        pass
  cases:
    - {args: [[2, 7, 11, 15], 9], expected: [0, 1], example: true}
    - {args: [[3, 2, 4], 6], expected: [1, 2]}
    - {args: [[3, 3], 6], expected: [0, 1]}
"""


def add_practice(root, practice: str = PRACTICE, reference: str = REFERENCE):
    path = root / "questions/python/gil.yaml"
    text = path.read_text(encoding="utf-8")
    path.write_text(text + reference + practice, encoding="utf-8")


def gil(content):
    return next(q for q in content.questions if q.slug == "gil")


def test_practice_goes_to_question_as_block(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root)
    content = load_content(root)
    assert content.errors == []
    block = build_question_blocks(gil(content))[-1]
    assert block["type"] == "practice"
    data = block["data"]
    assert data["entry"] == "two_sum" and data["lang"] == "python" and data["compare"] == "exact"
    assert data["starter"].startswith("def two_sum(nums, target):")
    assert data["cases"][0] == {"args": [[2, 7, 11, 15], 9], "expected": [0, 1], "example": True}
    assert "example" not in data["cases"][1]
    validate_content_structure([block])


def test_practice_errors_in_format(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root, PRACTICE.replace("def two_sum(nums, target):", "def other(nums, target):"))
    assert any("starter должен объявлять def two_sum" in e for e in load_content(root).errors)

    root2 = make_catalog(tmp_path / "no-example")
    add_practice(root2, PRACTICE.replace("example: true", "example: false"))
    assert any("нужен хотя бы один тест-пример" in e for e in load_content(root2).errors)


def test_practice_without_reference_is_error(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root, reference="")
    assert any("нет эталона" in e for e in load_content(root).errors)


def test_practice_and_build_are_exclusive(tmp_path):
    root = make_catalog(tmp_path)
    build = """\
build:
  kind: sequence
  prompt: Соберите алгоритм из блоков
  steps:
    - text: Шаг один
    - text: Шаг два
    - text: Шаг три
"""
    add_practice(root, PRACTICE + build)
    assert any("build и practice" in e for e in load_content(root).errors)


def test_ci_check_passes_for_correct_tests_and_catches_wrong_ones(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root)
    assert check_question(gil(load_content(root))) == []

    root2 = make_catalog(tmp_path / "wrong")
    add_practice(root2, PRACTICE.replace("expected: [1, 2]", "expected: [2, 1]"))
    errors = check_question(gil(load_content(root2)))
    assert len(errors) == 1 and "тест 2" in errors[0] and "получено [1, 2]" in errors[0]


def test_ci_check_rejects_starter_that_passes(tmp_path):
    root = make_catalog(tmp_path)
    passing = PRACTICE.replace(
        "        pass\n", "        return [0, 1] if nums[0] != 3 or nums[1] == 3 else [1, 2]\n"
    )
    add_practice(root, passing)
    errors = check_question(gil(load_content(root)))
    assert any("заготовка проходит все тесты" in e for e in errors)


def test_harness_reports_errors_and_output(tmp_path):
    root = make_catalog(tmp_path)
    add_practice(root)
    q = gil(load_content(root))
    code = "def two_sum(nums, target):\n    print('debug', target)\n    return nums[10]\n"
    report = run_cases(code, q)
    assert report.load_error is None and report.passed == 0
    first = report.results[0]
    assert first["stdout"] == "debug 9\n"
    assert "IndexError" in first["error"] and 'File "solution.py", line 3' in first["error"]
    # строки харнесса в трассировку не попадают
    assert "harness" not in first["error"]

    assert "SyntaxError" in run_cases("def two_sum(:\n", q).load_error
    assert "Не найдена функция two_sum" in run_cases("x = 1\n", q).load_error


def _harness():
    ns: dict = {}
    exec(compile(HARNESS_PATH.read_text(encoding="utf-8"), "harness.py", "exec"), ns)
    return ns


def test_harness_compare_modes():
    h = _harness()
    matches = h["matches"]
    assert matches([1, 2], [1, 2]) and not matches([2, 1], [1, 2])
    assert matches([2, 1], [1, 2], "unordered")
    assert matches([[2, 1], [3]], [[3], [1, 2]], "unordered_deep")
    # перестановки: внешний порядок не важен, внутренний важен
    assert not matches([[2, 1]], [[1, 2]], "unordered")
    assert matches(0.1 + 0.2, 0.3, "float") and not matches(0.1 + 0.2, 0.3)
    # True не равно 1, а 2.0 равно 2
    assert not matches(True, 1) and matches(2.0, 2)
    assert h["_plain"]((9, 2)) == [9, 2] and h["_plain"]({3, 1}) == [1, 3]


def test_harness_round_trip_json():
    h = _harness()
    assert json.loads(h["load_solution"]("def f(a):\n    return (a, {a})\n", "f"))["ok"]
    result = json.loads(h["run_case"]("[1]", "[1, [1]]", "exact"))
    assert result["ok"] and result["got"] == "[1, [1]]"
