"""Bounded, secret-redacted source explanations with per-run cache support."""
import hashlib
import re
import ast
from backend.modules.task_generator.llm_client import _call_llm, get_llm_timeout
from .models import InsightEnvelope

MAX_SOURCE_CHARS = 12_000
PRIVATE_KEY_PATTERN = re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")

def _redact(text: str) -> str:
    text = re.sub(r"(?i)(\b(?:api[_-]?key|access[_-]?token|secret[_-]?key|password)\b\s*[:=]\s*['\"])[^'\"]+(['\"])", r"\1[REDACTED]\2", text)
    return PRIVATE_KEY_PATTERN.sub("[PRIVATE KEY REMOVED]", text)

def _symbol_source(path: str, source: str, symbol: str | None) -> str | None:
    if not symbol: return source
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", symbol): return None
    if path.endswith(".py"):
        try:
            tree = ast.parse(source)
            for node in ast.walk(tree):
                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and node.name == symbol:
                    return "\n".join(source.splitlines()[node.lineno - 1:getattr(node, "end_lineno", node.lineno)])
        except SyntaxError: return None
        return None
    lines = source.splitlines()
    start = next((i for i, line in enumerate(lines) if re.search(rf"\b(?:function|class|def|const|let|var)\s+{re.escape(symbol)}\b", line)), None)
    if start is None: return None
    # Bound a non-Python declaration to 200 lines to avoid sending unrelated files.
    end = min(len(lines), start + 200)
    return "\n".join(lines[start:end])

def explain(repo_url: str, path: str | None, files: dict[str, str], overview: bool = False, repository_summary: str = "", symbol: str | None = None) -> InsightEnvelope:
    if overview:
        source = _redact(repository_summary[:MAX_SOURCE_CHARS])
        target = "repository overview"
    else:
        if not path or path not in files:
            return InsightEnvelope(status="unavailable", error="The requested repository path was not found in the fetched source.")
        selected = _symbol_source(path, files[path], symbol)
        if selected is None:
            return InsightEnvelope(status="unavailable", error=f"Symbol '{symbol}' was not found in {path}.")
        source = _redact(selected)
        target = f"{path}#{symbol}" if symbol else path
    if not source.strip():
        return InsightEnvelope(status="unavailable", error="No source or repository summary is available to explain.")
    source = source[:MAX_SOURCE_CHARS]
    cache_key = hashlib.sha256((target + source).encode()).hexdigest()
    fallback = {"what_it_does": f"This {target} contains {len(source.splitlines())} lines of repository source.", "steps": ["Review the declarations and imports.", "Follow the main function or class entry points.", "Trace the values passed to and returned from those operations."], "inputs_outputs": "Inputs and outputs require a closer read of the declarations and call sites.", "connections": "Related repository files are not inferred without explicit imports or references.", "beginner_summary": f"In simple terms, {target} is one part of the repository; inspect its main declarations to see its role."}
    try:
        prompt = ("Explain source in plain language. Return JSON keys: what_it_does (string), steps (array), inputs_outputs (string), connections (string), beginner_summary (string). "
                  "Do not repeat or infer secret values. Say when the code does not make something clear.\n"
                  f"Target: {target}\nRepository: {repo_url}\nSource:\n{source}")
        import json
        raw = _call_llm(prompt, get_llm_timeout())
        parsed = json.loads(raw[raw.find("{"):raw.rfind("}") + 1])
        data = {k: parsed[k] for k in fallback if k in parsed}
        for key in fallback:
            data.setdefault(key, fallback[key])
        return InsightEnvelope(status="ok", data={"target": target, "cache_key": cache_key, **data})
    except Exception as exc:
        return InsightEnvelope(status="partial", data={"target": target, "cache_key": cache_key, **fallback, "fallback": True}, error=f"LLM explanation unavailable; showing a source-grounded summary ({type(exc).__name__}).")

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    return InsightEnvelope(status="partial", data={"files_available": len(files)}, error="Choose a repository path to generate its explanation.")
