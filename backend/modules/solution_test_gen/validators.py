"""Validation helpers and language-to-framework mapping for Module 3."""

from __future__ import annotations

import re
from pathlib import PurePosixPath
from typing import Any

from backend.shared.schemas import CodeFile

LANGUAGE_FRAMEWORK_MAP: dict[str, str] = {
    "python": "pytest",
    "py": "pytest",
    "javascript": "jest",
    "js": "jest",
    "jsx": "jest",
    "node": "jest",
    "nodejs": "jest",
    "typescript": "jest",
    "ts": "jest",
    "tsx": "jest",
    "java": "junit",
}

_WINDOWS_DRIVE_RE = re.compile(r"^[A-Za-z]:")
_MARKDOWN_FENCE_LINE_RE = re.compile(r"^\s*```")


def select_test_framework(language: str) -> str:
    """Pick the test framework for a language: pytest, jest, or junit."""
    normalized = language.strip().lower()
    if normalized not in LANGUAGE_FRAMEWORK_MAP:
        raise ValueError(
            f"Unsupported language '{language}' for test framework selection. "
            "Supported: Python (pytest), JavaScript/TypeScript (jest), Java (junit)."
        )
    return LANGUAGE_FRAMEWORK_MAP[normalized]


def validate_relative_path(raw_path: str) -> str:
    """Ensure a generated file path is a clean relative path without traversal."""
    if not isinstance(raw_path, str):
        raise ValueError("File path must be a string.")
    cleaned = raw_path.strip().replace("\\", "/")
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]

    if not cleaned:
        raise ValueError("File path must not be empty.")
    if cleaned.startswith("/") or _WINDOWS_DRIVE_RE.match(cleaned):
        raise ValueError(f"File path must be relative, got '{raw_path}'.")

    posix = PurePosixPath(cleaned)
    if any(part == ".." for part in posix.parts):
        raise ValueError(f"File path must not contain '..' traversal: '{raw_path}'.")

    normalized = str(posix)
    if normalized in {"", "."}:
        raise ValueError(f"Invalid relative file path: '{raw_path}'.")
    return normalized


def validate_no_markdown_fences(content: str) -> str:
    """Reject empty file contents or markdown code fences (```)."""
    if not isinstance(content, str) or not content.strip():
        raise ValueError("File content must be a non-empty string.")
    for line in content.splitlines():
        if _MARKDOWN_FENCE_LINE_RE.match(line):
            raise ValueError("File content must not contain markdown code fences (```).")
    return content


def validate_code_files(raw_files: Any) -> list[CodeFile]:
    """Validate a raw list of file dicts/CodeFiles into clean CodeFile models."""
    if not isinstance(raw_files, list) or not raw_files:
        raise ValueError("'files' must be a non-empty list of file objects.")

    validated: list[CodeFile] = []
    for item in raw_files:
        code_file = CodeFile.model_validate(item)
        clean_path = validate_relative_path(code_file.path)
        clean_content = validate_no_markdown_fences(code_file.content)
        validated.append(CodeFile(path=clean_path, content=clean_content))
    return validated

