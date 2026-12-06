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
        "preset_id": "eduforge-mathtutor-14b-grpo",
        "display_name": "EduForge-MathTutor-14B (SymPy-RLVR 解题与苏格拉底辅导)",
        "base_model": "Qwen/Qwen2.5-14B-Instruct",
        "served_model_name": "eduforge-mathtutor-14b",
        "protocol": "openai",
        "recommended_temperature": 0.15,
        "capabilities": ["sympy_verified_solving", "socratic_non_spoiler_tutoring", "misconception_diagnosis"],
    },
)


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
