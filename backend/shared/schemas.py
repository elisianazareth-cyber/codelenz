"""Common Pydantic data contracts shared across all CodeLenz modules.

NOTE FOR TEAMMATES: Do NOT modify these contracts without notifying the team
and updating frontend/src/types/api.ts + backend/shared/mocks/.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class LanguageStat(BaseModel):
    """Language breakdown entry for a repository."""

    name: str = Field(..., description="Programming language name.")
    percent: float = Field(..., ge=0.0, le=100.0, description="Percentage share in the repo.")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {"name": "Python", "percent": 68.4}
        }
    )


class RepoStats(BaseModel):
    """Optional repository size and code volume metrics."""

    files: int = 0
    lines_of_code: int = 0
    folders: int = 0


class RepoActivity(BaseModel):
    """Optional repository metadata and activity snapshot."""

    default_branch: str | None = None
    stars: int = 0
    forks: int = 0
    open_issues: int = 0
    pushed_at: str | None = None


class QualityCheck(BaseModel):
    """Single repository hygiene / quality indicator."""

    name: str
    status: Literal["pass", "warn", "fail"]
    detail: str = ""


class FolderTreeNode(BaseModel):
    """Recursive directory/file node for the collapsible structure tree."""

    name: str
    path: str
    type: Literal["dir", "file"]
    children: list[FolderTreeNode] = Field(default_factory=list)


FolderTreeNode.model_rebuild()


class RepoAnalysis(BaseModel):
    """Output of Stage 1 (Repository Analyzer)."""

    repo_url: str = Field(..., description="Target GitHub repository URL.")
    languages: list[LanguageStat] = Field(default_factory=list)
    frameworks: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    structure_summary: str = Field(..., description="High-level summary of directory layout.")
    purpose_summary: str = Field(..., description="Concise description of what the repository does.")
    # Optional extended metadata added with safe defaults for backward compatibility
    stats: RepoStats | None = None
    activity: RepoActivity | None = None
    quality_checks: list[QualityCheck] = Field(default_factory=list)
    framework_categories: dict[str, list[str]] = Field(default_factory=dict)
    dependency_categories: dict[str, list[str]] = Field(default_factory=dict)
    folder_tree: list[FolderTreeNode] = Field(default_factory=list)

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "repo_url": "https://github.com/fastapi/fastapi",
                "languages": [
                    {"name": "Python", "percent": 82.5},
                    {"name": "TypeScript", "percent": 12.0},
                    {"name": "Shell", "percent": 5.5},
                ],
                "frameworks": ["FastAPI", "Pydantic", "Starlette"],
                "dependencies": ["fastapi>=0.115.0", "pydantic>=2.9.0", "uvicorn>=0.30.0"],
                "structure_summary": "Modular Python package with core routing, dependency injection, OpenAPI schema generation, and pytest suite.",
                "purpose_summary": "High-performance async Python web framework for building APIs with automatic OpenAPI documentation.",
            }
        }
    )


DifficultyLevel = Literal["easy", "medium", "hard"]
ExperienceLevel = Literal["beginner", "intermediate", "advanced"]
TaskPriority = Literal["high", "medium", "low"]
TaskCategory = Literal[
    "feature",
    "bug_fix",
    "refactoring",
    "security",
    "testing",
    "documentation",
    "performance",
]


class Task(BaseModel):
    """Coding benchmark task generated from a repository analysis."""

    id: str
    title: str
    problem_statement: str
    requirements: list[str] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    difficulty: DifficultyLevel
    language: str
    priority: TaskPriority = "medium"
    estimated_time_minutes: int = Field(default=60, ge=1)
    learning_objectives: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    category: TaskCategory = "feature"

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "id": "task-001",
                "title": "Sliding Window Rate Limiter Middleware",
                "problem_statement": "Implement an in-memory sliding-window rate limiter middleware that enforces per-client request quotas.",
                "requirements": [
                    "Track timestamps per client IP in a thread-safe structure.",
                    "Support configurable max_requests and window_seconds.",
                    "Return HTTP 429 with Retry-After header when quota is exceeded.",
                ],
                "acceptance_criteria": [
                    "Allows up to max_requests within window_seconds.",
                    "Rejects request max_requests + 1 with status 429.",
                    "Resets quota cleanly after window_seconds elapses.",
                ],
                "difficulty": "medium",
                "language": "Python",
            }
        }
    )


class CodeFile(BaseModel):
    """Source or test file path + content pair."""

    path: str
    content: str

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "path": "src/rate_limiter.py",
                "content": "def allow_request(client_id: str) -> bool:\n    return True\n",
            }
        }
    )


class Solution(BaseModel):
    """Generated implementation for a single Task."""

    task_id: str
    language: str
    files: list[CodeFile] = Field(default_factory=list)

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "task_id": "task-001",
                "language": "Python",
                "files": [
                    {
                        "path": "rate_limiter.py",
                        "content": "class SlidingWindowLimiter:\n    pass\n",
                    }
                ],
            }
        }
    )


class TestSuite(BaseModel):
    """Test suite generated independently from a Task's acceptance criteria."""

    task_id: str
    framework: str
    files: list[CodeFile] = Field(default_factory=list)

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "task_id": "task-001",
                "framework": "pytest",
                "files": [
                    {
                        "path": "test_rate_limiter.py",
                        "content": "def test_allows_within_quota():\n    assert True\n",
                    }
                ],
            }
        }
    )


class ValidationResult(BaseModel):
    """Sandbox execution result for a Solution + TestSuite pair."""

    task_id: str
    passed: bool
    tests_total: int = Field(..., ge=0)
    tests_passed: int = Field(..., ge=0)
    runtime_ms: int = Field(..., ge=0)
    errors: list[str] = Field(default_factory=list)

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "task_id": "task-001",
                "passed": True,
                "tests_total": 5,
                "tests_passed": 5,
                "runtime_ms": 142,
                "errors": [],
            }
        }
    )


class Report(BaseModel):
    """Final aggregated quality and validation report."""

    summary: str
    reliability_score: float = Field(..., ge=0.0, le=100.0, description="Reliability score (0-100).")
    diversity_score: float = Field(..., ge=0.0, le=100.0, description="Task diversity score (0-100).")
    per_task_results: list[ValidationResult] = Field(default_factory=list)

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "summary": "2 of 3 generated tasks passed all validation tests (86.7% test pass rate).",
                "reliability_score": 86.7,
                "diversity_score": 91.0,
                "per_task_results": [
                    {
                        "task_id": "task-001",
                        "passed": True,
                        "tests_total": 5,
                        "tests_passed": 5,
                        "runtime_ms": 142,
                        "errors": [],
                    }
                ],
            }
        }
    )


StageStatus = Literal["pending", "running", "done", "failed"]


class StageState(BaseModel):
    """Execution status of a single stage in the orchestrator pipeline."""

    name: str
    label: str
    status: StageStatus = "pending"
    started_at: str | None = None
    finished_at: str | None = None
    error: str | None = None


class PipelineRunStatus(BaseModel):
    """Full status and artifacts produced by an asynchronous pipeline run."""

    run_id: str
    repo_url: str
    experience_level: ExperienceLevel = "intermediate"
    status: StageStatus = "pending"
    stages: list[StageState] = Field(default_factory=list)
    analysis: RepoAnalysis | None = None
    tasks: list[Task] = Field(default_factory=list)
    solutions: list[Solution] = Field(default_factory=list)
    test_suites: list[TestSuite] = Field(default_factory=list)
    validation_results: list[ValidationResult] = Field(default_factory=list)
    report: Report | None = None


# --- FastAPI Request Payloads ---


class AnalyzeRequest(BaseModel):
    repo_url: str = Field(..., json_schema_extra={"example": "https://github.com/tiangolo/fastapi"})


class GenerateTasksRequest(BaseModel):
    analysis: RepoAnalysis
    n: int = Field(default=3, ge=1, le=20)
    experience_level: ExperienceLevel = "intermediate"


class SolutionRequest(BaseModel):
    task: Task


class TestsRequest(BaseModel):
    task: Task


class ValidateRequest(BaseModel):
    solution: Solution
    tests: TestSuite


class PipelineRunRequest(BaseModel):
    repo_url: str = Field(..., json_schema_extra={"example": "https://github.com/tiangolo/fastapi"})
    num_tasks: int = Field(default=3, ge=1, le=10)
    experience_level: ExperienceLevel = "intermediate"
