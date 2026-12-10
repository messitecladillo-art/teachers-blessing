"""Server-side hyper-realistic neural TTS streaming & caching engine."""

from __future__ import annotations

import asyncio
import hashlib
import os
import re
import time
from pathlib import Path
from typing import AsyncIterator

from core.config import STORAGE_DIR
from engines.tts_narrator import latex_to_spoken_zh

TTS_CACHE_DIR = STORAGE_DIR / "tts_cache"
TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Curated classroom lecturer personas (zero underlying vendor/tech-stack leakage in labels)
LECTURER_VOICES: dict[str, dict[str, str]] = {
    "xiaoran": {
        "id": "xiaoran",
        "label": "晓然 · 温润精讲",
        "short_label": "晓然",
        "gender": "女声",
        "scene": "亲切细腻，适合概念拆解与启发答疑",
        "sample_text": "各位同学好，我们先把题目里的隐藏边界条件圈出来，一步一步看清它的变化规律。",
        "_engine_voice": "zh-CN-XiaoxiaoNeural",
    },
    "yunze": {
        "id": "yunze",
        "label": "云泽 · 沉稳推导",
        "short_label": "云泽",
        "gender": "男声",
        "scene": "清晰醇厚，适合定理推导与板书讲授",
        "sample_text": "注意看黑板上的导函数符号变化：在驻点左侧大于零、右侧小于零，曲线在此处取得极大值。",
        "_engine_voice": "zh-CN-YunxiNeural",
    },
    "yunzheng": {
        "id": "yunzheng",
        "label": "云峥 · 课堂试讲",
        "short_label": "云峥",
        "gender": "男声",
        "scene": "富有感染力，适合课堂导入与微格试讲",
        "sample_text": "同学们请思考一个问题：为什么切线在这一瞬间完全水平，却没有阻断函数继续向上攀升？",
        "_engine_voice": "zh-CN-YunjianNeural",
    },
    "zhixia": {
        "id": "zhixia",
        "label": "知夏 · 轻快串讲",
        "short_label": "知夏",
        "gender": "女声",
        "scene": "明快利落，适合考前速查与重点复盘",
        "sample_text": "记住这四步口诀：一标定义域，二求导分解，三定临界点，四列表核验单调区间。",
        "_engine_voice": "zh-CN-XiaoyiNeural",
    },
}

VOICE_ALIAS_MAP: dict[str, str] = {
    "xiaoran": "xiaoran",
    "zh_female_clear": "xiaoran",
    "zh-cn-xiaoxiaoneural": "xiaoran",
    "yunze": "yunze",
    "zh_male_steady": "yunze",
    "zh-cn-yunxineural": "yunze",
    "yunzheng": "yunzheng",
    "zh_male_fast": "yunzheng",
    "zh-cn-yunjianneural": "yunzheng",
    "zhixia": "zhixia",
    "zh_female_warm": "zhixia",
    "zh-cn-xiaoyineural": "zhixia",
}

DEFAULT_VOICE_ID = "xiaoran"
MAX_TTS_CHARS = 2400
MAX_CACHE_FILES = 240


def list_public_voices() -> list[dict[str, str]]:
    """Return user-facing lecturer voice metadata without internal engine identifiers."""
    return [
        {
            "id": v["id"],
            "label": v["label"],
            "short_label": v["short_label"],
            "gender": v["gender"],
            "scene": v["scene"],
            "sample_text": v["sample_text"],
        }
        for v in LECTURER_VOICES.values()
    ]


def sanitize_spoken_text(raw: str) -> str:
    """Clean markdown, LaTeX math, and excessive whitespace for natural prosody."""
    if not raw:
        return ""
    s = latex_to_spoken_zh(str(raw))
    if len(s) > MAX_TTS_CHARS:
        s = s[:MAX_TTS_CHARS].rstrip("，、； ") + "。"
    return s


def resolve_voice_and_rate(voice_id: str | None, rate: float | None) -> tuple[str, str, str]:
    """Return (public_voice_id, internal_engine_voice, edge_rate_str)."""
    raw_vid = (voice_id or DEFAULT_VOICE_ID).strip().lower()
    vid = VOICE_ALIAS_MAP.get(raw_vid, DEFAULT_VOICE_ID)
    meta = LECTURER_VOICES.get(vid) or LECTURER_VOICES[DEFAULT_VOICE_ID]
    clamped_rate = max(0.65, min(1.6, float(rate if rate is not None else 1.0)))
    pct = int(round((clamped_rate - 1.0) * 100))
    rate_str = f"{pct:+d}%"
    return meta["id"], meta["_engine_voice"], rate_str


def compute_tts_cache_path(voice_id: str, rate_str: str, clean_text: str) -> Path:
    digest = hashlib.sha256(f"v1|{voice_id}|{rate_str}|{clean_text}".encode("utf-8")).hexdigest()[:32]
    return TTS_CACHE_DIR / f"{digest}.mp3"


def _prune_cache_if_needed() -> None:
    try:
        files = sorted(TTS_CACHE_DIR.glob("*.mp3"), key=lambda p: p.stat().st_mtime, reverse=True)
        for stale in files[MAX_CACHE_FILES:]:
            stale.unlink(missing_ok=True)
    except Exception:
        pass


def is_neural_tts_available() -> bool:
    try:
        import edge_tts  # noqa: F401

        return True
    except Exception:
        return False


async def _iter_edge_audio_chunks(clean_text: str, engine_voice: str, rate_str: str) -> AsyncIterator[bytes]:
    import edge_tts

    proxy_candidates: list[str | None] = [None]
    env_proxy = (
        os.environ.get("EDUFORGE_TTS_PROXY", "").strip()
        or os.environ.get("HTTPS_PROXY", "").strip()
        or os.environ.get("HTTP_PROXY", "").strip()
    )
    if env_proxy:
        proxy_candidates.insert(0, env_proxy)
    else:
        proxy_candidates.append("http://127.0.0.1:7897")

    last_err: Exception | None = None
    for proxy in proxy_candidates:
        yielded_any = False
        try:
            comm = edge_tts.Communicate(clean_text, voice=engine_voice, rate=rate_str, proxy=proxy)
            async for event in comm.stream():
                if event.get("type") == "audio":
                    data = event.get("data")
                    if data:
                        yielded_any = True
                        yield data
            if yielded_any:
                return
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_err = exc
            if yielded_any:
                return
            continue
    if last_err is not None:
        raise last_err
    raise RuntimeError("语音合成未返回音频流")


async def synthesize_full_mp3(clean_text: str, voice_id: str | None = None, rate: float | None = 1.0) -> tuple[bytes, bool]:
    """Return (mp3_bytes, cache_hit) and persist to disk cache."""
    vid, engine_voice, rate_str = resolve_voice_and_rate(voice_id, rate)
    cache_path = compute_tts_cache_path(vid, rate_str, clean_text)
    if cache_path.exists() and cache_path.stat().st_size > 256:
        try:
            os.utime(cache_path, None)
        except Exception:
            pass
        return cache_path.read_bytes(), True

    buf = bytearray()
    async for chunk in _iter_edge_audio_chunks(clean_text, engine_voice, rate_str):
        buf.extend(chunk)

    audio_bytes = bytes(buf)
    if len(audio_bytes) > 256:
        tmp_path = cache_path.with_suffix(f".{os.getpid()}.{int(time.time() * 1000)}.tmp")
        try:
            tmp_path.write_bytes(audio_bytes)
            tmp_path.replace(cache_path)
            _prune_cache_if_needed()
        except Exception:
            tmp_path.unlink(missing_ok=True)
    return audio_bytes, False


async def stream_neural_mp3(
    clean_text: str,
    voice_id: str | None = None,
    rate: float | None = 1.0,
) -> AsyncIterator[bytes]:
    """Yield MP3 audio chunks immediately as they arrive while writing through to disk cache."""
    vid, engine_voice, rate_str = resolve_voice_and_rate(voice_id, rate)
    cache_path = compute_tts_cache_path(vid, rate_str, clean_text)
    if cache_path.exists() and cache_path.stat().st_size > 256:
        try:
            os.utime(cache_path, None)
        except Exception:
            pass
        yield cache_path.read_bytes()
        return

    buf = bytearray()
    completed = False
    try:
        async for chunk in _iter_edge_audio_chunks(clean_text, engine_voice, rate_str):
            buf.extend(chunk)
            yield chunk
        completed = True
    finally:
        if completed and len(buf) > 256:
            tmp_path = cache_path.with_suffix(f".{os.getpid()}.{int(time.time() * 1000)}.tmp")
            try:
                tmp_path.write_bytes(bytes(buf))
                tmp_path.replace(cache_path)
                _prune_cache_if_needed()
            except Exception:
                tmp_path.unlink(missing_ok=True)
