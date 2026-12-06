"""Ten modular extension features for Module 3 (Solution & Test Generator)."""

from backend.modules.solution_test_gen.features.f01_syntax_sanitizer import (
    SyntaxCheckResult,
    check_syntax,
    sanitize_generated_file,
    strip_accidental_fences,
)
from backend.modules.solution_test_gen.features.f02_contract_extractor import (
    TaskContract,
    extract_task_contract,
)
from backend.modules.solution_test_gen.features.f03_criteria_coverage_mapper import (
    CoverageReport,
    CriterionCoverage,
    map_criteria_coverage,
)
from backend.modules.solution_test_gen.features.f04_edge_case_suggester import (
    EdgeCaseHint,
    suggest_edge_cases,
)
from backend.modules.solution_test_gen.features.f05_independence_auditor import (
    IndependenceAudit,
    audit_test_independence,
)
from backend.modules.solution_test_gen.features.f06_dependency_detector import (
    DependencyReport,
    detect_dependencies,
)
from backend.modules.solution_test_gen.features.f07_complexity_estimator import (
    ComplexityReport,
    FileComplexityMetrics,
    analyze_solution_complexity,
)
from backend.modules.solution_test_gen.features.f08_mutation_probe import (
    MutantCandidate,
    generate_code_mutants,
)
from backend.modules.solution_test_gen.features.f09_generation_cache import (
    TaskGenerationCache,
    compute_task_cache_key,
)
from backend.modules.solution_test_gen.features.f10_evidence_exporter import (
    export_generation_bundle,
)

FEATURES_CATALOG: list[dict[str, str]] = [
    {
        "id": "F01",
        "module": "f01_syntax_sanitizer.py",
        "name": "Multi-Language Syntax Checker & Fence Sanitizer",
    },
    {
        "id": "F02",
        "module": "f02_contract_extractor.py",
        "name": "Public API & Symbol Contract Extractor",
    },
    {
        "id": "F03",
        "module": "f03_criteria_coverage_mapper.py",
        "name": "Acceptance Criteria to Test Coverage Mapper",
    },
    {
        "id": "F04",
        "module": "f04_edge_case_suggester.py",
        "name": "Automated Edge-Case & Negative-Test Suggester",
    },
    {
        "id": "F05",
        "module": "f05_independence_auditor.py",
        "name": "Strict Solution-Test Independence Auditor",
    },
    {
        "id": "F06",
        "module": "f06_dependency_detector.py",
        "name": "Third-Party Dependency & Import Extractor",
    },
    {
        "id": "F07",
        "module": "f07_complexity_estimator.py",
        "name": "Code Quality & Cyclomatic Complexity Estimator",
    },
    {
        "id": "F08",
        "module": "f08_mutation_probe.py",
        "name": "Lightweight AST/Source Mutation Probe",
    },
    {
        "id": "F09",
        "module": "f09_generation_cache.py",
        "name": "Content-Addressed Task Generation Cache",
    },
    {
        "id": "F10",
        "module": "f10_evidence_exporter.py",
        "name": "Structured Artifact & Evidence Bundle Exporter",
    },
]

__all__ = [
    "ComplexityReport",
    "CoverageReport",
    "CriterionCoverage",
    "DependencyReport",
    "EdgeCaseHint",
    "FEATURES_CATALOG",
    "FileComplexityMetrics",
    "IndependenceAudit",
    "MutantCandidate",
    "SyntaxCheckResult",
    "TaskContract",
    "TaskGenerationCache",
    "analyze_solution_complexity",
    "audit_test_independence",
    "check_syntax",
    "compute_task_cache_key",
    "detect_dependencies",
    "export_generation_bundle",
    "extract_task_contract",
    "generate_code_mutants",
    "map_criteria_coverage",
    "sanitize_generated_file",
    "strip_accidental_fences",
    "suggest_edge_cases",
]

