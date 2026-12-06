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
from pathlib import Path
from typing import Any

from backend.modules.validation.sandbox import SandboxExecutionOutput, run_in_sandbox
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import CodeFile, Solution, TestSuite, ValidationResult

_PYTEST_SUMMARY_TOKEN_RE = re.compile(
    r"(\d+)\s+(passed|failed|errors?|skipped|xfailed|xpassed)\b",
    re.IGNORECASE,
)
_PYTEST_ITEM_LINE_RE = re.compile(
    r"^.+::.+\s+(PASSED|FAILED|ERROR|SKIPPED|XFAIL|XPASS)\b",
    re.MULTILINE,
)

_PYTHON_EXTENSIONS = {".py"}
_JS_TS_EXTENSIONS = {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"}

ERROR_CATEGORIES: tuple[str, ...] = (
    "timeout",
    "security_violation",
    "input_validation",
    "missing_framework",
    "syntax_error",
    "import_error",
    "malformed_output",
    "assertion_failure",
    "runtime_error",
    "unknown",
)


def classify_error(error: str) -> str:
    """Classify a validation error message into a canonical error category."""
    text = (error or "").strip().lower()
    if not text:
        return "unknown"
    if "timeout" in text or "timed out" in text:
        return "timeout"
    if any(
        kw in text
        for kw in (
            "unsafe",
            "duplicate file path",
            "unsafe subprocess fallback is disabled",
            "docker sandbox is unavailable",
        )
    ):
        return "security_violation"
    if any(
        kw in text
        for kw in (
            "task id mismatch",
            "empty task_id",
            "no solution files",
            "no runnable test files",
            "empty source or test file",
            "does not match test files",
            "exceeds limit",
            "exceeds per-file limit",
        )
    ):
        return "input_validation"
    if "missing test framework" in text or "unsupported test framework" in text:
        return "missing_framework"
    if any(
        kw in text
        for kw in ("syntaxerror", "indentationerror", "taberror", "unexpected token", "syntax error")
    ):
        return "syntax_error"
    if any(
        kw in text
        for kw in (
            "importerror",
            "modulenotfounderror",
            "cannot find module",
            "err_module_not_found",
            "failed to resolve import",
        )
    ):
        return "import_error"
    if any(
        kw in text
        for kw in (
            "malformed json",
            "without valid json test output",
            "inconsistent test counts",
            "no tests were collected",
            "no tests were executed",
        )
    ):
        return "malformed_output"
    if any(
        kw in text
        for kw in (
            "assertionerror",
            "failed ",
            "expected ",
            "toequal",
            "tobe",
            "were skipped",
            "all tests must pass",
        )
    ):
        return "assertion_failure"
    if any(
        kw in text
        for kw in (
            "error",
            "exception",
            "traceback",
            "exited with code",
        )
    ):
        return "runtime_error"
    return "unknown"


def classify_errors(errors: list[str]) -> dict[str, int]:
    """Count occurrences of each canonical error category in an error list."""
    counts: dict[str, int] = {}
    for err in errors:
        category = classify_error(err)
        counts[category] = counts.get(category, 0) + 1
    return counts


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
        return ["npx", "--no-install", "vitest", "run", "--globals", "--reporter=json"]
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

    item_statuses = [m.group(1).upper() for m in _PYTEST_ITEM_LINE_RE.finditer(output.stdout)]
    inconsistent_counts = False
    if tests_passed > tests_total:
        inconsistent_counts = True
        errors.append(
            f"Inconsistent test counts from pytest: passed ({tests_passed}) exceeds total ({tests_total})."
        )
    elif output.exit_code == 0 and any(st in ("FAILED", "ERROR") for st in item_statuses):
        inconsistent_counts = True
        errors.append(
            "Inconsistent test counts from pytest: failing test items reported despite exit code 0."
        )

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
        and not inconsistent_counts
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
        tests_passed=min(tests_passed, tests_total),
        runtime_ms=output.runtime_ms,
        errors=errors,
    )


def _extract_json_payload(stdout: str) -> dict[str, Any] | None:
    """Locate and parse a Jest/Vitest JSON object from noisy stdout."""
    text = stdout.strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    decoder = json.JSONDecoder()
    candidates: list[dict[str, Any]] = []
    idx = 0
    while idx < len(text):
        brace_pos = text.find("{", idx)
        if brace_pos == -1:
            break
        try:
            obj, end_idx = decoder.raw_decode(text, brace_pos)
            if isinstance(obj, dict):
                if "numTotalTests" in obj or "testResults" in obj or "success" in obj:
                    return obj
                candidates.append(obj)
            idx = max(brace_pos + 1, end_idx)
        except json.JSONDecodeError:
            idx = brace_pos + 1

    return candidates[-1] if candidates else None


def _safe_non_negative_int(value: Any) -> int | None:
    """Safely convert JSON numeric count fields into a non-negative int."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, float):
        if value >= 0 and value.is_integer():
            return int(value)
        return None
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return None


def _first_non_empty_line(value: Any) -> str:
    """Return the first non-empty line from an arbitrary JSON error value."""
    if value is None:
        return ""
    for line in str(value).splitlines():
        cleaned = line.strip()
        if cleaned:
            return cleaned
    return ""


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

    raw_total = payload.get("numTotalTests")
    raw_passed = payload.get("numPassedTests")
    raw_failed = payload.get("numFailedTests")
    raw_suites = payload.get("testResults")

    tests_total = _safe_non_negative_int(raw_total) if raw_total is not None else 0
    tests_passed = _safe_non_negative_int(raw_passed) if raw_passed is not None else 0
    tests_failed = _safe_non_negative_int(raw_failed) if raw_failed is not None else None

    schema_errors: list[str] = []
    if raw_total is None and raw_passed is None and raw_suites is None:
        schema_errors.append(f"Malformed JSON test report from {framework}: missing test summary fields.")
    if tests_total is None:
        schema_errors.append(f"Malformed JSON test report from {framework}: invalid numTotalTests.")
        tests_total = 0
    if tests_passed is None:
        schema_errors.append(f"Malformed JSON test report from {framework}: invalid numPassedTests.")
        tests_passed = 0
    if raw_failed is not None and tests_failed is None:
        schema_errors.append(f"Malformed JSON test report from {framework}: invalid numFailedTests.")
    if raw_suites is not None and not isinstance(raw_suites, list):
        schema_errors.append(f"Malformed JSON test report from {framework}: testResults must be a list.")
        raw_suites = []

    if schema_errors:
        return ValidationResult(
            task_id=task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=output.runtime_ms,
            errors=schema_errors,
        )

    errors: list[str] = []
    counted_assertions = 0
    counted_passed_assertions = 0

    for suite in raw_suites or []:
        if not isinstance(suite, dict):
            errors.append(f"Malformed JSON test report from {framework}: suite entry is not an object.")
            continue
        assertions = suite.get("assertionResults")
        if assertions is not None and not isinstance(assertions, list):
            errors.append(
                f"Malformed JSON test report from {framework}: assertionResults must be a list."
            )
            assertions = []
        for assertion in assertions or []:
            if not isinstance(assertion, dict):
                continue
            counted_assertions += 1
            status = str(assertion.get("status") or "").lower()
            if status == "passed":
                counted_passed_assertions += 1
            elif status == "failed":
                title = assertion.get("fullName") or assertion.get("title") or "unnamed test"
                raw_msgs = assertion.get("failureMessages")
                first_msg = ""
                if isinstance(raw_msgs, list) and raw_msgs:
                    first_msg = _first_non_empty_line(raw_msgs[0])
                elif isinstance(raw_msgs, str):
                    first_msg = _first_non_empty_line(raw_msgs)
                errors.append(f"{title}: {first_msg or 'Test assertion failed'}")
        suite_msg = _first_non_empty_line(suite.get("message"))
        if suite.get("status") == "failed" and suite_msg and not assertions:
            errors.append(suite_msg)

    inconsistent_counts = False
    if tests_passed > tests_total:
        inconsistent_counts = True
        errors.append(
            f"Inconsistent test counts from {framework}: passed ({tests_passed}) exceeds total ({tests_total})."
        )
    elif tests_failed is not None and tests_passed + tests_failed > tests_total:
        inconsistent_counts = True
        errors.append(
            f"Inconsistent test counts from {framework}: passed ({tests_passed}) + failed ({tests_failed}) "
            f"exceeds total ({tests_total})."
        )
    elif counted_assertions > 0 and counted_assertions > tests_total:
        inconsistent_counts = True
        errors.append(
            f"Inconsistent test counts from {framework}: assertion count ({counted_assertions}) "
            f"exceeds total ({tests_total})."
        )

    raw_success = payload.get("success")
    if raw_success is True and (tests_passed < tests_total or (tests_failed or 0) > 0):
        inconsistent_counts = True
        errors.append(
            f"Inconsistent test counts from {framework}: success=true despite non-passing tests."
        )

    if output.exit_code != 0 and not errors and output.stderr.strip():
        errors.append(output.stderr.strip().splitlines()[-1])

    success = bool(raw_success) if isinstance(raw_success, bool) else False
    passed = (
        success
        and not inconsistent_counts
        and output.exit_code == 0
        and tests_total > 0
        and tests_passed == tests_total
    )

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
        tests_passed=min(tests_passed, tests_total),
        runtime_ms=output.runtime_ms,
        errors=errors,
    )


def _find_empty_files(files: list[CodeFile]) -> list[str]:
    """Return paths of non-package files whose content is empty or whitespace-only."""
    empty: list[str] = []
    for code_file in files:
        if Path(code_file.path).name == "__init__.py":
            continue
        if not code_file.content.strip():
            empty.append(code_file.path)
    return empty


def _check_framework_extension_compatibility(framework: str, test_files: list[CodeFile]) -> str | None:
    """Verify test file extensions match the requested test framework."""
    fw = framework.strip().lower()
    exts = {Path(f.path).suffix.lower() for f in test_files if Path(f.path).suffix}
    if not exts:
        return None
    if fw == "pytest" and not (exts & _PYTHON_EXTENSIONS):
        return f"Test framework 'pytest' does not match test files ({', '.join(sorted(exts))})."
    if fw in ("vitest", "jest") and not (exts & _JS_TS_EXTENSIONS):
        return f"Test framework '{fw}' does not match test files ({', '.join(sorted(exts))})."
    return None


def validate(solution: Solution, tests: TestSuite) -> ValidationResult:
    """Validate a Solution against an independent TestSuite."""
    if os.getenv("CODELENZ_USE_MOCK_VALIDATION", "").strip().lower() == "true":
        return _load_mock_validation_result(solution.task_id, tests)

    if not solution.task_id.strip() or not tests.task_id.strip():
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=["Empty task_id in Solution or TestSuite."],
        )

    if solution.task_id != tests.task_id:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=[
                f"Task ID mismatch: solution '{solution.task_id}' vs test suite '{tests.task_id}'."
            ],
        )

    if not solution.files:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=["No solution files provided in Solution."],
        )

    if not tests.files:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=["No runnable test files provided in TestSuite."],
        )

    empty_files = _find_empty_files([*solution.files, *tests.files])
    if empty_files:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=[f"Empty source or test file(s) detected: {', '.join(empty_files)}."],
        )

    if all(not f.content.strip() for f in solution.files):
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=["No solution files provided in Solution."],
        )

    if all(not f.content.strip() for f in tests.files):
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

    ext_mismatch = _check_framework_extension_compatibility(tests.framework, tests.files)
    if ext_mismatch is not None:
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=0,
            errors=[ext_mismatch],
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

    fw = tests.framework.strip().lower()
    effective_fw = fw

    if not output.timed_out and _is_missing_framework_output(output, fw) and fw == "jest":
        vitest_cmd = _resolve_command("vitest", solution.language)
        if vitest_cmd is not None:
            try:
                retry_output = run_in_sandbox(
                    solution_files=solution.files,
                    test_files=tests.files,
                    command=vitest_cmd,
                    timeout_seconds=timeout_seconds,
                    use_docker=use_docker,
                )
            except ValueError:
                retry_output = None
            if retry_output is not None and (
                retry_output.timed_out or not _is_missing_framework_output(retry_output, "vitest")
            ):
                output = retry_output
                effective_fw = "vitest"

    if not output.timed_out and _is_missing_framework_output(output, effective_fw):
        detail = output.stderr.strip() or (output.errors[0] if output.errors else "runner unavailable")
        return ValidationResult(
            task_id=solution.task_id,
            passed=False,
            tests_total=0,
            tests_passed=0,
            runtime_ms=output.runtime_ms,
            errors=[f"Missing test framework '{tests.framework}': {detail}"],
        )

    if effective_fw in ("vitest", "jest"):
        return _parse_js_json_output(solution.task_id, effective_fw, output)
    return _parse_pytest_output(solution.task_id, output)
