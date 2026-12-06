"""Feature 03: Acceptance criteria to test coverage mapper."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from backend.shared.schemas import Task, TestSuite

_WORD_RE = re.compile(r"[a-zA-Z_][a-zA-Z0-9_]{2,}")
_STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "when",
    "into",
    "not",
    "are",
    "was",
    "must",
    "should",
    "valid",
    "invalid",
    "error",
}


@dataclass(frozen=True)
class CriterionCoverage:
    """Coverage match details for a single acceptance criterion."""

    criterion: str
    covered: bool
    matched_tokens: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class CoverageReport:
    """Summary of how well a TestSuite covers a Task's acceptance criteria."""

    task_id: str
    total_criteria: int
    covered_count: int
    coverage_percent: float
    items: list[CriterionCoverage] = field(default_factory=list)


def _meaningful_tokens(text: str) -> set[str]:
    return {
        tok.lower()
        for tok in _WORD_RE.findall(text)
        if tok.lower() not in _STOP_WORDS
    }


def map_criteria_coverage(task: Task, suite: TestSuite) -> CoverageReport:
    """Measure keyword/identifier alignment between Task criteria and generated test code."""
    criteria = list(task.acceptance_criteria) or list(task.requirements)
    if not criteria:
        return CoverageReport(
            task_id=task.id,
            total_criteria=0,
            covered_count=0,
            coverage_percent=100.0,
            items=[],
        )

    test_corpus = "\n".join(f.content for f in suite.files).lower()
    test_tokens = set(_WORD_RE.findall(test_corpus))

    items: list[CriterionCoverage] = []
    covered_count = 0
    for criterion in criteria:
        expected = _meaningful_tokens(criterion)
        matched = sorted(tok for tok in expected if tok in test_tokens or tok in test_corpus)
        # Consider covered if at least 1 key token (or >=35% of meaningful tokens) appears in tests.
        threshold = 1 if len(expected) <= 3 else max(2, len(expected) // 3)
        is_covered = len(matched) >= threshold if expected else bool(test_corpus.strip())
        if is_covered:
            covered_count += 1
        items.append(
            CriterionCoverage(
                criterion=criterion,
                covered=is_covered,
                matched_tokens=matched,
            )
        )

    pct = round((covered_count / len(criteria)) * 100.0, 2)
    return CoverageReport(
        task_id=task.id,
        total_criteria=len(criteria),
        covered_count=covered_count,
        coverage_percent=pct,
        items=items,
    )

