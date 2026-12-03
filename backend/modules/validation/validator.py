"""Validator implementation (Person 4).

Executes a candidate Solution against an independent TestSuite inside
`sandbox.run_in_sandbox`, parses structured test runner outputs (pytest,
Vitest, Jest), and handles timeouts, invalid code, missing frameworks,
empty inputs, and optional mock fallback mode.
"""

from __future__ import annotations

import json
import os
import re
import sys
from typing import Any

from backend.modules.validation.sandbox import SandboxExecutionOutput, run_in_sandbox
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import Solution, TestSuite, ValidationResult

_PYTEST_SUMMARY_TOKEN_RE = re.compile(
    r"(\d+)\s+(passed|failed|errors?|skipped|xfailed|xpassed)\b",
    re.IGNORECASE,
)
_PYTEST_ITEM_LINE_RE = re.compile(
    r"^.+::.+\s+(PASSED|FAILED|ERROR|SKIPPED|XFAIL|XPASS)\b",
    re.MULTILINE,
)


def _env_timeout_seconds() -> int:
    raw = os.getenv("SANDBOX_TIMEOUT_SECONDS", "15")
    try:
        return max(1, int(raw))
    except ValueError:
        return 15


def _env_use_docker() -> bool:
    raw = os.getenv("SANDBOX_USE_DOCKER", "true").strip().lower()
    return raw in {"1", "true", "yes", "auto"}


def _load_mock_validation_result(task_id: str, tests: TestSuite) -> ValidationResult:
    """Return mock validation fixture entry when mock mode is explicitly enabled."""
    raw_results = load_mock_json("validation_results.json")
    for item in raw_results:
        if item.get("task_id") == task_id:
            return ValidationResult.model_validate(item)

    return ValidationResult(
        task_id=task_id,
        passed=True,
        tests_total=max(1, len(tests.files)),
        tests_passed=max(1, len(tests.files)),
        runtime_ms=125,
        errors=[],
    )


def _resolve_command(framework: str, language: str) -> list[str] | None:
    """Map TestSuite framework/language to a sandbox test runner command."""
    fw = framework.strip().lower()
    lang = language.strip().lower()

    if fw == "pytest" or (not fw and lang == "python"):
        return [sys.executable, "-m", "pytest", "-v", "--tb=short"]
    if fw == "vitest":
        return ["npx", "--no-install", "vitest", "run", "--reporter=json"]
    if fw == "jest":
        return ["npx", "--no-install", "jest", "--json"]
    return None


def _is_missing_framework_output(output: SandboxExecutionOutput, framework: str) -> bool:
    """Detect whether sandbox execution failed because the test runner is missing."""
    combined = f"{output.stdout}\n{output.stderr}\n" + "\n".join(output.errors)
    lower = combined.lower()
    fw = framework.strip().lower()

    if output.exit_code == 127:
        return True
    missing_markers = (
        "no module named pytest",
        "executable not found in sandbox environment",
        "could not determine executable to run",
        f"cannot find module '{fw}'",
        f"cannot find package '{fw}'",
        f"'{fw}' is not recognized",
        f"{fw}: not found",
        f"{fw}: command not found",
        "npm error could not determine executable",
    )
    return any(marker in lower for marker in missing_markers)


def _extract_pytest_errors(output: SandboxExecutionOutput) -> list[str]:
    """Extract concise, informative error lines from pytest stdout/stderr."""
    errors: list[str] = []
    seen: set[str] = set()

    def _add(msg: str) -> None:
        cleaned = msg.strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            errors.append(cleaned)

    lines = output.stdout.splitlines()
    in_summary = False
    for line in lines:
        stripped = line.strip()
        if "short test summary info" in stripped.lower():
            in_summary = True
            continue
        if in_summary:
            if stripped.startswith("=") and stripped.endswith("="):
                in_summary = False
            elif stripped:
                _add(stripped)
        elif stripped.startswith(("FAILED ", "ERROR ", "E   ")):
            _add(stripped)
        elif any(
            err_kw in stripped
            for err_kw in (
                "SyntaxError:",
                "IndentationError:",
                "ImportError:",
                "ModuleNotFoundError:",
                "NameError:",
            )
        ):
            _add(stripped)

    if not errors and output.stderr.strip():
        for line in output.stderr.strip().splitlines()[-5:]:
            _add(line)

    if not errors and output.exit_code != 0:
        tail = [ln.strip() for ln in lines if ln.strip()][-5:]
        if tail:
            _add(" | ".join(tail))
        else:
            _add(f"pytest exited with code {output.exit_code}")

    return errors


def _parse_pytest_output(
    task_id: str,
    output: SandboxExecutionOutput,
) -> ValidationResult:
    """Parse pytest verbose output into a ValidationResult."""
    if output.timed_out:
        return ValidationResult(
            task_id=task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=output.runtime_ms,
            errors=output.errors or ["Sandbox execution timed out."],
        )

    counts: dict[str, int] = {
        "passed": 0,
        "failed": 0,
        "error": 0,
        "skipped": 0,
        "xfailed": 0,
        "xpassed": 0,
    }

    # Pytest prints its final summary near the end; use the last matching summary line.
    summary_lines = [
        line
        for line in output.stdout.splitlines()
        if "===" in line and _PYTEST_SUMMARY_TOKEN_RE.search(line)
    ]
    if summary_lines:
        for num_str, label in _PYTEST_SUMMARY_TOKEN_RE.findall(summary_lines[-1]):
            key = "error" if label.lower().startswith("error") else label.lower()
            if key in counts:
                counts[key] += int(num_str)
    else:
        for match in _PYTEST_ITEM_LINE_RE.finditer(output.stdout):
            status = match.group(1).upper()
            if status == "PASSED":
                counts["passed"] += 1
            elif status == "FAILED":
                counts["failed"] += 1
            elif status == "ERROR":
                counts["error"] += 1
            elif status == "SKIPPED":
                counts["skipped"] += 1

    tests_passed = counts["passed"] + counts["xpassed"]
    tests_total = sum(counts.values())
    errors = _extract_pytest_errors(output) if output.exit_code != 0 else []

    if not errors and output.exit_code != 0 and output.errors:
        errors.extend(output.errors)

    if tests_total == 0 and output.exit_code == 0:
        errors.append("No tests were collected or executed by pytest.")
    elif counts["skipped"] > 0:
        errors.append(
            f"{counts['skipped']} test(s) were skipped; all tests must execute and pass."
        )
    elif output.exit_code == 0 and tests_passed < tests_total:
        errors.append(
            f"Only {tests_passed} of {tests_total} tests passed; all tests must pass."
        )

    passed = (
        output.exit_code == 0
        and tests_total > 0
        and tests_passed == tests_total
        and counts["failed"] == 0
        and counts["error"] == 0
        and counts["skipped"] == 0
    )

    return ValidationResult(
        task_id=task_id,
        passed=passed,
        tests_total=tests_total,
        tests_passed=tests_passed,
        runtime_ms=output.runtime_ms,
        errors=errors,
    )


def _extract_json_payload(stdout: str) -> dict[str, Any] | None:
    """Locate and parse a Jest/Vitest JSON object from stdout."""
    text = stdout.strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    first_brace = text.find("{")
    last_brace = text.rfind("}")
    if first_brace != -1 and last_brace > first_brace:
        candidate = text[first_brace : last_brace + 1]
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            return None
    return None


def _parse_js_json_output(
    task_id: str,
    framework: str,
    output: SandboxExecutionOutput,
) -> ValidationResult:
    """Parse Vitest/Jest JSON reporter output into a ValidationResult."""
    if output.timed_out:
        return ValidationResult(
            task_id=task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=output.runtime_ms,
            errors=output.errors or ["Sandbox execution timed out."],
        )

    payload = _extract_json_payload(output.stdout)
    if payload is None:
        err_lines = [ln.strip() for ln in output.stderr.splitlines() if ln.strip()][-5:]
        if not err_lines:
            err_lines = [ln.strip() for ln in output.stdout.splitlines() if ln.strip()][-5:]
        errors = err_lines or [
            f"{framework} exited with code {output.exit_code} without valid JSON test output."
        ]
        return ValidationResult(
            task_id=task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=output.runtime_ms,
            errors=errors,
        )

    tests_total = max(0, int(payload.get("numTotalTests", 0)))
    tests_passed = max(0, int(payload.get("numPassedTests", 0)))
    errors: list[str] = []

    for suite in payload.get("testResults", []):
        if not isinstance(suite, dict):
            continue
        for assertion in suite.get("assertionResults", []):
            if not isinstance(assertion, dict):
                continue
            if assertion.get("status") == "failed":
                title = assertion.get("fullName") or assertion.get("title") or "unnamed test"
                msgs = assertion.get("failureMessages") or []
                first_msg = str(msgs[0]).splitlines()[0].strip() if msgs else "Test assertion failed"
                errors.append(f"{title}: {first_msg}")
        suite_msg = suite.get("message")
        if suite.get("status") == "failed" and suite_msg and not suite.get("assertionResults"):
            errors.append(str(suite_msg).splitlines()[0].strip())

    if output.exit_code != 0 and not errors and output.stderr.strip():
        errors.append(output.stderr.strip().splitlines()[-1])

    success = bool(payload.get("success", False))
    passed = success and output.exit_code == 0 and tests_total > 0 and tests_passed == tests_total

    if tests_total == 0 and output.exit_code == 0:
        errors.append(f"No tests were executed by {framework}.")
    elif output.exit_code == 0 and tests_passed < tests_total and not errors:
        errors.append(
            f"Only {tests_passed} of {tests_total} tests passed in {framework}; all tests must pass."
        )

    return ValidationResult(
        task_id=task_id,
        passed=passed,
        tests_total=tests_total,
        tests_passed=tests_passed,
        runtime_ms=output.runtime_ms,
        errors=errors,
    )


def validate(solution: Solution, tests: TestSuite) -> ValidationResult:
    """Validate a Solution against an independent TestSuite."""
    if os.getenv("CODELENZ_USE_MOCK_VALIDATION", "").strip().lower() == "true":
        return _load_mock_validation_result(solution.task_id, tests)

    if not solution.files:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=["No solution files provided in Solution."],
        )

    if not tests.files or all(not f.content.strip() for f in tests.files):
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=["No runnable test files provided in TestSuite."],
        )

    command = _resolve_command(tests.framework, solution.language)
    if command is None:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=[f"Unsupported test framework: '{tests.framework}'."],
        )

    timeout_seconds = _env_timeout_seconds()
    use_docker = _env_use_docker()

    try:
        output = run_in_sandbox(
            solution_files=solution.files,
            test_files=tests.files,
            command=command,
            timeout_seconds=timeout_seconds,
            use_docker=use_docker,
        )
    except ValueError as exc:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=[str(exc)],
        )

    if not output.timed_out and _is_missing_framework_output(output, tests.framework):
        detail = output.stderr.strip() or (output.errors[0] if output.errors else "runner unavailable")
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=output.runtime_ms,
            errors=[f"Missing test framework '{tests.framework}': {detail}"],
        )

    fw = tests.framework.strip().lower()
    if fw in ("vitest", "jest"):
        return _parse_js_json_output(solution.task_id, fw, output)
    return _parse_pytest_output(solution.task_id, output)
