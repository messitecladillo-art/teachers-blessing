# 阶段十四：真实本地 HTTP 压测

在项目根目录执行（使用安装了项目依赖的 Python 虚拟环境）：

```sh
python -m pip install -r backend/requirements.txt -r backend/benchmarks/requirements.txt
python backend/benchmarks/load_test.py --requests 600
```

默认在 127.0.0.1 的两个随机端口启动真实 Uvicorn：主应用及120ms延迟的 mock 上游。主应用沿用生产列表和符号核验路由，并通过压测专用路由调用真实确定性分析、PNG生成、写库和LLM网关。压测路由不会被生产 `main:app` 导入。不会调用真实云模型；离线分析路径不生成AI诊断或DOCX。

每档600请求，20/50/100阶梯并发，闭环调度：每个客户端完成一次请求后再发下一次。请求比例为读40%、符号30%（其中5%病态）、分析10%、写15%、LLM5%。三档后独立发起50并发LLM验证，上游实际观测峰值必须恰好12。脚本逐项对账PNG、分析报告、产物和遥测记录；HTTP成功还需通过符号状态等语义检查。

输出 `results/load_test_report.json`（逐请求指标及资源采样）、`results/LOAD_TEST_REPORT.md`、主服务及mock日志。可用 `--output /path/to/results` 保留不同轮次数据。单档请求数需至少100且为20的倍数。

脚本自动创建和清理临时SQLite数据库及导出目录，服务停机时清理常驻符号进程。生产配置新增 `EDUFORGE_STORAGE_DIR`，未设置时继续使用原有 `backend/storage`。符号池通过 `EDUFORGE_SYMBOLIC_WORKERS` 配置，默认4，在服务启动预热；LLM通过 `EDUFORGE_LLM_MAX_CONCURRENCY` 配置，默认12。两种容量均按Uvicorn进程计算。

连接已启动的隔离压测服务时：

```sh
python backend/benchmarks/load_test.py --base-url http://127.0.0.1:8765 \
  --upstream-url http://127.0.0.1:8766 --token YOUR_BENCH_TOKEN --requests 600
```

此模式要求目标为 `benchmarks.server:build_app --factory`，设置 `EDUFORGE_BENCHMARK=1`、`EDUFORGE_STORAGE_DIR`（系统临时目录内的独立目录）、`EDUFORGE_BENCH_TOKEN`、`EDUFORGE_BENCH_UPSTREAM=http://127.0.0.1:8766/v1`，并另启动 `benchmarks.server:upstream_app`。都只绑定127.0.0.1，使用1个Uvicorn worker。脚本拒绝没有隔离握手的普通生产应用；外部服务及其临时目录由启动者清理，脚本不会擅自删除。

CPU与RSS使用轻量psutil每50ms采样；报告区分主进程和进程树。100% CPU表示一个核心，进程树RSS求和会重复计入共享页。性能结论仅适用于本次数据规模和混合权重；真实上游模型、长期运行和多实例分布式限流仍需单独验证。
