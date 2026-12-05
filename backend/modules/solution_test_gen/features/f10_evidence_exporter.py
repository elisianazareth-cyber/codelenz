"""Feature 10: Structured artifact and evidence bundle exporter."""

from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

from backend.modules.solution_test_gen.features.f01_syntax_sanitizer import check_syntax
from backend.modules.solution_test_gen.features.f02_contract_extractor import extract_task_contract
from backend.modules.solution_test_gen.features.f03_criteria_coverage_mapper import (
    map_criteria_coverage,
)
from backend.modules.solution_test_gen.features.f04_edge_case_suggester import suggest_edge_cases
from backend.modules.solution_test_gen.features.f05_independence_auditor import (
    audit_test_independence,
)
from backend.modules.solution_test_gen.features.f06_dependency_detector import detect_dependencies
from backend.modules.solution_test_gen.features.f07_complexity_estimator import (
    analyze_solution_complexity,
)
from backend.modules.solution_test_gen.features.f08_mutation_probe import generate_code_mutants
from backend.shared.schemas import Solution, Task, TestSuite


def export_generation_bundle(
    task: Task,
    solution: Solution,
    suite: TestSuite,
    output_dir: str | Path,
) -> Path:
    """Write task, solution, test suite, materialized code files, and quality evidence JSON."""
    bundle_dir = Path(output_dir) / task.id
    files_dir = bundle_dir / "files"
    files_dir.mkdir(parents=True, exist_ok=True)

    (bundle_dir / "task.json").write_text(
        json.dumps(task.model_dump(), indent=2), encoding="utf-8"
    )
    (bundle_dir / "solution.json").write_text(
        json.dumps(solution.model_dump(), indent=2), encoding="utf-8"
    )
    (bundle_dir / "test_suite.json").write_text(
        json.dumps(suite.model_dump(), indent=2), encoding="utf-8"
    )

    for code_file in [*solution.files, *suite.files]:
        dest = (files_dir / code_file.path).resolve()
        if not str(dest).startswith(str(files_dir.resolve())):
            raise ValueError(f"Refusing unsafe export path: {code_file.path}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(code_file.content, encoding="utf-8")

    analysis_report = {
        "task_id": task.id,
        "syntax_checks": [
            asdict(check_syntax(f, task.language)) for f in [*solution.files, *suite.files]
        ],
        "contract": asdict(extract_task_contract(task)),
        "criteria_coverage": asdict(map_criteria_coverage(task, suite)),
        "edge_case_hints": [asdict(h) for h in suggest_edge_cases(task)],
        "independence_audit": asdict(audit_test_independence(task, solution, suite)),
        "solution_dependencies": asdict(detect_dependencies(solution.files, task.language)),
        "test_dependencies": asdict(detect_dependencies(suite.files, task.language)),
        "complexity": asdict(analyze_solution_complexity(solution)),
        "mutant_candidates": [asdict(m) for m in generate_code_mutants(solution)],
    }

    (bundle_dir / "analysis_report.json").write_text(
        json.dumps(analysis_report, indent=2), encoding="utf-8"
    )
    return bundle_dir

