"""Prompt builder for synthesizing benchmark tasks from RepoAnalysis."""

from __future__ import annotations

from backend.shared.schemas import RepoAnalysis

TASK_TYPES: tuple[str, ...] = (
    "new feature",
    "bug fix",
    "refactor",
    "tests",
    "performance",
)


def assign_task_types(n: int, start_index: int = 0) -> list[str]:
    """Assign task types round-robin across the 5 canonical categories."""
    return [TASK_TYPES[(start_index + i) % len(TASK_TYPES)] for i in range(max(0, n))]


def _format_languages(analysis: RepoAnalysis) -> tuple[str, list[str]]:
    if not analysis.languages:
        return "Python (100.0%)", ["Python"]
    formatted = ", ".join(
        f"{lang.name} ({lang.percent:.1f}%)" for lang in analysis.languages
    )
    names = [lang.name for lang in analysis.languages if lang.name.strip()]
    return formatted, names or ["Python"]


def _format_dependencies(analysis: RepoAnalysis, limit: int = 20) -> str:
    deps = [dep.strip() for dep in analysis.dependencies if dep.strip()]
    if not deps:
        return "None detected"
    shown = deps[:limit]
    suffix = f" (+{len(deps) - limit} more)" if len(deps) > limit else ""
    return ", ".join(shown) + suffix


def _format_folder_tree(analysis: RepoAnalysis, limit: int = 20) -> str:
    if not analysis.folder_tree:
        return "Not available"
    entries: list[str] = []
    for node in analysis.folder_tree:
        label = f"{node.path}/" if node.type == "dir" else node.path
        entries.append(label)
        if node.type == "dir":
            for child in node.children[:4]:
                child_label = f"{child.path}/" if child.type == "dir" else child.path
                entries.append(child_label)
        if len(entries) >= limit:
            break
    return ", ".join(entries[:limit])


def build_prompt(
    analysis: RepoAnalysis,
    n: int,
    *,
    task_types: list[str] | None = None,
    avoid_titles: list[str] | None = None,
) -> str:
    """Build a structured JSON-only prompt grounded in `analysis` for `n` tasks."""
    languages_desc, language_names = _format_languages(analysis)
    frameworks_desc = ", ".join(analysis.frameworks) if analysis.frameworks else "None detected"
    dependencies_desc = _format_dependencies(analysis)
    folder_tree_desc = _format_folder_tree(analysis)
    slot_types = task_types if task_types is not None else assign_task_types(n)

    slot_lines = "\n".join(
        f"- Task {idx + 1}: {task_type}" for idx, task_type in enumerate(slot_types)
    )

    avoid_section = ""
    if avoid_titles:
        avoid_bullets = "\n".join(f"- {title}" for title in avoid_titles)
        avoid_section = (
            "\nDo NOT reuse or closely paraphrase any of these already-generated titles:\n"
            f"{avoid_bullets}\n"
        )

    allowed_languages = ", ".join(language_names)

    return (
        "You are a senior software engineer designing realistic coding benchmark tasks "
        "grounded in the target repository below.\n\n"
        "REPOSITORY CONTEXT:\n"
        f"- Languages: {languages_desc}\n"
        f"- Frameworks: {frameworks_desc}\n"
        f"- Dependencies: {dependencies_desc}\n"
        f"- Key Paths: {folder_tree_desc}\n"
        f"- Purpose Summary: {analysis.purpose_summary}\n"
        f"- Structure Summary: {analysis.structure_summary}\n\n"
        f"TASK REQUIREMENTS:\n"
        f"Generate exactly {n} realistic, self-contained, diverse coding benchmark task(s) "
        "tailored to this repository's stack and domain.\n"
        "Follow these slot assignments in order:\n"
        f"{slot_lines}\n"
        f"{avoid_section}\n"
        "CONSTRAINTS:\n"
        "- Mix difficulty levels across the set using only: \"easy\", \"medium\", \"hard\".\n"
        f"- Set \"language\" for each task to one of the repository's languages: {allowed_languages}.\n"
        "- Make every title distinct; do not produce near-duplicate titles or overlapping tasks.\n"
        "- Keep each task self-contained so a solution and unit test suite can run in an isolated sandbox "
        "without network access, external databases, or unlisted third-party packages.\n"
        "- Each \"requirements\" list must contain clear, actionable implementation requirements.\n"
        "- Each \"acceptance_criteria\" list must contain concrete, verifiable, testable assertions "
        "(specific inputs, outputs, edge cases, errors, or state transitions).\n"
        "- Do NOT include an \"id\" field in any task object; IDs are assigned automatically.\n\n"
        "OUTPUT FORMAT:\n"
        "Return ONLY a valid JSON array with no markdown code fences, no backticks, and no extra prose.\n"
        "Exact JSON schema for each element:\n"
        "[\n"
        "  {\n"
        "    \"title\": \"Short descriptive task title\",\n"
        "    \"problem_statement\": \"Clear description of the engineering problem to solve.\",\n"
        "    \"requirements\": [\n"
        "      \"Specific implementation requirement 1\",\n"
        "      \"Specific implementation requirement 2\"\n"
        "    ],\n"
        "    \"acceptance_criteria\": [\n"
        "      \"Concrete verifiable condition 1\",\n"
        "      \"Concrete verifiable condition 2\"\n"
        "    ],\n"
        "    \"difficulty\": \"easy | medium | hard\",\n"
        "    \"language\": \"One of the repository languages\"\n"
        "  }\n"
        "]"
    )
