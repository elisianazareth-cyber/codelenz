"""Feature 02: Public API & symbol contract extractor from Task specifications."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from backend.shared.schemas import Task

_CAMEL_CLASS_RE = re.compile(r"\b([A-Z][A-Za-z0-9]{2,})\b")
_FUNC_CALL_RE = re.compile(r"\b([a-z_][a-z0-9_]{2,})\s*\(")
_ERROR_NAME_RE = re.compile(r"\b([A-Z][A-Za-z0-9]*(?:Error|Exception))\b")
_STOP_WORDS = {
    "Python",
    "JavaScript",
    "TypeScript",
    "Java",
    "JSON",
    "HTTP",
    "API",
    "False",
    "True",
    "None",
    "Return",
    "Support",
    "Create",
    "Build",
    "Implement",
    "Expose",
    "Provide",
    "Allows",
    "Returns",
    "Rejects",
    "Throws",
    "Raises",
}


@dataclass(frozen=True)
class TaskContract:
    """Inferred public symbols and module naming hints derived purely from a Task."""

    task_id: str
    suggested_module: str
    classes: list[str] = field(default_factory=list)
    functions: list[str] = field(default_factory=list)
    exceptions: list[str] = field(default_factory=list)


def _slugify(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", title.lower()).strip("_") or "module"


def extract_task_contract(task: Task) -> TaskContract:
    """Extract likely class, function, and exception names from task requirements."""
    corpus = "\n".join(
        [
            task.title,
            task.problem_statement,
            *task.requirements,
            *task.acceptance_criteria,
        ]
    )

    exceptions: list[str] = []
    for match in _ERROR_NAME_RE.findall(corpus):
        if match not in exceptions:
            exceptions.append(match)

    classes: list[str] = []
    for match in _CAMEL_CLASS_RE.findall(corpus):
        if match not in _STOP_WORDS and match not in exceptions and match not in classes:
            classes.append(match)

    functions: list[str] = []
    for match in _FUNC_CALL_RE.findall(corpus):
        if match not in {"if", "for", "while", "with", "return", "print"} and match not in functions:
            functions.append(match)

    return TaskContract(
        task_id=task.id,
        suggested_module=_slugify(task.title),
        classes=classes,
        functions=functions,
        exceptions=exceptions,
    )

