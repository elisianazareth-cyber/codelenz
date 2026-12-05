from backend.modules.insights import quality
from backend.modules.insights.models import InsightEnvelope, InsightRun
from backend.modules.insights.source import get_repo_files
from backend.modules.insights.store import load, save


def test_feature_stub_uses_real_file_count_and_no_fake_findings():
    result = quality.analyze("https://github.com/a/b", {"src/main.py": "print(1)"})
    assert result.status == "ok"
    assert result.data["findings"] == []
    assert result.data["worst_files"] == []


def test_store_keeps_latest_and_previous(tmp_path, monkeypatch):
    import backend.modules.insights.store as store
    monkeypatch.setattr(store, "_root", tmp_path)
    first = InsightRun(repo_url="https://github.com/a/b", run_id="one", features={"quality": InsightEnvelope(status="ok")})
    second = InsightRun(repo_url="https://github.com/a/b", run_id="two", features={"quality": InsightEnvelope(status="partial")})
    store.save(first)
    store.save(second)
    result = store.load(first.repo_url)
    assert result.latest.run_id == "two"
    assert result.previous.run_id == "one"


def test_store_update_same_run_does_not_shift_history(tmp_path, monkeypatch):
    import backend.modules.insights.store as store
    monkeypatch.setattr(store, "_root", tmp_path)
    run = InsightRun(repo_url="https://github.com/a/b", run_id="one", features={})
    store.save(run)
    store.save(run.model_copy(update={"status": "ok"}))
    result = store.load(run.repo_url)
    assert result.latest.status == "ok"
    assert result.previous is None


def test_missing_git_reports_clear_unavailable(monkeypatch):
    import subprocess
    def missing(*args, **kwargs): raise FileNotFoundError("git")
    monkeypatch.setattr(subprocess, "run", missing)
    try:
        get_repo_files("https://github.com/a/b")
    except RuntimeError as exc:
        assert "tool unavailable" in str(exc)
    else:
        raise AssertionError("expected missing git error")


def test_static_features_detect_smells_pins_and_masked_secret(monkeypatch):
    from backend.modules.insights import debt, security
    files = {
        "src/smelly.py": """import warnings\nAPI_KEY = 'fake_test_key_1234567890'\n# TODO split later\ndef complicated(a, b, c, d):\n""" + "".join(f"    value_{i} = {i}\n" for i in range(55)) + "    return eval(a)\n",
        "requirements.txt": "httpx==0.1.0\n",
    }
    quality_result = quality.analyze("https://github.com/a/b", files)
    assert any(x["type"] == "long_function" for x in quality_result.data["findings"])
    assert 0 <= quality_result.data["quality_score"] <= 100

    class Response:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"info": {"version": "9.9.9"}}
    monkeypatch.setattr("backend.modules.insights.debt.httpx.get", lambda *a, **k: Response())
    class OSVResponse:
        status_code = 200
        def raise_for_status(self): pass
        def json(self): return {"results": [{}]}
    monkeypatch.setattr("backend.modules.insights.security.httpx.post", lambda *a, **k: OSVResponse())
    debt_result = debt.analyze("https://github.com/a/b", files)
    assert debt_result.data["outdated_dependencies"][0]["name"] == "httpx"
    assert debt_result.data["breakdown"]["todos"] == 1

    security_result = security.analyze("https://github.com/a/b", files)
    assert any(x["type"] == "api_key" for x in security_result.data["findings"])
    assert "fake_test_key_1234567890" not in str(security_result.data)


def test_task_difficulty_fixed_inputs_cover_beginner_and_expert():
    from backend.modules.insights.difficulty import score_task
    from backend.modules.insights.models import DifficultyTaskInput

    beginner = DifficultyTaskInput(task_id="t1", title="Rename label", requirements=["Use the requested label"], acceptance_criteria=["Label is visible"])
    easy_result = score_task(beginner, {})
    assert easy_result["level"] == "Beginner"
    assert easy_result["score"] == 16
    assert len(easy_result["reasons"]) >= 2

    source = "\n".join("value = value + 1" for _ in range(120))
    expert = DifficultyTaskInput(task_id="t2", title="Concurrent auth token handler", problem_statement="Update secure token locking", requirements=["one", "two", "three", "four", "five"], acceptance_criteria=["a", "b", "c", "d", "e"], affected_files=["auth.py"])
    findings = {"findings": [{"file": "auth.py", "type": "complex_function"}] * 3 + [{"file": f"{i}.py", "type": "bad_practice"} for i in range(17)]}
    hard_result = score_task(expert, {"auth.py": source}, findings)
    assert hard_result["level"] == "Expert"
    assert hard_result["score"] >= 75
    assert hard_result["related_files"] == ["auth.py"]


def test_explainer_fallback_does_not_echo_secret():
    from backend.modules.insights.explainer import explain
    source = 'API_KEY = "fake_key_value_123456789"\ndef run():\n    return True\n'
    result = explain("https://github.com/a/b", "src/app.py", {"src/app.py": source})
    assert result.status == "partial"
    assert result.data["target"] == "src/app.py"
    assert "fake_key_value_123456789" not in str(result.data)


def test_explainer_can_select_python_symbol():
    from backend.modules.insights.explainer import explain
    source = "def target():\n    return 'selected'\n\ndef other():\n    return 'unrelated'\n"
    result = explain("https://github.com/a/b", "src/app.py", {"src/app.py": source}, symbol="target")
    assert result.data["target"] == "src/app.py#target"
    assert result.data["what_it_does"].find("src/app.py#target") >= 0


def test_roadmap_fallback_links_items_to_actual_findings():
    from backend.modules.insights.roadmap import generate
    result = generate("Example repository summary", {"findings": [{"file": "src/app.py", "line_start": 8, "line_end": 12, "type": "complex_function"}]}, {}, {})
    assert result.status == "partial"
    item = result.data["long_term"][0]
    assert item["source_finding_ids"] == ["quality:src/app.py:8"]
    assert "complex_function" in item["why"]


def test_task_difficulty_is_saved_without_mutating_pipeline_run(tmp_path, monkeypatch):
    import backend.modules.insights.store as store
    from backend.modules.insights.models import InsightEnvelope
    monkeypatch.setattr(store, "_root", tmp_path)
    store.save_task_difficulty("https://github.com/a/b", InsightEnvelope(status="ok", data={"tasks": {"task-1": {"level": "Beginner"}}}))
    history = store.load("https://github.com/a/b")
    assert history.latest is None
    assert history.task_difficulty.data["tasks"]["task-1"]["level"] == "Beginner"


def test_pr_review_url_and_added_line_parsing():
    from backend.modules.insights.pr_review import _lines, parse_change_url
    assert parse_change_url("https://github.com/acme/app/pull/42") == ("acme", "app", "pull", "42")
    assert parse_change_url("https://github.com/acme/app/compare/main...feature/x")[2:] == ("compare", "main...feature/x")
    assert _lines("@@ -10,2 +14,3 @@\n same\n+added\n-removed\n+next") == {15, 16}


def test_practice_skill_profile_aggregates_only_saved_attempts(tmp_path, monkeypatch):
    from backend.modules.insights import skills
    from backend.modules.insights.models import PracticeAttempt
    monkeypatch.setattr(skills, "_root", tmp_path)
    monkeypatch.setattr(skills, "_call_llm", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("offline")))
    assert skills.build_profile("user-a").data["has_attempts"] is False
    for passed in (True, False):
        skills.save_attempt("user-a", PracticeAttempt(attempt_id=str(passed), task_id="task-a", task_type="feature", difficulty_level="Beginner", language="Python", passed=passed, tests_passed=int(passed), tests_total=1, time_taken_seconds=8, attempts=1))
    profile = skills.build_profile("user-a")
    assert profile.data["per_task_type"]["feature"] == {"score": 50, "attempts": 2, "passed": 1}
    assert profile.data["summary_source"] == "mock"
    assert skills.load_attempts("user-b") == []


def test_health_reads_coverage_only_from_actual_report():
    from backend.modules.insights.health import analyze
    missing = analyze("https://github.com/a/b", {"src/main.py": "pass"})
    actual = analyze("https://github.com/a/b", {"coverage.xml": '<coverage line-rate="0.76"></coverage>'})
    assert missing.data["coverage_percent"] is None
    assert actual.data["coverage_percent"] == 76.0


