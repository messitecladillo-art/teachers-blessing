"""AI Editorial Slide Illustration Engine for PPT Studio.

Combines:
1. Live AI image synthesis via `vendor/ppt-master/skills/ppt-master/scripts/image_gen.py`
   when an explicit `IMAGE_BACKEND` + provider API key is configured in the environment.
2. High-aesthetic pre-synthesized 16:9 ZhiXue Architectural Ligne-Claire & Luminous Glass
   AI slide plate catalog (`frontend/public/assets/ppt/*.jpg`) matched semantically by
   subject domain, slide topic, layout role, and user-cycled `art_variant`.
3. Precision Pillow target-box cropping (`ImageOps.fit`) for crisp, lightweight inline
   `data:image/jpeg;base64,...` web previews alongside native PowerPoint `p:pic` media.
"""

from __future__ import annotations

import base64
import hashlib
import io
import os
import shutil
import subprocess
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from core.config import PPT_MASTER_SCRIPTS_DIR, PROJECT_ROOT

PPT_ASSETS_DIR = PROJECT_ROOT / "frontend" / "public" / "assets" / "ppt"
HK_ASSETS_DIR = PROJECT_ROOT / "frontend" / "public" / "assets" / "hk"

# Canonical AI-generated 16:9 editorial slide plate catalog
AI_SLIDE_PLATES: list[dict[str, Any]] = [
    {
        "id": "ppt_calc_cover",
        "filename": "ppt_calc_cover.jpg",
        "domain": "calculus",
        "roles": ["cover"],
        "label": "数理讲席 · 玻璃切线画屏",
    },
    {
        "id": "ppt_calc_objectives",
        "filename": "ppt_calc_objectives.jpg",
        "domain": "calculus",
        "roles": ["objectives", "visual_graph", "data_chart"],
        "label": "数理坐标 · 四维仪器阵列",
    },
    {
        "id": "ppt_calc_compare",
        "filename": "ppt_calc_compare.jpg",
        "domain": "calculus",
        "roles": ["compare", "steps"],
        "label": "正反思辨 · 单调阶梯对照",
    },
    {
        "id": "ppt_calc_practice",
        "filename": "ppt_calc_practice.jpg",
        "domain": "calculus",
        "roles": ["example", "quiz"],
        "label": "典例登顶 · 几何测绘星台",
    },
    {
        "id": "ppt_pbl_cover",
        "filename": "ppt_pbl_cover.jpg",
        "domain": "pbl_eco",
        "roles": ["cover"],
        "label": "生态阈值 · 螺旋穹顶画卷",
    },
    {
        "id": "ppt_pbl_objectives",
        "filename": "ppt_pbl_objectives.jpg",
        "domain": "pbl_eco",
        "roles": ["objectives", "example", "quiz"],
        "label": "跨界协同 · 生态公卫沙盘",
    },
    {
        "id": "ppt_pbl_compare",
        "filename": "ppt_pbl_compare.jpg",
        "domain": "pbl_eco",
        "roles": ["compare", "data_chart"],
        "label": "策略分岔 · 港湾与护盾对照",
    },
    {
        "id": "ppt_pbl_flow",
        "filename": "ppt_pbl_flow.jpg",
        "domain": "pbl_eco",
        "roles": ["steps", "timeline", "visual_graph"],
        "label": "削峰滤波 · 六边形屏障流",
    },
    {
        "id": "ppt_astro_cover",
        "filename": "ppt_astro_cover.jpg",
        "domain": "astro_phys",
        "roles": ["cover"],
        "label": "穹顶观星 · 浑仪与深空光束",
    },
    {
        "id": "ppt_astro_objectives",
        "filename": "ppt_astro_objectives.jpg",
        "domain": "astro_phys",
        "roles": ["objectives", "visual_graph", "example"],
        "label": "开普勒律 · 轨道扇面与潮汐",
    },
    {
        "id": "ppt_astro_compare",
        "filename": "ppt_astro_compare.jpg",
        "domain": "astro_phys",
        "roles": ["compare"],
        "label": "中西星图 · 赤道浑仪与星盘",
    },
    {
        "id": "ppt_astro_ladder",
        "filename": "ppt_astro_ladder.jpg",
        "domain": "astro_phys",
        "roles": ["steps", "timeline", "quiz"],
        "label": "量天阶梯 · 五级深空测距尺",
    },
    {
        "id": "ppt_humanities_cover",
        "filename": "ppt_humanities_cover.jpg",
        "domain": "humanities",
        "roles": ["cover", "objectives", "compare", "example", "quiz"],
        "label": "书院山水 · 廊柱与星轨长卷",
    },
    {
        "id": "ppt_data_ai_cover",
        "filename": "ppt_data_ai_cover.jpg",
        "domain": "ai_data",
        "roles": ["cover", "objectives", "visual_graph", "data_chart", "steps", "quiz"],
        "label": "数智晶格 · 决策树与棱镜矩阵",
    },
    {
        "id": "ppt_chem_sci_cover",
        "filename": "ppt_chem_sci_cover.jpg",
        "domain": "chem_sci",
        "roles": ["cover", "objectives", "compare", "steps", "example"],
        "label": "理化实验 · 分子晶格与折射棱镜",
    },
    {
        "id": "ppt_pedagogy_timeline",
        "filename": "ppt_pedagogy_timeline.jpg",
        "domain": "general",
        "roles": ["timeline", "steps", "objectives"],
        "label": "微格节拍 · 四阶连廊时间轴",
    },
]

_BACKEND_ENV_KEYS: dict[str, str] = {
    "gemini": "GEMINI_API_KEY",
    "openai": "OPENAI_API_KEY",
    "siliconflow": "SILICONFLOW_API_KEY",
    "zhipu": "ZHIPU_API_KEY",
    "volcengine": "ARK_API_KEY",
    "minimax": "MINIMAX_API_KEY",
    "qwen": "DASHSCOPE_API_KEY",
    "openrouter": "OPENROUTER_API_KEY",
    "fal": "FAL_KEY",
}


def has_live_image_gen_backend() -> str | None:
    """Return configured ppt-master IMAGE_BACKEND name when its provider key is present."""
    backend = os.environ.get("IMAGE_BACKEND", "").strip().lower()
    if not backend:
        return None
    req_key = _BACKEND_ENV_KEYS.get(backend)
    if req_key and os.environ.get(req_key, "").strip():
        return backend
    return None


def classify_slide_domain(deck_title: str, subject: str, slide_title: str = "") -> str:
    """Classify a deck/slide into one of our editorial visual domains."""
    blob = f"{deck_title} {subject} {slide_title}".lower()
    if any(k in blob for k in ("天文", "行星", "潮汐", "宇宙", "恒星", "轨道", "开普勒", "星系", "物理", "力学", "光学", "电磁")):
        return "astro_phys"
    if any(k in blob for k in ("生态", "公卫", "生物", "种群", "免疫", "疫情", "环境", "医学", "细胞", "遗传", "捕捞")):
        return "pbl_eco"
    if any(k in blob for k in ("化学", "分子", "反应", "有机", "元素", "离子", "晶体", "实验")):
        return "chem_sci"
    if any(k in blob for k in ("数据", "算法", "机器学习", "统计", "概率", "决策树", "编程", "人工智能", "信息", "计算机")):
        return "ai_data"
    if any(k in blob for k in ("语文", "历史", "文学", "哲学", "政治", "英语", "人文", "古诗", "阅读", "写作", "艺术", "地理")):
        return "humanities"
    return "calculus"


def list_available_plates() -> list[dict[str, Any]]:
    """Return all AI slide plates whose image file exists on disk."""
    avail = [p for p in AI_SLIDE_PLATES if (PPT_ASSETS_DIR / p["filename"]).is_file()]
    if avail:
        return avail
    # Fallback to course_*.png if assets/ppt hasn't been populated yet
    fallbacks = []
    for name, dom in (
        ("course_calculus.png", "calculus"),
        ("course_algebra.png", "calculus"),
        ("course_ai_data.png", "ai_data"),
        ("course_astro.png", "astro_phys"),
        ("course_complex.png", "pbl_eco"),
        ("course_humanities.png", "humanities"),
    ):
        if (HK_ASSETS_DIR / name).is_file():
            fallbacks.append(
                {
                    "id": name.removesuffix(".png"),
                    "filename": name,
                    "domain": dom,
                    "roles": ["cover", "objectives", "compare", "steps", "timeline", "example", "quiz", "visual_graph", "data_chart"],
                    "label": "知学学科精选插画",
                    "_dir": HK_ASSETS_DIR,
                }
            )
    return fallbacks


def select_plate_for_slide(
    *,
    deck_title: str,
    subject: str,
    slide: dict[str, Any],
    slide_index: int,
) -> dict[str, Any]:
    """Deterministically pick the highest-affinity AI illustration plate for a slide."""
    avail = list_available_plates()
    if not avail:
        raise RuntimeError("No slide illustration assets available on disk")

    explicit_id = str(slide.get("art_plate_id") or "").strip()
    if explicit_id:
        for p in avail:
            if p["id"] == explicit_id:
                return p

    layout = str(slide.get("layout") or "steps").strip().lower()
    domain = classify_slide_domain(deck_title, subject, str(slide.get("title") or ""))
    variant = int(slide.get("art_variant") or 0)

    # Tier 1: exact domain + matching layout role
    tier1 = [p for p in avail if p["domain"] == domain and layout in p["roles"]]
    # Tier 2: general pedagogical plates matching layout role (e.g. timeline)
    tier2 = [p for p in avail if p["domain"] == "general" and layout in p["roles"]]
    # Tier 3: same domain any role
    tier3 = [p for p in avail if p["domain"] == domain]
    # Tier 4: any plate matching layout role
    tier4 = [p for p in avail if layout in p["roles"]]

    if variant == 0:
        pool = tier1 or tier2 or tier3 or tier4 or avail
        return pool[(slide_index - 1) % len(pool)]

    # When user clicks "切换本页配图" (variant > 0), cycle across rich domain + cross-domain pool
    seen: set[str] = set()
    ordered: list[dict[str, Any]] = []
    for group in (tier1, tier2, tier3, tier4, avail):
        for p in group:
            if p["id"] not in seen:
                seen.add(p["id"])
                ordered.append(p)
    return ordered[(slide_index - 1 + variant) % len(ordered)]


def try_live_generate_slide_image(
    *,
    deck_title: str,
    subject: str,
    slide: dict[str, Any],
    slide_index: int,
    output_dir: Path,
) -> Path | None:
    """Invoke ppt-master's `image_gen.py` when a live IMAGE_BACKEND is configured."""
    backend = has_live_image_gen_backend()
    if not backend:
        return None
    script_path = PPT_MASTER_SCRIPTS_DIR / "image_gen.py"
    if not script_path.is_file():
        return None

    layout = str(slide.get("layout") or "steps").lower()
    s_title = str(slide.get("title") or deck_title).strip()
    s_sub = str(slide.get("subtitle") or "").strip()
    comp_hint = (
        "Keep the LEFT 48% calm low-detail warm-alabaster open space for a title card, and place main isometric architectural editorial illustration on the RIGHT 52%."
        if layout == "cover"
        else "Wide panoramic isometric architectural ligne-claire editorial illustration with fine slate ink lines, frosted glass planes, and muted academic palette."
    )
    prompt = (
        f"ZhiXue Architectural Ligne-Claire & Luminous Frosted-Glass academic illustration for '{subject} - {s_title} ({s_sub})'. "
        f"{comp_hint} STRICTLY NO TEXT, NO LETTERS, NO NUMBERS, NO FORMULAS, NO WATERMARKS."
    )
    digest = hashlib.sha1(f"{backend}:{layout}:{prompt}:{slide.get('art_variant', 0)}".encode("utf-8")).hexdigest()[:10]
    filename = f"live_s{slide_index:02d}_{digest}.jpg"
    target_path = output_dir / filename
    if target_path.is_file():
        return target_path

    try:
        res = subprocess.run(
            [
                sys.executable,
                str(script_path),
                prompt,
                "--backend",
                backend,
                "--aspect_ratio",
                "16:9",
                "--image_size",
                "1K",
                "-o",
                str(output_dir),
                "--filename",
                filename,
            ],
            cwd=str(PPT_MASTER_SCRIPTS_DIR.parent),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=45,
        )
        if res.returncode == 0 and target_path.is_file():
            return target_path
    except Exception:
        return None
    return None


@lru_cache(maxsize=256)
def _cropped_data_uri(src_path_str: str, mtime_ns: int, target_w: int, target_h: int, quality: int = 84) -> str:
    """Crop & resize an image to exact (target_w, target_h) and return a compact JPEG data URI."""
    del mtime_ns  # cache-busting key
    with Image.open(src_path_str) as im:
        rgb = im.convert("RGB")
        fitted = ImageOps.fit(rgb, (max(64, int(target_w)), max(64, int(target_h))), method=Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        fitted.save(buf, format="JPEG", quality=quality, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def prepare_slide_visual_asset(
    *,
    deck_title: str,
    subject: str,
    slide: dict[str, Any],
    slide_index: int,
    project_images_dir: Path,
    target_w: int,
    target_h: int,
) -> dict[str, str]:
    """Stage the slide's AI artwork into `project_images_dir` and return PPTX href + web data URI."""
    project_images_dir.mkdir(parents=True, exist_ok=True)

    live_path = None
    if bool(slide.get("use_live_ai_gen")):
        live_path = try_live_generate_slide_image(
            deck_title=deck_title,
            subject=subject,
            slide=slide,
            slide_index=slide_index,
            output_dir=project_images_dir,
        )

    if live_path and live_path.is_file():
        src_path = live_path
        plate_id = live_path.stem
        plate_label = "实时合成视觉底图"
        staged_name = live_path.name
    else:
        plate = select_plate_for_slide(
            deck_title=deck_title,
            subject=subject,
            slide=slide,
            slide_index=slide_index,
        )
        base_dir: Path = plate.get("_dir") or PPT_ASSETS_DIR
        src_path = base_dir / plate["filename"]
        plate_id = str(plate["id"])
        plate_label = str(plate.get("label") or "知学艺术配图")
        staged_name = f"s{slide_index:02d}_{plate['filename']}"
        staged_path = project_images_dir / staged_name
        if not staged_path.is_file() or staged_path.stat().st_size != src_path.stat().st_size:
            shutil.copy2(src_path, staged_path)

    stat = src_path.stat()
    data_uri = _cropped_data_uri(str(src_path), stat.st_mtime_ns, target_w, target_h)
    return {
        "plate_id": plate_id,
        "plate_label": plate_label,
        "pptx_href": f"../images/{staged_name}",
        "web_data_uri": data_uri,
        "public_path": f"/assets/ppt/{src_path.name}" if src_path.parent == PPT_ASSETS_DIR else f"/assets/hk/{src_path.name}",
    }
