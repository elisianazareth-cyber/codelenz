# Contributing to CodeLenz

CodeLenz is structured so all 4 teammates can build and test their module independently while keeping the end-to-end pipeline runnable at all times.

## Branching Rules

1. **Never commit or push directly to `main`.**
2. Create a feature branch from `main` named after your module or task:
   - `feature/repo-analyzer` (Person 1)
   - `feature/task-generator` (Person 2)
   - `feature/solution-test-gen` (Person 3)
   - `feature/validation-sandbox` (Person 4)
   - `fix/<short-description>` for bug fixes
3. Keep each PR scoped to your owned folder (`backend/modules/<your-module>/`) and its unit tests.
4. Run `pytest backend/tests -v` and `npm run build` (inside `frontend/`) before opening a PR.

## Shared Contracts Rule (Read Carefully)

> **Do NOT change shared schemas (`backend/shared/schemas.py` or `frontend/src/types/api.ts`) without telling the team first.**

- Every module communicates strictly through the Pydantic models in `backend/shared/schemas.py`.
- Do **not** change existing exported function signatures:
  - `analyze_repo(repo_url: str) -> RepoAnalysis`
  - `generate_tasks(analysis: RepoAnalysis, n: int = 3) -> list[Task]`
  - `generate_solution(task: Task) -> Solution`
  - `generate_tests(task: Task) -> TestSuite`
  - `validate(solution: Solution, tests: TestSuite) -> ValidationResult`
  - `build_report(results: list[ValidationResult]) -> Report`
- If a schema change is genuinely required:
  1. Propose it in team chat before editing.
  2. Update `backend/shared/schemas.py`, `backend/shared/mocks/*.json`, and `frontend/src/types/api.ts` in the same PR.
  3. Confirm all `pytest` checks pass.
