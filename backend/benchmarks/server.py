"""Benchmark-only routes around the real application and a local mock upstream.

Only start with EDUFORGE_BENCHMARK=1, a temporary storage root and a random token.
The production main:app does not import this module or expose these routes.
"""
import asyncio
import json
import os
import tempfile
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel

upstream_app = FastAPI()
_upstream = {"active": 0, "peak": 0, "calls": 0}


@upstream_app.post("/v1/chat/completions")
async def complete():
    _upstream["active"] += 1
    _upstream["peak"] = max(_upstream["peak"], _upstream["active"])
    _upstream["calls"] += 1
    try:
        await asyncio.sleep(.120)
        return {"choices": [{"message": {"content": "mock teaching response"}}]}
    finally:
        _upstream["active"] -= 1


@upstream_app.get("/stats")
async def upstream_stats():
    return dict(_upstream)


@upstream_app.post("/reset")
async def reset_upstream():
    if _upstream["active"]:
        raise HTTPException(409, "requests still active")
    _upstream.update(active=0, peak=0, calls=0)
    return dict(_upstream)


def build_app():
    from core.config import STORAGE_DIR, EXPORTS_DIR, DB_PATH, RuntimeLLMConfig
    if (os.getenv("EDUFORGE_BENCHMARK") != "1"
            or not STORAGE_DIR.is_relative_to(Path(tempfile.gettempdir()).resolve())
            or not os.getenv("EDUFORGE_BENCH_TOKEN")):
        raise RuntimeError("Benchmark requires explicit opt-in and temporary isolated storage")
    from core import database, llm_gateway
    from core.symbolic_limits import warm_pool, shutdown_pool, worker_pids
    from engines.analytics_engine import desensitize_csv_text, compute_analytics_async
    from main import app

    @asynccontextmanager
    async def lifespan(app):
        await asyncio.to_thread(database.init_db)
        await asyncio.to_thread(warm_pool)
        (EXPORTS_DIR / "benchmark.txt").write_text("synthetic load-test data")
        try:
            yield
        finally:
            await asyncio.to_thread(shutdown_pool)

    # Skip only the showcase/demo bootstrap in this isolated test application.
    app.router.lifespan_context = lifespan

    @app.middleware("http")
    async def authorize(request: Request, call_next):
        if request.headers.get("x-bench-token") != os.environ["EDUFORGE_BENCH_TOKEN"]:
            from fastapi.responses import JSONResponse
            return JSONResponse({"detail": "benchmark token required"}, status_code=403)
        return await call_next(request)

    class Scores(BaseModel):
        csv_text: str

    @database.db_write_retry
    def save_report(report_id, stats):
        now = time.time()
        with database.get_conn() as c:
            c.execute("""INSERT INTO analytics_reports
                (id,title,dataset_name,stats_json,ai_narrative_json,desensitize_summary_json,
                 teacher_reviewed,teacher_note,created_at,updated_at)
                VALUES(?,?,?,?,'{}','{}',0,'',?,?)""",
                (report_id, "synthetic benchmark", "synthetic", json.dumps(stats), now, now))

    def artifact(artifact_id=None):
        path = EXPORTS_DIR / "benchmark.txt"
        return database.upsert_artifact(artifact_id, title="benchmark", category="md", module="bench14",
            filename=path.name, file_path=str(path), mime_type="text/plain", size_bytes=path.stat().st_size,
            verified_status="needs_review")

    @app.post("/_bench/analyze")
    async def analyze(req: Scores):
        report_id = database.new_id("bench")
        desensitized = await asyncio.to_thread(desensitize_csv_text, req.csv_text)
        stats = await compute_analytics_async(desensitized, report_id)
        await asyncio.to_thread(save_report, report_id, stats)
        await asyncio.to_thread(database.log_telemetry, "bench14", "analyze")
        # The real deterministic engine writes a PNG. Count it in the handshake.
        return {"ok": True, "report_id": report_id, "students": stats["student_count"]}

    @app.post("/_bench/write")
    def write():
        item = artifact()
        database.log_telemetry("bench14", "write")
        return {"ok": True, "id": item["id"]}

    @app.post("/_bench/llm")
    async def llm():
        config = RuntimeLLMConfig(protocol="openai", base_url=os.environ["EDUFORGE_BENCH_UPSTREAM"],
            model="benchmark-mock", api_key="local-mock-only", tutor_routing_enabled=False)
        text, _ = await llm_gateway.call_llm(system_prompt="local load test", user_prompt="hello",
            config=config, timeout_sec=30)
        return {"ok": text == "mock teaching response"}

    @app.get("/_bench/state")
    def state():
        with database.get_conn() as c:
            counts = {table: c.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                      for table in ("analytics_reports", "artifacts", "telemetry_events")}
        return {"isolated": True, "database": str(DB_PATH), "pid": os.getpid(),
                "worker_pids": worker_pids(), "llm_active": llm_gateway._active_calls,
                "llm_limit": llm_gateway.llm_concurrency_limit(),
                "pngs": len(list(EXPORTS_DIR.glob("*.png"))), "counts": counts}
    return app
