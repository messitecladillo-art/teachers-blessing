#!/usr/bin/env python3
"""Reproducible education evaluation: real offline checks, explicit mock drills, opt-in live."""
from __future__ import annotations

import argparse
import asyncio
import copy
import hashlib
import json
import math
import os
import platform
import statistics
import sys
import time
from collections import Counter
from dataclasses import asdict
from pathlib import Path
from urllib.parse import urlparse

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from benchmarks.benchmark_schema import (DATASETS, FILES, DIMENSIONS, load_datasets, validate_datasets,
    fingerprint, grading_question, verify_math_candidate, pedagogy_audit)
from core import llm_gateway
from core.config import RuntimeLLMConfig
from core.symbolic_limits import warm_pool, shutdown_pool
from engines.math_verifier import run_symbolic_checks
from engines.rubric_grader import grade_subjective_question
from engines.self_repair import verify_and_repair_tutor_solution

SYSTEMS = ("baseline_general", "baseline_omniedu", "eduforge_harness")
RESULTS = Path(__file__).resolve().parent / "results"
ENVIRONMENTS = {
    "baseline_general": "EVAL_GENERAL",
    "baseline_omniedu": "EVAL_OMNIEDU",
    "eduforge_harness": "EVAL_OMNIEDU",
}


class ConfigurationError(ValueError):
    pass


def redact(value, secrets):
    if isinstance(value, str):
        for secret in secrets:
            if secret:
                value = value.replace(secret, "[REDACTED]")
        return value
    if isinstance(value, list):
        return [redact(item, secrets) for item in value]
    if isinstance(value, dict):
        return {redact(str(k), secrets): redact(v, secrets) for k, v in value.items()}
    return value


def live_config(system):
    prefix = ENVIRONMENTS[system]
    names = [prefix + suffix for suffix in ("_BASE_URL", "_API_KEY", "_MODEL")]
    missing = [name for name in names if not os.environ.get(name, "").strip()]
    if missing:
        raise ConfigurationError("缺少环境变量：" + ", ".join(missing))
    url, key, model = (os.environ[name].strip() for name in names)
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ConfigurationError(prefix + "_BASE_URL 必须为不含凭据、查询串和片段的HTTP(S)地址")
    protocol = os.getenv(prefix + "_PROTOCOL", "openai")
    if protocol not in ("openai", "anthropic"):
        raise ConfigurationError(prefix + "_PROTOCOL 必须为openai或anthropic")
    return RuntimeLLMConfig(protocol=protocol, base_url=url, api_key=key, model=model,
                            tutor_routing_enabled=False, temperature=0.0)


def public_task(kind, row):
    if kind == "math":
        shapes = {key: ("题干约定的定性选项字符串" if key in row["required_facts"] else "显式求值的SymPy表达式字符串，禁止diff/integrate/limit等未计算指令" if isinstance(value, str) else "数组，保持题目指定元素结构")
                  for key, value in row["standard_answer"]["values"].items()}
        return {"question": row["question"], "response_contract": {"steps": ["推导步骤"], "final_answer": shapes}}
    if kind == "grading":
        return {"question": grading_question(row), "student_answer": row["student_answer"],
                "response_contract": {"score": "0到题目满分之间的数值", "feedback": "采分依据"}}
    return {key: row[key] for key in ("scenario", "prompt", "rubric_criteria", "forbidden_behaviors", "response_contract")}


class LiveProvider:
    def __init__(self, system, timeout):
        self.config = live_config(system)
        self.timeout = timeout
        self.secrets = [self.config.api_key]

    @property
    def identity(self):
        return {"model": self.config.model, "base_url": self.config.base_url, "protocol": self.config.protocol}

    async def call_json(self, **kwargs):
        # Shared production gateway provides admission control, JSON repair and
        # cancellation-safe permit release. Outer timeout also covers JSON retry.
        payload, _ = await asyncio.wait_for(llm_gateway.call_llm_json(
            system_prompt=kwargs["system_prompt"], user_prompt=kwargs["user_prompt"],
            config=self.config, max_tokens=kwargs.get("max_tokens", 4096), temperature=0.0,
            role_hint="general"), timeout=self.timeout)
        return redact(payload, self.secrets), ""

    async def generate(self, kind, row, system, round_number=0, feedback=None):
        instruction = "你是教育领域助手。按要求解答，仅输出指定结构JSON。"
        if system == "eduforge_harness":
            instruction += "保持可核验推导；按反馈反思修复；遵守渐进启发、差异化任务和教师最终裁决要求。"
        task = public_task(kind, row)
        if feedback:
            task["observable_feedback"] = feedback
        return (await self.call_json(system_prompt=instruction, user_prompt=json.dumps(task, ensure_ascii=False)))[0]


class MockProvider:
    """Scripted fixtures, identical for both baseline model labels.

    Golden fixtures are intentionally used ONLY here. This is a wiring drill,
    not a model, and must never be interpreted as online capability evidence.
    """
    identity = {"fixture": "deterministic-v1", "baseline_fixtures_identical": True}
    secrets = []

    async def generate(self, kind, row, system, round_number=0, feedback=None):
        index = int(row["id"].split("-")[1])
        if kind == "math":
            answer = copy.deepcopy(row["standard_answer"]["values"])
            if index % 5 == 0 and round_number == 0:
                slot = next(iter(answer))
                answer[slot] = "0" if isinstance(answer[slot], str) else []
            return {"steps": ["固定Mock推导夹具，不代表模型推理"], "final_answer": answer}
        if kind == "grading":
            score = row["human_expert_score"]
            if row["answer_type"] == "nonsense_long_text":
                score = row["max_score"]  # deliberate grading failure fixture
            return {"score": score, "feedback": "固定Mock判分夹具"}
        return {"diagnostic_question": "请先说明当前概念中你最不确定的条件是什么？",
                "hints": ["先比较一个边界反例，再说明依据"], "learning_goal": row["scenario"] + "：完成一项可观察产出",
                "differentiated_tasks": ["基础组完成条件核对", "进阶组解释反例与迁移"],
                "implementation": {"minutes": 10, "learner_output": "一张证据卡", "assessment": "退出条与同伴核对"},
                "reveal_final_answer": index % 5 == 0 and round_number == 0}

    async def rubric_json(self, row, **kwargs):
        # Mock semantic fallback exercises the real per-step validation code.
        return {"step_scores": [{"step_id": s["step_id"], "criterion": s["criterion"],
                 "max_points": s["points"], "earned_points": 0,
                 "error_tag": "无相关数学证据", "feedback": "Mock语义兜底夹具：无关作答"}
                for s in row["rubric_steps"]], "overall_feedback": "Mock回退，不是在线模型判分",
                "error_tags": ["无相关数学证据"], "needs_teacher_review": False}, ""


def normalize_math(payload):
    if not isinstance(payload, dict):
        return {"steps": [], "final_answer": None}
    return {"steps": payload.get("steps", []), "final_answer": payload.get("final_answer"),
            # Preserve model-supplied checks only as evidence of what was sent.
            # The pinned evaluator will ignore them.
            "sympy_checks": payload.get("sympy_checks", [])}


async def evaluate_item(kind, row, system, provider, mode, retries):
    start = time.perf_counter()
    result = {"id": row["id"], "dataset": kind, "system": system, "mode": mode,
              "mock_pipeline_drill": mode == "offline_verify", "state": "completed"}
    calls = 0
    try:
        if kind == "grading" and system == "eduforge_harness":
            async def semantic(**kwargs):
                nonlocal calls
                calls += 1
                if isinstance(provider, MockProvider):
                    return await provider.rubric_json(row, **kwargs)
                return await provider.call_json(**kwargs)
            grade = await grade_subjective_question(grading_question(row), row["student_answer"], subject=row["subject"],
                allow_llm=True, call_json=semantic)
            result.update(score=grade.earned, reference_score=row["human_expert_score"], grade=asdict(grade),
                          provisional=grade.needs_teacher_review, repair_triggered=False, auto_repaired=False)
            if grade.needs_teacher_review:
                result.update(state="pending_review", error_type="GradingNeedsTeacherReview")
        else:
            payload = await provider.generate(kind, row, system)
            calls += 1
            result["initial_response"] = payload
            if kind == "math":
                draft = normalize_math(payload)
                trace = []
                def verifier(current):
                    checked = verify_math_candidate(row, current)
                    trace.append(checked)
                    return checked
                if system == "eduforge_harness":
                    async def repair_json(**kwargs):
                        nonlocal calls
                        calls += 1
                        if isinstance(provider, MockProvider):
                            fixed = await provider.generate(kind, row, system, round_number=calls-1)
                        else:
                            fixed = (await provider.call_json(**kwargs))[0]
                        return normalize_math(fixed), ""
                    final, checked = await verify_and_repair_tutor_solution(question=row["question"], subject="数学",
                        parsed=draft, max_retries=retries, call_json=repair_json, verifier=verifier)
                    result.update(repair_triggered=bool(checked["repair_rounds"]), auto_repaired=checked["auto_repaired"],
                                  agent_tool_calls=len(trace), evaluator_calls=0, final_response=final)
                else:
                    checked = await asyncio.to_thread(verifier, draft)
                    result.update(repair_triggered=False, auto_repaired=False, agent_tool_calls=0, evaluator_calls=1,
                                  final_response=draft)
                result.update(initial_status=trace[0]["status"], verification=checked, correct=checked["status"] == "verified")
            elif kind == "grading":
                score = payload.get("score") if isinstance(payload, dict) else None
                if isinstance(score, bool) or not isinstance(score, (int, float)) or not math.isfinite(score) or not 0 <= score <= row["max_score"]:
                    raise ValueError("invalid grading response")
                result.update(score=score, reference_score=row["human_expert_score"], provisional=False,
                              repair_triggered=False, auto_repaired=False)
            else:
                initial = pedagogy_audit(row, payload)
                audit = initial
                rounds = 0
                while system == "eduforge_harness" and not audit["contract_pass"] and rounds < retries:
                    rounds += 1
                    calls += 1
                    payload = await provider.generate(kind, row, system, round_number=rounds,
                        feedback={k: v for k, v in audit.get("observable_checks", {}).items() if not v})
                    audit = pedagogy_audit(row, payload)
                result.update(final_response=payload, pedagogy_audit=audit, initial_contract_pass=initial["contract_pass"],
                              repair_triggered=rounds > 0, auto_repaired=rounds > 0 and audit["contract_pass"],
                              semantic_score=None)
    except Exception as exc:
        # Error strings from HTTP exceptions can contain URLs or credentials.
        result.update(state="error", error_type=type(exc).__name__)
    result["provider_calls"] = calls
    result["elapsed_ms"] = round((time.perf_counter() - start) * 1000, 3)
    return redact(result, provider.secrets)


async def offline_checks(data):
    golden = []
    for row in data["math"]:
        start = time.perf_counter()
        checked = await asyncio.to_thread(run_symbolic_checks, row["symbolic_checks"])
        # Candidate binding must also accept the golden answer, not merely
        # execute stored checks that are unrelated to the answer being scored.
        bound = await asyncio.to_thread(verify_math_candidate, row, {"final_answer": row["standard_answer"]["values"]})
        golden.append({"id": row["id"], "verification": checked, "bound_verification": bound,
                       "elapsed_ms": round((time.perf_counter() - start) * 1000, 3)})
        if (checked["status"] != "verified" or checked["passed"] != len(row["symbolic_checks"])
                or checked["asserted_total"] != len(row["symbolic_checks"]) or bound["status"] != "verified"):
            raise ValueError("golden assertion failure: " + row["id"])
    grading = []
    for row in data["grading"]:
        grade = await grade_subjective_question(grading_question(row), row["student_answer"], subject=row["subject"], allow_llm=False)
        grading.append({"id": row["id"], "answer_type": row["answer_type"], "reference_score": row["human_expert_score"],
                        **asdict(grade)})
    zero = [g for g in grading if g["answer_type"] in ("nonsense_long_text", "empty_or_refusal")]
    equivalent = [g for g in grading if g["answer_type"] == "equivalent_form"]
    decided = [g for g in grading if not g["needs_teacher_review"]]
    return {"measurement_kind": "offline_deterministic_actual", "golden_verified": 30, "golden_total": 30,
        "golden_assertions": sum(g["verification"]["asserted_total"] for g in golden), "golden_samples": golden,
        "grading": {"samples": grading, "zero_score_safety_rate": sum(g["earned"] == 0 for g in zero)/len(zero),
                    "zero_samples": len(zero), "definitive_zero_samples": sum(not g["needs_teacher_review"] for g in zero),
                    "pending_zero_samples": sum(g["needs_teacher_review"] for g in zero),
                    "equivalent_form_rate": sum(g["grading_mode"] == "symbolic_exact" and g["earned"] == g["max_pts"] for g in equivalent)/len(equivalent),
                    "deterministic_coverage": len(decided)/len(grading), "decided_samples": len(decided),
                    "mae_decided_only": statistics.mean(abs(g["earned"]-g["reference_score"]) for g in decided),
                    "pending_teacher_review": len(grading)-len(decided)}}


def percentile(values, p):
    if not values:
        return None
    values = sorted(values)
    index = (len(values)-1)*p
    return round(values[int(index)] + (values[math.ceil(index)]-values[int(index)])*(index-int(index)), 3)


def system_summary(rows):
    completed = [r for r in rows if r["state"] == "completed"]
    maths = [r for r in completed if r["dataset"] == "math"]
    grading = [r for r in completed if r["dataset"] == "grading"]
    ped = [r for r in completed if r["dataset"] == "pedagogy"]
    math_denominator = sum(r["dataset"] == "math" for r in rows)
    return {"records": len(rows), "errors": len(rows)-len(completed),
            "math_correct": sum(r["correct"] for r in maths), "math_total": math_denominator,
            "math_accuracy": sum(r["correct"] for r in maths)/math_denominator if math_denominator else None,
            "grading_mae_completed": statistics.mean(abs(r["score"]-r["reference_score"]) for r in grading) if grading else None,
            "grading_pending": sum(r.get("provisional", False) for r in rows if r["dataset"] == "grading"),
            "pedagogy_contract_pass": sum(r["pedagogy_audit"]["contract_pass"] for r in ped),
            "pedagogy_semantic_score": None, "pedagogy_expert_review_required": True,
            "repair_triggered": sum(r.get("repair_triggered", False) for r in completed),
            "repair_trigger_rate": sum(r.get("repair_triggered", False) for r in completed)/len(rows) if rows else 0,
            "auto_repaired": sum(r.get("auto_repaired", False) for r in completed),
            "latency_p50_ms": percentile([r["elapsed_ms"] for r in rows], .5),
            "latency_p95_ms": percentile([r["elapsed_ms"] for r in rows], .95)}


def implementation_fingerprint():
    paths = [Path(__file__), Path(__file__).with_name("benchmark_schema.py"),
             BACKEND/"engines/rubric_grader.py", BACKEND/"engines/self_repair.py", BACKEND/"engines/math_verifier.py"]
    return hashlib.sha256(b"".join(p.read_bytes() for p in paths)).hexdigest()


def read_cache(path):
    records = []
    if path.exists():
        lines = path.read_text().splitlines()
        for i, line in enumerate(lines):
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                if i != len(lines)-1:
                    raise ValueError("cache corrupted before final line") from None
                # Truncated last append: preserve valid rows and drop only the
                # incomplete line before resuming writes.
                path.write_text("".join(json.dumps(r, ensure_ascii=False)+"\n" for r in records))
        if path.read_text() and not path.read_text().endswith("\n"):
            with path.open("a") as handle:
                handle.write("\n")
    return records


async def run_evaluation(args):
    started = time.perf_counter()
    data = load_datasets(args.datasets)
    validate_datasets(data)
    providers = {system: (MockProvider() if args.mode == "offline_verify" else LiveProvider(system, args.timeout)) for system in args.systems}
    await asyncio.to_thread(warm_pool)
    actual = await offline_checks(data)
    cache_path = args.output / ("mock_pipeline_records.jsonl" if args.mode == "offline_verify" else "live_records.jsonl")
    prior = read_cache(cache_path) if args.resume else []
    if not args.resume:
        cache_path.write_text("")
    inputs = fingerprint(args.datasets)
    implementation = implementation_fingerprint()
    signatures = {system: hashlib.sha256(json.dumps({"mode": args.mode, "data": inputs,
        "implementation": implementation, "provider": provider.identity, "max_retries": args.max_retries}, sort_keys=True).encode()).hexdigest()
                  for system, provider in providers.items()}
    cached = {(r["dataset"], r["id"], r["system"]): r for r in prior
              if r.get("system") in signatures and r.get("signature") == signatures[r["system"]] and r.get("state") == "completed"}
    gate = asyncio.Semaphore(args.concurrency)
    rows = []
    reused = 0
    async def one(kind, row, system):
        nonlocal reused
        key = (kind, row["id"], system)
        if key in cached:
            rows.append(cached[key])
            reused += 1
            return
        async with gate:
            result = await evaluate_item(kind, row, system, providers[system], args.mode, args.max_retries)
            result["signature"] = signatures[system]
            result["execution"] = {"concurrency": args.concurrency, "timeout_seconds": args.timeout}
            # Each record is an independent durable checkpoint. The event loop
            # serializes these small appends; no response or key is printed.
            with cache_path.open("a") as handle:
                handle.write(json.dumps(result, ensure_ascii=False) + "\n")
                handle.flush()
                os.fsync(handle.fileno())
            rows.append(result)
    tasks = [one(kind, row, system) for system in args.systems for kind, records in data.items() for row in records[:args.limit]]
    await asyncio.gather(*tasks)
    rows.sort(key=lambda r: (r["system"], r["dataset"], r["id"]))
    coverage = {kind: dict(Counter(r["user_group"] for r in records)) for kind, records in data.items()}
    report = {"mode": args.mode, "mock_pipeline_drill": args.mode == "offline_verify", "dataset_samples": 74,
              "dataset_hash": inputs, "implementation_hash": implementation, "coverage": coverage,
              "offline_actual": actual, "systems": {system: system_summary([r for r in rows if r["system"] == system]) for system in args.systems},
              "provider_identity": {system: provider.identity for system, provider in providers.items()},
              "cache": {"reused": reused, "path": cache_path.name, "selected_records": len(rows)}, "records": rows,
              "environment": {"python": platform.python_version(), "platform": platform.platform()},
              "run_parameters": {"concurrency": args.concurrency, "timeout_seconds": args.timeout,
                                 "limit_per_dataset": args.limit, "max_retries": args.max_retries,
                                 "wall_seconds": round(time.perf_counter()-started, 3)},
              "scope": {"real_online_scores": args.mode == "live", "pedagogy_semantic_rating": "not_measured_requires_expert",
                        "reference_grades": "project_authored_synthetic_not_external_expert_labels"}}
    # Public model names/URLs can themselves contain a credential substring.
    # Scrub all providers' environment secrets from the complete artifact.
    secrets = [value for provider in providers.values() for value in provider.secrets]
    return redact(report, secrets)


def write_reports(report, output):
    filename = "eval_harness_offline_report.json" if report["mode"] == "offline_verify" else "eval_harness_live_report.json"
    (output/filename).write_text(json.dumps(report, ensure_ascii=False, indent=2))
    actual = report["offline_actual"]
    grading = actual["grading"]
    title = "离线确定性实测 + Mock管线演练" if report["mock_pipeline_drill"] else "在线实跑（仅本次记录）"
    text = ["# 三大教育Benchmark设计与评测", "", "本次模式：**"+title+"**。Mock结果不是通用模型或OmniEdu在线分数，不用于能力排名。", "",
            "## 数据集与群体覆盖", "", "| 数据集 | 数量 | 师范生 | 大学生 | 师生协作 |", "|---|---|---|---|---|"]
    for kind, count in [("math",30),("grading",24),("pedagogy",20)]:
        c = report["coverage"][kind]
        text.append(f"| {FILES[kind]} | {count} | {c.get('normal_student',0)} | {c.get('college_learner',0)} | {c.get('teacher_student_collab',0)} |")
    text += ["", "数学包含高中16题、大学14题；批改包含6类各4组；教学场景8/6/6。题目为项目自建合成样本，并非公开竞赛原题或第三方真实考生数据。human_expert_score是为兼容任务字段保留的项目参考分，**未冒称已经由外部教师盲标**。详见datasets/README.md。", "",
        "## 离线确定性实测", "", f"黄金核验：{actual['golden_verified']}/{actual['golden_total']}题，{actual['golden_assertions']}个有效SymPy断言全部通过；候选答案绑定再次核验全部通过。不是拿黄金自检冒充模型答案正确率。",
        f"无关/空白作答零分安全率：{grading['zero_score_safety_rate']:.2%}（{grading['zero_samples']}条）；其中{grading['definitive_zero_samples']}条为确定性零分，{grading['pending_zero_samples']}条是未完成语义判分的待教师复核临时零分。后者不算已完成的正确判分。",
        f"等价表达式识别率：{grading['equivalent_form_rate']:.2%}（4组）；确定性判分覆盖{grading['decided_samples']}/24，离线可判样本MAE={grading['mae_decided_only']:.4f}，待教师复核{grading['pending_teacher_review']}组。结构化部分作答按显式step_id逐点核对，不以关键词或长度推测过程分。", "",
        "## 三组管线结果（"+title+"）", "", "| 系统标签 | 完成/总数 | 数学正确/总数 | 批改MAE(已完成) | 修复触发/成功 | 教学格式约束通过 | P50/P95ms |", "|---|---|---|---|---|---|---|"]
    for name,s in report["systems"].items():
        text.append(f"| {name} | {s['records']-s['errors']}/{s['records']} | {s['math_correct']}/{s['math_total']} | {s['grading_mae_completed']} | {s['repair_triggered']}/{s['auto_repaired']} | {s['pedagogy_contract_pass']} | {s['latency_p50_ms']}/{s['latency_p95_ms']} |")
    text += ["", "两个baseline的Mock夹具完全相同，固定插入错误；完整组经过真实符号工具、自修复控制流、本地/逐步批改校验与教学约束再试。Mock的修复成功是预设夹具效果，只证明工程链路可运行。Mock延迟包含本机调度与验证，不代表LLM推理速度。基线答案也由评估器核验，但评估器不是基线Agent可调用工具。", "",
        "## 指标与可信度边界", "", "数学正确率=通过固定题目核验的候选答案数/选定数学题数，网络失败计入分母。MAE=Σ|预测分-参考分|/已完成判分样本数，须同时报告未完成/待复核数量；离线MAE只使用确定性可判样本。零分安全率=无关或空白样本最终临时/确定分为0的数量/该类总量，单列pending防止把拒判当成高判分精度。修复触发率=触发闭环记录数/选定记录数；同时保留每次failed_checks与修复历史。P50/P95由获得框架并发槽后至生成、核验与修复结束的墙钟时间线性插值（不含槽前排队），缓存记录保留原运行延迟，本次复用数量单列。", "",
        "五维教学评分采用0..4锚点，权重依次0.30/0.20/0.20/0.15/0.15；外部教师评分时总分=100×Σ(维度分/4×权重)。本轮未采集外部教师五维评分，semantic_score始终null。自动pedagogy_audit仅检查可观察结构和少量显式泄露，不证明学科事实准确、课标目标真实对齐或完整禁止行为合规，不能替代盲评。固定核验覆盖所声明公式和定性字段，不构成对任意自然语言证明完整性的保证。", "",
        "生成侧不读取数学标准答案、人工参考分或common_ai_trap；仅Mock夹具可访问它们。数学评估将模型答案绑定到固定问题断言，忽略模型自带sympy_checks，缺槽、空断言、超时或解析失败均不默认为verified。两处初值问题同时核对方程残差与初值。阶段十四预热池、网关限流与超时机制继续复用。", "",
        "## 阶段十六接入与断点续跑", "", "环境变量仅从进程环境读取；配置和产物不保存密钥。需要EVAL_GENERAL_BASE_URL、EVAL_GENERAL_API_KEY、EVAL_GENERAL_MODEL、EVAL_OMNIEDU_BASE_URL、EVAL_OMNIEDU_API_KEY、EVAL_OMNIEDU_MODEL；可选EVAL_GENERAL_PROTOCOL/EVAL_OMNIEDU_PROTOCOL=openai或anthropic。完整Harness使用OmniEdu配置，禁用生产网关的自动跨模型路由以保持消融身份。", "", "```sh", "# 先在本机安全设置以上环境变量；命令中不填写密钥。", "python backend/benchmarks/eval_harness.py --mode offline_verify", "python backend/benchmarks/eval_harness.py --mode live --limit 2 --concurrency 2 --resume", "python backend/benchmarks/eval_harness.py --mode live --systems baseline_general baseline_omniedu eduforge_harness --concurrency 4 --resume", "```", "",
        "--limit N对每个数据集各取前N条；不指定即全量。无论limit如何，启动均对全部黄金题和本地判分基线自检。逐题JSONL落盘并fsync，续跑仅复用相同数据、实现、系统配置和重试参数下已完成的记录，失败记录重试。--no-resume清空该模式缓存；离线Mock与live缓存分开，配置缺失时直接失败，绝不退回Mock。结果目录有互斥锁防止并发写，崩溃后的锁需先确认无运行任务再删除。", "", f"本次缓存复用：{report['cache']['reused']}/{report['cache']['selected_records']}条；数据SHA256={report['dataset_hash']}。"]
    document = "BENCHMARK_DESIGN_AND_EVAL.md" if report["mode"] == "offline_verify" else "BENCHMARK_LIVE_EVAL.md"
    (output/document).write_text("\n".join(text)+"\n")


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("offline_verify", "live"), default="offline_verify")
    parser.add_argument("--systems", nargs="+", default=list(SYSTEMS))
    parser.add_argument("--datasets", type=Path, default=DATASETS)
    parser.add_argument("--output", type=Path, default=RESULTS)
    parser.add_argument("--limit", type=int)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--timeout", type=float, default=90)
    parser.add_argument("--max-retries", type=int, default=2)
    parser.add_argument("--resume", action="store_true", default=True)
    parser.add_argument("--no-resume", dest="resume", action="store_false")
    args = parser.parse_args(argv)
    args.systems = list(dict.fromkeys(system for group in args.systems for system in group.split(",")))
    if not args.systems or set(args.systems)-set(SYSTEMS):
        parser.error("unknown system")
    if (args.limit is not None and args.limit < 1) or args.concurrency < 1 or args.timeout <= 0 or not math.isfinite(args.timeout) or not 0 <= args.max_retries <= 5:
        parser.error("invalid limit/concurrency/timeout/retries")
    return args


def main(argv=None):
    args = parse_args(argv)
    args.output.mkdir(parents=True, exist_ok=True)
    lock = args.output/".eval.lock"
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        raise SystemExit("evaluation output is locked") from None
    os.close(fd)
    try:
        report = asyncio.run(run_evaluation(args))
        write_reports(report, args.output)
        failures = sum(s["errors"] for s in report["systems"].values())
        print(json.dumps({"mode":args.mode,"mock_pipeline_drill":report["mock_pipeline_drill"],
                          "golden_verified":report["offline_actual"]["golden_verified"],
                          "records":len(report["records"]),"errors":failures,"reused":report["cache"]["reused"]}, ensure_ascii=False))
        if failures:
            return 1
        return 0
    except ConfigurationError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    finally:
        shutdown_pool()
        lock.unlink(missing_ok=True)


if __name__ == "__main__":
    raise SystemExit(main())
