"""Unit tests for Module 1 (backend/modules/repo_analyzer)."""

from __future__ import annotations

import base64
import json
from pathlib import Path
from unittest.mock import MagicMock

import httpx
import pytest

from backend.modules.repo_analyzer import (
    InvalidRepoURLError,
    PrivateOrMissingRepoError,
    RateLimitExceededError,
    RepoTooLargeError,
    analyze_repo,
    analyze_repo_live,
)
from backend.modules.repo_analyzer.parsers import (
    build_folder_tree,
    build_purpose_summary,
    build_quality_checks,
    build_repo_stats,
    build_structure_summary,
    detect_languages,
    parse_dependencies_from_manifests,
    parse_github_url,
    should_skip_path,
)
from backend.shared.schemas import RepoAnalysis


def test_parse_github_url_variants() -> None:
    assert parse_github_url("https://github.com/tiangolo/fastapi") == (
        "tiangolo",
        "fastapi",
        "https://github.com/tiangolo/fastapi",
    )
    assert parse_github_url("https://github.com/tiangolo/fastapi.git") == (
        "tiangolo",
        "fastapi",
        "https://github.com/tiangolo/fastapi",
    )
    assert parse_github_url("https://github.com/pallets/flask/tree/main/src") == (
        "pallets",
        "flask",
        "https://github.com/pallets/flask",
    )
    assert parse_github_url("git@github.com:vitejs/vite.git") == (
        "vitejs",
        "vite",
        "https://github.com/vitejs/vite",
    )


@pytest.mark.parametrize(
    "bad_url",
    [
        "",
        "   ",
        "not-a-url",
        "https://gitlab.com/org/repo",
        "https://github.com/only-owner",
        "ftp://github.com/owner/repo",
    ],
)
def test_parse_github_url_rejects_invalid(bad_url: str) -> None:
    with pytest.raises(InvalidRepoURLError):
        parse_github_url(bad_url)


def test_detect_languages_skips_vendor_lockfiles_and_binaries() -> None:
    weights = [
        ("backend/main.py", 700),
        ("backend/utils.py", 300),
        ("frontend/src/App.tsx", 500),
        ("node_modules/react/index.js", 99999),
        ("frontend/package-lock.json", 88888),
        ("poetry.lock", 55555),
        (".git/objects/pack/pack.idx", 50000),
        ("dist/bundle.js", 40000),
        ("assets/logo.png", 40000),
        ("backend/__pycache__/main.cpython-311.pyc", 12000),
    ]
    assert should_skip_path("node_modules/react/index.js") is True
    assert should_skip_path("frontend/package-lock.json") is True
    assert should_skip_path("dist/bundle.js") is True
    assert should_skip_path("assets/logo.png") is True

    stats = detect_languages(weights)
    names = [s.name for s in stats]
    assert names == ["Python", "TypeScript"]
    assert round(sum(s.percent for s in stats), 1) == 100.0
    assert stats[0].percent > stats[1].percent


def test_parse_dependencies_and_categorization() -> None:
    manifests = {
        "requirements.txt": "# comment\nfastapi==0.115.0\npydantic>=2.9.0\nsqlalchemy>=2.0\npytest>=8.3.0\n",
        "frontend/package.json": json.dumps(
            {
                "dependencies": {"react": "^18.3.1"},
                "devDependencies": {"vite": "^5.4.0", "tailwindcss": "^3.4.0", "vitest": "^2.0.0"},
            }
        ),
        "pom.xml": (
            "<project><dependencies><dependency>"
            "<groupId>org.springframework.boot</groupId>"
            "<artifactId>spring-boot-starter-web</artifactId>"
            "</dependency></dependencies></project>"
        ),
        "go.mod": "module example.com/svc\n\ngo 1.22\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n)\n",
        "Cargo.toml": '[package]\nname = "demo"\n[dependencies]\naxum = "0.7"\ntokio = { version = "1", features = ["full"] }\n',
    }

    frameworks, deps, fw_cats, dep_cats = parse_dependencies_from_manifests(manifests)
    for expected_fw in (
        "FastAPI",
        "Pydantic",
        "SQLAlchemy",
        "pytest",
        "React",
        "Vite",
        "Tailwind CSS",
        "Vitest",
        "Spring Boot",
        "Gin",
        "Axum",
        "Tokio",
    ):
        assert expected_fw in frameworks

    assert "FastAPI" in fw_cats["Backend"]
    assert "React" in fw_cats["Frontend"]
    assert "pytest" in fw_cats["Testing"]
    assert "SQLAlchemy" in fw_cats["Database"]
    assert any("fastapi" in d for d in dep_cats["Backend"])
    assert any("react" in d for d in dep_cats["Frontend"])
    assert any("pytest" in d for d in dep_cats["Testing"])
    assert any("sqlalchemy" in d for d in dep_cats["Database"])
    assert any("axum" in d for d in deps)


def test_stats_quality_checks_and_folder_tree() -> None:
    file_locs = [
        ("README.md", 40),
        (".gitignore", 12),
        (".github/workflows/ci.yml", 25),
        ("backend/main.py", 120),
        ("backend/tests/test_api.py", 80),
        ("node_modules/pkg/index.js", 9000),
    ]
    all_paths = [p for p, _ in file_locs] + ["LICENSE"]

    stats = build_repo_stats(file_locs)
    assert stats.files == 5
    assert stats.lines_of_code == 277
    assert stats.folders >= 3

    checks = build_quality_checks(
        all_paths=all_paths,
        readme_text="# Project\n\n" + ("Detailed documentation sentence. " * 6),
        frameworks=["FastAPI", "pytest"],
        has_license_meta=True,
    )
    check_map = {c.name: c.status for c in checks}
    assert check_map == {
        "README": "pass",
        "Tests": "pass",
        "License": "pass",
        "CI": "pass",
        ".gitignore": "pass",
    }

    tree = build_folder_tree([p for p, _ in file_locs])
    top_names = [node.name for node in tree]
    assert "backend" in top_names
    assert "README.md" in top_names
    assert "node_modules" not in top_names


def test_structure_and_purpose_heuristics() -> None:
    paths = [
        "README.md",
        "backend/main.py",
        "backend/service.py",
        "frontend/src/App.tsx",
        "node_modules/pkg/index.js",
    ]
    manifests = {"requirements.txt": "fastapi\n"}
    structure = build_structure_summary(paths, manifests)
    assert "4 non-binary files" in structure
    assert "backend/" in structure
    assert "requirements.txt" in structure

    readme = (
        "# Awesome Tool\n\n"
        "[![CI](https://img.shields.io/badge/ci-pass-green)](https://example.com)\n\n"
        "Awesome Tool inspects repositories and produces [structured](https://example.com) reports.\n"
    )
    purpose = build_purpose_summary(
        repo_name="owner/awesome",
        github_description="Fast code analyzer",
        readme_text=readme,
        frameworks=["FastAPI"],
        languages=detect_languages([("backend/main.py", 100)]),
        file_paths=paths,
    )
    assert "Fast code analyzer" in purpose
    assert "Awesome Tool inspects repositories" in purpose


def _make_response(status_code: int, payload: dict | None = None, headers: dict | None = None) -> httpx.Response:
    req = httpx.Request("GET", "https://api.github.com/repos/owner/repo")
    return httpx.Response(
        status_code=status_code,
        json=payload if payload is not None else {},
        headers=headers or {},
        request=req,
    )


def test_analyze_repo_live_error_cases(monkeypatch) -> None:
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    class MockClient404:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers=None):
            return _make_response(404, {"message": "Not Found"})

    monkeypatch.setattr(httpx, "Client", MockClient404)
    with pytest.raises(PrivateOrMissingRepoError):
        analyze_repo_live("https://github.com/private/missing")

    class MockClientRateLimit(MockClient404):
        def get(self, url, headers=None):
            return _make_response(
                403,
                {"message": "API rate limit exceeded"},
                headers={"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1700000000"},
            )

    monkeypatch.setattr(httpx, "Client", MockClientRateLimit)
    with pytest.raises(RateLimitExceededError):
        analyze_repo_live("https://github.com/tiangolo/fastapi")

    class MockClientHuge(MockClient404):
        def get(self, url, headers=None):
            return _make_response(200, {"size": 999_999, "default_branch": "main"})

    monkeypatch.setattr(httpx, "Client", MockClientHuge)
    with pytest.raises(RepoTooLargeError):
        analyze_repo_live("https://github.com/huge/monorepo")


def test_analyze_repo_live_success_via_mocked_api(monkeypatch) -> None:
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("ANALYZER_PREFER_CLONE", raising=False)

    readme_b64 = base64.b64encode(
        b"# Sample API\n\nA clean FastAPI service for repository metrics and schema validation.\n"
    ).decode("ascii")
    reqs_b64 = base64.b64encode(b"fastapi==0.115.0\npydantic==2.9.2\npytest==8.3.0\n").decode("ascii")

    class MockClientOK:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers=None):
            if url.endswith("/repos/acme/sample"):
                return _make_response(
                    200,
                    {
                        "size": 120,
                        "default_branch": "main",
                        "description": "Repository metrics API",
                        "stargazers_count": 42,
                        "forks_count": 5,
                        "open_issues_count": 1,
                        "license": {"spdx_id": "MIT"},
                    },
                )
            if "/git/trees/main" in url:
                return _make_response(
                    200,
                    {
                        "truncated": False,
                        "tree": [
                            {"type": "blob", "path": "README.md", "size": 180},
                            {"type": "blob", "path": ".gitignore", "size": 40},
                            {"type": "blob", "path": "requirements.txt", "size": 60},
                            {"type": "blob", "path": "app/main.py", "size": 760},
                            {"type": "blob", "path": "web/index.ts", "size": 190},
                            {"type": "blob", "path": "tests/test_main.py", "size": 120},
                            {"type": "blob", "path": "node_modules/x/a.js", "size": 50000},
                        ],
                    },
                )
            if url.endswith("/contents/requirements.txt"):
                return _make_response(200, {"encoding": "base64", "content": reqs_b64})
            if url.endswith("/contents/README.md"):
                return _make_response(200, {"encoding": "base64", "content": readme_b64})
            return _make_response(404)

    monkeypatch.setattr(httpx, "Client", MockClientOK)
    result = analyze_repo("https://github.com/acme/sample.git")

    assert isinstance(result, RepoAnalysis)
    assert result.repo_url == "https://github.com/acme/sample"
    assert result.languages[0].name == "Python"
    assert "FastAPI" in result.frameworks
    assert "FastAPI" in result.framework_categories["Backend"]
    assert "pytest" in result.framework_categories["Testing"]
    assert result.stats is not None
    assert result.stats.files == 6
    assert result.stats.lines_of_code > 0
    assert result.activity is not None and result.activity.stars == 42
    assert len(result.quality_checks) == 5
    assert len(result.folder_tree) > 0


def test_analyze_repo_mock_fallback_and_strict_mode(monkeypatch) -> None:
    monkeypatch.delenv("CODELENZ_STRICT_ANALYZER", raising=False)
    monkeypatch.setattr(
        "backend.modules.repo_analyzer.analyzer.analyze_repo_live",
        MagicMock(side_effect=InvalidRepoURLError("bad url")),
    )

    fallback = analyze_repo("not-a-valid-url")
    assert isinstance(fallback, RepoAnalysis)
    assert fallback.repo_url == "not-a-valid-url"
    assert len(fallback.languages) > 0
    assert fallback.stats is not None

    monkeypatch.setenv("CODELENZ_STRICT_ANALYZER", "true")
    with pytest.raises(InvalidRepoURLError):
        analyze_repo("not-a-valid-url")


def test_shallow_clone_reader_counts_exact_lines_of_code(monkeypatch) -> None:
    """Verify shallow clone counts lines of code and skips .git/node_modules/lockfiles."""
    from backend.modules.repo_analyzer import analyzer as analyzer_mod

    def fake_clone(cmd, **kwargs):
        dest = Path(cmd[-1])
        (dest / ".git").mkdir(parents=True)
        (dest / ".git" / "HEAD").write_text("ref: refs/heads/main", encoding="utf-8")
        (dest / "node_modules" / "pkg").mkdir(parents=True)
        (dest / "node_modules" / "pkg" / "index.js").write_text("console.log(1);\n" * 50, encoding="utf-8")
        (dest / "package-lock.json").write_text("{}\n" * 200, encoding="utf-8")
        (dest / "src").mkdir()
        (dest / "src" / "server.py").write_text("a = 1\nb = 2\nc = 3\nd = 4\n", encoding="utf-8")
        (dest / "src" / "ui.ts").write_text("export const x = 1;\n", encoding="utf-8")
        (dest / "requirements.txt").write_text("fastapi>=0.115.0\n", encoding="utf-8")
        (dest / "README.md").write_text("# Demo\n\nA FastAPI microservice.\n", encoding="utf-8")
        res = MagicMock()
        res.returncode = 0
        res.stderr = ""
        return res

    monkeypatch.setattr(analyzer_mod.subprocess, "run", fake_clone)
    monkeypatch.setenv("ANALYZER_PREFER_CLONE", "true")

    analysis = analyze_repo_live("https://github.com/acme/demo")
    assert analysis.languages[0].name == "Python"
    assert analysis.languages[0].percent == 80.0
    assert analysis.languages[1].name == "TypeScript"
    assert analysis.languages[1].percent == 20.0
    assert "FastAPI" in analysis.frameworks
    assert analysis.stats is not None
    assert analysis.stats.files == 4
