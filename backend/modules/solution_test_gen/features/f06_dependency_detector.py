"""Feature 06: Third-party dependency and import extractor for generated code."""

from __future__ import annotations

import ast
import re
import sys
from dataclasses import dataclass, field
from pathlib import PurePosixPath

from backend.shared.schemas import CodeFile

_JS_IMPORT_RE = re.compile(
    r"""(?:import\s+[^'"]*from\s+|require\s*\(\s*)['"]([^'"]+)['"]""",
)
_JAVA_IMPORT_RE = re.compile(r"^\s*import\s+(?:static\s+)?([a-zA-Z0-9_.]+);", re.MULTILINE)


@dataclass(frozen=True)
class DependencyReport:
    """Extracted stdlib, local, and third-party dependencies for generated files."""

    language: str
    stdlib_imports: list[str] = field(default_factory=list)
    local_imports: list[str] = field(default_factory=list)
    third_party_packages: list[str] = field(default_factory=list)


def _local_python_stems(files: list[CodeFile]) -> set[str]:
    stems: set[str] = set()
    for f in files:
        p = PurePosixPath(f.path)
        stems.add(p.stem)
        if p.parts:
            stems.add(p.parts[0].removesuffix(".py"))
    return stems


def detect_dependencies(files: list[CodeFile], language: str) -> DependencyReport:
    """Extract stdlib, local module, and third-party imports across generated files."""
    lang = language.strip().lower()
    stdlib: set[str] = set()
    local: set[str] = set()
    third_party: set[str] = set()

    if lang in {"python", "py"}:
        local_stems = _local_python_stems(files)
        stdlib_names = getattr(sys, "stdlib_module_names", set())

        for code_file in files:
            if not code_file.path.endswith(".py"):
                continue
            try:
                tree = ast.parse(code_file.content)
            except SyntaxError:
                continue
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        top = alias.name.split(".")[0]
                        if top in local_stems:
                            local.add(top)
                        elif top in stdlib_names:
                            stdlib.add(top)
                        else:
                            third_party.add(top)
                elif isinstance(node, ast.ImportFrom):
                    if node.level > 0 or not node.module:
                        if node.module:
                            local.add(node.module.split(".")[0])
                        continue
                    top = node.module.split(".")[0]
                    if top in local_stems:
                        local.add(top)
                    elif top in stdlib_names:
                        stdlib.add(top)
                    else:
                        third_party.add(top)

    elif lang in {"javascript", "js", "jsx", "typescript", "ts", "tsx"}:
        for code_file in files:
            for spec in _JS_IMPORT_RE.findall(code_file.content):
                if spec.startswith(".") or spec.startswith("/"):
                    local.add(spec)
                elif spec.startswith("node:"):
                    stdlib.add(spec)
                else:
                    pkg = "/".join(spec.split("/")[:2]) if spec.startswith("@") else spec.split("/")[0]
                    third_party.add(pkg)

    elif lang == "java":
        for code_file in files:
            for imp in _JAVA_IMPORT_RE.findall(code_file.content):
                if imp.startswith("java.") or imp.startswith("javax."):
                    stdlib.add(imp)
                else:
                    third_party.add(imp)

    return DependencyReport(
        language=language,
        stdlib_imports=sorted(stdlib),
        local_imports=sorted(local),
        third_party_packages=sorted(third_party),
    )

