"""Small local JSON store, retaining latest and previous runs per repository."""
import hashlib
import json
import os
from pathlib import Path
from threading import Lock
from .models import InsightHistory, InsightRun

_lock = Lock()
_root = Path(os.getenv("INSIGHTS_STORE_DIR", Path(__file__).resolve().parents[2] / "data" / "insights"))

def _path(repo_url: str) -> Path:
    return _root / (hashlib.sha256(repo_url.lower().encode()).hexdigest() + ".json")

def load(repo_url: str) -> InsightHistory:
    path = _path(repo_url)
    if not path.exists(): return InsightHistory()
    try: return InsightHistory.model_validate_json(path.read_text(encoding="utf-8"))
    except (OSError, ValueError): return InsightHistory()

def save(run: InsightRun) -> InsightHistory:
    with _lock:
        history = load(run.repo_url)
        if history.latest is None or history.latest.run_id != run.run_id:
            history.previous = history.latest
        history.latest = run
        _root.mkdir(parents=True, exist_ok=True)
        _path(run.repo_url).write_text(history.model_dump_json(indent=2), encoding="utf-8")
        return history

def update_latest_feature(repo_url: str, feature: str, envelope) -> InsightHistory:
    with _lock:
        history = load(repo_url)
        if history.latest is None:
            raise ValueError("No insight run exists for this repository")
        history.latest.features[feature] = envelope
        _root.mkdir(parents=True, exist_ok=True)
        _path(repo_url).write_text(history.model_dump_json(indent=2), encoding="utf-8")
        return history

def save_task_difficulty(repo_url: str, envelope) -> InsightHistory:
    with _lock:
        history = load(repo_url)
        history.task_difficulty = envelope
        _root.mkdir(parents=True, exist_ok=True)
        _path(repo_url).write_text(history.model_dump_json(indent=2), encoding="utf-8")
        return history
