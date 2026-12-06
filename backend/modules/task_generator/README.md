# Task Generator Module (Person 2)

Generates coding benchmark tasks (`list[Task]`) grounded in a repository's `RepoAnalysis` using an OpenAI-compatible `/chat/completions` endpoint. Repository runs do not substitute shared demo tasks when generation fails.

## Interface

```python
from backend.modules.task_generator import generate_tasks

tasks = generate_tasks(analysis, n=3)
```

* Returns `[]` when `n <= 0` and caps `n` at `20`.
* Assigns task types round-robin across `new feature`, `bug fix`, `refactor`, `tests`, and `performance`.
* Validates each generated item with `Task.model_validate`, deduplicates by normalized title, retries up to 3 times with exponential backoff + jitter for missing/invalid items or transient errors, and assigns sequential IDs (`task-001`, `task-002`, ...).
* Raises a clear error if `LLM_API_KEY` is missing or no repository-grounded tasks can be generated after retries. This prevents unrelated repositories from receiving shared demo tasks and misleading reliability reports.
* If the provider returns some valid tasks but fewer than requested, returns the valid repository-grounded tasks without demo-task top-ups.

## Environment Variables

Configure these in `.env` (see `.env.example` for placeholders):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `LLM_API_KEY` | *(empty)* | API key for the OpenAI-compatible provider. Required for repository-specific pipeline runs. |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | Base URL for `/chat/completions` (for Gemini's OpenAI-compatible endpoint, set `https://generativelanguage.googleapis.com/v1beta/openai`). |
| `LLM_MODEL` | `gpt-4o-mini` | Model identifier sent in the request payload (e.g. `gemini-2.5-flash`). |
| `LLM_TIMEOUT` | `30` | Per-request HTTP timeout in seconds. |
