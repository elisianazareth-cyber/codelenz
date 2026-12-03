"""Independent Test Suite Generator implementation (Person 3).

IMPORTANT: Tests MUST be generated strictly from the task's acceptance criteria,
independent of the generated solution.

TODO (Person 3): Replace mock loader with independent test synthesis driven by
`task.acceptance_criteria`. Keep the function signature identical.
"""

from __future__ import annotations

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Task, TestSuite


def generate_tests(task: Task) -> TestSuite:
    """Generate an independent test suite from a task's acceptance criteria."""
    raw_suites = load_mock_json("test_suites.json")
    for item in raw_suites:
        if item.get("task_id") == task.id:
            return TestSuite.model_validate(item)

    fallback = dict(raw_suites[0])
    fallback["task_id"] = task.id
    return TestSuite.model_validate(fallback)
