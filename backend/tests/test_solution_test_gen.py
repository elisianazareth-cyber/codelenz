"""Unit tests for Module 3 (backend/modules/solution_test_gen)."""

from __future__ import annotations

import inspect
import json
from pathlib import Path

import httpx
import pytest

from backend.modules.solution_test_gen import (
    generate_solution,
    generate_tests,
    select_test_framework,
)
from backend.modules.solution_test_gen import llm_client as m3_llm
from backend.modules.solution_test_gen.validators import (
    validate_code_files,
    validate_no_markdown_fences,
    validate_relative_path,
)
from backend.shared.schemas import Solution, Task, TestSuite


def _make_task(language: str = "Python", task_id: str = "task-custom-1") -> Task:
    return Task(
        id=task_id,
        title="Discount Coupon Calculator",
        problem_statement="Calculate discounted order totals from coupon codes.",
        requirements=[
            "Validate coupon codes case-insensitively.",
            "Reject expired or unknown coupons with ValueError.",
        ],
        acceptance_criteria=[
            "Valid non-expired coupon reduces total accurately.",
            "Expired coupon raises ValueError.",
            "Invalid coupon raises ValueError.",
        ],
        difficulty="medium",
        language=language,
    )


def test_public_signatures_match_shared_contract() -> None:
    assert list(inspect.signature(generate_solution).parameters.keys()) == ["task"]
    assert list(inspect.signature(generate_tests).parameters.keys()) == ["task"]


@pytest.mark.parametrize(
    ("language", "expected"),
    [
        ("Python", "pytest"),
        ("py", "pytest"),
        ("JavaScript", "jest"),
        ("js", "jest"),
        ("TypeScript", "jest"),
        ("ts", "jest"),
        ("Java", "junit"),
    ],
)
def test_select_test_framework(language: str, expected: str) -> None:
    assert select_test_framework(language) == expected


def test_select_test_framework_rejects_unknown_language() -> None:
    with pytest.raises(ValueError):
        select_test_framework("cobol")


def test_path_and_fence_validation() -> None:
    assert validate_relative_path("./src\\coupons.py") == "src/coupons.py"

    for bad_path in ("/etc/passwd", "C:\\Windows\\a.py", "../escape.py", ""):
        with pytest.raises(ValueError):
            validate_relative_path(bad_path)

    with pytest.raises(ValueError):
        validate_no_markdown_fences("```python\nx = 1\n```")

    files = validate_code_files([{"path": "coupons.py", "content": "def ok():\n    return True\n"}])
    assert files[0].path == "coupons.py"


def test_load_llm_settings_from_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    for key in (
        "LLM_PROVIDER",
        "LLM_API_KEY",
        "OPENAI_API_KEY",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "ANTHROPIC_API_KEY",
        "LLM_BASE_URL",
        "LLM_MODEL",
        "LLM_TIMEOUT",
    ):
        monkeypatch.delenv(key, raising=False)

    env_file = tmp_path / ".env"
    env_file.write_text(
        "LLM_API_KEY=sk-team-key\n"
        "LLM_BASE_URL=https://example.invalid/v1\n"
        "LLM_MODEL=gpt-4o-mini\n"
        "LLM_TIMEOUT=45\n",
        encoding="utf-8",
    )
    settings = m3_llm.load_llm_settings(env_path=env_file)
    assert settings.provider == "openai"
    assert settings.api_key == "sk-team-key"
    assert settings.base_url == "https://example.invalid/v1"
    assert settings.model == "gpt-4o-mini"
    assert settings.timeout == 45.0


def test_generate_solution_retries_on_malformed_and_fenced_responses(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(m3_llm, "_backoff_sleep", lambda _: None)

    responses = iter(
        [
            "not valid json",
            json.dumps(
                {
                    "files": [
                        {
                            "path": "coupons.py",
                            "content": "```python\ndef apply(): pass\n```",
                        }
                    ]
                }
            ),
            json.dumps(
                {
                    "files": [
                        {
                            "path": "coupons.py",
                            "content": "def apply_coupon(total: float) -> float:\n    return total\n",
                        }
                    ]
                }
            ),
        ]
    )
    seen_prompts: list[str] = []

    def fake_call(system_prompt: str, user_prompt: str, settings: m3_llm.LLMSettings) -> str:
        seen_prompts.append(user_prompt)
        return next(responses)

    monkeypatch.setattr(m3_llm, "_call_llm", fake_call)

    sol = generate_solution(_make_task("Python"))
    assert isinstance(sol, Solution)
    assert len(seen_prompts) == 3
    assert "CORRECTION" in seen_prompts[1]
    assert "CORRECTION" in seen_prompts[2]
    assert sol.files[0].path == "coupons.py"
    assert "```" not in sol.files[0].content


def test_generate_tests_retries_on_wrong_framework_and_uses_acceptance_criteria(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(m3_llm, "_backoff_sleep", lambda _: None)

    responses = iter(
        [
            json.dumps(
                {
                    "framework": "jest",
                    "files": [{"path": "test_coupons.py", "content": "def test_x(): assert True\n"}],
                }
            ),
            json.dumps(
                {
                    "framework": "pytest",
                    "files": [
                        {
                            "path": "test_coupons.py",
                            "content": "def test_expired_coupon():\n    assert True\n",
                        }
                    ],
                }
            ),
        ]
    )
    captured_prompts: list[str] = []

    def fake_call(system_prompt: str, user_prompt: str, settings: m3_llm.LLMSettings) -> str:
        captured_prompts.append(system_prompt + "\n" + user_prompt)
        return next(responses)

    monkeypatch.setattr(m3_llm, "_call_llm", fake_call)

    task = _make_task("Python")
    suite = generate_tests(task)
    assert isinstance(suite, TestSuite)
    assert suite.framework == "pytest"
    assert len(captured_prompts) == 2
    for criterion in task.acceptance_criteria:
        assert criterion in captured_prompts[0]
    for req in task.requirements:
        assert req in captured_prompts[0]


def test_mock_fallback_when_api_fails_for_all_languages(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(m3_llm, "_backoff_sleep", lambda _: None)

    def failing_call(system_prompt: str, user_prompt: str, settings: m3_llm.LLMSettings) -> str:
        raise m3_llm.RetryableLLMError("API unavailable")

    monkeypatch.setattr(m3_llm, "_call_llm", failing_call)

    for language, expected_fw in (
        ("Python", "pytest"),
        ("JavaScript", "jest"),
        ("TypeScript", "jest"),
        ("Java", "junit"),
    ):
        task = _make_task(language=language)
        sol = generate_solution(task)
        suite = generate_tests(task)
        assert isinstance(sol, Solution)
        assert isinstance(suite, TestSuite)
        assert suite.framework == expected_fw
        assert len(sol.files) >= 1
        assert len(suite.files) >= 1
        for f in [*sol.files, *suite.files]:
            assert "```" not in f.content
            assert not f.path.startswith("/")


def test_mock_fallback_when_no_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "LLM_API_KEY",
        "OPENAI_API_KEY",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "ANTHROPIC_API_KEY",
    ):
        monkeypatch.delenv(key, raising=False)

    # Also ensure httpx isn't invoked when no API key is configured.
    def fail_if_called(*args, **kwargs):
        raise AssertionError(f"HTTP client should not be called without API key: {httpx.Client}")

    monkeypatch.setattr(m3_llm.httpx, "Client", fail_if_called)

    sol = generate_solution(_make_task("TypeScript", task_id="task-002"))
    suite = generate_tests(_make_task("TypeScript", task_id="task-002"))
    assert sol.task_id == "task-002"
    assert suite.task_id == "task-002"
    assert suite.framework == "jest"
    assert "sanitizePayload" in suite.files[0].content


def test_mock_async_python_task_uses_sync_asyncio_run(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "LLM_API_KEY",
        "OPENAI_API_KEY",
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "ANTHROPIC_API_KEY",
    ):
        monkeypatch.delenv(key, raising=False)

    suite = generate_tests(_make_task("Python", task_id="task-003"))
    content = suite.files[0].content
    assert suite.framework == "pytest"
    assert "asyncio.run(" in content
    assert "@pytest.mark.asyncio" not in content

