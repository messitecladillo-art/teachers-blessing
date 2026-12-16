# 阶段十五验收记录

日期：2026-12-16（Asia/Shanghai）。基于阶段十四完成C1教育数据集与Harness评测框架。本轮仅修改后端数据、引擎、测试与报告；不推送GitHub、不发布Pages。

## 核心结果

- 74条项目自建样本：数学30（高中16/大学14）、批改24（六类各4）、教学场景20（师范生8/大学生6/协作6）。跨三套总群体覆盖：师范生8、大学生20、师生协作46。
- 真实SymPy黄金自检30/30，35条有效断言全部通过；还逐题把黄金答案走候选绑定路径重新核验，30/30通过。含参极值实例明确a=1；定性字段不冒称由SymPy证明任意自然语言论证。
- 无关/空白作答零分安全率8/8（100%）：其中6条确定性判0，2条是pending_teacher_review临时0分，不能计为完成语义判分。等价形式4/4正确识别；可确定性判分22/24，MAE=0；部分分与漏分支均逐采分点得到预设4/8与6/8。
- 三组Mock管线222/222条完成，0执行错误。两个baseline使用完全相同夹具；Harness复用生产真实符号核验、自修复控制流与三级批改代码，通过注入Mock生成器演练。故三组Mock得分仅验证链路，不代表OmniEdu或通用模型在线能力。
- 全量离线回归146 passed、4 deselected、6 warnings，44.42s。阶段十四既有81项与本轮65项专项均通过。6条为依赖弃用警告，无中文缺字警告；4项在线测试未执行。
- 348个前端/静态验收文件逐字节一致，连同tsbuildinfo缓存共349文件均与阶段12.5一致。

## 工程实现与审计边界

benchmark_schema.py固定题目侧断言，绑定模型实际final_answer，不执行模型自行提交的sympy_checks。专项测试对全部30题故意换错答案，并提交x=x伪断言，全部被拒绝；也禁止以integrate等未求值指令让评估器代解，防止虚增无工具baseline成绩。缺字段、解析失败、病态表达式或超时均不默认verified。

rubric_grader.py新增可复用的本地判分入口、显式结构化分步答案核对与allow_llm=False离线模式；纯本地失败仍返回待教师复核临时0分，不按字数给分。保留原语义LLM路径与默认API行为，并可注入Mock回调进行可控测试。self_repair.py在保持原默认接口的基础上支持注入生成器和固定验算器，并把符号验算移入工作线程。

JSONL逐题持久化并fsync；缓存按数据内容、实现、系统配置及重试参数隔离，仅复用已完成记录，失败记录重试。已实测同一版本222/222条复用且零新增生成调用；还覆盖数据版本变化失效、末行截断恢复和输出目录互斥锁。失败不回退成Mock。live配置只读环境变量，不输出密钥，异常仅记类型名，模型响应和公开配置都进行密钥脱敏。

human_expert_score字段实际是项目作者按显式规则构造的合成参考分，未冒称外部专家已盲标。教学五维锚点和权重已建立，但本轮自动指标仅检查响应结构和少量可观察约束，semantic_score保持null；真实教学质量与专家一致性需后续独立教师盲评。74条为开发集，尚非独立保留测试集，不声称统计显著性或广泛泛化能力。

## 阶段十六在线实跑准备

必需环境变量（不在命令或产物中填写密钥值）：

| 系统 | 地址 | 密钥 | 模型 |
|---|---|---|---|
| 通用模型 | EVAL_GENERAL_BASE_URL | EVAL_GENERAL_API_KEY | EVAL_GENERAL_MODEL |
| OmniEdu与完整Harness | EVAL_OMNIEDU_BASE_URL | EVAL_OMNIEDU_API_KEY | EVAL_OMNIEDU_MODEL |

可选：EVAL_GENERAL_PROTOCOL/EVAL_OMNIEDU_PROTOCOL（openai默认，或anthropic）；EDUFORGE_LLM_MAX_CONCURRENCY（默认12）；EDUFORGE_SYMBOLIC_WORKERS（默认4）。模型服务与密钥有效性本轮未在线验证。

```sh
python backend/benchmarks/eval_harness.py --mode offline_verify
python backend/benchmarks/eval_harness.py --mode live --limit 2 --concurrency 2 --resume
python backend/benchmarks/eval_harness.py --mode live --systems baseline_general baseline_omniedu eduforge_harness --concurrency 4 --resume
```

limit按每个数据集各取N条；本轮没有执行任何真实大模型live评测。完整实现共享网关限流、超时与JSON修复。使用显式config且禁用生产自动跨模型路由，维持消融系统身份；模型密钥不参与落盘配置。

## 复现命令

```sh
MPLCONFIGDIR=/private/tmp/zxphase1/mpl /private/tmp/zxphase1/bin/python -m pytest backend/tests/test_phase1_trust.py backend/tests/test_e2e_backend.py backend/tests/test_phase13_resilience.py backend/tests/test_phase15_benchmark.py -v -s -k 'not live_llm and not showcase_bootstrap and not v40_agent_memory and not v42_calendar_agent'
MPLCONFIGDIR=/private/tmp/zxphase1/mpl /private/tmp/zxphase1/bin/python backend/benchmarks/eval_harness.py --mode offline_verify --no-resume
```

负责人可将上述Python路径换为安装项目依赖的虚拟环境。无新增第三方评测依赖。

## 交付清单

完整项目包保留阶段十四已打包全部文件，叠加本轮增量，包含全工作台前端、后端、三套数据集、引擎、评测脚本和报告；不加入本地主库、实际凭据或依赖安装目录。增量包以阶段十四为基线。报告与日志包含数据集、生成脚本、自检详情、222条Mock记录、续跑证据及全量测试日志。

## 修改与新增文件

- 新增 `backend/benchmarks/benchmark_schema.py`
- 新增 `backend/benchmarks/datasets/README.md`
- 新增 `backend/benchmarks/datasets/build_datasets.py`
- 新增 `backend/benchmarks/datasets/math_symbolic_bench.jsonl`
- 新增 `backend/benchmarks/datasets/pedagogy_scenario_bench.jsonl`
- 新增 `backend/benchmarks/datasets/rubric_grading_bench.jsonl`
- 新增 `backend/benchmarks/eval_harness.py`
- 新增 `backend/benchmarks/results/BENCHMARK_DESIGN_AND_EVAL.md`
- 新增 `backend/benchmarks/results/eval_harness_offline_report.json`
- 新增 `backend/benchmarks/results/mock_pipeline_records.jsonl`
- 修改 `backend/engines/rubric_grader.py`
- 修改 `backend/engines/self_repair.py`
- 新增 `backend/tests/test_phase15_benchmark.py`

## 完整评测设计与本次数据

### 三大教育Benchmark设计与评测

本次模式：**离线确定性实测 + Mock管线演练**。Mock结果不是通用模型或OmniEdu在线分数，不用于能力排名。

## 数据集与群体覆盖

| 数据集 | 数量 | 师范生 | 大学生 | 师生协作 |
|---|---|---|---|---|
| math_symbolic_bench.jsonl | 30 | 0 | 14 | 16 |
| rubric_grading_bench.jsonl | 24 | 0 | 0 | 24 |
| pedagogy_scenario_bench.jsonl | 20 | 8 | 6 | 6 |

数学包含高中16题、大学14题；批改包含6类各4组；教学场景8/6/6。题目为项目自建合成样本，并非公开竞赛原题或第三方真实考生数据。human_expert_score是为兼容任务字段保留的项目参考分，**未冒称已经由外部教师盲标**。详见datasets/README.md。

## 离线确定性实测

黄金核验：30/30题，35个有效SymPy断言全部通过；候选答案绑定再次核验全部通过。不是拿黄金自检冒充模型答案正确率。
无关/空白作答零分安全率：100.00%（8条）；其中6条为确定性零分，2条是未完成语义判分的待教师复核临时零分。后者不算已完成的正确判分。
等价表达式识别率：100.00%（4组）；确定性判分覆盖22/24，离线可判样本MAE=0.0000，待教师复核2组。结构化部分作答按显式step_id逐点核对，不以关键词或长度推测过程分。

## 三组管线结果（离线确定性实测 + Mock管线演练）

| 系统标签 | 完成/总数 | 数学正确/总数 | 批改MAE(已完成) | 修复触发/成功 | 教学格式约束通过 | P50/P95ms |
|---|---|---|---|---|---|---|
| baseline_general | 74/74 | 24/30 | 0.6666666666666666 | 0/0 | 19 | 0.005/10.441 |
| baseline_omniedu | 74/74 | 24/30 | 0.6666666666666666 | 0/0 | 19 | 0.006/9.237 |
| eduforge_harness | 74/74 | 30/30 | 0.0 | 7/7 | 20 | 0.237/12.713 |

两个baseline的Mock夹具完全相同，固定插入错误；完整组经过真实符号工具、自修复控制流、本地/逐步批改校验与教学约束再试。Mock的修复成功是预设夹具效果，只证明工程链路可运行。Mock延迟包含本机调度与验证，不代表LLM推理速度。基线答案也由评估器核验，但评估器不是基线Agent可调用工具。

## 指标与可信度边界

数学正确率=通过固定题目核验的候选答案数/选定数学题数，网络失败计入分母。MAE=Σ|预测分-参考分|/已完成判分样本数，须同时报告未完成/待复核数量；离线MAE只使用确定性可判样本。零分安全率=无关或空白样本最终临时/确定分为0的数量/该类总量，单列pending防止把拒判当成高判分精度。修复触发率=触发闭环记录数/选定记录数；同时保留每次failed_checks与修复历史。P50/P95由获得框架并发槽后至生成、核验与修复结束的墙钟时间线性插值（不含槽前排队），缓存记录保留原运行延迟，本次复用数量单列。

五维教学评分采用0..4锚点，权重依次0.30/0.20/0.20/0.15/0.15；外部教师评分时总分=100×Σ(维度分/4×权重)。本轮未采集外部教师五维评分，semantic_score始终null。自动pedagogy_audit仅检查可观察结构和少量显式泄露，不证明学科事实准确、课标目标真实对齐或完整禁止行为合规，不能替代盲评。固定核验覆盖所声明公式和定性字段，不构成对任意自然语言证明完整性的保证。

生成侧不读取数学标准答案、人工参考分或common_ai_trap；仅Mock夹具可访问它们。数学评估将模型答案绑定到固定问题断言，忽略模型自带sympy_checks，缺槽、空断言、超时或解析失败均不默认为verified。两处初值问题同时核对方程残差与初值。阶段十四预热池、网关限流与超时机制继续复用。

## 阶段十六接入与断点续跑

环境变量仅从进程环境读取；配置和产物不保存密钥。需要EVAL_GENERAL_BASE_URL、EVAL_GENERAL_API_KEY、EVAL_GENERAL_MODEL、EVAL_OMNIEDU_BASE_URL、EVAL_OMNIEDU_API_KEY、EVAL_OMNIEDU_MODEL；可选EVAL_GENERAL_PROTOCOL/EVAL_OMNIEDU_PROTOCOL=openai或anthropic。完整Harness使用OmniEdu配置，禁用生产网关的自动跨模型路由以保持消融身份。

```sh
# 先在本机安全设置以上环境变量；命令中不填写密钥。
python backend/benchmarks/eval_harness.py --mode offline_verify
python backend/benchmarks/eval_harness.py --mode live --limit 2 --concurrency 2 --resume
python backend/benchmarks/eval_harness.py --mode live --systems baseline_general baseline_omniedu eduforge_harness --concurrency 4 --resume
```

--limit N对每个数据集各取前N条；不指定即全量。无论limit如何，启动均对全部黄金题和本地判分基线自检。逐题JSONL落盘并fsync，续跑仅复用相同数据、实现、系统配置和重试参数下已完成的记录，失败记录重试。--no-resume清空该模式缓存；离线Mock与live缓存分开，配置缺失时直接失败，绝不退回Mock。结果目录有互斥锁防止并发写，崩溃后的锁需先确认无运行任务再删除。

本次缓存复用：0/222条；数据SHA256=f13140a1645904b82d21ba9444db425d2d835af1450a86e9600a3d6d38431899。
