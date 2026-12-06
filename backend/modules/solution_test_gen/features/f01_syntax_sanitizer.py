"""Feature 01: Multi-language syntax checker & fence auto-sanitizer."""

from __future__ import annotations

import ast
import re
from dataclasses import dataclass

from backend.shared.schemas import CodeFile

_FENCE_LINE_RE = re.compile(r"^\s*```.*$")


@dataclass(frozen=True)
class SyntaxCheckResult:
    """Result of validating syntax for a generated CodeFile."""

    path: str
    language: str
    valid: bool
    error: str | None = None


def strip_accidental_fences(content: str) -> str:
    """Remove leading/trailing markdown code fence lines while preserving inner code."""
    lines = content.strip().splitlines()
    if lines and _FENCE_LINE_RE.match(lines[0]):
        lines = lines[1:]
    if lines and _FENCE_LINE_RE.match(lines[-1]):
        lines = lines[:-1]
    cleaned = "\n".join(ln.rstrip() for ln in lines).strip()
    return f"{cleaned}\n" if cleaned else ""


def check_syntax(code_file: CodeFile, language: str) -> SyntaxCheckResult:
    """Validate syntax of a CodeFile (AST parse for Python, brace balance for JS/TS/Java)."""
    lang = language.strip().lower()
    if lang in {"python", "py"} or code_file.path.endswith(".py"):
        try:
            ast.parse(code_file.content, filename=code_file.path)
            return SyntaxCheckResult(path=code_file.path, language="python", valid=True)
        except SyntaxError as exc:
            return SyntaxCheckResult(
                path=code_file.path,
                language="python",
                valid=False,
                error=f"Line {exc.lineno}: {exc.msg}",
            )

    # Balanced delimiter check for C-like languages (JS, TS, Java).
    pairs = {"(": ")", "{": "}", "[": "]"}
    closing = {")": "(", "}": "{", "]": "["}
    stack: list[str] = []
    in_string: str | None = None
    escaped = False

    for ch in code_file.content:
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_string is not None:
            escaped = True
            continue
        if ch in {"'", '"', "`"}:
            if in_string == ch:
                in_string = None
            elif in_string is None:
                in_string = ch
            continue
        if in_string is not None:
            continue
        if ch in pairs:
            stack.append(ch)
        elif ch in closing:
            if not stack or stack[-1] != closing[ch]:
                return SyntaxCheckResult(
                    path=code_file.path,
                    language=lang,
                    valid=False,
                    error=f"Unbalanced delimiter '{ch}'",
                )
            stack.pop()

    if stack:
        return SyntaxCheckResult(
            path=code_file.path,
            language=lang,
            valid=False,
            error=f"Unclosed delimiter '{stack[-1]}'",
        )
    return SyntaxCheckResult(path=code_file.path, language=lang, valid=True)


def sanitize_generated_file(code_file: CodeFile, language: str) -> tuple[CodeFile, SyntaxCheckResult]:
    """Strip accidental fences/trailing spaces and run syntax verification."""
    cleaned_content = strip_accidental_fences(code_file.content.lstrip("\ufeff"))
    sanitized = CodeFile(path=code_file.path.strip(), content=cleaned_content)
    return sanitized, check_syntax(sanitized, language)

