# Module 3 — 10 Separate Extension Features

Each feature is implemented in its own isolated file under `backend/modules/solution_test_gen/features/` so it can be reviewed, tested, and demonstrated independently while keeping the core `generate_solution(task)` and `generate_tests(task)` contracts intact.

| # | File | Feature | Primary Function / Class |
|---|------|---------|--------------------------|
| 1 | `features/f01_syntax_sanitizer.py` | Multi-Language Syntax Checker & Fence Sanitizer | `sanitize_generated_file`, `check_syntax` |
| 2 | `features/f02_contract_extractor.py` | Public API & Symbol Contract Extractor | `extract_task_contract` |
| 3 | `features/f03_criteria_coverage_mapper.py` | Acceptance Criteria → Test Coverage Mapper | `map_criteria_coverage` |
| 4 | `features/f04_edge_case_suggester.py` | Automated Edge-Case & Negative-Test Suggester | `suggest_edge_cases` |
| 5 | `features/f05_independence_auditor.py` | Strict Solution–Test Independence Auditor | `audit_test_independence` |
| 6 | `features/f06_dependency_detector.py` | Third-Party Dependency & Import Extractor | `detect_dependencies` |
| 7 | `features/f07_complexity_estimator.py` | Code Quality & Cyclomatic Complexity Estimator | `analyze_solution_complexity` |
| 8 | `features/f08_mutation_probe.py` | Lightweight Source Mutation Probe | `generate_code_mutants` |
| 9 | `features/f09_generation_cache.py` | Content-Addressed Task Generation Cache | `TaskGenerationCache` |
| 10 | `features/f10_evidence_exporter.py` | Structured Artifact & Evidence Bundle Exporter | `export_generation_bundle` |

