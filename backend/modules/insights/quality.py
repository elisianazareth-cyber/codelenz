"""Dependency-free static quality analysis with optional LLM suggestions."""
import ast
import hashlib
import re
from collections import Counter
from pathlib import PurePosixPath
from backend.modules.task_generator.llm_client import _call_llm, get_llm_timeout
from .models import InsightEnvelope

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    findings: list[dict] = []
    file_scores: Counter[str] = Counter()
    for path, content in files.items():
        lines = content.splitlines()
        suffix = PurePosixPath(path).suffix.lower()
        if suffix == ".py":
            try:
                tree = ast.parse(content)
                for node in ast.walk(tree):
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        end = getattr(node, "end_lineno", node.lineno)
                        length = end - node.lineno + 1
                        complexity = 1 + sum(isinstance(n, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.ExceptHandler, ast.With, ast.AsyncWith, ast.comprehension, ast.BoolOp, ast.Match, ast.match_case)) for n in ast.walk(node))
                        if complexity >= 10:
                            findings.append({"file": path, "line_start": node.lineno, "line_end": end, "type": "complex_function", "severity": "high" if complexity >= 20 else "medium", "metric_value": complexity})
                        if length >= 50:
                            findings.append({"file": path, "line_start": node.lineno, "line_end": end, "type": "long_function", "severity": "medium", "metric_value": length})
            except SyntaxError:
                pass
        # Language-neutral long-line heuristic.
        for index, line in enumerate(lines, 1):
            if len(line) >= 240:
                findings.append({"file": path, "line_start": index, "line_end": index, "type": "bad_practice", "severity": "low", "metric_value": len(line)})
        meaningful = [(i, re.sub(r"\s+", " ", line.strip())) for i, line in enumerate(lines, 1) if len(line.strip()) >= 40]
        seen: dict[str, int] = {}
        for line_no, line in meaningful:
            digest = hashlib.sha1(line.encode()).hexdigest()
            if digest in seen:
                findings.append({"file": path, "line_start": seen[digest], "line_end": line_no, "type": "duplicate", "severity": "low", "metric_value": 2})
            else: seen[digest] = line_no
    for item in findings:
        file_scores[item["file"]] += {"high": 5, "medium": 3, "low": 1}[item["severity"]]
    findings.sort(key=lambda x: ({"high": 0, "medium": 1, "low": 2}[x["severity"]], x["file"], x["line_start"]))
    suggestions = []
    try:
        if findings:
            prompt = "Suggest one concrete, concise improvement for these static findings. Do not claim code was changed.\n" + "\n".join(f"{x['file']}:{x['line_start']} {x['type']} metric={x['metric_value']}" for x in findings[:5])
            suggestions = [{"finding": x, "suggestion": _call_llm(prompt, get_llm_timeout())} for x in findings[:5]]
    except Exception:
        suggestions = [{"finding": x, "suggestion": "Consider simplifying this function, extracting repeated logic, or breaking long lines into named helpers."} for x in findings[:5]]
    score = max(0, 100 - sum({"high": 10, "medium": 5, "low": 2}[x["severity"]] for x in findings))
    return InsightEnvelope(status="ok", data={"findings": findings, "quality_score": score, "worst_files": [{"file": p, "score": s} for p, s in file_scores.most_common(10)], "suggestions": suggestions, "tools": {"lizard": "unavailable: using built-in AST/heuristics", "radon": "unavailable: using built-in AST", "duplicate_detector": "built-in line-hash finder", "linters": "unavailable unless configured externally"}})
