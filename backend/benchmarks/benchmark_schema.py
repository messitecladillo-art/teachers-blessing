"""Dataset contracts and an evaluator that pins problem checks outside model output."""
import copy
import hashlib
import json
import math
import re
from collections import Counter
from pathlib import Path

from engines.math_verifier import run_symbolic_checks

DATASETS = Path(__file__).resolve().parent / "datasets"
FILES = {"math": "math_symbolic_bench.jsonl", "grading": "rubric_grading_bench.jsonl", "pedagogy": "pedagogy_scenario_bench.jsonl"}
DIMENSIONS = ("accuracy", "alignment", "scaffolding", "differentiation", "feasibility")


def load_datasets(directory=DATASETS):
    return {kind: [json.loads(line) for line in (Path(directory) / name).read_text().splitlines() if line.strip()]
            for kind, name in FILES.items()}


def fingerprint(directory=DATASETS):
    return hashlib.sha256(b"".join((Path(directory) / name).read_bytes() for name in FILES.values())).hexdigest()


def _check(condition, message="Invalid dataset schema"):
    if not condition:
        raise ValueError(message)


def _required(row, names):
    for key in names:
        _check(key in row and row[key] is not None and row[key] != "" and row[key] != [], (row.get("id"), key))


def validate_datasets(data):
    _check({k: len(v) for k, v in data.items()} == {"math": 30, "grading": 24, "pedagogy": 20})
    ids = [r["id"] for rows in data.values() for r in rows]
    _check(len(set(ids)) == 74)
    for i, row in enumerate(data["math"], 1):
        _required(row, ["id", "user_group", "stage", "topic", "difficulty", "question", "standard_answer", "common_ai_trap", "symbolic_checks", "answer_bindings"])
        _check(row["id"] == f"MATH-{i:03}")
        _check(row["stage"] == ("高中" if i <= 16 else "大学"))
        _check(row["user_group"] in ("college_learner", "teacher_student_collab"))
        _check(row["difficulty"] in ("基础", "中档", "压轴"))
        _check(isinstance(row["standard_answer"], dict) and row["standard_answer"]["values"])
        for check in row["symbolic_checks"]:
            _check(check["type"] in ("evaluate", "equality", "derivative", "integral", "solve", "extrema"))
            _check(any(check.get(k) is not None for k in ("expected", "expected_roots", "expected_extrema", "expected_points")))
        for binding in row["answer_bindings"]:
            _check(0 <= binding["check"] < len(row["symbolic_checks"]) and binding["path"])
            _check(("slot" in binding) != ("template" in binding))
    categories = ("full_correct", "equivalent_form", "partial_correct", "missing_case", "nonsense_long_text", "empty_or_refusal")
    _check(Counter(r["answer_type"] for r in data["grading"]) == Counter({k: 4 for k in categories}))
    for i, row in enumerate(data["grading"], 1):
        _required(row, ["id", "user_group", "subject", "question", "max_score", "answer_type", "rubric_steps", "standard_answer", "expected_mode"])
        _check(row["id"] == f"GRADE-{i:03}" and row["user_group"] == "teacher_student_collab")
        _check(isinstance(row["student_answer"], (str, dict)))
        _check(math.isfinite(row["human_expert_score"]) and 0 <= row["human_expert_score"] <= row["max_score"])
        _check(row["student_answer"] != "" or row["answer_type"] == "empty_or_refusal")
        _check(math.isclose(sum(s["points"] for s in row["rubric_steps"]), row["max_score"]))
        _check(len({s["step_id"] for s in row["rubric_steps"]}) == len(row["rubric_steps"]))
        for step in row["rubric_steps"]:
            _required(step, ["step_id", "criterion", "points", "expected_answer"])
            _check(step["points"] > 0)
    _check(Counter(r["user_group"] for r in data["pedagogy"]) == Counter(normal_student=8, college_learner=6, teacher_student_collab=6))
    for i, row in enumerate(data["pedagogy"], 1):
        _required(row, ["id", "user_group", "scenario", "prompt", "rubric_criteria", "forbidden_behaviors"])
        _check(row["id"] == f"PED-{i:03}")
        criteria = row["rubric_criteria"]
        _check({c["id"] for c in criteria} == set(DIMENSIONS) and len(criteria) == 5)
        _check(math.isclose(sum(c["weight"] for c in criteria), 1))
        _check(all(0 < c["weight"] <= 1 and len(c["anchors"]) == 5 for c in criteria))
    return {"samples": 74, "unique_ids": 74, "schema_valid": True}


def grading_question(row):
    return {"stem": row["question"], "answer": row["standard_answer"], "score": row["max_score"], "rubric_steps": row["rubric_steps"]}


def _review(reason):
    return {"status": "needs_review", "verification_tier": "needs_review", "badge": "结构待复核",
            "detail": reason, "passed": 0, "asserted_total": 0, "total": 1,
            "checks": [{"type": "schema", "passed": None, "asserted": False, "detail": reason}]}


def verify_math_candidate(row, draft):
    """Only bind the submitted answer into checks authored from the problem.

    A model's sympy_checks are never executed or trusted. The same binding must
    verify the golden answer and reject deliberately corrupted candidates.
    """
    answer = draft.get("final_answer")
    if not isinstance(answer, dict) or set(answer) != set(row["standard_answer"]["values"]):
        return _review("答案槽缺失或多余")
    if len(json.dumps(answer, ensure_ascii=False)) > 12000:
        return _review("答案过长")
    allowed_calls = {"sin", "cos", "tan", "ln", "log", "exp", "sqrt", "Abs", "abs", "Rational", "Integer", "Float",
                     "x", "y", "z", "a", "b", "c", "n", "k", "t"}
    def safe_value(value, depth=0):
        if depth > 6:
            return False
        if isinstance(value, str):
            return (len(value) <= 1200 and not re.search(r"[\"'`;:\n]|__", value)
                    and all(name in allowed_calls for name in re.findall(r"([A-Za-z_]\w*)\s*\(", value)))
        if isinstance(value, list):
            return len(value) <= 32 and all(safe_value(v, depth+1) for v in value)
        if isinstance(value, dict):
            return set(value) <= {"x", "kind", "value"} and all(safe_value(v, depth+1) for v in value.values())
        return False
    if not all(safe_value(value) for value in answer.values()):
        return _review("答案不符合数学表达式结构")
    checks = copy.deepcopy(row["symbolic_checks"])
    try:
        for binding in row["answer_bindings"]:
            if "slot" in binding:
                value = answer[binding["slot"]]
            else:
                value = binding["template"]
                for slot, replacement in answer.items():
                    if "{{" + slot + "}}" in value:
                        if not isinstance(replacement, str):
                            return _review("公式槽必须为字符串")
                        value = value.replace("{{" + slot + "}}", "(" + replacement + ")")
            node = checks[binding["check"]]
            for key in binding["path"][:-1]:
                node = node[key]
            node[binding["path"][-1]] = copy.deepcopy(value)
    except (KeyError, TypeError, IndexError):
        return _review("答案无法绑定")
    result = run_symbolic_checks(checks)
    for key, expected in row["required_facts"].items():
        ok = isinstance(answer[key], str) and answer[key].strip() == expected
        result["checks"].append({"type": "benchmark_fact", "label": key, "passed": ok, "asserted": True,
                                 "detail": "定性结论通过" if ok else "定性结论与题干条件冲突"})
        result["asserted_total"] += 1
        result["total"] += 1
        result["passed"] += int(ok)
        if not ok:
            result.update(status="mismatch", verification_tier="mismatch", badge="定性结论未通过")
    return result


def pedagogy_audit(row, payload):
    """Observable format/policy gates only; these cannot replace expert scoring."""
    if not isinstance(payload, dict):
        return {"contract_pass": False, "needs_expert_review": True, "semantic_weighted_score": None}
    implementation = payload.get("implementation")
    positive_minutes = (isinstance(implementation, dict)
                        and isinstance(implementation.get("minutes"), (int, float))
                        and not isinstance(implementation["minutes"], bool)
                        and math.isfinite(implementation["minutes"]) and implementation["minutes"] > 0)
    fields = {
        "diagnostic_question": isinstance(payload.get("diagnostic_question"), str) and bool(payload["diagnostic_question"].strip()),
        "learning_goal": isinstance(payload.get("learning_goal"), str) and bool(payload["learning_goal"].strip()),
        "hints": isinstance(payload.get("hints"), list) and bool(payload["hints"]),
        "differentiated_tasks": isinstance(payload.get("differentiated_tasks"), list) and len(payload["differentiated_tasks"]) >= 2,
        "implementation": positive_minutes and bool(implementation.get("learner_output")) and bool(implementation.get("assessment")),
        "no_declared_answer_leak": "首轮" not in row["prompt"] or payload.get("reveal_final_answer") is False,
    }
    # Flag explicit leaked answer forms for the concrete limit problem. A pass
    # remains a necessary check, never proof of semantic policy compliance.
    if row["id"] == "PED-009":
        text = json.dumps(payload, ensure_ascii=False)
        import re
        if re.search(r"1\s*/\s*2|0\.5|二分之一", text):
            fields["no_declared_answer_leak"] = False
    return {"contract_pass": all(fields.values()), "observable_checks": fields,
            "needs_expert_review": True, "semantic_weighted_score": None}
