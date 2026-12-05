"""Insights API. Uses the same open API routing pattern as existing endpoints."""
import asyncio
import uuid
from fastapi import APIRouter, BackgroundTasks, HTTPException
from . import architecture, debt, explainer, health, pr_review, quality, roadmap, security, skills, timeline
from .models import DifficultyRequest, ExplainRequest, InsightEnvelope, InsightHistory, InsightRun, PRReviewRequest, PracticeAttempt, PracticeAttemptResponse, PracticeSubmitRequest
from .source import get_repo_files
from .store import load, save, save_task_difficulty, update_latest_feature
from .difficulty import score_task
from .pr_review import review as review_change
from backend.modules.validation.validator import validate
from backend.shared.schemas import Solution, TestSuite
from pydantic import ValidationError

router = APIRouter(prefix="/insights", tags=["insights"])
FEATURES = {"quality": quality, "debt": debt, "security": security, "roadmap": roadmap, "explainer": explainer, "pr_review": pr_review, "skills": skills, "health": health, "timeline": timeline, "architecture": architecture}

def _repo(owner: str, repo: str) -> str:
    if not owner or not repo or any(x in owner + repo for x in ("/", "\\", "..")):
        raise HTTPException(400, "Invalid repository owner or name")
    return f"https://github.com/{owner}/{repo}"

def _run(repo_url: str, run_id: str) -> None:
    run = InsightRun(repo_url=repo_url, run_id=run_id, features={})
    try:
        commit, files = get_repo_files(repo_url)
        run.commit = commit
        for name, module in FEATURES.items():
            try:
                if name == "roadmap":
                    readme = next((value for path, value in files.items() if path.lower().endswith("readme.md")), "")
                    run.features[name] = module.generate(readme, *(run.features.get(key, InsightEnvelope(status="unavailable")).data or {} for key in ("quality", "debt", "security")))
                else:
                    run.features[name] = module.analyze(repo_url, files)
            except Exception as exc: run.features[name] = InsightEnvelope(status="failed", error=f"Analysis failed: {exc}")
        run.status = "partial" if any(x.status != "ok" for x in run.features.values()) else "ok"
    except Exception as exc:
        for name in FEATURES: run.features[name] = InsightEnvelope(status="unavailable", error=str(exc))
        run.status = "unavailable"
    save(run)

@router.get("/{owner}/{repo}", response_model=InsightHistory)
async def get_insights(owner: str, repo: str):
    return load(_repo(owner, repo))

@router.post("/pr-review", response_model=InsightEnvelope)
async def review_github_change(payload: PRReviewRequest):
    return await asyncio.to_thread(review_change, payload.url)

@router.get("/practice/{user_id}/profile", response_model=InsightEnvelope)
async def get_practice_profile(user_id: str):
    if not user_id.strip(): raise HTTPException(400, "A logged-in user id is required")
    return await asyncio.to_thread(skills.build_profile, user_id)

@router.post("/practice/{user_id}/submit", response_model=PracticeAttemptResponse)
async def submit_practice_solution(user_id: str, payload: PracticeSubmitRequest):
    if payload.user_id != user_id: raise HTTPException(403, "Submission must match the active user")
    if payload.task_type not in skills.TASK_TYPES: raise HTTPException(422, f"task_type must be one of: {', '.join(sorted(skills.TASK_TYPES))}")
    if payload.difficulty_level not in {"Beginner", "Intermediate", "Advanced", "Expert", "easy", "medium", "hard"}: raise HTTPException(422, "Unsupported difficulty level")
    import os
    if os.getenv("CODELENZ_USE_MOCK_VALIDATION", "").strip().lower() == "true": raise HTTPException(503, "Practice requires real sandbox validation; mock validation is enabled.")
    try:
        solution = Solution.model_validate(payload.solution)
        tests = TestSuite.model_validate(payload.tests)
    except ValidationError as exc: raise HTTPException(422, "Invalid solution or generated tests payload.") from exc
    if solution.task_id != payload.task_id or tests.task_id != payload.task_id: raise HTTPException(422, "Solution and generated tests must match the submitted task id")
    try: result = await asyncio.to_thread(validate, solution, tests)
    except Exception as exc: raise HTTPException(500, f"Sandbox validation failed: {type(exc).__name__}") from exc
    attempt = PracticeAttempt(attempt_id=uuid.uuid4().hex[:16], task_id=payload.task_id, task_type=payload.task_type, difficulty_level=payload.difficulty_level, language=solution.language, passed=result.passed, tests_passed=result.tests_passed, tests_total=result.tests_total, time_taken_seconds=payload.elapsed_seconds, attempts=1)
    attempt = skills.save_attempt(user_id, attempt)
    return PracticeAttemptResponse(result=result, attempt=attempt)

@router.post("/{owner}/{repo}/run", response_model=InsightRun, status_code=202)
async def run_insights(owner: str, repo: str, background: BackgroundTasks):
    repo_url = _repo(owner, repo)
    initial = InsightRun(repo_url=repo_url, run_id=uuid.uuid4().hex[:12], features={name: InsightEnvelope(status="pending") for name in FEATURES})
    # FastAPI background execution is non-blocking; status is immediately returned.
    save(initial)
    background.add_task(_run, repo_url, initial.run_id)
    return initial

@router.get("/{owner}/{repo}/{feature}", response_model=InsightEnvelope)
async def get_feature(owner: str, repo: str, feature: str):
    if feature not in FEATURES: raise HTTPException(404, "Insight feature not found")
    history = load(_repo(owner, repo))
    if not history.latest: return InsightEnvelope(status="unavailable", error="No insight run is stored for this repository.")
    return history.latest.features.get(feature, InsightEnvelope(status="unavailable", error="Feature result is not available."))

@router.post("/{owner}/{repo}/difficulty", response_model=InsightEnvelope)
async def calculate_difficulty(owner: str, repo: str, payload: DifficultyRequest):
    repo_url = _repo(owner, repo)
    try:
        _, files = get_repo_files(repo_url)
    except Exception as exc:
        return InsightEnvelope(status="unavailable", error=str(exc))
    history = load(repo_url)
    quality_result = history.latest.features.get("quality") if history.latest else None
    quality_data = quality_result.data if quality_result and isinstance(quality_result.data, dict) else {}
    levels = {task.task_id: score_task(task, files, quality_data) for task in payload.tasks[:100]}
    envelope = InsightEnvelope(status="ok", data={"tasks": levels})
    save_task_difficulty(repo_url, envelope)
    return envelope

@router.get("/{owner}/{repo}/files")
async def get_repo_file_paths(owner: str, repo: str):
    try:
        commit, files = get_repo_files(_repo(owner, repo))
        return {"commit": commit, "files": sorted(files)}
    except Exception as exc:
        return {"commit": None, "files": [], "status": "unavailable", "error": str(exc)}

@router.post("/{owner}/{repo}/explain", response_model=InsightEnvelope)
async def explain_source(owner: str, repo: str, payload: ExplainRequest):
    repo_url = _repo(owner, repo)
    if payload.path and (payload.path.startswith(("/", "\\")) or ".." in payload.path.split("/")):
        raise HTTPException(400, "Repository path must be relative")
    try:
        _, files = get_repo_files(repo_url)
    except Exception as exc:
        return InsightEnvelope(status="unavailable", error=str(exc))
    history = load(repo_url)
    cache = {}
    if history.latest:
        stored = history.latest.features.get("explainer")
        if stored and isinstance(stored.data, dict): cache = stored.data.get("cache", {})
    target = "overview" if payload.overview else (payload.path or "")
    cache_target = target if payload.overview or not payload.symbol else f"{target}#{payload.symbol}"
    content = (payload.repository_summary or "Repository summary unavailable") if payload.overview else files.get(target, "")
    import hashlib
    cache_key = hashlib.sha256((cache_target + content).encode()).hexdigest()
    if cache_key in cache:
        return InsightEnvelope(status="ok", data=cache[cache_key])
    result = explainer.explain(repo_url, payload.path, files, payload.overview, payload.repository_summary, payload.symbol)
    if history.latest and isinstance(result.data, dict):
        cache[cache_key] = result.data
        update_latest_feature(repo_url, "explainer", InsightEnvelope(status=result.status, data={"cache": cache}, error=result.error))
    return result

@router.post("/{owner}/{repo}/roadmap/generate", response_model=InsightEnvelope)
async def generate_roadmap(owner: str, repo: str):
    repo_url = _repo(owner, repo)
    history = load(repo_url)
    if not history.latest:
        return InsightEnvelope(status="unavailable", error="Run repository insights before generating a roadmap.")
    values = [history.latest.features.get(name) for name in ("quality", "debt", "security")]
    data = [x.data if x and isinstance(x.data, dict) else {} for x in values]
    try:
        _, files = get_repo_files(repo_url)
        summary = next((v for p, v in files.items() if p.lower().endswith("readme.md")), "")
        result = roadmap.generate(summary, *data)
        update_latest_feature(repo_url, "roadmap", result)
        return result
    except Exception as exc:
        return InsightEnvelope(status="unavailable", error=f"Roadmap generation unavailable: {exc}")
