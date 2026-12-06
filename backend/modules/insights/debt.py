"""Dependency age, deprecation, TODO and complexity based debt inventory."""
import json
import re
from pathlib import PurePosixPath
import httpx
from .models import InsightEnvelope
from .quality import analyze as quality_analyze

def _dependencies(files: dict[str, str]) -> list[tuple[str, str, str]]:
    found = []
    for path, content in files.items():
        name = PurePosixPath(path).name
        if name in ("requirements.txt",):
            for line in content.splitlines():
                match = re.match(r"\s*([A-Za-z0-9_.-]+)\s*==\s*([^;\s]+)", line)
                if match: found.append((match.group(1), match.group(2), "pypi"))
        elif name == "pyproject.toml":
            found.extend((m.group(1), m.group(2), "pypi") for m in re.finditer(r"([A-Za-z0-9_.-]+)\s*==\s*['\"]([^'\"]+)", content))
        elif name == "package.json":
            try:
                payload = json.loads(content)
                for group in ("dependencies", "devDependencies"):
                    for pkg, version in payload.get(group, {}).items():
                        if isinstance(version, str) and version and (version[0:1] in "^~=" or version[0].isdigit()): found.append((pkg, version.lstrip("^~="), "npm"))
            except (ValueError, AttributeError): pass
    return found

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    deps, dep_errors = _dependencies(files), []
    outdated = []
    for name, current, ecosystem in deps[:40]:
        try:
            url = f"https://pypi.org/pypi/{name}/json" if ecosystem == "pypi" else f"https://registry.npmjs.org/{name}/latest"
            response = httpx.get(url, timeout=4.0, follow_redirects=True)
            if response.status_code == 429: dep_errors.append(f"{name}: registry rate limited"); continue
            response.raise_for_status()
            latest = response.json().get("info", {}).get("version") if ecosystem == "pypi" else response.json().get("version")
            if latest and current.lstrip("v") != str(latest).lstrip("v"):
                outdated.append({"name": name, "current": current, "latest": latest, "ecosystem": ecosystem})
        except Exception as exc: dep_errors.append(f"{name}: version lookup unavailable ({type(exc).__name__})")
    todo = []
    deprecated = []
    for path, content in files.items():
        for line_no, line in enumerate(content.splitlines(), 1):
            if re.search(r"\b(TODO|FIXME|HACK)\b", line, re.I): todo.append({"file": path, "line": line_no, "text": line.strip()[:180]})
            if PurePosixPath(path).suffix == ".py" and re.search(r"\b(?:warnings\.warn\s*\([^\n]*DeprecationWarning|imp\.load_module|asyncio\.get_event_loop\s*\()", line): deprecated.append({"file": path, "line": line_no, "text": line.strip()[:180]})
    quality = quality_analyze(repo_url, files).data or {}
    complex_files = [x for x in quality.get("worst_files", []) if x.get("score", 0) >= 3]
    duplicate_count = sum(x.get("type") == "duplicate" for x in quality.get("findings", []))
    breakdown = {"outdated_dependencies": len(outdated), "deprecated_usage": len(deprecated), "complexity": len(complex_files), "todos": len(todo), "duplicates": duplicate_count}
    score = min(100, breakdown["outdated_dependencies"] * 5 + breakdown["deprecated_usage"] * 5 + breakdown["complexity"] * 8 + breakdown["todos"] * 2 + breakdown["duplicates"] * 2)
    refactors = []
    for f in complex_files: refactors.append({"file": f["file"], "reason": "Complex or repeated code findings", "effort": "medium" if f["score"] < 8 else "large", "rank": f["score"]})
    for item in todo[:30]: refactors.append({"file": item["file"], "reason": item["text"], "effort": "small", "rank": 1})
    refactors.sort(key=lambda x: x["rank"], reverse=True)
    status = "partial" if dep_errors else "ok"
    return InsightEnvelope(status=status, data={"technical_debt_score": score, "breakdown": breakdown, "outdated_dependencies": outdated, "deprecated_usage": deprecated, "todos": todo, "refactor_list": refactors, "dependency_lookup_errors": dep_errors, "dependency_tool": "PyPI/npm registries" if not dep_errors else "partial; one or more registries unavailable"})
