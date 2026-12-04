"""Solution & Test Generator module (Owned by Person 3)."""

from backend.modules.solution_test_gen.solution_gen import generate_solution
from backend.modules.solution_test_gen.test_gen import generate_tests
from backend.modules.solution_test_gen.validators import select_test_framework

__all__ = ["generate_solution", "generate_tests", "select_test_framework"]
