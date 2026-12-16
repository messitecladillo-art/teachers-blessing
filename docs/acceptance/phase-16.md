# 阶段十六验收记录

日期：2026-12-16（Asia/Shanghai）。基于阶段十五，完成Edu-Harness评测与抗压基准台、只读聚合API、静态快照及本地在线复跑脚本。所有操作均为本地开发、测试与打包；未推送GitHub、未发布Pages。

## 交付行为

首页指挥舱新增“Harness 评测与压测基准”入口；Ctrl+K全局搜索中同名入口；Alt+D导演台提供一键直达。原课程、教研、学习工具和既有动效保留。基准台包含四区：三大群体真实样本矩阵、确定性可信度成绩单、三组消融状态/图表、真实Uvicorn抗压指标。

群体卡片实际显示8条师范生、20条大学生、46条协作样本，点击各展开两条真实题面与符号断言/五维量表约束；API共返回6条预览。所有统计来自阶段十四、十五报告；没有另造模型分数。

后端 GET /api/system/benchmarks 使用同步FastAPI路由，由线程池读取文件。只投影白名单数值、固定系统标签、精选数据与来源SHA256，不返回provider_identity、原始模型输出、运行配置或URL；环境密钥和敏感字符串另行脱敏。必需报告损坏时返回503，不编造0指标。Mock文件即使改成live文件名，也不能通过真实在线格式与记录标识检查。

静态快照由export_benchmark_snapshot.py从同一聚合器生成，指标与来源SHA256一致性测试通过（文件日期允许随副本变化）；静态包不包含在线榜单。在线模式优先GET聚合API；无后端则使用已标注的静态快照。真实live报告存在且满足live格式/非Mock记录时自动渲染；小样本或部分系统会明确标注，不伪称全量。

报告中的“文件日期”是读取文件副本的记录信息，不冒充重新实测时间；时间戳变化不影响指标与SHA256一致性验证。

## 当前页面的真实数据

| 项目 | 数值 | 证据 |
|---|---|---|
| 数据集 | 30数学+24批改+20教学=74 | 三套JSONL与阶段十五报告 |
| 黄金核验 | 30/30，35条断言 | eval_harness_offline_report.json |
| 等价表达式识别 | 4/4 | 阶段十五逐条本地判分结果 |
| 零分安全 | 8/8，含2条待教师复核临时0分 | 阶段十五grading指标 |
| 可确定性判分 | 22/24，MAE=0 | 不把pending算成已正确判分 |
| 50并发合法方程总耗时 | 0.038s | 阶段十四results/final-tests.log |
| 20/50/100并发QPS | 100.335 / 88.952 / 73.892 | 阶段十四load_test_report.json |
| HTTP200 | 每档600/600 | 同上 |
| 可见锁库 / 5xx | 三档均0 / 0 | 同上；不等于内部从未重试 |
| 50并发LLM上游峰值 | 12；结束占用0 | 同上，本地120ms mock上游 |
| 100并发混合P99 | 5111.035ms，约5.11s | 图表标题旁及容量边界说明 |

**提示词中的0.088s与最终原始日志不一致，本轮采用可核实的0.038s，未为了匹配文案篡改指标。** 此数字是阶段十四那一轮50任务总耗时，不是单次延迟，也不表示真实模型速度。三档压测数据为一次本机闭环负载，报告数量随档位积累，不能承诺长期生产100用户均低于1秒。串行Matplotlib绘图仍有排队边界，建议后续使用有界后台任务和兼容分页/缓存。

## 在线与Mock的界线

本机EVAL_GENERAL_BASE_URL/API_KEY/MODEL及EVAL_OMNIEDU_BASE_URL/API_KEY/MODEL六项均未设置，且没有eval_harness_live_report.json。因此默认显示“离线确定性实测已通过 · 在线三组对比待接入密钥实跑”，没有执行真实在线评测。只有主动切换后才展示Mock链路；“非真实模型分、不用于能力排名”提示在滚动图表时保持可见。

真实在线UI分支以明确标注的测试夹具验证SVG与状态切换，夹具未写入生产报告目录、未作为真实在线成绩交付。原始Mock分数仍仅作管线演练。教学格式通过不代表五维教学质量，参考分为项目合成标注，仍需教师盲评。

run_live_eval.sh检查六个环境变量，缺失只打印变量名、退出2，不回显值、不硬编码密钥。配置齐备后先跑每数据集2条×三系统的小样本冒烟，成功后全量74条×三系统，失败即停并保留检查点。复用阶段十五网关限流、超时、JSON修复与缓存。前端复制命令，不直接触发付费模型调用。

```sh
# 项目根目录；请先在本机安全设置EVAL_*变量。
bash backend/benchmarks/run_live_eval.sh
# 可选：EDUFORGE_EVAL_PYTHON指定已安装项目依赖的虚拟环境Python。
```

## 验收结果

- 后端最终全量：157 passed，4 deselected，6 warnings，48.92s。既有146项+新增11项均通过；4项在线服务测试未执行，6条为依赖弃用警告；无Matplotlib中文缺字警告。
- 实际本地Uvicorn GET聚合接口返回200，74条统计、6条预览，live_available=false；保存真实HTTP响应。服务使用独立临时SQLite存储，跳过展示数据bootstrap，未连接真实模型。
- npx tsc --noEmit与npm run build均无错误；最新dist与根目录静态文件逐字节一致，所有首页资源引用存在。
- 真实Chromium浏览器11项检查通过：亮色1600px、暗黑data-presentation=on、390px、三群体各2样本及断言展开、Mock切换及滚动免责、复制剪贴板、Ctrl+K、Alt+D、减少动效模式、实际本地API及live格式UI夹具。
- 浏览器console/pageerror均0；桌面document宽1600、手机390，与视口一致；原生dialog及内容区scrollWidth均等于clientWidth，检查文本无裁切。长表格允许在其独立容器内横向查看。
- 既有阶段12.5动效回归通过：59.999 FPS，长帧0，角色扫光/Spotlight/拖尾/点击涟漪/数值稳定/减少动效通过，控制台0错误；这是该脚本场景的测量，不是全站所有页面帧率保证。

## 打开体验与复现

静态演示ZIP完整解压后，Mac双击“打开演示.command”（需要Python3），或在解压目录执行python3 serve_demo.py；只监听127.0.0.1随机空闲端口并自动打开浏览器。关闭终端即停止。不要仅双击index.html，模块安全策略可能阻止加载。启动器使用标准库，已完成语法检查；浏览器验收通过实际本地HTTP静态服务进行，未声称已经人工双击Mac启动器。

完整项目包也在根目录附同一启动器和最新静态产物；源码位于frontend/backend。真正联网模式需另启动后端，并在应用中配置API地址。后台本机API测试服务验收后已停止。

```sh
# 数据快照生成（只读报告，不运行模型）
python backend/benchmarks/export_benchmark_snapshot.py
# 后端回归
MPLCONFIGDIR=/private/tmp/zxphase1/mpl /private/tmp/zxphase1/bin/python -m pytest backend/tests/test_phase1_trust.py backend/tests/test_e2e_backend.py backend/tests/test_phase13_resilience.py backend/tests/test_phase15_benchmark.py backend/tests/test_phase16_benchmark_api.py -v -s -k 'not live_llm and not showcase_bootstrap and not v40_agent_memory and not v42_calendar_agent'
# 前端检查与构建
cd frontend
npx tsc --noEmit
npm run build
# 浏览器复跑需Playwright、Chromium及本地4173静态服务/8008隔离API
node scripts/benchmark-smoke.cjs
```

## 包内容与范围

完整包包含截至本轮的工作台完整源码、历史报告和阶段十六静态产物；增量包含16个源码改动、更新静态文件与过期构建清单；静态包无需后端、模型或密钥；实测日志包含原始报告证据、API响应、截图、浏览器检查、动效测量及全量pytest日志。未加入本机数据库、真实凭据、node_modules或临时Chromium。旧编译缓存不作为源码交付。

## 本轮源码文件

- 新增 `backend/benchmarks/export_benchmark_snapshot.py`
- 新增 `backend/benchmarks/run_live_eval.sh`
- 新增 `backend/engines/benchmark_summary.py`
- 修改 `backend/routers/system.py`
- 新增 `backend/tests/test_phase16_benchmark_api.py`
- 新增 `frontend/scripts/benchmark-smoke.cjs`
- 新增 `frontend/scripts/static-demo/serve_demo.py`
- 新增 `frontend/scripts/static-demo/如何打开.txt`
- 新增 `frontend/scripts/static-demo/打开演示.command`
- 修改 `frontend/src/App.tsx`
- 修改 `frontend/src/components/CommandPaletteModal.tsx`
- 新增 `frontend/src/components/EduHarnessBenchmarkDrawer.tsx`
- 新增 `frontend/src/components/edu-harness-benchmark.css`
- 修改 `frontend/src/components/roadshow/Director.tsx`
- 新增 `frontend/src/data/benchmarkSnapshot.ts`
- 修改 `frontend/src/views/HkHomeView.tsx`
