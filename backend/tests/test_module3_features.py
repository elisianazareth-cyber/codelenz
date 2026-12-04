"""Unit tests for the 10 separate extension features in Module 3."""

from __future__ import annotations

import json
from pathlib import Path

from backend.modules.solution_test_gen import generate_tests
from backend.modules.solution_test_gen.features import (
    FEATURES_CATALOG,
    TaskGenerationCache,
    analyze_solution_complexity,
    audit_test_independence,
    check_syntax,
    detect_dependencies,
    export_generation_bundle,
    extract_task_contract,
    generate_code_mutants,
    map_criteria_coverage,
    sanitize_generated_file,
    suggest_edge_cases,
)
from backend.shared.schemas import CodeFile, Solution, Task, TestSuite


def _sample_task() -> Task:
    return Task(
        id="task-f100",
        title="Discount Coupon Engine",
        problem_statement="Validate coupon codes and apply percentage discounts before expiration.",
        requirements=[
            "Expose a CouponValidator class with apply_coupon(total, code) method.",
            "Reject expired or null coupon codes by raising ValueError.",
        ],
        acceptance_criteria=[
            "Valid non-expired coupon reduces total accurately.",
            "Expired coupon raises ValueError.",
            "Empty or null coupon code raises ValueError.",
        ],
        difficulty="medium",
        language="Python",
    )


def _sample_solution() -> Solution:
    return Solution(
        task_id="task-f100",
        language="Python",
        files=[
            CodeFile(
                path="coupon_validator.py",
                content=(
                    '"""Coupon validation engine."""\n'
                    "from datetime import date\n"
                    "import pydantic\n\n"
                    "class CouponValidator:\n"
                    '    """Validates discount coupons."""\n'
                    "    def _secret_helper(self, code: str) -> str:\n"
                    "        return code.strip().upper()\n\n"
                    "    def apply_coupon(self, total: float, code: str | None) -> float:\n"
                    "        if not code or total < 0:\n"
                    '            raise ValueError("Invalid input")\n'
                    "        if self._secret_helper(code) == 'SAVE20':\n"
                    "            return round(total * 0.8, 2)\n"
                    "        return total\n"
                ),
            )
        ],
    )


def _sample_test_suite() -> TestSuite:
    return TestSuite(
        task_id="task-f100",
        framework="pytest",
        files=[
            CodeFile(
                path="test_coupon_validator.py",
                content=(
                    "import pytest\n"
                    "from coupon_validator import CouponValidator\n\n"
                    "def test_valid_non_expired_coupon_reduces_total():\n"
                    "    v = CouponValidator()\n"
                    "    assert v.apply_coupon(100.0, 'SAVE20') == 80.0\n\n"
                    "def test_expired_and_null_coupon_raises_value_error():\n"
                    "    v = CouponValidator()\n"
                    "    with pytest.raises(ValueError):\n"
                    "        v.apply_coupon(100.0, None)\n"
                ),
            )
        ],
    )


def test_catalog_lists_ten_distinct_features() -> None:
    assert len(FEATURES_CATALOG) == 10
    assert len({entry["id"] for entry in FEATURES_CATALOG}) == 10
    assert len({entry["module"] for entry in FEATURES_CATALOG}) == 10


def test_f01_syntax_sanitizer_checks_python_and_js() -> None:
    fenced = CodeFile(path="app.py", content="```python\ndef add(a, b):\n    return a + b\n```")
    clean, res = sanitize_generated_file(fenced, "Python")
    assert "```" not in clean.content
    assert res.valid is True

    bad_py = CodeFile(path="broken.py", content="def oops(:\n    pass\n")
    assert check_syntax(bad_py, "Python").valid is False

    bad_js = CodeFile(path="broken.js", content="function ok() { return 1;")
    assert check_syntax(bad_js, "JavaScript").valid is False


def test_f02_contract_extractor() -> None:
    contract = extract_task_contract(_sample_task())
    assert contract.suggested_module == "discount_coupon_engine"
    assert "CouponValidator" in contract.classes
    assert "apply_coupon" in contract.functions
    assert "ValueError" in contract.exceptions


def test_f03_criteria_coverage_mapper() -> None:
    report = map_criteria_coverage(_sample_task(), _sample_test_suite())
    assert report.total_criteria == 3
    assert report.covered_count >= 2
    assert report.coverage_percent > 0.0


def test_f04_edge_case_suggester() -> None:
    hints = suggest_edge_cases(_sample_task())
    categories = {h.category for h in hints}
    assert "null_or_missing_input" in categories
    assert "temporal_boundary" in categories


def test_f05_independence_auditor_flags_leaked_private_symbols() -> None:
    task = _sample_task()
    sol = _sample_solution()
    clean_suite = _sample_test_suite()

    clean_audit = audit_test_independence(task, sol, clean_suite, generate_tests_fn=generate_tests)
    assert clean_audit.signature_valid is True
    assert clean_audit.independent is True
    assert clean_audit.leaked_private_symbols == []

    leaky_suite = TestSuite(
        task_id=task.id,
        framework="pytest",
        files=[
            CodeFile(
                path="test_leak.py",
                content="def test_private():\n    assert _secret_helper('a') == 'A'\n",
            )
        ],
    )
    leaky_audit = audit_test_independence(task, sol, leaky_suite, generate_tests_fn=generate_tests)
    assert leaky_audit.independent is False
    assert "_secret_helper" in leaky_audit.leaked_private_symbols


def test_f06_dependency_detector() -> None:
    sol_deps = detect_dependencies(_sample_solution().files, "Python")
    assert "datetime" in sol_deps.stdlib_imports
    assert "pydantic" in sol_deps.third_party_packages

    test_deps = detect_dependencies([*_sample_solution().files, *_sample_test_suite().files], "Python")
    assert "pytest" in test_deps.third_party_packages
    assert "coupon_validator" in test_deps.local_imports

    ts_deps = detect_dependencies(
        [CodeFile(path="a.test.ts", content="import axios from 'axios';\nimport { x } from './mod';")],
        "TypeScript",
    )
    assert "axios" in ts_deps.third_party_packages
    assert "./mod" in ts_deps.local_imports


def test_f07_complexity_estimator() -> None:
    report = analyze_solution_complexity(_sample_solution())
    assert report.total_loc > 0
    assert report.max_cyclomatic_complexity >= 3
    assert report.maintainability_grade == "A"
    assert report.files[0].has_docstrings is True


def test_f08_mutation_probe() -> None:
    mutants = generate_code_mutants(_sample_solution(), max_mutants=3)
    assert len(mutants) >= 1
    assert mutants[0].operator == "flip_eq_to_ne"
    assert "!=" in mutants[0].mutated_content


def test_f09_generation_cache_hits_misses_and_disk(tmp_path: Path) -> None:
    cache = TaskGenerationCache(cache_dir=tmp_path / "cache")
    task = _sample_task()
    sol = _sample_solution()
    suite = _sample_test_suite()

    assert cache.get_solution(task) is None
    key = cache.set_solution(task, sol)
    cache.set_tests(task, suite)

    # New instance loads from disk cache
    reloaded = TaskGenerationCache(cache_dir=tmp_path / "cache")
    cached_sol = reloaded.get_solution(task)
    cached_suite = reloaded.get_tests(task)
    assert cached_sol is not None and cached_sol.files[0].path == "coupon_validator.py"
    assert cached_suite is not None and cached_suite.framework == "pytest"
    assert reloaded.stats()["hits"] == 2
    assert reloaded.invalidate(key) is True


def test_f10_evidence_exporter(tmp_path: Path) -> None:
    bundle_dir = export_generation_bundle(
        _sample_task(),
        _sample_solution(),
        _sample_test_suite(),
        output_dir=tmp_path / "bundles",
    )
    assert (bundle_dir / "task.json").exists()
    assert (bundle_dir / "solution.json").exists()
    assert (bundle_dir / "test_suite.json").exists()
    assert (bundle_dir / "files" / "coupon_validator.py").exists()
    assert (bundle_dir / "files" / "test_coupon_validator.py").exists()

    report = json.loads((bundle_dir / "analysis_report.json").read_text(encoding="utf-8"))
    assert report["task_id"] == "task-f100"
    assert report["independence_audit"]["independent"] is True
    assert "complexity" in report

