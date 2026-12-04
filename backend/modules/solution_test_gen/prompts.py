"""Prompt builders for independent Solution and TestSuite generation."""

from __future__ import annotations

from backend.shared.schemas import Task


def _format_bullets(items: list[str], empty_fallback: str) -> str:
    if not items:
        return f"- {empty_fallback}"
    return "\n".join(f"- {item}" for item in items)


def build_solution_prompt(task: Task) -> tuple[str, str]:
    """Build (system_prompt, user_prompt) for generate_solution(task)."""
    system_prompt = (
        "You are a senior software engineer implementing a coding task.\n"
        "Return ONLY a single valid JSON object with this exact schema:\n"
        "{\n"
        '  "files": [\n'
        "    {\n"
        '      "path": "relative/path/to/file.ext",\n'
        '      "content": "Complete raw source file content"\n'
        "    }\n"
        "  ]\n"
        "}\n\n"
        "Strict rules:\n"
        "1. Every path MUST be relative (no leading '/', no drive letters, no '..').\n"
        "2. Place files at clean top-level or standard relative paths matching the language.\n"
        "3. Provide complete, runnable file contents (no placeholders or TODOs).\n"
        "4. NEVER include markdown code fences (```) inside file contents."
    )

    user_prompt = (
        f"Task ID: {task.id}\n"
        f"Title: {task.title}\n"
        f"Language: {task.language}\n"
        f"Difficulty: {task.difficulty}\n\n"
        f"Problem Statement:\n{task.problem_statement}\n\n"
        f"Requirements:\n{_format_bullets(task.requirements, 'Follow the problem statement.')}\n\n"
        f"Acceptance Criteria:\n{_format_bullets(task.acceptance_criteria, 'Handle valid and invalid inputs.')}\n"
    )
    return system_prompt, user_prompt


def build_tests_prompt(task: Task, framework: str) -> tuple[str, str]:
    """Build (system_prompt, user_prompt) for generate_tests(task).

    IMPORTANT: Uses ONLY the task's specification (requirements and acceptance
    criteria), never any generated solution, so tests remain independent.
    """
    system_prompt = (
        "You are an independent QA automation engineer writing black-box tests.\n"
        "Base all tests ONLY on the task's requirements and acceptance criteria.\n"
        f"You MUST write tests using the '{framework}' framework.\n\n"
        "Return ONLY a single valid JSON object with this exact schema:\n"
        "{\n"
        f'  "framework": "{framework}",\n'
        '  "files": [\n'
        "    {\n"
        '      "path": "relative/path/to/test_file.ext",\n'
        '      "content": "Complete raw test file content"\n'
        "    }\n"
        "  ]\n"
        "}\n\n"
        "Strict rules:\n"
        "1. Test every acceptance criterion, including happy paths, edge cases, and invalid inputs.\n"
        "2. Every path MUST be relative (no leading '/', no drive letters, no '..').\n"
        "3. Provide complete, runnable test files without placeholders.\n"
        "4. NEVER include markdown code fences (```) inside file contents.\n"
        "5. For Python async tests under pytest, write synchronous 'def test_*()' functions that call "
        "'asyncio.run(...)' instead of 'async def test_*' or '@pytest.mark.asyncio' so no external async plugin is needed."
    )

    user_prompt = (
        f"Task ID: {task.id}\n"
        f"Title: {task.title}\n"
        f"Language: {task.language}\n"
        f"Required Test Framework: {framework}\n\n"
        f"Problem Statement:\n{task.problem_statement}\n\n"
        f"Requirements:\n{_format_bullets(task.requirements, 'Verify core requirements.')}\n\n"
        f"Acceptance Criteria:\n{_format_bullets(task.acceptance_criteria, 'Verify valid and invalid behavior.')}\n"
    )
    return system_prompt, user_prompt

