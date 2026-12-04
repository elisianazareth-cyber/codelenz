"""Unit tests for Module 2 (backend/modules/task_generator)."""

from __future__ import annotations

import json
import logging
from unittest.mock import MagicMock

import httpx

from backend.modules.task_generator import generate_tasks
from backend.modules.task_generator import generator as generator_mod
from backend.modules.task_generator.llm_client import RetryableLLMError, _call_llm
from backend.modules.task_generator.prompts import TASK_TYPES, build_prompt
from backend.shared.schemas import FolderTreeNode, LanguageStat, RepoAnalysis, Task


def _sample_analysis() -> RepoAnalysis:
    return RepoAnalysis(
        repo_url="https://github.com/tiangolo/fastapi",
        languages=[
            LanguageStat(name="Python", percent=82.5),
            LanguageStat(name="TypeScript", percent=17.5),
        ],
        frameworks=["FastAPI", "Pydantic", "pytest"],
        dependencies=["fastapi>=0.115.0", "pydantic>=2.9.0"],
        structure_summary="Modular FastAPI service with routers, schemas, and pytest suite.",
        purpose_summary="High-performance async API service for repository analytics.",
        folder_tree=[
            FolderTreeNode(
                name="backend",
                path="backend",
                type="dir",
                children=[
                    FolderTreeNode(name="main.py", path="backend/main.py", type="file")
                ],
            )
        ],
    )


def _task_dict(
    title: str,
    difficulty: str = "medium",
    language: str = "Python",
) -> dict[str, object]:
    return {
        "title": title,
        "problem_statement": f"Implement {title} with clean error handling.",
        "requirements": [
            "Support valid configuration inputs.",
            "Raise ValueError on invalid inputs.",
        ],
        "acceptance_criteria": [
            "Returns expected result for nominal input.",
            "Rejects invalid input with descriptive ValueError.",
        ],
        "difficulty": difficulty,
        "language": language,
    }


def test_valid_json_generates_n_tasks_with_sequential_ids(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    payload = [
        _task_dict("Token Bucket Limiter", "easy", "Python"),
        _task_dict("Schema Validation Middleware", "medium", "Python"),
        _task_dict("Async Retry Queue", "hard", "TypeScript"),
    ]
    mock_call = MagicMock(return_value=json.dumps(payload))
    monkeypatch.setattr(generator_mod, "_call_llm", mock_call)

    tasks = generate_tasks(_sample_analysis(), n=3)

    assert len(tasks) == 3
    assert all(isinstance(t, Task) for t in tasks)
    assert [t.id for t in tasks] == ["task-001", "task-002", "task-003"]
    assert [t.title for t in tasks] == [
        "Token Bucket Limiter",
        "Schema Validation Middleware",
        "Async Retry Queue",
    ]
    mock_call.assert_called_once()


def test_fenced_json_parses_cleanly(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    payload = [
        _task_dict("Health Check Endpoint", "easy", "Python"),
        _task_dict("Typed Config Loader", "medium", "TypeScript"),
    ]
    fenced = f"```json\n{json.dumps(payload, indent=2)}\n```"
    monkeypatch.setattr(generator_mod, "_call_llm", MagicMock(return_value=fenced))

    tasks = generate_tasks(_sample_analysis(), n=2)

    assert len(tasks) == 2
    assert [t.id for t in tasks] == ["task-001", "task-002"]
    assert tasks[0].title == "Health Check Endpoint"
    assert tasks[1].title == "Typed Config Loader"


def test_invalid_then_valid_retries_with_backoff(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    sleep_mock = MagicMock()
    monkeypatch.setattr(generator_mod.time, "sleep", sleep_mock)

    valid_payload = [
        _task_dict("Cache Eviction Policy", "medium", "Python"),
        _task_dict("Batch Request Router", "hard", "Python"),
    ]
    mock_call = MagicMock(
        side_effect=[
            "not valid json at all",
            json.dumps(valid_payload),
        ]
    )
    monkeypatch.setattr(generator_mod, "_call_llm", mock_call)

    tasks = generate_tasks(_sample_analysis(), n=2)

    assert len(tasks) == 2
    assert [t.id for t in tasks] == ["task-001", "task-002"]
    assert mock_call.call_count == 2
    sleep_mock.assert_called_once()


def test_partial_invalid_retries_only_missing_count_and_dedupes(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(generator_mod.time, "sleep", MagicMock())

    # Attempt 1 returns 1 valid + 1 invalid item (missing acceptance_criteria & bad difficulty)
    attempt_1 = [
        _task_dict("Streaming Log Parser", "medium", "Python"),
        {
            "title": "Broken Task",
            "problem_statement": "Invalid difficulty and empty criteria.",
            "requirements": ["Do thing"],
            "acceptance_criteria": [],
            "difficulty": "impossible",
            "language": "Python",
        },
    ]
    # Attempt 2 returns a duplicate title (differing in whitespace/case) + a new valid task
    attempt_2 = [
        _task_dict("  streaming   log parser ", "medium", "Python"),
        _task_dict("Circuit Breaker Client", "hard", "TypeScript"),
    ]

    prompts_seen: list[str] = []

    def fake_call_llm(prompt: str, timeout: float) -> str:
        prompts_seen.append(prompt)
        if len(prompts_seen) == 1:
            return json.dumps(attempt_1)
        return json.dumps(attempt_2)

    monkeypatch.setattr(generator_mod, "_call_llm", fake_call_llm)

    tasks = generate_tasks(_sample_analysis(), n=2)

    assert len(prompts_seen) == 2
    assert "Generate exactly 1 realistic" in prompts_seen[1]
    assert "Streaming Log Parser" in prompts_seen[1]
    assert [t.id for t in tasks] == ["task-001", "task-002"]
    assert [t.title for t in tasks] == [
        "Streaming Log Parser",
        "Circuit Breaker Client",
    ]


def test_persistent_failure_falls_back_to_mock(monkeypatch, caplog) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(generator_mod.time, "sleep", MagicMock())
    mock_call = MagicMock(side_effect=RetryableLLMError("HTTP 503"))
    monkeypatch.setattr(generator_mod, "_call_llm", mock_call)

    with caplog.at_level(logging.WARNING):
        tasks = generate_tasks(_sample_analysis(), n=4)

    assert mock_call.call_count == 3
    assert len(tasks) == 4
    assert [t.id for t in tasks] == ["task-001", "task-002", "task-003", "task-004"]
    assert any("falling back to mock" in rec.message.lower() for rec in caplog.records)


def test_empty_api_key_falls_back_to_mock_without_calling_llm(monkeypatch, caplog) -> None:
    monkeypatch.setenv("LLM_API_KEY", "")
    mock_call = MagicMock()
    monkeypatch.setattr(generator_mod, "_call_llm", mock_call)

    with caplog.at_level(logging.WARNING):
        tasks = generate_tasks(_sample_analysis(), n=2)

    mock_call.assert_not_called()
    assert len(tasks) == 2
    assert [t.id for t in tasks] == ["task-001", "task-002"]
    assert any("llm_api_key is empty" in rec.message.lower() for rec in caplog.records)


def test_prompt_covers_all_five_task_types_and_repo_context() -> None:
    analysis = _sample_analysis()
    prompt = build_prompt(analysis, n=5)

    for task_type in TASK_TYPES:
        assert task_type in prompt
    assert "Python (82.5%)" in prompt
    assert "TypeScript (17.5%)" in prompt
    assert "FastAPI" in prompt
    assert "fastapi>=0.115.0" in prompt
    assert "backend/" in prompt
    assert "backend/main.py" in prompt
    assert "self-contained" in prompt.lower()
    assert analysis.purpose_summary in prompt
    assert analysis.structure_summary in prompt
    assert 'Do NOT include an "id" field' in prompt


def test_n_bounds_zero_negative_and_cap_at_20(monkeypatch) -> None:
    assert generate_tasks(_sample_analysis(), n=0) == []
    assert generate_tasks(_sample_analysis(), n=-3) == []

    monkeypatch.setenv("LLM_API_KEY", "test-key")
    large_payload = [_task_dict(f"Task Title {i}", "medium", "Python") for i in range(25)]
    monkeypatch.setattr(
        generator_mod, "_call_llm", MagicMock(return_value=json.dumps(large_payload))
    )

    tasks = generate_tasks(_sample_analysis(), n=25)
    assert len(tasks) == 20
    assert tasks[0].id == "task-001"
    assert tasks[-1].id == "task-020"


def test_call_llm_uses_env_vars_and_high_max_tokens(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "secret-test-key")
    monkeypatch.setenv(
        "LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai/"
    )
    monkeypatch.setenv("LLM_MODEL", "gemini-2.5-flash")

    captured: dict[str, object] = {}

    class MockResponse:
        status_code = 200

        def json(self) -> dict[str, object]:
            return {"choices": [{"message": {"content": "[]"}}]}

    class MockClient:
        def __init__(self, *args, **kwargs):
            captured["timeout"] = kwargs.get("timeout")

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            return MockResponse()

    monkeypatch.setattr(httpx, "Client", MockClient)

    result = _call_llm("hello", timeout=45.0)
    assert result == "[]"
    assert captured["timeout"] == 45.0
    assert (
        captured["url"]
        == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    )
    assert captured["headers"] == {"Authorization": "Bearer secret-test-key"}
    body = captured["json"]
    assert isinstance(body, dict)
    assert body["model"] == "gemini-2.5-flash"
    assert body["max_tokens"] >= 4000
