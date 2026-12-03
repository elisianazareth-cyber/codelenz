"""Report builder implementation (Person 4).

Aggregates per-task `ValidationResult` records into a `Report` with:
- `reliability_score`: percentage of tasks where all tests passed.
- `diversity_score`: deterministic score in [0.0, 100.0] derived from
  task uniqueness, sample breadth, test-suite size dispersion, runtime
  dispersion, and outcome/error-signature variety.
"""

from __future__ import annotations

import os
from statistics import mean, pstdev

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Report, ValidationResult


def _error_signature(errors: list[str]) -> str:
    """Normalize a task's error list into a coarse diagnostic category."""
    if not errors:
        return "none"
    first = errors[0].strip().lower()
    if "timeout" in first:
        return "timeout"
    if "missing test framework" in first or "unsupported test framework" in first:
        return "missing_framework"
    if ":" in first:
        return first.split(":", 1)[0].strip()
    return first[:48]


def _normalized_spread(values: list[int | float]) -> float:
    """Return bounded coefficient-of-variation spread in [0.0, 1.0]."""
    if len(values) <= 1:
        return 0.0
    max_val = max(values)
    if max_val <= 0:
        return 0.0
    avg = mean(values)
    if avg <= 0:
        return 0.0
    return min(1.0, (2.0 * pstdev(values)) / avg)


def compute_diversity_score(results: list[ValidationResult]) -> float:
    """Compute a deterministic diversity score in [0.0, 100.0] from validation results.

    Formula (for n = len(results) >= 1):
      - task_uniqueness   = len(unique task_ids) / n
      - sample_coverage   = min(1.0, n / 3.0)
      - test_count_spread = min(1.0, 2 * pstdev(tests_total) / mean(tests_total))
      - runtime_spread    = min(1.0, 2 * pstdev(runtime_ms) / mean(runtime_ms))
      - outcome_variety   = len(unique (passed, tests_total, error_kind)) / n

      diversity_score = 100 * (
          0.40 * task_uniqueness * sample_coverage
          + 0.25 * test_count_spread
          + 0.20 * runtime_spread
          + 0.15 * outcome_variety
      )
    """
    if not results:
        return 0.0

    n = len(results)
    task_uniqueness = len({r.task_id for r in results}) / n
    sample_coverage = min(1.0, n / 3.0)
    test_count_spread = _normalized_spread([r.tests_total for r in results])
    runtime_spread = _normalized_spread([r.runtime_ms for r in results])
    outcome_variety = (
        len({(r.passed, r.tests_total, _error_signature(r.errors)) for r in results}) / n
    )

    raw_score = 100.0 * (
        0.40 * task_uniqueness * sample_coverage
        + 0.25 * test_count_spread
        + 0.20 * runtime_spread
        + 0.15 * outcome_variety
    )
    return round(max(0.0, min(100.0, raw_score)), 1)


def build_report(results: list[ValidationResult]) -> Report:
    """Aggregate per-task ValidationResult objects into a final Report."""
    if not results:
        if os.getenv("CODELENZ_USE_MOCK_REPORT", "").strip().lower() == "true":
            return Report.model_validate(load_mock_json("report.json"))
        return Report(
            summary="No validation results provided.",
            reliability_score=0.0,
            diversity_score=0.0,
            per_task_results=[],
        )

    total_tasks = len(results)
    passed_tasks = sum(
        1
        for r in results
        if r.passed and r.tests_passed == r.tests_total and (r.tests_total > 0 or not r.errors)
    )
    total_tests = sum(r.tests_total for r in results)
    passed_tests = sum(r.tests_passed for r in results)
    total_runtime_ms = sum(r.runtime_ms for r in results)

    reliability = round((passed_tasks / total_tasks) * 100.0, 1)
    diversity = compute_diversity_score(results)

    summary = (
        f"{passed_tasks} of {total_tasks} generated tasks passed full sandbox validation "
        f"({passed_tests}/{total_tests} unit tests passing in {total_runtime_ms}ms)."
    )

    return Report(
        summary=summary,
        reliability_score=reliability,
        diversity_score=diversity,
        per_task_results=list(results),
    )
