"""System status, model settings (secret-safe), telemetry summary, and privacy purge."""

from __future__ import annotations

import shutil
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from core.bootstrap import SHOWCASE_VERSION, ensure_showcase_data
from core.config import EXPORTS_DIR, PPT_PROJECTS_DIR, UPLOADS_DIR, runtime_llm_config
from core.database import get_telemetry_summary, purge_all_tables
from engines.credits_engine import (
    claim_daily_checkin,
    get_billing_summary,
    subscribe_or_topup,
)
from engines.semantic_bank import (
    EDUFORGE_NEURAL_PRESETS,
    OMNIEDU_PEDAGOGICAL_TASKS,
    normalize_omniedu_model_name,
)

router = APIRouter(prefix="/api/system", tags=["system"])


class SubscribeReq(BaseModel):
    item_id: str


class LLMConfigPatch(BaseModel):
    protocol: str | None = None
    base_url: str | None = None
    api_key: str | None = None
    clear_api_key: bool = False
    model: str | None = None
    max_tokens: int | None = None
    disable_thinking: bool | None = None
    tutor_routing_enabled: bool | None = None
    tutor_base_url: str | None = None
    tutor_model: str | None = None
    tutor_api_key: str | None = None


@router.get("/status")
async def system_status() -> dict[str, Any]:
    billing = get_billing_summary(include_ledger=False)
    llm_info = {**runtime_llm_config.public_summary(), "billing": billing}
    return {
        "ok": True,
        "app_name": "教学与学习工作台",
        "version": SHOWCASE_VERSION,
        "llm": llm_info,
        "billing": billing,
        "pedagogical_tasks": list(OMNIEDU_PEDAGOGICAL_TASKS.values()),
        "telemetry": get_telemetry_summary(),
    }


@router.get("/billing")
async def get_billing_endpoint() -> dict[str, Any]:
    return {"ok": True, "billing": get_billing_summary(include_ledger=True)}


@router.post("/billing/checkin")
async def billing_daily_checkin_endpoint() -> dict[str, Any]:
    return claim_daily_checkin()


@router.post("/billing/subscribe")
async def billing_subscribe_endpoint(req: SubscribeReq) -> dict[str, Any]:
    try:
        return subscribe_or_topup(req.item_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/config")
async def update_llm_config(patch: LLMConfigPatch) -> dict[str, Any]:
    if patch.protocol in ("anthropic", "openai"):
        runtime_llm_config.protocol = patch.protocol
    if patch.base_url is not None and patch.base_url.strip():
        runtime_llm_config.base_url = patch.base_url.strip()
    if patch.clear_api_key:
        runtime_llm_config.api_key = ""
    elif patch.api_key is not None and patch.api_key.strip():
        runtime_llm_config.api_key = patch.api_key.strip()
    if patch.model is not None and patch.model.strip():
        runtime_llm_config.model = normalize_omniedu_model_name(patch.model.strip())
    if patch.max_tokens is not None and 1000 <= patch.max_tokens <= 32768:
        runtime_llm_config.max_tokens = patch.max_tokens
    if patch.disable_thinking is not None:
        runtime_llm_config.disable_thinking = bool(patch.disable_thinking)
    if patch.tutor_routing_enabled is not None:
        runtime_llm_config.tutor_routing_enabled = bool(patch.tutor_routing_enabled)
    if patch.tutor_base_url is not None and patch.tutor_base_url.strip():
        runtime_llm_config.tutor_base_url = patch.tutor_base_url.strip()
    if patch.tutor_model is not None and patch.tutor_model.strip():
        runtime_llm_config.tutor_model = normalize_omniedu_model_name(patch.tutor_model.strip())
    if patch.tutor_api_key is not None and patch.tutor_api_key.strip():
        runtime_llm_config.tutor_api_key = patch.tutor_api_key.strip()
    return {"ok": True, "llm": runtime_llm_config.public_summary()}


@router.get("/telemetry")
async def telemetry_summary() -> dict[str, Any]:
    return {
        "ok": True,
        "telemetry": get_telemetry_summary(),
        "survey_benchmarks": {
            "sample_n": 52,
            "normal_students_pct": 51.92,
            "college_students_pct": 86.54,
            "dual_role_overlap_in_normal": "17/27 涉教 · 19/27 涉学 · 9人双向重叠",
            "top_concerns": [
                {"label": "内容不准确担忧", "pct": 78.85, "countermeasure": "公式自动验算 + 推理依据说明 + 复核提示"},
                {"label": "过度依赖/削弱思考", "pct": 48.08, "countermeasure": "默认分步启发提示，先思考再看解析"},
                {"label": "收费过高顾虑", "pct": 38.46, "countermeasure": "基础功能免费 + 低门槛月费分级"},
                {"label": "隐私与数据安全", "pct": 34.62, "countermeasure": "本地姓名学号自动脱敏 + 一键清空记录"},
            ],
            "teaching_high_demand": [
                {"label": "按知识点出题/组卷", "rate": 90.0, "mean": 4.43},
                {"label": "生成教案/教学设计", "rate": 90.0, "mean": 4.27},
                {"label": "生成学情分析报告", "rate": 90.0, "mean": 4.30},
                {"label": "生成并美化演示课件", "rate": 80.0, "mean": 4.30, "very_needed": 16},
            ],
            "learning_high_demand": [
                {"label": "难题讲解与实时答疑", "rate": 84.78, "mean": 4.28},
                {"label": "知识点串讲/预习复习", "rate": 80.43, "mean": 4.20},
                {"label": "错题整理与同类题练习", "rate": 73.91, "mean": 4.07},
                {"label": "个性化学习/复习计划", "rate": 71.74, "mean": 4.00},
            ],
        },
    }


@router.post("/privacy/purge")
async def purge_privacy_data(restore_showcase: bool = False) -> dict[str, Any]:
    """One-click irreversible wipe of all user records, uploaded files, and generated exports."""
    deleted_counts = purge_all_tables()
    removed_files = 0
    for directory in (UPLOADS_DIR, PPT_PROJECTS_DIR, EXPORTS_DIR):
        for item in directory.iterdir():
            try:
                if item.is_dir():
                    shutil.rmtree(item)
                else:
                    item.unlink()
                removed_files += 1
            except Exception:
                pass
    if restore_showcase:
        ensure_showcase_data()
    return {
        "ok": True,
        "deleted_tables": deleted_counts,
        "removed_files": removed_files,
        "restored_showcase": restore_showcase,
    }


@router.get("/benchmarks")
def benchmark_summary_endpoint() -> dict[str, Any]:
    """Read-only report projection; FastAPI dispatches sync routes to its pool."""
    from engines.benchmark_summary import aggregate_benchmarks
    try:
        return aggregate_benchmarks()
    except (OSError, ValueError, TypeError, KeyError):
        raise HTTPException(status_code=503, detail="评测报告暂不可用，请使用已标注来源的静态快照") from None
