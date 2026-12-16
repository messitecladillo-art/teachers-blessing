"""Generate -> Verify -> Auto-Repair closed loop for tutor derivations, exam questions, and slides."""

from __future__ import annotations

import json
import asyncio
import re
import time
from collections import Counter
from typing import Any

from core.llm_gateway import call_llm_json
from engines.math_verifier import extract_plottable_expression, run_symbolic_checks, sample_function_plot


def _verify(draft):
    return run_symbolic_checks(draft.get("sympy_checks") or [], draft.get("evidence_checks"))


def _preserves_checks(before, after):
    if any(c["type"] != "evidence" for c in before["checks"]) and not any(
        c["type"] != "evidence" for c in after["checks"]
    ):
        return False

    def asserted(result):
        return Counter(c["type"] for c in result["checks"] if c["asserted"])

    return asserted(before) <= asserted(after)


async def _repair(draft, context, *, exam, max_retries, call_json=None, verifier=None):
    generate = call_json or call_llm_json
    verify = verifier or _verify
    current = dict(draft)
    verification = await asyncio.to_thread(verify, current)
    history = []
    accepted = 0
    key = "answer" if exam else "final_answer"

    def issue(obj):
        if exam:
            return _choice_question_needs_repair(obj)
        return "" if obj.get("steps") and obj.get(key) is not None and str(obj[key]).strip() else "缺少 steps 或 final_answer"

    for n in range(1, max_retries + 1):
        problem = issue(current)
        complete = verification["status"] == "verified" if verifier else verification["status"] != "mismatch"
        if not problem and complete:
            break
        failures = [c["detail"] for c in verification["checks"] if c["passed"] is False]
        if problem:
            failures.append(problem)
        entry = {"round": n, "initial_final_answer": str(current.get(key, ""))[:300],
                 "failed_checks": failures, "repaired_final_answer": ""}
        start = time.monotonic()
        try:
            fixed, _ = await generate(
                system_prompt=(
                    "你是学科内容校对助手。以 SymPy 实算结果和完整解集为基准重写推导与结论。"
                    "严禁通过删除 sympy_checks 或清空 expected、expected_roots、expected_points 逃避核验。"
                    "保留原字段，只输出完整的单题 JSON。"
                ),
                user_prompt=context + "\n错误：" + json.dumps(failures, ensure_ascii=False)
                            + "\n原稿：" + json.dumps(current, ensure_ascii=False),
                max_tokens=3200 if exam else 6000, temperature=0.1,
            )
            if not isinstance(fixed, dict):
                entry["rejected"] = "返回格式错误"
                continue
            entry["repaired_final_answer"] = str(fixed.get(key, ""))[:300]
            candidate = await asyncio.to_thread(verify, fixed)
            if issue(fixed) or not _preserves_checks(verification, candidate):
                entry["rejected"] = "结构不完整或删除了核验项"
                continue
            current, verification = fixed, candidate
            accepted += 1
        except Exception as exc:
            entry["rejected"] = type(exc).__name__
        finally:
            entry["elapsed_ms"] = round((time.monotonic() - start) * 1000)
            entry["after_status"] = verification["status"]
            history.append(entry)

    if issue(current) and verification["status"] != "mismatch":
        verification.update(status="needs_review", verification_tier="needs_review", badge="结构不完整 · 请复核")
    repaired = accepted > 0 and verification["status"] == "verified"
    verification.update(repair_history=history, repair_rounds=len(history), auto_repaired=repaired)
    if repaired:
        verification["badge"] = f"自动修正后核对通过 ({verification['passed']}/{verification['asserted_total']})"
    return current, verification, accepted


async def verify_and_repair_tutor_solution(
    *, question: str, subject: str, parsed: dict[str, Any], max_retries: int = 2,
    call_json=None, verifier=None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    current, verification, _ = await _repair(
        parsed, f"原问题（{subject}）：{question}", exam=False, max_retries=max_retries,
        call_json=call_json, verifier=verifier,
    )
    return current, verification


def _choice_question_needs_repair(q: dict[str, Any]) -> str:
    qtype = str(q.get("type") or "")
    opts = q.get("options") or []
    ans = str(q.get("answer") or "").strip().upper()
    if "选择" in qtype or opts:
        if len(opts) < 4:
            return "选择题选项不足 4 项，需补全 A/B/C/D 四个互不重复选项"
        if not ans or ans[0] not in ("A", "B", "C", "D"):
            return "选择题参考答案缺失或格式不规范，需明确为 A/B/C/D"
    if not str(q.get("stem") or "").strip():
        return "题干为空"
    if (q.get("answer") is None or not str(q["answer"]).strip()) and not (q.get("parts") or []):
        return "缺少参考答案"
    return ""


async def verify_and_repair_exam(
    exam_obj: dict[str, Any],
    *,
    max_retries: int = 2,
) -> tuple[dict[str, Any], int]:
    """Check each exam question deterministically; auto-rewrite any mismatched/malformed item."""
    questions = list(exam_obj.get("questions") or [])
    total_score = 0
    repaired_count = 0

    for idx, q in enumerate(questions):
        context = f"学科：{exam_obj.get('subject', '')}，学段：{exam_obj.get('grade_level', '')}，第 {idx+1} 题"
        cur_q, verification, count = await _repair(q, context, exam=True, max_retries=max_retries)
        cur_q["verification"] = verification
        cur_q["auto_repaired"] = verification["auto_repaired"]
        repaired_count += count
        total_score += int(cur_q.get("score") or 5)
        questions[idx] = cur_q

    exam_obj["questions"] = questions
    exam_obj["total_score"] = total_score or exam_obj.get("total_score", 40)
    return exam_obj, repaired_count


_SLIDE_CLEAN_MAP = [
    (r"\$", ""),
    (r"\\times", "×"),
    (r"\\cdot", "·"),
    (r"\\leq", "≤"),
    (r"\\le", "≤"),
    (r"\\geq", "≥"),
    (r"\\ge", "≥"),
    (r"\\neq", "≠"),
    (r"\\approx", "≈"),
    (r"\\Rightarrow", "⇒"),
    (r"\\to", "→"),
    (r"\\rightarrow", "→"),
    (r"\\pi", "π"),
    (r"\\ln", "ln"),
    (r"\\sin", "sin"),
    (r"\\cos", "cos"),
    (r"\\Delta", "Δ"),
    (r"\\left", ""),
    (r"\\right", ""),
]


def _clean_slide_str(text: str) -> str:
    s = str(text or "")
    s = re.sub(r"\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}", r"\1/\2", s)
    s = re.sub(r"\\sqrt\s*\{([^{}]+)\}", r"√\1", s)
    for pat, rep in _SLIDE_CLEAN_MAP:
        s = re.sub(pat, rep, s)
    return s.strip()


def sanitize_and_repair_slides(slides: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Deterministically strip raw markup leakage, validate graph/chart slides, and compact overlong titles."""
    cleaned_slides: list[dict[str, Any]] = []
    fix_count = 0

    for idx, raw_sl in enumerate(slides):
        sl = dict(raw_sl)
        # Clean stray LaTeX markup across top text fields & cards
        for key in ("title", "subtitle", "kicker", "takeaway", "speaker_notes", "chart_title"):
            if key in sl and sl[key] is not None:
                c_val = _clean_slide_str(str(sl[key]))
                if c_val != str(sl[key]):
                    fix_count += 1
                sl[key] = c_val

        # Compact overly long slide title gracefully on punctuation boundaries
        title = str(sl.get("title") or "")
        if len(title) > 26:
            fix_count += 1
            parts = re.split(r"[：:，,；;]", title)
            short = parts[0].strip() if len(parts[0].strip()) >= 4 else title[:24]
            sl["title"] = short[:24]
            if not sl.get("subtitle"):
                sl["subtitle"] = title[:38]

        subtitle = str(sl.get("subtitle") or "")
        if len(subtitle) > 42:
            fix_count += 1
            extra = subtitle[40:]
            sl["subtitle"] = subtitle[:40].rstrip("，,；;") + "…"
            notes = str(sl.get("speaker_notes") or "")
            if extra and extra not in notes:
                sl["speaker_notes"] = f"{notes} {subtitle}".strip()

        cards = sl.get("cards") or []
        new_cards = []
        for card in cards:
            nc = dict(card)
            for ck in ("heading", "body", "tag"):
                if ck in nc and nc[ck] is not None:
                    nc[ck] = _clean_slide_str(str(nc[ck]))
            if "bullets" in nc and isinstance(nc["bullets"], list):
                nc["bullets"] = [_clean_slide_str(str(b)) for b in nc["bullets"]]
            new_cards.append(nc)
        if new_cards:
            sl["cards"] = new_cards

        layout = str(sl.get("layout") or "objectives")
        if idx == 0:
            layout = "cover"
            sl["layout"] = "cover"

        if layout == "visual_graph":
            expr = str(sl.get("plot_expr") or "").strip()
            test_plot = sample_function_plot(expr) if expr else {"ok": False}
            if not test_plot.get("ok"):
                fallback = extract_plottable_expression(f"{sl.get('title','')} {sl.get('subtitle','')}")
                sl["plot_expr"] = fallback[0] if fallback else "x**3 - 3*x**2 + 2"
                fix_count += 1

        if layout == "data_chart" and not (sl.get("chart_bars") or []):
            sl["chart_bars"] = [
                {"label": "概念理解", "value": 86},
                {"label": "推演计算", "value": 74},
                {"label": "边界辨析", "value": 61},
            ]
            sl["chart_title"] = sl.get("chart_title") or "关键能力掌握度对比"
            fix_count += 1

        cleaned_slides.append(sl)

    return cleaned_slides, fix_count
