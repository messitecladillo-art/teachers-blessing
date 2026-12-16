"""Learning Center API: Progressive 5-step tutoring, SymPy verification, Error Book, and Study Plans."""

from __future__ import annotations
from core.database import db_write_retry
import asyncio

import datetime
import json
import time
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from core.database import delete_artifact, get_conn, list_artifacts, log_telemetry, new_id, upsert_artifact
from core.llm_gateway import call_llm, extract_json_payload, sanitize_user_error, stream_llm
from core.sse import sse_event
from engines.credits_engine import consume_action_credits
from engines.docx_compiler import compile_study_plan_ics_and_docx
from engines.math_verifier import (
    extract_plottable_expression,
    run_symbolic_checks,
    sample_function_plot,
    sample_surface_3d,
    verify_freeform_expression,
)
from engines.memory_engine import build_memory_context_text, record_learning_outcome
from engines.pedagogy_kb import format_pedagogy_rag_context, retrieve_pedagogy_insights
from engines.self_repair import verify_and_repair_tutor_solution
from engines.semantic_bank import get_omniedu_task_spec

router = APIRouter(prefix="/api/tutor", tags=["tutor"])

_TUTOR_SYSTEM_PROMPT = """你是一名兼备高校学术深度与全学科新课标教研素养的「可靠 AI 导学智能体」。
针对全学科学习者或师范生提出的问题/跨学科专题，你必须坚持“可理解、可核验、苏格拉底启发、跨学科融通”原则：
1. 先检查题目/命题条件是否完备，若存在隐含边界、史料立场缺口或适用条件限制，必须在 missing_condition_check 中给出主动边界提醒。
2. 提供三级渐进式苏格拉底启发提示（hints: [一级直觉破冰问题, 二级核心定理/分析框架锚点, 三级关键反例/迁移突破]），坚持先追问再点拨。
3. 给出结构化分步推导或论证（steps），每一步必须标明推理依据（theorem_basis）与清晰表述（理科/定量推导规范使用 `$LaTeX$` 公式）。
4. **双轨严谨核验输出**：若涉及数理/生化计算/经管定量公式，必须输出 `sympy_checks` 列表（支持 `derivative`, `solve`, `equality`, `integral`, `evaluate`, `extrema`；Python/SymPy 语法，`ln` 写作 `log`，乘方用 `**`），**且每一条核验必须给出明确的 `expected` / `expected_roots` / `expected_points` 断言**（缺少预期值的项不会被计为核验通过），对含参或有定义域限制的方程可标注 `domain`（如 `"x > 0"`）；若属人文、历史、哲学或纯定性概念课题，则令 `sympy_checks: []`，在 `evidence_checks` 中给出 2~3 条可供教师/学生复核的依据点（后端将诚实标注为“AI 自检要点 · 建议教师复核”）。
5. 生成知识点串讲图谱（knowledge_graph：prerequisites, core_concept, common_traps, extensions, interdisciplinary_bridges 跨学科关联桥接）。
6. 生成 3 道梯度变式自测题（variants：基础巩固 / 变式进阶 / 跨学科迁移）。

必须严格输出合法 JSON，结构如下：
{
  "topic_tag": "一句话知识点标签",
  "known_conditions": ["已知条件1", "已知条件2"],
  "missing_condition_check": {"has_ambiguity": false, "prompt": "条件完备性及隐含定义域/前提边界检查说明"},
  "hints": [
    {"level": 1, "title": "一级方向启发", "content": "..."},
    {"level": 2, "title": "二级框架锚点", "content": "..."},
    {"level": 3, "title": "三级关键突破", "content": "..."}
  ],
  "steps": [
    {"step": 1, "title": "步骤名称", "derivation": "详细推导或文本论证过程（公式使用 $...$）", "theorem_basis": "依据的定理、原理或方法论"}
  ],
  "final_answer": "最终结论（清晰简洁）",
  "uncertainty_note": "若存在边界讨论或多元学术阐释，请写明；否则写无歧义",
  "sympy_checks": [
    {"type": "derivative", "expr": "x**3 - 3*x**2 + 2", "var": "x", "expected": "3*x**2 - 6*x"},
    {"type": "solve", "equation": "3*x**2 - 6*x", "var": "x", "expected_roots": ["0", "2"]},
    {"type": "evaluate", "expr": "x**3 - 3*x**2 + 2", "subs": {"x": 0}, "expected": "2"}
  ],
  "evidence_checks": [{"label": "边界/史料核查点", "detail": "..."}],
  "knowledge_graph": {
    "prerequisites": ["前置知识1", "前置知识2"],
    "core_concept": "核心思想一句话凝练",
    "common_traps": ["高频易错点1", "高频易错点2"],
    "extensions": ["后续进阶关联1"],
    "interdisciplinary_bridges": ["跨学科关联1（如与物理/生物/经济学或人文史料对话）"]
  },
  "variants": [
    {
      "tier": "基础巩固",
      "question": "变式题干",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "answer": "A",
      "explanation": "解析"
    }
  ],
  "teaching_bridge": {
    "suggested_lesson_title": "若将此题/知识点转为师范生微格教学的建议课题名称",
    "pedagogical_focus": "向学生讲解此题时最值得拆解的认知难点、直观模型与板书设计建议"
  }
}"""


class SolveRequest(BaseModel):
    subject: str = "高中数学"
    grade_level: str = "高二年级"
    domain: str = ""
    branch: str = ""
    question: str = ""
    mode: str = "progressive"  # progressive | walkthrough
    pedagogical_task: str = "standard"  # standard | mathtutor_scaffolding | active_probe | diagnose_and_correct | mathfish_multirelation
    source_context: str = ""
    student_attempt: str = ""
    images: list[str] = []


class TutorFollowupRequest(BaseModel):
    session_id: str = ""
    question_context: str = ""
    solution_summary: str = ""
    followup_question: str
    subject: str = "高中数学"
    pedagogical_task: str = "standard"
    images: list[str] = []


class VerifyExprRequest(BaseModel):
    expression: str


class PlotFunctionRequest(BaseModel):
    expression: str
    x_min: float = -2.0
    x_max: float = 3.5


class PlotSurface3DRequest(BaseModel):
    expression: str
    x_min: float = -2.2
    x_max: float = 2.2
    y_min: float = -2.2
    y_max: float = 2.2
    grid_size: int = 25


class ErrorBookMasteryUpdate(BaseModel):
    mastery_level: int | None = None
    my_mistake: str | None = None
    key_takeaway: str | None = None


class ErrorBookCreate(BaseModel):
    subject: str
    grade_level: str
    topic_tag: str
    question_text: str
    my_mistake: str = ""
    key_takeaway: str = ""
    solution_json: dict[str, Any] = {}


class StudyPlanRequest(BaseModel):
    title: str
    goal: str
    weak_topics: list[str] = []
    daily_minutes: int = 45


class CalendarTaskCreate(BaseModel):
    date_str: str
    title: str
    course_title: str = ""
    subject: str = ""
    minutes: int = 30
    plan_id: str = ""


class CalendarTaskPatch(BaseModel):
    completed: bool | None = None
    title: str | None = None
    date_str: str | None = None
    minutes: int | None = None


@router.post("/solve")
async def solve_question_stream(req: SolveRequest) -> StreamingResponse:
    valid_imgs = [img for img in (req.images or []) if isinstance(img, str) and img.strip()][:4]
    if not (req.question or "").strip() and not valid_imgs:
        raise HTTPException(status_code=400, detail="请输入题目文字或上传题目/手写草稿图片")

    effective_question = (req.question or "").strip() or "请结合上传的题目/手写草稿图片识别题干、定位第一步错误并完成分步导学与算式验算。"
    effective_task_id = req.pedagogical_task
    if effective_task_id == "standard" and (req.student_attempt.strip() or valid_imgs):
        effective_task_id = "diagnose_and_correct"
    task_spec = get_omniedu_task_spec(effective_task_id)

    async def event_gen():
        t0 = time.time()
        cred_check = await asyncio.to_thread(consume_action_credits,"tutor_solve", f"分步答疑：{effective_question[:18]}")
        if not cred_check.get("ok"):
            yield sse_event("error", {"message": str(cred_check.get("message") or "学习积分不足")})
            return
        stage_prefix = "正在识别配图与手写草稿…" if valid_imgs else f"正在按「{task_spec['label']}」梳理思路…"
        yield sse_event("stage", {"stage": "analyzing", "message": stage_prefix})

        pedagogy_matches = retrieve_pedagogy_insights(
            effective_question,
            subject=req.subject,
            domain_id=req.domain,
            branch=req.branch,
            limit=2,
        )
        rag_block = format_pedagogy_rag_context(pedagogy_matches)

        domain_line = f"学科分支：{req.domain} · {req.branch}\n" if (req.domain or req.branch) else ""
        user_prompt = (
            f"学科：{req.subject}\n"
            f"{domain_line}"
            f"学段：{req.grade_level}\n"
            f"辅导节奏：{'先启发后全解' if req.mode == 'progressive' else '知识点系统串讲与拆解'}\n"
            f"点拨要求：{task_spec['zh_directive']}\n"
            f"题目或问题：\n{effective_question}\n"
        )
        if valid_imgs:
            user_prompt += (
                f"\n【多模态视觉输入（共 {len(valid_imgs)} 张图片）】请结合图片中的印刷题干、几何函数图像或学生手写演算步骤，"
                "先提取/复述识别到的关键条件与已写算式；若图片包含学生手写草稿，必须在 `draft_diagnosis` 中保留其正确前序步骤并指出第一个实质出错行（First Material Error）！\n"
            )
        if rag_block:
            user_prompt += f"\n{rag_block}\n"
        mem_ctx = await asyncio.to_thread(build_memory_context_text,"learner")
        if mem_ctx:
            user_prompt += f"\n{mem_ctx}\n"
        if req.student_attempt.strip() or valid_imgs:
            attempt_body = req.student_attempt.strip() or "（见附带上传的手写草稿/解题截图）"
            user_prompt += (
                f"\n【学生已尝试的解题思路/草稿】\n{attempt_body}\n"
                '请在输出 JSON 中包含字段 `"draft_diagnosis": {"has_attempt": true, "preserved_steps": "学生推导中完全正确的步骤", "first_error": "第一个实质性错行/漏项定位", "summary": "综合错因与下一步修正建议"}`。\n'
            )
        user_prompt += (
            f'\n请额外在顶层 JSON 包含字段 `"omniedu_response"`：严格遵循英文原版微指令（"{task_spec["en_instruction"]}"）用平实简体中文给出首屏直接点拨（公式用 `$...$`）。\n'
        )
        if req.source_context.strip():
            user_prompt += f"\n附带参考资料摘录：\n{req.source_context[:3500]}\n"

        eff_sys_prompt = f"[Task Protocol: {task_spec['id']}] {task_spec['en_instruction']}\n\n{_TUTOR_SYSTEM_PROMPT}"
        full_text = ""
        try:
            async for chunk in stream_llm(
                system_prompt=eff_sys_prompt,
                user_prompt=user_prompt,
                role_hint="tutor",
                images=valid_imgs,
            ):
                if chunk["type"] == "thinking":
                    yield sse_event("thinking", {"delta": chunk["delta"]})
                elif chunk["type"] == "text":
                    yield sse_event("text", {"delta": chunk["delta"]})
                elif chunk["type"] == "done":
                    full_text = chunk["text"]

            yield sse_event("stage", {"stage": "verifying", "message": "正在核对计算结果与自动复查偏差…"})
            raw_parsed = extract_json_payload(full_text)
            parsed = raw_parsed if isinstance(raw_parsed, dict) else {}
            parsed, verification = await verify_and_repair_tutor_solution(
                question=effective_question,
                subject=req.subject,
                parsed=parsed,
                max_retries=2,
            )
            if not isinstance(parsed, dict):
                parsed = {}
            parsed["omniedu_task"] = task_spec["id"]
            if not str(parsed.get("omniedu_response") or "").strip():
                hints_list = parsed.get("hints") or []
                first_hint = str(hints_list[0].get("content") or "") if (hints_list and isinstance(hints_list[0], dict)) else ""
                parsed["omniedu_response"] = first_hint or str(parsed.get("final_answer") or "")
            raw_checks = parsed.get("sympy_checks")
            checks = [c for c in raw_checks if isinstance(c, dict)] if isinstance(raw_checks, list) else []
            if req.student_attempt.strip() or valid_imgs:
                raw_diag = parsed.get("draft_diagnosis")
                if isinstance(raw_diag, dict):
                    diag_text = str(raw_diag.get("first_error") or raw_diag.get("summary") or raw_diag.get("detail") or "").strip()
                elif isinstance(raw_diag, str):
                    diag_text = raw_diag.strip()
                else:
                    diag_text = ""
                await asyncio.to_thread(record_learning_outcome,
                    topic_tag=str(parsed.get("topic_tag") or effective_question[:24]),
                    subject=req.subject,
                    grade_level=req.grade_level,
                    correct=False,
                    mistake_note=diag_text[:100] or req.student_attempt[:80] or "手写草稿错因诊断",
                )

            plot_data = None
            plottable = extract_plottable_expression(effective_question, checks)
            if plottable:
                p_expr, (px0, px1) = plottable
                cand_plot = await asyncio.to_thread(sample_function_plot,p_expr, x_min=px0, x_max=px1)
                if cand_plot.get("ok"):
                    plot_data = cand_plot

            session_id = new_id("tut")
            duration_ms = int((time.time() - t0) * 1000)
            @db_write_retry
            def _db_task_289():
                with get_conn() as conn:
                    conn.execute(
                        """
                        INSERT INTO tutor_sessions (id, subject, grade_level, question_text, result_json, verification_json, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            session_id,
                            req.subject,
                            req.grade_level,
                            effective_question,
                            json.dumps(parsed, ensure_ascii=False),
                            json.dumps(verification, ensure_ascii=False),
                            time.time(),
                        ),
                    )
            await asyncio.to_thread(_db_task_289)
            await asyncio.to_thread(log_telemetry,
                "tutor",
                "solve",
                duration_ms=duration_ms,
                verified_ok=(verification.get("status") == "verified"),
            )
            yield sse_event(
                "result",
                {
                    "session_id": session_id,
                    "duration_ms": duration_ms,
                    "solution": parsed,
                    "verification": verification,
                    "pedagogy_refs": pedagogy_matches,
                    "plot_data": plot_data,
                },
            )
        except Exception as exc:
            await asyncio.to_thread(log_telemetry,"tutor", "solve_error", verified_ok=False, meta={"error": str(exc)})
            yield sse_event("error", {"message": f"解题分析遇到异常：{sanitize_user_error(exc)}"})

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@router.post("/verify-expression")
async def verify_expression_endpoint(req: VerifyExprRequest) -> dict[str, Any]:
    return {"ok": True, "verification": await asyncio.to_thread(verify_freeform_expression,req.expression)}


@router.post("/plot-function")
async def plot_function_endpoint(req: PlotFunctionRequest) -> dict[str, Any]:
    return await asyncio.to_thread(sample_function_plot,req.expression, x_min=req.x_min, x_max=req.x_max)


@router.post("/plot-surface-3d")
async def plot_surface_3d_endpoint(req: PlotSurface3DRequest) -> dict[str, Any]:
    return await asyncio.to_thread(sample_surface_3d,
        req.expression,
        x_min=req.x_min,
        x_max=req.x_max,
        y_min=req.y_min,
        y_max=req.y_max,
        grid_size=req.grid_size,
    )


@router.patch("/error-book/{item_id}")
def update_error_book_mastery(item_id: str, body: ErrorBookMasteryUpdate) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM error_book WHERE id = ?", (item_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="错题记录不存在")
        lvl = (
            max(1, min(3, int(body.mastery_level)))
            if body.mastery_level is not None
            else int(row["mastery_level"] or 1)
        )
        next_mistake = (
            body.my_mistake.strip()
            if body.my_mistake is not None
            else str(row["my_mistake"] or "")
        )
        next_takeaway = (
            body.key_takeaway.strip()
            if body.key_takeaway is not None
            else str(row["key_takeaway"] or "")
        )
        conn.execute(
            "UPDATE error_book SET mastery_level = ?, my_mistake = ?, key_takeaway = ? WHERE id = ?",
            (lvl, next_mistake, next_takeaway, item_id),
        )
        updated = conn.execute("SELECT * FROM error_book WHERE id = ?", (item_id,)).fetchone()
    entry = dict(updated)
    try:
        entry["solution"] = json.loads(entry.pop("solution_json") or "{}")
    except Exception:
        entry["solution"] = {}
    return {"ok": True, "mastery_level": lvl, "item": entry}


@router.get("/error-book")
def list_error_book() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM error_book ORDER BY created_at DESC").fetchall()
    items = []
    for r in rows:
        d = dict(r)
        try:
            d["solution"] = json.loads(d.pop("solution_json") or "{}")
        except Exception:
            d["solution"] = {}
        items.append(d)
    return {"ok": True, "items": items}


@router.post("/error-book")
def save_error_book_entry(item: ErrorBookCreate) -> dict[str, Any]:
    q_text = (item.question_text or "").strip()
    if not q_text:
        raise HTTPException(status_code=400, detail="错题题干不能为空")

    now = time.time()
    sol_str = json.dumps(item.solution_json, ensure_ascii=False)
    deduplicated = False
    with get_conn() as conn:
        existing = conn.execute(
            "SELECT * FROM error_book WHERE question_text = ? ORDER BY created_at DESC LIMIT 1",
            (q_text,),
        ).fetchone()
        if existing:
            eid = str(existing["id"])
            deduplicated = True
            new_mistake = item.my_mistake if item.my_mistake.strip() else str(existing["my_mistake"] or "")
            new_takeaway = item.key_takeaway if item.key_takeaway.strip() else str(existing["key_takeaway"] or "")
            new_sol = sol_str if item.solution_json else str(existing["solution_json"] or "{}")
            conn.execute(
                """
                UPDATE error_book
                SET subject = ?, grade_level = ?, topic_tag = ?, my_mistake = ?, key_takeaway = ?, solution_json = ?, created_at = ?
                WHERE id = ?
                """,
                (
                    item.subject or existing["subject"],
                    item.grade_level or existing["grade_level"],
                    item.topic_tag or existing["topic_tag"],
                    new_mistake,
                    new_takeaway,
                    new_sol,
                    now,
                    eid,
                ),
            )
            row = conn.execute("SELECT * FROM error_book WHERE id = ?", (eid,)).fetchone()
        else:
            eid = new_id("err")
            conn.execute(
                """
                INSERT INTO error_book (id, subject, grade_level, topic_tag, question_text, my_mistake, key_takeaway, solution_json, mastery_level, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    eid,
                    item.subject,
                    item.grade_level,
                    item.topic_tag,
                    q_text,
                    item.my_mistake,
                    item.key_takeaway,
                    sol_str,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM error_book WHERE id = ?", (eid,)).fetchone()

    entry = dict(row)
    try:
        entry["solution"] = json.loads(entry.pop("solution_json") or "{}")
    except Exception:
        entry["solution"] = {}

    log_telemetry("tutor", "save_error_book", verified_ok=False, meta={"deduplicated": deduplicated})
    record_learning_outcome(
        topic_tag=item.topic_tag,
        subject=item.subject,
        grade_level=item.grade_level,
        correct=False,
        mistake_note=item.my_mistake,
    )
    return {"ok": True, "id": eid, "deduplicated": deduplicated, "item": entry}


@router.get("/sessions/{session_id}/followups")
def list_tutor_followups(session_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM tutor_followups WHERE session_id = ? ORDER BY created_at ASC",
            (session_id,),
        ).fetchall()
    return {"ok": True, "messages": [dict(r) for r in rows]}


@router.post("/followup")
async def tutor_followup_turn(req: TutorFollowupRequest) -> dict[str, Any]:
    """Continue multi-turn Q&A on a specific step or ask for an alternative intuitive explanation."""
    if not req.followup_question.strip():
        raise HTTPException(status_code=400, detail="请输入追问内容")

    sid = req.session_id or new_id("tut")
    history_lines: list[str] = []
    q_ctx = req.question_context
    s_ctx = req.solution_summary

    with get_conn() as conn:
        if req.session_id:
            s_row = conn.execute("SELECT * FROM tutor_sessions WHERE id = ?", (req.session_id,)).fetchone()
            if s_row:
                if not q_ctx:
                    q_ctx = str(s_row["question_text"] or "")
                if not s_ctx:
                    s_ctx = str(s_row["result_json"] or "")[:2500]
        prev_msgs = conn.execute(
            "SELECT role, content FROM tutor_followups WHERE session_id = ? ORDER BY created_at DESC LIMIT 8",
            (sid,),
        ).fetchall()
        for pm in reversed(prev_msgs):
            prefix = "学生" if pm["role"] == "user" else "老师"
            history_lines.append(f"{prefix}：{pm['content']}")

    # Check if followup contains a verifiable expression
    expr_note = ""
    expr_match = extract_plottable_expression(req.followup_question)
    if not expr_match and ("=" in req.followup_question or "^" in req.followup_question):
        v = await asyncio.to_thread(verify_freeform_expression,req.followup_question)
        if v.get("status") == "verified":
            expr_note = f"\n后台核算参考：{v.get('detail', '')}"

    task_spec = get_omniedu_task_spec(req.pedagogical_task)
    valid_imgs = [img for img in (req.images or []) if isinstance(img, str) and img.strip()][:4]
    mem_ctx = await asyncio.to_thread(build_memory_context_text,"learner")
    prompt = (
        f"学科：{req.subject}\n"
        f"原问题：{q_ctx}\n"
        f"既有解析摘要：{s_ctx[:2400]}\n"
        f"点拨要求：{task_spec['zh_directive']}\n"
        + ("\n既往追问记录：\n" + "\n".join(history_lines) if history_lines else "")
        + (f"\n{mem_ctx}" if mem_ctx else "")
        + f"{expr_note}\n\n学生最新追问：{req.followup_question.strip()}\n"
        "请用平实清晰的简体中文回答（公式用 `$...$`），严格遵循上述点拨要求的长度与不剧透边界，不得提及任何模型或技术名词。"
    )
    answer_text, _ = await call_llm(
        system_prompt=(
            f"[Task Protocol: {task_spec['id']}] {task_spec['en_instruction']}\n"
            "你是耐心严谨的学科答疑老师，严格按指定教学微指令回应学生追问，禁止使用浮夸修辞或提及底层技术名词。"
        ),
        user_prompt=prompt,
        max_tokens=1800,
        temperature=0.2,
        role_hint="tutor",
        images=valid_imgs,
    )
    answer_clean = (answer_text or "").strip() or "可以先把这一步的核心条件和等号两端分开核对。"

    now = time.time()
    u_id = new_id("tfu")
    a_id = new_id("tfu")
    @db_write_retry
    def _db_task_550():
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO tutor_followups (id, session_id, role, content, created_at) VALUES (?, ?, 'user', ?, ?)",
                (u_id, sid, req.followup_question.strip(), now),
            )
            conn.execute(
                "INSERT INTO tutor_followups (id, session_id, role, content, created_at) VALUES (?, ?, 'assistant', ?, ?)",
                (a_id, sid, answer_clean, now + 0.001),
            )
    await asyncio.to_thread(_db_task_550)
    await asyncio.to_thread(log_telemetry,"tutor", "followup", verified_ok=False)
    return {
        "ok": True,
        "session_id": sid,
        "reply": {"id": a_id, "role": "assistant", "content": answer_clean, "created_at": now + 0.001},
    }


@router.delete("/error-book/{item_id}")
def delete_error_book_item(item_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM error_book WHERE id = ?", (item_id,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="错题记录不存在")
    return {"ok": True}


@router.get("/study-plans")
def list_study_plans() -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM study_plans ORDER BY created_at DESC").fetchall()
    tutor_arts = list_artifacts("tutor")
    art_by_id = {a["id"]: a for a in tutor_arts}
    ics_by_plan: dict[str, dict[str, Any]] = {}
    docx_by_plan: dict[str, dict[str, Any]] = {}
    for a in tutor_arts:
        pid = str((a.get("meta") or {}).get("plan_id") or "")
        if not pid:
            continue
        if a.get("category") == "ics" and pid not in ics_by_plan:
            ics_by_plan[pid] = a
        elif a.get("category") in ("docx_lesson", "docx_plan") and pid not in docx_by_plan:
            docx_by_plan[pid] = a
    plans = []
    for r in rows:
        d = dict(r)
        d["days"] = json.loads(d.pop("days_json") or "[]")
        pid = str(d.get("id") or "")
        ics_id = str(d.get("ics_artifact_id") or "")
        ics_art = art_by_id.get(ics_id) or ics_by_plan.get(pid)
        docx_art = docx_by_plan.get(pid)
        if ics_art:
            d["ics_artifact"] = ics_art
        if docx_art:
            d["docx_artifact"] = docx_art
        plans.append(d)
    return {"ok": True, "plans": plans}


@router.post("/study-plans")
async def create_study_plan(req: StudyPlanRequest) -> dict[str, Any]:
    """Generate an executable 7-day plan and export both .ics calendar and .docx check-in sheet."""
    daily_mins = max(5, min(240, int(req.daily_minutes or 45)))
    topics = req.weak_topics or [req.title]
    plan_id = new_id("pln")
    days: list[dict[str, Any]] = []
    phase_templates = [
        ("概念溯源与错因归档", "回看核心定理边界与易错反例，手写复现关键推导", "独立默写核心判定条件与 2 个典型反例"),
        ("基础例题脱稿复演", "遮盖答案重做 3 道基础代表题，核对每步推理依据", "正确率达到 100% 且步骤无跳步"),
        ("同型变式专项突破", "完成 AI 生成的进阶变式题组并利用符号校验核对结果", "独立做出 2 道进阶变式并记录卡点"),
        ("跨知识点综合串联", "绘制本章前后置知识图谱卡片，打通与关联专题的联系", "能向同伴口述 3 分钟知识脉络"),
        ("错题二次清零重测", "从错题本抽取同类错题限时闭卷重测", "曾经做错题目一次通过"),
        ("模拟微测与时间压迫训练", f"在 {daily_mins} 分钟内完成整套薄弱点微测卷", "得分率 ≥ 85%"),
        ("总复盘与学转教输出试讲", "尝试用费曼学习法/微格试讲形式把该专题讲给别人听", "完成 1 份自查清单或导出试讲教案"),
    ]
    for idx, (focus_suffix, task_desc, chk) in enumerate(phase_templates, start=1):
        topic = topics[(idx - 1) % len(topics)]
        days.append(
            {
                "day": f"第 {idx} 天",
                "focus": f"{topic} · {focus_suffix}",
                "task": task_desc,
                "minutes": daily_mins,
                "checkpoint": chk,
            }
        )

    ics_path, docx_path = await asyncio.to_thread(compile_study_plan_ics_and_docx,plan_id, req.title, req.goal, days)
    ics_art = await asyncio.to_thread(upsert_artifact,
        None,
        title=f"{req.title} · 7日复习日历",
        category="ics",
        module="tutor",
        filename=ics_path.name,
        file_path=str(ics_path),
        mime_type="text/calendar",
        size_bytes=ics_path.stat().st_size,
        meta={"plan_id": plan_id},
    )
    docx_art = await asyncio.to_thread(upsert_artifact,
        None,
        title=f"{req.title} · 7日复习打卡表",
        category="docx_lesson",
        module="tutor",
        filename=docx_path.name,
        file_path=str(docx_path),
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=docx_path.stat().st_size,
        meta={"plan_id": plan_id},
    )

    today = datetime.date.today()
    now = time.time()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO study_plans (id, title, goal, days_json, ics_artifact_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (plan_id, req.title, req.goal, json.dumps(days, ensure_ascii=False), ics_art["id"], now),
        )
        for idx, d_item in enumerate(days):
            day_date = (today + datetime.timedelta(days=idx)).isoformat()
            conn.execute(
                """
                INSERT INTO calendar_tasks (id, date_str, title, course_title, subject, minutes, completed, plan_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (
                    new_id("ctsk"),
                    day_date,
                    str(d_item.get("focus") or f"第 {idx + 1} 天学习任务"),
                    req.title,
                    topics[idx % len(topics)] if topics else req.title,
                    int(d_item.get("minutes") or daily_mins),
                    plan_id,
                    now + idx * 0.001,
                ),
            )
    await asyncio.to_thread(log_telemetry,"tutor", "create_study_plan", verified_ok=False)
    return {
        "ok": True,
        "plan": {
            "id": plan_id,
            "title": req.title,
            "goal": req.goal,
            "days": days,
            "ics_artifact": ics_art,
            "docx_artifact": docx_art,
        },
    }


@router.delete("/study-plans/{plan_id}")
def delete_study_plan_endpoint(plan_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT ics_artifact_id FROM study_plans WHERE id = ?", (plan_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="学习计划不存在")
        ics_id = str(row["ics_artifact_id"] or "")
        conn.execute("DELETE FROM study_plans WHERE id = ?", (plan_id,))
        conn.execute("DELETE FROM calendar_tasks WHERE plan_id = ?", (plan_id,))
    for a in list_artifacts("tutor"):
        if a["id"] == ics_id or str((a.get("meta") or {}).get("plan_id") or "") == plan_id:
            delete_artifact(a["id"])
    return {"ok": True, "plan_id": plan_id}


def _row_to_calendar_task(row: Any) -> dict[str, Any]:
    d = dict(row)
    d["completed"] = bool(d.get("completed"))
    return d


@router.get("/calendar-tasks")
def list_calendar_tasks(start_date: str = "", end_date: str = "") -> dict[str, Any]:
    s_dt = (start_date or "").strip()
    e_dt = (end_date or "").strip()
    clauses: list[str] = []
    params: list[str] = []
    if s_dt:
        clauses.append("date_str >= ?")
        params.append(s_dt)
    if e_dt:
        clauses.append("date_str <= ?")
        params.append(e_dt)
    where_sql = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM calendar_tasks{where_sql} ORDER BY date_str ASC, created_at ASC",
            params,
        ).fetchall()
    return {"ok": True, "tasks": [_row_to_calendar_task(r) for r in rows]}


@router.post("/calendar-tasks")
def create_calendar_task(req: CalendarTaskCreate) -> dict[str, Any]:
    title = (req.title or "").strip()
    date_str = (req.date_str or "").strip() or datetime.date.today().isoformat()
    if not title:
        raise HTTPException(status_code=400, detail="请输入待办任务内容")
    tid = new_id("ctsk")
    now = time.time()
    mins = max(5, min(240, int(req.minutes or 30)))
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO calendar_tasks (id, date_str, title, course_title, subject, minutes, completed, plan_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (tid, date_str[:16], title[:120], req.course_title[:60], req.subject[:40], mins, req.plan_id[:40], now),
        )
        row = conn.execute("SELECT * FROM calendar_tasks WHERE id = ?", (tid,)).fetchone()
    return {"ok": True, "task": _row_to_calendar_task(row)}


@router.patch("/calendar-tasks/{task_id}")
def update_calendar_task(task_id: str, req: CalendarTaskPatch) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM calendar_tasks WHERE id = ?", (task_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="待办任务不存在")
        new_completed = (1 if req.completed else 0) if req.completed is not None else int(row["completed"])
        new_title = req.title.strip()[:120] if (req.title is not None and req.title.strip()) else row["title"]
        new_date = req.date_str.strip()[:16] if (req.date_str is not None and req.date_str.strip()) else row["date_str"]
        new_mins = max(5, min(240, int(req.minutes))) if req.minutes is not None else int(row["minutes"])
        conn.execute(
            "UPDATE calendar_tasks SET completed = ?, title = ?, date_str = ?, minutes = ? WHERE id = ?",
            (new_completed, new_title, new_date, new_mins, task_id),
        )
        updated = conn.execute("SELECT * FROM calendar_tasks WHERE id = ?", (task_id,)).fetchone()
    return {"ok": True, "task": _row_to_calendar_task(updated)}


@router.delete("/calendar-tasks/{task_id}")
def delete_calendar_task(task_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM calendar_tasks WHERE id = ?", (task_id,))
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="待办任务不存在")
    return {"ok": True, "task_id": task_id}
