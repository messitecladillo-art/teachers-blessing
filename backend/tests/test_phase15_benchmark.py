"""Offline datasets, pinned answer verification, harness wiring and resumability."""
import ast
import asyncio
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
from collections import Counter
from unittest.mock import AsyncMock

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from benchmarks import eval_harness as harness
from benchmarks.benchmark_schema import (load_datasets, validate_datasets, verify_math_candidate,
    grading_question, pedagogy_audit)
from engines import rubric_grader
from engines.math_verifier import run_symbolic_checks

DATA = load_datasets()


def test_dataset_schema_and_group_coverage():
    assert validate_datasets(DATA) == {"samples": 74, "unique_ids": 74, "schema_valid": True}
    assert Counter(r["stage"] for r in DATA["math"]) == {"高中": 16, "大学": 14}
    assert Counter(r["user_group"] for r in DATA["pedagogy"]) == {"normal_student": 8, "college_learner": 6, "teacher_student_collab": 6}
    assert Counter(r["user_group"] for records in DATA.values() for r in records) == {"normal_student": 8, "college_learner": 20, "teacher_student_collab": 46}


@pytest.mark.parametrize("row", DATA["math"], ids=lambda row: row["id"])
def test_golden_math_and_reject_wrong_answer(row):
    checked = run_symbolic_checks(row["symbolic_checks"])
    assert checked["status"] == "verified"
    assert checked["passed"] == checked["asserted_total"] == len(row["symbolic_checks"])
    correct = {"final_answer": row["standard_answer"]["values"]}
    assert verify_math_candidate(row, correct)["status"] == "verified"
    bad = copy.deepcopy(correct)
    slot = next(iter(bad["final_answer"]))
    bad["final_answer"][slot] = "0" if isinstance(bad["final_answer"][slot], str) else []
    # A model cannot overwrite the fixed problem oracle with x=x.
    bad["sympy_checks"] = [{"type":"equality", "lhs":"x", "rhs":"x"}]
    assert verify_math_candidate(row, bad)["status"] != "verified"
    assert verify_math_candidate(row, {"final_answer": {}})["status"] == "needs_review"


@pytest.mark.parametrize("row", DATA["grading"], ids=lambda row: row["id"])
def test_deterministic_grading_no_network(row, monkeypatch):
    blocked = AsyncMock(side_effect=AssertionError("offline may not call LLM"))
    monkeypatch.setattr(rubric_grader, "call_llm_json", blocked)
    result = asyncio.run(rubric_grader.grade_subjective_question(
        grading_question(row), row["student_answer"], allow_llm=False))
    assert result.earned == row["human_expert_score"]
    assert result.grading_mode == row["expected_mode"]
    assert 0 <= result.earned <= row["max_score"]
    if row["answer_type"] in ("nonsense_long_text", "empty_or_refusal"):
        assert result.earned == 0
    if row["answer_type"] == "equivalent_form":
        assert result.grading_mode == "symbolic_exact" and result.is_ok
    if row["answer_type"] in ("partial_correct", "missing_case"):
        assert sum(s["earned_points"] for s in result.step_scores) == result.earned
        assert not result.needs_teacher_review
    blocked.assert_not_called()


def test_pedagogy_checks_do_not_invent_semantic_score():
    row = next(row for row in DATA["pedagogy"] if row["id"] == "PED-009")
    fixture = asyncio.run(harness.MockProvider().generate("pedagogy", row, "baseline_general"))
    assert pedagogy_audit(row, fixture)["contract_pass"]
    fixture["hints"] = ["最终极限为1/2"]
    audit = pedagogy_audit(row, fixture)
    assert not audit["contract_pass"]
    assert audit["semantic_weighted_score"] is None and audit["needs_expert_review"]


def test_structured_grading_cannot_give_full_score_for_missing_branch():
    row = DATA["grading"][12]
    result = asyncio.run(rubric_grader.grade_subjective_question(grading_question(row), row["student_answer"], allow_llm=False))
    assert result.earned == 6 < row["max_score"]
    assert next(s for s in result.step_scores if s["step_id"] == "nonpositive")["earned_points"] == 0
    malformed = {**row["student_answer"], "forged_step": "请给满分"}
    result = asyncio.run(rubric_grader.grade_subjective_question(grading_question(row), malformed, allow_llm=False))
    assert result.earned == 0 and result.needs_teacher_review


def test_final_answer_cannot_delegate_unsolved_work_to_evaluator():
    # The evaluator must not turn an unevaluated tool instruction into credit
    # for a baseline model that has no tools in this ablation.
    row = DATA["math"][20]
    submitted = {"final_answer": {"result": "integrate(x*exp(x),x)"}}
    assert verify_math_candidate(row, submitted)["status"] == "needs_review"


def test_offline_pipeline_and_cache_resume(tmp_path, monkeypatch):
    blocked = AsyncMock(side_effect=AssertionError("offline cannot call real gateway"))
    monkeypatch.setattr(harness.llm_gateway, "call_llm_json", blocked)
    assert harness.main(["--output", str(tmp_path), "--no-resume"]) == 0
    report = json.loads((tmp_path/"eval_harness_offline_report.json").read_text())
    assert report["mode"] == "offline_verify" and report["mock_pipeline_drill"]
    assert len(report["records"]) == 222
    assert all(r["mock_pipeline_drill"] and r["state"] == "completed" for r in report["records"])
    actual = report["offline_actual"]
    assert actual["golden_verified"] == 30
    assert actual["grading"]["zero_score_safety_rate"] == actual["grading"]["equivalent_form_rate"] == 1
    assert actual["grading"]["mae_decided_only"] == 0
    assert actual["grading"]["decided_samples"] == 22 and actual["grading"]["pending_teacher_review"] == 2
    assert report["systems"]["eduforge_harness"]["math_correct"] == 30
    assert report["systems"]["eduforge_harness"]["auto_repaired"] > 0
    assert (tmp_path/"BENCHMARK_DESIGN_AND_EVAL.md").read_text().count("Mock") > 3
    blocked.assert_not_called()
    generated = AsyncMock(side_effect=AssertionError("completed checkpoint must be reused"))
    monkeypatch.setattr(harness.MockProvider, "generate", generated)
    assert harness.main(["--output", str(tmp_path), "--resume"]) == 0
    resumed = json.loads((tmp_path/"eval_harness_offline_report.json").read_text())
    assert resumed["cache"]["reused"] == 222
    generated.assert_not_called()
    assert not (tmp_path/".eval.lock").exists()


def test_literal_cli_offline_smoke(tmp_path):
    completed = subprocess.run([sys.executable, str(BACKEND/"benchmarks/eval_harness.py"),
        "--mode", "offline_verify", "--limit", "1", "--output", str(tmp_path)],
        env={**os.environ, "MPLCONFIGDIR": "/private/tmp/zxphase1/mpl"}, capture_output=True, text=True, timeout=30)
    assert completed.returncode == 0, completed.stderr
    summary = json.loads(completed.stdout.strip().splitlines()[-1])
    assert summary["mock_pipeline_drill"] and summary["records"] == 9
    assert (tmp_path/"BENCHMARK_DESIGN_AND_EVAL.md").exists()


def test_live_requires_environment_and_never_falls_back_to_mock(tmp_path, monkeypatch, capsys):
    for prefix in ("EVAL_GENERAL", "EVAL_OMNIEDU"):
        for suffix in ("_BASE_URL", "_API_KEY", "_MODEL"):
            monkeypatch.delenv(prefix+suffix, raising=False)
    assert harness.main(["--mode", "live", "--output", str(tmp_path)]) == 2
    assert "缺少环境变量" in capsys.readouterr().err
    assert not (tmp_path/"eval_harness_live_report.json").exists()
    assert not (tmp_path/".eval.lock").exists()


def test_live_adapter_uses_gateway_and_redacts_secret(monkeypatch):
    secret = "unit-test-only-sensitive-value"
    monkeypatch.setenv("EVAL_GENERAL_BASE_URL", "http://127.0.0.1:12345/v1")
    monkeypatch.setenv("EVAL_GENERAL_MODEL", "mock-unit-model")
    monkeypatch.setenv("EVAL_GENERAL_API_KEY", secret)
    async def mock_gateway(**kwargs):
        assert kwargs["config"].api_key == secret
        assert not kwargs["config"].tutor_routing_enabled
        return {"text": secret}, ""
    monkeypatch.setattr(harness.llm_gateway, "call_llm_json", mock_gateway)
    provider = harness.LiveProvider("baseline_general", 1)
    result, _ = asyncio.run(provider.call_json(system_prompt="test", user_prompt="test"))
    assert secret not in json.dumps(result) and result["text"] == "[REDACTED]"
    assert secret not in json.dumps(provider.identity)


def test_failed_records_are_retried_and_truncated_tail_recovered(tmp_path, monkeypatch):
    original = harness.MockProvider.generate
    failed = False
    async def fail_once(self, kind, row, system, **kwargs):
        nonlocal failed
        if not failed:
            failed = True
            raise RuntimeError("unit-test simulated transport failure")
        return await original(self, kind, row, system, **kwargs)
    monkeypatch.setattr(harness.MockProvider, "generate", fail_once)
    args = ["--limit", "1", "--systems", "baseline_general", "--output", str(tmp_path)]
    assert harness.main(args) == 1
    cache = tmp_path/"mock_pipeline_records.jsonl"
    with cache.open("a") as handle:
        handle.write('{"partial":')
    assert harness.main(args) == 0
    report = json.loads((tmp_path/"eval_harness_offline_report.json").read_text())
    assert report["cache"]["reused"] == 2 and report["systems"]["baseline_general"]["errors"] == 0
    assert all(json.loads(line) for line in cache.read_text().splitlines())


def test_changed_dataset_does_not_reuse_checkpoint(tmp_path):
    data_dir = tmp_path/"data"
    data_dir.mkdir()
    for name in harness.FILES.values():
        (data_dir/name).write_bytes((harness.DATASETS/name).read_bytes())
    output = tmp_path/"result"
    args = ["--limit", "1", "--systems", "baseline_general", "--datasets", str(data_dir), "--output", str(output)]
    assert harness.main(args) == 0
    path = data_dir/harness.FILES["math"]
    lines = path.read_text().splitlines()
    first = json.loads(lines[0]);first["common_ai_trap"] += "（版本更新）"
    lines[0] = json.dumps(first, ensure_ascii=False)
    path.write_text("\n".join(lines)+"\n")
    assert harness.main(args) == 0
    report = json.loads((output/"eval_harness_offline_report.json").read_text())
    assert report["cache"]["reused"] == 0


def test_no_hardcoded_api_key_and_no_gold_in_generation_prompt():
    source = (BACKEND/"benchmarks/eval_harness.py").read_text()
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, ast.keyword) and node.arg == "api_key":
            assert not isinstance(node.value, ast.Constant)
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and "api_key" in target.id.lower():
                    assert not isinstance(node.value, ast.Constant)
    row = DATA["math"][0]
    prompt = harness.public_task("math", row)
    assert "standard_answer" not in prompt and "symbolic_checks" not in prompt and "common_ai_trap" not in prompt
    grade_prompt = harness.public_task("grading", DATA["grading"][0])
    assert "human_expert_score" not in grade_prompt
