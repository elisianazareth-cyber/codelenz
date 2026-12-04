"""Feature 09: Content-addressed Task generation cache to avoid duplicate LLM calls."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Literal

from backend.shared.schemas import Solution, Task, TestSuite

CacheKind = Literal["solution", "tests"]


def compute_task_cache_key(task: Task, kind: CacheKind, model: str = "default") -> str:
    """Compute a deterministic SHA-256 key from Task specification fields."""
    payload = {
        "kind": kind,
        "model": model,
        "title": task.title,
        "problem_statement": task.problem_statement,
        "requirements": task.requirements,
        "acceptance_criteria": task.acceptance_criteria,
        "difficulty": task.difficulty,
        "language": task.language.strip().lower(),
    }
    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


class TaskGenerationCache:
    """In-memory and optional disk-backed cache for generated Solutions and TestSuites."""

    def __init__(self, cache_dir: str | Path | None = None) -> None:
        self._cache_dir = Path(cache_dir) if cache_dir is not None else None
        if self._cache_dir is not None:
            self._cache_dir.mkdir(parents=True, exist_ok=True)
        self._memory: dict[str, dict] = {}
        self.hits = 0
        self.misses = 0

    def get_solution(self, task: Task, model: str = "default") -> Solution | None:
        key = compute_task_cache_key(task, "solution", model=model)
        raw = self._read_raw(key)
        if raw is None:
            return None
        return Solution.model_validate({**raw, "task_id": task.id})

    def set_solution(self, task: Task, solution: Solution, model: str = "default") -> str:
        key = compute_task_cache_key(task, "solution", model=model)
        self._write_raw(key, solution.model_dump())
        return key

    def get_tests(self, task: Task, model: str = "default") -> TestSuite | None:
        key = compute_task_cache_key(task, "tests", model=model)
        raw = self._read_raw(key)
        if raw is None:
            return None
        return TestSuite.model_validate({**raw, "task_id": task.id})

    def set_tests(self, task: Task, suite: TestSuite, model: str = "default") -> str:
        key = compute_task_cache_key(task, "tests", model=model)
        self._write_raw(key, suite.model_dump())
        return key

    def invalidate(self, key: str) -> bool:
        removed = key in self._memory
        self._memory.pop(key, None)
        if self._cache_dir is not None:
            target = self._cache_dir / f"{key}.json"
            if target.exists():
                target.unlink()
                removed = True
        return removed

    def stats(self) -> dict[str, int]:
        return {"entries": len(self._memory), "hits": self.hits, "misses": self.misses}

    def _read_raw(self, key: str) -> dict | None:
        if key in self._memory:
            self.hits += 1
            return self._memory[key]
        if self._cache_dir is not None:
            target = self._cache_dir / f"{key}.json"
            if target.exists():
                data = json.loads(target.read_text(encoding="utf-8"))
                self._memory[key] = data
                self.hits += 1
                return data
        self.misses += 1
        return None

    def _write_raw(self, key: str, data: dict) -> None:
        self._memory[key] = data
        if self._cache_dir is not None:
            target = self._cache_dir / f"{key}.json"
            target.write_text(json.dumps(data, indent=2), encoding="utf-8")

