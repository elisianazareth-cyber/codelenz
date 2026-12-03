"""Utilities to load mock JSON payloads from backend/shared/mocks/."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

MOCKS_DIR = Path(__file__).resolve().parent


def load_mock_json(filename: str) -> Any:
    """Load and parse a JSON fixture from the mocks directory."""
    target = MOCKS_DIR / filename
    with target.open("r", encoding="utf-8") as fh:
        return json.load(fh)
