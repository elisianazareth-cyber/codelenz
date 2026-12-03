"""Task Generator implementation (Person 2).

TODO (Person 2): Replace mock loader with LLM/template-driven task synthesis
grounded in `analysis` (languages, frameworks, structure_summary, purpose_summary).
Keep the function signature identical.
"""

from __future__ import annotations

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import RepoAnalysis, Task


def generate_tasks(analysis: RepoAnalysis, n: int = 3) -> list[Task]:
    """Generate `n` diverse coding benchmark tasks tailored to the repo analysis."""
    if n <= 0:
        return []
    raw_tasks = load_mock_json("tasks.json")
    tasks = [Task.model_validate(item) for item in raw_tasks]
    if n <= len(tasks):
        return tasks[:n]

    # Cycle mock fixtures with unique IDs if caller requests more than fixture count.
    expanded: list[Task] = list(tasks)
    idx = 0
    while len(expanded) < n:
        template = tasks[idx % len(tasks)]
        expanded.append(
            template.model_copy(update={"id": f"task-{len(expanded) + 1:03d}"})
        )
        idx += 1
    return expanded
