"""Execution sandbox for CodeLenz validation (Person 4).

Executes solution and test files inside an ephemeral workspace using:
1. Ephemeral Docker containers (`--network=none`, `--read-only`, non-root
   `--user`, CPU/memory/PID limits, dropped capabilities, `noexec,nodev,nosuid`
   `/tmp` tmpfs, and strict timeout with forced container cleanup) when
   `use_docker=True` and the Docker daemon is available.
2. A timeout-controlled subprocess runner for explicit trusted local
   development (`use_docker=False`, or `use_docker=True` ONLY when
   `SANDBOX_ALLOW_UNSAFE_SUBPROCESS=true` is explicitly set).

Security boundaries and limitations:
- Subprocess mode is NOT a security sandbox: it runs under the current OS user,
  shares the host filesystem and network stack, and on Windows has no kernel
  memory/CPU/PID caps (POSIX builds apply RLIMIT_CPU / RLIMIT_AS only).
- When `use_docker=True` and Docker is unavailable, execution is refused by
  default rather than silently downgrading to subprocess mode.
- Docker images (`SANDBOX_DOCKER_IMAGE_PYTHON`, `SANDBOX_DOCKER_IMAGE_NODE`)
  must already include `pytest`, `jest`, or `vitest` as applicable; the sandbox
  runs with `--network=none` and `--no-install` and never installs packages
  from the network.
"""

from __future__ import annotations

import logging
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path, PureWindowsPath

from backend.shared.schemas import CodeFile

logger = logging.getLogger(__name__)

DEFAULT_TIMEOUT_SECONDS = 15
DEFAULT_PYTHON_IMAGE = "python:3.11-slim"
DEFAULT_NODE_IMAGE = "node:20-slim"
DEFAULT_DOCKER_USER = "65534:65534"
DEFAULT_MAX_FILES = 100
DEFAULT_MAX_FILE_BYTES = 512 * 1024
DEFAULT_MAX_TOTAL_BYTES = 2 * 1024 * 1024
DEFAULT_MAX_OUTPUT_CHARS = 200_000


@dataclass
class SandboxExecutionOutput:
    """Raw output returned from running a solution + test suite in a sandbox."""

    exit_code: int
    stdout: str
    stderr: str
    runtime_ms: int
    timed_out: bool = False
    errors: list[str] = field(default_factory=list)


def is_docker_available() -> bool:
    """Return True if the `docker` CLI is installed and its daemon responds."""
    docker_bin = shutil.which("docker")
    if not docker_bin:
        return False
    try:
        probe = subprocess.run(
            [docker_bin, "info", "--format", "{{.ServerVersion}}"],
            capture_output=True,
            text=True,
            timeout=3,
            shell=False,
            stdin=subprocess.DEVNULL,
        )
        return probe.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def _allow_unsafe_subprocess_fallback() -> bool:
    """Return True only when trusted-dev subprocess fallback is explicitly enabled."""
    return os.getenv("SANDBOX_ALLOW_UNSAFE_SUBPROCESS", "").strip().lower() in {
        "1",
        "true",
        "yes",
    }


def _env_positive_int(name: str, default: int) -> int:
    """Read a positive integer setting from the environment with fallback."""
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return max(1, int(raw))
    except ValueError:
        return default


def _truncate_output(text: str, stream_name: str, max_chars: int | None = None) -> tuple[str, bool]:
    """Bound stdout/stderr size while preserving head and tail diagnostic context."""
    limit = max_chars if max_chars is not None else _env_positive_int(
        "SANDBOX_MAX_OUTPUT_CHARS", DEFAULT_MAX_OUTPUT_CHARS
    )
    if len(text) <= limit:
        return text, False

    marker_reserve = 96
    usable = max(32, limit - marker_reserve)
    head_len = usable // 2
    tail_len = usable - head_len
    omitted = len(text) - head_len - tail_len
    marker = f"\n... [{stream_name} truncated: {omitted} chars omitted] ...\n"
    return f"{text[:head_len]}{marker}{text[-tail_len:]}", True


def _validate_input_limits(files: list[CodeFile]) -> None:
    """Enforce sandbox file-count, per-file byte, and total payload byte limits."""
    max_files = _env_positive_int("SANDBOX_MAX_FILES", DEFAULT_MAX_FILES)
    max_file_bytes = _env_positive_int("SANDBOX_MAX_FILE_BYTES", DEFAULT_MAX_FILE_BYTES)
    max_total_bytes = _env_positive_int("SANDBOX_MAX_TOTAL_BYTES", DEFAULT_MAX_TOTAL_BYTES)

    if len(files) > max_files:
        raise ValueError(
            f"Sandbox input file count ({len(files)}) exceeds limit ({max_files})."
        )

    total_bytes = 0
    for code_file in files:
        file_bytes = len(code_file.content.encode("utf-8"))
        if file_bytes > max_file_bytes:
            raise ValueError(
                f"Sandbox input file '{code_file.path}' size ({file_bytes} bytes) "
                f"exceeds per-file limit ({max_file_bytes} bytes)."
            )
        total_bytes += file_bytes
        if total_bytes > max_total_bytes:
            raise ValueError(
                f"Sandbox total input size ({total_bytes} bytes) exceeds limit "
                f"({max_total_bytes} bytes)."
            )


def _validate_and_resolve_path(root: Path, raw_path: str) -> Path:
    """Resolve `raw_path` under `root`, rejecting any traversal or absolute paths."""
    if not raw_path or not raw_path.strip():
        raise ValueError("Unsafe empty file path in sandbox.")
    if "\x00" in raw_path:
        raise ValueError(f"Unsafe NUL byte in file path: {raw_path!r}")

    normalized = raw_path.replace("\\", "/")
    if normalized.startswith("/"):
        raise ValueError(f"Unsafe absolute file path outside sandbox: {raw_path}")

    win_path = PureWindowsPath(raw_path)
    if win_path.drive or win_path.is_absolute():
        raise ValueError(f"Unsafe absolute file path outside sandbox: {raw_path}")

    parts = [part for part in normalized.split("/") if part]
    if not parts or any(part in (".", "..") for part in parts):
        raise ValueError(f"Unsafe file path outside sandbox: {raw_path}")

    root_resolved = root.resolve()
    target = (root_resolved / Path(*parts)).resolve()
    if not target.is_relative_to(root_resolved):
        raise ValueError(f"Unsafe file path outside sandbox: {raw_path}")
    return target


def _stage_files(root: Path, files: list[CodeFile]) -> None:
    """Validate limits, check duplicate paths, and write files into the sandbox."""
    _validate_input_limits(files)
    seen_paths: dict[str, str] = {}

    for code_file in files:
        target = _validate_and_resolve_path(root, code_file.path)
        rel_key = target.relative_to(root.resolve()).as_posix().lower()
        if rel_key in seen_paths:
            raise ValueError(
                f"Duplicate file path in sandbox: '{code_file.path}' collides with '{seen_paths[rel_key]}'."
            )
        seen_paths[rel_key] = code_file.path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(code_file.content, encoding="utf-8")


def _ensure_world_readable_for_container(root: Path) -> None:
    """Ensure staged read-only files are readable by the non-root container user."""
    if os.name == "nt":
        return
    try:
        os.chmod(root, 0o755)
        for current, dirs, files in os.walk(root):
            cur_path = Path(current)
            for d in dirs:
                os.chmod(cur_path / d, 0o755)
            for f in files:
                os.chmod(cur_path / f, 0o644)
    except OSError:
        pass


def _infer_default_command(
    solution_files: list[CodeFile],
    test_files: list[CodeFile],
) -> list[str] | None:
    """Infer a safe default test runner command when `command` is omitted."""
    all_files = [*test_files, *solution_files]
    test_paths = [f.path.lower() for f in test_files]

    if any(path.endswith(".py") for path in test_paths):
        return [sys.executable, "-m", "pytest", "-v", "--tb=short"]

    if any(path.endswith((".ts", ".tsx", ".js", ".jsx")) for path in test_paths):
        combined_content = "\n".join(f.content for f in test_files)
        if "vitest" in combined_content or (
            shutil.which("jest") is None and shutil.which("vitest") is not None
        ):
            return ["npx", "--no-install", "vitest", "run", "--globals", "--reporter=json"]
        return ["npx", "--no-install", "jest", "--json"]

    if any(f.path.lower().endswith(".py") for f in all_files):
        return [sys.executable, "-m", "pytest", "-v", "--tb=short"]

    return None


def _select_docker_image(command: list[str], files: list[CodeFile]) -> str:
    """Pick an appropriate container image for the command/language."""
    cmd_str = " ".join(command).lower()
    if any(tok in cmd_str for tok in ("npx", "node", "vitest", "jest")):
        return os.getenv("SANDBOX_DOCKER_IMAGE_NODE", DEFAULT_NODE_IMAGE)
    if any(f.path.lower().endswith((".ts", ".tsx", ".js", ".jsx")) for f in files):
        if "pytest" not in cmd_str and "python" not in cmd_str:
            return os.getenv("SANDBOX_DOCKER_IMAGE_NODE", DEFAULT_NODE_IMAGE)
    return os.getenv("SANDBOX_DOCKER_IMAGE_PYTHON", DEFAULT_PYTHON_IMAGE)


def _adapt_command_for_docker(command: list[str]) -> list[str]:
    """Translate host-specific executable paths (e.g. venv python) for container use."""
    adapted = list(command)
    if adapted and adapted[0] == sys.executable:
        adapted[0] = "python"
    if "pytest" in adapted and "no:cacheprovider" not in adapted:
        adapted.extend(["-p", "no:cacheprovider"])
    return adapted


def _build_sanitized_env(temp_dir: str) -> dict[str, str]:
    """Build a minimal environment for subprocess execution with secrets stripped."""
    env: dict[str, str] = {
        "PATH": os.environ.get("PATH", ""),
        "HOME": temp_dir,
        "TMP": temp_dir,
        "TEMP": temp_dir,
        "TMPDIR": temp_dir,
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONNOUSERSITE": "1",
        "CI": "true",
        "NO_COLOR": "1",
    }
    for key in ("SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "LANG", "LC_ALL"):
        val = os.environ.get(key)
        if val:
            env[key] = val
    return env


def _decode_stream(raw: str | bytes | None) -> str:
    """Safely convert subprocess stdout/stderr (str, bytes, or None) to str."""
    if raw is None:
        return ""
    if isinstance(raw, bytes):
        return raw.decode("utf-8", errors="replace")
    return raw


def _posix_resource_limiter(timeout_seconds: int) -> object | None:
    """Return a preexec_fn on POSIX platforms to cap CPU time and memory."""
    if os.name == "nt":
        return None
    try:
        import resource  # type: ignore[import-not-found]
    except ImportError:
        return None

    cpu_limit = max(1, timeout_seconds + 1)
    mem_limit_bytes = 512 * 1024 * 1024  # 512 MiB address space cap

    def _apply_limits() -> None:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit, cpu_limit))
        if hasattr(resource, "RLIMIT_AS"):
            try:
                resource.setrlimit(resource.RLIMIT_AS, (mem_limit_bytes, mem_limit_bytes))
            except (OSError, ValueError):
                pass

    return _apply_limits


def _run_in_docker(
    workspace: Path,
    command: list[str],
    files: list[CodeFile],
    timeout_seconds: int,
    start: float,
) -> SandboxExecutionOutput:
    """Execute the command inside an isolated ephemeral Docker container.

    The configured image must already contain the required test runner
    (`pytest`, `jest`, or `vitest`), as networking is disabled (`--network=none`)
    and no dependencies are installed inside the sandbox.
    """
    docker_bin = shutil.which("docker")
    if not docker_bin:
        raise RuntimeError("Docker executable not found.")

    _ensure_world_readable_for_container(workspace)
    image = _select_docker_image(command, files)
    inner_cmd = _adapt_command_for_docker(command)
    container_name = f"codelenz-sbx-{uuid.uuid4().hex[:12]}"
    cpus = os.getenv("SANDBOX_DOCKER_CPUS", "1.0")
    memory = os.getenv("SANDBOX_DOCKER_MEMORY", "256m")
    container_user = os.getenv("SANDBOX_DOCKER_USER", DEFAULT_DOCKER_USER)

    docker_cmd = [
        docker_bin,
        "run",
        "--rm",
        "--name",
        container_name,
        "--user",
        container_user,
        "--network=none",
        "--cpus",
        cpus,
        "--memory",
        memory,
        "--memory-swap",
        memory,
        "--pids-limit",
        "64",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt",
        "no-new-privileges:true",
        "--tmpfs",
        "/tmp:rw,noexec,nodev,nosuid,size=64m",
        "-e",
        "PYTHONDONTWRITEBYTECODE=1",
        "-e",
        "HOME=/tmp",
        "-w",
        "/workspace",
        "-v",
        f"{workspace.resolve()}:/workspace:ro",
        image,
        *inner_cmd,
    ]

    try:
        proc = subprocess.run(
            docker_cmd,
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            shell=False,
            stdin=subprocess.DEVNULL,
        )
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
        stdout_bounded, _ = _truncate_output(proc.stdout, "stdout")
        stderr_bounded, _ = _truncate_output(proc.stderr, "stderr")
        errors = [stderr_bounded.strip()] if proc.returncode != 0 and stderr_bounded.strip() else []
        return SandboxExecutionOutput(
            exit_code=proc.returncode,
            stdout=stdout_bounded,
            stderr=stderr_bounded,
            runtime_ms=elapsed_ms,
            timed_out=False,
            errors=errors,
        )
    except subprocess.TimeoutExpired as exc:
        cleanup_errors: list[str] = [f"Timeout after {timeout_seconds}s"]
        try:
            rm_proc = subprocess.run(
                [docker_bin, "rm", "-f", container_name],
                capture_output=True,
                text=True,
                timeout=5,
                shell=False,
                stdin=subprocess.DEVNULL,
            )
            if rm_proc.returncode != 0 and rm_proc.stderr.strip():
                logger.warning(
                    "Docker container cleanup '%s' exited with %s: %s",
                    container_name,
                    rm_proc.returncode,
                    rm_proc.stderr.strip(),
                )
        except (OSError, subprocess.SubprocessError) as rm_exc:
            logger.warning(
                "Docker container cleanup failed for '%s': %s",
                container_name,
                rm_exc,
            )
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
        stdout_bounded, _ = _truncate_output(_decode_stream(exc.stdout), "stdout")
        raw_err = _decode_stream(exc.stderr) or f"Docker sandbox execution exceeded {timeout_seconds}s timeout."
        stderr_bounded, _ = _truncate_output(raw_err, "stderr")
        return SandboxExecutionOutput(
            exit_code=124,
            stdout=stdout_bounded,
            stderr=stderr_bounded,
            runtime_ms=elapsed_ms,
            timed_out=True,
            errors=cleanup_errors,
        )


def _terminate_process_tree(proc: subprocess.Popen[str]) -> None:
    """Terminate a timed-out subprocess and its child processes."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        taskkill_bin = shutil.which("taskkill")
        if taskkill_bin:
            try:
                subprocess.run(
                    [taskkill_bin, "/F", "/T", "/PID", str(proc.pid)],
                    capture_output=True,
                    timeout=5,
                    shell=False,
                    stdin=subprocess.DEVNULL,
                )
            except (OSError, subprocess.SubprocessError):
                pass
        if proc.poll() is None:
            try:
                proc.kill()
            except OSError:
                pass
    else:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (OSError, ProcessLookupError):
            try:
                proc.kill()
            except OSError:
                pass


def _resolve_npx_no_install_tool(workspace: Path, tool_name: str) -> str | None:
    """Resolve an npx --no-install JS/TS tool locally in workspace or on PATH."""
    candidates = [
        workspace / "node_modules" / ".bin" / tool_name,
        workspace / "node_modules" / ".bin" / f"{tool_name}.cmd",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return shutil.which(tool_name)


def _is_vitest_json_command(command: list[str]) -> bool:
    """Return True when command invokes Vitest with JSON reporting enabled."""
    has_vitest = any(Path(tok).stem.lower() == "vitest" for tok in command)
    has_json = any(tok == "--reporter=json" or tok.startswith("--reporter=json") for tok in command)
    return has_vitest and has_json


def _run_in_subprocess(
    workspace: Path,
    command: list[str],
    timeout_seconds: int,
    start: float,
) -> SandboxExecutionOutput:
    """Execute the command in a timeout-controlled host subprocess (not secure isolation)."""
    if not command:
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
        return SandboxExecutionOutput(
            exit_code=1,
            stdout="",
            stderr="Empty command provided to sandbox.",
            runtime_ms=elapsed_ms,
            timed_out=False,
            errors=["Empty command provided to sandbox."],
        )

    executable = command[0]
    resolved_cmd: list[str] | None = None
    if executable == "npx" and "--no-install" in command:
        idx = command.index("--no-install")
        if idx + 1 < len(command):
            tool_name = command[idx + 1]
            resolved_tool = _resolve_npx_no_install_tool(workspace, tool_name)
            if not resolved_tool:
                elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
                msg = f"Executable not found in sandbox environment: {tool_name}"
                return SandboxExecutionOutput(
                    exit_code=127,
                    stdout="",
                    stderr=msg,
                    runtime_ms=elapsed_ms,
                    timed_out=False,
                    errors=[msg],
                )
            # Invoke the resolved binary directly so npx does not hang or probe npm in sanitized env.
            resolved_cmd = [resolved_tool, *command[idx + 2 :]]

    if resolved_cmd is None:
        if not Path(executable).is_file():
            resolved = shutil.which(executable)
            if not resolved:
                elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
                msg = f"Executable not found in sandbox environment: {executable}"
                return SandboxExecutionOutput(
                    exit_code=127,
                    stdout="",
                    stderr=msg,
                    runtime_ms=elapsed_ms,
                    timed_out=False,
                    errors=[msg],
                )
            resolved_cmd = [resolved, *command[1:]]
        else:
            resolved_cmd = list(command)

    if "pytest" in resolved_cmd and "no:cacheprovider" not in resolved_cmd:
        resolved_cmd = [*resolved_cmd, "-p", "no:cacheprovider"]

    with tempfile.TemporaryDirectory(
        prefix="codelenz_sbx_env_",
        ignore_cleanup_errors=True,
    ) as env_tmp:
        vitest_report_path: Path | None = None
        if _is_vitest_json_command(resolved_cmd) and not any(
            tok == "--outputFile" or tok.startswith("--outputFile=") for tok in resolved_cmd
        ):
            vitest_report_path = Path(env_tmp) / "vitest-report.json"
            resolved_cmd = [*resolved_cmd, f"--outputFile={vitest_report_path}"]

        safe_env = _build_sanitized_env(env_tmp)
        popen_kwargs: dict[str, object] = {
            "cwd": str(workspace),
            "env": safe_env,
            "stdout": subprocess.PIPE,
            "stderr": subprocess.PIPE,
            "text": True,
            "shell": False,
            "stdin": subprocess.DEVNULL,
        }
        if os.name == "nt":
            popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            popen_kwargs["start_new_session"] = True
            preexec_fn = _posix_resource_limiter(timeout_seconds)
            if preexec_fn is not None:
                popen_kwargs["preexec_fn"] = preexec_fn

        try:
            proc = subprocess.Popen(resolved_cmd, **popen_kwargs)  # type: ignore[arg-type]
        except OSError as exc:
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            msg = f"Failed to execute sandbox command: {exc}"
            return SandboxExecutionOutput(
                exit_code=127,
                stdout="",
                stderr=msg,
                runtime_ms=elapsed_ms,
                timed_out=False,
                errors=[msg],
            )

        try:
            stdout_text, stderr_text = proc.communicate(timeout=timeout_seconds)
            if vitest_report_path is not None and vitest_report_path.is_file():
                try:
                    report_json = vitest_report_path.read_text(encoding="utf-8", errors="replace").strip()
                    if report_json:
                        stdout_text = report_json
                except OSError:
                    pass
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            stdout_bounded, _ = _truncate_output(stdout_text, "stdout")
            stderr_bounded, _ = _truncate_output(stderr_text, "stderr")
            errors = [stderr_bounded.strip()] if proc.returncode != 0 and stderr_bounded.strip() else []
            return SandboxExecutionOutput(
                exit_code=proc.returncode,
                stdout=stdout_bounded,
                stderr=stderr_bounded,
                runtime_ms=elapsed_ms,
                timed_out=False,
                errors=errors,
            )
        except subprocess.TimeoutExpired as exc:
            _terminate_process_tree(proc)
            try:
                rem_out, rem_err = proc.communicate(timeout=2)
            except (OSError, subprocess.SubprocessError):
                rem_out, rem_err = "", ""
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            stdout_final, _ = _truncate_output(_decode_stream(exc.stdout) or rem_out, "stdout")
            raw_stderr = (
                _decode_stream(exc.stderr)
                or rem_err
                or f"Sandbox execution exceeded {timeout_seconds}s timeout."
            )
            stderr_final, _ = _truncate_output(raw_stderr, "stderr")
            return SandboxExecutionOutput(
                exit_code=124,
                stdout=stdout_final,
                stderr=stderr_final,
                runtime_ms=elapsed_ms,
                timed_out=True,
                errors=[f"Timeout after {timeout_seconds}s"],
            )


def run_in_sandbox(
    solution_files: list[CodeFile],
    test_files: list[CodeFile],
    command: list[str] | None = None,
    timeout_seconds: int = 15,
    use_docker: bool = False,
) -> SandboxExecutionOutput:
    """Execute solution and test files inside an ephemeral sandbox with timeout.

    When `use_docker=True`, Docker isolation is required: if the Docker daemon
    is unavailable, execution is refused by default rather than silently
    downgrading security. Subprocess fallback under `use_docker=True` only runs
    when `SANDBOX_ALLOW_UNSAFE_SUBPROCESS=true` is explicitly set for trusted
    local development. Calling with `use_docker=False` runs the host subprocess
    mode directly (for trusted development/testing only; not a security sandbox).
    """
    effective_timeout = max(1, int(timeout_seconds))
    start = time.perf_counter()
    all_files = [*solution_files, *test_files]

    with tempfile.TemporaryDirectory(
        prefix="codelenz_sandbox_",
        ignore_cleanup_errors=True,
    ) as tmp_dir:
        root = Path(tmp_dir)
        _stage_files(root, all_files)

        if not all_files and command is None:
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            return SandboxExecutionOutput(
                exit_code=1,
                stdout="",
                stderr="No solution or test files provided for sandbox execution.",
                runtime_ms=elapsed_ms,
                timed_out=False,
                errors=["No solution or test files provided for sandbox execution."],
            )

        effective_cmd = command if command is not None else _infer_default_command(solution_files, test_files)
        if effective_cmd is None:
            elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
            return SandboxExecutionOutput(
                exit_code=1,
                stdout="",
                stderr="Unable to determine test runner command for provided files.",
                runtime_ms=elapsed_ms,
                timed_out=False,
                errors=["Unable to determine test runner command for provided files."],
            )

        if use_docker:
            if is_docker_available():
                return _run_in_docker(
                    workspace=root,
                    command=effective_cmd,
                    files=all_files,
                    timeout_seconds=effective_timeout,
                    start=start,
                )
            if not _allow_unsafe_subprocess_fallback():
                elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))
                msg = (
                    "Docker sandbox is unavailable and unsafe subprocess fallback is disabled. "
                    "Start Docker or set SANDBOX_ALLOW_UNSAFE_SUBPROCESS=true for trusted development use only."
                )
                logger.warning(msg)
                return SandboxExecutionOutput(
                    exit_code=1,
                    stdout="",
                    stderr=msg,
                    runtime_ms=elapsed_ms,
                    timed_out=False,
                    errors=[msg],
                )
            logger.warning(
                "Docker daemon is unavailable; running trusted-dev subprocess mode because "
                "SANDBOX_ALLOW_UNSAFE_SUBPROCESS=true is set (NOT isolated against host file/network access)."
            )

        return _run_in_subprocess(
            workspace=root,
            command=effective_cmd,
            timeout_seconds=effective_timeout,
            start=start,
        )
