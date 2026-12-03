"""Validator implementation (Person 4).

TODO (Person 4): Wire `validate` to `sandbox.run_in_sandbox` and parse actual
test framework results (pytest / vitest / jest). Keep the signature identical.
"""

from __future__ import annotations

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Solution, TestSuite, ValidationResult


def validate(solution: Solution, tests: TestSuite) -> ValidationResult:
    """Validate a Solution against an independent TestSuite."""
    raw_results = load_mock_json("validation_results.json")
    for item in raw_results:
        if item.get("task_id") == solution.task_id:
            return ValidationResult.model_validate(item)

    return ValidationResult(
        task_id=solution.task_id,
        passed=True,
        tests_total=max(1, len(tests.files)),
        tests_passed=max(1, len(tests.files)),
        runtime_ms=125,
        errors=[],
    )
