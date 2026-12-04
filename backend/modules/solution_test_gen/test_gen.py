"""Independent Test Suite Generator implementation (Person 3).

IMPORTANT: Tests MUST be generated strictly from the task's requirements and
acceptance criteria, independent of any generated solution.
"""

from __future__ import annotations

import logging
import re

from backend.modules.solution_test_gen.llm_client import (
    LLMClientError,
    request_validated_payload,
)
from backend.modules.solution_test_gen.prompts import build_tests_prompt
from backend.modules.solution_test_gen.validators import (
    select_test_framework,
    validate_code_files,
)
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import CodeFile, Task, TestSuite

logger = logging.getLogger(__name__)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return slug or "feature"


def _pascal_case(text: str) -> str:
    parts = [p for p in re.split(r"[^a-zA-Z0-9]+", text) if p]
    return "".join(p[:1].upper() + p[1:] for p in parts) or "Feature"


def _mock_test_suite(task: Task, framework: str) -> TestSuite:
    """Return a clean, validated independent mock TestSuite matching `framework`."""
    raw_suites = load_mock_json("test_suites.json")
    for item in raw_suites:
        if item.get("task_id") == task.id and item.get("framework", "").lower() == framework:
            return TestSuite.model_validate(item)

    slug = _slugify(task.title)
    cls = _pascal_case(task.title)
    lang = task.language.strip().lower()

    if framework == "pytest":
        files = [
            CodeFile(
                path=f"test_{slug}.py",
                content=(
                    f'"""Independent pytest suite for {task.title}."""\n\n'
                    "import pytest\n"
                    f"from {slug} import solve_{slug}\n\n\n"
                    f"def test_{slug}_accepts_valid_input():\n"
                    f'    assert solve_{slug}("valid") == "valid"\n\n\n'
                    f"def test_{slug}_rejects_none():\n"
                    "    with pytest.raises(ValueError):\n"
                    f"        solve_{slug}(None)\n"
                ),
            )
        ]
    elif framework == "jest":
        if lang in {"typescript", "ts", "tsx"}:
            files = [
                CodeFile(
                    path=f"{slug}.test.ts",
                    content=(
                        f"import {{ solve{cls} }} from './{slug}';\n\n"
                        f"describe('{task.title}', () => {{\n"
                        "  test('handles valid input per acceptance criteria', () => {\n"
                        f"    expect(solve{cls}('ok')).toBe('ok');\n"
                        "  });\n\n"
                        "  test('rejects null input', () => {\n"
                        f"    expect(() => solve{cls}(null as unknown as string)).toThrow();\n"
                        "  });\n"
                        "});\n"
                    ),
                )
            ]
        else:
            files = [
                CodeFile(
                    path=f"{slug}.test.js",
                    content=(
                        f"const {{ solve{cls} }} = require('./{slug}');\n\n"
                        f"describe('{task.title}', () => {{\n"
                        "  test('handles valid input per acceptance criteria', () => {\n"
                        f"    expect(solve{cls}('ok')).toBe('ok');\n"
                        "  });\n\n"
                        "  test('rejects null input', () => {\n"
                        f"    expect(() => solve{cls}(null)).toThrow();\n"
                        "  });\n"
                        "});\n"
                    ),
                )
            ]
    else:  # junit
        files = [
            CodeFile(
                path=f"src/test/java/{cls}Test.java",
                content=(
                    "import org.junit.jupiter.api.Test;\n"
                    "import static org.junit.jupiter.api.Assertions.*;\n\n"
                    f"class {cls}Test {{\n"
                    "    @Test\n"
                    "    void handlesValidInput() {\n"
                    f"        {cls} subject = new {cls}();\n"
                    '        assertEquals("ok", subject.solve("  ok  "));\n'
                    "    }\n\n"
                    "    @Test\n"
                    "    void rejectsNullInput() {\n"
                    f"        {cls} subject = new {cls}();\n"
                    "        assertThrows(IllegalArgumentException.class, () -> subject.solve(null));\n"
                    "    }\n"
                    "}\n"
                ),
            )
        ]

    return TestSuite(
        task_id=task.id,
        framework=framework,
        files=validate_code_files(files),
    )


def generate_tests(task: Task) -> TestSuite:
    """Generate an independent test suite from a task's acceptance criteria."""
    framework = select_test_framework(task.language)
    system_prompt, user_prompt = build_tests_prompt(task, framework)

    def _validate(parsed: dict) -> TestSuite:
        returned_fw = str(parsed.get("framework", "")).strip().lower()
        if returned_fw != framework:
            raise ValueError(
                f"Expected test framework '{framework}' for language '{task.language}', "
                f"got '{parsed.get('framework')}'."
            )
        files = validate_code_files(parsed.get("files"))
        return TestSuite.model_validate(
            {
                "task_id": task.id,
                "framework": framework,
                "files": files,
            }
        )

    try:
        return request_validated_payload(system_prompt, user_prompt, _validate)
    except LLMClientError as exc:
        logger.warning(
            "Falling back to mock test suite for task '%s' (%s).",
            task.id,
            exc,
        )
        return _mock_test_suite(task, framework)
