"""Unit tests for Module 4 (backend/modules/validation)."""

from __future__ import annotations

import json
import subprocess
import sys
from unittest.mock import MagicMock

import pytest

from backend.modules.validation import build_report, run_in_sandbox, validate
from backend.modules.validation import sandbox as sandbox_mod
from backend.modules.validation.report import (
    compute_diversity_score,
    compute_failure_breakdown,
    compute_runtime_analytics,
)
from backend.modules.validation.validator import classify_error, classify_errors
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
        task_id="py-skip-001",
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


def test_validate_jest_falls_back_to_vitest_when_jest_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify Jest suites fall back to Vitest when Jest is unavailable."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    calls: list[list[str]] = []

    def fake_run_in_sandbox(**kwargs):
        cmd = list(kwargs.get("command") or [])
        calls.append(cmd)
        if "jest" in cmd:
            return sandbox_mod.SandboxExecutionOutput(
                exit_code=127,
                stdout="",
                stderr="Executable not found in sandbox environment: jest",
                runtime_ms=10,
                timed_out=False,
                errors=["Executable not found in sandbox environment: jest"],
            )
        return sandbox_mod.SandboxExecutionOutput(
            exit_code=0,
            stdout=json.dumps(
                {
                    "numTotalTests": 2,
                    "numPassedTests": 2,
                    "numFailedTests": 0,
                    "success": True,
                    "testResults": [],
                }
            ),
            stderr="",
            runtime_ms=80,
            timed_out=False,
        )

    monkeypatch.setattr("backend.modules.validation.validator.run_in_sandbox", fake_run_in_sandbox)

    sol = Solution(
        task_id="ts-fallback-001",
        language="TypeScript",
        files=[CodeFile(path="sum.ts", content="export const add = (a: number, b: number) => a + b;\n")],
    )
    suite = TaskTestSuite(
        task_id="ts-fallback-001",
        framework="jest",
        files=[CodeFile(path="sum.test.ts", content="describe('add', () => { it('ok', () => {}); });\n")],
    )

    res = validate(sol, suite)
    assert res.passed is True
    assert res.tests_total == 2
    assert res.tests_passed == 2
    assert len(calls) == 2
    assert "jest" in calls[0]
    assert "vitest" in calls[1]
    assert "--globals" in calls[1]


def test_validate_real_typescript_vitest_execution(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify real TypeScript Jest-style tests execute via Vitest when installed."""
    import shutil

    if shutil.which("vitest") is None:
        pytest.skip("vitest executable not installed on PATH")

    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    passing_sol = Solution(
        task_id="ts-real-pass",
        language="TypeScript",
        files=[CodeFile(path="math_ops.ts", content="export const add = (a: number, b: number): number => a + b;\n")],
    )
    tests = TaskTestSuite(
        task_id="ts-real-pass",
        framework="jest",
        files=[
            CodeFile(
                path="math_ops.test.ts",
                content=(
                    "import { add } from './math_ops';\n"
                    "describe('add', () => {\n"
                    "  it('handles zero', () => { expect(add(3, 0)).toBe(3); });\n"
                    "  it('adds positives', () => { expect(add(2, 3)).toBe(5); });\n"
                    "});\n"
                ),
            )
        ],
    )
    pass_res = validate(passing_sol, tests)
    assert pass_res.passed is True
    assert pass_res.tests_total == 2
    assert pass_res.tests_passed == 2
    assert pass_res.errors == []

    failing_sol = Solution(
        task_id="ts-real-pass",
        language="TypeScript",
        files=[CodeFile(path="math_ops.ts", content="export const add = (a: number, b: number): number => a - b;\n")],
    )
    fail_res = validate(failing_sol, tests)
    assert fail_res.passed is False
    assert fail_res.tests_total == 2
    assert fail_res.tests_passed == 1
    assert len(fail_res.errors) >= 1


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


def test_duplicate_file_path_detection(monkeypatch: pytest.MonkeyPatch) -> None:
    """Feature 1: Detect exact and case-colliding duplicate file paths in sandbox."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    with pytest.raises(ValueError, match="Duplicate file path"):
        run_in_sandbox(
            solution_files=[
                CodeFile(path="pkg/mod.py", content="X = 1\n"),
                CodeFile(path="pkg/MOD.py", content="X = 2\n"),
            ],
            test_files=[CodeFile(path="test_mod.py", content="def test_x(): assert True\n")],
        )

    res = validate(
        Solution(
            task_id="dup-001",
            language="Python",
            files=[CodeFile(path="app.py", content="X = 1\n")],
        ),
        TaskTestSuite(
            task_id="dup-001",
            framework="pytest",
            files=[CodeFile(path="app.py", content="def test_x(): assert True\n")],
        ),
    )
    assert res.passed is False
    assert any("Duplicate file path" in err for err in res.errors)


def test_sandbox_input_size_limits(monkeypatch: pytest.MonkeyPatch) -> None:
    """Feature 2: Enforce file count, per-file byte size, and total payload limits."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    monkeypatch.setenv("SANDBOX_MAX_FILES", "2")
    with pytest.raises(ValueError, match="file count"):
        run_in_sandbox(
            solution_files=[
                CodeFile(path="a.py", content="a = 1\n"),
                CodeFile(path="b.py", content="b = 2\n"),
            ],
            test_files=[CodeFile(path="test_a.py", content="def test_a(): assert True\n")],
        )

    monkeypatch.setenv("SANDBOX_MAX_FILES", "10")
    monkeypatch.setenv("SANDBOX_MAX_FILE_BYTES", "20")
    res_file_limit = validate(
        Solution(
            task_id="size-001",
            language="Python",
            files=[CodeFile(path="big.py", content="x = '" + ("a" * 50) + "'\n")],
        ),
        TaskTestSuite(
            task_id="size-001",
            framework="pytest",
            files=[CodeFile(path="test_big.py", content="def test_b(): assert True\n")],
        ),
    )
    assert res_file_limit.passed is False
    assert any("per-file limit" in err for err in res_file_limit.errors)

    monkeypatch.setenv("SANDBOX_MAX_FILE_BYTES", "1000")
    monkeypatch.setenv("SANDBOX_MAX_TOTAL_BYTES", "40")
    with pytest.raises(ValueError, match="total input size"):
        run_in_sandbox(
            solution_files=[CodeFile(path="a.py", content="a = '12345678901234567890'\n")],
            test_files=[CodeFile(path="test_a.py", content="def test_a(): assert True\n")],
        )


def test_validate_task_id_consistency(monkeypatch: pytest.MonkeyPatch) -> None:
    """Feature 3: Reject mismatched or empty task_ids between Solution and TestSuite."""
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    mismatch = validate(
        Solution(
            task_id="task-A",
            language="Python",
            files=[CodeFile(path="a.py", content="X = 1\n")],
        ),
        TaskTestSuite(
            task_id="task-B",
            framework="pytest",
            files=[CodeFile(path="test_a.py", content="def test_a(): assert True\n")],
        ),
    )
    assert mismatch.passed is False
    assert mismatch.tests_total == 0
    assert any("Task ID mismatch" in err for err in mismatch.errors)

    empty_id = validate(
        Solution(
            task_id="   ",
            language="Python",
            files=[CodeFile(path="a.py", content="X = 1\n")],
        ),
        TaskTestSuite(
            task_id="task-B",
            framework="pytest",
            files=[CodeFile(path="test_a.py", content="def test_a(): assert True\n")],
        ),
    )
    assert empty_id.passed is False
    assert any("Empty task_id" in err for err in empty_id.errors)


def test_validate_framework_extension_and_empty_file_content(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Feature 4: Validate framework-to-extension compatibility and individual empty files."""
    monkeypatch.setenv("SANDBOX_USE_DOCKER", "false")
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    ext_mismatch = validate(
        Solution(
            task_id="ext-001",
            language="TypeScript",
            files=[CodeFile(path="sum.ts", content="export const sum = (a: number, b: number) => a + b;\n")],
        ),
        TaskTestSuite(
            task_id="ext-001",
            framework="pytest",
            files=[CodeFile(path="sum.test.ts", content="it('works', () => {});\n")],
        ),
    )
    assert ext_mismatch.passed is False
    assert any("does not match test files" in err for err in ext_mismatch.errors)

    empty_individual = validate(
        Solution(
            task_id="empty-file-001",
            language="Python",
            files=[
                CodeFile(path="pkg/__init__.py", content=""),
                CodeFile(path="pkg/mod.py", content="   \n  "),
            ],
        ),
        TaskTestSuite(
            task_id="empty-file-001",
            framework="pytest",
            files=[CodeFile(path="test_mod.py", content="def test_ok(): assert True\n")],
        ),
    )
    assert empty_individual.passed is False
    assert any("Empty source or test file(s)" in err and "pkg/mod.py" in err for err in empty_individual.errors)

    # Empty __init__.py alongside valid code should still pass.
    valid_pkg = validate(
        Solution(
            task_id="pkg-ok-001",
            language="Python",
            files=[
                CodeFile(path="pkg/__init__.py", content=""),
                CodeFile(path="pkg/mod.py", content="VAL = 7\n"),
            ],
        ),
        TaskTestSuite(
            task_id="pkg-ok-001",
            framework="pytest",
            files=[CodeFile(path="test_mod.py", content="from pkg.mod import VAL\n\ndef test_v(): assert VAL == 7\n")],
        ),
    )
    assert valid_pkg.passed is True


def test_validate_malformed_js_json_output(monkeypatch: pytest.MonkeyPatch) -> None:
    """Feature 5: Handle malformed JSON schemas and noisy stdout braces without crashing."""
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    sol = Solution(
        task_id="js-bad-json",
        language="TypeScript",
        files=[CodeFile(path="a.ts", content="export const x = 1;\n")],
    )
    suite = TaskTestSuite(
        task_id="js-bad-json",
        framework="vitest",
        files=[CodeFile(path="a.test.ts", content="it('x', () => {});\n")],
    )

    # Corrupted field types inside JSON payload must not raise TypeError/ValueError/IndexError.
    corrupted = {
        "numTotalTests": "not-an-int",
        "numPassedTests": None,
        "testResults": "not-a-list",
    }
    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=0,
            stdout=json.dumps(corrupted),
            stderr="",
            runtime_ms=30,
        ),
    )
    res_corrupted = validate(sol, suite)
    assert res_corrupted.passed is False
    assert any("Malformed JSON test report" in err for err in res_corrupted.errors)

    # Empty failureMessages string + noisy leading/trailing braces in stdout.
    noisy_stdout = (
        "log: {init: true}\n"
        + json.dumps(
            {
                "numTotalTests": 1,
                "numPassedTests": 0,
                "numFailedTests": 1,
                "success": False,
                "testResults": [
                    {
                        "status": "failed",
                        "assertionResults": [
                            {"status": "failed", "title": "case 1", "failureMessages": [""]}
                        ],
                    }
                ],
            }
        )
        + "\nlog: {done}\n"
    )
    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=1,
            stdout=noisy_stdout,
            stderr="",
            runtime_ms=42,
        ),
    )
    res_noisy = validate(sol, suite)
    assert res_noisy.passed is False
    assert res_noisy.tests_total == 1
    assert res_noisy.tests_passed == 0
    assert any("case 1" in err for err in res_noisy.errors)


def test_validate_test_count_consistency(monkeypatch: pytest.MonkeyPatch) -> None:
    """Feature 6: Detect and fail inconsistent test counts in Jest/Vitest and pytest."""
    monkeypatch.delenv("CODELENZ_USE_MOCK_VALIDATION", raising=False)

    sol = Solution(
        task_id="count-001",
        language="TypeScript",
        files=[CodeFile(path="a.ts", content="export const x = 1;\n")],
    )
    suite = TaskTestSuite(
        task_id="count-001",
        framework="jest",
        files=[CodeFile(path="a.test.js", content="test('x', () => {});\n")],
    )

    inconsistent_payload = {
        "numTotalTests": 2,
        "numPassedTests": 5,
        "numFailedTests": 0,
        "success": True,
        "testResults": [],
    }
    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=0,
            stdout=json.dumps(inconsistent_payload),
            stderr="",
            runtime_ms=25,
        ),
    )
    res_js = validate(sol, suite)
    assert res_js.passed is False
    assert res_js.tests_passed <= res_js.tests_total
    assert any("Inconsistent test counts" in err for err in res_js.errors)

    # Pytest reporting exit code 0 while item lines contain FAILED.
    py_sol = Solution(
        task_id="count-py-001",
        language="Python",
        files=[CodeFile(path="a.py", content="X = 1\n")],
    )
    py_suite = TaskTestSuite(
        task_id="count-py-001",
        framework="pytest",
        files=[CodeFile(path="test_a.py", content="def test_a(): assert True\n")],
    )
    monkeypatch.setattr(
        "backend.modules.validation.validator.run_in_sandbox",
        lambda **kwargs: sandbox_mod.SandboxExecutionOutput(
            exit_code=0,
            stdout="test_a.py::test_a FAILED\n=== 1 passed in 0.01s ===\n",
            stderr="",
            runtime_ms=20,
        ),
    )
    res_py = validate(py_sol, py_suite)
    assert res_py.passed is False
    assert any("Inconsistent test counts" in err for err in res_py.errors)


def test_structured_error_classification() -> None:
    """Feature 7: Classify validation errors into canonical categories."""
    assert classify_error("Timeout after 15s") == "timeout"
    assert classify_error("Unsafe file path outside sandbox: ../x.py") == "security_violation"
    assert classify_error("Task ID mismatch: solution 'a' vs test suite 'b'.") == "input_validation"
    assert classify_error("Missing test framework 'vitest': not found") == "missing_framework"
    assert classify_error("E   SyntaxError: invalid syntax") == "syntax_error"
    assert classify_error("ModuleNotFoundError: No module named 'foo'") == "import_error"
    assert classify_error("Malformed JSON test report from jest: invalid") == "malformed_output"
    assert classify_error("FAILED test_x - AssertionError: expected 1") == "assertion_failure"
    assert classify_error("ZeroDivisionError: division by zero") == "runtime_error"

    grouped = classify_errors(
        [
            "Timeout after 10s",
            "E   SyntaxError: bad",
            "FAILED test_a - AssertionError: x",
            "FAILED test_b - AssertionError: y",
        ]
    )
    assert grouped == {"timeout": 1, "syntax_error": 1, "assertion_failure": 2}


def test_sandbox_output_size_protection(monkeypatch: pytest.MonkeyPatch) -> None:
    """Feature 8: Bound noisy stdout/stderr while preserving head and tail context."""
    monkeypatch.setenv("SANDBOX_MAX_OUTPUT_CHARS", "300")

    out = run_in_sandbox(
        solution_files=[
            CodeFile(
                path="noisy.py",
                content=(
                    "def spam():\n"
                    "    print('HEAD_MARKER')\n"
                    "    for i in range(500):\n"
                    "        print(f'noise-line-{i}-' + 'x' * 40)\n"
                    "    print('TAIL_MARKER')\n"
                ),
            )
        ],
        test_files=[
            CodeFile(
                path="test_noisy.py",
                content="from noisy import spam\n\ndef test_spam():\n    spam()\n    assert True\n",
            )
        ],
        command=[sys.executable, "-m", "pytest", "-s", "-q"],
        timeout_seconds=10,
        use_docker=False,
    )
    assert out.exit_code == 0
    assert len(out.stdout) <= 300
    assert "truncated:" in out.stdout
    assert "HEAD_MARKER" in out.stdout
    assert "1 passed" in out.stdout


def test_report_runtime_analytics_and_failure_breakdown() -> None:
    """Features 9 & 10: Include runtime analytics and failure breakdown in Report.summary."""
    results = [
        ValidationResult(task_id="t1", passed=True, tests_total=4, tests_passed=4, runtime_ms=50, errors=[]),
        ValidationResult(
            task_id="t2",
            passed=False,
            tests_total=3,
            tests_passed=1,
            runtime_ms=250,
            errors=["FAILED test_x - AssertionError: mismatch"],
        ),
        ValidationResult(
            task_id="t3",
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=600,
            errors=["Timeout after 15s"],
        ),
    ]

    rt = compute_runtime_analytics(results)
    assert rt == {
        "total_ms": 900,
        "avg_ms": 300.0,
        "min_ms": 50,
        "max_ms": 600,
        "slowest_task_id": "t3",
    }

    breakdown = compute_failure_breakdown(results)
    assert breakdown == {"assertion_failure": 1, "timeout": 1}

    report = build_report(results)
    assert "Runtime: total 900ms, avg 300.0ms, min 50ms, max 600ms (slowest: t3)." in report.summary
    assert "Failures: 2 (assertion_failure: 1, timeout: 1)." in report.summary

    passing_only = [results[0]]
    clean_report = build_report(passing_only)
    assert "Runtime: total 50ms" in clean_report.summary
    assert "Failures:" not in clean_report.summary
