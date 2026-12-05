"""Built-in secret and risky-pattern scanner. Secret values are always masked."""
import ast
import re
from pathlib import PurePosixPath
import httpx
from backend.modules.task_generator.llm_client import _call_llm, get_llm_timeout
from .models import InsightEnvelope
from .debt import _dependencies

PATTERNS = [
    ("private_key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "critical", "CWE-321", "Move the private key to a secret manager and rotate it."),
    ("api_key", re.compile(r"(?i)\b(?:api[_-]?key|access[_-]?token|secret[_-]?key)\b\s*[:=]\s*['\"]([A-Za-z0-9_./+=-]{12,})['\"]"), "high", "CWE-798", "Rotate the exposed credential and load it from a managed secret."),
    ("hardcoded_password", re.compile(r"(?i)\bpassword\b\s*[:=]\s*['\"]([^'\"]{4,})['\"]"), "high", "CWE-798", "Remove the hardcoded password and use a secret manager."),
    ("tls_verification_disabled", re.compile(r"(?i)(?:verify\s*=\s*False|CERT_NONE)"), "high", "CWE-295", "Enable certificate verification and configure the trusted CA."),
    ("dynamic_execution", re.compile(r"\b(?:eval|exec)\s*\("), "medium", "CWE-95", "Avoid dynamic evaluation; parse input and dispatch through explicit operations."),
    ("sql_string_building", re.compile(r"(?i)(?:execute|cursor\.execute)\s*\(\s*f['\"]|(?:SELECT|INSERT|UPDATE|DELETE)[^\n]*\+\s*[A-Za-z_]"), "medium", "CWE-89", "Use parameterized SQL statements instead of string interpolation."),
]

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    findings = []
    for path, content in files.items():
        if PurePosixPath(path).name.endswith((".lock", "lock.json")): continue
        lines = content.splitlines()
        for line_no, line in enumerate(lines, 1):
            for kind, pattern, severity, cwe, fix in PATTERNS:
                match = pattern.search(line)
                if match:
                    masked_line = line.strip()
                    secret_group = match.group(1) if kind in ("api_key", "hardcoded_password") and match.lastindex else None
                    if secret_group: masked_line = masked_line.replace(secret_group, "[REDACTED]")
                    findings.append({"type": kind, "severity": severity, "file": path, "line": line_no, "cwe": cwe, "evidence": masked_line[:180], "recommended_fix": fix})
    for path, content in files.items():
        if PurePosixPath(path).suffix != ".py": continue
        try:
            tree = ast.parse(content)
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "execute" and node.args and isinstance(node.args[0], ast.BinOp):
                    findings.append({"type": "sql_string_building", "severity": "medium", "file": path, "line": node.lineno, "cwe": "CWE-89", "evidence": "SQL query assembled dynamically", "recommended_fix": "Use parameterized SQL statements."})
        except SyntaxError: pass
    dependencies = _dependencies(files)
    vulnerable_dependencies = []
    audit_error = None
    queries = [{"package": {"name": name, "ecosystem": "PyPI" if ecosystem == "pypi" else "npm"}, "version": version} for name, version, ecosystem in dependencies[:100]]
    if queries:
        try:
            response = httpx.post("https://api.osv.dev/v1/querybatch", json={"queries": queries}, timeout=6.0)
            if response.status_code == 429:
                audit_error = "OSV rate limit reached."
            else:
                response.raise_for_status()
                results = response.json().get("results", [])
                for index, result in enumerate(results):
                    for advisory in result.get("vulns", []):
                        name, version, ecosystem = dependencies[index]
                        manifest = next((p for p, content in files.items() if PurePosixPath(p).name in ("requirements.txt", "pyproject.toml", "package.json") and name.lower() in content.lower()), "dependency manifest")
                        line_num = next((i for i, line in enumerate(files.get(manifest, "").splitlines(), 1) if name.lower() in line.lower()), None)
                        severity_raw = str(advisory.get("database_specific", {}).get("severity", "medium")).lower()
                        severity = "critical" if "critical" in severity_raw else "high" if "high" in severity_raw else "low" if "low" in severity_raw else "medium"
                        item = {"name": name, "version": version, "ecosystem": ecosystem, "advisory": advisory.get("id", "OSV advisory"), "severity": severity, "file": manifest, "line": line_num, "summary": str(advisory.get("summary") or advisory.get("id") or "Known vulnerability")[:240]}
                        vulnerable_dependencies.append(item)
                        findings.append({"type": "vulnerable_dependency", "severity": severity, "file": manifest, "line": line_num, "cwe": item["advisory"], "evidence": f"{name} {version} has advisory {item['advisory']}", "recommended_fix": f"Upgrade {name} to a release not affected by {item['advisory']}."})
        except Exception as exc:
            audit_error = f"OSV dependency audit unavailable ({type(exc).__name__})."
    summary = {level: sum(f["severity"] == level for f in findings) for level in ("critical", "high", "medium", "low")}
    # Use the shared LLM only for concise remediation wording; deterministic fix is fallback.
    try:
        if findings:
            prompt = "Give one concise remediation sentence for these security finding types; do not repeat source values.\n" + ", ".join(f["type"] for f in findings[:5])
            explanation = _call_llm(prompt, get_llm_timeout())
            for f in findings[:5]: f["recommended_fix"] = explanation
    except Exception: pass
    vuln_data = vulnerable_dependencies if queries and not audit_error else None
    audit_status = "OSV API" if queries and not audit_error else "not run: no pinned dependencies" if not queries else "tool unavailable: " + audit_error
    return InsightEnvelope(status="partial" if audit_error else "ok", error=audit_error, data={"findings": findings, "severity_summary": summary, "vulnerable_dependencies": vuln_data, "dependency_audit": audit_status, "scanner": "built-in patterns, Python AST, and OSV API", "optional_tools": {"bandit": "unavailable unless installed", "pip-audit": "unavailable unless installed", "npm audit": "unavailable unless installed"}})
