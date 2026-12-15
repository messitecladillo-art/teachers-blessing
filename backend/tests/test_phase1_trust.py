"""Offline regression tests for verified outputs and rubric grading."""
import asyncio
import json
import sys
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from core import database
from engines import analytics_engine, rubric_grader, self_repair
from engines.math_verifier import run_symbolic_checks
from routers import exam


@pytest.mark.parametrize("kind", ["derivative", "integral", "evaluate", "extrema", "solve"])
def test_no_assertion(kind):
    result = run_symbolic_checks([{"type": kind, "expr": "x**2"}])
    assert result["status"] == "needs_review"
    assert result["passed"] == result["asserted_total"] == 0
    assert result["checks"][0]["passed"] is None
    assert result["checks"][0]["asserted"] is False


def test_complete_real_roots():
    check = {"type": "solve", "equation": "x**2=1", "expected_roots": [1]}
    assert run_symbolic_checks([check])["status"] == "mismatch"
    assert run_symbolic_checks([dict(check, domain="x > 0")])["status"] == "verified"
    assert run_symbolic_checks([dict(check, expected_roots=[-1, 1, 2])])["status"] == "mismatch"


def test_extrema_and_identity():
    check = {"type": "extrema", "expr": "x**3-3*x**2+2", "expected_points": [0, 2],
             "expected_extrema": [{"x": 0, "kind": "极大", "value": 2}, {"x": 2, "kind": "极小", "value": -2}]}
    assert run_symbolic_checks([check])["verification_tier"] == "symbolic_verified"
    check["expected_extrema"][1]["kind"] = "极大"
    assert run_symbolic_checks([check])["status"] == "mismatch"
    for lhs, rhs in [("x", "1.2345"), ("x", "y")]:
        assert run_symbolic_checks([{"type": "equality", "lhs": lhs, "rhs": rhs}])["status"] == "mismatch"


def test_evidence():
    result = run_symbolic_checks([], [{"label": "出处", "detail": "教材"}])
    assert result["status"] == "needs_review"
    assert result["verification_tier"] == "ai_self_checked"
    assert result["passed"] == result["asserted_total"] == 0
    assert result["checks"][0]["passed"] is None


@pytest.mark.parametrize("paper", [True, False])
def test_repair_history_and_guard(monkeypatch, paper):
    check = {"type": "derivative", "expr": "x**2", "expected": "3*x"}
    draft = {"stem": "求导", "steps": ["求导"], "answer": "3*x", "final_answer": "3*x", "sympy_checks": [check]}
    candidates = [[], [dict(check, expected="")], [dict(check, expected="2*x")]]
    mock = AsyncMock(side_effect=[(dict(draft, sympy_checks=c, answer="2*x", final_answer="2*x"), "") for c in candidates])
    monkeypatch.setattr(self_repair, "call_llm_json", mock)
    if paper:
        obj, count = asyncio.run(self_repair.verify_and_repair_exam({"questions": [draft]}, max_retries=3))
        result = obj["questions"][0]["verification"]
        assert count == 1
    else:
        _, result = asyncio.run(self_repair.verify_and_repair_tutor_solution(
            question="求导", subject="数学", parsed=draft, max_retries=3))
    assert result["status"] == "verified"
    history = result["repair_history"]
    assert [x["after_status"] for x in history] == ["mismatch", "mismatch", "verified"]
    assert history[0]["rejected"] and history[1]["rejected"]
    assert history[-1]["initial_final_answer"] == "3*x"
    assert history[-1]["repaired_final_answer"] == "2*x"


@pytest.mark.parametrize("text", ["", "略", "不知道", "我完全不知道怎么做", "11111111", "哈哈哈哈哈哈", "这是一段完全无关的凑字数回答哈哈哈"])
def test_no_credit_for_length(monkeypatch, text):
    mock = AsyncMock()
    monkeypatch.setattr(rubric_grader, "call_llm_json", mock)
    q = {"answer": "42", "type": "计算题", "score": 10}
    assert exam._grade_single_question(q, text)[0] == 0
    result = asyncio.run(rubric_grader.grade_subjective_question(q, text))
    assert result.earned == 0 and result.grading_mode == "empty_zero"
    mock.assert_not_awaited()


def test_equivalence_and_timeout(monkeypatch):
    mock = AsyncMock(side_effect=TimeoutError())
    monkeypatch.setattr(rubric_grader, "call_llm_json", mock)
    q = {"answer": "(1-a*x)/x", "score": 10}
    result = asyncio.run(rubric_grader.grade_subjective_question(q, "1/x - a"))
    assert result.earned == 10 and result.grading_mode == "symbolic_exact"
    mock.assert_not_awaited()
    result = asyncio.run(rubric_grader.grade_subjective_question(q, "1/x"))
    assert result.grading_mode == "pending_teacher_review" and result.needs_teacher_review
    assert result.earned == 0 and not result.is_ok


def test_step_conservation(monkeypatch):
    q = {"score": 5, "answer": "2*x", "rubric_steps": [{"step_id": 1, "points": 2}, {"step_id": 2, "points": 3}]}
    response = {"earned": 99, "step_scores": [{"step_id": 1, "earned_points": 99, "max_points": 99},
                                             {"step_id": 2, "earned_points": -1, "error_tag": "符号错误"}]}
    monkeypatch.setattr(rubric_grader, "call_llm_json", AsyncMock(return_value=(response, "")))
    result = asyncio.run(rubric_grader.grade_subjective_question(q, "-2*x"))
    assert result.earned == 2 and result.error_tags == ["符号错误"]
    response["step_scores"][1]["step_id"] = 1
    result = asyncio.run(rubric_grader.grade_subjective_question(q, "-2*x"))
    assert result.needs_teacher_review and result.earned == 0


def test_statistics(monkeypatch):
    monkeypatch.setattr(analytics_engine, "_render_analytics_chart", lambda *args: None)
    rows = analytics_engine.desensitize_csv_text("姓名,总分,题一(5分),题二(5分)\n甲,2,1,1\n乙,4,2,2\n丙,8,4,4")
    result = analytics_engine.compute_deterministic_analytics(rows, "test")
    stats = result["summary"]
    assert result["spec_version"] == "analytics_v2"
    assert stats["cronbach_alpha"] == 1 and stats["reliability_label"] == "优秀"
    assert stats["skewness"] == 0.935 and stats["difficulty_diagnosis"] == "偏难"
    rows["rows"] = rows["rows"][:1]
    stats = analytics_engine.compute_deterministic_analytics(rows, "test")["summary"]
    assert stats["cronbach_alpha"] is None and stats["skewness"] is None


@pytest.fixture
def isolated_db(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "phase1.sqlite")
    database.init_db()


def test_default_status(isolated_db):
    art = database.upsert_artifact(None, title="t", category="c", module="m", filename="f",
                                   file_path="f", mime_type="text/plain", size_bytes=0)
    assert art["verified_status"] == "unverified"
    database.log_telemetry("test", "test")
    with database.get_conn() as conn:
        assert conn.execute("SELECT verified_ok FROM telemetry_events").fetchone()[0] == 0


def test_parallel_submission(monkeypatch, isolated_db, tmp_path):
    q = {"type": "计算题", "answer": "42", "score": 10, "knowledge_point": "代入"}
    with database.get_conn() as conn:
        conn.execute("INSERT INTO exams(id,title,subject,grade_level,exam_json,created_at,updated_at) VALUES ('e','t','m','g',?,0,0)",
                     (json.dumps({"questions": [q, q]}),))
    calls = []
    async def delayed(**kwargs):
        calls.append("started")
        await asyncio.sleep(0)
        calls.append("ended")
        raise TimeoutError()
    monkeypatch.setattr(rubric_grader, "call_llm_json", delayed)
    monkeypatch.setattr(analytics_engine, "_render_analytics_chart", lambda *args: None)
    report = tmp_path / "report.docx"
    report.touch()
    monkeypatch.setattr(exam, "compile_analytics_docx", lambda *args: report)
    response = asyncio.run(exam.submit_online_exam("e", exam.ExamSubmitReq(answers={"0": "41", "1": "39"})))
    sub = response["submission"]
    assert sub["logged_error_count"] == sub["score"] == 0
    assert calls == ["started", "started", "ended", "ended"]
    assert all(r["needs_teacher_review"] for r in sub["item_results"])
    with database.get_conn() as conn:
        assert json.loads(conn.execute("SELECT item_results_json FROM exam_submissions").fetchone()[0]) == sub["item_results"]
        assert conn.execute("SELECT verified_status FROM artifacts").fetchone()[0] == "needs_review"


def test_no_stale_exam_verification():
    questions = [{"verification": {"status": "verified"}, "answer": "甲"}]
    paper = exam._verify_exam_questions({"questions": questions})
    assert not exam._exam_verified(paper)
    questions[0]["sympy_checks"] = [{"type": "evaluate", "expr": "x", "at": 0, "expected": 0}]
    assert exam._exam_verified(exam._verify_exam_questions(paper))
    questions.append({"sympy_checks": [{"type": "evaluate", "expr": "1", "expected": 2}]})
    assert not exam._exam_verified(exam._verify_exam_questions(paper))


def test_failed_repair_keeps_mismatch(monkeypatch):
    draft = {"steps": ["求值"], "final_answer": "3",
             "sympy_checks": [{"type": "evaluate", "expr": "1+1", "expected": 3}]}
    mock = AsyncMock(side_effect=[TimeoutError(), (dict(draft, sympy_checks=[]), "")])
    monkeypatch.setattr(self_repair, "call_llm_json", mock)
    retained, result = asyncio.run(self_repair.verify_and_repair_tutor_solution(
        question="1+1", subject="数学", parsed=draft))
    assert retained == draft
    assert result["status"] == "mismatch" and not result["auto_repaired"]
    assert len(result["repair_history"]) == 2


def test_old_paper_steps_and_rounding(monkeypatch):
    q = {"type": "解答题", "score": 5, "answer": "2*x", "analysis": "先整理后求导"}
    mock = AsyncMock(return_value=({"step_scores": [
        {"step_id": "a", "max_points": 2, "earned_points": 1.4, "error_tag": "符号错误"},
        {"step_id": "b", "max_points": 3, "earned_points": 3}]}, ""))
    monkeypatch.setattr(rubric_grader, "call_llm_json", mock)
    result = asyncio.run(rubric_grader.grade_subjective_question(q, "-2*x"))
    assert result.earned == 4.5 and not result.is_ok
    assert mock.await_args.kwargs["temperature"] == 0


def test_multipart_zero_and_no_partial_credit_by_length():
    q = {"score": 10, "parts": [{"answer": 0, "points": 9}, {"answer": "42", "points": 1}]}
    earned, _, correct, _ = exam._grade_single_question(q, {"0": 0, "1": "我完全不知道怎么做"})
    assert earned == 9 and not correct
    result = asyncio.run(rubric_grader.grade_subjective_question(q, {"0": 0, "1": 42}))
    assert result.earned == 10 and result.is_ok


def test_undefined_alpha_and_skew(monkeypatch):
    monkeypatch.setattr(analytics_engine, "_render_analytics_chart", lambda *args: None)
    rows = analytics_engine.desensitize_csv_text("姓名,总分,题一,题二\n甲,5,1,4\n乙,5,2,3\n丙,5,4,1")
    stats = analytics_engine.compute_deterministic_analytics(rows, "test")["summary"]
    assert stats["cronbach_alpha"] is stats["skewness"] is None
    assert stats["reliability_label"] is stats["difficulty_diagnosis"] is None


@pytest.mark.parametrize("answer,reference", [(r"\frac{1-ax}{x}", "1/x - a"), (r"\sqrt{x+1}", "(x+1)**(1/2)")])
def test_keyboard_equivalence_without_llm(monkeypatch, answer, reference):
    blocked = AsyncMock(side_effect=AssertionError("Must not call LLM"))
    monkeypatch.setattr(rubric_grader, "call_llm_json", blocked)
    result = asyncio.run(rubric_grader.grade_subjective_question({"score": 5, "answer": reference}, answer))
    assert result.grading_mode == "symbolic_exact"
    assert result.earned == 5
    blocked.assert_not_called()


@pytest.mark.parametrize("expression,status", [("1=2", "mismatch"), ("x+1=x+2", "mismatch"), ("x^2-1=0", "verified")])
def test_freeform_equation_truth(expression, status):
    from engines.math_verifier import verify_freeform_expression
    result = verify_freeform_expression(expression)
    assert result["status"] == status
    assert result["verification_tier"] == ("mismatch" if status == "mismatch" else "symbolic_verified")


def test_fill_modes_without_llm(monkeypatch, isolated_db, tmp_path):
    qs = [{"type": "填空题", "answer": "1/x-a", "score": 5},
          {"type": "fill", "answer": "2", "score": 5},
          {"type": "填空题", "answer": "2", "score": 5}]
    with database.get_conn() as conn:
        conn.execute("INSERT INTO exams(id,title,subject,grade_level,exam_json,created_at,updated_at) VALUES ('fill','t','m','g',?,0,0)",
                     (json.dumps({"questions": qs}),))
    blocked = AsyncMock(side_effect=AssertionError("Must not call LLM"))
    monkeypatch.setattr(rubric_grader, "call_llm_json", blocked)
    monkeypatch.setattr(analytics_engine, "_render_analytics_chart", lambda *args: None)
    report = tmp_path / "report.docx"
    report.touch()
    monkeypatch.setattr(exam, "compile_analytics_docx", lambda *args: report)
    result = asyncio.run(exam.submit_online_exam("fill", exam.ExamSubmitReq(
        answers={"0": r"\frac{1-ax}{x}", "1": "", "2": "3"})))
    assert [i["grading_mode"] for i in result["submission"]["item_results"]] == [
        "symbolic_exact", "empty_zero", "local_mismatch"]
    blocked.assert_not_called()
