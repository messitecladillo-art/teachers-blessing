# 阶段十四验收记录

日期：2026-12-16（Asia/Shanghai）。基于阶段十三；只修改后端及压测材料，不推送GitHub、不发布Pages。

环境：macOS-27.0.1-arm64-arm-64bit；Python 3.12.14；逻辑核心 8；物理核心 8；内存 8.0 GiB；Uvicorn worker=1；符号池=4；LLM 并发上限=12。

以独立临时 SQLite 和导出目录运行真实 Uvicorn/FastAPI，通过 httpx TCP 请求施压；不是 ASGITransport。启动时跳过展示数据 bootstrap，保留生产列表与验算路由，离线分析和写入通过仅存在于压测应用的 /_bench 路由调用真实引擎及数据库。LLM 调用真实网关，再通过 HTTP 访问独立 Uvicorn mock 上游（120ms sleep）；不代表真实云模型速度。

每档固定请求数、闭环并发；吞吐是整档总量/墙钟耗时。分项 QPS 使用同一整档时间，表示该接口对混合负载的贡献。P50/P95/P99 线性插值，延迟包含客户端连接等待及完整响应体读取。混合权重：列表40%、符号30%（其中5%病态）、分析10%、写入15%、LLM5%。

RSS 每50ms采样，分别报告主进程和进程树 RSS 求和峰值；后者会重复计入共享页，不等于物理独占内存。CPU 是后端进程树增量CPU时间/采样墙钟时间，100%代表占满一个核心。采样峰值可能漏掉短时尖峰，未包含负载生成器或 mock 上游资源。

| 并发 | 请求数 | HTTP200 | QPS | P50ms | P95ms | P99ms | Maxms | 可见锁库错误 | 5xx | 语义失败 | RSS主/树MB | CPU峰值% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 20 | 600 | 100.00% | 100.335 | 8.764 | 1734.27 | 1992.908 | 2062.249 | 0 | 0 | 0 | 271.7 / 525.98 | 228.52 |
| 50 | 600 | 100.00% | 88.952 | 71.839 | 3117.829 | 3972.357 | 4409.508 | 0 | 0 | 0 | 308.3 / 562.58 | 274.29 |
| 100 | 600 | 100.00% | 73.892 | 489.316 | 3598.429 | 5111.035 | 6589.279 | 0 | 0 | 0 | 326.39 / 570.42 | 244.19 |

三档连续运行，分析报告逐档积累（默认负载结束时分别61/121/181份，含1份预热报告）。列表响应体随数据量增加，因此三档差异同时受并发和数据增长影响，不能视为纯并发线性扩展曲线。

## 20 并发分项

| 接口场景 | 数量 | HTTP200 | QPS贡献 | P50ms | P95ms | P99ms | Maxms | 语义失败 |
|---|---|---|---|---|---|---|---|---|
| analysis | 60 | 100.00% | 10.034 | 1743.086 | 2008.034 | 2052.076 | 2062.249 | 0 |
| llm | 30 | 100.00% | 5.017 | 140.822 | 177.769 | 194.54 | 194.853 | 0 |
| pathological | 9 | 100.00% | 1.505 | 3.075 | 14.013 | 18.968 | 20.207 | 0 |
| reports | 120 | 100.00% | 20.067 | 8.897 | 26.913 | 115.685 | 126.443 | 0 |
| sources | 120 | 100.00% | 20.067 | 5.406 | 59.974 | 119.667 | 130.67 | 0 |
| symbolic | 171 | 100.00% | 28.596 | 6.752 | 29.363 | 77.349 | 126.269 | 0 |
| write | 90 | 100.00% | 15.05 | 9.329 | 48.788 | 128.408 | 128.96 | 0 |

持久化对账：`{"analytics_reports": 60, "artifacts": 90, "telemetry_events": 150, "pngs": 60}`。PNG、分析报告、产物和遥测数量逐项校验。

## 50 并发分项

| 接口场景 | 数量 | HTTP200 | QPS贡献 | P50ms | P95ms | P99ms | Maxms | 语义失败 |
|---|---|---|---|---|---|---|---|---|
| analysis | 60 | 100.00% | 8.895 | 3127.026 | 4028.44 | 4228.003 | 4409.508 | 0 |
| llm | 30 | 100.00% | 4.448 | 220.088 | 512.764 | 538.403 | 547.836 | 0 |
| pathological | 9 | 100.00% | 1.334 | 35.181 | 95.823 | 96.294 | 96.412 | 0 |
| reports | 120 | 100.00% | 17.79 | 84.295 | 255.346 | 596.464 | 792.914 | 0 |
| sources | 120 | 100.00% | 17.79 | 49.276 | 346.951 | 689.766 | 755.797 | 0 |
| symbolic | 171 | 100.00% | 25.351 | 36.862 | 265.996 | 456.022 | 626.813 | 0 |
| write | 90 | 100.00% | 13.343 | 43.239 | 300.647 | 456.743 | 593.737 | 0 |

持久化对账：`{"analytics_reports": 60, "artifacts": 90, "telemetry_events": 150, "pngs": 60}`。PNG、分析报告、产物和遥测数量逐项校验。

## 100 并发分项

| 接口场景 | 数量 | HTTP200 | QPS贡献 | P50ms | P95ms | P99ms | Maxms | 语义失败 |
|---|---|---|---|---|---|---|---|---|
| analysis | 60 | 100.00% | 7.389 | 3628.421 | 5420.238 | 6304.912 | 6589.279 | 0 |
| llm | 30 | 100.00% | 3.695 | 539.089 | 2040.606 | 2571.379 | 2703.982 | 0 |
| pathological | 9 | 100.00% | 1.108 | 335.72 | 967.023 | 1124.521 | 1163.896 | 0 |
| reports | 120 | 100.00% | 14.778 | 521.085 | 1754.847 | 2556.935 | 3171.072 | 0 |
| sources | 120 | 100.00% | 14.778 | 329.395 | 1879.773 | 3427.09 | 3555.046 | 0 |
| symbolic | 171 | 100.00% | 21.059 | 388.075 | 1641.355 | 2374.897 | 2593.765 | 0 |
| write | 90 | 100.00% | 11.084 | 390.457 | 1455.566 | 2044.604 | 3500.968 | 0 |

持久化对账：`{"analytics_reports": 60, "artifacts": 90, "telemetry_events": 150, "pngs": 60}`。PNG、分析报告、产物和遥测数量逐项校验。

## 独立50并发 LLM 网关实测

50请求 HTTP200=50/50；P95=836.651ms；上游观测峰值=12（要求恰为12）；完成调用=50；上游活跃=0；网关占用=0。

## 容量结论与调优建议

本次样本中20/50/100并发均完成且无HTTP或语义失败，病态输入均保持 needs_review。此结论仅适用于下述请求数量、数据规模、权重及本机环境，不代表长期100用户生产SLA。
学情 PNG 使用共享渲染锁，分析接口存在串行服务能力上限，增加并发可能只增加排队而不增加吞吐；优先使用有界任务队列、后台作业和按内容缓存，继续测量长时间运行与不同数据规模。多 Uvicorn worker 会成倍增加符号池与LLM并发总量，应按部署总预算配置。SQLite 本次无可见锁库错误不等于永不发生锁冲突；若长期写压力升高，应评估单写队列或 PostgreSQL。

离线分析不调用真实LLM、不包含分析报告DOCX编译；生产流式生成的首字延迟、外部模型稳定性不在本报告容量结论范围。可见锁库错误统计HTTP错误体及服务日志，未统计数据库内部已成功重试的瞬时busy事件。原始JSON包含每个请求和资源采样，所有指标由本次实测推导。

## 可复现命令

```sh
python -m pip install -r backend/requirements.txt -r backend/benchmarks/requirements.txt
python backend/benchmarks/load_test.py --requests 600
```

默认创建临时数据库、导出目录和随机鉴权 token，关闭服务后清理。可通过 --base-url/--token 连接事先启动的同款隔离压测应用，脚本拒绝直接连接生产 main:app；外部服务由启动者清理。原始JSON中保留临时库路径用于追踪，但目录在自启动模式运行结束后已删除。

## 两处缺陷修复前后实测

以下为直接 Python 调用的缺陷复现和微基准，与上方真实HTTP容量指标分开：

| 项目 | 阶段十三 | 修复后 |
|---|---|---|
| 带 `Eq. 1: Check f(x).` 标签的导数核验 | needs_review，passed=0 | verified，passed=1 |
| 40并发合法方程 | 36/40 verified，2.5064s | 40/40 verified，0.0786s |
| 预热后100次顺序核验 | 原实现每请求重新spawn、导入SymPy | 平均 2.620ms，P95 2.816ms，100/100 verified |

常驻池预热时间计入服务启动，不计入单次热任务；首次Python直调也先预热。任务排队计入超时预算，失败worker懒重建也消耗该任务预算。50线程专项实测50/50合法方程成功，正常任务复用同一批worker；sleep(10)、多项式expand超时和os._exit崩溃均强制回收，后续任务能重建worker继续成功。进程池关闭后无残留。完整证据见 defect_comparison.json 与 final-tests.log。

## 新瓶颈定位与调度改动前后

真实HTTP基线：before_tuning.json；最终：load_test_report.json。两轮均独立启动服务、使用同一随机种子、相同权重、每档600请求，运行时不并行执行回归。绘图共享锁已经使渲染串行，原先多个分析任务占用通用线程等待锁；同时报告列表的FastAPI默认响应序列化落在事件循环。改为专用单线程分析执行器排队，列表在同步路由工作线程构造JSONResponse，保持响应字段不变。

| 并发 | QPS前→后 | 混合P99ms前→后 | 符号P99ms前→后 | 进程树RSS峰值MB前→后 |
|---|---|---|---|---|
| 20 | 100.543 → 100.335 | 1952.98 → 1992.908 | 93.061 → 77.349 | 541.44 → 525.98 |
| 50 | 88.775 → 88.952 | 3776.737 → 3972.357 | 627.094 → 456.022 | 594.11 → 562.58 |
| 100 | 77.641 → 73.892 | 4452.71 → 5111.035 | 2413.607 → 2374.897 | 673.7 → 570.42 |

调度改动降低了高并发内存占用，但混合吞吐和长尾没有全面改善；不得据此宣称所有接口提速。串行绘图与全量报告列表随数据积累增长仍是容量边界，100并发时混合P99超过5s，不能承诺交互接口全部低于1s。若上线目标要求低延迟，需要进一步将分析提交与后台处理解耦、限制队列深度，并为列表增加保持兼容的分页或缓存；本轮不改前端流程、不删减报告内容来美化指标。单次热核验耗时与混合负载下HTTP延迟不是同一指标。

首轮 diagnostic_concurrent_regression.json 与离线回归同时运行，受到额外CPU负载影响，已明确排除正式对比；intermediate_after_tuning.json为中间复测。所有原始数据保留，不只选择最好的一轮。

## 回归、隔离与清理验收

81 passed，4 deselected，6 warnings，35.82s。既有59项、阶段十三15项和阶段十四新增7项全通过；4项需在线服务未执行。6条为依赖弃用警告，无中文缺字警告；服务日志存在字体字重fallback提示，不是缺字。前端源码/静态产物348文件逐字节一致；另将遗留tsbuildinfo缓存恢复为12.5基线，包含缓存共349文件一致。临时数据目录已删除，主服务、mock服务及四个符号worker的记录PID均已退出；验证结果见JSON的cleanup字段。未推送GitHub或发布Pages。

## 关键修复与交付

1. 符号预检按表达式字段和元数据字段分流：说明文字允许句点，限2000字符；公式字段及subs/expected_roots/expected_points/expected_extrema中的公式递归检查，保留深度和列表数量上限。
2. 每个常驻spawn工作进程预先导入SymPy和验算引擎，使用独立双向Pipe；正常任务复用进程，超时/崩溃/协议异常立即回收，空槽懒重建，支持服务lifespan及atexit清理。默认4个worker，环境变量可配置。
3. 高并发分析使用独立单线程执行器，避免大量通用线程仅等待绘图锁；报告列表在工作线程构造JSON响应。数据与接口字段保持兼容，可信度规则不变。
4. 新增真实Uvicorn压测套件，默认独立临时存储根路径与导出目录，随机本地端口和随机鉴权token。正式接口不挂载压测专用路由。psutil只用于压测资源采样，依赖单列在benchmarks/requirements.txt。

完整项目包包含阶段十三的全部已打包项目文件及本轮增量；本轮未加入本地主库、真实凭据、虚拟环境或node_modules。增量包为相对阶段十三的后端源码及压测报告材料。测试日志包包含正式原始JSON、前后对比JSON、所有轮次日志、回归日志、前端一致性证明及本记录。

### 离线回归命令

```sh
MPLCONFIGDIR=/private/tmp/zxphase1/mpl /private/tmp/zxphase1/bin/python -m pytest backend/tests/test_phase1_trust.py backend/tests/test_e2e_backend.py backend/tests/test_phase13_resilience.py -v -s -k 'not live_llm and not showcase_bootstrap and not v40_agent_memory and not v42_calendar_agent'
```

### 修改与新增文件

- 新增 `backend/benchmarks/README.md`
- 新增 `backend/benchmarks/__init__.py`
- 新增 `backend/benchmarks/load_test.py`
- 新增 `backend/benchmarks/requirements.txt`
- 新增 `backend/benchmarks/results/LOAD_TEST_REPORT.md`
- 新增 `backend/benchmarks/results/before_tuning.json`
- 新增 `backend/benchmarks/results/defect_comparison.json`
- 新增 `backend/benchmarks/results/diagnostic_concurrent_regression.json`
- 新增 `backend/benchmarks/results/final-tests.log`
- 新增 `backend/benchmarks/results/frontend-zero.json`
- 新增 `backend/benchmarks/results/intermediate_after_tuning.json`
- 新增 `backend/benchmarks/results/load_test_report.json`
- 新增 `backend/benchmarks/results/mock.log`
- 新增 `backend/benchmarks/results/server.log`
- 新增 `backend/benchmarks/results/special.log`
- 新增 `backend/benchmarks/server.py`
- 修改 `backend/core/config.py`
- 修改 `backend/core/symbolic_limits.py`
- 修改 `backend/engines/analytics_engine.py`
- 修改 `backend/engines/math_verifier.py`
- 修改 `backend/main.py`
- 修改 `backend/routers/analytics.py`
- 修改 `backend/routers/exam.py`
- 修改 `backend/tests/test_phase13_resilience.py`
