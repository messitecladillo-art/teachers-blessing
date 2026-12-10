"""Generate the complete Roadshow Defense Package (.pptx + .pdf deck + .pdf presenter script & judge Q&A)."""

from __future__ import annotations

import base64
import html
import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
sys.path.insert(0, str(BACKEND_DIR))

import pymupdf  # noqa: E402
from PIL import Image, ImageOps  # noqa: E402
from core.config import PPT_MASTER_SCRIPTS_DIR  # noqa: E402
from engines.pdf_compiler import _render_story_to_pdf_bytes  # noqa: E402
from engines.ppt_bridge import _run_ppt_master_script, audit_pptx_native_objects, sanitize_ppt_svg  # noqa: E402

OUT_DIR = ROOT_DIR / "roadshow_demo"
SVG_PROJECT_DIR = OUT_DIR / "_pptx_build"
IMAGES_DIR = SVG_PROJECT_DIR / "images"
SVG_OUT_DIR = SVG_PROJECT_DIR / "svg_output"
NOTES_DIR = SVG_PROJECT_DIR / "notes"

PPT_ASSETS_DIR = ROOT_DIR / "frontend" / "public" / "assets" / "ppt"
SVG_TO_PPTX_SCRIPT = PPT_MASTER_SCRIPTS_DIR / "svg_to_pptx.py"

# Verified high-res live screenshots captured during v9.4 browser verification
SCREENSHOT_SOURCES = {
    "shot_home": Path(r"C:\Users\zyy20\.gemini\antigravity\brain\7ccdc3f1-aaaf-4e12-b972-907caa66db34\browser_sandbox\screenshots\step_75_shot_1_recheck_gh_home.png"),
    "shot_tutor": Path(r"C:\Users\zyy20\.gemini\antigravity\brain\7ccdc3f1-aaaf-4e12-b972-907caa66db34\browser_sandbox\screenshots\step_47_shot_1_checkpoint5_plot.png"),
    "shot_ppt": Path(r"C:\Users\zyy20\.gemini\antigravity\brain\7ccdc3f1-aaaf-4e12-b972-907caa66db34\browser_sandbox\screenshots\step_6_shot_1.png"),
    "shot_exam": Path(r"C:\Users\zyy20\.gemini\antigravity\brain\7ccdc3f1-aaaf-4e12-b972-907caa66db34\browser_sandbox\screenshots\step_91_shot_1_pdf_exam.png"),
    "shot_analytics": Path(r"C:\Users\zyy20\.gemini\antigravity\brain\7ccdc3f1-aaaf-4e12-b972-907caa66db34\browser_sandbox\screenshots\step_73_shot_1_recheck_analytics.png"),
    "shot_kb": Path(r"C:\Users\zyy20\.gemini\antigravity\brain\7ccdc3f1-aaaf-4e12-b972-907caa66db34\browser_sandbox\screenshots\step_24_shot_1.png"),
}


def _stage_cropped_image(src: Path, dest_name: str, w: int, h: int, contain: bool = False) -> tuple[str, str]:
    """Save aspect-fitted JPEG into IMAGES_DIR for native PPTX p:pic and return (rel_href, data_uri)."""
    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    dest = IMAGES_DIR / dest_name
    with Image.open(src) as im:
        rgb = im.convert("RGB")
        if contain:
            fitted = ImageOps.pad(rgb, (w, h), method=Image.Resampling.LANCZOS, color=(248, 250, 253), centering=(0.5, 0.0))
        else:
            fitted = ImageOps.fit(rgb, (w, h), method=Image.Resampling.LANCZOS, centering=(0.5, 0.35))
        fitted.save(dest, format="JPEG", quality=90, optimize=True)
    b64 = base64.b64encode(dest.read_bytes()).decode("ascii")
    return f"../images/{dest_name}", f"data:image/jpeg;base64,{b64}"


def _x(text: str) -> str:
    return html.escape(text)


def _header_bar(idx: int, total: int, kicker: str, title: str, subtitle: str, accent: str = "#3B4F7D") -> str:
    return f"""
  <rect x="0" y="0" width="1280" height="720" fill="#F7F9FC"/>
  <rect x="0" y="0" width="1280" height="6" fill="{accent}"/>
  <rect x="64" y="34" width="184" height="30" rx="15" fill="#E8EEF9" stroke="{accent}" stroke-width="1"/>
  <text x="156" y="54" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="13" font-weight="bold" fill="{accent}">{_x(kicker)}</text>
  <text x="1216" y="54" text-anchor="end" font-family="Consolas, Microsoft YaHei, sans-serif" font-size="14" font-weight="bold" fill="#64748B">{idx:02d} / {total:02d}</text>
  <text x="64" y="104" font-family="SimSun, Songti SC, Microsoft YaHei, serif" font-size="34" font-weight="bold" fill="#181A1F">{_x(title)}</text>
  <text x="64" y="136" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="16" fill="#526075">{_x(subtitle)}</text>
  <line x1="64" y1="154" x2="1216" y2="154" stroke="#DCE3EE" stroke-width="1.2"/>
"""


def _footer_takeaway(text: str, accent: str = "#3B4F7D") -> str:
    return f"""
  <rect x="64" y="644" width="1152" height="48" rx="12" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1"/>
  <rect x="64" y="644" width="6" height="48" rx="3" fill="{accent}"/>
  <text x="88" y="674" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="15" font-weight="bold" fill="#1E293B">{_x(text)}</text>
"""


def build_roadshow_deck() -> tuple[Path, Path]:
    if SVG_PROJECT_DIR.exists():
        shutil.rmtree(SVG_PROJECT_DIR)
    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    SVG_OUT_DIR.mkdir(parents=True, exist_ok=True)
    NOTES_DIR.mkdir(parents=True, exist_ok=True)

    total = 10
    pptx_svgs: list[str] = []
    pdf_svgs: list[str] = []
    notes_list: list[str] = []

    def add_slide(svg_template: str, img_pairs: list[tuple[str, str, str]], speaker_note: str) -> None:
        svg_for_pptx = svg_template
        svg_for_pdf = svg_template
        for placeholder, rel_href, data_uri in img_pairs:
            svg_for_pptx = svg_for_pptx.replace(placeholder, rel_href)
            svg_for_pdf = svg_for_pdf.replace(placeholder, data_uri)
        pptx_svgs.append(svg_for_pptx)
        pdf_svgs.append(svg_for_pdf)
        notes_list.append(speaker_note)

    # Slide 1: Cover
    r1, d1 = _stage_cropped_image(PPT_ASSETS_DIR / "ppt_calc_cover.jpg", "s01_cover.jpg", 1280, 720)
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <image id="img_s01" href="__IMG1__" x="0" y="0" width="1280" height="720"/>
  <rect x="58" y="62" width="580" height="596" rx="22" fill="#FFFFFF" fill-opacity="0.93" stroke="#D6DFEE" stroke-width="1.5"/>
  <rect x="58" y="62" width="8" height="596" rx="4" fill="#3B4F7D"/>
  <rect x="96" y="102" width="228" height="32" rx="16" fill="#E8EEF9" stroke="#3B4F7D" stroke-width="1"/>
  <text x="210" y="123" text-anchor="middle" font-family="Microsoft YaHei, sans-serif" font-size="13.5" font-weight="bold" fill="#3B4F7D">路演答辩演示 · 知学工作台</text>
  <text x="96" y="196" font-family="SimSun, Songti SC, serif" font-size="44" font-weight="bold" fill="#181A1F">知学工作台</text>
  <text x="96" y="246" font-family="Microsoft YaHei, sans-serif" font-size="23" font-weight="bold" fill="#2C3E66">备、教、练、评、补一体化智能教研平台</text>
  <text x="96" y="290" font-family="Microsoft YaHei, sans-serif" font-size="15.5" fill="#526075">把底层复杂留给系统，把启发式思考与零负担课堂还给师生</text>
  <line x1="96" y1="324" x2="596" y2="324" stroke="#E2E8F0" stroke-width="1.2"/>
  <rect x="96" y="352" width="500" height="64" rx="12" fill="#F6F8FC" stroke="#DCE3EE" stroke-width="1"/>
  <circle cx="124" cy="384" r="7" fill="#3B4F7D"/>
  <text x="144" y="379" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="bold" fill="#181A1F">教育专有启发推理 × 符号精确验算</text>
  <text x="144" y="401" font-family="Microsoft YaHei, sans-serif" font-size="13" fill="#64748B">拒绝直接剧透答案，手写草稿保对抓首错，理科推导零幻觉</text>
  <rect x="96" y="432" width="500" height="64" rx="12" fill="#F6F8FC" stroke="#DCE3EE" stroke-width="1"/>
  <circle cx="124" cy="464" r="7" fill="#B3002D"/>
  <text x="144" y="459" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="bold" fill="#181A1F">生图融合微格课件 × 全国高考标准版式</text>
  <text x="144" y="481" font-family="Microsoft YaHei, sans-serif" font-size="13" fill="#64748B">全画幅艺术插画与原生可改文字融合，一键直出高考密封线 PDF</text>
  <rect x="96" y="512" width="500" height="64" rx="12" fill="#F6F8FC" stroke="#DCE3EE" stroke-width="1"/>
  <circle cx="124" cy="544" r="7" fill="#166534"/>
  <text x="144" y="539" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="bold" fill="#181A1F">本机零上传隐私脱敏 × 诊后靶向巩固飞轮</text>
  <text x="144" y="561" font-family="Microsoft YaHei, sans-serif" font-size="13" fill="#64748B">毫秒级隐去姓名学号手机号，自动流转分层巩固卷与复习日历</text>
  <text x="96" y="622" font-family="Microsoft YaHei, sans-serif" font-size="13.5" font-weight="bold" fill="#3B4F7D">支持实机交互演示（顶栏点击「路演演示」或按 Alt+D 一键启动）</text>
</svg>""",
        [("__IMG1__", r1, d1)],
        "各位评委老师好！今天为大家汇报与实机演示的是《知学工作台》——一套真正面向一线课堂、打通备、教、练、评、补全闭环的智能教研与伴学平台。",
    )

    # Slide 2: Pain Points
    r2, d2 = _stage_cropped_image(PPT_ASSETS_DIR / "ppt_calc_objectives.jpg", "s02_pain.jpg", 360, 446)
    cards_s2 = [
        ("01", "工具割裂 · 备课搬运耗时", "讲义在文档、画图在几何软件、做课件在PPT、出卷排公式在排版软件，一次公开课要在五六个工具间反复粘贴。", "#3B4F7D", 456, 178),
        ("02", "答案剧透 · 剥夺学生思考", "通用对话模型遇到题目直接倾泻整屏答案，缺乏循序渐进的两句话脚手架与反剧透追问，沦为抄作业工具。", "#B3002D", 844, 178),
        ("03", "计算幻觉 · 排版不合规范", "常规大模型在含参导数、概率积分中频繁算错边界；导出的粗糙文本既无高考密封线版式，也无法直接进课堂。", "#B45309", 456, 408),
        ("04", "隐私裸奔 · 考后讲评断层", "教师将含真实姓名、学号、手机号的成绩表直接上传云端存在合规隐患，且统计完均分后仍需手工重出巩固卷。", "#166534", 844, 408),
    ]
    cards_svg_2 = ""
    for num, h_txt, b_txt, col, cx, cy in cards_s2:
        l1, l2, l3 = b_txt[:22], b_txt[22:44], b_txt[44:]
        cards_svg_2 += f"""
  <rect x="{cx}" y="{cy}" width="372" height="210" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="{cx}" y="{cy}" width="372" height="5" rx="2.5" fill="{col}"/>
  <rect x="{cx + 20}" y="{cy + 22}" width="42" height="28" rx="8" fill="#EEF2F8"/>
  <text x="{cx + 41}" y="{cy + 41}" text-anchor="middle" font-family="Consolas, sans-serif" font-size="14" font-weight="bold" fill="{col}">{num}</text>
  <text x="{cx + 74}" y="{cy + 42}" font-family="Microsoft YaHei, sans-serif" font-size="18" font-weight="bold" fill="#181A1F">{_x(h_txt)}</text>
  <text x="{cx + 20}" y="{cy + 84}" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#475569">{_x(l1)}</text>
  <text x="{cx + 20}" y="{cy + 110}" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#475569">{_x(l2)}</text>
  <text x="{cx + 20}" y="{cy + 136}" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#475569">{_x(l3)}</text>
"""
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(2, total, "一线课堂真实痛点", "为什么通用聊天框进不了真正的理科课堂？", "直面工具碎片化、答案剧透、计算失真与成绩隐私四大核心断点")}
  <rect x="64" y="178" width="368" height="440" rx="18" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s02" href="__IMG2__" x="76" y="190" width="344" height="376"/>
  <text x="248" y="596" text-anchor="middle" font-family="Microsoft YaHei, sans-serif" font-size="14" font-weight="bold" fill="#3B4F7D">课堂需要的是教学闭环而非聊天窗口</text>
  {cards_svg_2}
  {_footer_takeaway("破局思路：用「教育专用启发协议 + 确定性数学核验 + 出版级交付引擎」替代单点套壳问答。")}
</svg>""",
        [("__IMG2__", r2, d2)],
        "我们在调研一线教师与师范生实训时发现四个致命断点：工具碎片化、通用模型直接剧透答案、复杂数学推导存在幻觉、以及成绩单上云的隐私风险。",
    )

    # Slide 3: System Architecture
    r3, d3 = _stage_cropped_image(PPT_ASSETS_DIR / "ppt_data_ai_cover.jpg", "s03_arch.jpg", 1152, 160)
    pillars = [
        ("双擎协同推理层", "长文档结构编排 × 教育微指令路由", "规划模型负责跨模块长 JSON 编排；教育专有模型专注两句话脚手架、反剧透追问与草稿首错诊断。", "#3B4F7D", 64),
        ("符号精确核验层", "代数求导 / 极值 / 方程自动验算", "所有函数单调区间、极值驻点与试题答案均经符号引擎独立验算，从根源拦截数学数值幻觉。", "#B3002D", 356),
        ("出版级交付层", "生图课件 + 高考密封线标准 PDF", "全画幅艺术生图与原生可改 PPTX 结合；全模块彻底告别源码导出，一键直出高考与教研标准 PDF。", "#0F766E", 648),
        ("隐私安全飞轮层", "本机毫秒脱敏 + 诊后巩固流转", "浏览器本地隐去姓名学号手机号，统计区分度后一键生成分层巩固卷、讲评课件与七日复习日历。", "#166534", 940),
    ]
    pillars_svg = ""
    for p_title, p_sub, p_desc, col, px in pillars:
        d_a, d_b, d_c = p_desc[:17], p_desc[17:34], p_desc[34:]
        pillars_svg += f"""
  <rect x="{px}" y="358" width="276" height="264" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="{px}" y="358" width="276" height="6" rx="3" fill="{col}"/>
  <text x="{px + 20}" y="398" font-family="Microsoft YaHei, sans-serif" font-size="18.5" font-weight="bold" fill="#181A1F">{_x(p_title)}</text>
  <text x="{px + 20}" y="424" font-family="Microsoft YaHei, sans-serif" font-size="13" font-weight="bold" fill="{col}">{_x(p_sub)}</text>
  <line x1="{px + 20}" y1="440" x2="{px + 256}" y2="440" stroke="#EEF2F7" stroke-width="1"/>
  <text x="{px + 20}" y="472" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">{_x(d_a)}</text>
  <text x="{px + 20}" y="498" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">{_x(d_b)}</text>
  <text x="{px + 20}" y="524" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">{_x(d_c)}</text>
"""
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(3, total, "系统核心技术架构", "把复杂留给系统：双擎协同与四层防幻觉底座", "前端完全去技术化平实表达，底层融合专有教育推理、符号验算与出版级多模态渲染", "#B3002D")}
  <rect x="64" y="174" width="1152" height="164" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s03" href="__IMG3__" x="72" y="182" width="1136" height="148"/>
  {pillars_svg}
  {_footer_takeaway("极简体验准则：系统能判断的不留给用户，前端零技术术语干扰，同一教学资产跨六大工坊无缝流转。", "#B3002D")}
</svg>""",
        [("__IMG3__", r3, d3)],
        "在技术架构上，我们坚持『把复杂留给系统』。底层由双擎协同推理、符号精确核验、出版级生图与PDF排版引擎、以及本机隐私脱敏飞轮四大支柱组成，而前端完全去技术化，老师无需学习任何提示词工程。",
    )

    # Slide 4: Act 1 & 2 - Home + Knowledge Base
    r4a, d4a = _stage_cropped_image(SCREENSHOT_SOURCES["shot_home"], "s04_home.jpg", 552, 360, contain=True)
    r4b, d4b = _stage_cropped_image(SCREENSHOT_SOURCES["shot_kb"], "s04_kb.jpg", 552, 360, contain=True)
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(4, total, "实机演示 · 第一/二幕", "个人讲义智库与一语成课：从静态资料到互动板书", "预置十三门核心数学与交叉学科语料，拖入讲义即可自动切分章节并生成互动白板与拟人领读")}
  <rect x="64" y="176" width="564" height="446" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s04a" href="__IMG4A__" x="70" y="184" width="552" height="360"/>
  <text x="88" y="576" font-family="Microsoft YaHei, sans-serif" font-size="16.5" font-weight="bold" fill="#181A1F">一语贯通成课工作台（保留原创知学猫头鹰与手绘插画）</text>
  <text x="88" y="602" font-family="Microsoft YaHei, sans-serif" font-size="13.5" fill="#64748B">一句话联动生成单元大纲、逐幕互动板书、四音色拟人领读与随堂微测</text>

  <rect x="652" y="176" width="564" height="446" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s04b" href="__IMG4B__" x="658" y="184" width="552" height="360"/>
  <text x="676" y="576" font-family="Microsoft YaHei, sans-serif" font-size="16.5" font-weight="bold" fill="#181A1F">多格式个人知识库（支持 PDF / Word / 课件 / 讲义包）</text>
  <text x="676" y="602" font-family="Microsoft YaHei, sans-serif" font-size="13.5" fill="#64748B">涵盖微积分、抽象代数、人工智能数学基础与随机过程，一键转教案或课件</text>
  {_footer_takeaway("课堂实效：备课启动时间从数小时压缩至 30 秒，且全部内容严格锚定教师自有讲义章节。")}
</svg>""",
        [("__IMG4A__", r4a, d4a), ("__IMG4B__", r4b, d4b)],
        "请看实机画面第一与第二幕：教师在首页或个人知识库选中自有讲义，一句话即可生成含逐幕互动板书的完整课程，并由晓然、云泽等四款超拟人讲师音色流式领读。",
    )

    # Slide 5: Act 3 - Draft Diagnosis & FunctionPlotCard
    r5, d5 = _stage_cropped_image(SCREENSHOT_SOURCES["shot_tutor"], "s05_tutor.jpg", 690, 430, contain=True)
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(5, total, "实机演示 · 第三幕", "手写草稿「保对抓首错」与数理函数动态实验舱", "根据学生输入状态自动切换微指令：有草稿查首错、求提示给两句话脚手架，绝不无脑剧透")}
  <rect x="64" y="176" width="706" height="446" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s05" href="__IMG5__" x="72" y="184" width="690" height="430"/>

  <rect x="792" y="176" width="424" height="138" rx="15" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="792" y="176" width="6" height="138" rx="3" fill="#3B4F7D"/>
  <text x="816" y="210" font-family="Microsoft YaHei, sans-serif" font-size="17" font-weight="bold" fill="#181A1F">无感意图分流（不让用户选协议）</text>
  <text x="816" y="240" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 拍入草稿图 → 自动触发「保对抓首错」诊断</text>
  <text x="816" y="266" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 选分步引导 → 自动限制「两句话最小脚手架」</text>
  <text x="816" y="292" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 追问概念 → 自动串联前置基础与后续进阶</text>

  <rect x="792" y="330" width="424" height="138" rx="15" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="792" y="330" width="6" height="138" rx="3" fill="#166534"/>
  <text x="816" y="364" font-family="Microsoft YaHei, sans-serif" font-size="17" font-weight="bold" fill="#181A1F">符号验算 + 多维几何画板同屏联动</text>
  <text x="816" y="394" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 自动提取函数并绘制原函数与导函数双曲线</text>
  <text x="816" y="420" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 拖动点位 x₀ 实时观察驻点水平切线与符号翻转</text>
  <text x="816" y="446" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 支持平面曲线、三维鞍面与动力系统一键插回课件</text>

  <rect x="792" y="484" width="424" height="138" rx="15" fill="#FDF5F4" stroke="#F1C4BE" stroke-width="1.2"/>
  <rect x="792" y="484" width="6" height="138" rx="3" fill="#B3002D"/>
  <text x="816" y="518" font-family="Microsoft YaHei, sans-serif" font-size="17" font-weight="bold" fill="#B3002D">出版级数学排版规范自动对齐</text>
  <text x="816" y="548" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 自动规范正体微分算子 dx、斜底不等号 ⩽ / ⩾</text>
  <text x="816" y="574" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 自动正体化 Var / Cov / rank 等多字母算子</text>
  <text x="816" y="600" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 答疑卡点一键加入错题本并生成针对性变式三刷</text>
  {_footer_takeaway("核心差异：不是替学生把题做完，而是精准扶住学生卡壳的那一步，并用可视化图像建立几何直觉。")}
</svg>""",
        [("__IMG5__", r5, d5)],
        "第三幕展示我们的核心辅导能力：学生上传手写草稿，系统先肯定做对的步骤，再抓出第一处实质性错误；右侧函数与几何画板实时联动原函数与导函数切线，并可一键插回教案或课件。",
    )

    # Slide 6: Act 4 & 5 - AI-Illustrated PPT + National Gaokao Exam
    r6a, d6a = _stage_cropped_image(SCREENSHOT_SOURCES["shot_ppt"], "s06_ppt.jpg", 552, 356, contain=True)
    r6b, d6b = _stage_cropped_image(SCREENSHOT_SOURCES["shot_exam"], "s06_exam.jpg", 552, 356, contain=True)
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(6, total, "实机演示 · 第四/五幕", "100% 生图融合微格课件与全国高考标准密封线组卷", "彻底告别简陋纯文字模板与源码导出：所见即所得，全模块一键直出标准排版 PDF 与原生 PPTX", "#B3002D")}
  <rect x="64" y="176" width="564" height="446" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s06a" href="__IMG6A__" x="70" y="184" width="552" height="356"/>
  <text x="88" y="572" font-family="Microsoft YaHei, sans-serif" font-size="16.5" font-weight="bold" fill="#181A1F">全画幅生图融合课件（含「朱砂数智」交叉学科主题）</text>
  <text x="88" y="598" font-family="Microsoft YaHei, sans-serif" font-size="13.5" fill="#64748B">9 类艺术图文版式 · 单页一键切换配图 · 原生可改 PPTX 与宽屏 PDF 双导出</text>

  <rect x="652" y="176" width="564" height="446" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s06b" href="__IMG6B__" x="658" y="184" width="552" height="356"/>
  <text x="676" y="572" font-family="Microsoft YaHei, sans-serif" font-size="16.5" font-weight="bold" fill="#181A1F">全国高考标准试卷版式（学生原卷 + 教师采分解析卷）</text>
  <text x="676" y="598" font-family="Microsoft YaHei, sans-serif" font-size="13.5" fill="#64748B">竖排密封线 · 注意事项 · 统分栏 · 第Ⅰ/Ⅱ卷 · 朱砂【答案】【解】框直出 PDF</text>
  {_footer_takeaway("交付标准：老师导出的不再是半成品 Markdown 或源码，而是拿上讲台就能发给学生的正式高考试卷与精品课件。", "#B3002D")}
</svg>""",
        [("__IMG6A__", r6a, d6a), ("__IMG6B__", r6b, d6b)],
        "第四与第五幕展示出版级交付能力：左侧课件工坊每页均融合定制清线磨砂插画与原生可编辑文字框，支持一键换图；右侧组卷工坊 1:1 复刻全国高考试卷密封线、统分栏与朱砂解析框，直接导出标准印刷级 PDF。",
    )

    # Slide 7: Act 6 - Privacy Desensitization & Analytics Closed Loop
    r7, d7 = _stage_cropped_image(SCREENSHOT_SOURCES["shot_analytics"], "s07_ana.jpg", 690, 430, contain=True)
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(7, total, "实机演示 · 第六幕", "本机零上传隐私脱敏与「诊后讲评巩固」飞轮", "导入成绩单瞬间在本机抹除姓名、学号与手机号，用匿名代号完成区分度诊断与分层干预", "#166534")}
  <rect x="64" y="176" width="706" height="446" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s07" href="__IMG7__" x="72" y="184" width="690" height="430"/>

  <rect x="792" y="176" width="424" height="212" rx="16" fill="#F2FBF6" stroke="#BBF7D0" stroke-width="1.2"/>
  <rect x="792" y="176" width="6" height="212" rx="3" fill="#166534"/>
  <text x="816" y="212" font-family="Microsoft YaHei, sans-serif" font-size="18" font-weight="bold" fill="#166534">零敏感数据出域（合规刚需）</text>
  <text x="816" y="244" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#1E293B">48 人原始成绩表本机自动隐去 144 项身份字段</text>
  <text x="816" y="272" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 姓名 / 学号 / 手机号仅在本机内存映射为匿名代号</text>
  <text x="816" y="298" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 统计引擎自动计算均分、标准差、掌握率与区分度 D</text>
  <text x="816" y="324" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">• 支持教师人工复核签章后一键导出诊断报告 PDF</text>

  <rect x="792" y="406" width="424" height="216" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="792" y="406" width="6" height="216" rx="3" fill="#3B4F7D"/>
  <text x="816" y="442" font-family="Microsoft YaHei, sans-serif" font-size="18" font-weight="bold" fill="#181A1F">一键生成「讲评与巩固套包」</text>
  <text x="816" y="474" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">针对掌握率低于 75% 的薄弱知识点（如含参单调性）：</text>
  <text x="816" y="504" font-family="Microsoft YaHei, sans-serif" font-size="14.5" font-weight="bold" fill="#3B4F7D">① 自动生成靶向分层巩固卷（PDF + 在线作答）</text>
  <text x="816" y="534" font-family="Microsoft YaHei, sans-serif" font-size="14.5" font-weight="bold" fill="#3B4F7D">② 自动生成错题归因讲评课件与讲评教案</text>
  <text x="816" y="564" font-family="Microsoft YaHei, sans-serif" font-size="14.5" font-weight="bold" fill="#3B4F7D">③ 自动排布 7 日复习计划表 PDF 与系统提醒日历</text>
  {_footer_takeaway("闭环价值：让每一次测验的终点直接成为下一轮精准讲评与个性化补弱的起点。", "#166534")}
</svg>""",
        [("__IMG7__", r7, d7)],
        "第六幕完成整个教学闭环：导入成绩表瞬间在本机脱敏 144 项隐私字段，算清每道题的掌握率与区分度后，点击右上角『一键生成讲评与巩固套包』，即可自动产出巩固卷、讲评课件与复习计划。",
    )

    # Slide 8: Competitive Comparison
    r8, d8 = _stage_cropped_image(PPT_ASSETS_DIR / "ppt_calc_compare.jpg", "s08_cmp.jpg", 1152, 146)
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(8, total, "核心竞争壁垒对比", "知学工作台 vs 通用聊天大模型 / 传统单点题库工具", "从「能聊天的对话框」跨越到「懂教学法、零幻觉、守隐私、直接交付正式文档」的专业工作台")}
  <rect x="64" y="170" width="1152" height="154" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s08" href="__IMG8__" x="72" y="176" width="1136" height="142"/>

  <rect x="64" y="342" width="556" height="282" rx="16" fill="#FFFFFF" stroke="#3B4F7D" stroke-width="1.6"/>
  <rect x="64" y="342" width="556" height="6" rx="3" fill="#3B4F7D"/>
  <text x="92" y="382" font-family="Microsoft YaHei, sans-serif" font-size="20" font-weight="bold" fill="#3B4F7D">知学工作台（本项目）</text>
  <text x="92" y="418" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#1E293B">✓ 启发式微指令：两句话轻点拨 + 手写草稿保对抓首错</text>
  <text x="92" y="450" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#1E293B">✓ 确定性数学核验：符号验算 + 动态函数/三维几何画板联动</text>
  <text x="92" y="482" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#1E293B">✓ 出版级正式交付：生图融合原生 PPTX + 全国高考密封线 PDF</text>
  <text x="92" y="514" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#1E293B">✓ 隐私与离线韧性：本机毫秒脱敏 + 在线/静态双模即开即用</text>
  <text x="92" y="546" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#1E293B">✓ 全链路资产互通：讲义→板书→课件→组卷→学情一键流转</text>

  <circle cx="640" cy="483" r="22" fill="#E8EEF9" stroke="#3B4F7D" stroke-width="1.5"/>
  <text x="640" y="489" text-anchor="middle" font-family="Consolas, sans-serif" font-size="14" font-weight="bold" fill="#3B4F7D">VS</text>

  <rect x="660" y="342" width="556" height="282" rx="16" fill="#FFFDF9" stroke="#E5D5C0" stroke-width="1.2"/>
  <rect x="660" y="342" width="556" height="6" rx="3" fill="#B45309"/>
  <text x="688" y="382" font-family="Microsoft YaHei, sans-serif" font-size="20" font-weight="bold" fill="#9A5B13">通用对话工具 / 传统搜题与单点软件</text>
  <text x="688" y="418" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#64748B">× 一次性吐出整道题答案，学生直接照抄，缺乏教学法节奏</text>
  <text x="688" y="450" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#64748B">× 纯概率文本续写，导数极值边界易算错且无交互几何验证</text>
  <text x="688" y="482" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#64748B">× 仅输出原始 Markdown 或源码，教师仍需花数小时二次排版</text>
  <text x="688" y="514" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#64748B">× 原始成绩表直接上传第三方服务器，存在严重数据合规风险</text>
  <text x="688" y="546" font-family="Microsoft YaHei, sans-serif" font-size="14.5" fill="#64748B">× 各工具数据孤岛，考后统计与补弱练习完全脱节</text>
  {_footer_takeaway("差异化护城河：深度贴合中国课堂标准（高考卷规范、微格试讲节拍、校本隐私合规）。")}
</svg>""",
        [("__IMG8__", r8, d8)],
        "与通用聊天大模型或传统搜题工具相比，知学工作台在启发式教学法、符号零幻觉核验、高考标准 PDF 与生图 PPTX 正式交付、以及本机隐私脱敏四个维度建立了清晰壁垒。",
    )

    # Slide 9: Engineering Verification & Metrics
    r9, d9 = _stage_cropped_image(PPT_ASSETS_DIR / "ppt_astro_ladder.jpg", "s09_metrics.jpg", 360, 440)
    kpis = [
        ("9 大门类 / 45 分支", "跨学科全覆盖", "涵盖初高中与大学数学、人工智能数学基础、随机过程、物理化学生物与人文社科。", "#3B4F7D", 456, 178),
        ("100% 正式文档交付", "零源码半成品泄露", "全站统一输出高考/教研标准 PDF、原生可编辑 PPTX、日历 ICS 与流式示范音频 MP3。", "#B3002D", 844, 178),
        ("30+ 端到端回归测试", "工程高可靠验证", "覆盖多编码讲义解析、符号校核、级联删除一致性、隐私脱敏与离线静态双模。", "#0F766E", 456, 406),
        ("4B / 9B / 27B 弹性部署", "云边端灵活适配", "既支持学校机房单卡或免显卡本地量化部署，也支持云端主备双擎无感回退。", "#166534", 844, 406),
    ]
    kpi_svg = ""
    for big, tag, desc, col, kx, ky in kpis:
        d1_t, d2_t = desc[:21], desc[21:]
        kpi_svg += f"""
  <rect x="{kx}" y="{ky}" width="372" height="210" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="{kx}" y="{ky}" width="372" height="5" rx="2.5" fill="{col}"/>
  <text x="{kx + 22}" y="{ky + 48}" font-family="Consolas, Microsoft YaHei, sans-serif" font-size="27" font-weight="bold" fill="{col}">{_x(big)}</text>
  <text x="{kx + 22}" y="{ky + 80}" font-family="Microsoft YaHei, sans-serif" font-size="16" font-weight="bold" fill="#181A1F">{_x(tag)}</text>
  <text x="{kx + 22}" y="{ky + 116}" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">{_x(d1_t)}</text>
  <text x="{kx + 22}" y="{ky + 142}" font-family="Microsoft YaHei, sans-serif" font-size="14" fill="#475569">{_x(d2_t)}</text>
"""
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(9, total, "工程完备度与实测数据", "扎实可落地的工程体系：跨学科扩展与云边弹性部署", "非概念原型——全链路均通过自动化测试、真实文档编译审计与弱网离线静态验证")}
  <rect x="64" y="178" width="368" height="438" rx="18" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s09" href="__IMG9__" x="76" y="190" width="344" height="370"/>
  <text x="248" y="592" text-anchor="middle" font-family="Microsoft YaHei, sans-serif" font-size="14" font-weight="bold" fill="#3B4F7D">全栈 + 静态离线双模高可用架构</text>
  {kpi_svg}
  {_footer_takeaway("部署灵活性：普通笔记本即可跑通 4B 本地量化教育底座，弱网教室亦可零延迟运行静态镜像。")}
</svg>""",
        [("__IMG9__", r9, d9)],
        "这套系统不是概念原型，而是经过 30 多项端到端自动化测试的完整工程：覆盖 9 大学科门类 45 个分支，支持从笔记本本地轻量量化模型到校级服务器双擎部署。",
    )

    # Slide 10: Roadmap & Closing
    r10, d10 = _stage_cropped_image(PPT_ASSETS_DIR / "ppt_pedagogy_timeline.jpg", "s10_road.jpg", 1152, 168)
    stages_10 = [
        ("阶段一 · 师范微格实训", "15 分钟试讲计时、拟人示范配音与结构化教案课件快速打磨，赋能高校师范生实训室。", "#3B4F7D", 64),
        ("阶段二 · 中学教研组共创", "沉淀校本个人讲义库、高考标准平行卷命制与班级脱敏学情追踪，常态化减负增效。", "#B3002D", 452),
        ("阶段三 · 区域私有化智库", "校内单机/局域网私有化部署教育专有模型底座，构建零数据外流的区域智慧教研飞轮。", "#166534", 840),
    ]
    st_svg = ""
    for st_t, st_d, col, sx in stages_10:
        l1, l2, l3 = st_d[:19], st_d[19:38], st_d[38:]
        st_svg += f"""
  <rect x="{sx}" y="370" width="376" height="246" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <rect x="{sx}" y="370" width="376" height="6" rx="3" fill="{col}"/>
  <text x="{sx + 24}" y="416" font-family="Microsoft YaHei, sans-serif" font-size="20" font-weight="bold" fill="#181A1F">{_x(st_t)}</text>
  <line x1="{sx + 24}" y1="436" x2="{sx + 352}" y2="436" stroke="#EEF2F7" stroke-width="1"/>
  <text x="{sx + 24}" y="474" font-family="Microsoft YaHei, sans-serif" font-size="15" fill="#475569">{_x(l1)}</text>
  <text x="{sx + 24}" y="502" font-family="Microsoft YaHei, sans-serif" font-size="15" fill="#475569">{_x(l2)}</text>
  <text x="{sx + 24}" y="530" font-family="Microsoft YaHei, sans-serif" font-size="15" fill="#475569">{_x(l3)}</text>
"""
    add_slide(
        f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  {_header_bar(10, total, "落地场景与致谢", "让每一位老师拥有懂教学法的教研搭档，让每一次提问都有回响", "知学工作台 · 现已开放线上实机体验与一键自动路演演示")}
  <rect x="64" y="174" width="1152" height="176" rx="16" fill="#FFFFFF" stroke="#DCE3EE" stroke-width="1.2"/>
  <image id="img_s10" href="__IMG10__" x="72" y="180" width="1136" height="164"/>
  {st_svg}
  {_footer_takeaway("感谢各位评委老师审阅！现在我们切入知学工作台实机界面（点击顶栏「路演演示」）进行现场交互展示。")}
</svg>""",
        [("__IMG10__", r10, d10)],
        "从高校师范生微格实训，到中学教研组日常命卷讲评，再到校内私有化安全部署，知学工作台已经准备就绪。感谢各位评委老师，下面请看我们的实机交互演示！",
    )

    # Write sanitized SVG & Markdown speaker notes for ppt-master native PPTX compilation
    for idx, (svg_p, note_txt) in enumerate(zip(pptx_svgs, notes_list), start=1):
        clean_svg = sanitize_ppt_svg(svg_p, fallback_bg="#F7F9FC")
        (SVG_OUT_DIR / f"slide_{idx:02d}.svg").write_text(clean_svg, encoding="utf-8")
        (NOTES_DIR / f"slide_{idx:02d}.md").write_text(f"# Slide {idx}\n\n{note_txt}\n", encoding="utf-8")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pptx_out = OUT_DIR / "知学工作台_路演答辩演示课件.pptx"
    chk = _run_ppt_master_script(
        "svg_quality_checker.py",
        [str(SVG_PROJECT_DIR), "--stage", "final", "--quick-generate", "--format", "ppt169", "--json"],
    )
    if chk.returncode != 0:
        raise RuntimeError(f"svg_quality_checker failed:\n{chk.stdout}\n{chk.stderr}")
    fin = _run_ppt_master_script("finalize_svg.py", [str(SVG_PROJECT_DIR)])
    if fin.returncode != 0:
        raise RuntimeError(f"finalize_svg failed:\n{fin.stdout}\n{fin.stderr}")
    res = _run_ppt_master_script(
        "svg_to_pptx.py",
        [
            str(SVG_PROJECT_DIR),
            "--quick-generate",
            "--with-notes",
            "--primary-language",
            "zh-CN",
            "-t",
            "fade",
            "-o",
            str(pptx_out),
        ],
    )
    if res.returncode != 0 or not pptx_out.is_file():
        raise RuntimeError(f"svg_to_pptx failed: {res.stdout}\n{res.stderr}")
    audit = audit_pptx_native_objects(pptx_out)
    print("PPTX_NATIVE_AUDIT:", audit)

    # Compile 16:9 vector PDF directly from pdf_svgs via PyMuPDF
    pdf_doc = pymupdf.open()
    for svg_d in pdf_svgs:
        svg_stream = pymupdf.open(stream=svg_d.encode("utf-8"), filetype="svg")
        one_pdf = pymupdf.open("pdf", svg_stream.convert_to_pdf())
        pdf_doc.insert_pdf(one_pdf)
        one_pdf.close()
        svg_stream.close()
    pdf_doc.subset_fonts()
    pdf_out = OUT_DIR / "知学工作台_路演答辩演示课件.pdf"
    pdf_out.write_bytes(pdf_doc.tobytes(garbage=4, deflate=True))
    pdf_doc.close()

    # Clean temporary build folder so zero intermediate .md files remain in roadshow_demo!
    shutil.rmtree(SVG_PROJECT_DIR, ignore_errors=True)
    return pptx_out, pdf_out


def build_roadshow_playbook_pdf() -> Path:
    """Compile the 4-minute time-coded Presenter Script & Top-8 Judge Q&A Playbook into A4 PDF."""
    html_parts = [
        "<div style='border-bottom:2.2pt solid #3b4f7d;padding-bottom:6pt;margin-bottom:10pt;'>"
        "<div style='font-size:9.2pt;color:#3b4f7d;font-weight:bold;'>知学工作台 · 路演答辩实战全案（4 分钟实机剧本 + 评委深水区问答库）</div>"
        "<h1>知学工作台路演逐字讲稿与答辩应答手册</h1>"
        "<div class='muted'>配套系统内置「路演演示」自动导览台（顶栏一键启动 / 快捷键 Alt+D / 翻页笔 Alt+左右方向键）</div>"
        "</div>",

        "<h2>一、上台前 15 秒极速准备清单（双保险零翻车）</h2>"
        "<div class='callout'>"
        "<b>1. 推荐主方案（实机自动导览）：</b>打开系统页面（本地全栈 <code>127.0.0.1:5173</code>、本地静态 <code>127.0.0.1:4173/teachers-blessing/?demo=1</code> 或线上地址 <code>?demo=1</code>），点击右上角顶栏 <b>「路演演示」</b>（或按 <code>Alt+D</code>）。底部会自动浮现六幕导览台。<br/>"
        "<b>2. 两种控场节奏：</b>单人既讲又演示时点 <b>「自动路演」</b>（系统自动切页、自动滑动函数切线、自动切换课件朱砂主题、自动翻阅高考试卷学生卷与解析卷）；双人配合或配合翻页笔时按 <b><code>Alt + →</code></b> 逐幕推进。<br/>"
        "<b>3. 断网兜底保险：</b>整个路演导览台与所有 PDF 导出引擎均内置浏览器本地运行能力，即便答辩教室完全断网也能 100% 流畅演示并现场下载高考卷 PDF 与课件 PDF。"
        "</div>",

        "<h2>二、黄金 4 分钟六幕实机演示逐字讲稿（时间轴严丝合缝）</h2>"
        "<table>"
        "<tr><th style='width:14%;'>时间与幕次</th><th style='width:24%;'>系统自动画面动作</th><th style='width:62%;'>主讲人逐字台词（自然平实、直击痛点）</th></tr>"
        "<tr><td><b>第 01 幕</b><br/>0:00 - 0:40<br/>一语成课</td>"
        "<td>自动定位首页打造课程框并填入《函数单调性与导数》成课指令，点亮讲义库入口</td>"
        "<td>“各位评委老师好！一线老师备一节好课，往往要在文档、画图软件、PPT 和排版工具之间来回搬运几个小时。在<b>知学工作台</b>，我们把底层复杂全部留给系统——老师只需拖入自己的讲义或输入一句话目标，就能在 30 秒内贯通互动板书、动态画板、高密度速查表与标准测验。”</td></tr>"
        "<tr><td><b>第 02 幕</b><br/>0:40 - 1:25<br/>互动板书</td>"
        "<td>自动进入《函数单调性与导数》第一讲互动板书室，点亮黑板推演块与底部拟人领读舱</td>"
        "<td>“进入课堂后，左侧不再是死板的长文本，而是按认知节拍逐幕展开的互动板书；点击朗读即可唤出底部四音色<b>超拟人讲师流式领读</b>与实时同步字幕。右侧助教严格遵循启发式教学原则——只用两句话点拨下一步，绝不直接剧透答案剥夺学生思考。”</td></tr>"
        "<tr><td><b>第 03 幕</b><br/>1:25 - 2:10<br/>首错诊断与画板</td>"
        "<td>自动切至分步答疑页，函数画板切线滑块 x₀ 自动平滑扫过驻点 0 与极小点 2</td>"
        "<td>“针对理科辅导最头疼的『算不准』与『抄答案』，学生拍入草稿后，系统会<b>先肯定做对的步骤，再精准圈出第一处实质性失误</b>；所有极值与单调区间均经过底层精确计算核对。大家看右侧画板——原函数与导函数同屏联动，驻点处水平切线与导数变号一目了然，还能一键插回教案和课件。”</td></tr>"
        "<tr><td><b>第 04 幕</b><br/>2:10 - 2:55<br/>生图微格课件</td>"
        "<td>自动打开 16:9 生图课件封面 → 翻至第 2 页核心坐标 → 自动切换为「朱砂数智」主题</td>"
        "<td>“再看课件工坊：每一页幻灯片都由定制清线磨砂艺术插画与可编辑版式深度融合。针对机器学习与数学交叉课程还专门内置了<b>朱砂数智</b>学术主题，支持单页一键换图、画布文字直接点击修改，并一键导出高清宽屏 PDF 与 100% 原生可编辑的 PowerPoint。”</td></tr>"
        "<tr><td><b>第 05 幕</b><br/>2:55 - 3:35<br/>高考标准组卷</td>"
        "<td>自动展示高考学生原卷（密封线/统分栏）→ 3 秒后自动切至教师解析卷（朱砂采分点框）</td>"
        "<td>“组卷模块完整复刻了<b>全国高考试卷排版标准</b>：左侧竖排虚线密封线、绝密启用前、注意事项、统分栏、自适应四列选择题一应俱全；切到教师卷，每道题都配有双向细目核验表、朱砂边框答案解析与虚线采分点，一键直出印刷级学生卷与解析卷 PDF。”</td></tr>"
        "<tr><td><b>第 06 幕</b><br/>3:35 - 4:15<br/>隐私脱敏闭环</td>"
        "<td>自动切至成绩脱敏分析页，高亮本机隐去 144 项隐私提示、五列指标与诊后套包按钮</td>"
        "<td>“考后导入全班成绩单时，系统在<b>本机毫秒级隐去 144 项姓名、学号与手机号</b>，零敏感隐私外传；自动算出各题掌握率与区分度 D，并点击『一键生成讲评与巩固套包』，瞬间生成分层巩固卷、讲评课件与七日复习日历——真正跑通备、教、练、评、补完整飞轮。我的演示完毕，请各位评委指正！”</td></tr>"
        "</table>",

        "<h2>三、评委高频深水区追问与满分答辩应答库（8 大核心问题）</h2>",

        "<div class='callout'><b>Q1：你们和老师直接打开 ChatGPT / DeepSeek 网页聊天有什么本质区别？</b><br/>"
        "<b>答辩要点：</b>第一是<b>教学法约束</b>，通用模型有问必答直接剧透，我们内置五类教育微指令（两句话最小脚手架、反剧透追问、手写草稿保对抓首错、前后知识锚定），系统按学生是否有草稿自动无感分流；第二是<b>防幻觉确定性核验</b>，理科计算经符号代数引擎交叉验算并联动动态几何画板；第三是<b>正式交付物与工作流闭环</b>，不是吐出一段聊天文字让老师自己排版，而是跨六大工坊资产互通，一键交付原生可编辑 PPTX 与全国高考密封线标准 PDF。</div>",

        "<div class='callout-crimson'><b>Q2：教育专有大模型（OmniEdu）在你们系统里具体是怎么协同工作的？没有高端显卡的学校能落地吗？</b><br/>"
        "<b>答辩要点：</b>我们在推理网关层设计了<b>双擎角色路由架构</b>：长 JSON 跨模块编排走高吞吐规划模型，而分步启发点拨、课堂追问与多模态草稿首错诊断优先路由至教育专有底座（OmniEdu-Pro 4B/9B/27B），并严格对齐其官方 <code>nothink</code> 后训练分布以保证教学脚手架纯粹度。部署上支持云边弹性伸缩：有单卡的学校可直接跑 9B vLLM，普通教师办公机免显卡可通过 Ollama 跑 4B GGUF 量化版，未部署本地节点时网关毫秒级无损回退云端并保留全套教学法协议。</div>",

        "<div class='callout'><b>Q3：大模型做高中数学导数含参讨论或概率积分经常算错，你们怎么解决理科幻觉？</b><br/>"
        "<b>答辩要点：</b>我们采用<b>「生成—符号验算—视觉互证」三重校验</b>：① 后端内置符号数学核验器（SymPy 代数求导、驻点求解、极限与方程代入验算），自动核对试题与答疑结论并打上核对徽章；② 交互画板实时采样绘制 f(x) 与 f'(x) 曲线，驻点与极值肉眼可验；③ 公式渲染层自动执行出版级数学排版规范化（如正体微分 dx、斜底不等号 ⩽ / ⩾、正体算子 Var / Cov / rank）。</div>",

        "<div class='callout-warn'><b>Q4：学校最关心学生数据安全，导入成绩单真的不会泄露学生隐私吗？</b><br/>"
        "<b>答辩要点：</b>绝对不会。我们在前端与接入层实现了<b>零信任本机脱敏管道</b>：Excel / CSV 成绩表导入瞬间即识别并剥离姓名、学号、手机号、身份证等敏感身份列（如示范集中 48 名学生共自动隐去 144 项身份字段），仅将单向匿名代号（如 <code>ID_05530B</code>）与分值矩阵用于描述统计与区分度 D 计算，教师端保留本地映射核对权，从源头满足校园数据合规要求。</div>",

        "<div class='callout'><b>Q5：生成的课件和试卷如果老师想改几个字或换张图，会不会像图片一样改不了？</b><br/>"
        "<b>答辩要点：</b>这正是我们的工程亮点。课件采用<b>矢量图文分层编译</b>：背景与插画层走 16:9 定制生图并支持单页一键换图，而前景所有标题、要点、结论在画布上即点即改，导出 <code>.pptx</code> 时编译为 PowerPoint 100% 原生可编辑文本框与原生图片形状（附带备注栏逐字讲稿），同时提供一键宽屏 PDF 导出；试卷支持在线逐题编辑、单题定向换题，并实时重排为标准高考密封线 PDF。</div>",

        "<div class='callout'><b>Q6：这套系统只能用于高中数学吗？大学人工智能交叉课或其他学科表现如何？</b><br/>"
        "<b>答辩要点：</b>系统底层构建了 <b>9 大学科门类、45 个细分分支</b>的学科教学法语义库。除了初高中数理化生与人文社科（如《赤壁赋》意象思辨、生态受限增长跨学科项目），我们还专门针对<b>人工智能数学基础（凸优化、矩阵分解、信息熵）</b>与<b>应用概率随机过程（马尔可夫链、布朗运动）</b>定制了「朱砂数智」讲义/课件模板与『系统动机→几何定义→分步演算→模型非凸边界』四段式教学脉络。</div>",

        "<div class='callout-crimson'><b>Q7：如果教室网络不稳定或者比赛现场断网，系统还能正常使用和导出 PDF 吗？</b><br/>"
        "<b>答辩要点：</b>完全可以。我们设计了<b>全栈在线 + 纯前端静态离线双模架构</b>：在离线或弱网环境下，系统自动切换至浏览器本地快照运行时与纯前端二进制 PDF 排版引擎（<code>%PDF-1.4</code> 直出），无需任何后端服务器即可完成六幕交互、在线测验批改、动态函数实验，并现场导出高考标准试卷 PDF 与 16:9 高清图文课件 PDF。</div>",

        "<div class='callout'><b>Q8：系统用久了之后，能不能记住老师的教学偏好和学生的历史薄弱点？</b><br/>"
        "<b>答辩要点：</b>内置了<b>双侧长期记忆中心</b>：在教师侧自动记忆常授学段、学科、默认微格时长与视觉主题，打开任一工坊自动预填；在学生侧跨错题本、在线测验与白板随堂练持续追踪知识点的掌握率与遗忘周期，一键生成靶向补弱小卷与带系统日历提醒（<code>.ics</code>）的七日复习计划表。</div>",
    ]

    pdf_bytes = _render_story_to_pdf_bytes(
        "\n".join(html_parts),
        footer_prefix="知学工作台 · 路演答辩逐字讲稿与应答手册",
    )
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    playbook_path = OUT_DIR / "知学工作台_4分钟路演逐字讲稿与评委答辩手册.pdf"
    playbook_path.write_bytes(pdf_bytes)
    return playbook_path


if __name__ == "__main__":
    pptx_file, pdf_deck_file = build_roadshow_deck()
    playbook_file = build_roadshow_playbook_pdf()
    print(f"PPTX_OK: {pptx_file} ({pptx_file.stat().st_size} bytes)")
    print(f"PDF_DECK_OK: {pdf_deck_file} ({pdf_deck_file.stat().st_size} bytes)")
    print(f"PLAYBOOK_PDF_OK: {playbook_file} ({playbook_file.stat().st_size} bytes)")
