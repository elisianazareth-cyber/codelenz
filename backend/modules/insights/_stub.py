from .models import InsightEnvelope

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    # Empty repositories remain empty; these deterministic facts are a safe foundation
    # until feature-specific analyzers replace the stubs.
    return InsightEnvelope(status="partial", data={"files_scanned": len(files), "findings": []}, error="Analysis placeholder; no feature-specific findings are available yet.")
