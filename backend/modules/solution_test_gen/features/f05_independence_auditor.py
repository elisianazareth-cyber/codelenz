"""Feature 05: Strict Solution-Test Independence Auditor."""

from __future__ import annotations

import ast
import inspect
import re
from dataclasses import dataclass, field

from backend.shared.schemas import Solution, Task, TestSuite

_PRIVATE_IDENT_RE = re.compile(r"\b(_[a-zA-Z][a-zA-Z0-9_]{2,})\b")


@dataclass(frozen=True)
class IndependenceAudit:
    """Audit verifying tests were built from Task specs without leaking Solution internals."""

    task_id: str
    signature_valid: bool
    independent: bool
    leaked_private_symbols: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


def _extract_private_solution_symbols(solution: Solution) -> set[str]:
    private_names: set[str] = set()
    for code_file in solution.files:
        if code_file.path.endswith(".py"):
            try:
                tree = ast.parse(code_file.content)
                for node in ast.walk(tree):
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                        if node.name.startswith("_") and not node.name.startswith("__"):
                            private_names.add(node.name)
                continue
            except SyntaxError:
                pass
        for match in _PRIVATE_IDENT_RE.findall(code_file.content):
            if not match.startswith("__"):
                private_names.add(match)
    return private_names


def audit_test_independence(
    task: Task,
    solution: Solution,
    suite: TestSuite,
    generate_tests_fn=None,
) -> IndependenceAudit:
    """Verify generate_tests takes only `task` and tests don't reference private Solution symbols."""
    signature_valid = True
    notes: list[str] = []

    if generate_tests_fn is not None:
        params = list(inspect.signature(generate_tests_fn).parameters.keys())
        signature_valid = params == ["task"]
        if not signature_valid:
            notes.append(f"Expected generate_tests signature ['task'], got {params}.")

    task_text = "\n".join(
        [task.title, task.problem_statement, *task.requirements, *task.acceptance_criteria]
    )
    private_symbols = _extract_private_solution_symbols(solution)
    test_text = "\n".join(f.content for f in suite.files)

    leaked = sorted(
        sym
        for sym in private_symbols
        if sym in test_text and sym not in task_text
    )
    if leaked:
        notes.append(
            f"Test suite references private solution symbol(s) not in task spec: {', '.join(leaked)}"
        )

    independent = signature_valid and len(leaked) == 0
    if independent:
        notes.append("Tests depend only on public task requirements and acceptance criteria.")

    return IndependenceAudit(
        task_id=task.id,
        signature_valid=signature_valid,
        independent=independent,
        leaked_private_symbols=leaked,
        notes=notes,
    )

