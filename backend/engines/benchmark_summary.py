"""Secret-safe, read-only projection of recorded benchmark evidence."""
import hashlib
import json
import math
import os
import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1] / "benchmarks"
RESULTS = ROOT / "results"
DATASETS = ROOT / "datasets"
SYSTEMS = {"baseline_general": "通用模型直出", "baseline_omniedu": "OmniEdu 直出", "eduforge_harness": "知学完整 Harness"}
GROUPS = {"normal_student": "师范生教研", "college_learner": "大学生自主学习", "teacher_student_collab": "师生协作闭环"}


def _read(path):
    if path.stat().st_size > 16 * 1024 * 1024:
        raise ValueError("report too large")
    return json.loads(path.read_text())


def _number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else None


def _ratio(numerator, denominator):
    return numerator / denominator if denominator else None


def _safe(value):
    secrets = [v for k, v in os.environ.items() if any(t in k.upper() for t in ("KEY", "TOKEN", "SECRET", "PASSWORD")) and len(v) >= 4]
    if isinstance(value, str):
        value = re.sub(r"https?://[^\s\"<>]+", "[链接已隐藏]", value)
        value = re.sub(r"\bsk-[A-Za-z0-9_-]{8,}", "[密钥已隐藏]", value)
        for secret in secrets:
            value = value.replace(secret, "[密钥已隐藏]")
        return value
    if isinstance(value, list):
        return [_safe(v) for v in value]
    if isinstance(value, dict):
        return {k: _safe(v) for k, v in value.items() if not any(t in k.lower() for t in ("api_key", "password", "token", "secret", "base_url", "authorization"))}
    return value


def _source(path):
    return {"file": path.name, "date": datetime.fromtimestamp(path.stat().st_mtime, ZoneInfo("Asia/Shanghai")).strftime("%Y-%m-%d"),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def _comparison(report, live=False):
    if not isinstance(report, dict) or not isinstance(report.get("records"), list) or any(not isinstance(r, dict) for r in report["records"]):
        raise ValueError("invalid record list")
    records = report.get("records", [])
    if live and (report.get("mode") != "live" or report.get("mock_pipeline_drill") is not False
                 or report.get("scope", {}).get("real_online_scores") is not True or not records
                 or any(r.get("mode") != "live" or r.get("mock_pipeline_drill") is not False for r in records)
                 or not set(r.get("system") for r in records) <= set(SYSTEMS)
                 or not any(r.get("state") == "completed" for r in records)):
        raise ValueError("not a genuine live-format artifact")
    systems = []
    for key, label in SYSTEMS.items():
        rows = [r for r in records if r.get("system") == key]
        completed = [r for r in rows if r.get("state") == "completed"]
        maths = [r for r in rows if r.get("dataset") == "math"]
        correct = sum(r.get("correct") is True and r.get("state") == "completed" for r in maths)
        grades = [r for r in completed if r.get("dataset") == "grading" and not r.get("provisional") and _number(r.get("score")) is not None and _number(r.get("reference_score")) is not None]
        ped = [r for r in rows if r.get("dataset") == "pedagogy"]
        triggered = [r for r in maths if r.get("repair_triggered") is True]
        recovered = sum(r.get("auto_repaired") is True and r.get("correct") is True for r in triggered)
        systems.append({"id": key, "label": label, "records": len(rows), "errors": len(rows)-len(completed),
                        "math_correct": correct, "math_total": len(maths), "math_accuracy": _ratio(correct,len(maths)),
                        "grading_mae": sum(abs(r["score"]-r["reference_score"]) for r in grades)/len(grades) if grades else None,
                        "grading_scored": len(grades), "grading_pending": sum(r.get("provisional") is True for r in rows),
                        "math_repair_triggered": len(triggered), "math_repair_recovered": recovered,
                        "math_repair_trigger_rate": _ratio(len(triggered),len(maths)), "math_repair_recovery_rate": _ratio(recovered,len(triggered)),
                        "pedagogy_contract_rate": _ratio(sum(r.get("pedagogy_audit",{}).get("contract_pass") is True and r.get("state") == "completed" for r in ped),len(ped)),
                        "pedagogy_total": len(ped)})
    return {"kind": "live" if live else "mock", "systems": systems, "records":len(records),
            "partial": any(s["records"] != 74 for s in systems), "semantic_score_available": False}


def aggregate_benchmarks(results=None, datasets=None):
    results, datasets = Path(results or RESULTS), Path(datasets or DATASETS)
    load = _read(results/"load_test_report.json")
    offline = _read(results/"eval_harness_offline_report.json")
    data = {key: [json.loads(line) for line in (datasets/name).read_text().splitlines() if line.strip()]
            for key,name in {"math":"math_symbolic_bench.jsonl", "grading":"rubric_grading_bench.jsonl", "pedagogy":"pedagogy_scenario_bench.jsonl"}.items()}
    groups = [{"id":key,"label":label,"count":sum(r["user_group"]==key for rows in data.values() for r in rows)} for key,label in GROUPS.items()]
    selected = ["PED-001","PED-005","MATH-020","PED-009","MATH-001","PED-020"]
    flat = {r["id"]:r for rows in data.values() for r in rows}
    previews = [{"id":key,"user_group":flat[key]["user_group"],"title":flat[key].get("topic") or flat[key].get("scenario"),
                 "question":flat[key].get("question") or flat[key].get("prompt"),
                 "constraints":({"symbolic_checks":flat[key]["symbolic_checks"],"required_facts":flat[key].get("required_facts",{})} if "symbolic_checks" in flat[key]
                                else {"rubric_criteria":flat[key]["rubric_criteria"],"forbidden_behaviors":flat[key]["forbidden_behaviors"]})} for key in selected]
    actual = offline["offline_actual"]
    grading = actual["grading"]
    equivalents = [r for r in grading["samples"] if r["answer_type"]=="equivalent_form"]
    levels = [{key:_number(level.get(key)) for key in ("concurrency","requests","http_200","success_rate","qps","p50_ms","p95_ms","p99_ms","max_ms","locked_errors","http_5xx","semantic_failures")} for level in load["levels"]]
    if len(levels) != 3 or {r["concurrency"] for r in levels} != {20,50,100} or any(value is None for level in levels for value in level.values()):
        raise ValueError("incomplete load metrics")
    log = results/"final-tests.log"
    match = re.search(r"50 hot valid equations seconds ([0-9.]+)",log.read_text()) if log.is_file() else None
    pool = load.get("comparison",{}).get("defects",{})
    llm = load["llm_50"]
    live = None
    live_state = "尚无真实在线评测产物"
    live_path = results/"eval_harness_live_report.json"
    if live_path.exists():
        try:
            live = _comparison(_read(live_path),live=True)
            live_state = "真实在线实测" + (" · 小样本/部分结果" if live["partial"] else "")
        except (OSError,ValueError,TypeError,KeyError):
            live_state = "在线文件格式不完整或仍为Mock，未列为真实成绩"
    # Paths in the public source manifest are fixed logical filenames, never
    # runtime absolute paths, provider identities, prompt traces or config URLs.
    sources = [{**_source(results/name),"file":"results/"+name} for name in ("load_test_report.json","eval_harness_offline_report.json")]
    if match:
        sources.append({**_source(log),"file":"results/final-tests.log"})
    if live is not None:
        sources.append({**_source(live_path),"file":"results/eval_harness_live_report.json"})
    response = {"ok":True,"version":1,"live_available":live is not None,"live_state":live_state,"live":live,
        "sources":sources,"sample_count":sum(len(r) for r in data.values()),"dataset_counts":{k:len(v) for k,v in data.items()},"groups":groups,"samples":previews,
        "offline":{"golden_passed":actual["golden_verified"],"golden_total":actual["golden_total"],"golden_assertions":actual["golden_assertions"],
                   "equivalent_passed":sum(r["grading_mode"]=="symbolic_exact" and r["earned"]==r["max_pts"] for r in equivalents),"equivalent_total":len(equivalents),
                   "zero_total":grading["zero_samples"],"zero_passed":sum(r["earned"]==0 for r in grading["samples"] if r["answer_type"] in ("nonsense_long_text","empty_or_refusal")),
                   "zero_pending":grading["pending_zero_samples"],"decided_samples":grading["decided_samples"],"mae_decided":grading["mae_decided_only"],
                   "pool_50_seconds":float(match[1]) if match else None,"pool_50_source":"results/final-tests.log" if match else None},
        "load":{"levels":levels,"llm_peak":llm["upstream"]["peak"],"llm_calls":llm["upstream"]["calls"],"llm_active_after":llm["gateway_active"],
                "symbolic_before_verified":pool.get("before_verified"),"symbolic_after_verified":pool.get("after_verified"),
                "symbolic_before_seconds":pool.get("before_seconds"),"symbolic_after_seconds":pool.get("after_seconds"),"hot_mean_ms":pool.get("hot_mean_ms")},
        "mock":_comparison(offline),"live_command":"bash backend/benchmarks/run_live_eval.sh",
        "limitations":["8/8零分安全率含2条待教师复核临时零分；22/24确定性可判样本MAE为0。",
                        "参考分为项目合成标注，教学格式检查不代表教师五维盲评。",
                        "100并发混合负载P99约5.11秒；串行绘图与全量列表仍有排队边界，不能承诺全部接口低于1秒。",
                        "三档连续运行且数据累积，单次本机闭环压测不能替代长期生产容量验证。"]}
    return _safe(response)
