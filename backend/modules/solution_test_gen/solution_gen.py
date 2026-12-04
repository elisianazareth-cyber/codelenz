"""Solution Generator implementation (Person 3)."""

from __future__ import annotations

import logging
import re

from backend.modules.solution_test_gen.llm_client import (
    LLMClientError,
    request_validated_payload,
)
from backend.modules.solution_test_gen.prompts import build_solution_prompt
from backend.modules.solution_test_gen.validators import validate_code_files
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import CodeFile, Solution, Task

logger = logging.getLogger(__name__)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return slug or "solution"


def _pascal_case(text: str) -> str:
    parts = [p for p in re.split(r"[^a-zA-Z0-9]+", text) if p]
    return "".join(p[:1].upper() + p[1:] for p in parts) or "Solution"


def _mock_solution(task: Task) -> Solution:
    """Return a clean, validated mock Solution fallback."""
    raw_solutions = load_mock_json("solutions.json")
    for item in raw_solutions:
        if item.get("task_id") == task.id and item.get("language", "").lower() == task.language.lower():
            return Solution.model_validate(item)

    lang = task.language.strip().lower()
    slug = _slugify(task.title)
    cls = _pascal_case(task.title)

    if lang in {"javascript", "js"}:
        files = [
            CodeFile(
                path=f"{slug}.js",
                content=(
                    f"function solve{cls}(input) {{\n"
                    "  if (input === null || input === undefined) {\n"
                    '    throw new Error("Invalid input");\n'
                    "  }\n"
                    "  return input;\n"
                    "}\n\n"
                    f"module.exports = {{ solve{cls} }};\n"
                ),
            )
        ]
    elif lang in {"typescript", "ts"}:
        files = [
            CodeFile(
                path=f"{slug}.ts",
                content=(
                    f"export function solve{cls}<T>(input: T): T {{\n"
                    "  if (input === null || input === undefined) {\n"
                    '    throw new Error("Invalid input");\n'
                    "  }\n"
                    "  return input;\n"
                    "}\n"
                ),
            )
        ]
    elif lang == "java":
        files = [
            CodeFile(
                path=f"src/main/java/{cls}.java",
                content=(
                    f"public class {cls} {{\n"
                    "    public String solve(String input) {\n"
                    "        if (input == null) {\n"
                    '            throw new IllegalArgumentException("Input must not be null");\n'
                    "        }\n"
                    "        return input.trim();\n"
                    "    }\n"
                    "}\n"
                ),
            )
        ]
    else:
        for item in raw_solutions:
            if item.get("task_id") == task.id:
                return Solution.model_validate(item)
        files = [
            CodeFile(
                path=f"{slug}.py",
                content=(
                    f'"""Fallback implementation for {task.title}."""\n\n\n'
                    f"def solve_{slug}(value):\n"
                    "    if value is None:\n"
                    '        raise ValueError("Input must not be None")\n'
                    "    return value\n"
                ),
            )
        ]

    return Solution(
        task_id=task.id,
        language=task.language,
        files=validate_code_files(files),
    )


def generate_solution(task: Task) -> Solution:
    """Generate a reference solution for the given coding task."""
    system_prompt, user_prompt = build_solution_prompt(task)

    def _validate(parsed: dict) -> Solution:
        files = validate_code_files(parsed.get("files"))
        return Solution.model_validate(
            {
                "task_id": task.id,
                "language": task.language,
                "files": files,
            }
        )

    try:
        return request_validated_payload(system_prompt, user_prompt, _validate)
    except LLMClientError as exc:
        logger.warning(
            "Falling back to mock solution for task '%s' (%s).",
            task.id,
            exc,
        )
        return _mock_solution(task)
