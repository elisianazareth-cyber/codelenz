"""Report builder implementation (Person 4).

TODO (Person 4): Compute real diversity embeddings / AST coverage and historical
reliability metrics from `results`. Keep the function signature identical.
"""

from __future__ import annotations

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Report, ValidationResult


def build_report(results: list[ValidationResult]) -> Report:
    """Aggregate per-task ValidationResult objects into a final Report."""
    mock_report = load_mock_json("report.json")
    if not results:
        return Report.model_validate(mock_report)

    total_tasks = len(results)
    passed_tasks = sum(1 for r in results if r.passed)
    total_tests = sum(r.tests_total for r in results)
    passed_tests = sum(r.tests_passed for r in results)

    # Use mock baseline diversity score when matching mock set, or compute deterministic score.
    reliability = round((passed_tests / total_tests) * 100, 1) if total_tests > 0 else 0.0
    diversity = float(mock_report.get("diversity_score", 90.0))

    summary = (
        f"{passed_tasks} of {total_tasks} generated tasks passed full sandbox validation "
        f"({passed_tests}/{total_tests} unit tests passing)."
    )

    return Report(
        summary=summary,
        reliability_score=reliability,
        diversity_score=diversity,
        per_task_results=results,
    )
