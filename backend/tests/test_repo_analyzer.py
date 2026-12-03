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
    build_purpose_summary,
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


def test_detect_languages_skips_vendor_and_binaries() -> None:
    weights = [
        ("backend/main.py", 700),
        ("backend/utils.py", 300),
        ("frontend/src/App.tsx", 500),
        ("node_modules/react/index.js", 99999),
        (".git/objects/pack/pack.idx", 50000),
        ("assets/logo.png", 40000),
        ("backend/__pycache__/main.cpython-311.pyc", 12000),
    ]
    assert should_skip_path("node_modules/react/index.js") is True
    assert should_skip_path("assets/logo.png") is True

    stats = detect_languages(weights)
    names = [s.name for s in stats]
    assert names == ["Python", "TypeScript"]
    assert round(sum(s.percent for s in stats), 1) == 100.0
    assert stats[0].percent > stats[1].percent


def test_parse_dependencies_across_manifests() -> None:
    manifests = {
        "requirements.txt": "# comment\nfastapi==0.115.0\npydantic>=2.9.0\npytest>=8.3.0\n",
        "frontend/package.json": json.dumps(
            {
                "dependencies": {"react": "^18.3.1"},
                "devDependencies": {"vite": "^5.4.0", "tailwindcss": "^3.4.0"},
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

    frameworks, deps = parse_dependencies_from_manifests(manifests)
    for expected_fw in (
        "FastAPI",
        "Pydantic",
        "pytest",
        "React",
        "Vite",
        "Tailwind CSS",
        "Spring Boot",
        "Gin",
        "Axum",
        "Tokio",
    ):
        assert expected_fw in frameworks
    assert any("fastapi" in d for d in deps)
    assert any("react" in d for d in deps)
    assert any("gin-gonic/gin" in d for d in deps)
    assert any("axum" in d for d in deps)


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

    # 1. Private / Missing (404)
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

    # 2. Rate Limit (403 with X-RateLimit-Remaining: 0)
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

    # 3. Huge repository guard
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
        b"# Sample API\n\nA clean FastAPI service for repository metrics.\n"
    ).decode("ascii")
    reqs_b64 = base64.b64encode(b"fastapi==0.115.0\npydantic==2.9.2\n").decode("ascii")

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
                    },
                )
            if "/git/trees/main" in url:
                return _make_response(
                    200,
                    {
                        "truncated": False,
                        "tree": [
                            {"type": "blob", "path": "README.md", "size": 80},
                            {"type": "blob", "path": "requirements.txt", "size": 40},
                            {"type": "blob", "path": "app/main.py", "size": 800},
                            {"type": "blob", "path": "web/index.ts", "size": 200},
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
    assert result.languages[0].percent == 80.0
    assert result.languages[1].name == "TypeScript"
    assert result.languages[1].percent == 20.0
    assert "FastAPI" in result.frameworks
    assert "Pydantic" in result.frameworks
    assert "fastapi==0.115.0" in result.dependencies
    assert "app/" in result.structure_summary
    assert "Repository metrics API" in result.purpose_summary


def test_analyze_repo_mock_fallback_and_strict_mode(monkeypatch) -> None:
    monkeypatch.delenv("CODELENZ_STRICT_ANALYZER", raising=False)
    monkeypatch.setattr(
        "backend.modules.repo_analyzer.analyzer.analyze_repo_live",
        MagicMock(side_effect=InvalidRepoURLError("bad url")),
    )

    # Non-strict pipeline mode falls back cleanly to mock RepoAnalysis
    fallback = analyze_repo("not-a-valid-url")
    assert isinstance(fallback, RepoAnalysis)
    assert fallback.repo_url == "not-a-valid-url"
    assert len(fallback.languages) > 0

    # Strict mode raises the descriptive error
    monkeypatch.setenv("CODELENZ_STRICT_ANALYZER", "true")
    with pytest.raises(InvalidRepoURLError):
        analyze_repo("not-a-valid-url")


def test_shallow_clone_reader_with_local_fixture(monkeypatch, tmp_path: Path) -> None:
    """Verify shallow clone walker skips .git/node_modules and extracts manifests."""
    from backend.modules.repo_analyzer import analyzer as analyzer_mod

    def fake_clone(cmd, **kwargs):
        dest = Path(cmd[-1])
        (dest / ".git").mkdir(parents=True)
        (dest / ".git" / "HEAD").write_text("ref: refs/heads/main", encoding="utf-8")
        (dest / "node_modules" / "pkg").mkdir(parents=True)
        (dest / "node_modules" / "pkg" / "index.js").write_text("console.log(1);", encoding="utf-8")
        (dest / "src").mkdir()
        (dest / "src" / "server.py").write_text("from fastapi import FastAPI\n", encoding="utf-8")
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
    assert analysis.languages[0].percent == 100.0
    assert "FastAPI" in analysis.frameworks
    assert "Demo" not in analysis.purpose_summary or "FastAPI microservice" in analysis.purpose_summary
