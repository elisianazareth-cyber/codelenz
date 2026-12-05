"""Feature 07: Code quality and cyclomatic complexity estimator."""

from __future__ import annotations

import ast
import re
from dataclasses import dataclass, field

from backend.shared.schemas import CodeFile, Solution

_BRANCH_KEYWORD_RE = re.compile(r"\b(if|else\s+if|for|while|case|catch)\b|&&|\|\||\?")


@dataclass(frozen=True)
class FileComplexityMetrics:
    """Complexity and quality metrics for a single generated file."""

    path: str
    lines_of_code: int
    function_count: int
    class_count: int
    cyclomatic_complexity: int
    has_docstrings: bool


@dataclass(frozen=True)
class ComplexityReport:
    """Aggregated quality and complexity summary across a Solution."""

    task_id: str
    total_loc: int
    max_cyclomatic_complexity: int
    maintainability_grade: str
    files: list[FileComplexityMetrics] = field(default_factory=list)


def _analyze_python_file(code_file: CodeFile) -> FileComplexityMetrics:
    non_empty_lines = sum(1 for ln in code_file.content.splitlines() if ln.strip())
    try:
        tree = ast.parse(code_file.content)
    except SyntaxError:
        return FileComplexityMetrics(
            path=code_file.path,
            lines_of_code=non_empty_lines,
            function_count=0,
            class_count=0,
            cyclomatic_complexity=1,
            has_docstrings=False,
        )

    func_count = 0
    class_count = 0
    complexity = 1
    has_docstring = ast.get_docstring(tree) is not None

    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            func_count += 1
            if ast.get_docstring(node):
                has_docstring = True
        elif isinstance(node, ast.ClassDef):
            class_count += 1
            if ast.get_docstring(node):
                has_docstring = True
        elif isinstance(node, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.IfExp)):
            complexity += 1
        elif isinstance(node, ast.BoolOp):
            complexity += max(0, len(node.values) - 1)

    return FileComplexityMetrics(
        path=code_file.path,
        lines_of_code=non_empty_lines,
        function_count=func_count,
        class_count=class_count,
        cyclomatic_complexity=complexity,
        has_docstrings=has_docstring,
    )


def _analyze_generic_file(code_file: CodeFile) -> FileComplexityMetrics:
    non_empty_lines = sum(1 for ln in code_file.content.splitlines() if ln.strip())
    func_count = len(re.findall(r"\b(function|def|public|private|protected)\b", code_file.content))
    class_count = len(re.findall(r"\bclass\s+[A-Z]", code_file.content))
    complexity = 1 + len(_BRANCH_KEYWORD_RE.findall(code_file.content))
    has_docs = "/**" in code_file.content or "//" in code_file.content

    return FileComplexityMetrics(
        path=code_file.path,
        lines_of_code=non_empty_lines,
        function_count=func_count,
        class_count=class_count,
        cyclomatic_complexity=complexity,
        has_docstrings=has_docs,
    )


def analyze_solution_complexity(solution: Solution) -> ComplexityReport:
    """Compute LOC, structure counts, and cyclomatic complexity across a Solution."""
    metrics: list[FileComplexityMetrics] = []
    for code_file in solution.files:
        if code_file.path.endswith(".py"):
            metrics.append(_analyze_python_file(code_file))
        else:
            metrics.append(_analyze_generic_file(code_file))

    total_loc = sum(m.lines_of_code for m in metrics)
    max_cc = max((m.cyclomatic_complexity for m in metrics), default=1)
    if max_cc <= 10:
        grade = "A"
    elif max_cc <= 20:
        grade = "B"
    else:
        grade = "C"

    return ComplexityReport(
        task_id=solution.task_id,
        total_loc=total_loc,
        max_cyclomatic_complexity=max_cc,
        maintainability_grade=grade,
        files=metrics,
    )

