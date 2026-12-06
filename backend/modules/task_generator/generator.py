"""Task Generator implementation.

Generates repository-grounded benchmark tasks with experience-aware
difficulty, enriched task metadata, similarity-based duplicate detection,
dependency validation, retries, and mock fallback.
"""

from __future__ import annotations

import json
import logging
import os
import random
import re
import time
from difflib import SequenceMatcher
from typing import Any

from dotenv import load_dotenv
from pydantic import ValidationError

from backend.modules.task_generator.llm_client import (
    LLMClientError,
    RetryableLLMError,
    _call_llm,
    get_llm_timeout,
)
from backend.modules.task_generator.prompts import assign_task_types, build_prompt
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import (
    DifficultyLevel,
    RepoAnalysis,
    Task,
    TaskCategory,
    TaskPriority,
)

logger = logging.getLogger(__name__)

MAX_TASKS = 20
MAX_ATTEMPTS = 3
BACKOFF_BASE_SEC = 0.25
BACKOFF_JITTER_MAX_SEC = 0.15

_CODE_FENCE_RE = re.compile(
    r"^\s*```(?:json)?\s*\n?(.*?)\n?\s*```\s*$",
    re.DOTALL | re.IGNORECASE,
)
_WORD_RE = re.compile(r"[a-z][a-z0-9]{2,}")
_TASK_ID_REF_RE = re.compile(r"^task-(\d+)$", re.IGNORECASE)

_STOP_WORDS = {
    "the", "and", "for", "with", "from", "this", "that", "into", "when",
    "then", "than", "each", "must", "should", "will", "using", "based",
    "implement", "create", "add", "make", "build", "write", "task", "title",
    "repository", "functionality", "required", "support", "ensure", "provide",
    "handle", "cleanly", "explicit", "valid", "invalid", "error", "errors",
    "input", "inputs", "output", "outputs", "module", "python", "typescript",
}

_VAGUE_CRITERIA_RE = re.compile(
    r"^(?:"
    r"(?:the\s+)?(?:functionality|feature|code|solution|implementation|system)\s+"
    r"(?:works?\s+(?:correctly|properly|as\s+expected|fine|well)|is\s+(?:clean|good|complete|tested))"
    r"|works?\s+(?:correctly|properly|as\s+expected)"
    r"|should\s+work(?:\s+(?:correctly|properly|as\s+expected))?"
    r"|(?:code|implementation)\s+(?:is|should\s+be)\s+(?:clean|readable|well[- ]structured)"
    r"|handles?\s+(?:all\s+)?edge\s+cases?"
    r"|passes?\s+(?:all\s+)?tests?"
    r"|no\s+(?:bugs|errors|issues)"
    r")\.?$",
    re.IGNORECASE,
)

_BOILERPLATE_OBJECTIVE_RE = re.compile(
    r"^(?:"
    r"understand\s+and\s+implement\s+the\s+relevant\s+concept"
    r"|understand\s+the\s+concept"
    r"|learn\s+(?:coding|programming|how\s+to\s+code|the\s+codebase)"
    r"|write\s+(?:good|clean)\s+code"
    r"|complete\s+the\s+(?:assigned\s+)?task"
    r"|improve\s+(?:coding\s+)?skills"
    r")\.?$",
    re.IGNORECASE,
)

_KNOWN_EXTERNAL_FRAMEWORKS: dict[str, tuple[str, ...]] = {
    "django": ("django",),
    "flask": ("flask",),
    "fastapi": ("fastapi",),
    "spring boot": ("spring boot", "spring-boot", "springframework"),
    "ruby on rails": ("ruby on rails", "rails"),
    "angular": ("angular", "@angular/"),
    "vue": ("vue", "vuejs"),
    "react": ("react", "reactjs"),
    "laravel": ("laravel",),
    "asp.net": ("asp.net", "aspnet"),
    "express": ("express", "expressjs"),
    "next.js": ("next.js", "nextjs"),
}

_DIFFICULTY_ALLOWED_BY_EXPERIENCE: dict[str, set[DifficultyLevel]] = {
    "beginner": {"easy"},
    "intermediate": {"easy", "medium", "hard"},
    "advanced": {"medium", "hard"},
}

_TIME_BOUNDS_BY_DIFFICULTY: dict[DifficultyLevel, tuple[int, int, int]] = {
    "easy": (15, 60, 30),
    "medium": (35, 120, 60),
    "hard": (75, 240, 120),
}

_CATEGORY_KEYWORDS: dict[TaskCategory, tuple[str, ...]] = {
    "security": (
        "security", "sanitize", "sanitization", "xss", "csrf", "sql injection",
        "auth", "authentication", "authorization", "jwt", "hmac", "signature",
        "encrypt", "decrypt", "secret", "token validation", "rate limit", "allowlist",
        "prototype pollution", "escape", "rbac", "permission",
    ),
    "testing": (
        "unit test", "integration test", "test suite", "pytest", "vitest", "jest",
        "mock", "fixture", "coverage", "regression test", "boundary test", "assert",
    ),
    "documentation": (
        "documentation", "readme", "docstring", "openapi", "swagger", "api guide",
        "changelog", "architecture doc", "tutorial", "usage example",
    ),
    "performance": (
        "performance", "latency", "throughput", "cache", "caching", "memory",
        "streaming", "zero-copy", "benchmark", "optimize", "optimization",
        "batching", "connection pool", "async queue", "backoff", "complexity",
    ),
    "bug_fix": (
        "bug", "fix", "race condition", "deadlock", "memory leak", "off-by-one",
        "regression", "crash", "null pointer", "unhandled exception", "incorrect",
    ),
    "refactoring": (
        "refactor", "extract", "decouple", "modularize", "deduplicate",
        "reducer", "clean up", "consolidate", "reorganize", "interface",
    ),
    "feature": (),
}

_HIGH_PRIORITY_TERMS: tuple[str, ...] = (
    "security", "vulnerability", "auth", "authentication", "authorization",
    "injection", "sanitize", "xss", "csrf", "crash", "deadlock",
    "race condition", "data loss", "memory leak", "timeout", "rate limit",
    "idempotent", "retry", "validation", "critical", "corruption",
)

_LOW_PRIORITY_TERMS: tuple[str, ...] = (
    "readme", "docstring", "comment", "formatting", "style", "typo",
    "example", "rename", "cosmetic", "cleanup",
)


def _normalize_title(title: str) -> str:
    return " ".join(title.split()).casefold()


def _meaningful_tokens(text: str) -> list[str]:
    return [
        word
        for word in _WORD_RE.findall(text.lower())
        if word not in _STOP_WORDS
    ]


def _jaccard(first: set[Any], second: set[Any]) -> float:
    if not first or not second:
        return 0.0
    return len(first & second) / len(first | second)


def _bigrams(tokens: list[str]) -> set[tuple[str, str]]:
    if len(tokens) < 2:
        return set()
    return {(tokens[i], tokens[i + 1]) for i in range(len(tokens) - 1)}


def _is_similar_task(candidate: Task, existing: Task) -> bool:
    """Detect duplicate titles or substantially similar tasks across goals & requirements."""
    candidate_title = _normalize_title(candidate.title)
    existing_title = _normalize_title(existing.title)

    if candidate_title == existing_title:
        return True

    if SequenceMatcher(None, candidate_title, existing_title).ratio() >= 0.85:
        return True

    cand_title_tokens = set(_meaningful_tokens(candidate.title))
    exist_title_tokens = set(_meaningful_tokens(existing.title))
    title_similarity = _jaccard(cand_title_tokens, exist_title_tokens)

    if len(cand_title_tokens) >= 2 and len(exist_title_tokens) >= 2 and title_similarity >= 0.75:
        return True

    cand_body_list = _meaningful_tokens(
        " ".join([candidate.problem_statement, *candidate.requirements])
    )
    exist_body_list = _meaningful_tokens(
        " ".join([existing.problem_statement, *existing.requirements])
    )
    cand_body_tokens = set(cand_body_list)
    exist_body_tokens = set(exist_body_list)

    if len(cand_body_tokens) < 5 or len(exist_body_tokens) < 5:
        return False

    body_similarity = _jaccard(cand_body_tokens, exist_body_tokens)
    # Require high overlap when titles share no keywords to avoid false positives
    # on tasks that simply follow a consistent phrasing style.
    if title_similarity == 0.0:
        if body_similarity >= 0.76:
            return True
    elif body_similarity >= 0.62:
        return True

    cand_bigrams = _bigrams(cand_body_list)
    exist_bigrams = _bigrams(exist_body_list)
    if len(cand_bigrams) >= 6 and len(exist_bigrams) >= 6 and _jaccard(cand_bigrams, exist_bigrams) >= 0.62:
        return True

    return title_similarity >= 0.40 and body_similarity >= 0.48


def _strip_code_fences(raw_text: str) -> str:
    text = raw_text.strip()
    match = _CODE_FENCE_RE.match(text)
    if match:
        return match.group(1).strip()
    return text


def _assign_sequential_ids(tasks: list[Task]) -> list[Task]:
    return [
        task.model_copy(update={"id": f"task-{idx:03d}"})
        for idx, task in enumerate(tasks, start=1)
    ]


def _ground_language(task_language: str, analysis: RepoAnalysis) -> str | None:
    """Validate and canonicalize task language against detected repository languages."""
    cleaned = task_language.strip()
    if not cleaned:
        return None
    if not analysis.languages:
        return cleaned

    lang_lookup = {
        lang.name.strip().casefold(): lang.name.strip()
        for lang in analysis.languages
        if lang.name.strip()
    }
    if not lang_lookup:
        return cleaned
    return lang_lookup.get(cleaned.casefold())


def _has_conflicting_stack(task: Task, analysis: RepoAnalysis) -> bool:
    """Reject tasks that target major frameworks completely absent from RepoAnalysis."""
    if not analysis.frameworks and not analysis.dependencies:
        return False

    repo_blob = " ".join(
        [
            *(lang.name for lang in analysis.languages),
            *analysis.frameworks,
            *analysis.dependencies,
            analysis.structure_summary,
            analysis.purpose_summary,
        ]
    ).casefold()
    task_blob = " ".join(
        [task.title, task.problem_statement, *task.requirements]
    ).casefold()

    for fw_name, aliases in _KNOWN_EXTERNAL_FRAMEWORKS.items():
        mentioned_in_task = any(
            re.search(rf"\b{re.escape(alias)}\b", task_blob) for alias in aliases
        )
        if not mentioned_in_task:
            continue
        present_in_repo = any(alias in repo_blob for alias in aliases)
        if not present_in_repo:
            logger.debug(
                "Dropping task %r referencing absent framework %r.",
                task.title,
                fw_name,
            )
            return True
    return False


def _has_valid_acceptance_criteria(task: Task) -> bool:
    """Ensure acceptance criteria are concrete, testable, non-vague, and aligned with requirements."""
    criteria = [c.strip() for c in task.acceptance_criteria if c.strip()]
    if len(criteria) < 2:
        return False

    seen: set[str] = set()
    for criterion in criteria:
        if len(criterion) < 12:
            return False
        if _VAGUE_CRITERIA_RE.match(criterion):
            return False
        norm = criterion.casefold()
        if norm in seen:
            return False
        seen.add(norm)

    req_tokens = set(
        _meaningful_tokens(" ".join([task.title, task.problem_statement, *task.requirements]))
    )
    ac_tokens = set(_meaningful_tokens(" ".join(criteria)))
    if req_tokens and ac_tokens and not (req_tokens & ac_tokens):
        return False

    return True


def _clean_learning_objectives(task: Task) -> list[str] | None:
    """Validate and deduplicate learning objectives, rejecting empty or generic boilerplate."""
    cleaned: list[str] = []
    seen: set[str] = set()

    for obj in task.learning_objectives:
        text = " ".join(obj.split())
        if len(text) < 15:
            continue
        if _BOILERPLATE_OBJECTIVE_RE.match(text):
            return None
        key = text.casefold()
        if key not in seen:
            seen.add(key)
            cleaned.append(text)

    if len(cleaned) < 1:
        return None
    return cleaned[:5]


def _calibrate_category(task: Task) -> TaskCategory:
    """Ensure task.category accurately reflects the task's actual content."""
    blob = " ".join([task.title, task.problem_statement, *task.requirements]).casefold()
    scores: dict[TaskCategory, int] = {}

    for category, keywords in _CATEGORY_KEYWORDS.items():
        if not keywords:
            continue
        scores[category] = sum(
            1 for kw in keywords if re.search(rf"\b{re.escape(kw)}\b", blob)
        )

    best_category: TaskCategory = max(scores, key=lambda cat: scores[cat])
    best_score = scores[best_category]

    if best_score == 0:
        return task.category

    current_score = scores.get(task.category, 0)
    if task.category == "feature" and best_score >= 2:
        return best_category
    if best_score >= current_score + 2:
        return best_category
    return task.category


def _calibrate_estimated_time(task: Task, experience_level: str) -> int:
    """Ensure estimated_time_minutes is positive and realistic for task complexity."""
    min_m, max_m, base_m = _TIME_BOUNDS_BY_DIFFICULTY[task.difficulty]
    current = task.estimated_time_minutes

    if min_m <= current <= max_m:
        return current

    complexity_bonus = (
        max(0, len(task.requirements) - 2) * 5
        + max(0, len(task.acceptance_criteria) - 2) * 5
        + len(task.dependencies) * 10
    )
    multiplier = {"beginner": 1.15, "intermediate": 1.0, "advanced": 0.9}.get(
        experience_level, 1.0
    )
    computed = round(((base_m + complexity_bonus) * multiplier) / 5) * 5
    return max(1, min(max_m, max(min_m, int(computed))))


def _calibrate_priority(
    task: Task,
    prerequisite_titles: set[str],
) -> TaskPriority:
    """Calibrate priority using impact, urgency, and dependency importance."""
    blob = " ".join([task.title, task.problem_statement, *task.requirements]).casefold()
    score = 0

    category_weights: dict[TaskCategory, int] = {
        "security": 3,
        "bug_fix": 2,
        "performance": 1,
        "feature": 1,
        "testing": 1,
        "refactoring": 0,
        "documentation": -1,
    }
    score += category_weights.get(task.category, 0)

    if any(re.search(rf"\b{re.escape(term)}\b", blob) for term in _HIGH_PRIORITY_TERMS):
        score += 2
    if any(re.search(rf"\b{re.escape(term)}\b", blob) for term in _LOW_PRIORITY_TERMS):
        score -= 2

    if task.difficulty == "hard":
        score += 1
    elif task.difficulty == "easy":
        score -= 1

    if _normalize_title(task.title) in prerequisite_titles:
        score += 2

    if score >= 3:
        inferred: TaskPriority = "high"
    elif score <= -1:
        inferred = "low"
    else:
        inferred = "medium"

    # Override clear misclassifications while respecting borderline LLM choices.
    if task.category == "security" or _normalize_title(task.title) in prerequisite_titles:
        return "high" if task.priority == "low" or score >= 3 else task.priority
    if task.category == "documentation" and task.priority == "high" and score < 1:
        return inferred
    if score >= 4 and task.priority == "low":
        return "high"
    if score <= -2 and task.priority == "high":
        return "low"
    return task.priority


def _postprocess_batch(
    tasks: list[Task],
    experience_level: str,
) -> list[Task]:
    """Sanitize dependencies and calibrate category, time estimate, and priority."""
    sanitized = _sanitize_dependencies(tasks)
    prerequisite_titles = {
        _normalize_title(dep)
        for task in sanitized
        for dep in task.dependencies
    }

    enriched: list[Task] = []
    for task in sanitized:
        category = _calibrate_category(task)
        updated = task.model_copy(update={"category": category})
        estimated_time = _calibrate_estimated_time(updated, experience_level)
        priority = _calibrate_priority(updated, prerequisite_titles)
        enriched.append(
            updated.model_copy(
                update={
                    "estimated_time_minutes": estimated_time,
                    "priority": priority,
                }
            )
        )
    return _assign_sequential_ids(enriched)


def _load_mock_tasks(n: int, experience_level: str = "intermediate") -> list[Task]:
    """Load mock fixtures from tasks.json, tailored to experience_level and sliced/cycled to n."""
    if n <= 0:
        return []

    raw_tasks = load_mock_json("tasks.json")
    templates = [Task.model_validate(item) for item in raw_tasks]
    if not templates:
        return []

    level = experience_level.lower()
    if level == "beginner":
        ordered = [t for t in templates if t.difficulty == "easy"] + [
            t for t in templates if t.difficulty != "easy"
        ]
        # Prefer easy-only pool when multiple easy fixtures exist.
        easy_pool = [t for t in templates if t.difficulty == "easy"]
        pool = easy_pool if easy_pool else ordered
    elif level == "advanced":
        adv_pool = [t for t in templates if t.difficulty == "hard"] + [
            t for t in templates if t.difficulty == "medium"
        ]
        pool = adv_pool if adv_pool else templates
    else:
        pool = templates

    selected: list[Task] = []
    idx = 0
    while len(selected) < n:
        selected.append(pool[idx % len(pool)])
        idx += 1

    return _postprocess_batch(selected, experience_level=level)


def _parse_and_validate_tasks(
    raw_response: str,
    seen_titles: set[str],
    limit: int,
    seen_tasks: list[Task] | None = None,
    *,
    analysis: RepoAnalysis | None = None,
    experience_level: str = "intermediate",
) -> list[Task]:
    """Parse, validate, ground, and deduplicate generated tasks."""
    cleaned = _strip_code_fences(raw_response)
    parsed: Any = json.loads(cleaned)

    if not isinstance(parsed, list):
        raise ValueError("LLM response JSON must be an array of task objects.")

    allowed_difficulties = _DIFFICULTY_ALLOWED_BY_EXPERIENCE.get(
        experience_level, {"easy", "medium", "hard"}
    )
    valid_tasks: list[Task] = []
    comparison_tasks = list(seen_tasks or [])

    for item in parsed:
        if len(valid_tasks) >= limit:
            break
        if not isinstance(item, dict):
            continue

        candidate = {**item, "id": "task-000"}
        try:
            task = Task.model_validate(candidate)
        except ValidationError as exc:
            logger.debug("Dropping invalid task candidate: %s", exc)
            continue

        if (
            not task.title.strip()
            or not task.problem_statement.strip()
            or not task.language.strip()
            or not task.requirements
            or any(not r.strip() for r in task.requirements)
        ):
            logger.debug("Dropping incomplete task candidate: %r", task.title)
            continue

        if task.difficulty not in allowed_difficulties:
            logger.info(
                "Dropping task %r: difficulty %r mismatches %r experience level.",
                task.title,
                task.difficulty,
                experience_level,
            )
            continue

        if not _has_valid_acceptance_criteria(task):
            logger.info(
                "Dropping task %r due to vague or misaligned acceptance criteria.",
                task.title,
            )
            continue

        cleaned_objectives = _clean_learning_objectives(task)
        if cleaned_objectives is None:
            logger.info(
                "Dropping task %r due to missing or generic learning objectives.",
                task.title,
            )
            continue

        if analysis is not None:
            canonical_lang = _ground_language(task.language, analysis)
            if canonical_lang is None:
                logger.info(
                    "Dropping task %r: language %r not in detected repo languages.",
                    task.title,
                    task.language,
                )
                continue
            if _has_conflicting_stack(task, analysis):
                continue
            task = task.model_copy(
                update={
                    "language": canonical_lang,
                    "learning_objectives": cleaned_objectives,
                }
            )
        else:
            task = task.model_copy(update={"learning_objectives": cleaned_objectives})

        norm_title = _normalize_title(task.title)
        if norm_title in seen_titles:
            logger.debug("Dropping duplicate task title: %r", task.title)
            continue

        if any(
            _is_similar_task(task, existing_task)
            for existing_task in comparison_tasks + valid_tasks
        ):
            logger.info("Dropping similar challenge: %r", task.title)
            continue

        seen_titles.add(norm_title)
        valid_tasks.append(task)

    return valid_tasks


def _has_dependency_path(
    graph: dict[str, set[str]],
    start: str,
    target: str,
    visited: set[str] | None = None,
) -> bool:
    """Check whether a dependency path exists between two task titles."""
    if start == target:
        return True

    if visited is None:
        visited = set()

    if start in visited:
        return False

    visited.add(start)

    for dependency in graph.get(start, set()):
        if _has_dependency_path(graph, dependency, target, visited):
            return True

    return False


def _sanitize_dependencies(tasks: list[Task]) -> list[Task]:
    """Remove unknown, self-referencing, duplicate, and circular dependencies."""
    title_lookup = {
        _normalize_title(task.title): task.title
        for task in tasks
    }
    positional_lookup = {
        f"task-{idx:03d}": _normalize_title(task.title)
        for idx, task in enumerate(tasks, start=1)
    }

    graph: dict[str, set[str]] = {
        _normalize_title(task.title): set()
        for task in tasks
    }

    sanitized: list[Task] = []

    for task in tasks:
        current = _normalize_title(task.title)
        valid_dependencies: list[str] = []
        seen_deps: set[str] = set()

        for dependency in task.dependencies:
            normalized_dependency = _normalize_title(dependency)
            id_match = _TASK_ID_REF_RE.match(normalized_dependency)
            if id_match:
                num = int(id_match.group(1))
                normalized_dependency = positional_lookup.get(f"task-{num:03d}", "")

            if (
                not normalized_dependency
                or normalized_dependency == current
                or normalized_dependency not in title_lookup
            ):
                logger.warning(
                    "Removing invalid dependency %r from task %r.",
                    dependency,
                    task.title,
                )
                continue

            if normalized_dependency in seen_deps:
                continue

            canonical_title = title_lookup[normalized_dependency]
            dependency_key = normalized_dependency

            if _has_dependency_path(graph, dependency_key, current):
                logger.warning(
                    "Removing circular dependency %r from task %r.",
                    dependency,
                    task.title,
                )
                continue

            seen_deps.add(dependency_key)
            graph[current].add(dependency_key)
            valid_dependencies.append(canonical_title)

        sanitized.append(
            task.model_copy(update={"dependencies": valid_dependencies})
        )

    return sanitized


def _backoff_sleep(attempt_index: int) -> None:
    delay = BACKOFF_BASE_SEC * (2**attempt_index) + random.uniform(
        0.0,
        BACKOFF_JITTER_MAX_SEC,
    )
    time.sleep(delay)


def generate_tasks(
    analysis: RepoAnalysis,
    n: int = 3,
    *,
    experience_level: str = "intermediate",
) -> list[Task]:
    """Generate repository-grounded tasks for a developer's experience level."""
    if n <= 0:
        return []

    target_n = min(n, MAX_TASKS)

    valid_levels = {"beginner", "intermediate", "advanced"}
    level = experience_level.lower()
    if level not in valid_levels:
        level = "intermediate"

    load_dotenv(override=False)

    api_key = os.getenv("LLM_API_KEY", "").strip()
    if not api_key:
        logger.warning(
            "LLM_API_KEY is empty; falling back to mock tasks from tasks.json."
        )
        return _load_mock_tasks(target_n, experience_level=level)

    timeout = get_llm_timeout()
    remaining_types = assign_task_types(target_n)
    collected: list[Task] = []
    seen_titles: set[str] = set()

    for attempt in range(MAX_ATTEMPTS):
        missing = target_n - len(collected)
        if missing <= 0:
            break

        prompt = build_prompt(
            analysis,
            missing,
            task_types=remaining_types[:missing],
            avoid_titles=[task.title for task in collected] or None,
            experience_level=level,
        )

        should_retry = False

        try:
            raw_response = _call_llm(prompt, timeout)

            new_tasks = _parse_and_validate_tasks(
                raw_response,
                seen_titles=seen_titles,
                limit=missing,
                seen_tasks=collected,
                analysis=analysis,
                experience_level=level,
            )

            if new_tasks:
                collected.extend(new_tasks)
                remaining_types = remaining_types[len(new_tasks):]
            else:
                logger.warning(
                    "LLM returned 0 valid tasks on attempt %d/%d.",
                    attempt + 1,
                    MAX_ATTEMPTS,
                )
                should_retry = True

            if 0 < len(new_tasks) < missing:
                logger.info(
                    "Collected %d/%d tasks; requesting the remaining %d.",
                    len(collected),
                    target_n,
                    target_n - len(collected),
                )
                should_retry = True

        except RetryableLLMError as exc:
            logger.warning(
                "Retryable LLM error on attempt %d/%d: %s",
                attempt + 1,
                MAX_ATTEMPTS,
                exc,
            )
            should_retry = True

        except (json.JSONDecodeError, ValueError) as exc:
            logger.warning(
                "Invalid LLM JSON output on attempt %d/%d: %s",
                attempt + 1,
                MAX_ATTEMPTS,
                exc,
            )
            should_retry = True

        except LLMClientError as exc:
            logger.warning("Non-retryable LLM client error: %s", exc)
            break

        except Exception as exc:
            logger.warning(
                "Unexpected error during task generation on attempt %d/%d: %s",
                attempt + 1,
                MAX_ATTEMPTS,
                exc,
            )
            break

        if len(collected) >= target_n:
            break

        if should_retry and attempt < MAX_ATTEMPTS - 1:
            _backoff_sleep(attempt)

    if not collected:
        logger.warning(
            "All %d task generation attempts failed; falling back to mock tasks.",
            MAX_ATTEMPTS,
        )
        return _load_mock_tasks(target_n, experience_level=level)

    if len(collected) < target_n:
        logger.warning(
            "Only %d/%d tasks generated; topping up with mock tasks.",
            len(collected),
            target_n,
        )

        try:
            mock_fill = _load_mock_tasks(target_n, experience_level=level)
            for candidate in mock_fill:
                if len(collected) >= target_n:
                    break

                if (
                    _normalize_title(candidate.title) not in seen_titles
                    and not any(_is_similar_task(candidate, existing) for existing in collected)
                ):
                    seen_titles.add(_normalize_title(candidate.title))
                    collected.append(candidate)

            idx = 0
            while len(collected) < target_n and mock_fill:
                collected.append(mock_fill[idx % len(mock_fill)])
                idx += 1

        except Exception as exc:
            logger.warning("Failed to load mock top-up tasks: %s", exc)

    return _postprocess_batch(collected[:target_n], experience_level=level)
