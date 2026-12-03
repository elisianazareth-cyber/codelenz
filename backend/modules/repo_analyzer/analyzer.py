"""Repository Analyzer implementation (Person 1).

TODO (Person 1): Replace mock loader with real GitHub repository cloning / API
inspection, AST & manifest parsing, language breakdown, and purpose summarization.
Keep the function signature identical.
"""

from __future__ import annotations

from backend.shared.mocks import load_mock_json
from backend.shared.schemas import RepoAnalysis


def analyze_repo(repo_url: str) -> RepoAnalysis:
    """Analyze a GitHub repository and return structured stack & purpose metadata."""
    data = load_mock_json("repo_analysis.json")
    if repo_url.strip():
        data["repo_url"] = repo_url.strip()
    return RepoAnalysis.model_validate(data)
