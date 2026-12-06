"""Subscription plans, credit wallet, daily check-in, and per-action credit ledger."""

from __future__ import annotations

import datetime
import time
from typing import Any

from core.database import get_conn, new_id

SUBSCRIPTION_PLANS: tuple[dict[str, Any], ...] = (
    {
        "id": "free",
        "name": "免费体验版",
        "price_label": "¥0 / 永久",
        "grant_credits": 0,
        "unlimited_omniedu": False,
        "badge": "基础体验",
        "features": [
            "注册赠 360 算力积分，每日签到再领 +30 积分",
            "畅享课程集市、重点速查表与 SymPy 算式验算",
            "按次体验 OmniEdu 启发答疑与 DeepSeek 课程生成",
        ],
    },
    {
        "id": "pro_monthly",
        "name": "知学研习月卡",
        "price_label": "¥19 / 月",
        "grant_credits": 1500,
        "unlimited_omniedu": True,
        "badge": "学生与自学首选",
        "features": [
            "立得 1,500 深度算力积分",
            "OmniEdu 启发答疑、反剧透追问、草稿抓错免积分无限畅享",
            "优先调度 DeepSeek 精编课程、靶向组卷与 7 日复习计划",
        ],
    },
    {
        "id": "teacher_term",
        "name": "教研尊享学期卡",
        "price_label": "¥69 / 学期",
        "grant_credits": 6000,
        "unlimited_omniedu": True,
        "badge": "师范与教师专享",
        "features": [
            "立得 6,000 深度算力积分（整学期无忧备课）",
            "OmniEdu 全场景导学 + 班级成绩脱敏分析免积分畅享",
            "无限导出原生可编辑 PPTX 课件、Word 教案与 AB 测验卷",
        ],
    },
)

CREDIT_PACKS: tuple[dict[str, Any], ...] = (
    {"id": "pack_300", "name": "轻量算力加油包", "credits": 300, "price_label": "¥6"},
    {"id": "pack_1000", "name": "深度备课算力包", "credits": 1000, "price_label": "¥15"},
)

CREDIT_COST_RULES: dict[str, dict[str, Any]] = {
    "whiteboard_chat": {"cost": 1, "engine": "OmniEdu-Pro", "label": "白板课堂互动追问", "free_on_pro": True},
    "tutor_solve": {"cost": 2, "engine": "OmniEdu-Pro", "label": "分步启发答疑与草稿诊断", "free_on_pro": True},
    "agent_assist": {"cost": 6, "engine": "OmniEdu × DeepSeek", "label": "ReAct 多步协同任务", "free_on_pro": False},
    "diagnostic_loop": {"cost": 10, "engine": "OmniEdu × DeepSeek", "label": "考后一键三联全闭环", "free_on_pro": False},
    "craft_course": {"cost": 12, "engine": "DeepSeek", "label": "打造多单元专属白板课程", "free_on_pro": False},
}

DAILY_CHECKIN_REWARD = 30
INITIAL_FREE_CREDITS = 360


def ensure_billing_tables() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_wallet (
                user_id TEXT PRIMARY KEY,
                plan_id TEXT NOT NULL DEFAULT 'free',
                balance INTEGER NOT NULL DEFAULT 360,
                total_earned INTEGER NOT NULL DEFAULT 360,
                total_spent INTEGER NOT NULL DEFAULT 0,
                last_checkin_date TEXT NOT NULL DEFAULT '',
                updated_at REAL NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS credit_ledger (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                delta INTEGER NOT NULL,
                balance_after INTEGER NOT NULL,
                action_type TEXT NOT NULL,
                reason TEXT NOT NULL,
                engine_tag TEXT NOT NULL DEFAULT '',
                created_at REAL NOT NULL
            )
            """
        )
        row = conn.execute("SELECT * FROM user_wallet WHERE user_id = 'default'").fetchone()
        if not row:
            now = time.time()
            conn.execute(
                """
                INSERT INTO user_wallet (user_id, plan_id, balance, total_earned, total_spent, last_checkin_date, updated_at)
                VALUES ('default', 'free', ?, ?, 0, '', ?)
                """,
                (INITIAL_FREE_CREDITS, INITIAL_FREE_CREDITS, now),
            )
            conn.execute(
                """
                INSERT INTO credit_ledger (id, user_id, delta, balance_after, action_type, reason, engine_tag, created_at)
                VALUES (?, 'default', ?, ?, 'grant', '新用户注册体验算力礼包', '系统赠送', ?)
                """,
                (new_id("crd"), INITIAL_FREE_CREDITS, INITIAL_FREE_CREDITS, now),
            )


def _plan_by_id(plan_id: str) -> dict[str, Any]:
    for p in SUBSCRIPTION_PLANS:
        if p["id"] == plan_id:
            return p
    return SUBSCRIPTION_PLANS[0]


def get_billing_summary(include_ledger: bool = True) -> dict[str, Any]:
    ensure_billing_tables()
    today_str = datetime.date.today().isoformat()
    with get_conn() as conn:
        w = conn.execute("SELECT * FROM user_wallet WHERE user_id = 'default'").fetchone()
        ledger_rows = (
            conn.execute(
                "SELECT * FROM credit_ledger WHERE user_id = 'default' ORDER BY created_at DESC LIMIT 15"
            ).fetchall()
            if include_ledger
            else []
        )

    plan_spec = _plan_by_id(str(w["plan_id"] or "free"))
    return {
        "plan_id": plan_spec["id"],
        "plan_name": plan_spec["name"],
        "plan_badge": plan_spec["badge"],
        "unlimited_omniedu": bool(plan_spec["unlimited_omniedu"]),
        "balance": int(w["balance"]),
        "total_earned": int(w["total_earned"]),
        "total_spent": int(w["total_spent"]),
        "checked_in_today": str(w["last_checkin_date"] or "") == today_str,
        "daily_checkin_reward": DAILY_CHECKIN_REWARD,
        "dual_engine": {
            "tutor_engine": "OmniEdu-Pro (北大 K-12 启发导学与错因诊断专模)",
            "planner_engine": "DeepSeek (云端统一托管深度推理与多步编排引擎)",
            "managed": True,
        },
        "plans": list(SUBSCRIPTION_PLANS),
        "packs": list(CREDIT_PACKS),
        "cost_rules": [
            {"key": k, **v} for k, v in CREDIT_COST_RULES.items()
        ],
        "ledger": [dict(r) for r in ledger_rows],
    }


def claim_daily_checkin() -> dict[str, Any]:
    ensure_billing_tables()
    today_str = datetime.date.today().isoformat()
    now = time.time()
    with get_conn() as conn:
        w = conn.execute("SELECT * FROM user_wallet WHERE user_id = 'default'").fetchone()
        if str(w["last_checkin_date"] or "") == today_str:
            return {"ok": True, "already_checked_in": True, "added": 0, "billing": get_billing_summary()}
        new_bal = int(w["balance"]) + DAILY_CHECKIN_REWARD
        new_earned = int(w["total_earned"]) + DAILY_CHECKIN_REWARD
        conn.execute(
            """
            UPDATE user_wallet
            SET balance = ?, total_earned = ?, last_checkin_date = ?, updated_at = ?
            WHERE user_id = 'default'
            """,
            (new_bal, new_earned, today_str, now),
        )
        conn.execute(
            """
            INSERT INTO credit_ledger (id, user_id, delta, balance_after, action_type, reason, engine_tag, created_at)
            VALUES (?, 'default', ?, ?, 'checkin', ?, '每日签到', ?)
            """,
            (new_id("crd"), DAILY_CHECKIN_REWARD, new_bal, f"每日研习签到奖励 ({today_str})", now),
        )
    return {"ok": True, "already_checked_in": False, "added": DAILY_CHECKIN_REWARD, "billing": get_billing_summary()}


def subscribe_or_topup(item_id: str) -> dict[str, Any]:
    ensure_billing_tables()
    clean_id = (item_id or "").strip()
    now = time.time()

    pack = next((pk for pk in CREDIT_PACKS if pk["id"] == clean_id), None)
    if pack:
        add_amt = int(pack["credits"])
        with get_conn() as conn:
            w = conn.execute("SELECT * FROM user_wallet WHERE user_id = 'default'").fetchone()
            new_bal = int(w["balance"]) + add_amt
            new_earned = int(w["total_earned"]) + add_amt
            conn.execute(
                "UPDATE user_wallet SET balance = ?, total_earned = ?, updated_at = ? WHERE user_id = 'default'",
                (new_bal, new_earned, now),
            )
            conn.execute(
                """
                INSERT INTO credit_ledger (id, user_id, delta, balance_after, action_type, reason, engine_tag, created_at)
                VALUES (?, 'default', ?, ?, 'topup', ?, '算力加油包', ?)
                """,
                (new_id("crd"), add_amt, new_bal, f"兑换「{pack['name']}」+{add_amt} 积分", now),
            )
        return {"ok": True, "added": add_amt, "message": f"已到账 +{add_amt} 算力积分", "billing": get_billing_summary()}

    plan = next((p for p in SUBSCRIPTION_PLANS if p["id"] == clean_id), None)
    if not plan:
        raise ValueError(f"未知的订阅套餐或积分包：{clean_id}")

    grant = int(plan["grant_credits"])
    with get_conn() as conn:
        w = conn.execute("SELECT * FROM user_wallet WHERE user_id = 'default'").fetchone()
        new_bal = int(w["balance"]) + grant
        new_earned = int(w["total_earned"]) + grant
        conn.execute(
            "UPDATE user_wallet SET plan_id = ?, balance = ?, total_earned = ?, updated_at = ? WHERE user_id = 'default'",
            (plan["id"], new_bal, new_earned, now),
        )
        conn.execute(
            """
            INSERT INTO credit_ledger (id, user_id, delta, balance_after, action_type, reason, engine_tag, created_at)
            VALUES (?, 'default', ?, ?, 'subscribe', ?, '会员订阅', ?)
            """,
            (
                new_id("crd"),
                grant,
                new_bal,
                f"切换至「{plan['name']}」" + (f"（获赠 +{grant} 积分）" if grant > 0 else ""),
                now,
            ),
        )
    return {
        "ok": True,
        "added": grant,
        "message": f"已开通「{plan['name']}」" + (f"，到账 +{grant} 算力积分" if grant > 0 else ""),
        "billing": get_billing_summary(),
    }


def consume_action_credits(action_key: str, custom_reason: str = "") -> dict[str, Any]:
    """Deduct credits for an AI operation (or 0 if covered by active subscription)."""
    ensure_billing_tables()
    rule = CREDIT_COST_RULES.get(action_key, {"cost": 2, "engine": "OmniEdu × DeepSeek", "label": "智能辅助", "free_on_pro": False})
    now = time.time()
    with get_conn() as conn:
        w = conn.execute("SELECT * FROM user_wallet WHERE user_id = 'default'").fetchone()
        plan = _plan_by_id(str(w["plan_id"] or "free"))
        cost = 0 if (rule.get("free_on_pro") and plan["unlimited_omniedu"]) else int(rule["cost"])
        cur_bal = int(w["balance"])
        if cost > 0 and cur_bal < cost:
            return {
                "ok": False,
                "insufficient": True,
                "required": cost,
                "balance": cur_bal,
                "message": f"当前算力积分不足（剩余 {cur_bal}，本次需 {cost} 积分），请点击右上角「订阅与积分」签到领取或升级套餐。",
            }
        new_bal = cur_bal - cost
        new_spent = int(w["total_spent"]) + cost
        if cost > 0:
            conn.execute(
                "UPDATE user_wallet SET balance = ?, total_spent = ?, updated_at = ? WHERE user_id = 'default'",
                (new_bal, new_spent, now),
            )
        reason_str = custom_reason.strip() or str(rule["label"])
        if cost == 0:
            reason_str = f"{reason_str}（会员免积分畅享）"
        conn.execute(
            """
            INSERT INTO credit_ledger (id, user_id, delta, balance_after, action_type, reason, engine_tag, created_at)
            VALUES (?, 'default', ?, ?, 'consume', ?, ?, ?)
            """,
            (new_id("crd"), -cost, new_bal, reason_str[:80], str(rule["engine"]), now),
        )
    return {"ok": True, "cost": cost, "balance": new_bal}
