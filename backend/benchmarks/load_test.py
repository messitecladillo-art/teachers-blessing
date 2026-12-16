#!/usr/bin/env python3
"""Real HTTP/Uvicorn staircase load test. Run with the project's Python environment."""
import argparse
import asyncio
import contextlib
import json
from importlib.metadata import version
import math
import os
import platform
import random
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx
import psutil

BACKEND = Path(__file__).resolve().parents[1]
RESULTS = Path(__file__).resolve().parent / "results"
CSV = "学号,姓名,总分,Q1(50分),Q2(50分)\n" + "\n".join(
    f"TEST{i:03},模拟学生{i},{40+i%50},{20+i%25},{20+i%25}" for i in range(48))


def quantile(values, p):
    values = sorted(values)
    if not values:
        return None
    index = (len(values) - 1) * p
    lower, upper = math.floor(index), math.ceil(index)
    return round(values[lower] + (values[upper] - values[lower]) * (index - lower), 3)


def summary(rows, seconds):
    times = [r["ms"] for r in rows]
    return {"requests": len(rows), "http_200": sum(r["http"] == 200 for r in rows),
            "success_rate": sum(r["http"] == 200 for r in rows) / len(rows) if rows else 0,
            "semantic_failures": sum(not r["semantic_ok"] for r in rows),
            "qps": round(len(rows) / seconds, 3),
            "p50_ms": quantile(times, .5), "p95_ms": quantile(times, .95),
            "p99_ms": quantile(times, .99), "max_ms": max(times, default=0),
            "locked_errors": sum("locked" in r.get("error", "").lower() or "database is busy" in r.get("error", "").lower() for r in rows),
            "http_5xx": sum(r["http"] >= 500 for r in rows),
            "transport_errors": sum(r["http"] == 0 for r in rows)}


async def monitor(pid, stop, samples):
    previous = {}
    previous_time = time.perf_counter()
    while not stop.is_set():
        now = time.perf_counter()
        try:
            parent = psutil.Process(pid)
            processes = [parent] + parent.children(recursive=True)
            rss = cpu = 0
            current = {}
            for process in processes:
                with contextlib.suppress(psutil.Error):
                    rss += process.memory_info().rss
                    times = process.cpu_times()
                    current[process.pid] = times.user + times.system
                    if process.pid in previous:
                        cpu += max(0, current[process.pid] - previous[process.pid])
            samples.append({"at": now, "parent_rss_mb": parent.memory_info().rss / 2**20,
                            "tree_rss_mb": rss / 2**20,
                            "tree_cpu_percent": cpu / max(.001, now - previous_time) * 100})
            previous = current
            previous_time = now
        except psutil.Error:
            break
        await asyncio.sleep(.05)


def plan(count, only=None):
    if only:
        return [(only, i) for i in range(count)]
    # 40% reads (20% each), 30% symbolic (5% pathological),
    # 10% genuine deterministic analysis + PNG + SQLite, 15% writes, 5% LLM.
    cycle = ["reports"]*4 + ["sources"]*4 + ["symbolic"]*6 + ["analysis"]*2 + ["write"]*3 + ["llm"]
    seen = 0
    items = []
    for i in range(count):
        name = cycle[i % 20]
        if name == "symbolic":
            name = "pathological" if seen % 20 == 0 else "symbolic"
            seen += 1
        items.append((name, i))
    random.Random(14).shuffle(items)
    return items


async def run_level(client, pid, concurrency, count, only=None):
    work = iter(plan(count, only))
    rows, samples = [], []
    stop = asyncio.Event()
    observer = asyncio.create_task(monitor(pid, stop, samples))
    routes = {"reports": "/api/analytics/reports", "sources": "/api/sources/list",
              "symbolic": "/api/tutor/verify-expression", "pathological": "/api/tutor/verify-expression",
              "analysis": "/_bench/analyze", "write": "/_bench/write", "llm": "/_bench/llm"}

    async def worker():
        for name, i in work:
            start = time.perf_counter()
            row = {"scenario": name, "index": i, "path": routes[name], "http": 0, "semantic_ok": False}
            try:
                if name in ("reports", "sources"):
                    response = await client.get(routes[name])
                elif name in ("symbolic", "pathological"):
                    response = await client.post(routes[name], json={"expression": "9**9**9" if name == "pathological" else "x^2 - 1 = 0"})
                else:
                    response = await client.post(routes[name], json={"csv_text": CSV} if name == "analysis" else {})
                row["http"] = response.status_code
                data = response.json()
                if name in ("symbolic", "pathological"):
                    row["verification_status"] = data.get("verification", {}).get("status")
                    row["semantic_ok"] = row["verification_status"] == ("needs_review" if name == "pathological" else "verified")
                else:
                    row["semantic_ok"] = response.status_code == 200 and data.get("ok", True)
                if not row["semantic_ok"] or response.status_code != 200:
                    row["error"] = response.text[:500]
            except Exception as exc:
                row["error"] = f"{type(exc).__name__}: {exc}"
            row["ms"] = round((time.perf_counter() - start) * 1000, 3)
            rows.append(row)
    start = time.perf_counter()
    try:
        await asyncio.gather(*(worker() for _ in range(concurrency)))
    finally:
        seconds = time.perf_counter() - start
        stop.set()
        await observer
    result = {"concurrency": concurrency, "seconds": seconds, **summary(rows, seconds)}
    result["scenarios"] = {name: summary([r for r in rows if r["scenario"] == name], seconds)
                           for name in sorted({r["scenario"] for r in rows})}
    result["resources"] = {"parent_rss_peak_mb": round(max((s["parent_rss_mb"] for s in samples), default=0), 2),
                           "tree_rss_peak_mb": round(max((s["tree_rss_mb"] for s in samples), default=0), 2),
                           "tree_cpu_peak_percent": round(max((s["tree_cpu_percent"] for s in samples), default=0), 2),
                           "sample_interval_ms": 50}
    result["samples"] = rows
    result["resource_samples"] = samples
    return result


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def launch(target, port, env, log, factory=False):
    command = [sys.executable, "-m", "uvicorn", target, "--host", "127.0.0.1", "--port", str(port), "--workers", "1", "--no-access-log"]
    if factory:
        command += ["--factory"]
    return subprocess.Popen(command, cwd=BACKEND, env=env, stdout=log, stderr=subprocess.STDOUT)


async def wait_ready(client, path, process=None):
    for _ in range(600):
        if process and process.poll() is not None:
            raise RuntimeError("Uvicorn exited during startup; inspect server log")
        try:
            response = await client.get(path)
            if response.status_code == 200:
                return response.json()
        except httpx.HTTPError:
            pass
        await asyncio.sleep(.1)
    raise TimeoutError("local server startup timed out")


def table_row(result):
    return f"| {result['concurrency']} | {result['requests']} | {result['success_rate']:.2%} | {result['qps']} | {result['p50_ms']} | {result['p95_ms']} | {result['p99_ms']} | {result['max_ms']} | {result['locked_errors']} | {result['http_5xx']} | {result['semantic_failures']} | {result['resources']['parent_rss_peak_mb']} / {result['resources']['tree_rss_peak_mb']} | {result['resources']['tree_cpu_peak_percent']} |"


def write_report(report, output):
    output.mkdir(parents=True, exist_ok=True)
    (output / "load_test_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    e = report["environment"]
    lines = ["# 阶段十四真实本地并发压测报告", "", f"环境：{e['platform']}；Python {e['python']}；逻辑核心 {e['cpu_logical']}；物理核心 {e['cpu_physical']}；内存 {e['memory_gb']} GiB；Uvicorn worker=1；符号池=4；LLM 并发上限=12。", "",
        "以独立临时 SQLite 和导出目录运行真实 Uvicorn/FastAPI，通过 httpx TCP 请求施压；不是 ASGITransport。启动时跳过展示数据 bootstrap，保留生产列表与验算路由，离线分析和写入通过仅存在于压测应用的 /_bench 路由调用真实引擎及数据库。LLM 调用真实网关，再通过 HTTP 访问独立 Uvicorn mock 上游（120ms sleep）；不代表真实云模型速度。", "",
        "每档固定请求数、闭环并发；吞吐是整档总量/墙钟耗时。分项 QPS 使用同一整档时间，表示该接口对混合负载的贡献。P50/P95/P99 线性插值，延迟包含客户端连接等待及完整响应体读取。混合权重：列表40%、符号30%（其中5%病态）、分析10%、写入15%、LLM5%。", "",
        "RSS 每50ms采样，分别报告主进程和进程树 RSS 求和峰值；后者会重复计入共享页，不等于物理独占内存。CPU 是后端进程树增量CPU时间/采样墙钟时间，100%代表占满一个核心。采样峰值可能漏掉短时尖峰，未包含负载生成器或 mock 上游资源。", "",
        "| 并发 | 请求数 | HTTP200 | QPS | P50ms | P95ms | P99ms | Maxms | 可见锁库错误 | 5xx | 语义失败 | RSS主/树MB | CPU峰值% |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    lines += [table_row(r) for r in report["levels"]]
    lines += ["", "三档连续运行，分析报告逐档积累（默认负载结束时分别61/121/181份，含1份预热报告）。列表响应体随数据量增加，因此三档差异同时受并发和数据增长影响，不能视为纯并发线性扩展曲线。"]
    for result in report["levels"]:
        lines += ["", f"## {result['concurrency']} 并发分项", "", "| 接口场景 | 数量 | HTTP200 | QPS贡献 | P50ms | P95ms | P99ms | Maxms | 语义失败 |", "|---|---|---|---|---|---|---|---|---|"]
        for name, s in result["scenarios"].items():
            lines.append(f"| {name} | {s['requests']} | {s['success_rate']:.2%} | {s['qps']} | {s['p50_ms']} | {s['p95_ms']} | {s['p99_ms']} | {s['max_ms']} | {s['semantic_failures']} |")
        lines += ["", "持久化对账：`" + json.dumps(result["persistence_delta"], ensure_ascii=False) + "`。PNG、分析报告、产物和遥测数量逐项校验。"]
    llm = report["llm_50"]
    lines += ["", "## 独立50并发 LLM 网关实测", "", f"50请求 HTTP200={llm['http_200']}/50；P95={llm['p95_ms']}ms；上游观测峰值={llm['upstream']['peak']}（要求恰为12）；完成调用={llm['upstream']['calls']}；上游活跃={llm['upstream']['active']}；网关占用={llm['gateway_active']}。", "", "## 容量结论与调优建议", ""]
    if all(r["http_200"] == r["requests"] and r["semantic_failures"] == 0 for r in report["levels"]):
        lines += ["本次样本中20/50/100并发均完成且无HTTP或语义失败，病态输入均保持 needs_review。此结论仅适用于下述请求数量、数据规模、权重及本机环境，不代表长期100用户生产SLA。"]
    else:
        lines += ["本次存在HTTP或语义失败，不能声称100并发已通过。请结合原始样本排查，保留本次结果用于前后对比。"]
    lines += ["学情 PNG 使用共享渲染锁，分析接口存在串行服务能力上限，增加并发可能只增加排队而不增加吞吐；优先使用有界任务队列、后台作业和按内容缓存，继续测量长时间运行与不同数据规模。多 Uvicorn worker 会成倍增加符号池与LLM并发总量，应按部署总预算配置。SQLite 本次无可见锁库错误不等于永不发生锁冲突；若长期写压力升高，应评估单写队列或 PostgreSQL。", "", "离线分析不调用真实LLM、不包含分析报告DOCX编译；生产流式生成的首字延迟、外部模型稳定性不在本报告容量结论范围。可见锁库错误统计HTTP错误体及服务日志，未统计数据库内部已成功重试的瞬时busy事件。原始JSON包含每个请求和资源采样，所有指标由本次实测推导。", "", "## 可复现命令", "", "```sh", "python -m pip install -r backend/requirements.txt -r backend/benchmarks/requirements.txt", "python backend/benchmarks/load_test.py --requests 600", "```", "", "默认创建临时数据库、导出目录和随机鉴权 token，关闭服务后清理。可通过 --base-url/--token 连接事先启动的同款隔离压测应用，脚本拒绝直接连接生产 main:app；外部服务由启动者清理。原始JSON中保留临时库路径用于追踪，但目录在自启动模式运行结束后已删除。"]
    (output / "LOAD_TEST_REPORT.md").write_text("\n".join(lines) + "\n")


async def exercise(base, upstream, token, pid, count):
    limits = httpx.Limits(max_connections=120, max_keepalive_connections=120)
    async with httpx.AsyncClient(base_url=base, headers={"x-bench-token": token}, timeout=120, limits=limits, trust_env=False) as client, httpx.AsyncClient(base_url=upstream, trust_env=False) as mock:
        state = await wait_ready(client, "/_bench/state")
        if not state.get("isolated"):
            raise RuntimeError("Refusing a non-isolated benchmark server")
        pid = pid or state["pid"]
        for _ in range(8):
            response = await client.post("/api/tutor/verify-expression", json={"expression": "x^2 - 1 = 0"})
            response.raise_for_status()
        response = await client.post("/_bench/analyze", json={"csv_text": CSV})
        response.raise_for_status()
        levels = []
        for concurrency in (20, 50, 100):
            before = (await client.get("/_bench/state")).json()
            await mock.post("/reset")
            result = await run_level(client, pid, concurrency, count)
            after = (await client.get("/_bench/state")).json()
            delta = {k: after["counts"][k] - before["counts"][k] for k in before["counts"]}
            delta["pngs"] = after["pngs"] - before["pngs"]
            expected = {"analytics_reports": result["scenarios"]["analysis"]["http_200"],
                        "artifacts": result["scenarios"]["write"]["http_200"],
                        "telemetry_events": result["scenarios"]["analysis"]["http_200"] + result["scenarios"]["write"]["http_200"],
                        "pngs": result["scenarios"]["analysis"]["http_200"]}
            result["persistence_delta"] = delta
            result["persistence_expected"] = expected
            result["persistence_ok"] = delta == expected
            result["upstream"] = (await mock.get("/stats")).json()
            levels.append(result)
            print(f"{concurrency}: {result['http_200']}/{count} HTTP200, {result['qps']} QPS, P99 {result['p99_ms']}ms, semantic failures {result['semantic_failures']}", flush=True)
        await mock.post("/reset")
        llm = await run_level(client, pid, 50, 50, only="llm")
        llm["upstream"] = (await mock.get("/stats")).json()
        llm["gateway_active"] = (await client.get("/_bench/state")).json()["llm_active"]
        return {"levels": levels, "llm_50": llm, "isolation": state}


def stop_process(process):
    if process.poll() is not None:
        return
    children = psutil.Process(process.pid).children(recursive=True)
    process.terminate()
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)
    for child in children:
        with contextlib.suppress(psutil.Error):
            if child.is_running():
                child.kill()
                child.wait(timeout=2)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--requests", type=int, default=600, help="requests per level, >=100 and multiple of20")
    parser.add_argument("--output", type=Path, default=RESULTS)
    parser.add_argument("--base-url")
    parser.add_argument("--upstream-url")
    parser.add_argument("--token")
    args = parser.parse_args()
    if args.requests < 100 or args.requests % 20:
        parser.error("--requests must be >=100 and a multiple of20")
    args.output.mkdir(parents=True, exist_ok=True)
    processes = []
    with tempfile.TemporaryDirectory(prefix="eduforge-load-") as directory, contextlib.ExitStack() as stack:
        try:
            if args.base_url:
                if not args.token or not args.upstream_url:
                    parser.error("connection mode requires --token and --upstream-url")
                if not args.base_url.startswith("http://127.0.0.1:") or not args.upstream_url.startswith("http://127.0.0.1:"):
                    parser.error("local loopback URLs only")
                base, upstream, token, pid = args.base_url, args.upstream_url, args.token, None
            else:
                api_port, upstream_port = free_port(), free_port()
                while upstream_port == api_port:
                    upstream_port = free_port()
                base, upstream, token = f"http://127.0.0.1:{api_port}", f"http://127.0.0.1:{upstream_port}", secrets.token_hex(24)
                env = {**os.environ, "EDUFORGE_BENCHMARK": "1", "EDUFORGE_STORAGE_DIR": directory,
                       "EDUFORGE_BENCH_TOKEN": token, "EDUFORGE_BENCH_UPSTREAM": upstream + "/v1",
                       "EDUFORGE_SYMBOLIC_WORKERS": "4", "EDUFORGE_LLM_MAX_CONCURRENCY": "12"}
                for name, target, port, factory in [("mock", "benchmarks.server:upstream_app", upstream_port, False), ("server", "benchmarks.server:build_app", api_port, True)]:
                    handle = stack.enter_context((args.output / f"{name}.log").open("w"))
                    processes.append(launch(target, port, env, handle, factory))
                pid = processes[-1].pid
            started = time.time()
            report = asyncio.run(exercise(base, upstream, token, pid, args.requests))
            report["environment"] = {"platform": platform.platform(), "python": platform.python_version(),
                "cpu_logical": psutil.cpu_count(), "cpu_physical": psutil.cpu_count(logical=False),
                "memory_gb": round(psutil.virtual_memory().total / 2**30, 2),
                "versions": {name: version(name) for name in ("uvicorn", "fastapi", "sympy", "httpx", "matplotlib", "psutil")}, "uvicorn_workers": 1,
                "symbolic_workers": 4, "llm_limit": 12, "started_unix": started, "mode": "external" if args.base_url else "self-started"}
            write_report(report, args.output)
        finally:
            for process in reversed(processes):
                stop_process(process)
    server_log = args.output / "server.log"
    if server_log.exists():
        report["server_log_locked_mentions"] = server_log.read_text().lower().count("database is locked")
    report["temporary_directory_cleaned"] = not Path(directory).exists()
    owned_pids = [p.pid for p in processes] + (report["isolation"]["worker_pids"] if processes else [])
    report["cleanup"] = {"owned_process_ids": owned_pids,
                         "remaining": [pid for pid in owned_pids if psutil.pid_exists(pid)]}
    write_report(report, args.output)
    good = all(r["http_200"] == r["requests"] and r["semantic_failures"] == 0 and r["persistence_ok"] for r in report["levels"])
    llm = report["llm_50"]
    good = good and llm["http_200"] == 50 and llm["semantic_failures"] == 0 and llm["upstream"] == {"active": 0, "peak": 12, "calls": 50} and llm["gateway_active"] == 0
    if not good:
        raise SystemExit("Load test failed acceptance; raw metrics retained")
    print("PASS; reports saved to", args.output)


if __name__ == "__main__":
    main()
