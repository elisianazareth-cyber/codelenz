"""Safe, cached source snapshot using the Repo Analyzer's URL/path rules."""
import os
import subprocess
import tempfile
from pathlib import Path
from threading import Lock
from dotenv import load_dotenv
from backend.modules.repo_analyzer.parsers import parse_github_url, should_skip_path

_cache: dict[tuple[str, str], dict[str, str]] = {}
_lock = Lock()

def get_repo_files(repo_url: str) -> tuple[str, dict[str, str]]:
    load_dotenv()
    _, _, canonical = parse_github_url(repo_url)
    token = os.getenv("GITHUB_TOKEN", "").strip()
    clone_url = canonical.replace("https://", f"https://x-access-token:{token}@", 1) if token else canonical
    with tempfile.TemporaryDirectory(prefix="codelenz_insights_") as tmp:
        target = Path(tmp) / "repo"
        try:
            subprocess.run(["git", "clone", "--depth", "1", "--quiet", clone_url, str(target)], check=True, capture_output=True, text=True, timeout=45)
            commit = subprocess.run(["git", "-C", str(target), "rev-parse", "HEAD"], check=True, capture_output=True, text=True, timeout=5).stdout.strip()
        except FileNotFoundError as exc:
            raise RuntimeError("tool unavailable: git is not installed") from exc
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError("Repository fetch timed out") from exc
        except subprocess.CalledProcessError as exc:
            raise RuntimeError("Repository fetch failed; verify the GitHub URL and access token") from exc
        key = (canonical.lower(), commit)
        with _lock:
            if key in _cache:
                return commit, dict(_cache[key])
        files: dict[str, str] = {}
        for path in target.rglob("*"):
            if not path.is_file():
                continue
            rel = path.relative_to(target).as_posix()
            if should_skip_path(rel):
                continue
            try:
                content = path.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            files[rel] = content
        with _lock:
            _cache[key] = files
        return commit, files
