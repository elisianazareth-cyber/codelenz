"""Pure parsing and heuristic helpers for repository inspection."""

from __future__ import annotations

import json
import re
import tomllib
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import PurePosixPath
from typing import Iterable
from urllib.parse import urlparse

from backend.modules.repo_analyzer.exceptions import InvalidRepoURLError
from backend.shared.schemas import LanguageStat

SKIP_DIRS: frozenset[str] = frozenset(
    {
        ".git",
        ".hg",
        ".svn",
        "node_modules",
        "__pycache__",
        ".pytest_cache",
        ".mypy_cache",
        ".ruff_cache",
        ".venv",
        "venv",
        "env",
        "dist",
        "build",
        "target",
        "vendor",
        ".next",
        ".nuxt",
        ".turbo",
        "coverage",
        ".idea",
        ".vscode",
    }
)

BINARY_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".png",
        ".jpg",
        ".jpeg",
        ".gif",
        ".webp",
        ".ico",
        ".bmp",
        ".svg",
        ".pdf",
        ".zip",
        ".tar",
        ".gz",
        ".bz2",
        ".7z",
        ".rar",
        ".exe",
        ".dll",
        ".so",
        ".dylib",
        ".bin",
        ".pyc",
        ".pyo",
        ".class",
        ".jar",
        ".war",
        ".woff",
        ".woff2",
        ".ttf",
        ".eot",
        ".otf",
        ".mp3",
        ".mp4",
        ".wav",
        ".avi",
        ".mov",
        ".sqlite",
        ".db",
        ".lock",
    }
)

EXTENSION_TO_LANGUAGE: dict[str, str] = {
    ".py": "Python",
    ".pyw": "Python",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".mts": "TypeScript",
    ".cts": "TypeScript",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".java": "Java",
    ".go": "Go",
    ".rs": "Rust",
    ".rb": "Ruby",
    ".php": "PHP",
    ".cs": "C#",
    ".cpp": "C++",
    ".cc": "C++",
    ".cxx": "C++",
    ".hpp": "C++",
    ".c": "C",
    ".h": "C",
    ".kt": "Kotlin",
    ".kts": "Kotlin",
    ".swift": "Swift",
    ".scala": "Scala",
    ".sh": "Shell",
    ".bash": "Shell",
    ".zsh": "Shell",
    ".ps1": "PowerShell",
    ".sql": "SQL",
    ".html": "HTML",
    ".htm": "HTML",
    ".css": "CSS",
    ".scss": "CSS",
    ".sass": "CSS",
    ".vue": "Vue",
    ".svelte": "Svelte",
    ".dart": "Dart",
    ".r": "R",
}

SPECIAL_FILENAME_TO_LANGUAGE: dict[str, str] = {
    "dockerfile": "Dockerfile",
    "makefile": "Makefile",
}

MANIFEST_FILENAMES: frozenset[str] = frozenset(
    {
        "requirements.txt",
        "requirements-dev.txt",
        "pyproject.toml",
        "setup.py",
        "pipfile",
        "package.json",
        "pom.xml",
        "build.gradle",
        "build.gradle.kts",
        "go.mod",
        "cargo.toml",
        "gemfile",
        "composer.json",
    }
)

DEPENDENCY_TO_FRAMEWORK: dict[str, str] = {
    # Python
    "fastapi": "FastAPI",
    "django": "Django",
    "flask": "Flask",
    "starlette": "Starlette",
    "pydantic": "Pydantic",
    "sqlalchemy": "SQLAlchemy",
    "celery": "Celery",
    "pytest": "pytest",
    "torch": "PyTorch",
    "tensorflow": "TensorFlow",
    "scikit-learn": "scikit-learn",
    "pandas": "pandas",
    "numpy": "NumPy",
    "streamlit": "Streamlit",
    # JS / TS
    "react": "React",
    "react-dom": "React",
    "next": "Next.js",
    "vue": "Vue",
    "nuxt": "Nuxt",
    "@angular/core": "Angular",
    "svelte": "Svelte",
    "express": "Express",
    "@nestjs/core": "NestJS",
    "fastify": "Fastify",
    "tailwindcss": "Tailwind CSS",
    "vite": "Vite",
    "vitest": "Vitest",
    "jest": "Jest",
    "prisma": "Prisma",
    # Java / Go / Rust / Ruby / PHP
    "spring-boot": "Spring Boot",
    "org.springframework.boot": "Spring Boot",
    "github.com/gin-gonic/gin": "Gin",
    "github.com/gofiber/fiber": "Fiber",
    "github.com/labstack/echo": "Echo",
    "actix-web": "Actix Web",
    "axum": "Axum",
    "tokio": "Tokio",
    "serde": "Serde",
    "rails": "Ruby on Rails",
    "sinatra": "Sinatra",
    "laravel/framework": "Laravel",
    "symfony/framework-bundle": "Symfony",
}

_GITHUB_SEGMENT_RE = re.compile(r"^[A-Za-z0-9_.-]+$")


def parse_github_url(repo_url: str) -> tuple[str, str, str]:
    """Validate and parse a GitHub repository URL into (owner, repo, canonical_url)."""
    raw = (repo_url or "").strip()
    if not raw:
        raise InvalidRepoURLError("Repository URL cannot be empty.")

    # Support SSH style git@github.com:owner/repo(.git)
    ssh_match = re.match(r"^git@github\.com:([^/]+)/([^/]+?)(?:\.git)?/?$", raw)
    if ssh_match:
        owner, repo = ssh_match.group(1), ssh_match.group(2)
        _validate_owner_repo(owner, repo, raw)
        return owner, repo, f"https://github.com/{owner}/{repo}"

    parsed = urlparse(raw)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise InvalidRepoURLError(
            f"Invalid GitHub URL '{raw}'. Expected https://github.com/<owner>/<repo>."
        )

    host = parsed.netloc.lower()
    if host not in ("github.com", "www.github.com"):
        raise InvalidRepoURLError(
            f"Unsupported repository host '{parsed.netloc}'. Only GitHub URLs are supported."
        )

    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) < 2:
        raise InvalidRepoURLError(
            f"Invalid GitHub URL '{raw}'. Missing owner or repository name."
        )

    owner = parts[0]
    repo = parts[1][:-4] if parts[1].endswith(".git") else parts[1]
    _validate_owner_repo(owner, repo, raw)
    return owner, repo, f"https://github.com/{owner}/{repo}"


def _validate_owner_repo(owner: str, repo: str, raw: str) -> None:
    if (
        not owner
        or not repo
        or owner in (".", "..")
        or repo in (".", "..")
        or not _GITHUB_SEGMENT_RE.match(owner)
        or not _GITHUB_SEGMENT_RE.match(repo)
    ):
        raise InvalidRepoURLError(f"Invalid GitHub owner/repository in '{raw}'.")


def should_skip_path(posix_path: str) -> bool:
    """Return True if the path lies in a vendor/build/VCS folder or is binary."""
    parts = PurePosixPath(posix_path).parts
    if any(part in SKIP_DIRS for part in parts[:-1]):
        return True
    name = parts[-1] if parts else ""
    if name in SKIP_DIRS:
        return True
    suffix = PurePosixPath(name).suffix.lower()
    return suffix in BINARY_EXTENSIONS


def detect_languages(file_weights: Iterable[tuple[str, int]]) -> list[LanguageStat]:
    """Compute sorted language percentages from (relative_posix_path, weight) pairs."""
    totals: dict[str, int] = defaultdict(int)
    for rel_path, weight in file_weights:
        if should_skip_path(rel_path):
            continue
        p = PurePosixPath(rel_path)
        name_lower = p.name.lower()
        lang = SPECIAL_FILENAME_TO_LANGUAGE.get(name_lower)
        if lang is None:
            lang = EXTENSION_TO_LANGUAGE.get(p.suffix.lower())
        if lang:
            totals[lang] += max(1, int(weight))

    grand_total = sum(totals.values())
    if grand_total == 0:
        return []

    ordered = sorted(totals.items(), key=lambda kv: kv[1], reverse=True)
    top_items = ordered[:8]
    top_sum = sum(val for _, val in top_items)
    stats: list[LanguageStat] = []
    running = 0.0
    for idx, (lang, val) in enumerate(top_items):
        if idx == len(top_items) - 1:
            pct = round(max(0.0, 100.0 - running), 1)
        else:
            pct = round((val / top_sum) * 100.0, 1)
            running += pct
        stats.append(LanguageStat(name=lang, percent=pct))
    return stats


def parse_dependencies_from_manifests(
    manifests: dict[str, str],
) -> tuple[list[str], list[str]]:
    """Extract (frameworks, dependencies) from manifest filename -> text content."""
    deps: list[str] = []
    seen_deps: set[str] = set()
    frameworks: list[str] = []
    seen_frameworks: set[str] = set()

    def add_dep(dep_display: str, pkg_key: str | None = None) -> None:
        cleaned = dep_display.strip()
        if not cleaned:
            return
        norm_key = (pkg_key or re.split(r"[<>=!~;\[\s]", cleaned, maxsplit=1)[0]).lower()
        if cleaned not in seen_deps:
            seen_deps.add(cleaned)
            deps.append(cleaned)
        for dep_pattern, fw_name in DEPENDENCY_TO_FRAMEWORK.items():
            if norm_key == dep_pattern or dep_pattern in norm_key:
                if fw_name not in seen_frameworks:
                    seen_frameworks.add(fw_name)
                    frameworks.append(fw_name)

    for path, content in manifests.items():
        filename = PurePosixPath(path).name.lower()
        if filename in ("requirements.txt", "requirements-dev.txt"):
            for line in content.splitlines():
                stripped = line.split("#", 1)[0].strip()
                if not stripped or stripped.startswith(("-", "--")):
                    continue
                add_dep(stripped)

        elif filename == "pyproject.toml":
            try:
                data = tomllib.loads(content)
            except Exception:
                data = {}
            project_deps = data.get("project", {}).get("dependencies", [])
            if isinstance(project_deps, list):
                for item in project_deps:
                    if isinstance(item, str):
                        add_dep(item)
            poetry_deps = (
                data.get("tool", {}).get("poetry", {}).get("dependencies", {})
            )
            if isinstance(poetry_deps, dict):
                for pkg, ver in poetry_deps.items():
                    if pkg.lower() == "python":
                        continue
                    add_dep(f"{pkg}{ver}" if isinstance(ver, str) else pkg, pkg)

        elif filename == "package.json":
            try:
                pkg_json = json.loads(content)
            except Exception:
                pkg_json = {}
            for section in ("dependencies", "devDependencies"):
                section_map = pkg_json.get(section, {})
                if isinstance(section_map, dict):
                    for pkg, ver in section_map.items():
                        add_dep(f"{pkg}@{ver}", pkg)

        elif filename == "pom.xml":
            try:
                root = ET.fromstring(content)
                for dep_el in root.iter():
                    if dep_el.tag.endswith("dependency"):
                        group_id = ""
                        artifact_id = ""
                        for child in dep_el:
                            if child.tag.endswith("groupId") and child.text:
                                group_id = child.text.strip()
                            elif child.tag.endswith("artifactId") and child.text:
                                artifact_id = child.text.strip()
                        if artifact_id:
                            coord = f"{group_id}:{artifact_id}" if group_id else artifact_id
                            add_dep(coord, coord)
            except Exception:
                pass

        elif filename == "go.mod":
            for line in content.splitlines():
                stripped = line.strip()
                if stripped.startswith(("module ", "go ", "//", "require (", ")")) or not stripped:
                    continue
                if stripped.startswith("require "):
                    stripped = stripped[len("require ") :].strip()
                parts = stripped.split()
                if len(parts) >= 2 and "/" in parts[0]:
                    add_dep(f"{parts[0]} {parts[1]}", parts[0])

        elif filename == "cargo.toml":
            try:
                cargo = tomllib.loads(content)
            except Exception:
                cargo = {}
            cargo_deps = cargo.get("dependencies", {})
            if isinstance(cargo_deps, dict):
                for pkg, spec in cargo_deps.items():
                    ver = spec if isinstance(spec, str) else ""
                    add_dep(f"{pkg} {ver}".strip(), pkg)

        elif filename == "gemfile":
            for match in re.finditer(r"""gem\s+['"]([^'"]+)['"]""", content):
                add_dep(match.group(1), match.group(1))

        elif filename == "composer.json":
            try:
                comp = json.loads(content)
            except Exception:
                comp = {}
            req = comp.get("require", {})
            if isinstance(req, dict):
                for pkg, ver in req.items():
                    if pkg.lower() == "php":
                        continue
                    add_dep(f"{pkg}:{ver}", pkg)

        elif filename in ("build.gradle", "build.gradle.kts"):
            for match in re.finditer(r"""['"]([A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+)(?::[^'"]+)?['"]""", content):
                add_dep(match.group(1), match.group(1))

    return frameworks[:15], deps[:30]


def build_structure_summary(file_paths: list[str], manifests: dict[str, str]) -> str:
    """Create a concise summary of top-level directories, file counts, and manifests."""
    clean_paths = [p for p in file_paths if not should_skip_path(p)]
    if not clean_paths:
        return "Empty or binary-only repository layout."

    top_dirs: Counter[str] = Counter()
    root_files: list[str] = []
    for path in clean_paths:
        parts = PurePosixPath(path).parts
        if len(parts) == 1:
            root_files.append(parts[0])
        else:
            top_dirs[parts[0]] += 1

    dir_parts = [f"{name}/ ({count} files)" for name, count in top_dirs.most_common(6)]
    manifest_names = sorted({PurePosixPath(p).name for p in manifests.keys()})

    segments = [f"{len(clean_paths)} non-binary files inspected"]
    if dir_parts:
        segments.append(f"top directories: {', '.join(dir_parts)}")
    if manifest_names:
        segments.append(f"manifests: {', '.join(manifest_names[:6])}")
    elif root_files:
        segments.append(f"root files: {', '.join(sorted(root_files)[:5])}")

    return "; ".join(segments) + "."


def build_purpose_summary(
    repo_name: str,
    github_description: str | None,
    readme_text: str | None,
    frameworks: list[str],
    languages: list[LanguageStat],
    file_paths: list[str],
) -> str:
    """Derive a concise purpose summary from README, repo description, and file clues."""
    readme_excerpt = _extract_readme_summary(readme_text) if readme_text else ""
    desc = (github_description or "").strip()

    if desc and readme_excerpt and desc.lower() not in readme_excerpt.lower():
        combined = f"{desc.rstrip('.')}. {readme_excerpt}"
        return combined[:380].strip()
    if readme_excerpt:
        return readme_excerpt[:380].strip()
    if desc:
        return desc[:380].strip()

    lang_names = ", ".join(lang.name for lang in languages[:3]) or "multi-language"
    fw_names = ", ".join(frameworks[:4])
    has_tests = any("test" in p.lower() for p in file_paths)
    fw_phrase = f" using {fw_names}" if fw_names else ""
    test_phrase = " with automated tests" if has_tests else ""
    return f"{repo_name} is a {lang_names} codebase{fw_phrase}{test_phrase}."


def _extract_readme_summary(readme_text: str) -> str:
    """Extract the first clean prose paragraph from a README, skipping badges/headings."""
    cleaned = re.sub(r"<!--.*?-->", "", readme_text, flags=re.DOTALL)
    cleaned = re.sub(r"```.*?```", "", cleaned, flags=re.DOTALL)
    paragraphs: list[str] = []
    current: list[str] = []

    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        if not line:
            if current:
                paragraphs.append(" ".join(current))
                current = []
            continue
        if line.startswith(("#", "![", "[![", "<img", "<p", "<div", "<a ", "---", "===")):
            continue
        current.append(line)
    if current:
        paragraphs.append(" ".join(current))

    for para in paragraphs:
        text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", para)
        text = re.sub(r"[`*_~]+", "", text)
        text = re.sub(r"\s+", " ", text).strip()
        if len(text) >= 25:
            return text
    return ""
