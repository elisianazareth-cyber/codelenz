"""Read-only GitHub pull request and compare review."""
import json, os, re
from urllib.parse import quote, urlparse
import httpx
from dotenv import load_dotenv
from backend.modules.task_generator.llm_client import _call_llm, get_llm_timeout
from . import quality, security
from .explainer import _redact
from .models import InsightEnvelope

MAX_DIFF_CHARS = 50_000
MAX_FILES = 40
API = "https://api.github.com"

def parse_change_url(url: str):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc.lower() not in {"github.com", "www.github.com"}: raise ValueError("Enter an HTTPS GitHub pull request or compare URL.")
    parts = [x for x in parsed.path.split("/") if x]
    if len(parts) == 4 and parts[2] == "pull" and parts[3].isdigit(): return parts[0], parts[1].removesuffix(".git"), "pull", parts[3]
    if len(parts) >= 4 and parts[2] == "compare":
        refs = "/".join(parts[3:])
        base, sep, head = refs.partition("...")
        if sep and base and head: return parts[0], parts[1].removesuffix(".git"), "compare", f"{base}...{head}"
    raise ValueError("URL must point to /pull/<number> or /compare/<base>...<head>.")

def _get(client, url, token):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "CodeLenz-Insights/1.0"}
    if token: headers["Authorization"] = f"Bearer {token}"
    resp = client.get(url, headers=headers)
    if resp.status_code == 404: raise RuntimeError("GitHub returned 404. The repository or change is missing or private to this token.")
    if resp.status_code == 401: raise RuntimeError("GitHub authentication failed. Check GITHUB_TOKEN.")
    if resp.status_code == 403:
        if resp.headers.get("X-RateLimit-Remaining") == "0" or "rate limit" in resp.text.lower(): raise RuntimeError("GitHub API rate limit reached. Add or refresh GITHUB_TOKEN and retry later.")
        raise RuntimeError("GitHub denied access. Check repository permissions and GITHUB_TOKEN.")
    if resp.status_code >= 400: raise RuntimeError(f"GitHub API returned HTTP {resp.status_code}.")
    return resp

def _lines(patch):
    result, new_line = set(), None
    for line in patch.splitlines():
        m = re.match(r"@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@", line)
        if m: new_line = int(m.group(1)); continue
        if new_line is None: continue
        if line.startswith("+") and not line.startswith("+++"): result.add(new_line); new_line += 1
        elif line.startswith("-") and not line.startswith("---"): continue
        else: new_line += 1
    return result

def review(url: str) -> InsightEnvelope:
    load_dotenv(); token = os.getenv("GITHUB_TOKEN", "").strip() or None
    try:
        owner, repo, kind, ref = parse_change_url(url)
        root = f"{API}/repos/{quote(owner)}/{quote(repo)}"
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            if kind == "pull":
                pr = _get(client, f"{root}/pulls/{ref}", token).json()
                head = (pr.get("head") or {}).get("sha", "")
                items = _get(client, f"{root}/pulls/{ref}/files?per_page={MAX_FILES + 1}", token).json()
            else:
                base, head_ref = ref.split("...", 1)
                compare = _get(client, f"{root}/compare/{quote(base, safe='.-_')}...{quote(head_ref, safe='.-_')}?per_page=1", token).json()
                head = (compare.get("head_commit") or {}).get("sha", "")
                items = compare.get("files", [])
            if not isinstance(items, list): raise RuntimeError("GitHub returned an unexpected changed-files response.")
            too_many = len(items) > MAX_FILES; items = items[:MAX_FILES]
            sources, patches, chunks = {}, {}, []; total = 0
            for item in items:
                path = item.get("filename")
                if not path: continue
                remaining = max(0, MAX_DIFF_CHARS - total)
                patch = (item.get("patch") or "")[:remaining]; total += len(patch)
                patches[path] = patch; chunks.append(f"diff -- {path}\n{patch}")
                raw_url = item.get("raw_url")
                if isinstance(raw_url, str) and urlparse(raw_url).hostname in {"github.com", "raw.githubusercontent.com"}:
                    try:
                        raw = client.get(raw_url, headers={"Authorization": f"Bearer {token}"} if token else {}, timeout=10)
                        if raw.status_code == 200 and len(raw.content) <= 1_000_000: sources[path] = raw.text
                    except httpx.HTTPError: pass
                if path not in sources:
                    virtual_lines = []; cursor = 1
                    for line in patch.splitlines():
                        hunk = re.match(r"@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@", line)
                        if hunk:
                            target = int(hunk.group(1))
                            while cursor < target: virtual_lines.append(""); cursor += 1
                        elif line.startswith("+") and not line.startswith("+++"):
                            virtual_lines.append(line[1:]); cursor += 1
                        elif line.startswith("-") and not line.startswith("---"):
                            continue
                        elif line.startswith(" "):
                            virtual_lines.append(line[1:]); cursor += 1
                    sources[path] = "\n".join(virtual_lines)
            diff = "\n".join(chunks)[:MAX_DIFF_CHARS]
    except (ValueError, RuntimeError) as exc: return InsightEnvelope(status="unavailable", error=str(exc))
    except httpx.HTTPError as exc: return InsightEnvelope(status="unavailable", error=f"GitHub request failed ({type(exc).__name__}); check network access and retry.")

    qdata = quality.analyze(url, sources).data or {}
    sdata = security.analyze(url, sources).data or {}
    changed = set(sources); allowed = {p: _lines(x) for p, x in patches.items()}; comments = []
    for f in qdata.get("findings", []):
        if f.get("file") in changed and f.get("line_start") in allowed.get(f["file"], set()): comments.append({"file": f["file"], "line": f["line_start"], "severity": f["severity"], "type": f["type"], "comment": f"Static analysis found {f['type']} (metric {f.get('metric_value')}).", "source": "static analysis"})
    for f in sdata.get("findings", []):
        if f.get("file") in changed and f.get("line") in allowed.get(f["file"], set()): comments.append({"file": f["file"], "line": f["line"], "severity": f["severity"], "type": f["type"], "comment": f.get("recommended_fix", "Review this security finding."), "source": "security scan", "cwe": f.get("cwe")})
    try:
        prompt = "Review this GitHub diff. Return JSON with summary, verdict (approve|needs changes|risky), and comments [{file,line,severity,type,comment}]. Only comment on changed files and added lines. Never include secrets.\n" + _redact(diff) + "\nStatic findings: " + json.dumps({"quality": qdata.get("findings", [])[:20], "security": sdata.get("findings", [])[:20]})
        raw = _call_llm(prompt, get_llm_timeout()); obj = json.loads(raw[raw.find("{"):raw.rfind("}") + 1])
        for c in obj.get("comments", [])[:50]:
            if c.get("file") in changed and isinstance(c.get("line"), int) and c["line"] in allowed.get(c["file"], set()) and c.get("comment"):
                comments.append({"file": c["file"], "line": c["line"], "severity": c.get("severity", "low"), "type": c.get("type", "review"), "comment": str(c["comment"])[:1000], "source": "LLM review"})
        summary = str(obj.get("summary", "Review completed."))[:2000]
        verdict = obj.get("verdict") if obj.get("verdict") in {"approve", "needs changes", "risky"} else "risky"
        status, error = "ok", None
    except Exception as exc:
        summary = f"Static review checked {len(sources)} changed file(s)."
        verdict = "needs changes" if comments else "risky"
        status, error = "partial", f"LLM review unavailable; showing changed-line static findings ({type(exc).__name__})."
    if any(c["severity"] in {"critical", "high"} for c in comments): verdict = "needs changes"
    per_file = {}
    for comment in comments: per_file.setdefault(comment["file"], []).append(comment)
    return InsightEnvelope(status=status, error=error, data={"summary": summary, "verdict": verdict, "files_reviewed": len(sources), "head_commit": head, "comments": comments, "per_file": per_file, "diff_truncated": total >= MAX_DIFF_CHARS or too_many, "read_only": True})

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    return InsightEnvelope(status="partial", data={"files_available": len(files)}, error="Submit a GitHub pull request or compare URL for review.")
