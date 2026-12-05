from datetime import datetime, timezone
from typing import Any, Literal
from pydantic import BaseModel, Field

InsightStatus = Literal["ok", "partial", "unavailable", "failed", "pending", "running"]

class InsightEnvelope(BaseModel):
    status: InsightStatus
    data: Any = None
    error: str | None = None
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class InsightRun(BaseModel):
    repo_url: str
    run_id: str
    commit: str | None = None
    status: InsightStatus = "running"
    features: dict[str, InsightEnvelope]
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class InsightHistory(BaseModel):
    latest: InsightRun | None = None
    previous: InsightRun | None = None
    task_difficulty: InsightEnvelope | None = None

class DifficultyTaskInput(BaseModel):
    task_id: str
    title: str
    problem_statement: str = ""
    requirements: list[str] = Field(default_factory=list)
    acceptance_criteria: list[str] = Field(default_factory=list)
    affected_files: list[str] = Field(default_factory=list)

class DifficultyRequest(BaseModel):
    tasks: list[DifficultyTaskInput]

class ExplainRequest(BaseModel):
    path: str | None = None
    symbol: str | None = None
    overview: bool = False
    repository_summary: str = ""

class PRReviewRequest(BaseModel):
    url: str = Field(min_length=1, max_length=500)

class PracticeSubmitRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=200)
    task_id: str = Field(min_length=1, max_length=200)
    task_type: str = Field(min_length=1, max_length=60)
    difficulty_level: str = Field(min_length=1, max_length=30)
    elapsed_seconds: float = Field(ge=0, le=86400)
    solution: Any
    tests: Any

class PracticeAttempt(BaseModel):
    attempt_id: str
    task_id: str
    task_type: str
    difficulty_level: str
    language: str
    passed: bool
    tests_passed: int
    tests_total: int
    time_taken_seconds: float
    attempts: int
    generated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class PracticeAttemptResponse(BaseModel):
    result: Any
    attempt: PracticeAttempt
