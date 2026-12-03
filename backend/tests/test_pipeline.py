"""End-to-end tests for the CodeLenz mock pipeline and FastAPI endpoints."""

from __future__ import annotations

import asyncio
import inspect
import time

from fastapi.testclient import TestClient

from backend.main import app
from backend.modules.repo_analyzer import analyze_repo
from backend.modules.solution_test_gen import generate_solution, generate_tests
from backend.modules.task_generator import generate_tasks
from backend.modules.validation import build_report, run_in_sandbox, validate
from backend.orchestrator.pipeline import PipelineOrchestrator
from backend.shared.schemas import Report


def test_module_functions_end_to_end() -> None:
    """Verify every module contract runs end-to-end using mock fixtures."""
    repo_url = "https://github.com/tiangolo/fastapi"
    analysis = analyze_repo(repo_url)
    assert analysis.repo_url == repo_url
    assert len(analysis.languages) > 0
    assert len(analysis.frameworks) > 0

    tasks = generate_tasks(analysis, n=3)
    assert len(tasks) == 3
    assert all(task.acceptance_criteria for task in tasks)

    solutions = [generate_solution(task) for task in tasks]
    test_suites = [generate_tests(task) for task in tasks]
    assert len(solutions) == len(tasks)
    assert len(test_suites) == len(tasks)

    results = [validate(sol, suite) for sol, suite in zip(solutions, test_suites)]
    assert len(results) == 3

    report = build_report(results)
    assert isinstance(report, Report)
    assert 0.0 <= report.reliability_score <= 100.0
    assert 0.0 <= report.diversity_score <= 100.0
    assert len(report.per_task_results) == 3


def test_generate_tests_is_independent_of_solution() -> None:
    """Ensure generate_tests accepts only Task (never Solution)."""
    params = list(inspect.signature(generate_tests).parameters.keys())
    assert params == ["task"]


def test_sandbox_placeholder_runs_safely() -> None:
    """Verify sandbox placeholder stages files and returns structured output."""
    tasks = generate_tasks(analyze_repo("https://github.com/example/repo"), n=1)
    sol = generate_solution(tasks[0])
    suite = generate_tests(tasks[0])
    out = run_in_sandbox(sol.files, suite.files, timeout_seconds=5)
    assert out.exit_code == 0
    assert out.timed_out is False
    assert out.runtime_ms >= 1


def test_async_orchestrator_completes_all_stages() -> None:
    """Verify the 5-stage async orchestrator transitions every stage to done."""
    orch = PipelineOrchestrator()
    run = orch.create_run("https://github.com/pallets/flask")
    completed = asyncio.run(orch.execute_run(run.run_id, num_tasks=3, stage_delay_sec=0.0))

    assert completed.status == "done"
    assert len(completed.stages) == 5
    assert all(stage.status == "done" for stage in completed.stages)
    assert completed.analysis is not None
    assert len(completed.tasks) == 3
    assert len(completed.solutions) == 3
    assert len(completed.test_suites) == 3
    assert len(completed.validation_results) == 3
    assert completed.report is not None


def test_fastapi_endpoints_and_async_pipeline(monkeypatch) -> None:
    """Verify all FastAPI endpoints return valid contracts."""
    monkeypatch.setenv("PIPELINE_STAGE_DELAY_SEC", "0")
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        analysis_res = client.post("/analyze", json={"repo_url": "https://github.com/tiangolo/fastapi"})
        assert analysis_res.status_code == 200
        analysis = analysis_res.json()

        tasks_res = client.post("/tasks", json={"analysis": analysis, "n": 2})
        assert tasks_res.status_code == 200
        tasks = tasks_res.json()
        assert len(tasks) == 2

        sol_res = client.post("/solutions", json={"task": tasks[0]})
        assert sol_res.status_code == 200
        solution = sol_res.json()

        tests_res = client.post("/tests", json={"task": tasks[0]})
        assert tests_res.status_code == 200
        test_suite = tests_res.json()

        val_res = client.post("/validate", json={"solution": solution, "tests": test_suite})
        assert val_res.status_code == 200
        assert val_res.json()["task_id"] == tasks[0]["id"]

        report_res = client.get("/report")
        assert report_res.status_code == 200
        assert "reliability_score" in report_res.json()

        run_res = client.post(
            "/run-pipeline",
            json={"repo_url": "https://github.com/tiangolo/fastapi", "num_tasks": 3},
        )
        assert run_res.status_code == 200
        run_id = run_res.json()["run_id"]

        # Poll until async background execution finishes.
        final_payload = None
        for _ in range(50):
            poll = client.get(f"/pipeline/{run_id}")
            assert poll.status_code == 200
            final_payload = poll.json()
            if final_payload["status"] in ("done", "failed"):
                break
            time.sleep(0.05)

        assert final_payload is not None
        assert final_payload["status"] == "done"
        assert len(final_payload["stages"]) == 5
        assert final_payload["report"] is not None
