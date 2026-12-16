"""Privacy-preserving Learning Analytics API: Local PII Desensitization + Deterministic Psychometrics + DOCX Export."""

from __future__ import annotations
from core.database import db_write_retry
import asyncio

import base64
import csv
import io
import json
import re
import time
import xml.etree.ElementTree as ET
import zipfile
from pathlib import PurePosixPath
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel

from core.database import get_conn, log_telemetry, new_id, upsert_artifact
from core.llm_gateway import extract_json_payload, sanitize_user_error, stream_llm
from core.sse import sse_event
from engines.analytics_engine import (
    SAMPLE_CSV_CONTENT,
    compute_deterministic_analytics,
    compute_analytics_async,
    desensitize_csv_text,
)
from engines.docx_compiler import compile_analytics_docx
from engines.semantic_bank import OMNIEDU_MODULE_GUIDES

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

_ANALYTICS_SYSTEM_PROMPT = (
    "你是一名资深教学诊断顾问。\n"
    "注意：所有学生个人身份信息（姓名、学号、手机号）已在本地匿名处理，且所有统计指标（均值、中位数、标准差、及格率、各题掌握率、区分度）均已精确计算完成。\n"
    + OMNIEDU_MODULE_GUIDES["analytics"]
    + """
你不得臆造任何未提供的新数值！请严格引用系统提供的统计结果，撰写教学归因诊断与分层辅导建议。

严格输出合法 JSON：
{
  "overall_diagnosis": "一段简洁专业的整体学情判断（严格引用给定均分、及格率与分布特点）",
  "weakness_attribution": "结合各小题掌握率与区分度，分析核心认知卡点与薄弱群体特征",
  "teaching_interventions": [
    "针对性课堂讲评策略1",
    "分层课后巩固建议2",
    "微格试讲改进焦点3"
  ]
}"""
)


class DesensitizePreviewReq(BaseModel):
    csv_text: str


class ParseSheetReq(BaseModel):
    filename: str = "成绩表格.xlsx"
    content_b64: str


class AnalyzeReq(BaseModel):
    title: str = "单元测验学情诊断分析报告"
    dataset_name: str = "成绩单"
    csv_text: str
    teacher_note: str = ""


class TeacherReviewReq(BaseModel):
    teacher_reviewed: bool
    teacher_note: str


@router.get("/sample-csv")
def get_sample_csv() -> dict[str, Any]:
    return {
        "ok": True,
        "dataset_name": "高二数学导数与极值单元测验_48人明细",
        "csv_text": SAMPLE_CSV_CONTENT.strip(),
    }


@router.get("/reports")
def list_analytics_reports() -> JSONResponse:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM analytics_reports ORDER BY updated_at DESC").fetchall()
    reports = []
    for r in rows:
        d = dict(r)
        d["stats"] = json.loads(d.pop("stats_json") or "{}")
        d["ai_narrative"] = json.loads(d.pop("ai_narrative_json") or "{}")
        d["desensitize_summary"] = json.loads(d.pop("desensitize_summary_json") or "{}")
        d["teacher_reviewed"] = bool(d["teacher_reviewed"])
        reports.append(d)
    # Build the response in this synchronous route's worker thread.
    return JSONResponse({"ok": True, "reports": reports})


def _col_letters_to_index(cell_ref: str) -> int | None:
    m = re.match(r"^([A-Za-z]+)", (cell_ref or "").strip())
    if not m:
        return None
    idx = 0
    for ch in m.group(1).upper():
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def _extract_si_text(elem: ET.Element) -> str:
    parts: list[str] = []
    for child in elem:
        local = child.tag.rsplit("}", 1)[-1]
        if local == "rPh":
            continue
        if local == "t":
            parts.append(child.text or "")
        elif local == "r":
            for sub in child:
                if sub.tag.rsplit("}", 1)[-1] == "t":
                    parts.append(sub.text or "")
    return "".join(parts)


def _read_zip_member_bounded(zf: zipfile.ZipFile, member_name: str, max_bytes: int) -> bytes:
    with zf.open(member_name) as fp:
        chunk = fp.read(max_bytes + 1)
    if len(chunk) > max_bytes:
        raise ValueError("表格内容体积超出安全限制")
    return chunk


def _parse_xlsx_bytes_to_csv(raw_bytes: bytes) -> tuple[str, int]:
    max_uncompressed = 24 * 1024 * 1024
    if raw_bytes[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise ValueError("该表格已设置打开密码或为旧版格式，请另存为未加密的 .xlsx 电子表格后导入")
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise ValueError("无法读取该表格文件，请确认文件未损坏且未设置打开密码") from exc

    with zf:
        names = set(zf.namelist())
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(_read_zip_member_bounded(zf, "xl/sharedStrings.xml", max_uncompressed))
            for si in ss_root:
                if si.tag.rsplit("}", 1)[-1] == "si":
                    shared_strings.append(_extract_si_text(si))

        sheet_path = ""
        if "xl/workbook.xml" in names and "xl/_rels/workbook.xml.rels" in names:
            try:
                wb_root = ET.fromstring(_read_zip_member_bounded(zf, "xl/workbook.xml", 2 * 1024 * 1024))
                rels_root = ET.fromstring(_read_zip_member_bounded(zf, "xl/_rels/workbook.xml.rels", 2 * 1024 * 1024))
                rel_map: dict[str, str] = {}
                for rel in rels_root:
                    rid = rel.attrib.get("Id")
                    target = rel.attrib.get("Target", "")
                    if rid and target:
                        norm = target.lstrip("/")
                        if not norm.startswith("xl/"):
                            norm = str(PurePosixPath("xl") / norm)
                        rel_map[rid] = norm
                for el in wb_root.iter():
                    if el.tag.rsplit("}", 1)[-1] == "sheet":
                        for attr_k, attr_v in el.attrib.items():
                            if attr_k.endswith("id") and attr_v in rel_map and rel_map[attr_v] in names:
                                sheet_path = rel_map[attr_v]
                                break
                        if sheet_path:
                            break
            except Exception:
                sheet_path = ""

        if not sheet_path:
            candidates = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
            if not candidates:
                raise ValueError("表格中未找到有效的工作表数据")
            sheet_path = candidates[0]

        ws_root = ET.fromstring(_read_zip_member_bounded(zf, sheet_path, max_uncompressed))

    rows_out: list[list[str]] = []
    max_cols = 0
    for row_el in ws_root.iter():
        if row_el.tag.rsplit("}", 1)[-1] != "row":
            continue
        row_cells: dict[int, str] = {}
        cursor_col = 0
        for c_el in row_el:
            if c_el.tag.rsplit("}", 1)[-1] != "c":
                continue
            ref_idx = _col_letters_to_index(c_el.attrib.get("r", ""))
            col_idx = ref_idx if ref_idx is not None else cursor_col
            cursor_col = col_idx + 1
            c_type = c_el.attrib.get("t", "")
            val_str = ""
            if c_type == "inlineStr":
                for sub in c_el:
                    if sub.tag.rsplit("}", 1)[-1] == "is":
                        val_str = _extract_si_text(sub)
                        break
            else:
                v_text = ""
                for sub in c_el:
                    if sub.tag.rsplit("}", 1)[-1] == "v" and sub.text is not None:
                        v_text = sub.text
                        break
                if c_type == "s":
                    if v_text.strip().isdigit():
                        s_idx = int(v_text.strip())
                        if 0 <= s_idx < len(shared_strings):
                            val_str = shared_strings[s_idx]
                elif c_type == "b":
                    val_str = "TRUE" if v_text.strip() == "1" else "FALSE"
                elif c_type == "e":
                    val_str = ""
                else:
                    raw_v = v_text.strip()
                    if re.fullmatch(r"-?\d+\.0+", raw_v):
                        val_str = raw_v.split(".", 1)[0]
                    else:
                        val_str = raw_v
            row_cells[col_idx] = val_str.replace("\r\n", " ").replace("\n", " ").strip()

        if not row_cells:
            continue
        last_col = max(row_cells.keys())
        dense = [row_cells.get(i, "") for i in range(last_col + 1)]
        while dense and not dense[-1]:
            dense.pop()
        if any(cell != "" for cell in dense):
            rows_out.append(dense)
            max_cols = max(max_cols, len(dense))

    if len(rows_out) < 2 or max_cols < 2:
        raise ValueError("成绩表格中未检测到有效的表头与学生得分行")

    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    for r in rows_out:
        padded = r + [""] * (max_cols - len(r))
        writer.writerow(padded)
    return buf.getvalue().strip(), len(rows_out) - 1


def _decode_text_table_to_csv(raw_bytes: bytes) -> tuple[str, int]:
    text = ""
    for enc in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            text = raw_bytes.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if not text.strip():
        raise ValueError("表格文件内容为空")
    first_line = text.strip().splitlines()[0]
    delimiter = "\t" if ("\t" in first_line and "," not in first_line) else ","
    reader = list(csv.reader(io.StringIO(text), delimiter=delimiter))
    clean_rows = [[c.strip() for c in row] for row in reader if any(c.strip() for c in row)]
    if len(clean_rows) < 2:
        raise ValueError("成绩表格中未检测到有效的表头与学生得分行")
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    for r in clean_rows:
        writer.writerow(r)
    return buf.getvalue().strip(), len(clean_rows) - 1


@router.post("/parse-sheet")
def parse_uploaded_score_sheet(req: ParseSheetReq) -> dict[str, Any]:
    fname = (req.filename or "成绩表格").strip()
    if fname.lower().endswith(".xls"):
        raise HTTPException(status_code=400, detail="暂不支持旧版 .xls 格式，请另存为 .xlsx 电子表格后导入")
    b64_str = (req.content_b64 or "").strip()
    if "," in b64_str and b64_str.lower().startswith("data:"):
        b64_str = b64_str.split(",", 1)[1]
    try:
        raw_bytes = base64.b64decode(b64_str, validate=False)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="表格文件内容读取失败") from exc

    if not raw_bytes:
        raise HTTPException(status_code=400, detail="上传的表格文件为空")
    if len(raw_bytes) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="单个成绩表格请控制在 8MB 以内")

    try:
        is_zip = raw_bytes[:4] == b"PK\x03\x04" or fname.lower().endswith(".xlsx")
        if is_zip:
            csv_text, row_count = _parse_xlsx_bytes_to_csv(raw_bytes)
        else:
            csv_text, row_count = _decode_text_table_to_csv(raw_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail="无法解析该表格，请确认文件包含完整的表头与成绩数据") from exc

    dataset_stem = re.sub(r"\.[^.]+$", "", fname).strip() or "导入成绩单"
    return {
        "ok": True,
        "dataset_name": dataset_stem,
        "csv_text": csv_text,
        "row_count": row_count,
    }


@router.post("/desensitize-preview")
async def preview_desensitize(req: DesensitizePreviewReq) -> dict[str, Any]:
    try:
        res = await asyncio.to_thread(desensitize_csv_text,req.csv_text)
        return {
            "ok": True,
            "student_count": res["student_count"],
            "dropped_columns": res["dropped_columns"],
            "masked_columns": res["masked_columns"],
            "redacted_fields_count": res["redacted_fields_count"],
            "sample_before": res["sample_before"],
            "sample_after": res["sample_after"],
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/analyze")
async def analyze_scores_stream(req: AnalyzeReq) -> StreamingResponse:
    async def event_gen():
        t0 = time.time()
        try:
            yield sse_event("stage", {"stage": "desensitizing", "message": "正在执行本地姓名学号自动脱敏…"})
            desens = await asyncio.to_thread(desensitize_csv_text,req.csv_text)
            report_id = new_id("ana")

            yield sse_event("stage", {"stage": "computing", "message": "正在计算分数分布与区分度指标…"})
            stats = await compute_analytics_async(desens, report_id)

            yield sse_event("stage", {"stage": "diagnosing", "message": "正在生成薄弱点分析与教学建议…"})
            prompt = (
                f"报告标题：{req.title}\n"
                f"脱敏统计事实（已确定性计算）：\n"
                f"- 有效样本 N = {stats['student_count']}，满分 = {stats['full_score']}\n"
                f"- 核心统计：{json.dumps(stats['summary'], ensure_ascii=False)}\n"
                f"- 分数段分布：{json.dumps(stats['distribution'], ensure_ascii=False)}\n"
                f"- 小题与知识点掌握率：{json.dumps(stats['item_metrics'], ensure_ascii=False)}\n"
                f"- 重点关注（低于及格线）人数：{stats['cohorts']['attention_count']} 名\n"
            )

            full_text = ""
            async for chunk in stream_llm(system_prompt=_ANALYTICS_SYSTEM_PROMPT, user_prompt=prompt, role_hint="pedagogy"):
                if chunk["type"] == "thinking":
                    yield sse_event("thinking", {"delta": chunk["delta"]})
                elif chunk["type"] == "text":
                    yield sse_event("text", {"delta": chunk["delta"]})
                elif chunk["type"] == "done":
                    full_text = chunk["text"]

            narrative = extract_json_payload(full_text)
            desens_meta = {k: v for k, v in desens.items() if k != "masked_csv"}
            report_obj = {
                "id": report_id,
                "title": req.title,
                "dataset_name": req.dataset_name,
                "stats": stats,
                "ai_narrative": narrative,
                "desensitize_summary": desens_meta,
                "teacher_reviewed": False,
                "teacher_note": req.teacher_note,
            }
            docx_path = await asyncio.to_thread(compile_analytics_docx,report_obj, report_id)
            art = await asyncio.to_thread(upsert_artifact,
                None,
                title=f"学情报告：{req.title}",
                category="docx_analytics",
                module="analytics",
                filename=docx_path.name,
                file_path=str(docx_path),
                mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                size_bytes=docx_path.stat().st_size,
                verified_status="needs_review",
                meta={"report_id": report_id},
            )
            now = time.time()
            @db_write_retry
            def _db_task_383():
                with get_conn() as conn:
                    conn.execute(
                        """
                        INSERT INTO analytics_reports (id, title, dataset_name, stats_json, ai_narrative_json, desensitize_summary_json, teacher_reviewed, teacher_note, artifact_id, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
                        """,
                        (
                            report_id,
                            req.title,
                            req.dataset_name,
                            json.dumps(stats, ensure_ascii=False),
                            json.dumps(narrative, ensure_ascii=False),
                            json.dumps(desens_meta, ensure_ascii=False),
                            req.teacher_note,
                            art["id"],
                            now,
                            now,
                        ),
                    )
            await asyncio.to_thread(_db_task_383)

            duration_ms = int((time.time() - t0) * 1000)
            await asyncio.to_thread(log_telemetry,"analytics", "analyze", duration_ms=duration_ms, verified_ok=True)
            report_obj["artifact_id"] = art["id"]
            yield sse_event("result", {"report": report_obj, "artifact": art, "duration_ms": duration_ms})
        except Exception as exc:
            await asyncio.to_thread(log_telemetry,"analytics", "analyze_error", verified_ok=False, meta={"error": str(exc)})
            yield sse_event("error", {"message": f"学情诊断失败：{sanitize_user_error(exc)}"})

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@router.put("/{report_id}/review")
async def teacher_sign_off_report(report_id: str, req: TeacherReviewReq) -> dict[str, Any]:
    def _load_report():
        with get_conn() as conn:
            row = conn.execute("SELECT * FROM analytics_reports WHERE id = ?", (report_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="学情报告不存在")
            return dict(row)
    row = await asyncio.to_thread(_load_report)
    report_obj = {
        "id": report_id,
        "title": row["title"],
        "stats": json.loads(row["stats_json"] or "{}"),
        "ai_narrative": json.loads(row["ai_narrative_json"] or "{}"),
        "desensitize_summary": json.loads(row["desensitize_summary_json"] or "{}"),
        "teacher_reviewed": req.teacher_reviewed,
        "teacher_note": req.teacher_note,
    }
    docx_path = await asyncio.to_thread(compile_analytics_docx,report_obj, report_id)
    art = await asyncio.to_thread(upsert_artifact,
        row["artifact_id"] or None,
        title=f"学情报告：{row['title']}",
        category="docx_analytics",
        module="analytics",
        filename=docx_path.name,
        file_path=str(docx_path),
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size_bytes=docx_path.stat().st_size,
        verified_status="verified" if req.teacher_reviewed else "needs_review",
        meta={"report_id": report_id},
    )
    @db_write_retry
    def _save_review():
        with get_conn() as conn:
            conn.execute(
                """
                UPDATE analytics_reports SET teacher_reviewed = ?, teacher_note = ?, artifact_id = ?, updated_at = ?
                WHERE id = ?
                """,
                (1 if req.teacher_reviewed else 0, req.teacher_note, art["id"], time.time(), report_id),
            )
    await asyncio.to_thread(_save_review)
    await asyncio.to_thread(log_telemetry,"analytics", "teacher_review", verified_ok=True, human_edited=True)
    return {"ok": True, "artifact": art, "teacher_reviewed": req.teacher_reviewed}


def _delete_analytics_report_row(report_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT id, artifact_id FROM analytics_reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="学情报告不存在")
        art_ids = {str(row["artifact_id"])} if row["artifact_id"] else set()
        for a_row in conn.execute("SELECT id, meta_json FROM artifacts WHERE module = 'analytics'").fetchall():
            try:
                meta = json.loads(a_row["meta_json"] or "{}")
                if meta.get("report_id") == report_id:
                    art_ids.add(str(a_row["id"]))
            except Exception:
                pass
        conn.execute("DELETE FROM analytics_reports WHERE id = ?", (report_id,))
        for aid in art_ids:
            conn.execute("DELETE FROM artifacts WHERE id = ?", (aid,))
    log_telemetry("analytics", "delete_report", verified_ok=True, meta={"report_id": report_id})
    return {"ok": True, "deleted_id": report_id, "deleted_artifacts": list(art_ids)}


@router.delete("/reports/{report_id}")
def delete_analytics_report_by_reports_path(report_id: str) -> dict[str, Any]:
    return _delete_analytics_report_row(report_id)


@router.delete("/{report_id}")
def delete_analytics_report_direct(report_id: str) -> dict[str, Any]:
    return _delete_analytics_report_row(report_id)

