"""User-scoped attempt storage and skill aggregates based only on submissions."""
import hashlib, json, os, threading
from pathlib import Path
from dotenv import load_dotenv
from backend.modules.task_generator.llm_client import _call_llm, get_llm_timeout
from .models import InsightEnvelope, PracticeAttempt

TASK_TYPES = {"feature", "bug fix", "refactor", "tests", "performance"}
LEVEL_RANK = {"Beginner": 1, "Intermediate": 2, "Advanced": 3, "Expert": 4, "easy": 1, "medium": 2, "hard": 3}
_lock = threading.Lock()
_root = Path(os.getenv("INSIGHTS_STORE_DIR", Path(__file__).resolve().parents[2] / "data" / "insights")) / "practice"

def _path(user_id: str) -> Path:
    return _root / (hashlib.sha256(user_id.encode()).hexdigest() + ".json")

def load_attempts(user_id: str) -> list[PracticeAttempt]:
    try: return [PracticeAttempt.model_validate(x) for x in json.loads(_path(user_id).read_text(encoding="utf-8"))]
    except (OSError, ValueError, TypeError): return []

def save_attempt(user_id: str, attempt: PracticeAttempt) -> PracticeAttempt:
    with _lock:
        previous = load_attempts(user_id)
        attempt.attempts = 1 + sum(x.task_id == attempt.task_id for x in previous)
        previous.append(attempt)
        _root.mkdir(parents=True, exist_ok=True)
        _path(user_id).write_text(json.dumps([x.model_dump(mode="json") for x in previous], indent=2), encoding="utf-8")
    return attempt

def build_profile(user_id: str) -> InsightEnvelope:
    load_dotenv()
    attempts = load_attempts(user_id)
    if not attempts:
        return InsightEnvelope(status="ok", data={"has_attempts": False, "attempts": [], "per_task_type": {}, "per_language": {}, "difficulty_ceiling": None, "strengths": [], "weak_areas": [], "summary": "", "summary_source": None})
    def grouped(key):
        groups = {}
        for item in attempts: groups.setdefault(getattr(item, key), []).append(item)
        return {name: {"score": round(100 * sum(x.passed for x in values) / len(values)), "attempts": len(values), "passed": sum(x.passed for x in values)} for name, values in sorted(groups.items())}
    by_type, by_language = grouped("task_type"), grouped("language")
    ceiling = max((x.difficulty_level for x in attempts if x.passed), key=lambda level: LEVEL_RANK.get(level, 0), default=None)
    strengths = [k for k, v in by_type.items() if v["score"] >= 80 and v["attempts"] >= 2]
    weak_areas = [k for k, v in by_type.items() if v["score"] < 50 and v["attempts"] >= 2]
    data = {"has_attempts": True, "attempts": [x.model_dump(mode="json") for x in attempts], "per_task_type": by_type, "per_language": by_language, "difficulty_ceiling": ceiling, "strengths": strengths, "weak_areas": weak_areas}
    pass_count = sum(x.passed for x in attempts)
    fallback = f"From {len(attempts)} of your own submissions, {pass_count} passed. Passed difficulty ceiling: {ceiling or 'not established'}."
    try:
        prompt_data = {k: v for k, v in data.items() if k != "attempts"}
        data.update({"summary": _call_llm("Write a short developer skill summary using only these practice aggregates. Do not infer beyond the counts.\n" + json.dumps(prompt_data), get_llm_timeout()), "summary_source": "llm"})
        return InsightEnvelope(status="ok", data=data)
    except Exception as exc:
        data.update({"summary": fallback, "summary_source": "mock"})
        return InsightEnvelope(status="partial", data=data, error=f"AI summary unavailable; showing your recorded submission summary ({type(exc).__name__}).")

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    return InsightEnvelope(status="partial", data={"files_available": len(files)}, error="Skill profiles are built from user practice submissions.")
