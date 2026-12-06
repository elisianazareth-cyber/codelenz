"""FastAPI entry point for the CodeLenz backend."""

from __future__ import annotations

import os
from typing import Union

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from backend.modules.repo_analyzer import analyze_repo
from backend.modules.solution_test_gen import generate_solution, generate_tests
from backend.modules.task_generator import generate_tasks
from backend.modules.validation import build_report, validate
from backend.orchestrator.pipeline import orchestrator
from backend.modules.insights.router import router as insights_router
from backend.shared.schemas import (
    AnalyzeRequest,
    GenerateTasksRequest,
    PipelineRunRequest,
    PipelineRunStatus,
    RepoAnalysis,
    Report,
    Solution,
    SolutionRequest,
    Task,
    TestSuite,
    TestsRequest,
    ValidateRequest,
    ValidationResult,
)

app = FastAPI(
    title="CodeLenz API",
    description="Repository analysis, benchmark task generation, independent test synthesis, and sandbox validation.",
    version="0.1.0",
)
app.include_router(insights_router)

cors_origins = os.getenv(
    "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in cors_origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "codelenz-backend"}


@app.post("/analyze", response_model=RepoAnalysis)
async def api_analyze_repo(payload: AnalyzeRequest) -> RepoAnalysis:
    """Stage 1: Analyze a GitHub repository's languages, frameworks, and purpose."""
    return analyze_repo(payload.repo_url)


@app.post("/tasks", response_model=list[Task])
async def api_generate_tasks(
    payload: Union[GenerateTasksRequest, RepoAnalysis],
) -> list[Task]:
    """Stage 2: Generate coding tasks from a RepoAnalysis."""
    if isinstance(payload, GenerateTasksRequest):
        return generate_tasks(
            payload.analysis,
            payload.n,
            experience_level=payload.experience_level,
        )
    return generate_tasks(payload, n=3)


@app.post("/solutions", response_model=Solution)
async def api_generate_solution(
    payload: Union[SolutionRequest, Task],
) -> Solution:
    """Stage 3: Generate a reference solution for a Task."""
    task = payload.task if isinstance(payload, SolutionRequest) else payload
    return generate_solution(task)


@app.post("/tests", response_model=TestSuite)
async def api_generate_tests(
    payload: Union[TestsRequest, Task],
) -> TestSuite:
    """Stage 4: Independently generate a TestSuite from Task acceptance criteria."""
    task = payload.task if isinstance(payload, TestsRequest) else payload
    return generate_tests(task)


@app.post("/validate", response_model=ValidationResult)
async def api_validate(payload: ValidateRequest) -> ValidationResult:
    """Stage 5: Validate a Solution against an independent TestSuite."""
    result = validate(payload.solution, payload.tests)
    orchestrator.set_latest_report(build_report([result]))
    return result


@app.get("/report", response_model=Report)
async def api_get_report(run_id: str | None = None) -> Report:
    """Return the final Report for a pipeline run or the latest run."""
    if run_id is not None:
        run = orchestrator.get_run(run_id)
        if run is None:
            raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")
        if run.report is None:
            raise HTTPException(
                status_code=409, detail=f"Report for run '{run_id}' is not ready yet"
            )
        return run.report
    return orchestrator.get_latest_report()


@app.post("/run-pipeline", response_model=PipelineRunStatus)
async def api_run_pipeline(payload: PipelineRunRequest) -> PipelineRunStatus:
    """Start the full 5-stage CodeLenz pipeline asynchronously."""
    return await orchestrator.start_pipeline(
        repo_url=payload.repo_url,
        num_tasks=payload.num_tasks,
        experience_level=payload.experience_level,
    )


@app.get("/pipeline/latest", response_model=PipelineRunStatus)
async def api_get_latest_pipeline() -> PipelineRunStatus:
    """Return status and outputs for the most recent pipeline run."""
    run = orchestrator.get_latest_run()
    if run is None:
        raise HTTPException(status_code=404, detail="No pipeline runs found")
    return run


@app.get("/pipeline/{run_id}", response_model=PipelineRunStatus)
async def api_get_pipeline(run_id: str) -> PipelineRunStatus:
    """Poll live status and outputs for a specific pipeline run."""
    run = orchestrator.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")
    return run
