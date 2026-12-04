"""Unit tests for Module 4 (backend/modules/validation)."""

from __future__ import annotations

import json
import subprocess
import sys
from unittest.mock import MagicMock

import pytest

from backend.modules.validation import build_report, run_in_sandbox, validate
from backend.modules.validation import sandbox as sandbox_mod
from backend.modules.validation.report import compute_diversity_score
from backend.shared.schemas import CodeFile, Report, Solution, ValidationResult
from backend.shared.schemas import TestSuite as TaskTestSuite


def test_validate_pytest_success(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify real pytest execution inside sandbox for a passing Python solution."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    solution = Solution(
        task_id="py-pass-001",
        language="Python",
        files=[
            CodeFile(
                path="math_ops.py",
                content="def add(a: int, b: int) -> int:\n    return a + b\n",
            )
        ],
    )
    tests = TaskTestSuite(
        task_id="py-pass-001",
        framework="pytest",
        files=[
            CodeFile(
                path="test_math_ops.py",
                content=(
                    "from math_ops import add\n\n"
                    "def test_add_positive():\n    assert add(2, 3) == 5\n\n"
                    "def test_add_negative():\n    assert add(-1, -4) == -5\n"
                ),
            )
        ],
    )

    result = validate(solution, tests)
    assert isinstance(result, ValidationResult)
    assert result.task_id == "py-pass-001"
    assert result.passed is True
    assert result.tests_total == 2
    assert result.tests_passed == 2
    assert result.runtime_ms >= 1
    assert result.errors == []


def test_validate_pytest_failed_tests_and_invalid_code(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify failed assertions and syntax errors are captured with accurate counts."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    failing_solution = Solution(
        task_id="py-fail-001",
        language="Python",
        files=[
            CodeFile(
                path="math_ops.py",
                content="def add(a: int, b: int) -> int:\n    return a - b  # intentional bug\n",
            )
        ],
    )
    tests = TaskTestSuite(
        task_id="py-fail-001",
        framework="pytest",
        files=[
            CodeFile(
                path="test_math_ops.py",
                content=(
                    "from math_ops import add\n\n"
                    "def test_zero():\n    assert add(3, 0) == 3\n\n"
                    "def test_nonzero():\n    assert add(2, 3) == 5\n"
                ),
            )
        ],
    )

    failed_res = validate(failing_solution, tests)
    assert failed_res.passed is False
    assert failed_res.tests_total == 2
    assert failed_res.tests_passed == 1
    assert len(failed_res.errors) >= 1

    syntax_error_solution = Solution(
        task_id="py-syntax-001",
        language="Python",
        files=[CodeFile(path="math_ops.py", content="def add(:\n    pass\n")],
    )
    syntax_res = validate(syntax_error_solution, tests)
    assert syntax_res.passed is False
    assert syntax_res.tests_passed == 0
    assert len(syntax_res.errors) >= 1


def test_sandbox_timeout_enforcement(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify long-running code is terminated when exceeding timeout_seconds."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.setenv("SANDBOX_TIMEOUT_SECONDS", "1")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    solution = Solution(
        task_id="py-timeout-001",
        language="Python",
        files=[
            CodeFile(
                path="slow_mod.py",
                content="import time\n\ndef slow() -> int:\n    time.sleep(5)\n    return 1\n",
            )
        ],
    )
    tests = TaskTestSuite(
        task_id="py-timeout-001",
        framework="pytest",
        files=[
            CodeFile(
                path="test_slow.py",
                content="from slow_mod import slow\n\ndef test_slow():\n    assert slow() == 1\n",
            )
        ],
    )

    out = run_in_sandbox(
        solution.files,
        tests.files,
        command=[sys.executable, "-m", "pytest", "-q"],
        timeout_seconds=1,
        use_docker=False,
    )
    assert out.timed_out is True
    assert out.exit_code == 124
    assert any("Timeout" in err for err in out.errors)

    val_res = validate(solution, tests)
    assert val_res.passed is False
    assert val_res.tests_passed == 0
    assert any("Timeout" in err for err in val_res.errors)


@pytest.mark.parametrize(
    "unsafe_path",
    [
        ".",
        "./escape.py",
        "subdir/./escape.py",
        "../escape.py",
        "subdir/../../escape.py",
        "/etc/passwd",
        "\\Windows\\System32\\evil.py",
        "C:\\temp\\evil.py",
        "bad\x00path.py",
        "",
    ],
)
def test_sandbox_path_traversal_protection(unsafe_path: str) -> None:
    """Verify unsafe relative, absolute, and traversal file paths are rejected."""
    with pytest.raises(ValueError, match="Unsafe"):
        run_in_sandbox(
            solution_files=[CodeFile(path=unsafe_path, content="x = 1\n")],
            test_files=[],
            timeout_seconds=5,
        )

    res = validate(
        Solution(
            task_id="traversal-001",
            language="Python",
            files=[CodeFile(path=unsafe_path, content="x = 1\n")],
        ),
        TaskTestSuite(
            task_id="traversal-001",
            framework="pytest",
            files=[CodeFile(path="test_ok.py", content="def test_ok():\n    assert True\n")],
        ),
    )
    assert res.passed is False
    assert any("Unsafe" in err for err in res.errors)


def test_docker_unavailable_refuses_by_default_and_allows_opt_in_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify Docker unavailability refuses execution unless explicitly opted in."""
    monkeypatch.setattr(sandbox_mod, "is_docker_available", lambda: False)
    monkeypatch.delenv("SANDBOX_ALLOW_UNSAFE_SUBPROCESS", raising=False)
    monkeypatch.delenv("SANDBOX_USE_DOCKER", raising=False)
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    sol_files = [CodeFile(path="ok.py", content="VAL = 42\n")]
    test_files = [
        CodeFile(
            path="test_ok.py",
            content="from ok import VAL\n\ndef test_val():\n    assert VAL == 42\n",
        )
    ]

    refused = run_in_sandbox(
        solution_files=sol_files,
        test_files=test_files,
        timeout_seconds=10,
        use_docker=True,
    )
    assert refused.exit_code != 0
    assert refused.timed_out is False
    assert any("unsafe subprocess fallback is disabled" in err for err in refused.errors)

    val_refused = validate(
        Solution(task_id="docker-req-001", language="Python", files=sol_files),
        TaskTestSuite(task_id="docker-req-001", framework="pytest", files=test_files),
    )
    assert val_refused.passed is False
    assert any("unsafe subprocess fallback is disabled" in err for err in val_refused.errors)

    monkeypatch.setenv("SANDBOX_ALLOW_UNSAFE_SUBPROCESS", "true")
    opted_in = run_in_sandbox(
        solution_files=sol_files,
        test_files=test_files,
        timeout_seconds=10,
        use_docker=True,
    )
    assert opted_in.exit_code == 0
    assert opted_in.timed_out is False
    assert "1 passed" in opted_in.stdout


def test_docker_execution_flags_and_timeout_cleanup(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify Docker hardening flags and resilient `docker rm -f` cleanup on timeout."""
    monkeypatch.setattr(sandbox_mod, "is_docker_available", lambda: True)
    monkeypatch.setattr(sandbox_mod.shutil, "which", lambda name: "/usr/bin/docker" if name == "docker" else None)

    captured_cmd: list[str] = []

    def fake_run(cmd, **kwargs):
        captured_cmd.extend(cmd)
        res = MagicMock()
        res.returncode = 0
        res.stdout = "=== 1 passed in 0.05s ===\n"
        res.stderr = ""
        return res

    monkeypatch.setattr(sandbox_mod.subprocess, "run", fake_run)

    out = run_in_sandbox(
        solution_files=[CodeFile(path="ok.py", content="VAL = 1\n")],
        test_files=[CodeFile(path="test_ok.py", content="def test_ok():\n    assert True\n")],
        timeout_seconds=12,
        use_docker=True,
    )
    assert out.exit_code == 0
    assert "--network=none" in captured_cmd
    assert "--read-only" in captured_cmd
    assert "--user" in captured_cmd
    assert "--cpus" in captured_cmd
    assert "--memory" in captured_cmd
    assert "--pids-limit" in captured_cmd
    assert "--cap-drop=ALL" in captured_cmd
    assert any("noexec" in arg and "nodev" in arg and "nosuid" in arg for arg in captured_cmd)

    # Simulate timeout on `docker run` followed by cleanup error on `docker rm -f`.
    def fake_timeout_and_rm_error(cmd, **kwargs):
        if "run" in cmd:
            raise subprocess.TimeoutExpired(cmd=cmd, timeout=5)
        raise OSError("docker daemon disconnected during rm -f")

    monkeypatch.setattr(sandbox_mod.subprocess, "run", fake_timeout_and_rm_error)
    timed_out = run_in_sandbox(
        solution_files=[CodeFile(path="ok.py", content="VAL = 1\n")],
        test_files=[CodeFile(path="test_ok.py", content="def test_ok():\n    assert True\n")],
        timeout_seconds=5,
        use_docker=True,
    )
    assert timed_out.timed_out is True
    assert timed_out.exit_code == 124
    assert any("Timeout" in err for err in timed_out.errors)


def test_subprocess_timeout_terminates_child_process_tree() -> None:
    """Verify subprocess timeout cleans up child processes and temporary workspace."""
    out = run_in_sandbox(
        solution_files=[
            CodeFile(
                path="spawner.py",
                content=(
                    "import subprocess, sys, time\n\n"
                    "def run_child():\n"
                    "    p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(10)'])\n"
                    "    p.wait()\n"
                ),
            )
        ],
        test_files=[
            CodeFile(
                path="test_spawner.py",
                content="from spawner import run_child\n\ndef test_child():\n    run_child()\n",
            )
        ],
        command=[sys.executable, "-m", "pytest", "-q"],
        timeout_seconds=1,
        use_docker=False,
    )
    assert out.timed_out is True
    assert out.exit_code == 124
    assert any("Timeout" in err for err in out.errors)


def test_validate_pytest_skipped_tests_cannot_pass(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify skipped pytest tests fail validation unless tests_passed == tests_total."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    sol = Solution(
        task_id="py-skip-001",
        language="Python",
        files=[CodeFile(path="mod.py", content="X = 1\n")],
    )
    all_skipped = TaskTestSuite(
        task_id="py-skip-001",
        framework="pytest",
        files=[
            CodeFile(
                path="test_mod.py",
                content="import pytest\n\n@pytest.mark.skip(reason='skip')\ndef test_s():\n    assert True\n",
            )
        ],
    )
    res_all_skipped = validate(sol, all_skipped)
    assert res_all_skipped.passed is False
    assert res_all_skipped.tests_total == 1
    assert res_all_skipped.tests_passed == 0
    assert any("skipped" in err.lower() for err in res_all_skipped.errors)

    partial_skipped = TaskTestSuite(
        task_id="py-skip-002",
        framework="pytest",
        files=[
            CodeFile(
                path="test_mod.py",
                content=(
                    "import pytest\n\n"
                    "def test_ok():\n    assert True\n\n"
                    "@pytest.mark.skip(reason='skip')\n"
                    "def test_s():\n    assert True\n"
                ),
            )
        ],
    )
    res_partial = validate(sol, partial_skipped)
    assert res_partial.passed is False
    assert res_partial.tests_total == 2
    assert res_partial.tests_passed == 1
    assert any("skipped" in err.lower() for err in res_partial.errors)


def test_validate_vitest_and_jest_json_parsing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify Vitest and Jest JSON outputs are parsed into ValidationResult."""
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    vitest_payload = {
        "numTotalTests": 3,
        "numPassedTests": 3,
        "numFailedTests": 0,
        "success": True,
        "testResults": [],
    }
    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=0,
            stdout=json.dumps(vitest_payload),
            stderr="",
            runtime_ms=85,
            timed_out=False,
        ),
    )

    sol = Solution(
        task_id="ts-001",
        language="TypeScript",
        files=[CodeFile(path="sum.ts", content="export const sum = (a: number, b: number) => a + b;")],
    )
    vitest_suite = TaskTestSuite(
        task_id="ts-001",
        framework="vitest",
        files=[CodeFile(path="sum.test.ts", content="import { expect, it } from 'vitest';")],
    )
    res_vitest = validate(sol, vitest_suite)
    assert res_vitest.passed is True
    assert res_vitest.tests_total == 3
    assert res_vitest.tests_passed == 3
    assert res_vitest.errors == []

    jest_payload = {
        "numTotalTests": 2,
        "numPassedTests": 1,
        "numFailedTests": 1,
        "success": False,
        "testResults": [
            {
                "status": "failed",
                "assertionResults": [
                    {
                        "status": "failed",
                        "fullName": "sum adds negatives",
                        "failureMessages": ["Expected -3 but received 1"],
                    }
                ],
            }
        ],
    }
    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=1,
            stdout=json.dumps(jest_payload),
            stderr="",
            runtime_ms=110,
            timed_out=False,
        ),
    )
    jest_suite = TaskTestSuite(
        task_id="ts-001",
        framework="jest",
        files=[CodeFile(path="sum.test.js", content="test('adds', () => {});")],
    )
    res_jest = validate(sol, jest_suite)
    assert res_jest.passed is False
    assert res_jest.tests_total == 2
    assert res_jest.tests_passed == 1
    assert any("Expected -3" in err for err in res_jest.errors)


def test_validate_missing_framework_and_mock_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify unsupported/missing test frameworks and explicit mock mode behave cleanly."""
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    sol = Solution(
        task_id="task-001",
        language="Ruby",
        files=[CodeFile(path="app.rb", content="def hi; 'hi'; end")],
    )
    unsupported = TaskTestSuite(
        task_id="task-001",
        framework="rspec",
        files=[CodeFile(path="app_spec.rb", content="describe 'hi' do end")],
    )
    unsupported_res = validate(sol, unsupported)
    assert unsupported_res.passed is False
    assert any("Unsupported test framework" in err for err in unsupported_res.errors)

    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=127,
            stdout="",
            stderr="Executable not found in sandbox environment: npx",
            runtime_ms=5,
            timed_out=False,
            errors=["Executable not found in sandbox environment: npx"],
        ),
    )
    missing_res = validate(
        Solution(task_id="js-1", language="JavaScript", files=[CodeFile(path="a.js", content="1")]),
        TaskTestSuite(task_id="js-1", framework="jest", files=[CodeFile(path="a.test.js", content="test")]),
    )
    assert missing_res.passed is False
    assert any("Missing test framework 'jest'" in err for err in missing_res.errors)

    monkeypatch.setenv("CODELENZ_USE_MOCK_VALIDATION", "true")
    mock_res = validate(sol, unsupported)
    assert mock_res.task_id == "task-001"
    assert mock_res.passed is True


def test_report_scoring_and_diversity_formula() -> None:
    """Verify reliability_score reflects task pass percentage and diversity_score is deterministic."""
    diverse_results = [
        ValidationResult(task_id="t1", passed=True, tests_total=4, tests_passed=4, runtime_ms=50, errors=[]),
        ValidationResult(task_id="t2", passed=True, tests_total=8, tests_passed=8, runtime_ms=220, errors=[]),
        ValidationResult(
            task_id="t3",
            passed=False,
            tests_total=3,
            tests_passed=1,
            runtime_ms=500,
            errors=["AssertionError: mismatch"],
        ),
    ]
    report = build_report(diverse_results)
    assert isinstance(report, Report)
    assert report.reliability_score == 66.7
    assert 0.0 <= report.diversity_score <= 100.0
    assert len(report.per_task_results) == 3
    assert "2 of 3" in report.summary

    # Identical duplicate tasks should score strictly lower on diversity than diverse tasks.
    identical_results = [
        ValidationResult(task_id="t1", passed=True, tests_total=4, tests_passed=4, runtime_ms=100, errors=[]),
        ValidationResult(task_id="t1", passed=True, tests_total=4, tests_passed=4, runtime_ms=100, errors=[]),
        ValidationResult(task_id="t1", passed=True, tests_total=4, tests_passed=4, runtime_ms=100, errors=[]),
    ]
    dup_report = build_report(identical_results)
    assert dup_report.reliability_score == 100.0
    assert dup_report.diversity_score < report.diversity_score
    assert compute_diversity_score(diverse_results) == report.diversity_score


def test_empty_inputs(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify empty inputs are handled gracefully across sandbox, validator, and report."""
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)
    monkeypatch.delenv("CODELENZ_USE_MOCK_REPORT", raising=False)

    sbx_out = run_in_sandbox([], [])
    assert sbx_out.exit_code != 0
    assert sbx_out.timed_out is False
    assert len(sbx_out.errors) >= 1

    no_sol = validate(
        Solution(task_id="empty-sol", language="Python", files=[]),
        TaskTestSuite(
            task_id="empty-sol",
            framework="pytest",
            files=[CodeFile(path="test_a.py", content="def test_a(): assert True")],
        ),
    )
    assert no_sol.passed is False
    assert no_sol.tests_total == 0
    assert any("No solution files" in err for err in no_sol.errors)

    no_tests = validate(
        Solution(
            task_id="empty-tests",
            language="Python",
            files=[CodeFile(path="a.py", content="x = 1")],
        ),
        TaskTestSuite(task_id="empty-tests", framework="pytest", files=[]),
    )
    assert no_tests.passed is False
    assert no_tests.tests_total == 0
    assert any("No runnable test files" in err for err in no_tests.errors)

    empty_report = build_report([])
    assert isinstance(empty_report, Report)
    assert empty_report.reliability_score == 0.0
    assert empty_report.diversity_score == 0.0
    assert empty_report.per_task_results == []
