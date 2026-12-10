"""Zero-GPU Offline Hybrid Semantic Retriever & Neural Preset Registry for EduForge Studio.

Consumes Colab A100/H100 Stage 1-3 artifacts (`eduforge_semantic_bank.sqlite` +
`eduforge_embeddings_fp16.npz` + `eduforge_verified_variants.jsonl` + `EduForge-MathTutor-14B`).
Runs in <20ms on CPU using SQLite FTS5 BM25 + optional fp16 cosine Reciprocal Rank Fusion (RRF),
directly complementing `engines/knowledge_index.py` and `core/llm_gateway.py`.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import sqlite3
from typing import Any

try:
    import numpy as _np
except Exception:  # pragma: no cover
    _np = None

_TERM_RE = re.compile(r"[\u4e00-\u9fa5]{2,4}|[A-Za-z0-9_+-]{2,24}")

EDUFORGE_NEURAL_PRESETS: tuple[dict[str, Any], ...] = (
    {
        "preset_id": "omniedu-pro-4b-vllm",
        "display_name": "OmniEdu-Pro-4B (单卡轻量 · 启发辅导 64.63)",
        "base_model": "lhpku20010120/Omni-Edu-Pro-4B",
        "fp8_model": "lhpku20010120/Omni-Edu-4B-FP8",
        "served_model_name": "omniedu-4b",
        "protocol": "openai",
        "default_base_url": "http://127.0.0.1:8000/v1",
        "disable_thinking": True,
        "recommended_temperature": 0.1,
        "serve_cmd": "vllm serve lhpku20010120/Omni-Edu-Pro-4B --served-model-name omniedu-4b --dtype bfloat16 --max-model-len 32768 --default-chat-template-kwargs '{\"enable_thinking\": false}'",
        "capabilities": ["pedagogical_scaffolding", "curriculum_grounding", "multimodal_diagnosis"],
    },
    {
        "preset_id": "omniedu-pro-9b-vllm",
        "display_name": "OmniEdu-Pro-9B (均衡主力 · 高考全科 93.66%)",
        "base_model": "lhpku20010120/Omni-Edu-Pro-9B",
        "fp8_model": "lhpku20010120/Omni-Edu-9B-FP8",
        "served_model_name": "omniedu-9b",
        "protocol": "openai",
        "default_base_url": "http://127.0.0.1:8000/v1",
        "disable_thinking": True,
        "recommended_temperature": 0.1,
        "serve_cmd": "vllm serve lhpku20010120/Omni-Edu-Pro-9B --served-model-name omniedu-9b --dtype bfloat16 --max-model-len 32768 --default-chat-template-kwargs '{\"enable_thinking\": false}'",
        "capabilities": ["pedagogical_scaffolding", "curriculum_grounding", "multimodal_diagnosis"],
    },
    {
        "preset_id": "omniedu-pro-27b-vllm",
        "display_name": "OmniEdu-Pro-27B (旗舰教育底座 · 辅导榜首 72.05)",
        "base_model": "lhpku20010120/Omni-Edu-Pro-27B",
        "fp8_model": "lhpku20010120/Omni-Edu-27B-FP8",
        "served_model_name": "omniedu-27b",
        "protocol": "openai",
        "default_base_url": "http://127.0.0.1:8000/v1",
        "disable_thinking": True,
        "recommended_temperature": 0.1,
        "serve_cmd": "vllm serve lhpku20010120/Omni-Edu-Pro-27B --served-model-name omniedu-27b --dtype bfloat16 --tensor-parallel-size 2 --max-model-len 32768 --default-chat-template-kwargs '{\"enable_thinking\": false}'",
        "capabilities": ["pedagogical_scaffolding", "curriculum_grounding", "multimodal_diagnosis"],
    },
    {
        "preset_id": "omniedu-pro-gguf-ollama",
        "display_name": "OmniEdu-Pro-4B GGUF (Ollama 本地免显卡部署)",
        "base_model": "hf.co/lhpku20010120/Omni-Edu-Pro-4B-GGUF",
        "served_model_name": "hf.co/lhpku20010120/Omni-Edu-Pro-4B-GGUF",
        "protocol": "openai",
        "default_base_url": "http://127.0.0.1:11434/v1",
        "disable_thinking": True,
        "recommended_temperature": 0.1,
        "serve_cmd": "ollama run hf.co/lhpku20010120/Omni-Edu-Pro-4B-GGUF",
        "capabilities": ["local_cpu_gguf", "pedagogical_scaffolding", "curriculum_grounding"],
    },
    {
        "preset_id": "eduforge-mathtutor-14b-grpo",
        "display_name": "EduForge-MathTutor-14B (SymPy-RLVR 解题与苏格拉底辅导)",
        "base_model": "Qwen/Qwen2.5-14B-Instruct",
        "served_model_name": "eduforge-mathtutor-14b",
        "protocol": "openai",
        "default_base_url": "http://127.0.0.1:8000/v1",
        "disable_thinking": False,
        "recommended_temperature": 0.15,
        "serve_cmd": "vllm serve Qwen/Qwen2.5-14B-Instruct --served-model-name eduforge-mathtutor-14b",
        "capabilities": ["sympy_verified_solving", "socratic_non_spoiler_tutoring", "misconception_diagnosis"],
    },
)

OMNIEDU_SHORT_ALIASES: dict[str, str] = {
    "4b": "omniedu-4b",
    "9b": "omniedu-9b",
    "27b": "omniedu-27b",
    "omniedu-4b": "omniedu-4b",
    "omniedu-9b": "omniedu-9b",
    "omniedu-27b": "omniedu-27b",
    "omni-edu-4b": "omniedu-4b",
    "omni-edu-9b": "omniedu-9b",
    "omni-edu-27b": "omniedu-27b",
}

# Distribution-matched Stage-6 pedagogical task instructions adapted from haolpku/Omni-Edu sdk/src/omniedu/tasks.json
OMNIEDU_PEDAGOGICAL_TASKS: dict[str, dict[str, str]] = {
    "standard": {
        "id": "standard",
        "label": "完整分步讲解",
        "badge": "步骤拆解与验算",
        "category": "solving",
        "en_instruction": (
            "Solve the problem independently and accurately using all provided text and visual evidence. "
            "Give a clear, self-contained derivation and finish with one unambiguous final answer in the requested format."
        ),
        "zh_directive": "完整呈现审题条件核查、渐进式提示与清晰分步推导，并给出可精确验算的计算过程与最终结论。",
    },
    "mathtutor_scaffolding": {
        "id": "mathtutor_scaffolding",
        "label": "两句话轻点拨",
        "badge": "只给关键一步",
        "category": "tutoring",
        "en_instruction": (
            "You are an experienced math teacher responding to a student in a useful and caring way. "
            "Give the smallest helpful next scaffold and keep the response to at most two sentences."
        ),
        "zh_directive": (
            "在首轮点拨或互动回复中，只给出推进下一步思考所需的最精炼提示，"
            "严格控制在最多两句话以内，绝不直接替学生把整道题算完。"
        ),
    },
    "active_probe": {
        "id": "active_probe",
        "label": "启发追问",
        "badge": "先想不给答案",
        "category": "tutoring",
        "en_instruction": (
            "Facilitate active learning with one actionable question that asks the learner to calculate, compare, "
            "retrieve, test, explain, or inspect something relevant. Do not reveal the final answer."
        ),
        "zh_directive": (
            "提出且仅提出一个具体可操作的追问（引导学生亲手计算一步、比对符号、代入特值或检查某处边界），"
            "严禁在点拨与互动回复中直接透露最终答案！"
        ),
    },
    "diagnose_and_correct": {
        "id": "diagnose_and_correct",
        "label": "检查草稿找首错",
        "badge": "先肯定对再纠错",
        "category": "diagnosis",
        "en_instruction": (
            "Diagnose the learner's actual error from the supplied work or dialogue. Preserve correct work, "
            "identify the first material issue, explain why it matters, and provide the most useful next correction or resolution."
        ),
        "zh_directive": (
            "仔细核查学生的手写草稿或已写思路，先明确肯定并保留做对的步骤，"
            "精准找出第一处真正出错的地方，讲清为什么错，并给出下一步怎么订正。"
        ),
    },
    "mathfish_multirelation": {
        "id": "mathfish_multirelation",
        "label": "串联前后知识",
        "badge": "前置·核心·进阶",
        "category": "curriculum",
        "en_instruction": (
            "Analyze the curriculum relationship requested by the MathFish task. Distinguish direct alignment "
            "from prerequisites, neighboring skills, and later applications, and return only the requested relation format."
        ),
        "zh_directive": (
            "清晰梳理本题对应的核心考点、必备前置知识、容易混淆的相近概念以及后续综合延伸方向。"
        ),
    },
}

_MATH_HABITS_AND_AI_TEMPLATE_NOTE = (
    "数学公式排版规范：微分算子统一用直立体 \\mathrm{d}x，不等号优先用斜底 \\leqslant 与 \\geqslant，空集用 \\varnothing，"
    "向量矩阵用粗体 \\mathbf{x}，数集与期望概率用 \\mathbb{R}、\\mathbb{E}、\\mathbb{P}，方差协方差秩用 \\operatorname{Var}、\\operatorname{Cov}、\\operatorname{rank}，"
    "条件概率与集合分隔用 \\mid 而非裸竖线。"
    "当课题涉及机器学习、优化、矩阵分解、信息论或随机过程等交叉学科时，自动采用「现实系统动机与损失地形直观 → 严密数学定义与几何解释 → 分步数值演算流程 → 现代智能模型落点与非凸边界辨析」四段式脉络。"
)

OMNIEDU_MODULE_GUIDES: dict[str, str] = {
    "course": (
        "教学能力要求：每个学习单元严格遵循「唤醒前置基础 → 建立直观画面 → 规范步骤推演 → 正误反例辨析 → 变式迁移」顺序组织；"
        "用自然亲切的教师语言表达，严禁出现任何模型名、算法名、编程或软件技术词汇。"
        + _MATH_HABITS_AND_AI_TEMPLATE_NOTE
    ),
    "lesson": (
        "教学能力要求：在教学过程中明确预设「学生最容易卡壳的误区」以及教师对应的「两句话不剧透追问话术」，"
        "打通前置旧知与后续进阶应用，严禁出现任何技术栈名词。"
        + _MATH_HABITS_AND_AI_TEMPLATE_NOTE
    ),
    "ppt": (
        "教学能力要求：课件版式兼顾「直观引入」「先想后看的留白设问」「正误对比避坑」与「方法口诀收束」，"
        "所有标题与要点平实自然，严禁出现任何底层引擎或技术名词。"
    ),
    "exam": (
        "教学能力要求：严格遵循全国高考试卷命题规范（选择题 → 填空题 → 解答题），客观题每个干扰项必须对应一种真实常见错因（如漏判定义域、忘验变号、符号看反），"
        "解答题解析明确列出采分步骤与易错警示，严禁出现任何技术名词。"
        + _MATH_HABITS_AND_AI_TEMPLATE_NOTE
    ),
    "mindmap": (
        "教学能力要求：按「前置基础 → 核心概念与法则 → 易混边界与反例 → 典型题型与迁移应用」四层脉络组织分支节点，"
        "节点文字精炼直观，严禁出现任何软件或技术术语。"
    ),
    "analytics": (
        "教学能力要求：深入剖析低得分率题目背后的共性认知迷思（而非仅罗列分数），"
        "并按「基础补漏组」「易错纠偏组」「综合拓展组」给出可直接落地的分层辅导建议，严禁出现技术术语。"
    ),
    "cheatsheet": (
        "教学能力要求：速查表须兼顾「前置公式衔接」「核心判定步骤」「高频易混反例」与「考前自测追问」，方便一页温故知新。"
    ),
}


def normalize_omniedu_model_name(name: str) -> str:
    clean = str(name or "").strip()
    if not clean:
        return clean
    low = clean.lower()
    if low in OMNIEDU_SHORT_ALIASES:
        return OMNIEDU_SHORT_ALIASES[low]
    return clean


def is_omniedu_model(name: str) -> bool:
    low = str(name or "").strip().lower()
    if not low:
        return False
    if low in OMNIEDU_SHORT_ALIASES:
        return True
    return ("omniedu" in low) or ("omni-edu" in low)


def get_omniedu_task_spec(task_id: str | None) -> dict[str, str]:
    key = str(task_id or "standard").strip().lower()
    return OMNIEDU_PEDAGOGICAL_TASKS.get(key, OMNIEDU_PEDAGOGICAL_TASKS["standard"])


def get_omniedu_module_guide(module: str | None) -> str:
    key = str(module or "course").strip().lower()
    return OMNIEDU_MODULE_GUIDES.get(key, OMNIEDU_MODULE_GUIDES["course"])


def resolve_eduforge_bank_paths(base_dir: str | Path | None = None) -> tuple[Path | None, Path | None]:
    candidates: list[Path] = []
    if base_dir is not None:
        candidates.append(Path(base_dir))
    env_dir = os.getenv("EDUFORGE_SEMANTIC_BANK_DIR", "").strip()
    if env_dir:
        candidates.append(Path(env_dir))
    candidates.extend([
        Path(__file__).resolve().parents[1] / "data" / "semantic_bank",
        Path.home() / "eduforge-gpu-studio" / "deliverables" / "stage1_semantic_variants",
    ])
    for root in candidates:
        db = root / "eduforge_semantic_bank.sqlite"
        if db.is_file():
            emb = root / "eduforge_embeddings_fp16.npz"
            return db, (emb if emb.is_file() else None)
    return None, None


class EduForgeSemanticBank:
    """Fast zero-GPU hybrid (SQLite FTS5 + optional fp16 dense cosine RRF) math & pedagogy bank."""

    def __init__(self, db_path: str | Path, embeddings_npz: str | Path | None = None) -> None:
        self.db_path = Path(db_path)
        if not self.db_path.is_file():
            raise FileNotFoundError(f"EduForge semantic bank not found: {self.db_path}")
        self.embeddings_path = Path(embeddings_npz) if embeddings_npz else None
        self._item_ids: list[str] | None = None
        self._vecs: Any = None

    def metadata(self) -> dict[str, str]:
        with sqlite3.connect(str(self.db_path)) as conn:
            return {str(k): str(v) for k, v in conn.execute("SELECT key, value FROM metadata").fetchall()}

    def _ensure_embeddings(self) -> bool:
        if self._vecs is not None:
            return True
        if _np is None or self.embeddings_path is None or not self.embeddings_path.is_file():
            return False
        data = _np.load(str(self.embeddings_path), allow_pickle=False)
        self._item_ids = [str(x) for x in data["item_ids"].tolist()]
        self._vecs = data["embeddings"].astype(_np.float32)
        return True

    def search(
        self,
        query: str,
        *,
        source_type: str | None = None,
        difficulty: str | None = None,
        query_embedding: Any = None,
        top_k: int = 6,
    ) -> list[dict[str, Any]]:
        top_k = max(1, min(30, int(top_k)))
        terms = list(dict.fromkeys(_TERM_RE.findall(query or "")))[:12]
        lex_ids: list[str] = []
        if terms:
            fts_q = " OR ".join(f'"{t.replace(chr(34), "")}"' for t in terms if t.strip())
            clauses = ["items_fts MATCH ?"]
            params: list[Any] = [fts_q]
            if source_type:
                clauses.append("i.source_type = ?")
                params.append(source_type)
            if difficulty:
                clauses.append("i.difficulty = ?")
                params.append(difficulty)
            params.append(max(25, top_k * 4))
            with sqlite3.connect(str(self.db_path)) as conn:
                try:
                    rows = conn.execute(
                        f"SELECT i.item_id FROM items_fts f JOIN items i ON f.item_id = i.item_id WHERE {' AND '.join(clauses)} ORDER BY bm25(items_fts) LIMIT ?",
                        params,
                    ).fetchall()
                    lex_ids = [str(r[0]) for r in rows]
                except sqlite3.OperationalError:
                    lex_ids = []

        dense_ids: list[str] = []
        if query_embedding is not None and self._ensure_embeddings() and _np is not None:
            q = _np.asarray(query_embedding, dtype=_np.float32).reshape(-1)
            if q.shape[0] == self._vecs.shape[1]:
                nrm = float(_np.linalg.norm(q))
                if nrm > 0:
                    q = q / nrm
                sims = self._vecs @ q
                dense_ids = [self._item_ids[int(i)] for i in _np.argsort(-sims)[: max(25, top_k * 4)]]  # type: ignore[index]

        rrf: dict[str, float] = {}
        for rank, iid in enumerate(lex_ids, 1):
            rrf[iid] = rrf.get(iid, 0.0) + 1.0 / (60 + rank)
        for rank, iid in enumerate(dense_ids, 1):
            rrf[iid] = rrf.get(iid, 0.0) + 1.25 / (60 + rank)

        ranked_ids = [iid for iid, _ in sorted(rrf.items(), key=lambda kv: -kv[1])[: top_k * 2]]
        if not ranked_ids:
            return []
        placeholders = ",".join("?" for _ in ranked_ids)
        with sqlite3.connect(str(self.db_path)) as conn:
            rows = conn.execute(
                f"SELECT item_id, source_type, subject, topic, family, difficulty, title, content, meta_json FROM items WHERE item_id IN ({placeholders})",
                ranked_ids,
            ).fetchall()
        by_id = {str(r[0]): r for r in rows}
        out = []
        for iid in ranked_ids:
            r = by_id.get(iid)
            if not r:
                continue
            if source_type and r[1] != source_type:
                continue
            if difficulty and r[5] != difficulty:
                continue
            out.append({
                "item_id": r[0],
                "source_type": r[1],
                "subject": r[2],
                "topic": r[3],
                "family": r[4],
                "difficulty": r[5],
                "title": r[6],
                "content": r[7],
                "meta": json.loads(r[8] or "{}"),
                "score": round(rrf.get(iid, 0.0), 5),
            })
            if len(out) >= top_k:
                break
        return out
