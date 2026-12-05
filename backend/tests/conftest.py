"""Pytest configuration and shared fixtures for backend tests."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import dotenv
import pytest

_REAL_LOAD_DOTENV = dotenv.load_dotenv


@pytest.fixture(autouse=True)
def _disable_live_llm_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    """Default LLM_API_KEY to empty and block loading the repo .env unless explicit."""
    monkeypatch.setenv("LLM_API_KEY", "")

    def _safe_load_dotenv(
        dotenv_path: str | Path | None = None,
        *args: Any,
        **kwargs: Any,
    ) -> bool:
        if dotenv_path is None:
            return False
        return _REAL_LOAD_DOTENV(dotenv_path=dotenv_path, *args, **kwargs)

    monkeypatch.setattr(dotenv, "load_dotenv", _safe_load_dotenv)
    monkeypatch.setattr(dotenv, "find_dotenv", lambda *args, **kwargs: "")

    # Also patch modules that imported load_dotenv / find_dotenv by name.
    for mod_path in (
        "backend.modules.task_generator.generator",
        "backend.modules.repo_analyzer.analyzer",
        "backend.modules.solution_test_gen.llm_client",
    ):
        try:
            mod = __import__(mod_path, fromlist=["*"])
        except ImportError:
            continue
        if hasattr(mod, "load_dotenv"):
            monkeypatch.setattr(mod, "load_dotenv", _safe_load_dotenv)
        if hasattr(mod, "find_dotenv"):
            monkeypatch.setattr(mod, "find_dotenv", lambda *args, **kwargs: "")
