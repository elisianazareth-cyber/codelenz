# codelenz

**CodeLenz** reads a GitHub repository, detects its languages, frameworks, and purpose, synthesizes coding benchmark tasks, generates candidate solutions alongside independent acceptance-criteria tests, validates them inside an isolated sandbox, and produces a reliability and diversity report.

---

## Architecture

```mermaid
flowchart LR
    Repo["GitHub Repo URL"] --> P1["1. Repo Analyzer<br/>(analyze_repo)"]
    P1 -->|RepoAnalysis| P2["2. Task Generator<br/>(generate_tasks)"]
    P2 -->|Task[]| P3A["3a. Solution Generator<br/>(generate_solution)"]
    P2 -->|Task[]| P3B["3b. Test Generator<br/>(generate_tests)"]
    P3A -->|Solution[]| P4["4. Sandbox Validator<br/>(validate)"]
    P3B -->|TestSuite[]| P4
    P4 -->|ValidationResult[]| P5["5. Report Builder<br/>(build_report)"]
    P5 --> UI["React + Tailwind Dashboard"]
```

> **Test Independence Rule:** `generate_tests(task)` receives **only** the `Task` (its requirements and acceptance criteria) and never inspects `Solution`.

---

## Team Ownership

| Owner | Folder | Responsibility | Exported Interface |
| :--- | :--- | :--- | :--- |
| **Person 1** | `backend/modules/repo_analyzer/` | Clone/fetch GitHub repo, detect languages, frameworks, dependencies, structure & purpose | `analyze_repo(repo_url: str) -> RepoAnalysis` |
| **Person 2** | `backend/modules/task_generator/` | Generate diverse coding tasks grounded in repository analysis | `generate_tasks(analysis: RepoAnalysis, n: int) -> list[Task]` |
| **Person 3** | `backend/modules/solution_test_gen/` | Generate reference solutions and independent acceptance-criteria test suites | `generate_solution(task: Task) -> Solution`<br/>`generate_tests(task: Task) -> TestSuite` |
| **Person 4** | `backend/modules/validation/` | Run solution + test suite in isolated Docker/subprocess sandbox and aggregate metrics | `validate(solution: Solution, tests: TestSuite) -> ValidationResult`<br/>`build_report(results: list[ValidationResult]) -> Report` |
| **Shared** | `backend/shared/` | Common Pydantic data contracts and mock JSON fixtures | `schemas.py`, `mocks/*.json` |
| **Core** | `backend/orchestrator/` & `frontend/` | Async 5-stage pipeline orchestrator, FastAPI endpoints, and UI shell | `pipeline.py`, `main.py` |

---

## Local Setup

### 1. Environment Variables
```bash
cp .env.example .env
```

### 2. Backend (Python 3.11 + FastAPI)
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd ..
uvicorn backend.main:app --reload --port 8000
```

Run the end-to-end mock pipeline tests:
```bash
pytest backend/tests -v
```

### 3. Frontend (React + Vite + TypeScript + Tailwind)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 4. Docker Compose
```bash
docker compose up --build
```
- Backend API & Swagger docs: `http://localhost:8000/docs`
- Frontend UI: `http://localhost:5173`

---

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health check |
| `POST` | `/analyze` | Run Stage 1 (`RepoAnalysis`) |
| `POST` | `/tasks` | Run Stage 2 (`list[Task]`) |
| `POST` | `/solutions` | Run Stage 3 (`Solution`) |
| `POST` | `/tests` | Run Stage 4 (`TestSuite`) |
| `POST` | `/validate` | Run Stage 5 (`ValidationResult`) |
| `GET` | `/report` | Fetch latest `Report` |
| `POST` | `/run-pipeline` | Launch async 5-stage pipeline |
| `GET` | `/pipeline/{run_id}` | Poll live per-stage status (`pending`/`running`/`done`/`failed`) |

**CodeLenz** reads a GitHub repository, detects its languages, frameworks, and purpose, synthesizes coding benchmark tasks, generates candidate solutions alongside independent acceptance-criteria tests, validates them inside an isolated sandbox, and produces a reliability and diversity report.

---

## Architecture

```mermaid
flowchart LR
    Repo["GitHub Repo URL"] --> P1["1. Repo Analyzer<br/>(analyze_repo)"]
    P1 -->|RepoAnalysis| P2["2. Task Generator<br/>(generate_tasks)"]
    P2 -->|Task[]| P3A["3a. Solution Generator<br/>(generate_solution)"]
    P2 -->|Task[]| P3B["3b. Test Generator<br/>(generate_tests)"]
    P3A -->|Solution[]| P4["4. Sandbox Validator<br/>(validate)"]
    P3B -->|TestSuite[]| P4
    P4 -->|ValidationResult[]| P5["5. Report Builder<br/>(build_report)"]
    P5 --> UI["React + Tailwind Dashboard"]
```

> **Test Independence Rule:** `generate_tests(task)` receives **only** the `Task` (its requirements and acceptance criteria) and never inspects `Solution`.

---

## Team Ownership

| Owner | Folder | Responsibility | Exported Interface |
| :--- | :--- | :--- | :--- |
| **Person 1** | `backend/modules/repo_analyzer/` | Clone/fetch GitHub repo, detect languages, frameworks, dependencies, structure & purpose | `analyze_repo(repo_url: str) -> RepoAnalysis` |
| **Person 2** | `backend/modules/task_generator/` | Generate diverse coding tasks grounded in repository analysis | `generate_tasks(analysis: RepoAnalysis, n: int) -> list[Task]` |
| **Person 3** | `backend/modules/solution_test_gen/` | Generate reference solutions and independent acceptance-criteria test suites | `generate_solution(task: Task) -> Solution`<br/>`generate_tests(task: Task) -> TestSuite` |
| **Person 4** | `backend/modules/validation/` | Run solution + test suite in isolated Docker/subprocess sandbox and aggregate metrics | `validate(solution: Solution, tests: TestSuite) -> ValidationResult`<br/>`build_report(results: list[ValidationResult]) -> Report` |
| **Shared** | `backend/shared/` | Common Pydantic data contracts and mock JSON fixtures | `schemas.py`, `mocks/*.json` |
| **Core** | `backend/orchestrator/` & `frontend/` | Async 5-stage pipeline orchestrator, FastAPI endpoints, and UI shell | `pipeline.py`, `main.py` |

---

## Local Setup

### 1. Environment Variables
```bash
cp .env.example .env
```

### 2. Backend (Python 3.11 + FastAPI)
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd ..
uvicorn backend.main:app --reload --port 8000
```

Run the end-to-end mock pipeline tests:
```bash
pytest backend/tests -v
```

### 3. Frontend (React + Vite + TypeScript + Tailwind)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 4. Docker Compose
```bash
docker compose up --build
```
- Backend API & Swagger docs: `http://localhost:8000/docs`
- Frontend UI: `http://localhost:5173`

---

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health check |
| `POST` | `/analyze` | Run Stage 1 (`RepoAnalysis`) |
| `POST` | `/tasks` | Run Stage 2 (`list[Task]`) |
| `POST` | `/solutions` | Run Stage 3 (`Solution`) |
| `POST` | `/tests` | Run Stage 4 (`TestSuite`) |
| `POST` | `/validate` | Run Stage 5 (`ValidationResult`) |
| `GET` | `/report` | Fetch latest `Report` |
| `POST` | `/run-pipeline` | Launch async 5-stage pipeline |
| `GET` | `/pipeline/{run_id}` | Poll live per-stage status (`pending`/`running`/`done`/`failed`) |
