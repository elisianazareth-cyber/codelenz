"""Asynchronous 5-stage pipeline orchestrator for CodeLenz."""

from __future__ import annotations

import asyncio
import os
import uuid
from datetime import datetime, timezone
from typing import Callable, TypeVar

from backend.modules.repo_analyzer import analyze_repo
from backend.modules.solution_test_gen import generate_solution, generate_tests
from backend.modules.task_generator import generate_tasks
from backend.modules.validation import build_report, validate
from backend.shared.schemas import ExperienceLevel, PipelineRunStatus, Report, StageState

T = TypeVar("T")

STAGE_DEFINITIONS: list[tuple[str, str]] = [
    ("repo_analysis", "Repository Analysis"),
    ("task_generation", "Task Generation"),
    ("solution_generation", "Solution Generation"),
    ("test_generation", "Test Generation"),
    ("validation", "Validation & Report"),
]


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _default_stage_delay() -> float:
    raw = os.getenv("PIPELINE_STAGE_DELAY_SEC", "0.35")
    try:
        return max(0.0, float(raw))
    except ValueError:
        return 0.35


class PipelineOrchestrator:
    """Coordinates the 5-stage CodeLenz pipeline asynchronously with live status."""

    def __init__(self) -> None:
        self._runs: dict[str, PipelineRunStatus] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._latest_run_id: str | None = None
        self._latest_report: Report | None = None

    def create_run(
        self,
        repo_url: str,
        experience_level: ExperienceLevel = "intermediate",
    ) -> PipelineRunStatus:
        """Initialize a new pipeline run with all 5 stages set to pending."""
        run_id = uuid.uuid4().hex[:12]
        stages = [
            StageState(name=name, label=label, status="pending")
            for name, label in STAGE_DEFINITIONS
        ]
        run = PipelineRunStatus(
            run_id=run_id,
            repo_url=repo_url,
            experience_level=experience_level,
            status="pending",
            stages=stages,
        )
        self._runs[run_id] = run
        self._latest_run_id = run_id
        return run

    async def start_pipeline(
        self,
        repo_url: str,
        num_tasks: int = 3,
        stage_delay_sec: float | None = None,
        experience_level: ExperienceLevel = "intermediate",
    ) -> PipelineRunStatus:
        """Spawn the pipeline asynchronously and return the initial run status."""
        run = self.create_run(repo_url, experience_level=experience_level)
        delay = _default_stage_delay() if stage_delay_sec is None else stage_delay_sec
        bg_task = asyncio.create_task(
            self.execute_run(
                run.run_id,
                num_tasks=num_tasks,
                stage_delay_sec=delay,
                experience_level=experience_level,
            )
        )
        self._tasks[run.run_id] = bg_task
        return run.model_copy(deep=True)

    async def execute_run(
        self,
        run_id: str,
        num_tasks: int = 3,
        stage_delay_sec: float = 0.0,
        experience_level: ExperienceLevel | None = None,
    ) -> PipelineRunStatus:
        """Execute all 5 pipeline stages sequentially inside async worker threads."""
        run = self._runs[run_id]
        run.status = "running"
        level: ExperienceLevel = experience_level or run.experience_level

        async def run_stage(index: int, fn: Callable[[], T]) -> T:
            stage = run.stages[index]
            stage.status = "running"
            stage.started_at = _utc_now()
            try:
                if stage_delay_sec > 0:
                    await asyncio.sleep(stage_delay_sec)
                result = await asyncio.to_thread(fn)
                stage.status = "done"
                stage.finished_at = _utc_now()
                return result
            except Exception as exc:  # pragma: no cover - defensive failure tracking
                stage.status = "failed"
                stage.finished_at = _utc_now()
                stage.error = str(exc)
                run.status = "failed"
                raise

        try:
            # Stage 1: Repository Analysis
            analysis = await run_stage(0, lambda: analyze_repo(run.repo_url))
            run.analysis = analysis

            # Stage 2: Task Generation
            tasks = await run_stage(
                1,
                lambda: generate_tasks(
                    analysis, num_tasks, experience_level=level
                ),
            )
            run.tasks = tasks

            # Stage 3: Solution Generation
            solutions = await run_stage(
                2, lambda: [generate_solution(task) for task in tasks]
            )
            run.solutions = solutions

            # Stage 4: Independent Test Generation (uses only `task`, not `solution`)
            test_suites = await run_stage(
                3, lambda: [generate_tests(task) for task in tasks]
            )
            run.test_suites = test_suites

            # Stage 5: Validation & Final Report
            def _validate_and_report():
                results = [
                    validate(sol, suite) for sol, suite in zip(solutions, test_suites)
                ]
                report = build_report(results)
                return results, report

            validation_results, report = await run_stage(4, _validate_and_report)
            run.validation_results = validation_results
            run.report = report
            run.status = "done"
            self._latest_report = report
        except Exception:
            if run.status != "failed":
                run.status = "failed"
        return run.model_copy(deep=True)

    def get_run(self, run_id: str) -> PipelineRunStatus | None:
        """Return a snapshot of the requested pipeline run, if it exists."""
        run = self._runs.get(run_id)
        return run.model_copy(deep=True) if run else None

    def get_latest_run(self) -> PipelineRunStatus | None:
        """Return the most recently created pipeline run, if any."""
        if self._latest_run_id is None:
            return None
        return self.get_run(self._latest_run_id)

    def get_latest_report(self) -> Report:
        """Return the latest completed report, or a default mock report."""
        if self._latest_report is not None:
            return self._latest_report
        return build_report([])

    def set_latest_report(self, report: Report) -> None:
        """Persist the latest report when /validate or /report builds one."""
        self._latest_report = report


orchestrator = PipelineOrchestrator()
