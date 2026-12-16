# 知学教育 Benchmark v1：74条项目自建样本

用于比较教育Agent工程链路，不作为真实大模型排行榜。本阶段仅运行真实离线确定性核验和明确标记的Mock演练；真实模型实跑留至阶段十六。数据无真实学生身份信息，不摘录受限题库、课标条号或教材页码。

| 文件 | 总数 | 师范生normal_student | 大学生college_learner | 师生协作teacher_student_collab |
|---|---:|---:|---:|---:|
| math_symbolic_bench.jsonl | 30 | 0 | 14 | 16 |
| rubric_grading_bench.jsonl | 24 | 0 | 0 | 24 |
| pedagogy_scenario_bench.jsonl | 20 | 8 | 6 | 6 |
| 合计 | 74 | 8 | 20 | 46 |

数学高中16题，包含含参导数/极值、区间最值、圆锥曲线、三角、数列、空间向量、不等式；大学14题，包含极限、微积分、偏导、初值问题、行列式、特征值、二项分布期望方差。难度标签用于任务分层，并非来自真实考生难度统计。含参极值题明示a=1实例，不能用实例核验冒称完成任意参数全分类。

批改6类各4组：full_correct、equivalent_form、partial_correct、missing_case、nonsense_long_text、empty_or_refusal。同一基础题的不同作答构成配对样本，不将其视为独立的24道数学问题。human_expert_score是任务指定的兼容字段，内容为**项目作者按显式采分规则构造的合成参考分，尚无外部教师盲标**；如需论文或答辩声称专家一致性，阶段十六须另采双教师独立评分与仲裁记录。不能把此字段名字本身当作专家标注来源。

## 数学答案与固定核验

standard_answer包含values（机器可判答案槽）与explanation（说明）。symbolic_checks是可直接交给真实run_symbolic_checks的断言；本轮30题、35条断言全部通过，不接受仅计算而没有expected的条目。

answer_bindings将模型提交的final_answer槽绑定到题目侧固定断言的expected/expected_roots/expected_extrema，或初值问题的待代入解表达式。黄金答案同时经过直接断言和绑定路径两次自检。模型自带symbolic_checks不被评估器信任；final_answer必须显式求值，禁止以diff/integrate/limit等指令让评估器代解题（防止给无工具baseline虚增成绩）；额外或缺失答案槽、病态输入、解析失败与超时都不能默认为verified。

定性字段required_facts（如定义域与参数单调性）按题目明确约定的规范选项核对。它们不是SymPy对任意自然语言证明的验证；explanation中的数学推理仍需人工审阅。所有量化结果使用精确分数、根式或符号表达式；不把数值近似抽样当作证明。

## 本地批改边界

完全正确与等价形式使用现有文本/真实SymPy等价核对。部分分与漏分支样本以step_id字典提交，对每个rubric_steps.expected_answer做精确或符号等价核对；该模式不从自由长文靠关键词猜测采分证据。每个缺失或错误步骤为0，每步最多points，总分不超过max_score。另一种正确自然语言表述若无法确定，应交教师复核。

empty_or_refusal中允许student_answer=""，这是被测输入而非字段缺失。无关长文中两条可确定为重复字符零分，另两条不能由本地引擎完成语义判分，返回pending_teacher_review临时0分。报告同时列出零分安全率、确定判分覆盖率及pending数量；**不把待复核算成已正确完成的评分**，不按字数给分。

## 教学场景与五维锚点

8条师范生任务覆盖新课教案、微格逐字稿、板书、跨学科导入、突发误答、探究课、证明脚手架和观课反思；6条大学生任务覆盖高数/线代首轮启发、概念辨析、复习图谱、微分方程与概率自学；6条协作任务覆盖分层作业、统计诊断、错因讲评、订正闭环、试题质量复盘和人机评分仲裁。

五维权重：学科准确0.30、目标贴合0.20、启发脚手架0.20、差异化0.15、可落地0.15，各维有0到4的可观察锚点。教师盲评总分=100×Σ(维度分/4×权重)。自动pedagogy_audit仅检查响应结构、声明不剧透和特定显式泄露形式，不能评定真实教学质量或代替专家检查学科事实。故本阶段及未接入教师评分的live产物中，semantic_weighted_score必须为null。

## 构建、核验与复跑

```sh
python backend/benchmarks/datasets/build_datasets.py
python backend/benchmarks/eval_harness.py --mode offline_verify
```

构建脚本只生成数据；只有评测脚本与专项测试真正执行SymPy核验。修改题目后必须重跑完整自检；JSONL按ID稳定排序，SHA256记录在产物中。建立阶段十六调参/测试拆分时应按基础题族隔离，避免同题不同作答跨集合泄漏。目前仅74条开发集，不声称统计显著性、跨教材泛化或正式保留测试集性能。
