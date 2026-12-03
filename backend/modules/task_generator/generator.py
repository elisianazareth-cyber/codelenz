"""Task Generator implementation (Person 2).

Synthesizes coding benchmark tasks grounded in `RepoAnalysis` using an
OpenAI-compatible LLM endpoint, with per-item Pydantic validation, partial
retry for missing tasks, exponential backoff with jitter, and mock fallback.
"""

from __future__ import annotations

import json
import logging
import os
import random
import re
import time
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
from backend.shared.schemas import RepoAnalysis, Task

logger = logging.getLogger(__name__)

MAX_TASKS = 20
MAX_ATTEMPTS = 3
BACKOFF_BASE_SEC = 0.25
BACKOFF_JITTER_MAX_SEC = 0.15

_CODE_FENCE_RE = re.compile(
    r"^\s*```(?:json)?\s*\n?(.*?)\n?\s*```\s*$",
    re.DOTALL | re.IGNORECASE,
)


def _normalize_title(title: str) -> str:
    return " ".join(title.split()).casefold()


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


def _load_mock_tasks(n: int) -> list[Task]:
    """Load mock fixtures from tasks.json, sliced or cycled to `n` with fresh IDs."""
    if n <= 0:
        return []
    raw_tasks = load_mock_json("tasks.json")
    templates = [Task.model_validate(item) for item in raw_tasks]
    if not templates:
        return []

    selected: list[Task] = []
    idx = 0
    while len(selected) < n:
        selected.append(templates[idx % len(templates)])
        idx += 1
    return _assign_sequential_ids(selected)


def _parse_and_validate_tasks(
    raw_response: str,
    seen_titles: set[str],
    limit: int,
) -> list[Task]:
    """Parse JSON array from LLM output, validate each Task, and dedupe by title."""
    cleaned = _strip_code_fences(raw_response)
    parsed: Any = json.loads(cleaned)
    if not isinstance(parsed, list):
        raise ValueError("LLM response JSON must be an array of task objects.")

    valid_tasks: list[Task] = []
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
            or not task.acceptance_criteria
        ):
            logger.debug("Dropping incomplete task candidate: %r", task.title)
            continue

        norm_title = _normalize_title(task.title)
        if norm_title in seen_titles:
            logger.debug("Dropping duplicate task title: %r", task.title)
            continue

        seen_titles.add(norm_title)
        valid_tasks.append(task)

    return valid_tasks


def _backoff_sleep(attempt_index: int) -> None:
    delay = BACKOFF_BASE_SEC * (2**attempt_index) + random.uniform(
        0.0, BACKOFF_JITTER_MAX_SEC
    )
    time.sleep(delay)


def generate_tasks(analysis: RepoAnalysis, n: int = 3) -> list[Task]:
    """Generate `n` diverse coding benchmark tasks tailored to the repo analysis."""
    if n <= 0:
        return []

    target_n = min(n, MAX_TASKS)
    load_dotenv(override=False)

    api_key = os.getenv("LLM_API_KEY", "").strip()
    if not api_key:
        logger.warning(
            "LLM_API_KEY is empty; falling back to mock tasks from tasks.json."
        )
        return _load_mock_tasks(target_n)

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
        )

        should_retry = False
        try:
            raw_response = _call_llm(prompt, timeout)
            new_tasks = _parse_and_validate_tasks(
                raw_response, seen_titles=seen_titles, limit=missing
            )
            if new_tasks:
                collected.extend(new_tasks)
                remaining_types = remaining_types[len(new_tasks) :]
            else:
                logger.warning(
                    "LLM returned 0 valid tasks on attempt %d/%d.",
                    attempt + 1,
                    MAX_ATTEMPTS,
                )
                should_retry = True

            if 0 < len(new_tasks) < missing:
                logger.info(
                    "Collected %d/%d valid tasks on attempt %d/%d; requesting remaining %d.",
                    len(collected),
                    target_n,
                    attempt + 1,
                    MAX_ATTEMPTS,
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
        return _load_mock_tasks(target_n)

    if len(collected) < target_n:
        missing = target_n - len(collected)
        logger.warning(
            "Only %d/%d tasks generated after %d attempts; topping up with mock tasks.",
            len(collected),
            target_n,
            MAX_ATTEMPTS,
        )
        try:
            mock_fill = _load_mock_tasks(target_n)
            for candidate in mock_fill:
                if len(collected) >= target_n:
                    break
                if _normalize_title(candidate.title) not in seen_titles:
                    seen_titles.add(_normalize_title(candidate.title))
                    collected.append(candidate)
            # If deduping skipped all mocks (e.g. >3), cycle mocks to meet target_n.
            idx = 0
            while len(collected) < target_n and mock_fill:
                collected.append(mock_fill[idx % len(mock_fill)])
                idx += 1
        except Exception as exc:
            logger.warning("Failed to load mock top-up tasks: %s", exc)

    return _assign_sequential_ids(collected[:target_n])
