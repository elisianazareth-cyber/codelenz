"""Pytest configuration and shared fixtures for backend tests."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _disable_live_llm_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    """Default LLM_API_KEY to empty so tests use mock fallback unless overridden."""
    monkeypatch.setenv("LLM_API_KEY", "")
