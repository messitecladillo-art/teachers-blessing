# 三大教育Benchmark设计与评测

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
