"""Publication-grade Chinese educational vector PDF compiler powered by PyMuPDF (MuPDF Story & SVG engine)."""

from __future__ import annotations

import html
import io
import json
import re
from pathlib import Path
from typing import Any, Callable

import pymupdf

from core.config import EXPORTS_DIR
from core.database import get_artifact, get_conn
from engines.docx_compiler import _normalize_latex_in_str, _safe_filename

_SUPERSCRIPT_MAP = str.maketrans("0123456789+-=()n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ")
_SUBSCRIPT_MAP = str.maketrans("0123456789+-=()aeioruvxijkmn", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑᵢₒᵣᵤᵥₓᵢⱼₖₘₙ")


def _clean_pdf_math(raw: Any) -> str:
    """Convert LaTeX expressions into clean, textbook-grade Unicode mathematical text with zero raw $ or \\macros."""
    text = _normalize_latex_in_str(str(raw or ""))
    text = text.replace(r"\leqslant", "⩽").replace(r"\geqslant", "⩾")
    text = re.sub(r"\\operatorname\*?\s*\{([^{}]*)\}", r"\1", text)
    text = re.sub(r"\^\{([0-9+\-=()n]+)\}", lambda m: m.group(1).translate(_SUPERSCRIPT_MAP), text)
    text = re.sub(r"\^([0-9n])", lambda m: m.group(1).translate(_SUPERSCRIPT_MAP), text)
    text = re.sub(r"_\{([0-9+\-=()aeioruvxijkmn]+)\}", lambda m: m.group(1).translate(_SUBSCRIPT_MAP), text)
    text = re.sub(r"\b([a-zA-Z])_([0-9ijkmn])\b", lambda m: m.group(1) + m.group(2).translate(_SUBSCRIPT_MAP), text)
    text = re.sub(r"\\[a-zA-Z]+", "", text)
    return text.replace("{", "").replace("}", "").strip()


def _esc(raw: Any) -> str:
    return html.escape(_clean_pdf_math(raw))


_BASE_STORY_CSS = """
body {
  font-family: "Microsoft YaHei", "SimSun", sans-serif;
  font-size: 10.2pt;
  line-height: 1.62;
  color: #181a1f;
}
h1 {
  font-size: 18pt;
  font-weight: bold;
  color: #181a1f;
  margin-top: 2pt;
  margin-bottom: 6pt;
}
h2 {
  font-size: 12.5pt;
  font-weight: bold;
  color: #263554;
  margin-top: 12pt;
  margin-bottom: 5pt;
  border-bottom: 1pt solid #dce2ec;
  padding-bottom: 3pt;
}
h3 {
  font-size: 11pt;
  font-weight: bold;
  color: #181a1f;
  margin-top: 8pt;
  margin-bottom: 3pt;
}
p {
  margin-top: 3pt;
  margin-bottom: 5pt;
}
ul, ol {
  margin-top: 3pt;
  margin-bottom: 6pt;
  padding-left: 16pt;
}
li {
  margin-bottom: 3pt;
}
table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 6pt;
  margin-bottom: 10pt;
  font-size: 9.4pt;
}
th {
  background-color: #eef2f8;
  color: #1e293b;
  font-weight: bold;
  border: 0.75pt solid #cbd5e1;
  padding: 5pt 6pt;
  text-align: left;
}
td {
  border: 0.75pt solid #d8dee9;
  padding: 5pt 6pt;
  vertical-align: top;
}
.callout {
  background-color: #f6f8fc;
  border-left: 3pt solid #3b4f7d;
  padding: 7pt 10pt;
  margin-top: 6pt;
  margin-bottom: 8pt;
}
.callout-crimson {
  background-color: #fdf3f2;
  border-left: 3pt solid #b3002d;
  padding: 7pt 10pt;
  margin-top: 6pt;
  margin-bottom: 8pt;
}
.callout-warn {
  background-color: #fef8ec;
  border-left: 3pt solid #b45309;
  padding: 6pt 9pt;
  margin-top: 5pt;
  margin-bottom: 7pt;
}
.muted {
  color: #64748b;
  font-size: 9pt;
}
"""


def _render_story_to_pdf_bytes(
    html_body: str,
    *,
    extra_css: str = "",
    left_margin: float = 50.0,
    right_margin: float = 44.0,
    top_margin: float = 46.0,
    bottom_margin: float = 48.0,
    footer_prefix: str = "知学工作台 · 标准排版文档",
    decorate_page: Callable[[pymupdf.Page, int, int], None] | None = None,
) -> bytes:
    full_html = f"<!DOCTYPE html><html><head><meta charset='utf-8'></head><body>{html_body}</body></html>"
    story = pymupdf.Story(html=full_html, user_css=_BASE_STORY_CSS + "\n" + extra_css)
    mediabox = pymupdf.paper_rect("a4")
    where = pymupdf.Rect(
        left_margin,
        top_margin,
        mediabox.width - right_margin,
        mediabox.height - bottom_margin,
    )

    raw_buf = io.BytesIO()
    writer = pymupdf.DocumentWriter(raw_buf)
    more = True
    guard = 0
    while more and guard < 120:
        guard += 1
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
    writer.close()

    doc = pymupdf.open("pdf", raw_buf.getvalue())
    total_pages = len(doc)
    for idx, page in enumerate(doc):
        if decorate_page is not None:
            decorate_page(page, idx + 1, total_pages)
        footer_rect = pymupdf.Rect(left_margin, mediabox.height - 32, mediabox.width - right_margin, mediabox.height - 12)
        footer_txt = f"{footer_prefix}    第 {idx + 1} 页（共 {total_pages} 页）"
        page.insert_htmlbox(
            footer_rect,
            f"<div style='text-align:center;font-size:8.5pt;color:#64748b;font-family:sans-serif;'>{html.escape(footer_txt)}</div>",
        )

    doc.subset_fonts()
    pdf_bytes = doc.tobytes(garbage=4, deflate=True)
    doc.close()
    return pdf_bytes


def _draw_gaokao_seal_spine(page: pymupdf.Page, variant: str, grade_level: str) -> None:
    """Draw authentic Chinese National Gaokao vertical dashed 密封线 spine along the left margin."""
    h = page.rect.height
    shape = page.new_shape()
    shape.draw_line(pymupdf.Point(44, 34), pymupdf.Point(44, h - 34))
    shape.finish(color=(0.42, 0.45, 0.50), width=0.9, dashes="[4 3] 0")
    shape.commit()

    spine_rect = pymupdf.Rect(8, 42, 40, h - 42)
    if variant == "student":
        line_text = "学校：________  班级：______  姓名：______  准考证号：__________    — — 密 — 封 — 线 — 内 — 不 — 要 — 答 — 题 — —"
    else:
        line_text = f"命题与评分标准核验卷 · {grade_level}    — — 密 — 封 — 线 · 参 考 答 案 与 采 分 点 细 则 — —"
    page.insert_htmlbox(
        spine_rect,
        f"<div style='font-size:8pt;color:#64748b;text-align:center;line-height:1.35;'>{html.escape(line_text)}</div>",
        rotate=90,
    )


def _group_gaokao_sections(questions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cn_nums = ["一", "二", "三", "四", "五", "六"]
    choices: list[tuple[int, dict[str, Any]]] = []
    blanks: list[tuple[int, dict[str, Any]]] = []
    frees: list[tuple[int, dict[str, Any]]] = []
    for idx, q in enumerate(questions):
        qtype = str(q.get("type") or "")
        opts = q.get("options") or []
        if "选" in qtype or len(opts) >= 2:
            choices.append((idx, q))
        elif "填" in qtype:
            blanks.append((idx, q))
        else:
            frees.append((idx, q))

    sections: list[dict[str, Any]] = []
    sec_i = 0
    if choices:
        sc = sum(int(q.get("score") or 5) for _, q in choices)
        cn = cn_nums[sec_i]
        sec_i += 1
        sections.append({
            "cn": cn,
            "kind": "choice",
            "score": sc,
            "volume": "第Ⅰ卷（选择题）",
            "heading": f"{cn}、选择题：本题共 {len(choices)} 小题，共 {sc} 分。在每小题给出的选项中，选出符合题目要求的一项。",
            "items": choices,
        })
    non_choice_started = False
    if blanks:
        sc = sum(int(q.get("score") or 5) for _, q in blanks)
        cn = cn_nums[sec_i]
        sec_i += 1
        sections.append({
            "cn": cn,
            "kind": "blank",
            "score": sc,
            "volume": "第Ⅱ卷（非选择题）" if not non_choice_started else "",
            "heading": f"{cn}、填空题：本题共 {len(blanks)} 小题，共 {sc} 分。请将答案填在题中横线上。",
            "items": blanks,
        })
        non_choice_started = True
    if frees:
        sc = sum(int(q.get("score") or 12) for _, q in frees)
        cn = cn_nums[sec_i]
        sec_i += 1
        sections.append({
            "cn": cn,
            "kind": "free",
            "score": sc,
            "volume": "第Ⅱ卷（非选择题）" if not non_choice_started else "",
            "heading": f"{cn}、解答题：本题共 {len(frees)} 小题，共 {sc} 分。解答应写出文字说明、证明过程或演算步骤。",
            "items": frees,
        })
    return sections


def compile_exam_pdf(
    exam_data: dict[str, Any],
    subject: str = "高中数学",
    grade_level: str = "高二年级",
    variant: str = "student",
    output_path: Path | None = None,
) -> bytes:
    """Compile authentic National Gaokao Exam Sheet (.pdf) for student or teacher solution variant."""
    title = _clean_pdf_math(exam_data.get("title") or "标准诊断试卷")
    questions = list(exam_data.get("questions") or [])
    total_score = exam_data.get("total_score") or sum(int(q.get("score") or 5) for q in questions)
    duration = exam_data.get("duration_minutes") or 45
    clean_subj = _clean_pdf_math(subject or "高中数学")
    spaced_subj = "  ".join(list(clean_subj)) if len(clean_subj) <= 4 else clean_subj
    sections = _group_gaokao_sections(questions)

    parts: list[str] = []
    badge_right = (
        f"{_esc(grade_level)} · 标准考试原卷"
        if variant == "student"
        else f"教师解析与评分细则卷 · {total_score} 分 / {duration} 分钟"
    )
    parts.append(
        f"<table style='border:none;margin:0 0 4pt 0;'><tr>"
        f"<td style='border:none;padding:0;font-weight:bold;font-size:10.5pt;'>绝密 ★ 启用前</td>"
        f"<td style='border:none;padding:0;text-align:right;font-size:9pt;color:#475569;'>{badge_right}</td>"
        f"</tr></table>"
    )
    heading_suffix = "" if variant == "student" else "（参考答案与评分标准）"
    parts.append(
        f"<div style='text-align:center;margin-bottom:8pt;'>"
        f"<div style='font-size:12pt;font-weight:bold;color:#334155;'>{html.escape(title)}</div>"
        f"<div style='font-size:20pt;font-weight:bold;margin:3pt 0;'>{html.escape(spaced_subj + heading_suffix)}</div>"
        f"<div style='font-size:9.2pt;color:#475569;'>本试卷共 {len(questions)} 题，满分 {total_score} 分。考试用时 {duration} 分钟。</div>"
        f"</div>"
    )

    if variant == "student":
        parts.append(
            "<div style='border:0.8pt solid #94a3b8;padding:6pt 9pt;font-size:8.8pt;background-color:#f8fafc;margin-bottom:8pt;'>"
            "<b>注意事项：</b><br/>"
            "1. 答卷前，考生务必将自己的姓名、班级和准考证号填写在密封线内及答题卡指定位置上。<br/>"
            "2. 回答选择题时，选出每小题答案后，用铅笔把答题卡上对应题目的答案标号涂黑；回答非选择题时，将答案写在答题区域内。<br/>"
            "3. 考试结束后，将本试卷和答题卡一并交回。"
            "</div>"
        )
        ths = "".join(f"<th style='text-align:center;'>{s['cn']}（{s['score']}分）</th>" for s in sections)
        tds = "".join("<td style='height:18pt;'>&nbsp;</td>" for _ in sections)
        parts.append(
            f"<table><tr><th style='text-align:center;'>题号</th>{ths}"
            f"<th style='text-align:center;'>总分（{total_score}分）</th><th style='text-align:center;'>核分人</th></tr>"
            f"<tr><td style='text-align:center;font-weight:bold;'>得分</td>{tds}<td>&nbsp;</td><td>&nbsp;</td></tr></table>"
        )
    else:
        rows = []
        for idx, q in enumerate(questions):
            rows.append(
                f"<tr><td><b>第 {idx + 1} 题</b></td>"
                f"<td>{_esc(q.get('type') or '综合题')}</td>"
                f"<td>{_esc(q.get('knowledge_point') or '核心考点')}</td>"
                f"<td>{_esc(q.get('difficulty') or '中档')} · {q.get('score', 5)}分</td></tr>"
            )
        parts.append(
            "<div style='font-weight:bold;font-size:10pt;color:#3b4f7d;margin-bottom:3pt;'>双向细目与命制核验表</div>"
            "<table><tr><th>题号</th><th>题型</th><th>考查知识点</th><th>难度与分值</th></tr>"
            + "".join(rows)
            + "</table>"
        )

    for sec in sections:
        if sec["volume"]:
            parts.append(
                f"<div style='text-align:center;font-weight:bold;font-size:11.5pt;border-top:1.2pt solid #181a1f;"
                f"border-bottom:0.7pt solid #cbd5e1;padding:4pt 0;margin:10pt 0 6pt 0;'>{html.escape(sec['volume'])}</div>"
            )
        parts.append(f"<div style='font-weight:bold;font-size:10.2pt;margin:6pt 0;'>{html.escape(sec['heading'])}</div>")

        for g_idx, q in sec["items"]:
            sc = int(q.get("score") or 5)
            score_prefix = f"（本小题满分 {sc} 分）" if sec["kind"] == "free" else ""
            stem = _esc(q.get("stem") or "").replace("____", "__________")
            parts.append(f"<p style='margin-top:6pt;margin-bottom:4pt;'><b>{g_idx + 1}.</b> {score_prefix}{stem}</p>")

            opts = [_esc(o) for o in (q.get("options") or []) if str(o).strip()]
            if opts:
                max_len = max(len(o) for o in opts)
                if max_len <= 13 and len(opts) == 4:
                    row_cells = "".join(f"<td style='border:none;padding:2pt 4pt;width:25%;'>{o}</td>" for o in opts)
                    parts.append(f"<table style='border:none;margin:2pt 0 4pt 10pt;'><tr>{row_cells}</tr></table>")
                elif max_len <= 26 and len(opts) >= 2:
                    rows_opt = []
                    for i in range(0, len(opts), 2):
                        c1 = opts[i]
                        c2 = opts[i + 1] if i + 1 < len(opts) else ""
                        rows_opt.append(
                            f"<tr><td style='border:none;padding:2pt 6pt;width:50%;'>{c1}</td>"
                            f"<td style='border:none;padding:2pt 6pt;width:50%;'>{c2}</td></tr>"
                        )
                    parts.append(f"<table style='border:none;margin:2pt 0 4pt 10pt;'>{''.join(rows_opt)}</table>")
                else:
                    for o in opts:
                        parts.append(f"<p style='margin:1pt 0 1pt 14pt;'>{o}</p>")

            if variant == "student":
                if sec["kind"] == "free":
                    parts.append("<div style='height:82pt;'>&nbsp;</div>")
            else:
                ans = _esc(q.get("answer") or "略")
                ana = _esc(q.get("analysis") or q.get("explanation") or "")
                intent = _esc(q.get("design_intent") or "")
                parts.append(
                    f"<div class='callout-crimson'>"
                    f"<div><b style='color:#b3002d;'>【答案】</b> {ans}</div>"
                    f"<div style='margin-top:3pt;'><b style='color:#b3002d;'>【解】</b> {ana}</div>"
                    f"<div style='text-align:right;font-size:8.8pt;color:#64748b;margin-top:3pt;'>………………（{sc} 分） ◇</div>"
                    + (f"<div class='muted' style='margin-top:2pt;'>命题说明：{intent}</div>" if intent else "")
                    + "</div>"
                )

    pdf_bytes = _render_story_to_pdf_bytes(
        "\n".join(parts),
        left_margin=56.0,
        right_margin=40.0,
        footer_prefix=f"{clean_subj}试题",
        decorate_page=lambda pg, idx, tot: _draw_gaokao_seal_spine(pg, variant, grade_level),
    )
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


def compile_lesson_pdf(
    lesson_data: dict[str, Any],
    subject: str = "高中数学",
    grade_level: str = "高二年级",
    lesson_type: str = "45分钟标准新授课",
    output_path: Path | None = None,
) -> bytes:
    """Compile structured Academic Lesson Plan into vector A4 PDF."""
    title = _clean_pdf_math(lesson_data.get("title") or "标准教学设计")
    is_math_ai = any(k in f"{subject} {title}" for k in ("人工智能", "机器学习", "优化", "矩阵", "信息熵", "随机过程", "数据"))
    accent = "#b3002d" if is_math_ai else "#3b4f7d"

    parts: list[str] = [
        f"<div style='border-bottom:2pt solid {accent};padding-bottom:6pt;margin-bottom:10pt;'>"
        f"<div style='font-size:9pt;color:{accent};font-weight:bold;'>{_esc(subject)} · {_esc(grade_level)} · {_esc(lesson_type)}</div>"
        f"<h1>{html.escape(title)}</h1>"
        f"</div>"
    ]

    objs = lesson_data.get("objectives") or []
    if isinstance(objs, list) and objs:
        parts.append("<h2>一、核心素养与教学目标</h2><ul>" + "".join(f"<li>{_esc(x)}</li>" for x in objs) + "</ul>")
    elif isinstance(objs, dict) and objs:
        parts.append("<h2>一、核心素养与三维教学目标</h2><table><tr><th style='width:24%;'>目标维度</th><th>达成要求</th></tr>")
        for key, label in [("knowledge", "知识与技能"), ("process", "过程与方法"), ("emotion", "学科素养与价值")]:
            val = objs.get(key)
            if val:
                txt = "；".join(_esc(x) for x in val) if isinstance(val, list) else _esc(val)
                parts.append(f"<tr><td><b>{label}</b></td><td>{txt}</td></tr>")
        parts.append("</table>")

    if lesson_data.get("learner_analysis"):
        parts.append(f"<h2>二、学情与认知起点分析</h2><p>{_esc(lesson_data['learner_analysis'])}</p>")

    kp = lesson_data.get("key_points") or ""
    dp = lesson_data.get("difficult_points") or ""
    if kp or dp:
        parts.append("<h2>三、教学重难点剖析</h2>")
        if kp:
            kp_txt = "；".join(_esc(x) for x in kp) if isinstance(kp, list) else _esc(kp)
            parts.append(f"<div class='callout'><b>教学重点：</b>{kp_txt}</div>")
        if dp:
            dp_txt = "；".join(_esc(x) for x in dp) if isinstance(dp, list) else _esc(dp)
            parts.append(f"<div class='callout-warn'><b>教学难点：</b>{dp_txt}</div>")

    stages = lesson_data.get("teaching_steps") or lesson_data.get("teaching_stages") or lesson_data.get("stages") or []
    if stages:
        parts.append(
            "<h2>四、课堂教学推进流程</h2>"
            "<table><tr><th style='width:18%;'>教学环节</th><th style='width:34%;'>教师引导与设问</th>"
            "<th style='width:28%;'>学生活动</th><th style='width:20%;'>设计意图</th></tr>"
        )
        for st in stages:
            st_name = _esc(st.get("phase") or st.get("stage_name") or st.get("title") or "课堂环节")
            dur = st.get("duration") or st.get("duration_minutes") or ""
            dur_str = f"<br/><span class='muted'>{_esc(dur)}</span>" if dur else ""
            parts.append(
                f"<tr><td><b>{st_name}</b>{dur_str}</td>"
                f"<td>{_esc(st.get('teacher_activity') or '')}</td>"
                f"<td>{_esc(st.get('student_activity') or '')}</td>"
                f"<td>{_esc(st.get('design_intent') or '')}</td></tr>"
            )
        parts.append("</table>")

    bb = lesson_data.get("blackboard_design")
    if isinstance(bb, str) and bb.strip():
        bb_lines = "<br/>".join(_esc(ln) for ln in bb.splitlines() if ln.strip())
        parts.append(f"<h2>五、结构化板书提纲</h2><div class='callout'>{bb_lines}</div>")
    elif isinstance(bb, dict) and (bb.get("left_outline") or bb.get("right_derivation") or bb.get("main_board")):
        left_items = bb.get("left_outline") or bb.get("main_board") or []
        right_items = bb.get("right_derivation") or bb.get("auxiliary_board") or []
        l_html = "<br/>".join(f"• {_esc(x)}" for x in left_items) if isinstance(left_items, list) else _esc(left_items)
        r_html = "<br/>".join(f"• {_esc(x)}" for x in right_items) if isinstance(right_items, list) else _esc(right_items)
        parts.append(
            "<h2>五、结构化板书设计</h2>"
            f"<table><tr><th style='width:50%;'>主板书（概念脉络与定理）</th><th style='width:50%;'>副板书（推演示范与反例警示）</th></tr>"
            f"<tr><td>{l_html}</td><td>{r_html}</td></tr></table>"
        )

    exs = lesson_data.get("exercises") or []
    if isinstance(exs, list) and exs:
        parts.append("<h2>六、分层随堂巩固练习</h2>")
        for idx, ex in enumerate(exs):
            parts.append(
                f"<p><b>{idx + 1}. 【{_esc(ex.get('tier') or '巩固')}】</b>{_esc(ex.get('question') or '')}</p>"
                + (f"<div class='callout'><b>解析：</b>{_esc(ex.get('solution'))}</div>" if ex.get("solution") else "")
            )

    hw = lesson_data.get("homework") or lesson_data.get("after_class_reflection")
    if hw:
        hw_txt = "<br/>".join(f"• {_esc(x)}" for x in hw) if isinstance(hw, list) else _esc(hw)
        parts.append(f"<h2>五、分层作业与课后延伸</h2><div class='callout'>{hw_txt}</div>")

    pdf_bytes = _render_story_to_pdf_bytes("\n".join(parts), footer_prefix=f"{_clean_pdf_math(subject)} · 教学设计方案")
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


def compile_ppt_pdf(slides: list[dict[str, Any]], output_path: Path | None = None) -> bytes:
    """Compile 16:9 Widescreen AI-illustrated SVG slides directly into a multi-page vector PDF."""
    out_doc = pymupdf.open()
    for s in slides:
        svg_code = str(s.get("svg_code") or "").strip()
        if not svg_code:
            continue
        svg_doc = pymupdf.open(stream=svg_code.encode("utf-8"), filetype="svg")
        single_pdf = pymupdf.open("pdf", svg_doc.convert_to_pdf())
        out_doc.insert_pdf(single_pdf)
        single_pdf.close()
        svg_doc.close()

    if len(out_doc) == 0:
        pg = out_doc.new_page(width=960, height=540)
        pg.insert_htmlbox(pymupdf.Rect(60, 60, 900, 480), "<h1>知学工作台 · 演示课件</h1>")

    out_doc.subset_fonts()
    pdf_bytes = out_doc.tobytes(garbage=4, deflate=True)
    out_doc.close()
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


def compile_analytics_pdf(
    title: str,
    stats: dict[str, Any],
    ai_narrative: dict[str, Any],
    desensitize_summary: dict[str, Any] | None = None,
    teacher_review: dict[str, Any] | None = None,
    output_path: Path | None = None,
) -> bytes:
    """Compile anonymized Grade Analytics & Psychometric Diagnosis Report into vector A4 PDF."""
    clean_title = _clean_pdf_math(title or "班级学情脱敏诊断报告")
    count = stats.get("student_count") or stats.get("count") or 0
    parts: list[str] = [
        f"<div style='border-bottom:2pt solid #3b4f7d;padding-bottom:6pt;margin-bottom:10pt;'>"
        f"<div style='font-size:9pt;color:#3b4f7d;font-weight:bold;'>成绩隐私脱敏分析报告 · 样本容量 {count} 人</div>"
        f"<h1>{html.escape(clean_title)}</h1>"
        f"</div>"
    ]

    summary = stats.get("summary") or stats
    raw_pass = float(summary.get("pass_rate", summary.get("pass_rate_pct", 0)) or 0)
    raw_exc = float(summary.get("excellent_rate", summary.get("excellent_rate_pct", 0)) or 0)
    pass_pct = round(raw_pass * 100, 1) if raw_pass <= 1.0 else raw_pass
    exc_pct = round(raw_exc * 100, 1) if raw_exc <= 1.0 else raw_exc
    parts.append(
        "<h2>一、核心统计指标总览</h2>"
        "<table><tr><th>班级平均分</th><th>得分中位数</th><th>离散标准差</th><th>总体及格率</th><th>高分优秀率</th></tr>"
        f"<tr><td><b>{summary.get('mean', 0)}</b></td>"
        f"<td><b>{summary.get('median', 0)}</b></td>"
        f"<td><b>{summary.get('std', 0)}</b></td>"
        f"<td><b>{pass_pct}%</b></td>"
        f"<td><b>{exc_pct}%</b></td></tr></table>"
    )

    buckets = stats.get("distribution") or stats.get("distribution_buckets") or []
    if buckets:
        parts.append("<h2>二、分数段人数与占比分布</h2><table><tr><th>分数区间</th><th>人数</th><th>班级占比</th></tr>")
        for b in buckets:
            cnt = int(b.get("count") or 0)
            pct = b.get("pct") if b.get("pct") is not None else (round(cnt * 100 / max(1, int(count))) if count else 0)
            parts.append(f"<tr><td>{_esc(b.get('bucket') or b.get('label') or '')}</td><td>{cnt} 人</td><td>{pct}%</td></tr>")
        parts.append("</table>")

    items = stats.get("item_metrics") or []
    if items:
        parts.append("<h2>三、各题知识点掌握率与区分度</h2><table><tr><th>题目与知识点</th><th>平均分/满分</th><th>掌握率</th><th>区分度 D</th><th>诊断结论</th></tr>")
        for it in items:
            m_pct = float(it.get("mastery_pct") or 0)
            disc = it.get("discrimination") if it.get("discrimination") is not None else ""
            status = "重点讲评与分层巩固" if m_pct < 75 else "整体达标"
            raw_name = str(it.get("item") or "").replace("_", " · ")
            parts.append(
                f"<tr><td><b>{_esc(raw_name)}</b></td>"
                f"<td>{it.get('mean_score', '')} / {it.get('full_score', '')}</td>"
                f"<td>{m_pct}%</td><td>{disc}</td><td>{status}</td></tr>"
            )
        parts.append("</table>")

    if ai_narrative:
        parts.append("<h2>四、学情归因与分层教学建议</h2>")
        if ai_narrative.get("overall_diagnosis"):
            parts.append(f"<div class='callout'><b>整体学情判断：</b>{_esc(ai_narrative['overall_diagnosis'])}</div>")
        if ai_narrative.get("weakness_attribution"):
            parts.append(f"<div class='callout-warn'><b>薄弱环节归因：</b>{_esc(ai_narrative['weakness_attribution'])}</div>")
        recs = ai_narrative.get("teaching_interventions") or ai_narrative.get("tiered_interventions") or []
        if recs:
            li = "".join(f"<li>{_esc(r)}</li>" for r in recs)
            parts.append(f"<ul>{li}</ul>")

    cohorts = stats.get("cohorts") or {}
    focus_ids = cohorts.get("attention_aliases") or stats.get("focus_student_ids") or []
    if focus_ids:
        parts.append(
            f"<p class='muted'><b>重点跟进脱敏代号（{len(focus_ids)} 人）：</b>"
            + "、".join(_esc(fid) for fid in focus_ids)
            + "</p>"
        )

    if teacher_review and teacher_review.get("note"):
        parts.append(f"<div class='callout'><b>教师复核签章批注：</b>{_esc(teacher_review['note'])}</div>")

    pdf_bytes = _render_story_to_pdf_bytes("\n".join(parts), footer_prefix="知学工作台 · 学情脱敏诊断报告")
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


def compile_review_plan_pdf(plan_data: dict[str, Any], output_path: Path | None = None) -> bytes:
    """Compile multi-day Personalized Review Plan into vector A4 PDF."""
    title = _clean_pdf_math(plan_data.get("title") or "靶向复习巩固计划表")
    summary = _esc(plan_data.get("goal") or plan_data.get("summary") or "按遗忘曲线与薄弱专题自动编排的每日复习推进表。")
    days = plan_data.get("days") or plan_data.get("schedule") or []

    parts: list[str] = [
        f"<div style='border-bottom:2pt solid #3b4f7d;padding-bottom:6pt;margin-bottom:10pt;'>"
        f"<div style='font-size:9pt;color:#3b4f7d;font-weight:bold;'>个性化靶向复习计划表</div>"
        f"<h1>{html.escape(title)}</h1>"
        f"</div>",
        f"<div class='callout'><b>复习目标：</b>{summary}</div>",
        "<h2>每日复习任务安排</h2>"
        "<table><tr><th style='width:15%;'>日程</th><th style='width:23%;'>核心专题</th>"
        "<th style='width:34%;'>复习任务</th><th style='width:18%;'>自检达标标准</th><th style='width:10%;'>时长</th></tr>",
    ]
    for idx, d in enumerate(days):
        day_lbl = _esc(d.get("day") or d.get("date") or f"第 {idx + 1} 天")
        parts.append(
            f"<tr><td><b>{day_lbl}</b></td>"
            f"<td>{_esc(d.get('focus') or d.get('focus_topic') or '')}</td>"
            f"<td>{_esc(d.get('task') or '')}</td>"
            f"<td>{_esc(d.get('checkpoint') or '独立完成变式自测')}</td>"
            f"<td>{d.get('minutes') or d.get('duration_min') or 30} 分钟</td></tr>"
        )
    parts.append("</table>")

    pdf_bytes = _render_story_to_pdf_bytes("\n".join(parts), footer_prefix="知学工作台 · 复习巩固计划表")
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


def compile_markdown_document_pdf(
    title: str,
    subtitle: str,
    markdown_text: str,
    output_path: Path | None = None,
) -> bytes:
    """Convert structured Markdown outline / whiteboard / cheatsheet into clean vector A4 PDF (zero raw Markdown syntax)."""
    parts: list[str] = [
        f"<div style='border-bottom:2pt solid #3b4f7d;padding-bottom:6pt;margin-bottom:10pt;'>"
        f"<div style='font-size:9pt;color:#3b4f7d;font-weight:bold;'>{_esc(subtitle or '知学工作台 · 教研与学习讲义')}</div>"
        f"<h1>{_esc(title)}</h1>"
        f"</div>"
    ]
    in_list = False
    for raw_line in (markdown_text or "").splitlines():
        line = raw_line.strip()
        if not line:
            if in_list:
                parts.append("</ul>")
                in_list = False
            continue
        if line.startswith("# "):
            if in_list:
                parts.append("</ul>")
                in_list = False
            continue
        if line.startswith("## "):
            if in_list:
                parts.append("</ul>")
                in_list = False
            parts.append(f"<h2>{_esc(line[3:])}</h2>")
        elif line.startswith("### ") or line.startswith("#### "):
            if in_list:
                parts.append("</ul>")
                in_list = False
            clean_h = re.sub(r"^#+\s*", "", line)
            parts.append(f"<h3>{_esc(clean_h)}</h3>")
        elif line.startswith("> "):
            if in_list:
                parts.append("</ul>")
                in_list = False
            parts.append(f"<div class='callout-warn'>{_esc(line[2:])}</div>")
        elif line.startswith("- ") or line.startswith("* "):
            if not in_list:
                parts.append("<ul>")
                in_list = True
            item_txt = line[2:]
            item_txt = re.sub(r"\*\*(.+?)\*\*", lambda m: f"__B_START__{m.group(1)}__B_END__", item_txt)
            escaped = _esc(item_txt).replace("__B_START__", "<b>").replace("__B_END__", "</b>")
            parts.append(f"<li>{escaped}</li>")
        else:
            if in_list:
                parts.append("</ul>")
                in_list = False
            p_txt = re.sub(r"\*\*(.+?)\*\*", lambda m: f"__B_START__{m.group(1)}__B_END__", line)
            escaped = _esc(p_txt).replace("__B_START__", "<b>").replace("__B_END__", "</b>")
            parts.append(f"<p>{escaped}</p>")
    if in_list:
        parts.append("</ul>")

    pdf_bytes = _render_story_to_pdf_bytes("\n".join(parts), footer_prefix=_clean_pdf_math(title))
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


_MINDMAP_CAT_LABELS: dict[str, str] = {
    "root": "中心命题",
    "principle": "核心原理",
    "intuition": "直观模型",
    "socratic": "推演阶梯",
    "pitfall": "反例警示",
    "interdisciplinary": "跨学科关联",
}


def compile_mindmap_pdf(
    title: str,
    subject: str,
    graph: dict[str, Any],
    output_path: Path | None = None,
) -> bytes:
    """Compile a structured MindMap knowledge hierarchy & cross-branch connections vector PDF."""
    clean_title = _clean_pdf_math(title or graph.get("title") or "知识结构导图")
    nodes = list(graph.get("nodes") or [])
    cross_links = list(graph.get("cross_links") or [])
    by_id = {str(n.get("id")): n for n in nodes if n.get("id")}
    root = next((n for n in nodes if not n.get("parent_id") or str(n.get("parent_id")) not in by_id), nodes[0] if nodes else None)

    by_parent: dict[str, list[dict[str, Any]]] = {}
    for n in nodes:
        pid = str(n.get("parent_id") or "")
        if not pid or (root and n.get("id") == root.get("id")):
            continue
        by_parent.setdefault(pid, []).append(n)

    top_branches = by_parent.get(str(root.get("id")), []) if root else []

    parts = [
        f"<div style='font-size:9pt;color:#3b4f7d;font-weight:bold;'>{_esc(subject or '综合学科')} · 知识结构与跨分支脉络导图</div>",
        f"<h1>{html.escape(clean_title)}</h1>",
        "<hr style='border:0.8pt solid #3b4f7d;'/>",
        "<table><tr><th>总节点规模</th><th>一级核心分支</th><th>跨分支逻辑关联</th><th>导图组织结构</th></tr>"
        f"<tr><td style='text-align:center;'><b>{len(nodes)} 项</b></td>"
        f"<td style='text-align:center;'><b>{len(top_branches)} 组</b></td>"
        f"<td style='text-align:center;'><b>{len(cross_links)} 条</b></td>"
        f"<td style='text-align:center;'>{_esc('双向发散脉络' if graph.get('layout') != 'tree_right' else '向右逻辑树')}</td></tr></table>",
    ]

    if root:
        root_note = f"<br/><span style='color:#475569;'>核心主旨：{_esc(root.get('note'))}</span>" if root.get("note") else ""
        parts.append(f"<div class='callout'><b>中心命题：</b>{_esc(root.get('label') or clean_title)}{root_note}</div>")

    if top_branches:
        rows = []
        for idx, br in enumerate(top_branches):
            cat = _MINDMAP_CAT_LABELS.get(str(br.get("category") or ""), "核心分支")
            sub_cnt = len(by_parent.get(str(br.get("id")), []))
            note_sfx = f"（{_esc(br.get('note'))}）" if br.get("note") else ""
            rows.append(
                f"<tr><td><b>分支 {idx + 1}</b></td><td>{html.escape(cat)}</td>"
                f"<td><b>{_esc(br.get('label') or '')}</b>{note_sfx}</td><td>{sub_cnt} 项</td></tr>"
            )
        parts.append(
            "<h2>一、核心分支脉络总览</h2>"
            "<table><tr><th>序号</th><th>维度类别</th><th>一级分支主题</th><th>细分节点</th></tr>"
            + "".join(rows)
            + "</table>"
        )

        parts.append("<h2>二、分层知识要点详解</h2>")
        for idx, br in enumerate(top_branches):
            cat = _MINDMAP_CAT_LABELS.get(str(br.get("category") or ""), "核心分支")
            br_note = f" —— {_esc(br.get('note'))}" if br.get("note") else ""
            parts.append(f"<h3>{idx + 1}. 【{html.escape(cat)}】{_esc(br.get('label') or '')}{br_note}</h3>")
            sub_items: list[str] = []

            def _walk_children(pid: str, depth: int) -> None:
                for ch in by_parent.get(pid, []):
                    indent = "&nbsp;" * (depth * 4)
                    c_note = f"：{_esc(ch.get('note'))}" if ch.get("note") else ""
                    sub_items.append(f"<li>{indent}<b>{_esc(ch.get('label') or '')}</b>{c_note}</li>")
                    if depth < 4:
                        _walk_children(str(ch.get("id")), depth + 1)

            _walk_children(str(br.get("id")), 0)
            if sub_items:
                parts.append("<ul>" + "".join(sub_items) + "</ul>")

    if cross_links:
        link_rows = []
        for lk in cross_links:
            src_lbl = (by_id.get(str(lk.get("source"))) or {}).get("label") or lk.get("source") or ""
            tgt_lbl = (by_id.get(str(lk.get("target"))) or {}).get("label") or lk.get("target") or ""
            rel_lbl = lk.get("label") or "跨分支深层印证"
            link_rows.append(
                f"<tr><td><b>{_esc(src_lbl)}</b></td><td><b>{_esc(tgt_lbl)}</b></td><td>{_esc(rel_lbl)}</td></tr>"
            )
        parts.append(
            "<h2>三、跨分支逻辑关联与知识迁移</h2>"
            "<table><tr><th>起点概念</th><th>关联目标概念</th><th>逻辑桥接说明</th></tr>"
            + "".join(link_rows)
            + "</table>"
        )

    pdf_bytes = _render_story_to_pdf_bytes("\n".join(parts), footer_prefix=f"{clean_title} · 知识结构导图")
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(pdf_bytes)
    return pdf_bytes


def compile_artifact_to_pdf(artifact_id: str) -> tuple[bytes, str] | None:
    """Resolve any stored artifact ID to its rich domain vector PDF bytes and .pdf filename."""
    art = get_artifact(artifact_id)
    if not art:
        return None
    orig_path = Path(str(art.get("file_path") or ""))
    base_stem = Path(str(art.get("filename") or art.get("title") or "导出文档")).stem
    pdf_filename = f"{base_stem}.pdf"
    cache_path = EXPORTS_DIR / f"pdf_{artifact_id}_{_safe_filename(base_stem, 'doc')}.pdf"

    if cache_path.is_file() and (not orig_path.is_file() or cache_path.stat().st_mtime >= orig_path.stat().st_mtime):
        return cache_path.read_bytes(), pdf_filename

    with get_conn() as conn:
        ex_stu = conn.execute("SELECT * FROM exams WHERE student_artifact_id = ?", (artifact_id,)).fetchone()
        if ex_stu:
            pdf_bytes = compile_exam_pdf(
                json.loads(ex_stu["exam_json"]),
                subject=ex_stu["subject"],
                grade_level=ex_stu["grade_level"],
                variant="student",
                output_path=cache_path,
            )
            return pdf_bytes, pdf_filename

        ex_tea = conn.execute("SELECT * FROM exams WHERE teacher_artifact_id = ?", (artifact_id,)).fetchone()
        if ex_tea:
            pdf_bytes = compile_exam_pdf(
                json.loads(ex_tea["exam_json"]),
                subject=ex_tea["subject"],
                grade_level=ex_tea["grade_level"],
                variant="teacher",
                output_path=cache_path,
            )
            return pdf_bytes, pdf_filename

        les = conn.execute("SELECT * FROM lessons WHERE artifact_id = ?", (artifact_id,)).fetchone()
        if les:
            pdf_bytes = compile_lesson_pdf(
                json.loads(les["content_json"]),
                subject=les["subject"],
                grade_level=les["grade_level"],
                lesson_type=les["lesson_type"],
                output_path=cache_path,
            )
            return pdf_bytes, pdf_filename

        deck = conn.execute("SELECT * FROM ppt_decks WHERE pptx_artifact_id = ?", (artifact_id,)).fetchone()
        if deck:
            slides_raw = json.loads(deck["slides_json"] or "[]")
            if isinstance(slides_raw, dict):
                slides_raw = slides_raw.get("rendered_slides") or []
            pdf_bytes = compile_ppt_pdf(slides_raw, output_path=cache_path)
            return pdf_bytes, pdf_filename

        ana = conn.execute("SELECT * FROM analytics_reports WHERE artifact_id = ?", (artifact_id,)).fetchone()
        if ana:
            tr_raw = ana["teacher_review_json"] if "teacher_review_json" in ana.keys() and ana["teacher_review_json"] else "{}"
            pdf_bytes = compile_analytics_pdf(
                title=ana["title"],
                stats=json.loads(ana["stats_json"] or "{}"),
                ai_narrative=json.loads(ana["ai_narrative_json"] or "{}"),
                desensitize_summary=json.loads(ana["desensitize_summary_json"] or "{}"),
                teacher_review=json.loads(tr_raw or "{}"),
                output_path=cache_path,
            )
            return pdf_bytes, pdf_filename

        art_meta = art.get("meta") if isinstance(art.get("meta"), dict) else {}
        plan_id = str(art_meta.get("plan_id") or "")
        sp = conn.execute(
            "SELECT * FROM study_plans WHERE ics_artifact_id = ? OR (? != '' AND id = ?)",
            (artifact_id, plan_id, plan_id),
        ).fetchone()
        if sp:
            plan_payload = {
                "title": sp["title"],
                "goal": sp["goal"],
                "days": json.loads(sp["days_json"] or "[]"),
            }
            pdf_bytes = compile_review_plan_pdf(plan_payload, output_path=cache_path)
            return pdf_bytes, pdf_filename

        mm = conn.execute("SELECT * FROM mindmaps WHERE artifact_id = ?", (artifact_id,)).fetchone()
        if mm:
            pdf_bytes = compile_mindmap_pdf(
                title=mm["title"],
                subject=mm["subject"],
                graph=json.loads(mm["graph_json"] or "{}"),
                output_path=cache_path,
            )
            return pdf_bytes, pdf_filename

    pdf_bytes = compile_markdown_document_pdf(
        title=str(art.get("title") or base_stem),
        subtitle="知学工作台 · 导出文档",
        markdown_text=f"文档名称：{art.get('title') or base_stem}",
        output_path=cache_path,
    )
    return pdf_bytes, pdf_filename
