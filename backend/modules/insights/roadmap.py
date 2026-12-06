"""Finding-grounded roadmap with LLM generation and deterministic mock fallback."""
import json
from backend.modules.task_generator.llm_client import _call_llm, get_llm_timeout
from .models import InsightEnvelope

def _findings(quality: dict, debt: dict, security: dict) -> list[dict]:
    items = []
    for finding in quality.get("findings", []):
        items.append({"id": f"quality:{finding.get('file')}:{finding.get('line_start')}", "source": "quality", "description": f"{finding.get('type')} in {finding.get('file')} lines {finding.get('line_start')}-{finding.get('line_end')}"})
    for dep in debt.get("outdated_dependencies", []):
        items.append({"id": f"dependency:{dep['name']}", "source": "debt", "description": f"{dep['name']} is pinned at {dep['current']}; registry reports {dep['latest']}"})
    for finding in security.get("findings", []):
        items.append({"id": f"security:{finding.get('file')}:{finding.get('line')}", "source": "security", "description": f"{finding.get('type')} ({finding.get('cwe') or finding.get('severity')}) at {finding.get('file')}:{finding.get('line')}"})
    return items

def _mock(findings: list[dict]) -> dict:
    short, long = [], []
    for finding in findings[:10]:
        item = {"title": f"Address {finding['source']} finding", "why": finding["description"], "effort": "small", "impact": "Resolve the recorded issue", "dependencies": [], "source_finding_ids": [finding["id"]]}
        (short if finding["source"] == "security" else long).append(item)
    return {"short_term": short, "long_term": long}

def generate(repo_summary: str, quality: dict, debt: dict, security: dict) -> InsightEnvelope:
    findings = _findings(quality, debt, security)
    if not findings:
        return InsightEnvelope(status="partial", data={"short_term": [], "long_term": [], "source_findings": [], "fallback": True}, error="No quality, debt, or security findings were available to ground roadmap items.")
    fallback = _mock(findings)
    try:
        prompt = ("Return only JSON with short_term and long_term arrays. Each item needs title, why, effort, impact, dependencies, source_finding_ids. "
                  "Use only the supplied finding IDs as evidence and do not invent repository facts. Keep each list to at most 5 items.\n"
                  f"Repository summary: {repo_summary[:3000]}\nFindings: {json.dumps(findings[:30])}")
        raw = _call_llm(prompt, get_llm_timeout())
        parsed = json.loads(raw[raw.find("{"):raw.rfind("}") + 1])
        valid_ids = {f["id"] for f in findings}
        result = {}
        for key in ("short_term", "long_term"):
            result[key] = []
            for item in parsed.get(key, [])[:5]:
                refs = [ref for ref in item.get("source_finding_ids", []) if ref in valid_ids]
                if refs:
                    result[key].append({"title": str(item.get("title", ""))[:120], "why": str(item.get("why", ""))[:500], "effort": str(item.get("effort", "unknown"))[:40], "impact": str(item.get("impact", ""))[:240], "dependencies": [str(x)[:120] for x in item.get("dependencies", [])[:5]], "source_finding_ids": refs})
        if sum(map(len, result.values())):
            return InsightEnvelope(status="ok", data={**result, "source_findings": findings})
    except Exception:
        pass
    return InsightEnvelope(status="partial", data={**fallback, "source_findings": findings, "fallback": True}, error="LLM roadmap generation unavailable; showing finding-grounded mock suggestions.")

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    return generate("", {}, {}, {})
