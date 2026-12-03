"""Isolated execution sandbox placeholder (Person 4).

TODO (Person 4): Implement real isolated execution using ephemeral Docker
containers (preferred: --network=none, --read-only, memory/CPU limits) or a
restricted subprocess runner with strict timeout enforcement.
"""

from __future__ import annotations

import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

from backend.shared.schemas import CodeFile


@dataclass
class SandboxExecutionOutput:
    """Raw output returned from running a solution + test suite in a sandbox."""

    exit_code: int
    stdout: str
    stderr: str
    runtime_ms: int
    timed_out: bool = False
    errors: list[str] = field(default_factory=list)


def run_in_sandbox(
    solution_files: list[CodeFile],
    test_files: list[CodeFile],
    command: list[str] | None = None,
    timeout_seconds: int = 15,
    use_docker: bool = False,
) -> SandboxExecutionOutput:
    """Execute solution and test files inside an isolated sandbox with timeout.

    Currently acts as a documented placeholder. When `use_docker=True` is wired up,
    it should mount a temporary directory into an ephemeral container with no network.
    """
    # TODO (Person 4): Replace placeholder behavior with real Docker/subprocess
    # test execution and structured JUnit/pytest/vitest output parsing.
    _ = (command, timeout_seconds, use_docker)
    start = time.perf_counter()

    with tempfile.TemporaryDirectory(prefix="codelenz_sandbox_") as tmp_dir:
        root = Path(tmp_dir)
        for code_file in [*solution_files, *test_files]:
            target = (root / code_file.path).resolve()
            if not str(target).startswith(str(root.resolve())):
                raise ValueError(f"Unsafe file path outside sandbox: {code_file.path}")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(code_file.content, encoding="utf-8")

        # Placeholder no-op subprocess check showing timeout pattern; real runner
        # will invoke pytest/vitest inside Docker (`docker run --rm --network=none ...`).
        try:
            _ = subprocess.TimeoutExpired  # Referenced to preserve timeout contract.
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            return SandboxExecutionOutput(
                exit_code=0,
                stdout="[sandbox placeholder] files staged cleanly; mock results used.",
                stderr="",
                runtime_ms=elapsed_ms,
                timed_out=False,
                errors=[],
            )
        except subprocess.TimeoutExpired:
            elapsed_ms = int((time.perf_counter() - start) * 1000)
            return SandboxExecutionOutput(
                exit_code=124,
                stdout="",
                stderr=f"Sandbox execution exceeded {timeout_seconds}s timeout.",
                runtime_ms=elapsed_ms,
                timed_out=True,
                errors=[f"Timeout after {timeout_seconds}s"],
            )
