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

from backend.modules.validation.validator import classify_error
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Report, ValidationResult


def _error_signature(errors: list[str]) -> str:
    """Normalize a task's error list into a canonical diagnostic category."""
    if not errors:
        return "none"
    return classify_error(errors[0])


def compute_runtime_analytics(results: list[ValidationResult]) -> dict[str, int | float | str | None]:
    """Compute total, average, min, max runtime (ms) and slowest task_id."""
    if not results:
        return {
            "total_ms": 0,
            "avg_ms": 0.0,
            "min_ms": 0,
            "max_ms": 0,
            "slowest_task_id": None,
        }
    runtimes = [r.runtime_ms for r in results]
    slowest = max(results, key=lambda r: r.runtime_ms)
    return {
        "total_ms": sum(runtimes),
        "avg_ms": round(float(mean(runtimes)), 1),
        "min_ms": min(runtimes),
        "max_ms": max(runtimes),
        "slowest_task_id": slowest.task_id,
    }


def compute_failure_breakdown(results: list[ValidationResult]) -> dict[str, int]:
    """Group failing ValidationResult records by primary classified error category."""
    raw_counts: dict[str, int] = {}
    for result in results:
        is_passing = (
            result.passed
            and result.tests_passed == result.tests_total
            and (result.tests_total > 0 or not result.errors)
        )
        if is_passing:
            continue
        category = classify_error(result.errors[0]) if result.errors else "unknown"
        raw_counts[category] = raw_counts.get(category, 0) + 1

    return dict(sorted(raw_counts.items(), key=lambda item: (-item[1], item[0])))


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
    failed_tasks = total_tasks - passed_tasks
    total_tests = sum(r.tests_total for r in results)
    passed_tests = sum(r.tests_passed for r in results)

    reliability = round((passed_tasks / total_tasks) * 100.0, 1)
    diversity = compute_diversity_score(results)
    runtime_stats = compute_runtime_analytics(results)
    failure_breakdown = compute_failure_breakdown(results)

    summary_parts = [
        f"{passed_tasks} of {total_tasks} generated tasks passed full sandbox validation "
        f"({passed_tests}/{total_tests} unit tests passing).",
        f"Runtime: total {runtime_stats['total_ms']}ms, avg {runtime_stats['avg_ms']:.1f}ms, "
        f"min {runtime_stats['min_ms']}ms, max {runtime_stats['max_ms']}ms "
        f"(slowest: {runtime_stats['slowest_task_id']}).",
    ]
    if failed_tasks > 0 and failure_breakdown:
        breakdown_text = ", ".join(
            f"{category}: {count}" for category, count in failure_breakdown.items()
        )
        summary_parts.append(f"Failures: {failed_tasks} ({breakdown_text}).")

    summary = " ".join(summary_parts)

    return Report(
        summary=summary,
        reliability_score=reliability,
        diversity_score=diversity,
        per_task_results=list(results),
    )
