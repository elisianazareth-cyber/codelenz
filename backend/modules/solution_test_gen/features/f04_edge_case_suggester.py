"""Feature 04: Automated edge-case and negative-test scenario suggester."""

from __future__ import annotations

from dataclasses import dataclass

from backend.shared.schemas import Task


@dataclass(frozen=True)
class EdgeCaseHint:
    """A suggested boundary or negative test scenario derived from a Task."""

    category: str
    description: str
    source_text: str


_KEYWORD_RULES: list[tuple[tuple[str, ...], str, str]] = [
    (
        ("null", "none", "missing", "required", "empty"),
        "null_or_missing_input",
        "Verify null/None, missing fields, and empty string/collection inputs fail gracefully.",
    ),
    (
        ("expire", "expired", "window", "timeout", "ttl", "delay", "retry"),
        "temporal_boundary",
        "Test exact expiration/window boundary (just before, at, and just after threshold).",
    ),
    (
        ("max", "min", "limit", "quota", "bounds", "range"),
        "numeric_boundary",
        "Test 0, negative numbers, exact limit N, and N + 1 overflow.",
    ),
    (
        ("duplicate", "idempoten", "concurrent", "thread", "async"),
        "idempotency_concurrency",
        "Verify repeated identical calls do not duplicate side effects.",
    ),
    (
        ("invalid", "reject", "error", "throw", "raise", "429", "400", "5xx"),
        "error_handling",
        "Assert explicit error types/status codes are raised on invalid inputs.",
    ),
    (
        ("trim", "case", "whitespace", "sanitize", "strip", "normalize"),
        "normalization",
        "Verify leading/trailing whitespace and mixed-case inputs are normalized.",
    ),
]


def suggest_edge_cases(task: Task) -> list[EdgeCaseHint]:
    """Analyze task requirements and criteria to suggest edge-case tests."""
    lines = [task.problem_statement, *task.requirements, *task.acceptance_criteria]
    hints: list[EdgeCaseHint] = []
    seen_categories: set[str] = set()

    for line in lines:
        lowered = line.lower()
        for keywords, category, description in _KEYWORD_RULES:
            if category in seen_categories:
                continue
            if any(kw in lowered for kw in keywords):
                seen_categories.add(category)
                hints.append(
                    EdgeCaseHint(
                        category=category,
                        description=description,
                        source_text=line,
                    )
                )

    if not hints:
        hints.append(
            EdgeCaseHint(
                category="baseline_negative",
                description="Verify invalid types and empty inputs are handled predictably.",
                source_text=task.title,
            )
        )
    return hints

