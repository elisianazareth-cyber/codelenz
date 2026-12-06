"""Feature 08: Lightweight AST/source mutation probe for test strength checks."""

from __future__ import annotations

from dataclasses import dataclass

from backend.shared.schemas import Solution

_MUTATION_RULES: list[tuple[str, str, str]] = [
    ("flip_ge_to_gt", ">=", ">"),
    ("flip_le_to_lt", "<=", "<"),
    ("flip_eq_to_ne", "==", "!="),
    ("flip_true_to_false", "return True", "return False"),
    ("flip_false_to_true", "return False", "return True"),
    ("flip_js_true_to_false", "return true", "return false"),
]


@dataclass(frozen=True)
class MutantCandidate:
    """A single-point source mutation derived from a generated Solution."""

    mutant_id: str
    file_path: str
    operator: str
    mutated_content: str


def generate_code_mutants(solution: Solution, max_mutants: int = 5) -> list[MutantCandidate]:
    """Generate deterministic single-point mutants to evaluate test suite sensitivity."""
    if max_mutants <= 0:
        return []

    mutants: list[MutantCandidate] = []
    counter = 1

    for code_file in solution.files:
        for op_name, target, replacement in _MUTATION_RULES:
            if target in code_file.content:
                mutated = code_file.content.replace(target, replacement, 1)
                mutants.append(
                    MutantCandidate(
                        mutant_id=f"mutant-{counter:02d}",
                        file_path=code_file.path,
                        operator=op_name,
                        mutated_content=mutated,
                    )
                )
                counter += 1
                if len(mutants) >= max_mutants:
                    return mutants

    return mutants

