"""Solution Generator implementation (Person 3).

TODO (Person 3): Replace mock loader with code-generation logic using `task`
requirements and language. Keep the function signature identical.
"""

from __future__ import annotations

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Solution, Task


def generate_solution(task: Task) -> Solution:
    """Generate a reference solution for the given coding task."""
    raw_solutions = load_mock_json("solutions.json")
    for item in raw_solutions:
        if item.get("task_id") == task.id:
            return Solution.model_validate(item)

    fallback = dict(raw_solutions[0])
    fallback["task_id"] = task.id
    fallback["language"] = task.language
    return Solution.model_validate(fallback)
