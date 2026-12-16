# 阶段十三验收记录

日期：2026-12-15（Asia/Shanghai）。基于阶段 12.5，完成 B1 后端并发加固。本轮仅修改后端 16 个文件，不执行阶段十四，不推送 GitHub、不发布 Pages。

## 实现与运行配置

- SQLite：连接 timeout=15s、busy_timeout=10000ms、WAL、synchronous=NORMAL；写事务 locked/busy 最多重试 4 次，25/50/100/200ms 指数退避并加抖动。连接关闭后重试整个事务；其他 SQL 错误继续抛出，避免掩盖问题。覆盖遥测、产物、额度、记忆、知识索引及目标路由写入。
- 绘图：学情分析与教案内嵌图都改为 Figure + FigureCanvasAgg，不再调用 pyplot。共享渲染锁保护 Matplotlib 字体和渲染缓存；同一进程绘图阶段串行，外围计算及 API 可以并发。保留显式中文字体配置。
- 事件循环：目标 analytics/tutor/courses/sources/exam 路由中的解析、索引搜索、符号核验、图表及 DOCX/PDF 导出卸载到工作线程；纯同步路由交由 FastAPI 线程池执行。在线批改的同步本地答案匹配同样移出事件循环。
- SymPy：解析前后限制 1200 字符并拦截明显巨型幂、嵌套幂和巨型阶乘。公开单次/批量核验分别为 2.5s/4s，使用可终止的 spawn 子进程，每进程最多 4 个符号工作进程；排队与启动计入预算，超时终止并回收子进程。超时或护栏拒绝均返回 needs_review，passed=0，徽标为“算式复杂度超出限时 · 建议人工核对”。
- LLM：EDUFORGE_LLM_MAX_CONCURRENCY 默认 12；进程内共享额度，异步等待，支持跨事件循环共享计数。timeout_sec 覆盖排队和推理；流式关闭、取消、异常均释放额度。保留原有流式恢复和 JSON 修复。Python 3.10 兼容的超时实现，无需新增第三方依赖。
- 可信度：保留阶段一不确定时人工复核与异常 0 分规则，既有相关测试通过；不按字数给分、不把限时失败标为 verified。

## 验证结果

全量离线回归 **74 passed，4 deselected，6 warnings，40.84s**：既有 59 项 + 新增 15 项全部通过。4 项为依赖真实 LLM/在线智能体的测试，本轮未运行。6 条为依赖库弃用警告；无 Matplotlib 中文缺字警告。

| 专项 | 结果 | 本机耗时 |
| --- | --- | --- |
| 30 并发 SQLite 混合写入 | 30 条遥测 + 30 条产物完整，无锁库异常 | 0.058s |
| 16 并发 PNG | 16 张均经 PIL 校验有效，无崩溃、无中文缺字 | 1.521s |
| 30 并发 API | 学情列表/实际验算/来源列表全部 HTTP 200；心跳持续运行 | 0.98s |
| 六种病态表达式 | 每次均在 1s 内返回 needs_review | 逐项断言 |
| 真正超时终止 | sleep(10) 工作进程以 0.2s 预算终止且无残留 | 小于 1s |
| 超时可信度 | 单次和批量均 needs_review、passed=0 | 通过 |
| LLM 限流 | 30 个 mock 调用，配置 3 时峰值严格为 3 | 通过 |
| 取消/关闭释放 | 超时后能再次调用，流式 aclose 后占用归零 | 通过 |
| 混合绘图 | 教案图与学情图并发生成均有效，无中文缺字 | 通过 |
| 整事务重试 | 前三次写后抛锁错误，第四次成功，最终仅一条记录 | 通过 |

前端/根目录静态产物共核对 **348** 个文件，相对阶段 12.5 全部逐字节一致；仅不比较本地 tsbuildinfo 编译缓存。完整包继续包含阶段 12.5 的前端与既有项目文件，新后端代码覆盖到同一路径。

## 重跑命令

本次使用已安装项目依赖的 Python 环境，命令如下（负责人需将 Python 路径换为其虚拟环境路径）：

```sh
MPLCONFIGDIR=/private/tmp/zxphase1/mpl /private/tmp/zxphase1/bin/python -m pytest backend/tests/test_phase1_trust.py backend/tests/test_e2e_backend.py backend/tests/test_phase13_resilience.py -v -s -k 'not live_llm and not showcase_bootstrap and not v40_agent_memory and not v42_calendar_agent'
```

## 范围与限制

这些是本机离线功能及并发验证，不代表 100 用户生产环境容量已经达标。多 Uvicorn worker 的 LLM 限额和符号容量分别按进程计算；若需全部署统一额度，应在阶段十四按部署方式配置集中式限流或相应降低每 worker 配额。Matplotlib 渲染锁以稳定性为先，阶段十四仍需测量排队时延。未添加操作系统级内存配额；除已知复杂输入护栏与核验超时外，不承诺能识别全部病态表达式。真实上游、本地 omniedu-9b 和跨进程 SQLite 压力需在阶段十四进一步验证。

## 交付物

- 知学工作台-阶段十三完整项目.zip：阶段 12.5 完整项目叠加本轮 16 文件；保留基线包已有内容，不加入本地运行数据库、凭据或缓存。
- 阶段十三-增量源码.zip：本轮 16 个后端文件。
- 阶段十三-测试日志.zip：完整 pytest 日志、专项日志、前端零改动证明、耗时数据、测试源代码和本记录。

## 文件清单

- 修改 `backend/core/database.py`
- 修改 `backend/core/llm_gateway.py`
- 新增 `backend/core/plotting.py`
- 新增 `backend/core/symbolic_limits.py`
- 修改 `backend/engines/analytics_engine.py`
- 修改 `backend/engines/credits_engine.py`
- 修改 `backend/engines/docx_compiler.py`
- 修改 `backend/engines/knowledge_index.py`
- 修改 `backend/engines/math_verifier.py`
- 修改 `backend/engines/memory_engine.py`
- 修改 `backend/routers/analytics.py`
- 修改 `backend/routers/courses.py`
- 修改 `backend/routers/exam.py`
- 修改 `backend/routers/sources.py`
- 修改 `backend/routers/tutor.py`
- 新增 `backend/tests/test_phase13_resilience.py`
