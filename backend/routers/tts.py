"""Routes for server-side hyper-realistic classroom speech synthesis."""

from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field

from engines.tts_engine import (
    DEFAULT_VOICE_ID,
    compute_tts_cache_path,
    is_neural_tts_available,
    list_public_voices,
    resolve_voice_and_rate,
    sanitize_spoken_text,
    stream_neural_mp3,
    synthesize_full_mp3,
)

router = APIRouter(prefix="/api/tts", tags=["tts"])


class TTSSynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    voice: str = Field(default=DEFAULT_VOICE_ID)
    rate: float = Field(default=1.0, ge=0.65, le=1.6)
    download: bool = Field(default=False)
    filename: str = Field(default="课堂讲师领读.mp3")


@router.get("/voices")
async def get_tts_voices() -> dict:
    return {
        "available": is_neural_tts_available(),
        "default_voice": DEFAULT_VOICE_ID,
        "voices": list_public_voices(),
    }


def _build_download_headers(filename: str, cache_state: str) -> dict[str, str]:
    safe_name = (filename or "课堂讲师领读.mp3").strip()
    if not safe_name.lower().endswith(".mp3"):
        safe_name += ".mp3"
    encoded = quote(safe_name)
    return {
        "Cache-Control": "public, max-age=86400",
        "X-TTS-Cache": cache_state,
        "Content-Disposition": f"attachment; filename*=UTF-8''{encoded}",
    }


@router.get("/stream")
async def stream_tts_get(
    text: str = Query(..., min_length=1, max_length=3200),
    voice: str = Query(default=DEFAULT_VOICE_ID),
    rate: float = Query(default=1.0, ge=0.65, le=1.6),
    download: bool = Query(default=False),
    filename: str = Query(default="课堂讲师领读.mp3"),
):
    clean = sanitize_spoken_text(text)
    if not clean:
        raise HTTPException(status_code=400, detail="待朗读内容为空")
    if not is_neural_tts_available():
        raise HTTPException(status_code=503, detail="当前环境暂未启用拟人语音服务")

    vid, _, rate_str = resolve_voice_and_rate(voice, rate)
    cache_path = compute_tts_cache_path(vid, rate_str, clean)
    if cache_path.exists() and cache_path.stat().st_size > 256:
        data = cache_path.read_bytes()
        headers = (
            _build_download_headers(filename, "hit")
            if download
            else {
                "Cache-Control": "public, max-age=86400",
                "Accept-Ranges": "bytes",
                "X-TTS-Cache": "hit",
            }
        )
        return Response(content=data, media_type="audio/mpeg", headers=headers)

    if download:
        try:
            audio_bytes, hit = await synthesize_full_mp3(clean, voice_id=vid, rate=rate)
        except Exception as exc:
            raise HTTPException(status_code=502, detail="拟人语音生成超时，已切换本地极速朗读") from exc
        return Response(
            content=audio_bytes,
            media_type="audio/mpeg",
            headers=_build_download_headers(filename, "hit" if hit else "miss"),
        )

    async def _chunk_gen():
        async for chunk in stream_neural_mp3(clean, voice_id=vid, rate=rate):
            yield chunk

    return StreamingResponse(
        _chunk_gen(),
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "no-store",
            "X-TTS-Cache": "stream",
        },
    )


@router.post("/synthesize")
async def synthesize_tts_post(req: TTSSynthesizeRequest):
    clean = sanitize_spoken_text(req.text)
    if not clean:
        raise HTTPException(status_code=400, detail="待朗读内容为空")
    if not is_neural_tts_available():
        raise HTTPException(status_code=503, detail="当前环境暂未启用拟人语音服务")

    try:
        audio_bytes, hit = await synthesize_full_mp3(clean, voice_id=req.voice, rate=req.rate)
    except Exception as exc:
        raise HTTPException(status_code=502, detail="拟人语音生成超时，已切换本地极速朗读") from exc

    headers = (
        _build_download_headers(req.filename, "hit" if hit else "miss")
        if req.download
        else {
            "Cache-Control": "public, max-age=86400",
            "Accept-Ranges": "bytes",
            "X-TTS-Cache": "hit" if hit else "miss",
        }
    )
    return Response(content=audio_bytes, media_type="audio/mpeg", headers=headers)
