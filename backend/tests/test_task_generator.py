"""Unit and integration tests for Module 2 (backend/modules/task_generator)."""

from __future__ import annotations

import asyncio
import json
import logging
from unittest.mock import MagicMock

import httpx
from fastapi.testclient import TestClient

from backend.main import app
from backend.modules.task_generator import generate_tasks
from backend.modules.task_generator import generator as generator_mod
from backend.modules.task_generator.llm_client import RetryableLLMError, _call_llm
from backend.modules.task_generator.prompts import (
    EXTENDED_TASK_TYPES,
    TASK_TYPES,
    assign_task_types,
    build_prompt,
)
from backend.orchestrator.pipeline import PipelineOrchestrator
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
    *,
    problem_statement: str | None = None,
    requirements: list[str] | None = None,
    acceptance_criteria: list[str] | None = None,
    priority: str = "medium",
    estimated_time_minutes: int = 60,
    learning_objectives: list[str] | None = None,
    dependencies: list[str] | None = None,
    category: str = "feature",
) -> dict[str, object]:
    words = [w.lower() for w in title.split() if w.isalnum()] or ["component"]
    topic = " ".join(words)
    slug = "_".join(words)
    return {
        "title": title,
        "problem_statement": problem_statement
        or f"Develop {topic} subsystem ({slug}) for {title} operations.",
        "requirements": requirements
        or [
            f"Expose {slug} API executing {topic} rules.",
            f"Report {slug} failures when {topic} state is corrupt.",
        ],
        "acceptance_criteria": acceptance_criteria
        or [
            f"Executes {topic} pipeline and produces deterministic {slug} output.",
            f"Rejects corrupt {topic} payloads with {slug} exception.",
        ],
        "difficulty": difficulty,
        "language": language,
        "priority": priority,
        "estimated_time_minutes": estimated_time_minutes,
        "learning_objectives": learning_objectives
        or [
            f"Design modular {topic} components and {slug} boundaries in {language}.",
            f"Verify {topic} invariants under boundary conditions.",
        ],
        "dependencies": dependencies if dependencies is not None else [],
        "category": category,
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
    assert all(t.learning_objectives for t in tasks)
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
    assert all(t.learning_objectives for t in tasks)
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
    distinct_subjects = [
        "Authentication Guard", "Bloom Filter", "Cron Scheduler", "Diff Viewer",
        "Event Bus", "File Watcher", "Graph Traversal", "Hash Ring",
        "Index Builder", "Job Dispatcher", "Key Vault", "Log Rotator",
        "Metric Aggregator", "Nonce Verifier", "Offset Tracker", "Payload Compressor",
        "Query Planner", "Route Matcher", "Schema Migrator", "Trace Sampler",
        "Upload Chunker", "Version Resolver", "Webhook Signer", "XML Escaper",
        "YAML Validator",
    ]
    large_payload = [
        _task_dict(subject, "medium", "Python") for subject in distinct_subjects
    ]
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


def test_smart_difficulty_enforces_experience_level(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(generator_mod.time, "sleep", MagicMock())

    # Beginner rejects hard tasks and retries for easy ones
    attempt_1 = [
        _task_dict("Distributed Consensus Raft", "hard", "Python"),
        _task_dict("Input String Trimmer", "easy", "Python"),
    ]
    attempt_2 = [_task_dict("Status Code Mapper", "easy", "Python")]

    monkeypatch.setattr(
        generator_mod,
        "_call_llm",
        MagicMock(side_effect=[json.dumps(attempt_1), json.dumps(attempt_2)]),
    )
    beginner_tasks = generate_tasks(_sample_analysis(), n=2, experience_level="beginner")
    assert len(beginner_tasks) == 2
    assert all(t.difficulty == "easy" for t in beginner_tasks)

    # Advanced rejects easy tasks and keeps hard/medium
    adv_attempt_1 = [
        _task_dict("Simple String Trimmer", "easy", "Python"),
        _task_dict("Lock-Free Ring Buffer", "hard", "Python"),
    ]
    adv_attempt_2 = [_task_dict("Distributed Lock Lease", "hard", "TypeScript")]
    monkeypatch.setattr(
        generator_mod,
        "_call_llm",
        MagicMock(side_effect=[json.dumps(adv_attempt_1), json.dumps(adv_attempt_2)]),
    )
    advanced_tasks = generate_tasks(_sample_analysis(), n=2, experience_level="advanced")
    assert len(advanced_tasks) == 2
    assert all(t.difficulty in ("medium", "hard") for t in advanced_tasks)


def test_mock_fallback_respects_experience_level() -> None:
    beginner = generate_tasks(_sample_analysis(), n=3, experience_level="beginner")
    assert len(beginner) == 3
    assert all(t.difficulty == "easy" for t in beginner)

    advanced = generate_tasks(_sample_analysis(), n=2, experience_level="advanced")
    assert len(advanced) == 2
    assert all(t.difficulty == "hard" for t in advanced)


def test_duplicate_detection_rejects_similar_content_without_false_positives(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(generator_mod.time, "sleep", MagicMock())

    shared_problem = (
        "Build a sliding window limiter tracking client timestamps in memory "
        "and rejecting traffic when quota exceeds max_requests."
    )
    shared_reqs = [
        "Store request timestamps per client_id and prune expired entries.",
        "Return False once request count reaches max_requests within window_seconds.",
    ]

    attempt_1 = [
        _task_dict(
            "Sliding Window Rate Limiter",
            "medium",
            "Python",
            problem_statement=shared_problem,
            requirements=shared_reqs,
            acceptance_criteria=[
                "Returns False once request count reaches max_requests within window_seconds.",
                "Prunes expired client_id timestamps and restores quota after window_seconds.",
            ],
        ),
        # Different title, substantially identical problem/requirements -> must be rejected
        _task_dict(
            "Client Request Quota Throttle",
            "medium",
            "Python",
            problem_statement=shared_problem,
            requirements=shared_reqs,
            acceptance_criteria=[
                "Returns False once request count reaches max_requests within window_seconds.",
                "Prunes expired client_id timestamps and restores quota after window_seconds.",
            ],
        ),
        # Legitimate distinct task sharing FastAPI/Pydantic domain terms -> must be kept
        _task_dict(
            "FastAPI Pagination Cursor Helper",
            "medium",
            "Python",
            problem_statement="Add cursor-based pagination encoding opaque base64 page tokens for FastAPI endpoints.",
            requirements=[
                "Encode and decode signed cursor tokens with Pydantic validation.",
                "Support configurable page_size limits and next_cursor metadata.",
            ],
            acceptance_criteria=[
                "Returns next_cursor when additional items remain beyond page_size.",
                "Raises ValueError when cursor token signature or base64 payload is invalid.",
            ],
        ),
    ]
    attempt_2 = [
        _task_dict("OpenAPI Deprecation Header", "medium", "TypeScript"),
    ]

    mock_call = MagicMock(
        side_effect=[json.dumps(attempt_1), json.dumps(attempt_2)]
    )
    monkeypatch.setattr(generator_mod, "_call_llm", mock_call)

    tasks = generate_tasks(_sample_analysis(), n=3)
    assert mock_call.call_count == 2
    assert [t.title for t in tasks] == [
        "Sliding Window Rate Limiter",
        "FastAPI Pagination Cursor Helper",
        "OpenAPI Deprecation Header",
    ]


def test_priority_ranking_and_time_estimation_calibration(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    payload = [
        _task_dict(
            "JWT Signature Verification",
            "hard",
            "Python",
            problem_statement="Validate JWT HMAC signatures and reject tampered authentication tokens.",
            requirements=[
                "Verify HMAC-SHA256 signature using constant-time comparison.",
                "Reject expired or malformed authorization tokens with HTTP 401.",
            ],
            acceptance_criteria=[
                "Rejects tampered JWT payloads with AuthenticationError.",
                "Accepts valid non-expired tokens and returns decoded claims.",
            ],
            priority="low",  # Misclassified low for security task -> should calibrate to high
            estimated_time_minutes=3,  # Unrealistically low for hard -> calibrated to 75..240
            category="security",
        ),
        _task_dict(
            "README Typo Formatting",
            "easy",
            "Python",
            problem_statement="Fix formatting typos and broken markdown links in README documentation.",
            requirements=[
                "Normalize markdown heading levels and fix broken section anchors.",
                "Correct spelling typos in README installation commands.",
            ],
            acceptance_criteria=[
                "All README markdown links resolve to valid headings or files.",
                "Installation code blocks match actual CLI commands.",
            ],
            priority="high",  # Misclassified high for doc typo task -> calibrated to low
            estimated_time_minutes=600,  # Unrealistically high for easy -> calibrated to 15..60
            category="documentation",
        ),
    ]
    monkeypatch.setattr(generator_mod, "_call_llm", MagicMock(return_value=json.dumps(payload)))

    tasks = generate_tasks(_sample_analysis(), n=2)
    assert tasks[0].priority == "high"
    assert 75 <= tasks[0].estimated_time_minutes <= 240
    assert tasks[1].priority == "low"
    assert 15 <= tasks[1].estimated_time_minutes <= 60


def test_dependency_awareness_removes_unknown_self_and_circular(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    payload = [
        _task_dict(
            "Token Signing Keystore",
            "easy",
            "Python",
            problem_statement="Store and rotate HMAC signing secrets in an in-memory keystore.",
            requirements=[
                "Support key rotation by version identifier.",
                "Expose active signing secret lookup by key_id.",
            ],
            acceptance_criteria=[
                "Returns active HMAC secret for valid key_id.",
                "Raises KeyError when key_id is unknown.",
            ],
            dependencies=["Token Signing Keystore", "Nonexistent Task", "JWT Auth Middleware"],
        ),
        _task_dict(
            "JWT Auth Middleware",
            "medium",
            "Python",
            problem_statement="Verify incoming bearer JWT headers using the active keystore secret.",
            requirements=[
                "Parse Authorization Bearer headers on protected FastAPI routes.",
                "Return HTTP 401 when JWT signature or expiration check fails.",
            ],
            acceptance_criteria=[
                "Attaches decoded subject claim on valid Authorization header.",
                "Rejects expired or malformed JWT tokens with HTTP 401.",
            ],
            dependencies=["Token Signing Keystore", "Token Signing Keystore"],  # Circular + duplicate
        ),
        _task_dict(
            "Frontend Session Interceptor",
            "medium",
            "TypeScript",
            problem_statement="Attach bearer tokens and handle 401 responses in the TypeScript API client.",
            requirements=[
                "Inject Authorization header onto outgoing fetch requests.",
                "Clear stored session state when API responds with HTTP 401.",
            ],
            acceptance_criteria=[
                "Outgoing API fetch requests include Bearer token header.",
                "Clears cached session state upon receiving HTTP 401.",
            ],
            dependencies=["task-001"],  # Positional ID reference -> resolves to first task title
        ),
    ]
    monkeypatch.setattr(generator_mod, "_call_llm", MagicMock(return_value=json.dumps(payload)))

    tasks = generate_tasks(_sample_analysis(), n=3)
    assert tasks[0].dependencies == ["JWT Auth Middleware"]
    assert tasks[1].dependencies == []  # Circular back-edge removed
    assert tasks[2].dependencies == ["Token Signing Keystore"]


def test_repository_context_grounding_rejects_foreign_language_and_framework(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(generator_mod.time, "sleep", MagicMock())

    attempt_1 = [
        _task_dict("Rust Memory Pool", "medium", "Rust"),  # Foreign language
        _task_dict(
            "Django ORM Query Optimizer",
            "medium",
            "Python",
            problem_statement="Optimize Django queryset prefetch_related joins.",
        ),  # Foreign framework for FastAPI-only repo
        _task_dict("FastAPI Route Tag Filter", "medium", "python"),  # Valid (case normalized)
    ]
    attempt_2 = [
        _task_dict("Pydantic Model Serializer", "medium", "Python"),
        _task_dict("Pytest Fixture Factory", "medium", "Python"),
    ]
    monkeypatch.setattr(
        generator_mod,
        "_call_llm",
        MagicMock(side_effect=[json.dumps(attempt_1), json.dumps(attempt_2)]),
    )

    tasks = generate_tasks(_sample_analysis(), n=3)
    assert len(tasks) == 3
    assert tasks[0].title == "FastAPI Route Tag Filter"
    assert tasks[0].language == "Python"
    assert all(t.language in ("Python", "TypeScript") for t in tasks)


def test_task_categorization_and_extended_types(monkeypatch) -> None:
    slots_7 = assign_task_types(7)
    for expected in EXTENDED_TASK_TYPES:
        assert expected in slots_7

    monkeypatch.setenv("LLM_API_KEY", "test-key")
    payload = [
        _task_dict(
            "Unit Test Suite for Router",
            "easy",
            "Python",
            problem_statement="Write pytest unit test coverage with fixtures and boundary mocks for router.",
            requirements=[
                "Add pytest unit test cases covering 404 and 422 router responses.",
                "Use mock fixtures to isolate handler tests.",
            ],
            acceptance_criteria=[
                "Pytest suite achieves full branch coverage of router error paths.",
                "Mock fixtures isolate router tests without external HTTP calls.",
            ],
            category="feature",  # Misclassified -> should calibrate to testing
        ),
        _task_dict(
            "XSS Input Sanitization Filter",
            "medium",
            "TypeScript",
            problem_statement="Prevent XSS injection by escaping unsafe HTML in sanitized payload strings.",
            requirements=[
                "Implement security sanitization and allowlist escaping for user inputs.",
                "Reject script tags and dangerous prototype pollution keys.",
            ],
            acceptance_criteria=[
                "Escapes script tags and event attributes in untrusted strings.",
                "Strips __proto__ keys during payload sanitization.",
            ],
            category="feature",  # Misclassified -> should calibrate to security
        ),
    ]
    monkeypatch.setattr(generator_mod, "_call_llm", MagicMock(return_value=json.dumps(payload)))

    tasks = generate_tasks(_sample_analysis(), n=2)
    assert tasks[0].category == "testing"
    assert tasks[1].category == "security"


def test_vague_acceptance_criteria_and_boilerplate_objectives_rejected(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setattr(generator_mod.time, "sleep", MagicMock())

    attempt_1 = [
        _task_dict(
            "Vague Criteria Task",
            "medium",
            "Python",
            acceptance_criteria=["The functionality works correctly.", "Code is clean."],
        ),
        _task_dict(
            "Generic Objective Task",
            "medium",
            "Python",
            learning_objectives=["Understand and implement the relevant concept."],
        ),
    ]
    attempt_2 = [
        _task_dict("Valid Concrete Task", "medium", "Python"),
    ]
    mock_call = MagicMock(
        side_effect=[json.dumps(attempt_1), json.dumps(attempt_2)]
    )
    monkeypatch.setattr(generator_mod, "_call_llm", mock_call)

    tasks = generate_tasks(_sample_analysis(), n=1)
    assert mock_call.call_count == 2
    assert len(tasks) == 1
    assert tasks[0].title == "Valid Concrete Task"


def test_experience_level_wired_through_api_and_orchestrator(monkeypatch) -> None:
    captured_levels: list[str] = []
    original_generate = generator_mod.generate_tasks

    def spy_generate(analysis: RepoAnalysis, n: int = 3, *, experience_level: str = "intermediate"):
        captured_levels.append(experience_level)
        return original_generate(analysis, n, experience_level=experience_level)

    monkeypatch.setattr("backend.main.generate_tasks", spy_generate)
    monkeypatch.setattr("backend.orchestrator.pipeline.generate_tasks", spy_generate)
    monkeypatch.setenv("PIPELINE_STAGE_DELAY_SEC", "0")

    with TestClient(app) as client:
        res = client.post(
            "/tasks",
            json={
                "analysis": _sample_analysis().model_dump(),
                "n": 2,
                "experience_level": "beginner",
            },
        )
        assert res.status_code == 200
        tasks = res.json()
        assert len(tasks) == 2
        assert all(t["difficulty"] == "easy" for t in tasks)

    orch = PipelineOrchestrator()
    run = orch.create_run("https://github.com/tiangolo/fastapi", experience_level="advanced")
    completed = asyncio.run(
        orch.execute_run(run.run_id, num_tasks=2, stage_delay_sec=0.0, experience_level="advanced")
    )
    assert completed.status == "done"
    assert completed.experience_level == "advanced"
    assert all(t.difficulty in ("medium", "hard") for t in completed.tasks)
    assert captured_levels == ["beginner", "advanced"]
