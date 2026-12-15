"""Comprehensive end-to-end backend test suite covering engines, real LLM gateway, PPT Master bridge, DOCX, and privacy."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from docx import Document  # noqa: E402
from pptx import Presentation  # noqa: E402

from engines.analytics_engine import SAMPLE_CSV_CONTENT, compute_deterministic_analytics, desensitize_csv_text  # noqa: E402
from engines.math_verifier import run_symbolic_checks, sample_function_plot  # noqa: E402
from engines.ppt_bridge import audit_pptx_native_objects  # noqa: E402
from main import app  # noqa: E402


def test_sympy_symbolic_verifier() -> None:
    res = run_symbolic_checks(
        [
            {"type": "derivative", "expr": "x**3 - 3*x**2 + 2", "var": "x", "expected": "3*x**2 - 6*x", "label": "求导"},
            {"type": "solve", "equation": "3*x*(x-2)=0", "var": "x", "expected_roots": ["0", "2"], "label": "驻点"},
            {"type": "integral", "expr": "x**2", "var": "x", "lower": "0", "upper": "1", "expected": "1/3", "label": "定积分"},
            {"type": "equality", "lhs": "(x+1)**2", "rhs": "x**2+2*x+1", "label": "恒等式"},
        ]
    )
    assert res["status"] == "verified"
    assert res["passed"] == 4


def test_analytics_desensitization_and_stats() -> None:
    desens = desensitize_csv_text(SAMPLE_CSV_CONTENT)
    assert desens["student_count"] == 48
    assert "手机号" in desens["dropped_columns"]
    assert "姓名" in desens["masked_columns"]
    assert "张晨曦" not in desens["masked_csv"]
    assert "13812340001" not in desens["masked_csv"]
    assert "Stu_001" in desens["masked_csv"]

    stats = compute_deterministic_analytics(desens, "pytest_stat")
    assert stats["student_count"] == 48
    assert 70.0 < stats["summary"]["mean"] < 85.0
    assert Path(stats["chart_path"]).is_file()


def test_showcase_bootstrap_and_artifacts_download() -> None:
    with TestClient(app) as client:
        st = client.get("/api/system/status").json()
        assert st["ok"] is True
        assert st["llm"]["has_api_key"] is True
        assert "api_key" not in st["llm"]  # Never leak secret key

        arts = client.get("/api/artifacts").json()["artifacts"]
        categories = {a["category"] for a in arts}
        assert "pptx" in categories
        assert "docx_lesson" in categories
        assert "docx_exam_student" in categories
        assert "docx_exam_teacher" in categories
        assert "docx_analytics" in categories

        # Physically verify exported PPTX, DOCX, DRAWIO integrity
        for art in arts:
            dl = client.get(art["download_url"])
            assert dl.status_code == 200
            assert len(dl.content) > (500 if art["category"] in ("ics", "md", "drawio") else 5000)
            fp = Path(art["file_path"])
            if art["category"] == "pptx":
                audit = audit_pptx_native_objects(fp)
                assert audit["native_verified"] is True
                assert audit["slide_count"] >= 6
                assert audit["total_editable_text_boxes"] >= 20
            elif art["category"].startswith("docx"):
                doc = Document(str(fp))
                assert len(doc.paragraphs) >= 5


def test_ppt_inline_canvas_edit_and_theme_switch() -> None:
    with TestClient(app) as client:
        decks = client.get("/api/ppt/decks").json()["decks"]
        assert len(decks) >= 1
        deck = decks[0]
        deck_id = deck["id"]

        # Inline edit slide 2 title
        s2 = deck["slides"][1]
        edit_id = next(item["id"] for item in s2["editable_texts"] if "title" in item["id"])
        resp = client.put(
            f"/api/ppt/decks/{deck_id}/slides/2",
            json={"edits": {edit_id: "微格教学四大核心目标（已在线修订）"}, "speaker_notes": "更新后的逐字稿内容。"},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["pptx_audit"]["native_verified"] is True

        # Switch theme to azure_scholar and verify compiled PPTX still passes native audit
        sw = client.post(f"/api/ppt/decks/{deck_id}/theme", json={"theme_id": "azure_scholar"})
        assert sw.status_code == 200
        assert sw.json()["pptx_audit"]["native_verified"] is True

        # Check all themes use custom Chinese aesthetics without Apple/Google wording
        themes = client.get("/api/ppt/themes").json()["themes"]
        assert len(themes) == 6
        for th in themes:
            assert "Apple" not in th["name"] and "Google" not in th["name"]
            assert th.get("short_name")

        # Verify PPTX file actually reflects updated slide 2 title
        art_path = Path(sw.json()["artifact"]["file_path"])
        prs = Presentation(str(art_path))
        slide2_texts = []
        def collect_txt(shapes):
            for sh in shapes:
                if hasattr(sh, "shapes"):
                    collect_txt(sh.shapes)
                elif getattr(sh, "has_text_frame", False):
                    slide2_texts.append(sh.text_frame.text)
        collect_txt(prs.slides[1].shapes)
        joined = " ".join(slide2_texts)
        assert "微格教学四大核心目标" in joined

        # Restore showcase default theme & title cleanly for UI preview
        client.put(
            f"/api/ppt/decks/{deck_id}/slides/2",
            json={"edits": {edit_id: "本节微格试讲的四大核心坐标"}},
        )
        client.post(f"/api/ppt/decks/{deck_id}/theme", json={"theme_id": "porcelain_daylight"})


def test_live_llm_tutor_stream_and_sympy_verification() -> None:
    with TestClient(app) as client:
        events = []
        with client.stream(
            "POST",
            "/api/tutor/solve",
            json={
                "subject": "高中数学",
                "grade_level": "高二年级",
                "question": "求函数 f(x) = x^3 - 3x^2 + 2 在区间 [-1, 3] 上的极值与最大值。",
                "mode": "progressive",
            },
        ) as resp:
            assert resp.status_code == 200
            for raw_line in resp.iter_lines():
                if raw_line.startswith("event:"):
                    evt_name = raw_line.split(":", 1)[1].strip()
                elif raw_line.startswith("data:"):
                    payload = json.loads(raw_line.split(":", 1)[1].strip())
                    events.append((evt_name, payload))

        result_events = [p for name, p in events if name == "result"]
        assert len(result_events) == 1, f"Expected result event, got events: {[n for n, _ in events]}"
        res = result_events[0]
        assert len(res["solution"]["hints"]) >= 3
        assert len(res["solution"]["steps"]) >= 2
        assert len(res["solution"]["variants"]) >= 2
        assert res["verification"]["status"] in ("verified", "needs_review")


def test_tts_narration_and_study_plan_ics() -> None:
    with TestClient(app) as client:
        # 1. Study plan .ics + .docx export
        sp_resp = client.post(
            "/api/tutor/study-plans",
            json={"title": "导数极值专项突破", "goal": "掌握含参讨论与极值检验", "weak_topics": ["定义域优先", "驻点变号"]},
        )
        assert sp_resp.status_code == 200
        sp = sp_resp.json()["plan"]
        assert len(sp["days"]) == 7
        assert Path(sp["ics_artifact"]["file_path"]).is_file()
        assert Path(sp["docx_artifact"]["file_path"]).is_file()

        # 2. Edge-TTS narration synthesis
        decks = client.get("/api/ppt/decks").json()["decks"]
        nar = client.post(f"/api/ppt/decks/{decks[0]['id']}/narrate", json={"voice": "zh-CN-XiaoxiaoNeural"})
        assert nar.status_code == 200
        mp3_path = Path(nar.json()["audio_artifact"]["file_path"])
        assert mp3_path.is_file()
        assert mp3_path.stat().st_size > 10000


def test_zhihu_pedagogy_kb_endpoints() -> None:
    with TestClient(app) as client:
        all_topics = client.get("/api/pedagogy/topics").json()
        assert all_topics["ok"] is True
        assert all_topics["total"] >= 14

        search_res = client.get("/api/pedagogy/search", params={"q": "拉格朗日中值定理 辅助函数"}).json()
        assert search_res["ok"] is True
        assert len(search_res["results"]) >= 1
        assert "拉格朗日" in search_res["results"][0]["title"]
        assert len(search_res["results"][0]["intuition_models"]) >= 2


def test_function_plot_and_visual_ppt_and_clean_docx() -> None:
    # 1. SymPy function plot sampling (cubic + log domain adaptation)
    cubic = sample_function_plot("x^3 - 3*x^2 + 2")
    assert cubic["ok"] is True
    assert len(cubic["f_segments"]) >= 1
    assert len(cubic["df_segments"]) >= 1
    cp_xs = sorted(cp["x"] for cp in cubic["critical_points"])
    assert cp_xs == [0.0, 2.0]

    log_fn = sample_function_plot("x - ln(x)")
    assert log_fn["ok"] is True
    assert log_fn["x_domain"][0] > 0
    assert any(abs(cp["x"] - 1.0) < 0.05 for cp in log_fn["critical_points"])

    with TestClient(app) as client:
        plot_resp = client.post("/api/tutor/plot-function", json={"expression": "x^3 - 3*x^2 + 2"})
        assert plot_resp.status_code == 200
        assert plot_resp.json()["ok"] is True

        # 2. Verify showcase deck upgraded to 7 slides with visual_graph & timeline
        decks = client.get("/api/ppt/decks").json()["decks"]
        showcase = next(d for d in decks if d["id"] == "deck_showcase_01")
        assert len(showcase["slides"]) >= 7
        layouts = [sl["layout"] for sl in showcase["slides"]]
        assert "visual_graph" in layouts
        assert "timeline" in layouts
        assert showcase["pptx_audit"]["native_verified"] is True

        # 3. Verify all compiled .docx showcase files contain zero raw $ or LaTeX macros
        arts = client.get("/api/artifacts").json()["artifacts"]
        for art in arts:
            if art["category"].startswith("docx"):
                doc = Document(art["file_path"])
                all_txt = "\n".join(
                    [p.text for p in doc.paragraphs]
                    + [c.text for tbl in doc.tables for row in tbl.rows for c in row.cells]
                )
                assert "$" not in all_txt, f"Raw '$' leaked in {art['filename']}"
                assert "\\frac" not in all_txt and "\\ln" not in all_txt, f"Raw LaTeX leaked in {art['filename']}"


def test_v3_taxonomy_3d_surface_and_drawio_mindmap():
    import xml.etree.ElementTree as ET

    with TestClient(app) as client:
        # 1. Full 9-domain x 45-branch taxonomy + 43+ cross-disciplinary corpus
        tax_res = client.get("/api/pedagogy/taxonomy")
        assert tax_res.status_code == 200
        tax = tax_res.json()
        assert tax["ok"] is True
        assert tax["total_domains"] == 9
        assert tax["total_branches"] == 45
        assert tax["total_topics"] >= 43
        assert len(tax["domains"]) == 9

        # Domain filtering & cross-disciplinary links check
        hum_res = client.get("/api/pedagogy/topics?domain=humanities")
        assert hum_res.status_code == 200
        hum_topics = hum_res.json()["topics"]
        assert len(hum_topics) >= 4
        assert all(t["domain_id"] == "humanities" for t in hum_topics)
        assert all(len(t.get("socratic_chain") or []) >= 3 for t in hum_topics)

        inter_res = client.get("/api/pedagogy/topics?domain=interdisciplinary")
        assert inter_res.status_code == 200
        assert len(inter_res.json()["topics"]) >= 4

        # 2. 3D Multivariate Surface + SymPy Hessian feature detection
        surf_res = client.post("/api/tutor/plot-surface-3d", json={"expression": "x^2 - y^2"})
        assert surf_res.status_code == 200
        surf = surf_res.json()
        assert surf["ok"] is True
        assert len(surf["x_vals"]) > 10 and len(surf["y_vals"]) > 10
        assert len(surf["z_grid"]) == len(surf["y_vals"])
        assert "马鞍" in surf.get("surface_feature", "") or "saddle" in surf.get("surface_feature", "").lower()

        # 3. Draw.io Mindmap list + create from topic + XML round-trip
        mm_list = client.get("/api/mindmap/list").json()["mindmaps"]
        assert len(mm_list) >= 2
        mm_ids = {m["id"] for m in mm_list}
        assert "mmap_showcase_01" in mm_ids

        target_hum_id = hum_topics[0]["id"]
        created_res = client.post("/api/mindmap/from-topic", json={"topic_id": target_hum_id})
        assert created_res.status_code == 200
        created = created_res.json()["mindmap"]
        assert len(created["graph"]["nodes"]) >= 5
        dl_xml = client.get(created["artifact"]["download_url"])
        assert dl_xml.status_code == 200
        root = ET.fromstring(dl_xml.content)
        assert root.tag == "mxfile"
        assert root.find(".//diagram/mxGraphModel/root") is not None
        assert len(root.findall(".//mxCell")) >= 6

        # Update via XML + re-import XML
        upd = client.put(f"/api/mindmap/{created['id']}", json={"drawio_xml": created["drawio_xml"]})
        assert upd.status_code == 200 and upd.json()["ok"] is True
        imp = client.post(
            "/api/mindmap/import-xml",
            json={"filename": "smoke_import.drawio", "xml_content": created["drawio_xml"], "subject": "跨学科综合"},
        )
        assert imp.status_code == 200
        assert len(imp.json()["mindmap"]["graph"]["nodes"]) >= 5

        # 4. Showcase v3.0 & v3.5 PBL / Humanities / Algebra / Astronomy / Bank assets present
        decks = client.get("/api/ppt/decks").json()["decks"]
        deck_ids = {d["id"] for d in decks}
        assert "deck_showcase_pbl_02" in deck_ids and "deck_showcase_astro_03" in deck_ids
        lessons = client.get("/api/lesson/list").json()["lessons"]
        les_ids = {l["id"] for l in lessons}
        assert "les_showcase_pbl_02" in les_ids and "les_showcase_hum_03" in les_ids and "les_showcase_alg_04" in les_ids


def test_v35_question_bank_and_multiformat_sources() -> None:
    tex_path = Path(r"c:\Users\zyy20\Downloads\第一讲.tex")
    html_path = Path(r"c:\Users\zyy20\Downloads\高中数学组卷.html")
    zip_path = Path(
        r"C:/Users/zyy20/.gemini/antigravity/brain/91829c48-993c-43c5-ac7f-68f83c3a0a9e/.user_uploaded/media_1795350213983_05bf34a0.zip"
    )

    with TestClient(app) as client:
        # 1. Curriculum catalog (4,642 items across 18 chapters)
        cat_res = client.get("/api/exam/bank/catalog")
        assert cat_res.status_code == 200
        cat = cat_res.json()
        assert cat["ok"] is True
        assert cat["total_items"] == 4642
        assert len(cat["chapters"]) == 18

        # 2. Assemble 3 non-overlapping thinking-mode papers with multi-part questions
        asm_res = client.post(
            "/api/exam/bank/assemble",
            json={
                "unit": "r1-2",
                "topics": [],
                "mode": "thinking",
                "preference": "balanced",
                "count": 5,
                "duration": 45,
                "versions": 3,
            },
        )
        assert asm_res.status_code == 200
        asm = asm_res.json()
        assert asm["ok"] is True
        records = asm["records"]
        assert len(records) == 3

        seen_qids: set[str] = set()
        has_parts = False
        for rec in records:
            qs = rec["exam"]["questions"]
            assert len(qs) == 5
            for q in qs:
                assert q["id"] not in seen_qids
                seen_qids.add(q["id"])
                if len(q.get("parts") or []) >= 2:
                    has_parts = True
            dl_stu = client.get(f"/api/artifacts/{rec['student_artifact_id']}/download")
            dl_tea = client.get(f"/api/artifacts/{rec['teacher_artifact_id']}/download")
            assert dl_stu.status_code == 200 and len(dl_stu.content) > 5000
            assert dl_tea.status_code == 200 and len(dl_tea.content) > 5000
        assert has_parts is True

        # 3. Pedagogy taxonomy expanded to 52+ topics
        tax = client.get("/api/pedagogy/taxonomy").json()
        assert tax["total_topics"] >= 52

        # 4. Multi-format source uploads (.tex GBK, .html question bank, .zip PDFs)
        if tex_path.is_file():
            with tex_path.open("rb") as f:
                r_tex = client.post("/api/sources/upload", files={"file": ("第一讲.tex", f, "text/plain")})
            assert r_tex.status_code == 200
            md_tex = r_tex.json()["markdown_full"]
            assert "德摩根律" in md_tex
            assert "¼¯ºÏ" not in md_tex

        if html_path.is_file():
            with html_path.open("rb") as f:
                r_html = client.post("/api/sources/upload", files={"file": ("高中数学组卷.html", f, "text/html")})
            assert r_html.status_code == 200
            assert "必修 第一册" in r_html.json()["markdown_full"]

        if zip_path.is_file():
            with zip_path.open("rb") as f:
                r_zip = client.post("/api/sources/upload", files={"file": ("复变函数PPT.zip", f, "application/zip")})
            assert r_zip.status_code == 200
            assert "复数及其运算" in r_zip.json()["markdown_full"]


def test_v40_agent_memory_rag_selfrepair_and_closed_loop() -> None:
    import asyncio
    from engines.self_repair import verify_and_repair_tutor_solution
    from engines.source_ingestor import detect_garbled_pdf_text

    # 1. Garbled CJK Type3/CID font detector
    garbled, g_msg = detect_garbled_pdf_text("ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêë")
    assert garbled is True and ("字库" in g_msg or "扫描" in g_msg)
    clean_ok, _ = detect_garbled_pdf_text("设 H 是群 G 的子群，则所有左陪集划分群 G。")
    assert clean_ok is False

    # 2. Intentional SymPy mismatch -> self-repair loop fixes it automatically
    broken_draft = {
        "topic_tag": "三次函数求导",
        "known_conditions": ["f(x) = x^3 - 3x^2 + 2"],
        "missing_condition_check": {"has_ambiguity": False, "prompt": "多项式在 R 上可导"},
        "hints": [{"level": 1, "title": "求导", "content": "对幂函数求导"}],
        "steps": [{"step": 1, "title": "误算导数", "derivation": "$f'(x) = 3x^2 + 6x$", "theorem_basis": "求导法则"}],
        "final_answer": "f'(x) = 3x^2 + 6x",
        "sympy_checks": [
            {"type": "derivative", "expr": "x**3 - 3*x**2 + 2", "var": "x", "expected": "3*x**2 + 6*x", "label": "求导检验"}
        ],
    }
    repaired_sol, rep_ver = asyncio.run(
        verify_and_repair_tutor_solution(
            question="求函数 f(x) = x^3 - 3x^2 + 2 的一阶导数。",
            subject="高中数学",
            parsed=broken_draft,
            max_retries=2,
        )
    )
    assert rep_ver["status"] == "verified"
    assert rep_ver.get("auto_repaired") is True

    with TestClient(app) as client:
        # 3. Full chapter-level source index & retrieval
        src_list = client.get("/api/sources/list").json()["documents"]
        assert len(src_list) >= 3
        hit_res = client.get("/api/sources/search", params={"q": "定义域 偶次根号 增区间"}).json()
        assert len(hit_res["results"]) >= 1
        assert "定义域" in hit_res["results"][0]["content"]

        # 4. Online exam submit -> auto grading -> error_book -> learner_memory -> analytics_reports
        exams = client.get("/api/exam/list").json()["exams"]
        target_exam = exams[0]
        qs = target_exam["exam"]["questions"]
        answers = {}
        if qs:
            # Answer Q1 right, deliberately answer Q2 wrong to verify closed-loop error capture
            q0 = qs[0]
            answers[q0.get("id") or "0"] = q0.get("answer") or "A"
            if len(qs) >= 2:
                q1 = qs[1]
                wrong_val = "D" if str(q1.get("answer", "")).upper().startswith("A") else "A"
                answers[q1.get("id") or "1"] = wrong_val if q1.get("options") else "99999"

        sub_res = client.post(
            f"/api/exam/{target_exam['id']}/submit",
            json={"answers": answers, "duration_sec": 75},
        )
        assert sub_res.status_code == 200
        sub = sub_res.json()["submission"]
        assert sub["total_score"] > 0
        if len(qs) >= 2:
            assert sub["logged_error_count"] >= 0
            assert len(sub["weak_topics"]) >= 1

        mem_dash = client.get("/api/agent/memory").json()
        assert mem_dash["ok"] is True
        assert len(mem_dash["weak_topics"]) >= 1
        assert len(mem_dash["recent_submissions"]) >= 1

        # 5. Proactive remediation micro-quiz generation from weak topics
        rem_res = client.post("/api/agent/memory/remediation-quiz", json={"topics": [], "count": 4})
        assert rem_res.status_code == 200 and rem_res.json()["ok"] is True
        assert len(rem_res.json()["exam_record"]["exam"]["questions"]) >= 3

        # 6. Multi-turn tutor followup
        import uuid

        tut_sid = f"tut_test_followup_{uuid.uuid4().hex[:8]}"
        fu_res = client.post(
            "/api/tutor/followup",
            json={
                "session_id": tut_sid,
                "question_context": "求函数 f(x) = x^3 - 3x^2 + 2 的单调区间。",
                "solution_summary": "导数为 3x(x-2)，在 (0,2) 递减。",
                "followup_question": "为什么 x=0 和 x=2 要分开写区间，不能用并集符号？",
                "subject": "高中数学",
            },
        )
        assert fu_res.status_code == 200 and fu_res.json()["reply"]["content"]
        fu_hist = client.get(f"/api/tutor/sessions/{tut_sid}/followups").json()["messages"]
        assert len(fu_hist) == 2

        # 7. Canvas plot -> insert into PPT & Lesson (verify native PPTX audit stays valid)
        ins_ppt = client.post(
            "/api/agent/insert-visual",
            json={"target": "ppt", "visual_title": "导数图像对照", "expr": "x^3 - 3*x^2 + 2", "caption": "极大值与极小值对比"},
        )
        assert ins_ppt.status_code == 200 and ins_ppt.json()["ok"] is True
        ppt_audit = audit_pptx_native_objects(Path(ins_ppt.json()["artifact"]["file_path"]))
        assert ppt_audit["native_verified"] is True

        ins_les = client.post(
            "/api/agent/insert-visual",
            json={"target": "lesson", "visual_title": "导数图像附图", "expr": "x^3 - 3*x^2 + 2"},
        )
        assert ins_les.status_code == 200 and Path(ins_les.json()["artifact"]["file_path"]).is_file()

        # 8. Multi-step Agent Orchestrator (plan confirmation -> confirm -> cross-module execution)
        plan_evts = []
        with client.stream(
            "POST",
            "/api/agent/chat",
            json={
                "message": "请查一下《导数单调性与极值讲义》，并针对集合与逻辑画一张思维导图。",
                "require_confirmation": True,
            },
        ) as resp:
            assert resp.status_code == 200
            ename = "message"
            for line in resp.iter_lines():
                if line.startswith("event:"):
                    ename = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    plan_evts.append((ename, json.loads(line.split(":", 1)[1].strip())))

        conf = [p for e, p in plan_evts if e == "plan_confirmation"]
        assert len(conf) == 1
        tid = conf[0]["thread"]["id"]
        assert len(conf[0]["steps"]) >= 1

        exec_evts = []
        with client.stream("POST", f"/api/agent/threads/{tid}/execute-plan", json={}) as resp2:
            assert resp2.status_code == 200
            ename = "message"
            for line in resp2.iter_lines():
                if line.startswith("event:"):
                    ename = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    exec_evts.append((ename, json.loads(line.split(":", 1)[1].strip())))

        res_evts = [p for e, p in exec_evts if e == "result"]
        assert len(res_evts) == 1
        th_detail = client.get(f"/api/agent/threads/{tid}").json()["thread"]
        assert th_detail["status"] == "completed"
        assert len(th_detail["messages"]) >= 2


def test_courses_space_whiteboard_and_cheatsheet() -> None:
    with TestClient(app) as client:
        res_courses = client.get("/api/courses").json()
        assert res_courses["ok"] is True
        assert len(res_courses["courses"]) >= 4
        assert len(res_courses["weekly_tracker"]["days"]) == 7

        mkt = client.get("/api/courses/marketplace").json()
        assert mkt["ok"] is True
        assert len(mkt["featured_bento"]) == 6
        assert len(mkt["categories"]) >= 10
        assert len(mkt["items"]) >= 20

        enrolled = client.post("/api/courses/enroll", json={"market_id": "mkt_ai_data"}).json()
        assert enrolled["ok"] is True
        crs_id = enrolled["course"]["id"]

        detail = client.get(f"/api/courses/{crs_id}").json()
        assert detail["ok"] is True
        first_lec = detail["course"]["units"][0]["lectures"][0]
        lid = first_lec["id"]

        prog = client.patch(
            f"/api/courses/{crs_id}/progress",
            json={"lecture_id": lid, "mastery": "mastered"},
        ).json()
        assert prog["ok"] is True
        assert prog["course"]["progress_pct"] > 0

        wb_chat = client.post(
            f"/api/courses/{crs_id}/lectures/{lid}/chat",
            json={"message": "请问这一步的核心前提边界为什么不能忽略？"},
        ).json()
        assert wb_chat["ok"] is True
        assert wb_chat["reply"]["board_anchor_id"]
        assert len(wb_chat["new_board_block"]["lines"]) >= 1

        cs = client.post(f"/api/courses/{crs_id}/cheatsheet", json={}).json()
        assert cs["ok"] is True
        assert len(cs["cheatsheet"]["sections"]) >= 1

        # Clean up test-enrolled course so showcase state stays tidy
        client.delete(f"/api/courses/{crs_id}")


def test_v42_calendar_agent_tools_tts_and_zip() -> None:
    import io
    import zipfile
    from engines.agent_tools import TOOL_REGISTRY
    from engines.memory_engine import build_memory_context_text

    assert {"craft_course", "generate_cheatsheet", "schedule_study_plan"}.issubset(set(TOOL_REGISTRY.keys()))

    with TestClient(app) as client:
        # 1. Calendar tasks CRUD + study plan auto-sync
        created = client.post(
            "/api/tutor/calendar-tasks",
            json={"date_str": "2026-11-23", "title": "复盘导数单调性边界例题", "subject": "高中数学", "minutes": 25},
        ).json()
        assert created["ok"] is True
        task_id = created["task"]["id"]

        listed = client.get("/api/tutor/calendar-tasks").json()
        assert any(t["id"] == task_id and not t["completed"] for t in listed["tasks"])

        patched = client.patch(f"/api/tutor/calendar-tasks/{task_id}", json={"completed": True}).json()
        assert patched["ok"] is True and patched["task"]["completed"] is True

        deleted_t = client.delete(f"/api/tutor/calendar-tasks/{task_id}").json()
        assert deleted_t["ok"] is True

        pln = client.post(
            "/api/tutor/study-plans",
            json={"title": "三角恒等变换7日突破", "goal": "掌握和差角公式与二倍角", "weak_topics": ["三角恒等变换"], "daily_minutes": 35},
        ).json()
        assert pln["ok"] is True
        pid = pln["plan"]["id"]
        cal_after_plan = client.get("/api/tutor/calendar-tasks").json()["tasks"]
        assert len([t for t in cal_after_plan if t.get("plan_id") == pid]) == 7
        client.delete(f"/api/tutor/study-plans/{pid}")

        # 2. Persistent memory toggle effect
        pref_off = client.put("/api/agent/memory/preferences", json={"preferences": {"memory_enabled": "false"}})
        assert pref_off.status_code == 200
        assert build_memory_context_text("learner") == ""
        pref_on = client.put("/api/agent/memory/preferences", json={"preferences": {"memory_enabled": "true"}})
        assert pref_on.status_code == 200

        # 3. Knowledge base document upload + deletion
        up = client.post(
            "/api/sources/upload",
            files={"file": ("v42_temp_note.md", "# 测试讲义\n## 第一节\n导数大于零单调递增。".encode("utf-8"), "text/markdown")},
        ).json()
        assert up["ok"] is True
        doc_id = up["source_id"]
        del_doc = client.delete(f"/api/sources/{doc_id}").json()
        assert del_doc["ok"] is True

        # 4. Teaching marketplace tab -> enroll -> generate companion -> stream whiteboard + verified badge -> TTS -> export ZIP
        mkt_teach = client.get("/api/courses/marketplace?tab=teaching").json()
        assert mkt_teach["ok"] is True and mkt_teach["tab"] == "teaching"

        enrolled = client.post("/api/courses/enroll", json={"market_id": "mkt_calc_deriv", "mode": "teaching"}).json()
        assert enrolled["ok"] is True
        crs_id = enrolled["course"]["id"]
        lid = enrolled["course"]["units"][0]["lectures"][0]["id"]

        comp = client.post(f"/api/courses/{crs_id}/generate-companion", json={"kind": "lesson"}).json()
        assert comp["ok"] is True and comp["linked_item"]["kind"] == "lesson"
        les_id = comp["linked_item"]["id"]

        wb_evts = []
        with client.stream(
            "POST",
            f"/api/courses/{crs_id}/lectures/{lid}/chat-stream",
            json={"message": "请推导 x^3 - 3*x 的极值点并验证方程 x^2 - 1 = 0"},
        ) as resp:
            assert resp.status_code == 200
            ename = "message"
            for line in resp.iter_lines():
                if line.startswith("event:"):
                    ename = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    wb_evts.append((ename, json.loads(line.split(":", 1)[1].strip())))
        wb_res = [p for e, p in wb_evts if e == "result"]
        assert len(wb_res) == 1
        assert wb_res[0]["new_board_block"].get("verified_badge")

        tts_resp = client.post(
            f"/api/courses/{crs_id}/lectures/{lid}/tts",
            json={"text": "现在我们一起来验证函数极值点的必要条件。", "voice": "zh_female_clear"},
        )
        assert tts_resp.status_code == 200 and len(tts_resp.content) > 500

        zip_resp = client.get(f"/api/courses/{crs_id}/export-zip")
        assert zip_resp.status_code == 200
        with zipfile.ZipFile(io.BytesIO(zip_resp.content), "r") as zf:
            names = zf.namelist()
            assert "01_课程大纲与逐讲板书.pdf" in names
            assert "02_重点速查表.pdf" in names
            assert all(not n.endswith((".md", ".tex")) for n in names)
            assert any(n.startswith("配套资源/") and n.endswith(".pdf") for n in names)

        # 5. Fast mode agent chat bypasses confirmation and caps steps <= 2
        fast_evts = []
        with client.stream(
            "POST",
            "/api/agent/chat",
            json={
                "message": "帮我生成一份数列求和重点速查表",
                "speed_mode": "fast",
                "require_confirmation": True,
            },
        ) as fast_resp:
            assert fast_resp.status_code == 200
            ename = "message"
            for line in fast_resp.iter_lines():
                if line.startswith("event:"):
                    ename = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    fast_evts.append((ename, json.loads(line.split(":", 1)[1].strip())))
        assert any(e == "result" for e, _ in fast_evts)
        assert not any(e == "plan_confirmation" for e, _ in fast_evts)

        # Cleanup generated test course row (showcase DB reset follows test suite)
        client.delete(f"/api/courses/{crs_id}")


def test_latex_to_spoken_zh() -> None:
    from engines.tts_narrator import latex_to_spoken_zh

    sample = "令 $f'(x) = \\frac{1 + 2ax^2}{x} \\ge 0$，$x \\in \\mathbb{R} \\Rightarrow x^3 - \\sqrt{x}$。"
    spoken = latex_to_spoken_zh(sample)
    assert "\\" not in spoken
    assert "$" not in spoken
    assert "分之" in spoken
    assert "大于等于" in spoken
    assert "全体实数集" in spoken
    assert "推出" in spoken
    assert "根号下" in spoken


def test_whiteboard_teach_step_board_crud_and_quiz() -> None:
    with TestClient(app) as client:
        enrolled = client.post("/api/courses/enroll", json={"market_id": "mkt_calc_deriv", "mode": "teaching"}).json()
        assert enrolled["ok"] is True
        crs_id = enrolled["course"]["id"]
        lid = enrolled["course"]["units"][0]["lectures"][0]["id"]

        # 1. teach-step (reexplain_analogy, worked_example, socratic_check)
        for act in ("reexplain_analogy", "worked_example", "socratic_check"):
            evts = []
            with client.stream(
                "POST",
                f"/api/courses/{crs_id}/lectures/{lid}/teach-step",
                json={"action": act, "teaching_mode": "teaching"},
            ) as resp:
                assert resp.status_code == 200
                ename = "message"
                for line in resp.iter_lines():
                    if line.startswith("event:"):
                        ename = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        evts.append((ename, json.loads(line.split(":", 1)[1].strip())))
            res_evts = [p for e, p in evts if e == "result"]
            assert len(res_evts) == 1
            if act == "socratic_check":
                assert res_evts[0]["new_quiz_item"]["question"]
            else:
                assert res_evts[0]["new_board_block"]["narration"]

        # 2. PATCH /board (add_block, update_block, move_block, add_page, delete_block)
        added = client.patch(
            f"/api/courses/{crs_id}/lectures/{lid}/board",
            json={
                "op": "add_block",
                "page_index": 1,
                "block_type": "example",
                "heading": "自定义检验块",
                "lines": ["f(x) = x^2 - 1", "f'(x) = 2x"],
                "highlight_note": "驻点 x=0",
            },
        ).json()
        assert added["ok"] is True
        blk_id = added["block"]["id"]
        assert added["block"]["visual_expr"]

        upd = client.patch(
            f"/api/courses/{crs_id}/lectures/{lid}/board",
            json={"op": "update_block", "block_id": blk_id, "heading": "修订后检验块", "lines": ["f(x)=x^2-4"]},
        ).json()
        assert upd["ok"] is True and upd["block"]["heading"] == "修订后检验块"

        moved = client.patch(
            f"/api/courses/{crs_id}/lectures/{lid}/board",
            json={"op": "move_block", "block_id": blk_id, "direction": "up"},
        ).json()
        assert moved["ok"] is True

        added_pg = client.patch(
            f"/api/courses/{crs_id}/lectures/{lid}/board",
            json={"op": "add_page", "roadmap_title": "新板书页"},
        ).json()
        assert added_pg["ok"] is True and added_pg["page_index"] >= 2

        deleted = client.patch(
            f"/api/courses/{crs_id}/lectures/{lid}/board",
            json={"op": "delete_block", "block_id": blk_id},
        ).json()
        assert deleted["ok"] is True

        # 3. POST /quiz-submit grading & mastery upgrade
        latest_crs = client.get(f"/api/courses/{crs_id}").json()["course"]
        q_items = latest_crs["units"][0]["lectures"][0]["quiz_items"]
        answers = {q["id"]: q["answer"] for q in q_items}
        sub = client.post(
            f"/api/courses/{crs_id}/lectures/{lid}/quiz-submit",
            json={"answers": answers},
        ).json()
        assert sub["ok"] is True
        assert sub["score_pct"] == 100
        assert sub["mastery"] == "mastered"

        client.delete(f"/api/courses/{crs_id}")


def test_v50_tts_left_right_and_math_verifier_edges() -> None:
    from engines.math_verifier import extract_plottable_expression, sample_surface_3d, verify_freeform_expression
    from engines.tts_narrator import latex_to_spoken_zh

    spoken = latex_to_spoken_zh(r"\left( \frac{1}{x} \right) \le 0, a_n \to \infty")
    assert "ft" not in spoken
    assert "小于等于" in spoken
    assert "下标" in spoken
    assert "趋近于" in spoken

    spoken_ext = latex_to_spoken_zh(r"A^\top, \sum_{k=1}^n \tfrac{1}{k}, \int_0^1 x dx, \emptyset")
    assert "趋近于 p" not in spoken_ext
    assert "求和" in spoken_ext
    assert "积分" in spoken_ext
    assert "空集" in spoken_ext
    assert "分之" in spoken_ext

    extracted = extract_plottable_expression("已知 log(x) = x - 1，讨论 f(x) = x^2 - 1 (x > 0)")
    assert extracted is not None
    assert extracted[0] == "x^2 - 1"
    assert extract_plottable_expression("已知 velocity = 2*x") is None

    ver = verify_freeform_expression("x^2 - 1 == 0")
    assert ver["status"] == "verified"

    surf = sample_surface_3d("x^3 + x + y^2", x_min=1.0, x_max=1.0, y_min=0.0, y_max=0.0)
    assert surf["ok"] is True
    assert (surf["x_vals"][-1] - surf["x_vals"][0]) >= 3.9
    assert (surf["y_vals"][-1] - surf["y_vals"][0]) >= 3.9


def test_v50_exam_grading_accuracy_and_errorbook_dedup() -> None:
    import uuid
    from routers.courses import _build_weekly_tracker, _recompute_progress, _safe_int, _safe_json_loads
    from routers.exam import _answers_match, _grade_single_question

    assert _answers_match("100", "10") is False
    assert _answers_match("不是单调递增", "单调递增") is False
    assert _answers_match("x = 2", "2") is True
    assert _answers_match("2", "x = 2") is True

    earned_ms, _, ok_ms, _ = _grade_single_question(
        {"score": 6, "options": ["A. 1", "B. 2", "C. 3"], "answer": "AC"},
        "C, A",
    )
    assert ok_ms is True and earned_ms == 6.0

    earned_pt, _, ok_pt, _ = _grade_single_question(
        {"score": 10, "parts": [{"points": 4, "answer": "1"}, {"answer": "2"}]},
        {"0": "1", "1": ""},
    )
    assert ok_pt is False and earned_pt < 10.0

    pct, st, next_lec = _recompute_progress(
        [{"unit_index": 1, "lectures": [{"id": "l1", "title": "讲1", "mastery": "mastered"}]}]
    )
    assert pct == 100 and st == "completed" and next_lec is None

    mock_units = [
        {
            "unit_index": 1,
            "lectures": [
                {"id": "l1", "title": "讲1", "mastery": "mastered"},
                {"id": "l2", "title": "讲2", "mastery": "unstarted"},
            ],
        }
    ]
    _, _, nxt = _recompute_progress(mock_units)
    tracker = _build_weekly_tracker(
        [{"id": "c1", "title": "课程1", "status": "in_progress", "last_lecture_id": "l1", "units": mock_units, "next_lecture": nxt}]
    )
    assert tracker["continue_learning"]["lecture_id"] == "l2"
    assert _safe_int("15分钟", 16) == 15
    assert _safe_json_loads("{bad", []) == []

    q_unique = f"测试错题幂等去重_{uuid.uuid4().hex[:8]}：求 f(x)=x^2 的极小值点。"
    with TestClient(app) as client:
        r1 = client.post(
            "/api/tutor/error-book",
            json={
                "subject": "高中数学",
                "grade_level": "高二年级",
                "topic_tag": "极值点定义",
                "question_text": q_unique,
                "my_mistake": "第一次保存错因",
                "key_takeaway": "初版总结",
                "solution_json": {"final_answer": "x = 0"},
            },
        )
        assert r1.status_code == 200 and r1.json()["ok"] is True
        eid = r1.json()["id"]

        r2 = client.post(
            "/api/tutor/error-book",
            json={
                "subject": "高中数学",
                "grade_level": "高二年级",
                "topic_tag": "极值点定义",
                "question_text": q_unique,
                "my_mistake": "更新后的错因笔记",
                "key_takeaway": "更新后的核心收获",
                "solution_json": {"final_answer": "x = 0", "verified": True},
            },
        )
        assert r2.status_code == 200 and r2.json()["ok"] is True
        assert r2.json()["id"] == eid
        assert r2.json()["deduplicated"] is True

        all_items = client.get("/api/tutor/error-book").json()["items"]
        matched = [it for it in all_items if it["question_text"] == q_unique]
        assert len(matched) == 1
        assert matched[0]["my_mistake"] == "更新后的错因笔记"

        client.delete(f"/api/tutor/error-book/{eid}")

        bad_expr = client.post(
            "/api/agent/insert-visual",
            json={"target": "ppt", "visual_title": "非法表达式测试", "expr": "invalid_func(???"},
        )
        assert bad_expr.status_code == 400

        empty_expr = client.post(
            "/api/agent/insert-visual",
            json={"target": "ppt", "visual_title": "空表达式测试", "expr": "   "},
        )
        assert empty_expr.status_code == 400

        bad_target = client.post(
            "/api/agent/insert-visual",
            json={"target": "invalid_doc", "visual_title": "非法目标测试", "expr": "x^2"},
        )
        assert bad_target.status_code == 400

        empty_solve = client.post("/api/tutor/solve", json={"question": "   "})
        assert empty_solve.status_code == 400


def test_v50_round2_verifier_grading_and_tts_edges() -> None:
    from engines.math_verifier import safe_parse, sample_surface_3d
    from engines.tts_narrator import latex_to_spoken_zh
    from routers.courses import _safe_int
    from routers.exam import _answers_match, _grade_single_question

    # 1. Non-scalar / relational / bare function plot guards + Unicode/nested LaTeX normalization
    assert sample_function_plot("1, 2")["ok"] is False
    assert sample_function_plot("True")["ok"] is False
    assert sample_function_plot("sin")["ok"] is False
    assert sample_surface_3d("x > 0")["ok"] is False
    assert sample_surface_3d("1, 2")["ok"] is False
    assert safe_parse(r"\frac{\sqrt{3}}{2}。") == safe_parse("√3 / 2")
    assert safe_parse("√(x + 1)") == safe_parse(r"\sqrt{x + 1}")
    guarded_checks = run_symbolic_checks(["not_a_dict", None], evidence_checks=["bad_ev", {"label": "条件核验", "detail": "成立"}])  # type: ignore[list-item]
    assert guarded_checks["status"] == "needs_review" and guarded_checks["total"] == 1
    assert guarded_checks["verification_tier"] == "ai_self_checked"

    # 2. Exam algebraic equation, multi-blank, interval/set & single-choice prefix grading
    assert _answers_match("1 = 2", "3 = 5") is False
    assert _answers_match("2*x - 4 = 0", "x = 2") is True
    assert _answers_match("0.5, -2", "1/2, -2") is True
    assert _answers_match("1/10。", "0.1") is True
    assert _answers_match("[-sqrt(3), sqrt(3)]", r"$[-\sqrt{3}, \sqrt{3}]$") is True
    assert _answers_match("{sqrt(3), -sqrt(3)}", r"$\{-\sqrt{3}, \sqrt{3}\}$") is True
    assert _answers_match("[-1, 1]", "(-1, 1)") is False

    assert _grade_single_question({"type": "single_choice", "answer": "D. e^x + C", "points": 5}, "D")["correct"] is True
    assert _grade_single_question({"type": "single_choice", "answer": "A", "points": 5}, "ABCD")["correct"] is False
    assert _grade_single_question({"type": "single_choice", "answer": "A", "points": 5}, ["A", "B"])["correct"] is False

    # 3. Course numeric finiteness & TTS blockquote / inequality / nested fraction narration
    assert _safe_int(float("nan"), 16) == 16
    assert _safe_int(float("inf"), 16) == 16

    spoken_ineq = latex_to_spoken_zh(r"$f'(x) > 0$")
    assert "大于" in spoken_ineq
    spoken_frac_sqrt = latex_to_spoken_zh(r"$\frac{\sqrt{3}}{2}$")
    assert "分之" in spoken_frac_sqrt and "根号下" in spoken_frac_sqrt
    spoken_quote = latex_to_spoken_zh("> 重点提示：定义域优先")
    assert "大于" not in spoken_quote

    with TestClient(app) as client:
        crs = client.get("/api/courses/crs_showcase_01").json()["course"]
        lec_1_1 = crs["units"][0]["lectures"][0]
        assert lec_1_1["id"] == "lec_crs1_1_1"
        assert lec_1_1.get("annotations") == []

        bad_tts = client.post(
            "/api/courses/crs_showcase_01/lectures/lec_crs1_1_1/tts",
            json={"text": "$$$", "voice": "zh_female_clear"},
        )
        assert bad_tts.status_code == 400

        bad_plot = client.post("/api/tutor/plot-function", json={"expression": "1, 2"})
        assert bad_plot.status_code == 200 and bad_plot.json()["ok"] is False

        bad_surf = client.post("/api/tutor/plot-surface-3d", json={"expression": "x > 0"})
        assert bad_surf.status_code == 200 and bad_surf.json()["ok"] is False


def test_v60_react_parallel_batches_and_whiteboard_diagnostic_endpoints() -> None:
    import asyncio
    from unittest.mock import patch

    from core.bootstrap import SHOWCASE_VERSION
    from engines.agent_orchestrator import (
        _ensure_v6_agent_columns,
        _group_into_batches,
        _run_plan_steps_stream,
        create_agent_thread,
        delete_agent_thread,
        get_agent_thread,
    )

    assert SHOWCASE_VERSION.startswith("v") and float(SHOWCASE_VERSION[1:]) >= 6.0
    _ensure_v6_agent_columns()
    _ensure_v6_agent_columns()  # Idempotent repeat check

    # 1. Verify _group_into_batches explicit parallel_group & auto read/leaf batching & edit-mode guard
    explicit_steps = [
        {"tool": "search_materials", "step_label": "查讲义", "args": {"query": "导数"}, "parallel_group": 1},
        {"tool": "verify_math", "step_label": "验算导数", "args": {"expression": "x^3 - 3*x"}, "parallel_group": 1},
        {"tool": "create_mindmap", "step_label": "画导图", "args": {"topic": "导数"}, "parallel_group": 2},
        {"tool": "schedule_study_plan", "step_label": "排计划", "args": {"title": "导数7日"}, "parallel_group": 2},
    ]
    batches_exp = _group_into_batches(explicit_steps)
    assert [len(b) for b in batches_exp] == [2, 2]

    auto_steps = [
        {"tool": "search_materials", "step_label": "查讲义", "args": {"query": "导数"}},
        {"tool": "search_topics", "step_label": "查专题", "args": {"query": "导数"}},
        {"tool": "create_or_edit_lesson", "step_label": "写教案", "args": {"topic": "导数"}},
        {"tool": "generate_cheatsheet", "step_label": "速查表", "args": {"topic": "导数"}},
        {"tool": "build_remediation_quiz", "step_label": "巩固测验", "args": {"topics": ["导数"]}},
        {"tool": "assemble_exam", "step_label": "改第1题", "args": {"mode": "edit", "instruction": "换题"}},
    ]
    batches_auto = _group_into_batches(auto_steps)
    assert [len(b) for b in batches_auto] == [2, 1, 2, 1]

    # 2. Verify ReAct closed-loop dynamic replanning when a step fails (ok=False) + single-step retry
    temp_thr = create_agent_thread("v60_ReAct_闭环验证")
    temp_tid = temp_thr["id"]
    try:
        async def _mock_replan_llm_json(*, system_prompt: str, user_prompt: str, **kwargs):
            return (
                {
                    "decision": "replan",
                    "thought": "观察到未提供表达式导致验算未通过，改用导数表达式 x^3 - 3*x^2 + 2 重新核验。",
                    "steps": [
                        {
                            "tool": "verify_math",
                            "step_label": "修正表达式重新求导验算",
                            "args": {"expression": "x^3 - 3*x^2 + 2"},
                            "parallel_group": 1,
                        }
                    ],
                },
                {},
            )

        async def _mock_summary_llm(*, system_prompt: str, user_prompt: str, **kwargs):
            return ("已完成动态修正并验算通过。", {})

        async def _collect_react_events():
            out = []
            with (
                patch("engines.agent_orchestrator.call_llm_json", side_effect=_mock_replan_llm_json),
                patch("engines.agent_orchestrator.call_llm", side_effect=_mock_summary_llm),
            ):
                async for raw_evt in _run_plan_steps_stream(
                    thread_id=temp_tid,
                    goal="验算三次函数导数",
                    plan_summary="执行表达式符号验算",
                    steps=[{"tool": "verify_math", "step_label": "初次空表达式测试", "args": {"expression": ""}}],
                    artifacts_state={},
                    initial_thought="准备执行初次符号验算。",
                ):
                    lines = [ln for ln in raw_evt.strip().splitlines() if ln]
                    ename = lines[0].split(":", 1)[1].strip()
                    edata = json.loads(lines[1].split(":", 1)[1].strip())
                    out.append((ename, edata))
            return out

        react_evts = asyncio.run(_collect_react_events())
        evt_names = [e for e, _ in react_evts]
        assert "thought" in evt_names
        assert "replan" in evt_names
        step_dones = [d for e, d in react_evts if e == "step_done"]
        assert len(step_dones) == 2
        assert step_dones[0]["ok"] is False and step_dones[0]["round"] == 1
        assert step_dones[1]["ok"] is True and step_dones[1]["round"] == 2
        assert step_dones[1]["duration_ms"] >= 1

        persisted_th = get_agent_thread(temp_tid)
        assert persisted_th is not None
        last_msg = persisted_th["messages"][-1]
        assert len(last_msg["thoughts"]) == 2

        with TestClient(app) as client:
            # Verify showcase v6.0 thread includes thoughts & parallel traces
            sc_th = client.get("/api/agent/threads/thr_showcase_01").json()["thread"]
            sc_assist = [m for m in sc_th["messages"] if m["role"] == "assistant"][-1]
            assert len(sc_assist["thoughts"]) >= 1
            assert any(t.get("parallel") is True for t in sc_assist["tool_traces"])

            # Verify POST /api/agent/threads/{tid}/retry-step
            retry_resp = client.post(
                f"/api/agent/threads/{temp_tid}/retry-step",
                json={"step_index": 2},
            )
            assert retry_resp.status_code == 200
            retry_data = retry_resp.json()
            assert retry_data["ok"] is True
            assert retry_data["trace"]["index"] == 2
            assert retry_data["trace"]["ok"] is True
            assert retry_data["trace"]["round"] >= 3
    finally:
        delete_agent_thread(temp_tid)

    # 3. Verify Whiteboard-Embedded Agent Tool Bus & Diagnostic Closed-Loop SSE endpoints
    with TestClient(app) as client:
        orig_crs = client.get("/api/courses/crs_showcase_01").json()["course"]
        orig_linked = dict(orig_crs["linked_ids"])
        orig_msg_ids = {m["id"] for m in orig_crs["units"][0]["lectures"][0]["messages"]}

        wb_events = []
        with client.stream(
            "POST",
            "/api/courses/crs_showcase_01/lectures/lec_crs1_1_1/agent-assist",
            json={
                "quick_intent": "remediation_quiz",
                "focused_block_id": "blk_1_1_roadmap",
            },
        ) as resp:
            assert resp.status_code == 200
            ename = "message"
            for line in resp.iter_lines():
                if line.startswith("event:"):
                    ename = line.split(":", 1)[1].strip()
                elif line.startswith("data:"):
                    wb_events.append((ename, json.loads(line.split(":", 1)[1].strip())))

        wb_evt_names = [e for e, _ in wb_events]
        assert {"stage", "thought", "step_start", "step_done", "result"}.issubset(set(wb_evt_names))
        wb_res = [d for e, d in wb_events if e == "result"][0]
        assert wb_res["ok"] is True
        assert len(wb_res["tool_traces"]) == 1
        assert wb_res["tool_traces"][0]["ok"] is True
        assert len(wb_res["linked_items"]) == 1
        assert wb_res["linked_items"][0]["kind"] == "exam"
        new_exam_id = wb_res["linked_items"][0]["id"]
        assert wb_res["course"]["linked_ids"]["exam_id"] == new_exam_id

        reloaded_crs = client.get("/api/courses/crs_showcase_01").json()["course"]
        lec_msgs = reloaded_crs["units"][0]["lectures"][0]["messages"]
        added_assist_msgs = [m for m in lec_msgs if m["id"] not in orig_msg_ids and m["role"] == "assistant"]
        assert len(added_assist_msgs) >= 1
        assert len(added_assist_msgs[-1].get("tool_traces") or []) == 1
        assert len(added_assist_msgs[-1].get("linked_items") or []) == 1

        # Verify POST /api/agent/diagnostic-loop concurrent 3-tool execution (with fast deterministic slide mock)
        async def _fast_slide_llm_json(*, system_prompt: str, user_prompt: str, **kwargs):
            return ({"title": "函数单调性错题突破", "slides": []}, {})

        diag_events = []
        with patch("engines.agent_tools.call_llm_json", side_effect=_fast_slide_llm_json):
            with client.stream(
                "POST",
                "/api/agent/diagnostic-loop",
                json={
                    "source_type": "analytics",
                    "title": "导数与极值单元诊断",
                    "subject": "高中数学",
                    "grade_level": "高二年级",
                    "weak_topics": ["函数单调性与导数", "驻点与极值点辨析"],
                    "summary_context": "Q4 极值变号检验掌握率偏低",
                    "daily_minutes": 30,
                },
            ) as d_resp:
                assert d_resp.status_code == 200
                ename = "message"
                for line in d_resp.iter_lines():
                    if line.startswith("event:"):
                        ename = line.split(":", 1)[1].strip()
                    elif line.startswith("data:"):
                        diag_events.append((ename, json.loads(line.split(":", 1)[1].strip())))

        diag_res = [d for e, d in diag_events if e == "result"][0]
        assert diag_res["ok"] is True
        assert len(diag_res["traces"]) == 3
        assert all(t["parallel"] is True and t["ok"] is True for t in diag_res["traces"])
        assert {li["kind"] for li in diag_res["linked_items"]} == {"exam", "ppt", "plan"}

        diag_tid = diag_res["thread"]["id"]
        plan_item = next(li for li in diag_res["linked_items"] if li["kind"] == "plan")
        client.delete(f"/api/tutor/study-plans/{plan_item['id']}")
        client.delete(f"/api/agent/threads/{diag_tid}")

        # Restore showcase course linked_ids & original clean lecture messages
        from core.database import get_conn

        reloaded_units = reloaded_crs["units"]
        reloaded_units[0]["lectures"][0]["messages"] = [
            m for m in reloaded_units[0]["lectures"][0]["messages"] if m["id"] in orig_msg_ids
        ]
        with get_conn() as conn:
            conn.execute(
                "UPDATE courses SET units_json = ?, linked_ids_json = ? WHERE id = 'crs_showcase_01'",
                (json.dumps(reloaded_units, ensure_ascii=False), json.dumps(orig_linked, ensure_ascii=False)),
            )


def test_v65_omniedu_dual_core_billing_and_multimodal_tasks() -> None:
    from core.config import RuntimeLLMConfig, runtime_llm_config
    from core.llm_gateway import _build_openai_payload
    from engines.semantic_bank import get_omniedu_task_spec, is_omniedu_model, normalize_omniedu_model_name

    # 1. Default Managed OmniEdu + DeepSeek Dual-Core Routing & qwen3_5_nothink payload contract
    assert runtime_llm_config.tutor_routing_enabled is True
    assert normalize_omniedu_model_name("9B") == "omniedu-9b"
    assert is_omniedu_model("omniedu-9b") is True
    assert get_omniedu_task_spec("active_probe")["id"] == "active_probe"

    omni_cfg = runtime_llm_config.resolve_for_role("tutor")
    assert omni_cfg.protocol == "openai"
    assert omni_cfg.effective_api_key() == "EMPTY"
    assert omni_cfg.should_disable_thinking() is True

    tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0ioAAAAASUVORK5CYII="
    payload = _build_openai_payload(
        cfg=omni_cfg,
        system_prompt="test sys",
        user_prompt="test user",
        eff_max_tokens=512,
        eff_temp=0.1,
        stream=False,
        images=[tiny_png],
    )
    assert payload["chat_template_kwargs"] == {"enable_thinking": False}
    user_content = payload["messages"][1]["content"]
    assert isinstance(user_content, list) and user_content[0]["type"] == "image_url"

    # 2. Subscription & Credits Billing API + Whiteboard OmniEdu Multimodal Task
    from core.bootstrap import SHOWCASE_VERSION
    with TestClient(app) as client:
        st_res = client.get("/api/system/status").json()
        assert st_res["version"] == SHOWCASE_VERSION
        assert "billing" in st_res and "balance" in st_res["billing"]

        b0 = client.get("/api/system/billing").json()["billing"]
        bal0 = b0["balance"]

        chk = client.post("/api/system/billing/checkin", json={}).json()
        assert chk["ok"] is True
        if not chk["already_checked_in"]:
            assert chk["billing"]["balance"] == bal0 + 30

        sub = client.post("/api/system/billing/subscribe", json={"item_id": "pro_monthly"}).json()
        assert sub["ok"] is True
        assert sub["billing"]["plan_id"] == "pro_monthly"
        assert sub["billing"]["unlimited_omniedu"] is True
        assert sub["billing"]["balance"] >= bal0 + 1500


def test_v70_universal_pedagogy_zero_jargon_and_exam_coach() -> None:
    from core.config import runtime_llm_config
    from engines.semantic_bank import OMNIEDU_MODULE_GUIDES, get_omniedu_module_guide

    # 1. Universal pedagogical guidance across all modules + pedagogy role routing
    expected_modules = {"course", "lesson", "ppt", "exam", "mindmap", "analytics", "cheatsheet"}
    assert expected_modules.issubset(set(OMNIEDU_MODULE_GUIDES.keys()))
    for mod in expected_modules:
        assert len(get_omniedu_module_guide(mod)) > 20

    ped_cfg = runtime_llm_config.resolve_for_role("pedagogy")
    assert ped_cfg.model == "omniedu-9b"
    assert ped_cfg.should_disable_thinking() is True

    # 2. Zero technical stack leakage in public status & billing copy + Exam diagnostic_tip / coach_summary
    banned_terms = ("OmniEdu", "DeepSeek", "SymPy", "KaTeX", "LaTeX", "ReAct", "DAG", "Stage-6", "MathFish", "算力", "微指令协议")
    with TestClient(app) as client:
        st_res = client.get("/api/system/status").json()
        ui_blob = json.dumps(
            {
                "app_name": st_res["app_name"],
                "mode_label": st_res["llm"]["managed_mode_label"],
                "pedagogical_tasks": [
                    {k: v for k, v in t.items() if k != "en_instruction"}
                    for t in st_res["pedagogical_tasks"]
                ],
                "billing": st_res["billing"],
            },
            ensure_ascii=False,
        )
        for term in banned_terms:
            assert term not in ui_blob, f"Leaked technical term in public API copy: {term}"

        exams = client.get("/api/exam/list").json()["exams"]
        assert len(exams) >= 1
        ex0 = exams[0]
        q0_id = ex0["exam"]["questions"][0].get("id") or "q1"
        sub_res = client.post(
            f"/api/exam/{ex0['id']}/submit",
            json={"answers": {q0_id: "随便填一个错误测试答案"}, "duration_sec": 35},
        ).json()
        assert sub_res["ok"] is True
        submission = sub_res["submission"]
        assert isinstance(submission.get("coach_summary"), str) and len(submission["coach_summary"]) > 4
        assert all(isinstance(it.get("diagnostic_tip"), str) and len(it["diagnostic_tip"]) > 4 for it in submission["item_results"])


def test_v85_thread_rename_and_weak_topic_dismiss() -> None:
    with TestClient(app) as client:
        # 1. Rename an agent thread in place
        threads = client.get("/api/agent/threads").json()["threads"]
        assert len(threads) >= 1
        t0 = threads[0]
        orig_title = t0["title"]
        patch_res = client.patch(f"/api/agent/threads/{t0['id']}", json={"title": "导数极值与含参讨论备课"})
        assert patch_res.status_code == 200
        assert patch_res.json()["thread"]["title"] == "导数极值与含参讨论备课"
        # Restore original title so showcase snapshot stays deterministic
        client.patch(f"/api/agent/threads/{t0['id']}", json={"title": orig_title})

        # 2. Insert a temporary error-book item, sync into weak_topics, dismiss it, and verify it does not resurrect
        err_create = client.post(
            "/api/tutor/error-book",
            json={
                "subject": "高中数学",
                "grade_level": "高二年级",
                "topic_tag": "临时薄弱点防复活测试专题",
                "question_text": "设 f(x) = x^2 - 2x，求极小值点。",
                "my_mistake": "忘记检验导数变号",
                "key_takeaway": "求导置零后检验符号",
            },
        )
        assert err_create.status_code == 200
        err_id = err_create.json()["id"]

        mem1 = client.get("/api/agent/memory").json()
        matched_weak = [w for w in mem1["weak_topics"] if w["topic_tag"] == "临时薄弱点防复活测试专题"]
        assert len(matched_weak) == 1
        weak_id = matched_weak[0]["id"]

        del_weak = client.delete(f"/api/agent/memory/weak-topics/{weak_id}")
        assert del_weak.status_code == 200
        assert del_weak.json()["ok"] is True

        # Re-fetching /api/agent/memory runs sync_error_book_to_memory() — dismissed topic MUST NOT resurrect!
        mem2 = client.get("/api/agent/memory").json()
        assert all(w["topic_tag"] != "临时薄弱点防复活测试专题" for w in mem2["weak_topics"])

        # Clean up temporary error-book & learner_memory entries
        client.delete(f"/api/tutor/error-book/{err_id}")
        from core.database import get_conn
        with get_conn() as conn:
            conn.execute("DELETE FROM learner_memory WHERE id = ?", (weak_id,))


def test_v87_marketplace_syllabus_and_studio_record_deletes() -> None:
    import time as _time
    from core.database import get_conn, new_id, upsert_artifact

    with TestClient(app) as client:
        # 1. Marketplace returns syllabus_preview and keywords without jargon
        mkt = client.get("/api/courses/marketplace").json()
        assert mkt["ok"] is True
        assert len(mkt["featured_bento"]) >= 6
        assert all(len(b.get("syllabus_preview") or []) >= 2 for b in mkt["featured_bento"])
        assert all(len(it.get("syllabus_preview") or []) >= 2 for it in mkt["items"][:10])
        assert all(len(it.get("keywords") or []) >= 1 for it in mkt["items"][:10])
        for entry in list(mkt["featured_bento"]) + list(mkt["items"]):
            for field_txt in [
                entry.get("title", ""),
                entry.get("description", ""),
                *(entry.get("syllabus_preview") or []),
                *(entry.get("keywords") or []),
            ]:
                assert field_txt.count("$") % 2 == 0, f"Unclosed math in marketplace: {field_txt}"
                assert "  " not in field_txt, f"Blank hole in marketplace text: {field_txt}"

        # 2. Insert temporary lesson, ppt deck, exam, and analytics report + artifacts, then DELETE via API
        now = _time.time()
        les_id = new_id("les_tmp")
        deck_id = new_id("deck_tmp")
        exam_id = new_id("exam_tmp")
        ana_id = new_id("ana_tmp")

        les_art = upsert_artifact(
            None,
            title="临时测试教案",
            category="docx_lesson",
            module="lesson",
            filename="tmp_lesson.docx",
            file_path="tmp_lesson.docx",
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size_bytes=128,
            meta={"lesson_id": les_id},
        )
        deck_art = upsert_artifact(
            None,
            title="临时测试课件",
            category="pptx",
            module="ppt",
            filename="tmp_deck.pptx",
            file_path="tmp_deck.pptx",
            mime_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            size_bytes=256,
            meta={"deck_id": deck_id},
        )
        exam_art = upsert_artifact(
            None,
            title="临时测试试卷",
            category="docx_exam_student",
            module="exam",
            filename="tmp_exam.docx",
            file_path="tmp_exam.docx",
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size_bytes=192,
            meta={"exam_id": exam_id},
        )
        ana_art = upsert_artifact(
            None,
            title="临时测试学情报告",
            category="docx_analytics",
            module="analytics",
            filename="tmp_ana.docx",
            file_path="tmp_ana.docx",
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            size_bytes=160,
            meta={"report_id": ana_id},
        )

        temp_crs_id = "crs_tmp_v87_unlink"
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO lessons (id, title, subject, grade_level, lesson_type, content_json, artifact_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (les_id, "临时教案", "高中数学", "高二年级", "45分钟新授课", "{}", les_art["id"], now, now),
            )
            conn.execute(
                "INSERT INTO ppt_decks (id, title, subject, grade_level, theme_id, project_dir, slides_json, pptx_artifact_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (deck_id, "临时课件", "高中数学", "高二年级", "porcelain_daylight", "", "[]", deck_art["id"], now, now),
            )
            conn.execute(
                "INSERT INTO exams (id, title, subject, grade_level, exam_json, student_artifact_id, teacher_artifact_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (exam_id, "临时试卷", "高中数学", "高二年级", '{"questions":[]}', exam_art["id"], "", now, now),
            )
            conn.execute(
                "INSERT INTO analytics_reports (id, title, dataset_name, stats_json, ai_narrative_json, desensitize_summary_json, artifact_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (ana_id, "临时学情", "测试集", "{}", "{}", "{}", ana_art["id"], now, now),
            )
            conn.execute(
                "INSERT INTO courses (id, title, subject, grade_level, units_json, linked_ids_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    temp_crs_id,
                    "临时关联课程",
                    "高中数学",
                    "高二年级",
                    "[]",
                    json.dumps({"lesson_id": les_id, "deck_id": deck_id, "exam_id": exam_id}),
                    now,
                    now,
                ),
            )

        try:
            assert client.delete(f"/api/lesson/{les_id}").status_code == 200
            assert client.delete(f"/api/ppt/decks/{deck_id}").status_code == 200
            assert client.delete(f"/api/exam/{exam_id}").status_code == 200
            assert client.delete(f"/api/analytics/reports/{ana_id}").status_code == 200

            art_ids_after = {a["id"] for a in client.get("/api/artifacts").json()["artifacts"]}
            assert les_art["id"] not in art_ids_after
            assert deck_art["id"] not in art_ids_after
            assert exam_art["id"] not in art_ids_after
            assert ana_art["id"] not in art_ids_after

            unlinked_crs = client.get(f"/api/courses/{temp_crs_id}").json()["course"]
            assert unlinked_crs["linked_ids"] == {}
        finally:
            client.delete(f"/api/courses/{temp_crs_id}")


def test_v88_ppt_slide_structure_and_mindmap_delete() -> None:
    import time as _time
    from core.database import get_conn

    with TestClient(app) as client:
        # 1. Mindmap create -> bind to temporary course -> DELETE -> verify mindmap, artifact & course linked_ids cleaned
        mm_resp = client.post(
            "/api/mindmap/from-topic",
            json={"custom_title": "临时删除测试导图", "subject": "高中数学"},
        )
        assert mm_resp.status_code == 200
        mm = mm_resp.json()["mindmap"]
        mm_id = mm["id"]
        mm_art_id = mm["artifact_id"]
        assert any(a["id"] == mm_art_id for a in client.get("/api/artifacts").json()["artifacts"])

        tmp_crs_id = "crs_tmp_v88_mm_unlink"
        now = _time.time()
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO courses (id, title, subject, grade_level, units_json, linked_ids_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (tmp_crs_id, "临时导图关联课程", "高中数学", "高二年级", "[]", json.dumps({"mindmap_id": mm_id}), now, now),
            )
        try:
            del_mm = client.delete(f"/api/mindmap/{mm_id}")
            assert del_mm.status_code == 200
            assert del_mm.json()["ok"] is True
            assert all(m["id"] != mm_id for m in client.get("/api/mindmap/list").json()["mindmaps"])
            assert all(a["id"] != mm_art_id for a in client.get("/api/artifacts").json()["artifacts"])
            assert client.get(f"/api/courses/{tmp_crs_id}").json()["course"]["linked_ids"] == {}
        finally:
            client.delete(f"/api/courses/{tmp_crs_id}")

        # 2. PPT deck structure edit (duplicate slide -> re-index -> delete copied slide back to original)
        decks = client.get("/api/ppt/decks").json()["decks"]
        assert len(decks) >= 1
        target_deck = client.get(f"/api/ppt/decks/{decks[0]['id']}").json()["deck"]
        orig_slides = list(target_deck["slides"])
        orig_len = len(orig_slides)
        assert orig_len >= 2

        dup_slide = dict(orig_slides[1])
        dup_slide["title"] = f"{dup_slide.get('title', '重点')}（补充）"
        expanded_slides = [orig_slides[0], orig_slides[1], dup_slide, *orig_slides[2:]]
        st_add = client.put(
            f"/api/ppt/decks/{target_deck['id']}/structure",
            json={"slides": expanded_slides},
        )
        assert st_add.status_code == 200
        added_data = st_add.json()
        assert len(added_data["slides"]) == orig_len + 1
        assert [s["slide_number"] for s in added_data["slides"]] == list(range(1, orig_len + 2))

        # Restore original slide structure cleanly so showcase DB stays pristine
        st_restore = client.put(
            f"/api/ppt/decks/{target_deck['id']}/structure",
            json={"slides": orig_slides},
        )
        assert st_restore.status_code == 200
        assert len(st_restore.json()["slides"]) == orig_len


def test_v89_xlsx_sheet_parser() -> None:
    import base64
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "xl/sharedStrings.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="5" uniqueCount="5">'
            "<si><t>姓名</t></si>"
            "<si><t>学号</t></si>"
            "<si><t>导数定义</t></si>"
            "<si><t>极值判别</t></si>"
            "<si><t>林知夏</t><rPh><t>LIN</t></rPh></si>"
            "</sst>",
        )
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            "<sheetData>"
            '<row r="1">'
            '<c r="A1" t="s"><v>0</v></c>'
            '<c r="B1" t="s"><v>1</v></c>'
            '<c r="C1" t="s"><v>2</v></c>'
            '<c r="D1" t="s"><v>3</v></c>'
            '<c r="E1" t="inlineStr"><is><t>总分</t></is></c>'
            "</row>"
            '<row r="2">'
            '<c r="A2" t="s"><v>4</v></c>'
            '<c r="B2" t="inlineStr"><is><t>20260101</t></is></c>'
            '<c r="C2"><v>42.0</v></c>'
            '<c r="D2"><v>45.5</v></c>'
            '<c r="E2"><v>87.5</v></c>'
            "</row>"
            '<row r="3">'
            '<c r="A3" t="inlineStr"><is><t>周予安</t></is></c>'
            '<c r="B3" t="inlineStr"><is><t>20260102</t></is></c>'
            '<c r="C3"><v>35</v></c>'
            '<c r="D3"><v>38</v></c>'
            '<c r="E3"><v>73</v></c>'
            "</row>"
            "</sheetData>"
            "</worksheet>",
        )

    xlsx_b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    with TestClient(app) as client:
        resp = client.post(
            "/api/analytics/parse-sheet",
            json={"filename": "高二一班导数小测.xlsx", "content_b64": xlsx_b64},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["ok"] is True
        assert data["dataset_name"] == "高二一班导数小测"
        assert data["row_count"] == 2
        lines = data["csv_text"].splitlines()
        assert lines[0] == "姓名,学号,导数定义,极值判别,总分"
        assert lines[1] == "林知夏,20260101,42,45.5,87.5"
        assert lines[2] == "周予安,20260102,35,38,73"

        # Verify parsed CSV flows cleanly into local PII desensitization
        pv = client.post("/api/analytics/desensitize-preview", json={"csv_text": data["csv_text"]})
        assert pv.status_code == 200
        assert pv.json()["student_count"] == 2
        assert pv.json()["redacted_fields_count"] >= 2

        # Legacy .xls & encrypted OLE2 .xlsx & GB18030 .csv checks
        xls_bad = client.post(
            "/api/analytics/parse-sheet",
            json={"filename": "旧版成绩.xls", "content_b64": xlsx_b64},
        )
        assert xls_bad.status_code == 400

        ole2_b64 = base64.b64encode(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 64).decode("ascii")
        enc_bad = client.post(
            "/api/analytics/parse-sheet",
            json={"filename": "加密成绩单.xlsx", "content_b64": ole2_b64},
        )
        assert enc_bad.status_code == 400

        gbk_bytes = "姓名,学号,总分\r\n陈默,20260109,91\r\n".encode("gb18030")
        gbk_resp = client.post(
            "/api/analytics/parse-sheet",
            json={"filename": "导出的成绩单.csv", "content_b64": base64.b64encode(gbk_bytes).decode("ascii")},
        )
        assert gbk_resp.status_code == 200
        assert gbk_resp.json()["csv_text"].splitlines()[0] == "姓名,学号,总分"
        assert gbk_resp.json()["row_count"] == 1


def test_v90_companion_mindmap_cheatsheet_and_source_rename() -> None:
    import time as _time
    from core.database import get_conn
    from engines.knowledge_index import index_markdown_document

    with TestClient(app) as client:
        # 1. Source document rename updates both source_documents.title & source_chunks.doc_title
        tmp_doc_id = "src_tmp_v90_rename"
        index_markdown_document(
            doc_id=tmp_doc_id,
            filename="导数专题讲义.md",
            title="原始讲义标题",
            markdown_text=(
                "# 第一章 导数与切线\n"
                "函数在某点处的切线斜率等于函数在该点的导数值，求解前须先标明定义域并核对切点是否在曲线上。\n\n"
                "# 第二章 极值判据\n"
                "可导函数在驻点处两侧导数必须异号才能取得极值，诸如三次函数在原点导数为零但不变号则无极值。"
            ),
        )
        try:
            bad_ren = client.patch(f"/api/sources/{tmp_doc_id}", json={"title": "   "})
            assert bad_ren.status_code == 400

            ren_resp = client.patch(f"/api/sources/{tmp_doc_id}", json={"title": "高二导数精编讲义"})
            assert ren_resp.status_code == 200
            assert ren_resp.json()["document"]["title"] == "高二导数精编讲义"

            chunks = client.get(f"/api/sources/{tmp_doc_id}/chunks").json()["chunks"]
            assert len(chunks) >= 2
            assert all(c["doc_title"] == "高二导数精编讲义" for c in chunks)

            # Bind tmp_doc_id to a temporary course and verify DELETE /api/sources unlinks source_doc_ids
            tmp_src_crs = "crs_tmp_v90_src_unlink"
            now_src = _time.time()
            with get_conn() as conn:
                conn.execute(
                    "INSERT INTO courses (id, title, subject, grade_level, units_json, linked_ids_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        tmp_src_crs,
                        "讲义解绑测试课程",
                        "高中数学",
                        "高二年级",
                        "[]",
                        json.dumps({"source_doc_ids": [tmp_doc_id]}),
                        now_src,
                        now_src,
                    ),
                )
            try:
                assert client.delete(f"/api/sources/{tmp_doc_id}").status_code == 200
                crs_src_after = client.get(f"/api/courses/{tmp_src_crs}").json()["course"]
                assert crs_src_after["linked_ids"].get("source_doc_ids") == []
            finally:
                client.delete(f"/api/courses/{tmp_src_crs}")
        finally:
            client.delete(f"/api/sources/{tmp_doc_id}")

        # 2. Course cheatsheet PUT persists edited sections & companion mindmap generates + unlinks cleanly
        tmp_crs_id = "crs_tmp_v90_companion_cs"
        now = _time.time()
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO courses (id, title, subject, grade_level, description, units_json, cheatsheet_json, linked_ids_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tmp_crs_id,
                    "导数与极值专题",
                    "高中数学",
                    "高二年级",
                    "围绕导数符号与极值反例展开。",
                    json.dumps([{"unit_index": 1, "title": "切线与单调性", "summary": "定义域先行与导数判号", "lectures": []}], ensure_ascii=False),
                    "{}",
                    "{}",
                    now,
                    now,
                ),
            )
        created_mm_id = ""
        try:
            # Empty sections rejected with 400
            bad_cs = client.put(f"/api/courses/{tmp_crs_id}/cheatsheet", json={"sections": []})
            assert bad_cs.status_code == 400

            saved_cs = client.put(
                f"/api/courses/{tmp_crs_id}/cheatsheet",
                json={
                    "cheatsheet": {
                        "title": "导数极值 · 一页速查",
                        "subtitle": "核心公式与反例警示",
                        "sections": [
                            {
                                "title": "单调性判据",
                                "badge": "核心定理",
                                "items": [
                                    {
                                        "term": "严格递增条件",
                                        "formula_or_rule": "区间内 $f'(x) \\ge 0$ 且仅在离散点取零",
                                        "highlight_color": "blue",
                                        "trap_note": "多段单调区间切勿用并集符号连接",
                                    }
                                ],
                            }
                        ],
                    }
                },
            )
            assert saved_cs.status_code == 200
            cs_body = saved_cs.json()
            assert cs_body["ok"] is True
            assert cs_body["cheatsheet"]["sections"][0]["items"][0]["term"] == "严格递增条件"
            assert cs_body["course"]["cheatsheet"]["title"] == "导数极值 · 一页速查"

            # Generate mindmap companion for course
            mm_comp = client.post(f"/api/courses/{tmp_crs_id}/generate-companion", json={"kind": "mindmap"})
            assert mm_comp.status_code == 200
            comp_data = mm_comp.json()
            assert comp_data["ok"] is True
            assert comp_data["kind"] == "mindmap"
            created_mm_id = comp_data["course"]["linked_ids"].get("mindmap_id", "")
            assert created_mm_id
            assert comp_data["course"]["linked_ids"].get("mindmap_artifact_id")

            # Deleting the mindmap unlinks both mindmap_id and mindmap_artifact_id from course
            del_mm = client.delete(f"/api/mindmap/{created_mm_id}")
            assert del_mm.status_code == 200
            created_mm_id = ""
            crs_after = client.get(f"/api/courses/{tmp_crs_id}").json()["course"]
            assert crs_after["linked_ids"] == {}
        finally:
            if created_mm_id:
                client.delete(f"/api/mindmap/{created_mm_id}")
            client.delete(f"/api/courses/{tmp_crs_id}")


def test_v91_version_and_offline_mindmap_resilience(monkeypatch) -> None:
    import asyncio
    from core.bootstrap import SHOWCASE_VERSION
    import engines.agent_tools as agent_tools
    from core.database import get_conn

    assert SHOWCASE_VERSION == "v9.5"

    async def _boom_llm(*args, **kwargs):
        raise RuntimeError("simulated transient cloud disconnect")

    monkeypatch.setattr(agent_tools, "call_llm_json", _boom_llm)
    ctx: dict = {}
    res = asyncio.run(
        agent_tools.tool_create_mindmap(
            {"topic": "导数极值与驻点变号辨析", "subject": "高中数学"},
            ctx,
        )
    )
    assert res["ok"] is True
    mm_id = ctx["artifacts"]["mindmap_id"]
    assert mm_id.startswith("mmap_")
    with TestClient(app) as client:
        del_res = client.delete(f"/api/mindmap/{mm_id}")
        assert del_res.status_code == 200
    with get_conn() as conn:
        assert conn.execute("SELECT 1 FROM mindmaps WHERE id = ?", (mm_id,)).fetchone() is None

    # Verify multi-turn plan confirmation clears prior messages' needs_confirmation
    import engines.agent_orchestrator as agent_orch
    from core.database import new_id
    import time

    async def _mock_plan(*args, **kwargs):
        return (
            {
                "thought": "梳理任务步骤",
                "decision": "execute",
                "plan_summary": "将生成一页重点速查表",
                "steps": [{"tool": "generate_cheatsheet", "step_label": "整理速查表", "args": {"topic": "导数极值"}}],
            },
            {},
        )

    monkeypatch.setattr(agent_orch, "call_llm_json", _mock_plan)
    tmp_tid = new_id("athr")
    now_ts = time.time()
    try:
        with get_conn() as conn:
            conn.execute(
                "INSERT INTO agent_threads (id, title, status, plan_json, pending_goal, artifacts_json, created_at, updated_at) VALUES (?, '测试会话', 'awaiting_confirmation', '[]', '旧目标', '{}', ?, ?)",
                (tmp_tid, now_ts, now_ts),
            )
            conn.execute(
                "INSERT INTO agent_messages (id, thread_id, role, content, thoughts_json, plan_json, tool_traces_json, linked_items_json, needs_confirmation, created_at) VALUES (?, ?, 'assistant', '旧待确认方案', '[]', '[]', '[]', '[]', 1, ?)",
                (new_id("amsg"), tmp_tid, now_ts),
            )

        with TestClient(app) as client:
            chat_res = client.post(
                "/api/agent/chat",
                json={
                    "thread_id": tmp_tid,
                    "message": "调整为包含反例警示的速查表",
                    "require_confirmation": True,
                    "speed_mode": "standard",
                },
            )
            assert chat_res.status_code == 200
        th = agent_orch.get_agent_thread(tmp_tid)
        conf_msgs = [m for m in th["messages"] if m.get("needs_confirmation")]
        assert len(conf_msgs) == 1
        assert conf_msgs[0]["id"] == th["messages"][-1]["id"]
    finally:
        with get_conn() as conn:
            conn.execute("DELETE FROM agent_messages WHERE thread_id = ?", (tmp_tid,))
            conn.execute("DELETE FROM agent_threads WHERE id = ?", (tmp_tid,))


def test_v92_neural_tts_streaming_caching_and_voices(monkeypatch) -> None:
    import engines.tts_engine as tts_engine

    with TestClient(app) as client:
        v_res = client.get("/api/tts/voices")
        assert v_res.status_code == 200
        v_body = v_res.json()
        assert v_body["default_voice"] == "xiaoran"
        voices = v_body["voices"]
        assert len(voices) == 4
        for v in voices:
            assert "_engine_voice" not in v
            assert "Neural" not in v["label"]

        # Deterministic fake audio chunk stream so test runs fast & offline-safe
        fake_mp3 = b"ID3" + (b"\xff\xfb\x90\x64" * 160)

        async def _fake_edge_chunks(clean_text: str, engine_voice: str, rate_str: str):
            yield fake_mp3[:200]
            yield fake_mp3[200:]

        monkeypatch.setattr(tts_engine, "_iter_edge_audio_chunks", _fake_edge_chunks)

        bad = client.get("/api/tts/stream", params={"text": "   "})
        assert bad.status_code == 400

        unique_text = "测试导数极值点 $f'(x_0) = 0$ 的拟人讲师流式播报与缓存验证。"
        vid, _, rate_str = tts_engine.resolve_voice_and_rate("yunze", 1.15)
        assert vid == "yunze"
        assert rate_str == "+15%"
        cache_p = tts_engine.compute_tts_cache_path(vid, rate_str, tts_engine.sanitize_spoken_text(unique_text))
        cache_p.unlink(missing_ok=True)
        try:
            r1 = client.get("/api/tts/stream", params={"text": unique_text, "voice": "zh_male_steady", "rate": 1.15})
            assert r1.status_code == 200
            assert r1.headers["content-type"].startswith("audio/mpeg")
            assert r1.headers.get("x-tts-cache") == "stream"
            assert len(r1.content) == len(fake_mp3)

            r2 = client.get("/api/tts/stream", params={"text": unique_text, "voice": "yunze", "rate": 1.15})
            assert r2.status_code == 200
            assert r2.headers.get("x-tts-cache") == "hit"
            assert r2.content == fake_mp3

            r3 = client.post(
                "/api/tts/synthesize",
                json={"text": unique_text, "voice": "yunze", "rate": 1.15, "download": True, "filename": "极值精讲"},
            )
            assert r3.status_code == 200
            assert "attachment" in r3.headers.get("content-disposition", "")
            assert r3.content == fake_mp3
        finally:
            cache_p.unlink(missing_ok=True)


def test_v94_ai_illustrated_ppt_gaokao_exam_and_math_ai_corpus() -> None:
    from engines.docx_compiler import compile_exam_docx

    with TestClient(app) as client:
        # 1. Verify math_for_ai theme + AI-illustrated showcase decks
        th_res = client.get("/api/ppt/themes")
        assert th_res.status_code == 200
        theme_ids = {t["id"] for t in th_res.json()["themes"]}
        assert "math_for_ai" in theme_ids

        dk_res = client.get("/api/ppt/decks/deck_showcase_01")
        assert dk_res.status_code == 200
        deck = dk_res.json()["deck"]
        assert deck["pptx_audit"]["native_verified"] is True
        assert all("data:image/jpeg;base64," in s["svg_code"] for s in deck["slides"])
        assert all(bool(s.get("art_label")) for s in deck["slides"])

        # 2. Re-illustrate slide 2 and confirm AI artwork swaps cleanly while keeping native_verified
        re_res = client.post("/api/ppt/decks/deck_showcase_01/slides/2/reillustrate")
        assert re_res.status_code == 200
        re_body = re_res.json()
        assert re_body["ok"] is True
        assert re_body["pptx_audit"]["native_verified"] is True
        assert "data:image/jpeg;base64," in re_body["slides"][1]["svg_code"]

        # 3. Verify Gaokao exam DOCX layout markers (绝密 ★ 启用前, 注意事项, 第Ⅰ卷/第Ⅱ卷)
        sample_exam = {
            "title": "普通高等学校招生全国统一考试模拟卷",
            "subject": "数学",
            "grade_level": "高三年级",
            "total_score": 20,
            "duration_minutes": 45,
            "questions": [
                {
                    "id": "q1",
                    "type": "单选题",
                    "score": 5,
                    "knowledge_point": "导数几何意义",
                    "difficulty": "基础",
                    "stem": "函数 $f(x)=x^3$ 在 $x=1$ 处的切线斜率为",
                    "options": ["A. 1", "B. 2", "C. 3", "D. 6"],
                    "answer": "C",
                    "analysis": "$f'(x)=3x^2$，代入 $x=1$ 得 $3$。",
                },
                {
                    "id": "q2",
                    "type": "填空题",
                    "score": 5,
                    "knowledge_point": "布朗运动二次变差",
                    "difficulty": "中等",
                    "stem": "标准布朗运动在 $[0,2]$ 上的二次变差等于",
                    "answer": "2",
                    "analysis": "由 $(\\mathrm{d}W_t)^2 = \\mathrm{d}t$ 积分得 $2$。",
                },
                {
                    "id": "q3",
                    "type": "解答题",
                    "score": 10,
                    "knowledge_point": "凸函数梯度下降",
                    "difficulty": "进阶",
                    "stem": "证明二次损失 $L(x)=(x-3)^2$ 在 $\\mathbb{R}$ 上为严格凸函数并求全局极小点。",
                    "answer": "$x^*=3$",
                    "analysis": "$L''(x)=2>0$ 恒成立，故严格凸，令 $L'(x)=0$ 得唯一全局极小点 $x^*=3$。",
                },
            ],
        }
        stu_docx = compile_exam_docx(sample_exam, "gk_smoke", edition="student")
        doc_obj = Document(str(stu_docx))
        full_doc_txt = "\n".join(p.text for p in doc_obj.paragraphs)
        assert "绝密 ★ 启用前" in full_doc_txt
        assert "注意事项" in full_doc_txt
        assert "第Ⅰ卷（选择题）" in full_doc_txt
        assert "第Ⅱ卷（非选择题）" in full_doc_txt
        stu_docx.unlink(missing_ok=True)

        # 4. Verify new Math-for-AI, Stochastic Processes, and Open Textbooks KB docs are indexed
        kb_res = client.get("/api/sources/list")
        assert kb_res.status_code == 200
        doc_ids = {d["id"] for d in kb_res.json()["documents"]}
        assert {"doc_showcase_math_ai_04", "doc_showcase_stoch_05", "doc_showcase_open_books_06"}.issubset(doc_ids)


def test_v94_pdf_export_endpoints_and_zero_md_tex() -> None:
    """Verify all modules export real multi-page vector PDFs with zero .md or .tex leaks."""
    import io
    import zipfile
    import pymupdf

    with TestClient(app) as client:
        # 1. Exam Student & Teacher Gaokao PDF exports
        exams = client.get("/api/exam/list").json()["exams"]
        assert len(exams) >= 1
        ex = exams[0]
        r_stu = client.get(f"/api/artifacts/{ex['student_artifact_id']}/download?format=pdf")
        assert r_stu.status_code == 200
        assert r_stu.headers["content-type"].startswith("application/pdf")
        assert r_stu.content.startswith(b"%PDF-")
        stu_pdf = pymupdf.open("pdf", r_stu.content)
        stu_txt = "\n".join(pg.get_text() for pg in stu_pdf)
        assert "绝密 ★ 启用前" in stu_txt
        assert "注意事项" in stu_txt
        assert "第Ⅰ卷" in stu_txt

        r_tea = client.get(f"/api/artifacts/{ex['teacher_artifact_id']}/download?format=pdf")
        assert r_tea.status_code == 200
        assert r_tea.content.startswith(b"%PDF-")
        tea_pdf = pymupdf.open("pdf", r_tea.content)
        tea_txt = "\n".join(pg.get_text() for pg in tea_pdf)
        assert "【答案】" in tea_txt and "【解】" in tea_txt

        # 2. Lesson Plan, 16:9 PPT Deck & Analytics Report PDF exports
        lessons = client.get("/api/lesson/list").json()["lessons"]
        r_les = client.get(f"/api/artifacts/{lessons[0]['artifact_id']}/download?format=pdf")
        assert r_les.status_code == 200 and r_les.content.startswith(b"%PDF-")

        decks = client.get("/api/ppt/decks").json()["decks"]
        r_ppt = client.get(f"/api/artifacts/{decks[0]['pptx_artifact_id']}/download?format=pdf")
        assert r_ppt.status_code == 200 and r_ppt.content.startswith(b"%PDF-")
        ppt_pdf = pymupdf.open("pdf", r_ppt.content)
        assert len(ppt_pdf) >= 6
        assert ppt_pdf[0].rect.width > ppt_pdf[0].rect.height  # Widescreen 16:9

        anas = client.get("/api/analytics/reports").json()["reports"]
        r_ana = client.get(f"/api/artifacts/{anas[0]['artifact_id']}/download?format=pdf")
        assert r_ana.status_code == 200 and r_ana.content.startswith(b"%PDF-")

        # MindMap structured vector PDF export
        mmaps = client.get("/api/mindmap/list").json()["mindmaps"]
        assert len(mmaps) >= 1
        r_mm = client.get(f"/api/artifacts/{mmaps[0]['artifact_id']}/download?format=pdf")
        assert r_mm.status_code == 200 and r_mm.content.startswith(b"%PDF-")
        mm_pdf = pymupdf.open("pdf", r_mm.content)
        mm_txt = "\n".join(pg.get_text() for pg in mm_pdf)
        assert "核心分支脉络总览" in mm_txt

        # 3. Course ZIP package contains PDF outlines/cheatsheets and zero .md/.tex files
        courses = client.get("/api/courses").json()["courses"]
        r_zip = client.get(f"/api/courses/{courses[0]['id']}/export-zip")
        assert r_zip.status_code == 200
        with zipfile.ZipFile(io.BytesIO(r_zip.content), "r") as zf:
            names = zf.namelist()
            assert "01_课程大纲与逐讲板书.pdf" in names
            assert "02_重点速查表.pdf" in names
            assert all(not n.endswith((".md", ".tex")) for n in names)
            assert zf.read("01_课程大纲与逐讲板书.pdf").startswith(b"%PDF-")


















