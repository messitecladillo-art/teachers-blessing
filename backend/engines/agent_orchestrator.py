"""Multi-step autonomous ReAct planner, DAG parallel batch executor & cross-scene orchestrator."""

from __future__ import annotations

import asyncio
import json
import time
from typing import Any, AsyncGenerator

from core.database import get_conn, log_telemetry, new_id
from core.llm_gateway import call_llm, call_llm_json, sanitize_user_error
from core.sse import sse_event
from engines.agent_tools import TOOL_REGISTRY
from engines.credits_engine import consume_action_credits
from engines.knowledge_index import list_indexed_documents
from engines.memory_engine import build_memory_context_text, get_memory_dashboard

_AUTO_PARALLEL_TOOLS: frozenset[str] = frozenset(
    {
        "search_materials",
        "search_topics",
        "verify_math",
        "create_mindmap",
        "generate_cheatsheet",
        "schedule_study_plan",
        "build_remediation_quiz",
    }
)

_PLANNER_SYSTEM_PROMPT = """你是教学与学习工作台的全局任务规划助手（v6.0 ReAct 并行编排模式）。
你的职责是：根据用户的目标、已上传讲义目录、当前会话已生成的关联成果（教案/课件/试卷/导图）以及历史学情记忆，先给出简明推理说明（thought），再判断应当「追问明确需求」，还是拆解为支持并行批次的多步工具执行清单并联动完成。

可用工具（tool 名必须严格匹配以下之一）：
1. "search_materials": 检索已上传讲义资料库。args: {"query": "章节或概念关键词"}
2. "search_topics": 检索内置全学科专题库。args: {"query": "关键词", "domain": ""}
3. "verify_math": 对单个数学公式或方程求导、化简、求解验算。args: {"expression": "x^3-3*x^2+2"}
4. "create_mindmap": 生成专题思维导图。args: {"topic": "导图主题", "subject": "学科"}
5. "create_or_edit_lesson": 新建或修改教案（mode="edit" 可直接改当前会话已有教案）。args: {"topic": "课题", "subject": "学科", "grade_level": "学段", "lesson_type": "45分钟新授课或15分钟微格试讲", "mode": "create|edit", "instruction": "修改要求"}
6. "create_or_edit_slides": 新建或修改课件（mode="edit" 可修改当前会话已有课件）。args: {"title": "课件标题", "subject": "学科", "grade_level": "学段", "slide_count": 6, "mode": "create|edit", "slide_number": 6, "instruction": "修改要求"}
7. "assemble_exam": 抽题/命制试卷，或修改已有试卷第 N 题（mode="edit"）。args: {"knowledge_points": "考查知识点", "subject": "学科", "grade_level": "学段", "count": 5, "mode": "create|edit", "question_index": 0, "instruction": "替换要求"}
8. "build_remediation_quiz": 按当前薄弱点与错题记忆生成靶向巩固测验卷。args: {"topics": ["知识点"], "count": 4}
9. "solve_question": 分步解答具体题目并核对答案。args: {"question": "完整题干", "subject": "学科", "grade_level": "学段"}
10. "craft_course": 快速新建一门完整的多单元白板课程并纳入我的课程。args: {"topic": "课程主题", "subject": "学科", "grade_level": "学段", "mode": "self_study|teaching"}
11. "generate_cheatsheet": 整理生成一页可打印高密度重点速查表。args: {"topic": "速查表主题", "subject": "学科", "grade_level": "学段"}
12. "schedule_study_plan": 制定 7 日复习/学习计划并直接写入学习流日历待办。args: {"title": "计划标题", "goal": "核心目标", "weak_topics": ["重点1"], "daily_minutes": 40}

规划与并行编排规则：
- 若用户需求过于宽泛且缺乏关键学科/主题线索（例如只说“帮我备课”或“出套题”而没有任何主题、也没有关联既有成果），输出 decision="clarify"，给出简明追问与 2~3 个快捷补充方向。
- 彼此独立、互不依赖前置产物的相邻步骤请赋予相同的整数 `parallel_group`（例如：把 `search_materials` + `search_topics` + `verify_math` 设为 `"parallel_group": 1` 并发检索验算；把互不依赖的 `create_mindmap` + `generate_cheatsheet` + `schedule_study_plan` 设为 `"parallel_group": 2` 并发生成）。有先后依赖的步骤递增 `parallel_group` 编号。
- 若涉及“跨产物修改”（如“把刚出的试卷第1题换掉，并同步改教案练习”），优先依次编排 assemble_exam(mode="edit", parallel_group=1) -> create_or_edit_lesson(mode="edit", parallel_group=2) 或 create_or_edit_slides(mode="edit", parallel_group=2)，形成联动修改闭环。
- 若用户明确要求“做课程/开课/白板课”，使用 craft_course；要求“速查表/一页纸总结/备忘卡”，使用 generate_cheatsheet；要求“学习计划/复习安排/日程/打卡”，使用 schedule_study_plan。
- 标准模式控制在 1~5 步之间；快速模式控制在 1~2 步核心动作。
- 所有字段文案使用平实简短的简体中文描述，不得出现底层函数名或代码术语（step_label 用自然中文，如“检索集合与逻辑讲义章节”）。

必须严格输出合法 JSON：
{
  "decision": "execute_now" | "clarify",
  "thought": "简明推理说明：概括当前意图识别、是否命中讲义/学情记忆及并行拆解依据",
  "clarify_question": "仅在 clarify 时填写的简短追问",
  "clarify_options": ["补充方向1", "补充方向2"],
  "plan_summary": "一句话说明准备怎么联动完成这件事",
  "steps": [
    {"tool": "search_materials", "step_label": "检索讲义中相关章节", "args": {"query": "..."}, "parallel_group": 1}
  ]
}"""

_REACT_REPLAN_PROMPT = """你是教学工作台 ReAct 闭环观察与动态重规划助手。
上一轮工具执行中出现了未命中或执行受阻的步骤（ok=false）。请结合用户原始目标、已完成步骤结果、失败步骤观察信息以及已积累的共享上下文，决定是否补充 1~3 个替代/修正步骤。

可用工具名（必须严格匹配其一）：
"search_materials", "search_topics", "verify_math", "create_mindmap", "create_or_edit_lesson", "create_or_edit_slides", "assemble_exam", "build_remediation_quiz", "solve_question", "craft_course", "generate_cheatsheet", "schedule_study_plan"

重规划原则：
- 不要原样重复已经成功完成的步骤，也不要用完全相同的参数重复刚失败的步骤。
- 例如：上传讲义未检索到时可改用 search_topics 检索内置专题库，或直接基于学科知识执行下游生成步骤；算式校验失败时可修正表达式后重新 verify_math。
- 若现有成功步骤已足以完整回应用户目标、无需额外补救步骤，则输出 decision="finish" 且 steps=[]。
- 彼此独立的补救步骤可标注相同的整数 parallel_group。

严格输出合法 JSON：
{
  "decision": "replan" | "finish",
  "thought": "简明阐述对失败原因的观察及动态调整策略",
  "steps": [
    {"tool": "search_topics", "step_label": "转入内置全学科专题库补充检索", "args": {"query": "..."}, "parallel_group": 1}
  ]
}"""


def _ensure_v6_agent_columns() -> None:
    """Idempotently add v6.0 thoughts_json column onto agent_messages."""
    try:
        with get_conn() as conn:
            cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(agent_messages)").fetchall()}
            if cols and "thoughts_json" not in cols:
                try:
                    conn.execute("ALTER TABLE agent_messages ADD COLUMN thoughts_json TEXT DEFAULT '[]'")
                except Exception:
                    pass
    except Exception:
        pass


_ensure_v6_agent_columns()


def _parse_parallel_group(step: dict[str, Any]) -> int | None:
    val = step.get("parallel_group")
    if val is None or isinstance(val, bool):
        return None
    try:
        iv = int(val)
        return iv if iv > 0 else None
    except (TypeError, ValueError):
        return None


def _is_auto_parallel_eligible(step: dict[str, Any]) -> bool:
    tool_name = str(step.get("tool") or "").strip()
    if tool_name not in _AUTO_PARALLEL_TOOLS:
        return False
    args = step.get("args")
    mode = str(args.get("mode") or "").strip().lower() if isinstance(args, dict) else ""
    return mode != "edit"


def _group_into_batches(steps: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """Group consecutive steps into concurrent execution batches safely."""
    if not steps:
        return []
    batches: list[list[dict[str, Any]]] = []
    for st in steps:
        if not batches:
            batches.append([st])
            continue
        prev = batches[-1][-1]
        pg_prev = _parse_parallel_group(prev)
        pg_curr = _parse_parallel_group(st)

        can_join = False
        if pg_prev is not None and pg_curr is not None:
            can_join = pg_prev == pg_curr
        elif pg_prev is None and pg_curr is None:
            can_join = _is_auto_parallel_eligible(prev) and _is_auto_parallel_eligible(st)

        if can_join and len(batches[-1]) < 6:
            batches[-1].append(st)
        else:
            batches.append([st])
    return batches


async def _execute_step_isolated(
    *,
    index: int,
    tool_name: str,
    step_label: str,
    args: dict[str, Any],
    base_ctx: dict[str, Any],
) -> tuple[int, str, str, dict[str, Any], int]:
    """Run a single tool against an isolated snapshot of ctx so asyncio.gather has zero shared-dict races."""
    t_step = time.time()
    base_artifacts = dict(base_ctx.get("artifacts") or {})
    step_ctx: dict[str, Any] = {
        "goal": str(base_ctx.get("goal") or ""),
        "shared_context": str(base_ctx.get("shared_context") or ""),
        "artifacts": dict(base_artifacts),
    }
    fn = TOOL_REGISTRY.get(tool_name)
    if fn is None:
        res: dict[str, Any] = {
            "ok": False,
            "summary": f"未知工具：{tool_name}",
            "context_text": "",
            "linked_item": None,
            "auto_repaired": False,
        }
    else:
        try:
            res = await fn(dict(args), step_ctx)
        except Exception as exc:
            res = {
                "ok": False,
                "summary": f"步骤执行遇阻：{exc}",
                "context_text": "",
                "linked_item": None,
                "auto_repaired": False,
            }
    dur_ms = max(1, int((time.time() - t_step) * 1000))

    artifact_updates: dict[str, Any] = {}
    for ak, av in (step_ctx.get("artifacts") or {}).items():
        if av and base_artifacts.get(ak) != av:
            artifact_updates[ak] = av
    for ak, av in (res.get("artifact_updates") or {}).items():
        if av:
            artifact_updates[ak] = av

    merged_res = {**res, "_artifact_updates": artifact_updates}
    return index, tool_name, step_label, merged_res, dur_ms


def _merge_linked_item(linked_items: list[dict[str, Any]], item: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not item or not isinstance(item, dict):
        return linked_items
    filtered = [
        x
        for x in linked_items
        if not (x.get("kind") == item.get("kind") and x.get("id") == item.get("id"))
    ]
    filtered.append(item)
    return filtered


def list_agent_threads() -> list[dict[str, Any]]:
    _ensure_v6_agent_columns()
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM agent_threads ORDER BY updated_at DESC").fetchall()
        msg_rows = conn.execute(
            "SELECT thread_id, role, content FROM agent_messages ORDER BY created_at ASC"
        ).fetchall()
    msgs_by_tid: dict[str, list[dict[str, str]]] = {}
    for mr in msg_rows:
        msgs_by_tid.setdefault(str(mr["thread_id"]), []).append(
            {"role": str(mr["role"] or ""), "content": str(mr["content"] or "")}
        )
    out = []
    for r in rows:
        d = dict(r)
        d["plan"] = json.loads(d.pop("plan_json") or "[]")
        d["artifacts"] = json.loads(d.pop("artifacts_json") or "{}")
        d["messages"] = msgs_by_tid.get(str(d["id"]), [])
        out.append(d)
    return out


def create_agent_thread(title: str = "新协同任务") -> dict[str, Any]:
    _ensure_v6_agent_columns()
    tid = new_id("thr")
    now = time.time()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO agent_threads (id, title, status, plan_json, pending_goal, artifacts_json, created_at, updated_at)
            VALUES (?, ?, 'idle', '[]', '', '{}', ?, ?)
            """,
            (tid, title[:60], now, now),
        )
    return {
        "id": tid,
        "title": title[:60],
        "status": "idle",
        "plan": [],
        "pending_goal": "",
        "artifacts": {},
        "created_at": now,
        "updated_at": now,
        "messages": [],
    }


def get_agent_thread(thread_id: str) -> dict[str, Any] | None:
    _ensure_v6_agent_columns()
    with get_conn() as conn:
        t_row = conn.execute("SELECT * FROM agent_threads WHERE id = ?", (thread_id,)).fetchone()
        if not t_row:
            return None
        m_rows = conn.execute(
            "SELECT * FROM agent_messages WHERE thread_id = ? ORDER BY created_at ASC",
            (thread_id,),
        ).fetchall()

    thread = dict(t_row)
    thread["plan"] = json.loads(thread.pop("plan_json") or "[]")
    thread["artifacts"] = json.loads(thread.pop("artifacts_json") or "{}")
    messages = []
    for m in m_rows:
        md = dict(m)
        md["thoughts"] = json.loads(md.pop("thoughts_json", "[]") or "[]")
        md["plan"] = json.loads(md.pop("plan_json") or "[]")
        md["tool_traces"] = json.loads(md.pop("tool_traces_json") or "[]")
        md["linked_items"] = json.loads(md.pop("linked_items_json") or "[]")
        md["needs_confirmation"] = bool(md.get("needs_confirmation"))
        messages.append(md)
    thread["messages"] = messages
    return thread


def delete_agent_thread(thread_id: str) -> bool:
    with get_conn() as conn:
        conn.execute("DELETE FROM agent_messages WHERE thread_id = ?", (thread_id,))
        cur = conn.execute("DELETE FROM agent_threads WHERE id = ?", (thread_id,))
        return cur.rowcount > 0


def rename_agent_thread(thread_id: str, title: str) -> dict[str, Any] | None:
    clean_title = (title or "").strip()[:60]
    if not clean_title:
        raise ValueError("会话名称不能为空")
    now = time.time()
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE agent_threads SET title = ?, updated_at = ? WHERE id = ?",
            (clean_title, now, thread_id),
        )
        if cur.rowcount == 0:
            return None
    return get_agent_thread(thread_id)


async def _run_plan_steps_stream(
    *,
    thread_id: str,
    goal: str,
    plan_summary: str,
    steps: list[dict[str, Any]],
    artifacts_state: dict[str, Any],
    initial_thought: str = "",
    is_fast: bool = False,
) -> AsyncGenerator[str, None]:
    _ensure_v6_agent_columns()
    t0 = time.time()
    ctx: dict[str, Any] = {
        "goal": goal,
        "shared_context": "",
        "artifacts": dict(artifacts_state),
    }
    traces: list[dict[str, Any]] = []
    linked_items: list[dict[str, Any]] = []

    clean_steps = [st for st in steps if isinstance(st, dict) and str(st.get("tool") or "") in TOOL_REGISTRY][:6]
    all_steps: list[dict[str, Any]] = list(clean_steps)

    first_thought = (initial_thought or "").strip() or f"围绕「{goal[:26]}」拆解执行链路并协调并行步骤。"
    thoughts: list[str] = [first_thought]

    round_no = 1
    replan_rounds_used = 0
    max_replan_rounds = 2
    step_counter = 0

    yield sse_event("thought", {"round": round_no, "thought": first_thought})
    yield sse_event("plan", {"thread_id": thread_id, "summary": plan_summary, "steps": clean_steps})

    pending_steps = list(clean_steps)
    while pending_steps:
        round_failed: list[dict[str, Any]] = []
        batches = _group_into_batches(pending_steps)

        for batch in batches:
            is_parallel = len(batch) > 1
            batch_specs: list[tuple[int, str, str, dict[str, Any]]] = []
            for st in batch:
                step_counter += 1
                t_name = str(st.get("tool") or "")
                s_label = str(st.get("step_label") or f"执行第 {step_counter} 步")
                s_args = dict(st.get("args") or {})
                batch_specs.append((step_counter, t_name, s_label, s_args))
                yield sse_event(
                    "step_start",
                    {
                        "index": step_counter,
                        "total": len(all_steps),
                        "tool": t_name,
                        "label": s_label,
                        "parallel": is_parallel,
                        "round": round_no,
                    },
                )

            snapshot_ctx = {
                "goal": ctx["goal"],
                "shared_context": ctx["shared_context"],
                "artifacts": dict(ctx["artifacts"]),
            }
            batch_results = await asyncio.gather(
                *(
                    _execute_step_isolated(
                        index=idx,
                        tool_name=t_name,
                        step_label=s_label,
                        args=s_args,
                        base_ctx=snapshot_ctx,
                    )
                    for idx, t_name, s_label, s_args in batch_specs
                )
            )

            for idx, t_name, s_label, res, dur_ms in batch_results:
                if res.get("context_text"):
                    ctx["shared_context"] = (
                        (ctx["shared_context"] + "\n\n" + str(res["context_text"])).strip()
                    )[-7500:]
                if res.get("_artifact_updates"):
                    ctx["artifacts"].update(res["_artifact_updates"])
                if res.get("linked_item"):
                    linked_items = _merge_linked_item(linked_items, res["linked_item"])

                trace_entry = {
                    "index": idx,
                    "tool": t_name,
                    "label": s_label,
                    "ok": bool(res.get("ok")),
                    "summary": str(res.get("summary") or ""),
                    "auto_repaired": bool(res.get("auto_repaired")),
                    "round": round_no,
                    "parallel": is_parallel,
                    "duration_ms": dur_ms,
                }
                traces.append(trace_entry)
                if not trace_entry["ok"]:
                    round_failed.append(trace_entry)
                yield sse_event("step_done", trace_entry)

        # Closed-Loop Observation Check & Dynamic Replanning
        if round_failed and not is_fast and replan_rounds_used < max_replan_rounds:
            done_desc = "\n".join(
                f"- [{'成功' if t['ok'] else '受阻'}] 第{t['index']}步({t['tool']}) {t['label']}：{t['summary']}"
                for t in traces
            )
            fail_desc = "\n".join(f"- {t['tool']} ({t['label']}): {t['summary']}" for t in round_failed)
            replan_user_prompt = (
                f"用户原始目标：{goal}\n\n"
                f"已完成步骤记录：\n{done_desc}\n\n"
                f"本轮未通过观察项：\n{fail_desc}\n\n"
                f"当前共享资料上下文摘录：\n{ctx['shared_context'][:2000] or '（暂无）'}\n"
            )
            replan_obj: dict[str, Any] = {}
            try:
                raw_replan, _ = await call_llm_json(
                    system_prompt=_REACT_REPLAN_PROMPT,
                    user_prompt=replan_user_prompt,
                    max_tokens=1500,
                    temperature=0.1,
                )
                if isinstance(raw_replan, dict):
                    replan_obj = raw_replan
            except Exception:
                replan_obj = {}

            new_steps = [
                st
                for st in (replan_obj.get("steps") or [])
                if isinstance(st, dict) and str(st.get("tool") or "") in TOOL_REGISTRY
            ][:3]
            if str(replan_obj.get("decision") or "") == "replan" and new_steps:
                replan_rounds_used += 1
                round_no += 1
                replan_thought = (
                    str(replan_obj.get("thought") or "").strip()
                    or f"观察到前序步骤（{round_failed[0]['label']}）未命中，自动切换备选工具补齐闭环。"
                )
                thoughts.append(replan_thought)
                all_steps.extend(new_steps)
                yield sse_event("replan", {"round": round_no, "thought": replan_thought, "steps": new_steps})
                yield sse_event("thought", {"round": round_no, "thought": replan_thought})
                pending_steps = new_steps
                continue

        break

    # Compose clean, concise plain-Chinese final assistant reply
    trace_lines = "\n".join(f"- {t['label']}：{t['summary']}" for t in traces)
    try:
        final_text, _ = await call_llm(
            system_prompt="你是教学工作台主助手。请用平实简短的简体中文总结本次已完成的工作与成果（不超过180字），严禁使用浮夸词汇，严禁提及任何代码、文件名后缀、接口或底层工具名字。",
            user_prompt=f"用户需求：{goal}\n已完成各步结果：\n{trace_lines}\n请简明扼要汇报结果，并提示右侧可预览、下载或直接跳去对应页面微调。",
            max_tokens=800,
            temperature=0.2,
        )
    except Exception:
        final_text = f"已完成本次任务，共执行 {len(traces)} 个步骤：\n{trace_lines}"

    final_clean = (final_text or "").strip() or f"已完成任务，产出 {len(linked_items)} 项教学成果。"
    now = time.time()
    title_cand = goal.strip()[:22] + ("…" if len(goal.strip()) > 22 else "")
    with get_conn() as conn:
        t_cur = conn.execute("SELECT title FROM agent_threads WHERE id = ?", (thread_id,)).fetchone()
        new_title = title_cand if (t_cur and t_cur["title"] in ("新协同任务", "新任务")) else (t_cur["title"] if t_cur else title_cand)
        conn.execute(
            """
            UPDATE agent_threads
            SET title = ?, status = 'completed', plan_json = ?, pending_goal = '', artifacts_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                new_title,
                json.dumps(all_steps, ensure_ascii=False),
                json.dumps(ctx["artifacts"], ensure_ascii=False),
                now,
                thread_id,
            ),
        )
        conn.execute(
            "UPDATE agent_messages SET needs_confirmation = 0 WHERE thread_id = ? AND needs_confirmation != 0",
            (thread_id,),
        )
        msg_id = new_id("amsg")
        conn.execute(
            """
            INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at)
            VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                msg_id,
                thread_id,
                final_clean,
                json.dumps(thoughts, ensure_ascii=False),
                json.dumps(all_steps, ensure_ascii=False),
                json.dumps(traces, ensure_ascii=False),
                json.dumps(linked_items, ensure_ascii=False),
                now,
            ),
        )

    duration_ms = int((time.time() - t0) * 1000)
    log_telemetry(
        "agent",
        "multi_step_execute",
        duration_ms=duration_ms,
        verified_ok=True,
        meta={"steps": len(traces), "rounds": round_no},
    )
    updated_thread = get_agent_thread(thread_id)
    yield sse_event(
        "result",
        {
            "ok": True,
            "thread": updated_thread,
            "summary": final_clean,
            "traces": traces,
            "tool_traces": traces,
            "message": {
                "id": msg_id,
                "role": "assistant",
                "content": final_clean,
                "thoughts": thoughts,
                "plan": all_steps,
                "tool_traces": traces,
                "linked_items": linked_items,
                "needs_confirmation": False,
                "created_at": now,
            },
            "linked_items": linked_items,
            "duration_ms": duration_ms,
        },
    )


async def handle_agent_chat_stream(
    *,
    thread_id: str | None,
    user_message: str,
    require_plan_confirmation: bool = False,
    speed_mode: str = "standard",
) -> AsyncGenerator[str, None]:
    """Stream planning, clarification/confirmation or multi-step ReAct execution for an agent turn."""
    _ensure_v6_agent_columns()
    goal = (user_message or "").strip()
    if not goal:
        yield sse_event("error", {"message": "请输入你的教学或学习任务描述。"})
        return
    is_fast = (speed_mode or "standard").strip().lower() == "fast"
    if is_fast:
        require_plan_confirmation = False

    if not thread_id:
        th = create_agent_thread(goal[:20])
        tid = th["id"]
    else:
        th = get_agent_thread(thread_id)
        if not th:
            th = create_agent_thread(goal[:20])
        tid = th["id"]

    now = time.time()
    u_msg_id = new_id("amsg")
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at)
            VALUES (?, ?, 'user', ?, '[]', '[]', '[]', '[]', 0, ?)
            """,
            (u_msg_id, tid, goal, now),
        )

    yield sse_event("stage", {"stage": "planning", "message": "正在分析目标、查阅已收录讲义与学习记录…"})
    cred_check = consume_action_credits("agent_assist", f"协同备课：{goal[:16]}")
    if not cred_check.get("ok"):
        yield sse_event("error", {"message": str(cred_check.get("message") or "学习积分不足")})
        return

    docs = list_indexed_documents()
    doc_lines = [f"- {d['title']}（{d['chunk_count']} 段）" for d in docs[:10]]
    mem_ctx = build_memory_context_text("both")
    hist_lines = []
    for m in (th.get("messages") or [])[-4:]:
        who = "用户" if m["role"] == "user" else "助手"
        hist_lines.append(f"{who}：{m['content'][:160]}")

    planner_prompt = (
        f"当前会话已有联动成果 ID：{json.dumps(th.get('artifacts') or {}, ensure_ascii=False)}\n"
        f"执行模式：{'快速模式（仅保留 1~2 个最直接的关键步骤）' if is_fast else '标准协同模式（可完整规划多步联动与并行批次）'}\n"
        f"已收录讲义资料库：\n" + ("\n".join(doc_lines) if doc_lines else "（暂无上传讲义）") + "\n\n"
        f"{mem_ctx}\n\n"
        + ("近期对话：\n" + "\n".join(hist_lines) + "\n\n" if hist_lines else "")
        + f"用户最新指令：{goal}\n"
    )

    try:
        plan_obj, _ = await call_llm_json(
            system_prompt=_PLANNER_SYSTEM_PROMPT,
            user_prompt=planner_prompt,
            max_tokens=2200,
            temperature=0.1,
        )
    except Exception as exc:
        yield sse_event("error", {"message": f"任务规划未能完成：{sanitize_user_error(exc)}"})
        return

    decision = str(plan_obj.get("decision") or "execute_now")
    initial_thought = str(plan_obj.get("thought") or "").strip()
    steps = plan_obj.get("steps") or []
    if is_fast and steps:
        steps = steps[:2]

    if decision == "clarify" or not steps:
        q_text = str(plan_obj.get("clarify_question") or "请补充要备课或练习的具体学科与知识点（例如“高一集合与逻辑”或“基于薄弱点出巩固卷”）。")
        opts = [str(o) for o in (plan_obj.get("clarify_options") or [])[:3]]
        reply_full = q_text + ("\n\n快捷选项：" + " ｜ ".join(opts) if opts else "")
        a_id = new_id("amsg")
        clarify_thoughts = [initial_thought] if initial_thought else []
        with get_conn() as conn:
            conn.execute(
                "UPDATE agent_threads SET status = 'waiting_clarify', updated_at = ? WHERE id = ?",
                (time.time(), tid),
            )
            conn.execute(
                "UPDATE agent_messages SET needs_confirmation = 0 WHERE thread_id = ? AND needs_confirmation != 0",
                (tid,),
            )
            conn.execute(
                """
                INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at)
                VALUES (?, ?, 'assistant', ?, ?, '[]', '[]', '[]', 0, ?)
                """,
                (a_id, tid, reply_full, json.dumps(clarify_thoughts, ensure_ascii=False), time.time()),
            )
        yield sse_event(
            "clarify",
            {
                "thread": get_agent_thread(tid),
                "question": q_text,
                "options": opts,
            },
        )
        return

    plan_summary = str(plan_obj.get("plan_summary") or "将按以下步骤协同执行：")
    if require_plan_confirmation:
        a_id = new_id("amsg")
        conf_thoughts = [initial_thought] if initial_thought else []
        if initial_thought:
            yield sse_event("thought", {"round": 1, "thought": initial_thought})
        with get_conn() as conn:
            conn.execute(
                """
                UPDATE agent_threads
                SET status = 'awaiting_confirmation', plan_json = ?, pending_goal = ?, updated_at = ?
                WHERE id = ?
                """,
                (json.dumps(steps, ensure_ascii=False), goal, time.time(), tid),
            )
            conn.execute(
                "UPDATE agent_messages SET needs_confirmation = 0 WHERE thread_id = ? AND needs_confirmation != 0",
                (tid,),
            )
            conn.execute(
                """
                INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at)
                VALUES (?, ?, 'assistant', ?, ?, ?, '[]', '[]', 1, ?)
                """,
                (
                    a_id,
                    tid,
                    f"{plan_summary} 确认后将自动完成以下步骤：",
                    json.dumps(conf_thoughts, ensure_ascii=False),
                    json.dumps(steps, ensure_ascii=False),
                    time.time(),
                ),
            )
        yield sse_event(
            "plan_confirmation",
            {
                "thread": get_agent_thread(tid),
                "summary": plan_summary,
                "steps": steps,
                "thought": initial_thought,
            },
        )
        return

    async for evt in _run_plan_steps_stream(
        thread_id=tid,
        goal=goal,
        plan_summary=plan_summary,
        steps=steps,
        artifacts_state=th.get("artifacts") or {},
        initial_thought=initial_thought,
        is_fast=is_fast,
    ):
        yield evt


async def execute_confirmed_thread_plan(thread_id: str) -> AsyncGenerator[str, None]:
    th = get_agent_thread(thread_id)
    if not th or not th.get("plan"):
        yield sse_event("error", {"message": "当前会话没有待确认的执行方案。"})
        return
    goal = th.get("pending_goal") or th.get("title") or "确认执行既定方案"
    async for evt in _run_plan_steps_stream(
        thread_id=thread_id,
        goal=goal,
        plan_summary="已确认方案，开始按并行批次协同执行：",
        steps=th["plan"],
        artifacts_state=th.get("artifacts") or {},
    ):
        yield evt


async def retry_single_thread_step(thread_id: str, step_index: int) -> dict[str, Any]:
    """Re-execute a single step from the latest assistant message's plan on demand."""
    _ensure_v6_agent_columns()
    th = get_agent_thread(thread_id)
    if not th:
        raise LookupError("任务会话不存在")

    messages = th.get("messages") or []
    assistant_msgs = [m for m in messages if m.get("role") == "assistant"]
    target_msg = next((m for m in reversed(assistant_msgs) if m.get("plan")), assistant_msgs[-1] if assistant_msgs else None)
    plan_list = list((target_msg.get("plan") if target_msg else None) or th.get("plan") or [])
    if not plan_list:
        raise ValueError("当前会话暂无可重试的执行步骤")

    if 1 <= step_index <= len(plan_list):
        pos = step_index - 1
        norm_index = step_index
    elif step_index == 0:
        pos = 0
        norm_index = 1
    else:
        raise ValueError(f"步骤序号超出范围（1~{len(plan_list)}）")

    step_obj = plan_list[pos]
    tool_name = str(step_obj.get("tool") or "").strip()
    if tool_name not in TOOL_REGISTRY:
        raise ValueError(f"不支持的步骤工具：{tool_name}")

    step_label = str(step_obj.get("step_label") or f"执行第 {norm_index} 步")
    args = dict(step_obj.get("args") or {})
    user_msgs = [m for m in messages if m.get("role") == "user"]
    goal = str(user_msgs[-1]["content"] if user_msgs else th.get("title") or "")

    prev_traces = list((target_msg or {}).get("tool_traces") or [])
    shared_ctx = "\n".join(str(t.get("summary") or "") for t in prev_traces if t.get("ok"))[:4000]
    base_ctx: dict[str, Any] = {
        "goal": goal,
        "shared_context": shared_ctx,
        "artifacts": dict(th.get("artifacts") or {}),
    }

    _, _, _, res, dur_ms = await _execute_step_isolated(
        index=norm_index,
        tool_name=tool_name,
        step_label=step_label,
        args=args,
        base_ctx=base_ctx,
    )
    updated_artifacts = dict(th.get("artifacts") or {})
    if res.get("_artifact_updates"):
        updated_artifacts.update(res["_artifact_updates"])

    prev_match = next((t for t in prev_traces if int(t.get("index") or 0) == norm_index), None)
    next_round = int((prev_match or {}).get("round") or 1) + (1 if prev_match else 0)
    trace_entry = {
        "index": norm_index,
        "tool": tool_name,
        "label": step_label,
        "ok": bool(res.get("ok")),
        "summary": str(res.get("summary") or ""),
        "auto_repaired": bool(res.get("auto_repaired")),
        "round": next_round,
        "parallel": False,
        "duration_ms": dur_ms,
    }

    replaced = False
    new_traces: list[dict[str, Any]] = []
    for t in prev_traces:
        if int(t.get("index") or 0) == norm_index:
            new_traces.append(trace_entry)
            replaced = True
        else:
            new_traces.append(t)
    if not replaced:
        new_traces.append(trace_entry)

    new_linked = _merge_linked_item(list((target_msg or {}).get("linked_items") or []), res.get("linked_item"))
    now = time.time()
    with get_conn() as conn:
        conn.execute(
            "UPDATE agent_threads SET artifacts_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(updated_artifacts, ensure_ascii=False), now, thread_id),
        )
        if target_msg:
            conn.execute(
                "UPDATE agent_messages SET tool_traces_json = ?, linked_items_json = ? WHERE id = ?",
                (
                    json.dumps(new_traces, ensure_ascii=False),
                    json.dumps(new_linked, ensure_ascii=False),
                    target_msg["id"],
                ),
            )

    log_telemetry(
        "agent",
        "retry_step",
        duration_ms=dur_ms,
        verified_ok=trace_entry["ok"],
        meta={"thread_id": thread_id, "step_index": norm_index, "tool": tool_name},
    )
    updated_thread = get_agent_thread(thread_id)
    return {"ok": True, "trace": trace_entry, "thread": updated_thread}


async def run_diagnostic_closed_loop_stream(
    *,
    title: str,
    subject: str,
    grade_level: str,
    weak_topics: list[str],
    summary_context: str = "",
    daily_minutes: int = 35,
) -> AsyncGenerator[str, None]:
    """One-click diagnostic remediation closed-loop running quiz + 6-slide deck + 7-day plan in parallel."""
    _ensure_v6_agent_columns()
    cred_check = consume_action_credits("diagnostic_loop", f"考后巩固：{(title or '学情巩固')[:14]}")
    if not cred_check.get("ok"):
        yield sse_event("error", {"message": str(cred_check.get("message") or "学习积分不足")})
        return
    t0 = time.time()
    clean_title = (title or "学情诊断闭环").strip() or "学情诊断闭环"
    clean_subject = (subject or "高中数学").strip() or "高中数学"
    clean_grade = (grade_level or "高二年级").strip() or "高二年级"
    mins = max(15, min(180, int(daily_minutes or 35)))

    dash = get_memory_dashboard()
    chosen_topics = [str(t).strip() for t in (weak_topics or []) if str(t).strip()]
    if not chosen_topics:
        chosen_topics = [str(w["topic_tag"]).strip() for w in (dash.get("weak_topics") or [])[:3] if w.get("topic_tag")]
    if not chosen_topics:
        chosen_topics = ["函数单调性与导数", "驻点与极值变号检验"]

    recurring_mistakes: list[str] = []
    for w in dash.get("weak_topics") or []:
        for pat in w.get("mistake_patterns") or []:
            p_str = str(pat).strip()
            if p_str and p_str not in recurring_mistakes:
                recurring_mistakes.append(p_str)

    th = create_agent_thread(f"诊断闭环：{clean_title[:16]}")
    tid = th["id"]
    focus_join = "、".join(chosen_topics[:3])
    user_goal = (
        f"启动《{clean_title}》学情诊断干预闭环：围绕薄弱点「{focus_join}」同步生成靶向巩固测验卷、"
        f"6 页错题讲评与变式突破课件及 7 日靶向复习日历（每日 {mins} 分钟）。"
    )
    if summary_context.strip():
        user_goal += f"\n诊断摘要：{summary_context.strip()[:260]}"

    now_u = time.time()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at)
            VALUES (?, ?, 'user', ?, '[]', '[]', '[]', '[]', 0, ?)
            """,
            (new_id("amsg"), tid, user_goal, now_u),
        )

    yield sse_event(
        "stage",
        {
            "stage": "diagnosing",
            "message": f"正在结合长期学情记忆分析薄弱项（{focus_join[:24]}）并启动三路并行生成…",
        },
    )

    mistake_clause = f"；历史高频错因聚焦「{'；'.join(recurring_mistakes[:2])}」" if recurring_mistakes else ""
    thought_text = (
        f"综合诊断锁定薄弱知识点：{focus_join}{mistake_clause}。"
        "已同步安排针对性巩固测验卷、6 页错题讲评课件与 7 日复习日程三项任务。"
    )
    thoughts = [thought_text]
    yield sse_event("thought", {"round": 1, "thought": thought_text})

    slide_material = (
        f"诊断来源：《{clean_title}》\n"
        f"薄弱知识点：{focus_join}\n"
        + (f"常见错因记录：{'；'.join(recurring_mistakes[:3])}\n" if recurring_mistakes else "")
        + (f"诊断补充说明：{summary_context.strip()[:1500]}\n" if summary_context.strip() else "")
    )
    steps: list[dict[str, Any]] = [
        {
            "tool": "build_remediation_quiz",
            "step_label": f"命制靶向巩固测验卷（{focus_join[:16]}）",
            "args": {"topics": chosen_topics[:4], "count": 4},
            "parallel_group": 1,
        },
        {
            "tool": "create_or_edit_slides",
            "step_label": "制作 6 页错题讲评与变式突破课件",
            "args": {
                "title": f"{chosen_topics[0][:10]}·错题讲评与变式突破",
                "subject": clean_subject,
                "grade_level": clean_grade,
                "slide_count": 6,
                "source_material": slide_material,
            },
            "parallel_group": 1,
        },
        {
            "tool": "schedule_study_plan",
            "step_label": f"排定 7 日靶向复习日历（每日 {mins} 分钟）",
            "args": {
                "title": f"{clean_title[:18]}·7日靶向复习",
                "goal": f"分阶段攻克薄弱知识点：{focus_join}",
                "weak_topics": chosen_topics[:4],
                "daily_minutes": mins,
            },
            "parallel_group": 1,
        },
    ]
    plan_summary = f"针对薄弱点「{focus_join}」三路并发构建巩固测验、讲评课件与 7 日复习日历："
    yield sse_event("plan", {"thread_id": tid, "summary": plan_summary, "steps": steps})

    for idx, st in enumerate(steps, start=1):
        yield sse_event(
            "step_start",
            {
                "index": idx,
                "total": len(steps),
                "tool": st["tool"],
                "label": st["step_label"],
                "parallel": True,
                "round": 1,
            },
        )

    base_ctx: dict[str, Any] = {
        "goal": user_goal,
        "shared_context": slide_material,
        "artifacts": {},
    }
    batch_results = await asyncio.gather(
        *(
            _execute_step_isolated(
                index=idx,
                tool_name=st["tool"],
                step_label=st["step_label"],
                args=st["args"],
                base_ctx=base_ctx,
            )
            for idx, st in enumerate(steps, start=1)
        )
    )

    artifacts: dict[str, Any] = {}
    traces: list[dict[str, Any]] = []
    linked_items: list[dict[str, Any]] = []
    for idx, t_name, s_label, res, dur_ms in batch_results:
        if res.get("_artifact_updates"):
            artifacts.update(res["_artifact_updates"])
        if res.get("linked_item"):
            linked_items = _merge_linked_item(linked_items, res["linked_item"])
        trace_entry = {
            "index": idx,
            "tool": t_name,
            "label": s_label,
            "ok": bool(res.get("ok")),
            "summary": str(res.get("summary") or ""),
            "auto_repaired": bool(res.get("auto_repaired")),
            "round": 1,
            "parallel": True,
            "duration_ms": dur_ms,
        }
        traces.append(trace_entry)
        yield sse_event("step_done", trace_entry)

    final_clean = (
        f"已完成《{clean_title}》诊断干预闭环：围绕「{focus_join}」并发产出靶向巩固卷、"
        f"6 页错题讲评与变式突破课件及 7 日靶向复习日历（每日 {mins} 分钟），可直接在线作答、预览课件或查看每日待办。"
    )
    now_done = time.time()
    msg_id = new_id("amsg")
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE agent_threads
            SET status = 'completed', plan_json = ?, pending_goal = '', artifacts_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                json.dumps(steps, ensure_ascii=False),
                json.dumps(artifacts, ensure_ascii=False),
                now_done,
                tid,
            ),
        )
        conn.execute(
            """
            INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at)
            VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                msg_id,
                tid,
                final_clean,
                json.dumps(thoughts, ensure_ascii=False),
                json.dumps(steps, ensure_ascii=False),
                json.dumps(traces, ensure_ascii=False),
                json.dumps(linked_items, ensure_ascii=False),
                now_done,
            ),
        )

    duration_ms = int((time.time() - t0) * 1000)
    log_telemetry(
        "agent",
        "diagnostic_closed_loop",
        duration_ms=duration_ms,
        verified_ok=all(t["ok"] for t in traces),
        meta={"topics": chosen_topics[:4], "steps": len(traces)},
    )
    updated_thread = get_agent_thread(tid)
    yield sse_event(
        "result",
        {
            "ok": True,
            "thread": updated_thread,
            "summary": final_clean,
            "traces": traces,
            "tool_traces": traces,
            "linked_items": linked_items,
            "message": {
                "id": msg_id,
                "role": "assistant",
                "content": final_clean,
                "thoughts": thoughts,
                "plan": steps,
                "tool_traces": traces,
                "linked_items": linked_items,
                "needs_confirmation": False,
                "created_at": now_done,
            },
            "duration_ms": duration_ms,
        },
    )
