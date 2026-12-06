"""Deterministic task difficulty scoring kept separate from shared Task schema."""
import re
from .models import DifficultyTaskInput

LEVELS = ((25, "Beginner"), (50, "Intermediate"), (75, "Advanced"), (101, "Expert"))
SENSITIVE = re.compile(r"(?i)auth|security|crypt|token|permission|password|concurr|thread|async|lock|race|transaction")

def score_task(task: DifficultyTaskInput, files: dict[str, str], quality_data: dict | None = None) -> dict:
    text = " ".join([task.title, task.problem_statement, *task.requirements, *task.acceptance_criteria])
    matched = [p for p in task.affected_files if p in files]
    if not matched:
        terms = {w.lower() for w in re.findall(r"[A-Za-z_]{4,}", text)}
        matched = [p for p in files if terms and any(t in p.lower() for t in terms)][:5]
    code_size = sum(len(files[p].splitlines()) for p in matched)
    quality_findings = (quality_data or {}).get("findings", [])
    complexity = sum(1 for f in quality_findings if f.get("file") in matched and f.get("type") == "complex_function")
    reasons = []
    score = 10
    if code_size:
        points = min(22, code_size // 30)
        score += points
        reasons.append(f"{len(matched)} related file(s), {code_size} source lines (+{points}).")
    if complexity:
        points = min(24, complexity * 8); score += points
        reasons.append(f"{complexity} related complex function finding(s) (+{points}).")
    req_points = min(15, len(task.requirements) * 3); score += req_points
    criteria_points = min(15, len(task.acceptance_criteria) * 3); score += criteria_points
    reasons.extend([f"{len(task.requirements)} requirement(s) (+{req_points}).", f"{len(task.acceptance_criteria)} acceptance criterion/criteria (+{criteria_points})."])
    if SENSITIVE.search(text):
        score += 15; reasons.append("Touches security-sensitive or concurrent concerns (+15).")
    if len(files) > 0:
        repo_complex = len(quality_findings)
        if repo_complex >= 20:
            score += 12; reasons.append("Repository profile has many quality findings (+12).")
        elif repo_complex >= 8:
            score += 6; reasons.append("Repository profile has some quality findings (+6).")
    score = max(0, min(100, score))
    level = next(name for limit, name in LEVELS if score < limit)
    if not reasons: reasons.append("No related code or complexity signals were available; using task text and repository baseline.")
    return {"level": level, "score": score, "reasons": reasons, "related_files": matched, "code_lines": code_size, "complex_functions": complexity}
