"""Offline concurrency and fail-closed resilience checks."""
import asyncio
import multiprocessing
import sqlite3
import sys
import time
import warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import httpx
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from core import database, llm_gateway
from core.symbolic_limits import run_isolated
from engines import analytics_engine
from engines.math_verifier import verify_freeform_expression, run_symbolic_checks
from main import app

@pytest.fixture
def isolated(monkeypatch, tmp_path):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "resilience.sqlite")
    monkeypatch.setattr(analytics_engine, "EXPORTS_DIR", tmp_path)
    database.init_db()
    return tmp_path

def test_sqlite_30_mixed_writers(isolated):
    def write(i):
        database.log_telemetry("test13", str(i))
        return database.upsert_artifact("stress_"+str(i), title=str(i), category="md", module="test13",
            filename=str(i)+".md", file_path=str(isolated / str(i)), mime_type="text/markdown", size_bytes=0)
    start=time.monotonic()
    with ThreadPoolExecutor(max_workers=30) as pool:
        result=list(pool.map(write, range(30)))
    with database.get_conn() as c:
        assert c.execute("SELECT count(*) FROM artifacts").fetchone()[0]==30
        assert c.execute("SELECT count(*) FROM telemetry_events").fetchone()[0]==30
        assert c.execute("PRAGMA journal_mode").fetchone()[0]=="wal"
        assert c.execute("PRAGMA busy_timeout").fetchone()[0]==10000
        assert c.execute("PRAGMA synchronous").fetchone()[0]==1
    assert len(result)==30
    print("30 mixed writers seconds",round(time.monotonic()-start,3))

def test_retry_rolls_back_whole_transaction(isolated):
    attempts=0
    def write():
        nonlocal attempts
        attempts+=1
        with database.get_conn() as c:
            c.execute("INSERT INTO telemetry_events(module,action,duration_ms,verified_ok,human_edited,meta_json,created_at) VALUES('retry','x',0,0,0,'{}',0)")
            if attempts<4:
                raise sqlite3.OperationalError("database is locked")
    database.run_with_db_retry(write)
    with database.get_conn() as c:
        assert c.execute("SELECT count(*) FROM telemetry_events").fetchone()[0]==1
    assert attempts==4
    with pytest.raises(sqlite3.OperationalError,match="no such table"):
        database.run_with_db_retry(lambda: (_ for _ in ()).throw(sqlite3.OperationalError("no such table")))

def test_16_parallel_pngs(isolated):
    data=analytics_engine.desensitize_csv_text(analytics_engine.SAMPLE_CSV_CONTENT)
    start=time.monotonic()
    with warnings.catch_warnings(record=True) as emitted:
        warnings.simplefilter("always")
        with ThreadPoolExecutor(max_workers=16) as pool:
            list(pool.map(lambda i: analytics_engine.compute_deterministic_analytics(data,"stress_"+str(i)), range(16)))
    files=list(isolated.glob("*.png"))
    assert len(files)==16
    for f in files:
        with Image.open(f) as img:
            img.verify()
        assert f.stat().st_size>1000
    assert not [w for w in emitted if "Glyph" in str(w.message) and "missing" in str(w.message)]
    print("16 PNG jobs seconds",round(time.monotonic()-start,3))

@pytest.mark.parametrize("text",["9**9**9","2**9999999","x"*2000,"9**(9**9)","2**(-9999999)","Pow(9,Pow(9,9))"])
def test_pathological_inputs_fast(text):
    start=time.monotonic()
    result=verify_freeform_expression(text)
    assert result["status"]==result["verification_tier"]=="needs_review"
    assert time.monotonic()-start<1

def test_worker_timeout_kills_process():
    from core.symbolic_limits import warm_pool
    warm_pool()
    before={p.pid for p in multiprocessing.active_children()}
    start=time.monotonic()
    with pytest.raises(TimeoutError):
        run_isolated("time","sleep",(10,),.2)
    assert time.monotonic()-start<1
    assert not [p for p in multiprocessing.active_children() if p.pid not in before]

def test_batch_timeout_never_verified(monkeypatch):
    from core import symbolic_limits
    def timeout(*a,**k):raise TimeoutError("deadline")
    monkeypatch.setattr(symbolic_limits,"run_isolated",timeout)
    for result in [verify_freeform_expression("x^2"),run_symbolic_checks([{"type":"equality","lhs":"x","rhs":"x"}])]:
        assert result["status"]==result["verification_tier"]=="needs_review"
        assert result["passed"]==0

def test_30_concurrent_api_requests(isolated):
    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://test") as c:
            async def request(i):
                if i%3==0:return await c.get("/api/analytics/reports")
                if i%3==1:return await c.post("/api/tutor/verify-expression",json={"expression":"x^2-1=0"})
                return await c.get("/api/sources/list")
            tasks=[asyncio.create_task(request(i)) for i in range(30)]
            # A heartbeat must keep progressing while symbolic work runs.
            beats=0
            while not all(t.done() for t in tasks):
                await asyncio.sleep(.02)
                beats+=1
            responses=await asyncio.gather(*tasks)
            assert all(r.status_code==200 for r in responses)
            assert beats>2
            print("verification statuses",[r.json()["verification"]["status"] for i,r in enumerate(responses) if i%3==1])
    start=time.monotonic()
    asyncio.run(run())
    print("30 API requests seconds",round(time.monotonic()-start,3))

def test_gateway_cap_timeout_and_release(monkeypatch):
    monkeypatch.setenv("EDUFORGE_LLM_MAX_CONCURRENCY","3")
    async def run():
        active=peak=0
        async def mock(**kwargs):
            nonlocal active,peak
            active+=1;peak=max(peak,active)
            try:await asyncio.sleep(.03);return ("ok","")
            finally:active-=1
        monkeypatch.setattr(llm_gateway,"_call_llm_unlimited",mock)
        result=await asyncio.gather(*[llm_gateway.call_llm(timeout_sec=2) for _ in range(30)])
        assert len(result)==30 and peak==3 and active==0
        with pytest.raises(llm_gateway.LLMGatewayError,match="超时"):
            await llm_gateway.call_llm(timeout_sec=.001)
        assert llm_gateway._active_calls==0
        assert await llm_gateway.call_llm(timeout_sec=1)==("ok","")
    asyncio.run(run())

def test_stream_close_releases_gateway_slot(monkeypatch):
    async def mock(**kwargs):
        yield {"type":"text","text":"hello"}
        await asyncio.sleep(10)
    monkeypatch.setattr(llm_gateway,"_stream_llm_unlimited",mock)
    async def run():
        stream=llm_gateway.stream_llm(timeout_sec=1)
        await anext(stream)
        assert llm_gateway._active_calls==1
        await stream.aclose()
        assert llm_gateway._active_calls==0
    asyncio.run(run())


def test_docx_and_analytics_share_render_lock(isolated, monkeypatch):
    from engines import docx_compiler
    monkeypatch.setattr(docx_compiler, "EXPORTS_DIR", isolated)
    data = analytics_engine.desensitize_csv_text(analytics_engine.SAMPLE_CSV_CONTENT)

    def render(i):
        if i % 2:
            return docx_compiler._render_lesson_plot_png({"title": "导数 f(x)=x^2"}, str(i))
        analytics_engine.compute_deterministic_analytics(data, "mixed_" + str(i))
        return next(isolated.glob("*mixed_" + str(i) + "*.png"))

    with warnings.catch_warnings(record=True) as emitted:
        warnings.simplefilter("always")
        with ThreadPoolExecutor(max_workers=4) as pool:
            paths = list(pool.map(render, range(4)))
    assert all(paths)
    for path in paths:
        with Image.open(path) as img:
            img.verify()
    assert not [w for w in emitted if "Glyph" in str(w.message) and "missing" in str(w.message)]


def test_symbolic_label_metadata_is_not_expression():
    result = run_symbolic_checks([{
        "type": "derivative", "label": "Eq. 1: Check f(x).",
        "expr": "x^2", "expected": "2*x",
    }])
    assert result["status"] == "verified" and result["passed"] == 1


def test_nested_formulas_guarded_metadata_allowed():
    valid = run_symbolic_checks([{
        "type": "evaluate", "expr": "x^2", "subs": {"x": "2"},
        "expected": "4", "note": "No. 2. Check f(x).",
    }])
    assert valid["status"] == "verified"
    for field, value in [("subs", {"x": "9**9**9"}),
                         ("expected_roots", ["2**9999999"]),
                         ("expected_extrema", [{"x": "9**9**9", "kind": "No. 2"}])]:
        result = run_symbolic_checks([{"type": "evaluate", "expr": "x", field: value}])
        assert result["status"] == "needs_review"
    result = run_symbolic_checks([{"type": "evaluate", "expr": "1", "note": "a" * 2001}])
    assert result["status"] == "needs_review"


def test_50_valid_equations_reuse_warm_workers():
    from core.symbolic_limits import warm_pool, worker_pids
    warm_pool()
    # Prime the solver in each resident process before measuring hot throughput.
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda _: verify_freeform_expression("x^2 - 1 = 0"), range(4)))
    before = worker_pids()
    start = time.monotonic()
    with ThreadPoolExecutor(max_workers=50) as pool:
        results = list(pool.map(lambda _: verify_freeform_expression("x^2 - 1 = 0"), range(50)))
    assert len(results) == 50 and all(r["status"] == "verified" for r in results)
    assert worker_pids() == before
    print("50 hot valid equations seconds", round(time.monotonic() - start, 3))


def test_expansion_timeout_and_worker_replacement():
    from core.symbolic_limits import warm_pool, worker_pids
    warm_pool()
    before = set(worker_pids())
    start = time.monotonic()
    with pytest.raises(TimeoutError):
        run_isolated("sympy", "expand", ("(x+y+z+a+1)**14",), .03)
    assert time.monotonic() - start < 1
    retired = before - set(worker_pids())
    assert len(retired) == 1
    assert not [p for p in multiprocessing.active_children() if p.pid in retired]
    # Exercise every slot, including the one lazily rebuilt after the timeout.
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: verify_freeform_expression("x^2 - 1 = 0"), range(8)))
    assert all(r["status"] == "verified" for r in results)
    assert len(worker_pids()) == len(before)


def test_pool_shutdown_reaps_all_workers():
    from core.symbolic_limits import warm_pool, worker_pids, shutdown_pool
    warm_pool()
    before = set(worker_pids())
    shutdown_pool()
    assert not worker_pids()
    assert not [p for p in multiprocessing.active_children() if p.pid in before]


def test_worker_crash_reaped_and_replaced():
    from core.symbolic_limits import warm_pool, worker_pids
    warm_pool()
    before = set(worker_pids())
    with pytest.raises((EOFError, OSError)):
        run_isolated("os", "_exit", (7,), .5)
    retired = before - set(worker_pids())
    assert len(retired) == 1
    assert not [p for p in multiprocessing.active_children() if p.pid in retired]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: verify_freeform_expression("x^2 - 1 = 0"), range(8)))
    assert all(r["status"] == "verified" for r in results)
    assert len(worker_pids()) == len(before)


def test_pool_size_environment_and_cleanup(monkeypatch):
    from core.symbolic_limits import warm_pool, worker_pids, shutdown_pool
    shutdown_pool()
    monkeypatch.setenv("EDUFORGE_SYMBOLIC_WORKERS", "2")
    try:
        warm_pool()
        assert len(worker_pids()) == 2
    finally:
        shutdown_pool()
    assert not worker_pids()
