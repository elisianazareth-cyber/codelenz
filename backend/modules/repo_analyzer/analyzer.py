"""Repository Analyzer implementation (Person 1).

Inspects a GitHub repository via the GitHub REST API (using optional GITHUB_TOKEN
from .env) with shallow `git clone --depth 1` fallback, detects languages and
frameworks/dependencies, builds structure & purpose summaries, and falls back to
mock data if live inspection fails in non-strict mode.
"""

from __future__ import annotations

import base64
import logging
import os
import subprocess
import tempfile
from pathlib import Path

import httpx
from dotenv import load_dotenv

from backend.modules.repo_analyzer.exceptions import (
    PrivateOrMissingRepoError,
    RateLimitExceededError,
    RepoAnalyzerError,
    RepoTooLargeError,
)
from backend.modules.repo_analyzer.parsers import (
    MANIFEST_FILENAMES,
    build_purpose_summary,
    build_structure_summary,
    detect_languages,
    parse_dependencies_from_manifests,
    parse_github_url,
    should_skip_path,
)
from backend.shared.mocks import load_mock_json
from backend.shared.schemas import RepoAnalysis

logger = logging.getLogger(__name__)

MAX_REPO_SIZE_KB = 500_000  # 500 MB guard for huge repos
MAX_TREE_FILES = 25_000
MAX_MANIFEST_FILES = 12
REQUEST_TIMEOUT_SEC = 15.0
CLONE_TIMEOUT_SEC = 45


def _github_headers(token: str | None) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "CodeLenz-RepoAnalyzer/0.1",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _handle_github_error(response: httpx.Response, repo_url: str) -> None:
    if response.status_code == 404:
        raise PrivateOrMissingRepoError(
            f"Repository '{repo_url}' was not found or is private. "
            "Set GITHUB_TOKEN in .env if accessing a private repository."
        )
    if response.status_code == 401:
        raise PrivateOrMissingRepoError(
            "GitHub authentication failed (401). Check your GITHUB_TOKEN in .env."
        )
    if response.status_code == 403:
        remaining = response.headers.get("X-RateLimit-Remaining")
        body_lower = response.text.lower()
        if remaining == "0" or "rate limit" in body_lower:
            reset_at = response.headers.get("X-RateLimit-Reset", "soon")
            raise RateLimitExceededError(
                f"GitHub API rate limit exceeded (resets at {reset_at}). "
                "Add GITHUB_TOKEN to .env for higher limits."
            )
        raise PrivateOrMissingRepoError(
            f"Access forbidden for '{repo_url}'. Provide GITHUB_TOKEN in .env if private."
        )
    if response.status_code >= 400:
        raise RepoAnalyzerError(
            f"GitHub API returned HTTP {response.status_code} for '{repo_url}'."
        )


def _fetch_file_via_api(
    client: httpx.Client, owner: str, repo: str, path: str, headers: dict[str, str]
) -> str | None:
    url = f"https://api.github.com/repos/{owner}/{repo}/contents/{path}"
    resp = client.get(url, headers=headers)
    if resp.status_code != 200:
        return None
    payload = resp.json()
    if isinstance(payload, dict) and payload.get("encoding") == "base64":
        try:
            raw_bytes = base64.b64decode(payload.get("content", ""))
            return raw_bytes.decode("utf-8", errors="replace")
        except Exception:
            return None
    return None


def _inspect_via_github_api(
    owner: str, repo: str, canonical_url: str, token: str | None
) -> tuple[
    list[tuple[str, int]],
    dict[str, str],
    str | None,
    str | None,
    bool,
]:
    """Fetch tree, manifests, and README from the GitHub REST API."""
    headers = _github_headers(token)
    with httpx.Client(timeout=REQUEST_TIMEOUT_SEC, follow_redirects=True) as client:
        meta_resp = client.get(
            f"https://api.github.com/repos/{owner}/{repo}", headers=headers
        )
        _handle_github_error(meta_resp, canonical_url)
        meta = meta_resp.json()

        size_kb = int(meta.get("size", 0) or 0)
        max_kb = int(os.getenv("MAX_REPO_SIZE_KB", str(MAX_REPO_SIZE_KB)))
        if size_kb > max_kb:
            raise RepoTooLargeError(
                f"Repository '{canonical_url}' is {size_kb} KB, exceeding limit {max_kb} KB."
            )

        default_branch = meta.get("default_branch") or "main"
        description = meta.get("description")

        tree_resp = client.get(
            f"https://api.github.com/repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1",
            headers=headers,
        )
        _handle_github_error(tree_resp, canonical_url)
        tree_data = tree_resp.json()
        truncated = bool(tree_data.get("truncated", False))

        file_weights: list[tuple[str, int]] = []
        manifest_candidates: list[str] = []
        readme_candidate: str | None = None

        for node in tree_data.get("tree", [])[:MAX_TREE_FILES]:
            if node.get("type") != "blob":
                continue
            path = str(node.get("path", ""))
            if not path or should_skip_path(path):
                continue
            size = int(node.get("size", 1) or 1)
            file_weights.append((path, size))

            lower_name = path.rsplit("/", 1)[-1].lower()
            if lower_name in MANIFEST_FILENAMES and path.count("/") <= 2:
                manifest_candidates.append(path)
            if readme_candidate is None and lower_name in (
                "readme.md",
                "readme.rst",
                "readme.txt",
                "readme",
            ):
                readme_candidate = path

        manifests: dict[str, str] = {}
        manifest_candidates.sort(key=lambda p: (p.count("/"), len(p)))
        for m_path in manifest_candidates[:MAX_MANIFEST_FILES]:
            content = _fetch_file_via_api(client, owner, repo, m_path, headers)
            if content is not None:
                manifests[m_path] = content

        readme_text = (
            _fetch_file_via_api(client, owner, repo, readme_candidate, headers)
            if readme_candidate
            else None
        )

        return file_weights, manifests, readme_text, description, truncated


def _inspect_via_shallow_clone(
    canonical_url: str, token: str | None
) -> tuple[list[tuple[str, int]], dict[str, str], str | None]:
    """Perform a shallow `--depth 1` git clone into a temp folder and inspect files."""
    clone_url = canonical_url
    if token and canonical_url.startswith("https://"):
        clone_url = canonical_url.replace("https://", f"https://x-access-token:{token}@", 1)

    with tempfile.TemporaryDirectory(prefix="codelenz_repo_") as tmp_dir:
        target = Path(tmp_dir) / "repo"
        try:
            proc = subprocess.run(
                ["git", "clone", "--depth", "1", "--quiet", clone_url, str(target)],
                capture_output=True,
                text=True,
                timeout=CLONE_TIMEOUT_SEC,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise RepoTooLargeError(
                f"Shallow clone timed out after {CLONE_TIMEOUT_SEC}s for '{canonical_url}'."
            ) from exc
        except OSError as exc:
            raise RepoAnalyzerError(f"Unable to run git clone: {exc}") from exc

        if proc.returncode != 0:
            err = (proc.stderr or "").replace(token or "", "***").strip()
            if "authentication" in err.lower() or "not found" in err.lower():
                raise PrivateOrMissingRepoError(
                    f"Unable to clone '{canonical_url}' (private or missing repo)."
                )
            raise RepoAnalyzerError(f"git clone failed: {err or 'unknown error'}")

        file_weights: list[tuple[str, int]] = []
        manifests: dict[str, str] = {}
        readme_text: str | None = None

        for root, dirs, files in os.walk(target):
            rel_root = Path(root).relative_to(target)
            # Prune skipped directories in place to avoid scanning node_modules/.git
            dirs[:] = [
                d
                for d in dirs
                if not should_skip_path((rel_root / d).as_posix() + "/x")
            ]
            for fname in files:
                rel_path = (rel_root / fname).as_posix()
                if should_skip_path(rel_path):
                    continue
                full_path = Path(root) / fname
                try:
                    size = max(1, full_path.stat().st_size)
                except OSError:
                    size = 1
                file_weights.append((rel_path, size))

                lower_name = fname.lower()
                if (
                    lower_name in MANIFEST_FILENAMES
                    and rel_path.count("/") <= 2
                    and len(manifests) < MAX_MANIFEST_FILES
                ):
                    try:
                        manifests[rel_path] = full_path.read_text(
                            encoding="utf-8", errors="replace"
                        )
                    except OSError:
                        pass

                if readme_text is None and lower_name in (
                    "readme.md",
                    "readme.rst",
                    "readme.txt",
                    "readme",
                ):
                    try:
                        readme_text = full_path.read_text(
                            encoding="utf-8", errors="replace"
                        )
                    except OSError:
                        pass

                if len(file_weights) >= MAX_TREE_FILES:
                    break
            if len(file_weights) >= MAX_TREE_FILES:
                break

        return file_weights, manifests, readme_text


def _maybe_refine_purpose_with_llm(
    repo_name: str,
    heuristic_summary: str,
    frameworks: list[str],
    structure_summary: str,
) -> str:
    """Optionally refine purpose_summary using an OpenAI-compatible endpoint if configured."""
    api_key = os.getenv("LLM_API_KEY", "").strip()
    if not api_key:
        return heuristic_summary

    base_url = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")
    prompt = (
        f"Summarize the purpose of GitHub repository '{repo_name}' in 1-2 crisp sentences.\n"
        f"Frameworks: {', '.join(frameworks) or 'None detected'}\n"
        f"Structure: {structure_summary}\n"
        f"Draft summary: {heuristic_summary}"
    )
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.2,
                    "max_tokens": 120,
                },
            )
            if resp.status_code == 200:
                content = (
                    resp.json()
                    .get("choices", [{}])[0]
                    .get("message", {})
                    .get("content", "")
                    .strip()
                )
                if content:
                    return content
    except Exception as exc:
        logger.debug("Optional LLM purpose refinement skipped: %s", exc)
    return heuristic_summary


def analyze_repo_live(repo_url: str) -> RepoAnalysis:
    """Analyze a GitHub repository live and raise descriptive RepoAnalyzerError on failure."""
    load_dotenv()
    owner, repo, canonical_url = parse_github_url(repo_url)
    token = os.getenv("GITHUB_TOKEN", "").strip() or None
    prefer_clone = os.getenv("ANALYZER_PREFER_CLONE", "").lower() == "true"

    description: str | None = None
    if prefer_clone:
        file_weights, manifests, readme_text = _inspect_via_shallow_clone(
            canonical_url, token
        )
    else:
        try:
            file_weights, manifests, readme_text, description, truncated = (
                _inspect_via_github_api(owner, repo, canonical_url, token)
            )
            if truncated and not file_weights:
                file_weights, manifests, readme_text = _inspect_via_shallow_clone(
                    canonical_url, token
                )
        except (PrivateOrMissingRepoError, RateLimitExceededError, RepoTooLargeError):
            raise
        except (httpx.HTTPError, RepoAnalyzerError) as api_exc:
            logger.info(
                "GitHub API inspection failed (%s); attempting shallow git clone.",
                api_exc,
            )
            file_weights, manifests, readme_text = _inspect_via_shallow_clone(
                canonical_url, token
            )

    file_paths = [path for path, _ in file_weights]
    languages = detect_languages(file_weights)
    frameworks, dependencies = parse_dependencies_from_manifests(manifests)
    structure_summary = build_structure_summary(file_paths, manifests)
    purpose_summary = build_purpose_summary(
        repo_name=f"{owner}/{repo}",
        github_description=description,
        readme_text=readme_text,
        frameworks=frameworks,
        languages=languages,
        file_paths=file_paths,
    )
    purpose_summary = _maybe_refine_purpose_with_llm(
        repo_name=f"{owner}/{repo}",
        heuristic_summary=purpose_summary,
        frameworks=frameworks,
        structure_summary=structure_summary,
    )

    return RepoAnalysis(
        repo_url=canonical_url,
        languages=languages,
        frameworks=frameworks,
        dependencies=dependencies,
        structure_summary=structure_summary,
        purpose_summary=purpose_summary,
    )


def analyze_repo(repo_url: str) -> RepoAnalysis:
    """Analyze a GitHub repository and return structured stack & purpose metadata.

    Falls back to mock data if live inspection fails (unless CODELENZ_STRICT_ANALYZER=true)
    so the downstream pipeline remains resilient in offline/sandboxed environments.
    """
    strict = os.getenv("CODELENZ_STRICT_ANALYZER", "").lower() == "true"
    try:
        return analyze_repo_live(repo_url)
    except Exception as exc:
        if strict:
            raise
        logger.warning(
            "Falling back to mock RepoAnalysis for '%s' due to: %s",
            repo_url,
            exc,
        )
        data = load_mock_json("repo_analysis.json")
        if repo_url.strip():
            data["repo_url"] = repo_url.strip()
        return RepoAnalysis.model_validate(data)
