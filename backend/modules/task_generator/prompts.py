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

EXTENDED_TASK_TYPES: tuple[str, ...] = (
    "new feature",
    "bug fix",
    "refactor",
    "tests",
    "performance",
    "security",
    "documentation",
)


def assign_task_types(n: int, start_index: int = 0) -> list[str]:
    """Assign task types round-robin, covering all 5 core types first then security/docs."""
    if n <= 0:
        return []
    cycle = EXTENDED_TASK_TYPES if (start_index + n) > len(TASK_TYPES) else TASK_TYPES
    return [
        cycle[(start_index + i) % len(cycle)]
        for i in range(n)
    ]


def _format_languages(analysis: RepoAnalysis) -> tuple[str, list[str]]:
    if not analysis.languages:
        return "Python (100.0%)", ["Python"]

    formatted = ", ".join(
        f"{lang.name} ({lang.percent:.1f}%)"
        for lang in analysis.languages
    )
    names = [
        lang.name for lang in analysis.languages
        if lang.name.strip()
    ]
    return formatted, names or ["Python"]


def _format_dependencies(
    analysis: RepoAnalysis,
    limit: int = 20,
) -> str:
    deps = [
        dep.strip()
        for dep in analysis.dependencies
        if dep.strip()
    ]

    if not deps:
        return "None detected"

    shown = deps[:limit]
    suffix = (
        f" (+{len(deps) - limit} more)"
        if len(deps) > limit
        else ""
    )
    return ", ".join(shown) + suffix


def _format_folder_tree(
    analysis: RepoAnalysis,
    limit: int = 20,
) -> str:
    if not analysis.folder_tree:
        return "Not available"

    entries: list[str] = []

    for node in analysis.folder_tree:
        label = (
            f"{node.path}/"
            if node.type == "dir"
            else node.path
        )
        entries.append(label)

        if node.type == "dir":
            for child in node.children[:4]:
                child_label = (
                    f"{child.path}/"
                    if child.type == "dir"
                    else child.path
                )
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
    experience_level: str = "intermediate",
) -> str:
    """Build an enriched JSON-only task-generation prompt."""

    languages_desc, language_names = _format_languages(analysis)

    frameworks_desc = (
        ", ".join(analysis.frameworks)
        if analysis.frameworks
        else "None detected"
    )

    dependencies_desc = _format_dependencies(analysis)
    folder_tree_desc = _format_folder_tree(analysis)
    quality_gaps = [
        f"{qc.name} ({qc.status}: {qc.detail})" if qc.detail else f"{qc.name} ({qc.status})"
        for qc in analysis.quality_checks
        if qc.status in ("warn", "fail")
    ]
    quality_desc = ", ".join(quality_gaps) if quality_gaps else "No flagged quality gaps"

    slot_types = (
        task_types
        if task_types is not None
        else assign_task_types(n)
    )

    slot_lines = "\n".join(
        f"- Task {idx + 1}: {task_type}"
        for idx, task_type in enumerate(slot_types)
    )

    avoid_section = ""

    if avoid_titles:
        avoid_bullets = "\n".join(
            f"- {title}" for title in avoid_titles
        )
        avoid_section = (
            "\nAVOID EXISTING TASKS:\n"
            "Do not regenerate these tasks or create challenges "
            "that solve substantially the same problem:\n"
            f"{avoid_bullets}\n"
        )

    allowed_languages = ", ".join(language_names)

    valid_experience_levels = {
        "beginner",
        "intermediate",
        "advanced",
    }

    level = experience_level.lower()

    if level not in valid_experience_levels:
        level = "intermediate"

    difficulty_guidance = {
        "beginner": (
            "Prefer easy tasks. Focus on fundamental programming, "
            "simple logic, basic data structures, and straightforward "
            "repository changes. Avoid unnecessary architectural complexity."
        ),
        "intermediate": (
            "Prefer medium tasks, with a reasonable mixture of easy "
            "and hard tasks. Include practical algorithms, API integration, "
            "error handling, and modular implementation."
        ),
        "advanced": (
            "Prefer hard tasks, with some medium tasks where appropriate. "
            "Include complex algorithms, architectural decisions, "
            "performance considerations, security, and edge cases."
        ),
    }

    return (
        "You are a senior software engineer designing realistic "
        "coding benchmark tasks grounded in the target repository.\n\n"

        "REPOSITORY CONTEXT:\n"
        f"- Languages: {languages_desc}\n"
        f"- Frameworks: {frameworks_desc}\n"
        f"- Dependencies: {dependencies_desc}\n"
        f"- Key Paths: {folder_tree_desc}\n"
        f"- Quality Gaps: {quality_desc}\n"
        f"- Purpose Summary: {analysis.purpose_summary}\n"
        f"- Structure Summary: {analysis.structure_summary}\n\n"

        "DEVELOPER SKILL ASSESSMENT:\n"
        f"- Selected experience level: {level}\n"
        f"- Difficulty guidance: {difficulty_guidance[level]}\n"
        "- Match task complexity to the selected experience level.\n"
        "- Do not make beginner tasks unnecessarily advanced.\n"
        "- Do not make advanced tasks trivial.\n\n"

        "TASK REQUIREMENTS:\n"
        f"Generate exactly {n} realistic, self-contained, diverse "
        "coding benchmark tasks tailored to this repository.\n"
        "Follow these task-type assignments in order:\n"
        f"{slot_lines}\n"
        f"{avoid_section}\n"

        "1. SMART DIFFICULTY:\n"
        "- Use only: easy, medium, hard.\n"
        "- Follow the selected developer experience level.\n"
        "- Difficulty must reflect implementation complexity, "
        "not just the length of the description.\n\n"

        "2. PRIORITY RANKING:\n"
        "- Assign each task a priority: high, medium, or low.\n"
        "- High: important correctness, security, or critical functionality.\n"
        "- Medium: useful improvements or normal feature work.\n"
        "- Low: optional enhancements or lower-impact improvements.\n\n"

        "3. TIME ESTIMATION:\n"
        "- Estimate realistic completion time in minutes.\n"
        "- Return a positive integer in estimated_time_minutes.\n"
        "- Consider task complexity and developer experience.\n\n"

        "4. LEARNING OBJECTIVES:\n"
        "- Provide 2 to 5 specific learning objectives per task.\n"
        "- Describe actual technical skills or concepts the developer "
        "will practise.\n\n"

        "5. DEPENDENCY AWARENESS:\n"
        "- Identify prerequisite tasks when one task genuinely depends "
        "on another generated task.\n"
        "- Use the exact title of the prerequisite task in dependencies.\n"
        "- Return an empty array when no prerequisite is needed.\n"
        "- Never create circular dependencies or depend on a task "
        "that does not exist in this generated set.\n\n"

        "6. REPOSITORY CONTEXT AWARENESS:\n"
        "- Ground tasks in the supplied repository purpose, languages, "
        "frameworks, dependencies, and paths.\n"
        "- Prefer realistic improvements to the existing project.\n"
        "- Do not invent files, functions, APIs, or dependencies.\n"
        "- Do not suggest a technology that conflicts with the repository stack.\n\n"

        "7. TASK CATEGORIZATION:\n"
        "- Assign exactly one category per task.\n"
        "- Allowed values: feature, bug_fix, refactoring, security, "
        "testing, documentation, performance.\n"
        "- Match the category to the main purpose of the task.\n\n"

        "8. ACCEPTANCE CRITERIA:\n"
        "- Provide at least 2 concrete, independently verifiable criteria.\n"
        "- Include expected behaviour, inputs, outputs, edge cases, "
        "or error handling where relevant.\n"
        "- Avoid vague criteria such as 'works correctly' or "
        "'code should be clean'.\n\n"

        "9. DIVERSITY AND DUPLICATE DETECTION:\n"
        "- Make every challenge meaningfully different.\n"
        "- Do not create tasks that solve substantially the same problem "
        "under different titles.\n"
        "- Avoid overlapping implementation goals.\n\n"

        "10. IMPLEMENTATION REQUIREMENTS:\n"
        "- Set language to one of the repository languages: "
        f"{allowed_languages}.\n"
        "- Each requirements list must contain actionable implementation steps.\n"
        "- Keep tasks self-contained and suitable for isolated sandbox testing.\n"
        "- Do not require network access, external databases, or unlisted packages.\n"
        '- Do NOT include an "id" field. IDs are assigned automatically.\n\n'

        "OUTPUT FORMAT:\n"
        "Return ONLY a valid JSON array. No markdown fences, "
        "backticks, comments, or additional prose.\n"
        "Every task must contain exactly these fields:\n"
        "[\n"
        "  {\n"
        '    "title": "Short descriptive task title",\n'
        '    "problem_statement": "Clear engineering problem",\n'
        '    "requirements": ["Implementation requirement 1"],\n'
        '    "acceptance_criteria": ["Verifiable condition 1"],\n'
        '    "difficulty": "easy | medium | hard",\n'
        '    "language": "Repository programming language",\n'
        '    "priority": "high | medium | low",\n'
        '    "estimated_time_minutes": 60,\n'
        '    "learning_objectives": ["Technical learning objective"],\n'
        '    "dependencies": ["Exact prerequisite task title"],\n'
        '    "category": "feature | bug_fix | refactoring | security | '
        'testing | documentation | performance"\n'
        "  }\n"
        "]"
    )