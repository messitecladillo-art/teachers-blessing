"""Dual-protocol resilient LLM gateway (Anthropic Messages w/ thinking + OpenAI compatible)."""

from __future__ import annotations

import asyncio
import os
import threading
from contextlib import asynccontextmanager
import json
import re
from typing import Any, AsyncGenerator
from urllib.parse import urlparse

import httpx

from core.config import RuntimeLLMConfig, runtime_llm_config


def _make_http_client(base_url: str, timeout_sec: float, *, fast_connect: bool = False) -> httpx.AsyncClient:
    host = (urlparse(base_url or "").hostname or "").lower()
    is_local = (
        host in ("127.0.0.1", "localhost", "0.0.0.0", "::1", "host.docker.internal")
        or host.startswith("192.168.")
        or host.startswith("10.")
    )
    if is_local:
        timeout = httpx.Timeout(timeout_sec, connect=1.0)
    elif fast_connect:
        timeout = httpx.Timeout(timeout_sec, connect=12.0)
    else:
        timeout = httpx.Timeout(timeout_sec)
    # Bypass system HTTP proxies (e.g. Clash 127.0.0.1:7897) for localhost/LAN model servers
    return httpx.AsyncClient(timeout=timeout, trust_env=not is_local)


class LLMGatewayError(RuntimeError):
    """Raised when the upstream LLM request fails."""


_RAW_TECH_ERR_RE = re.compile(
    r"(Traceback|httpx\.|httpcore\.|ConnectError|ReadTimeout|ValidationError|KeyError|ValueError|"
    r"TypeError|AttributeError|JSONDecodeError|OperationalError|sqlite3|SymPy|OpenAI|Anthropic|"
    r"PPT Master|ppt-master|OmniEdu|DeepSeek|vLLM|SGLang|File \")",
    re.IGNORECASE,
)


def sanitize_user_error(exc: BaseException | str, fallback: str = "生成服务响应超时或格式异常，请稍后重试") -> str:
    """Convert raw backend exceptions into clean, non-technical Chinese messages."""
    raw = str(exc or "").strip()
    if not raw or _RAW_TECH_ERR_RE.search(raw) or len(raw) > 160:
        return fallback
    return raw


def _anthropic_endpoint(base_url: str) -> str:
    clean = (base_url or "https://api.deepseek.com/anthropic").rstrip("/")
    if clean.endswith("/v1/messages") or clean.endswith("/messages"):
        return clean
    if clean.endswith("/v1"):
        return f"{clean}/messages"
    return f"{clean}/v1/messages"


def _openai_endpoint(base_url: str) -> str:
    clean = (base_url or "https://api.openai.com/v1").rstrip("/")
    if clean.endswith("/chat/completions"):
        return clean
    if clean.endswith("/v1"):
        return f"{clean}/chat/completions"
    return f"{clean}/v1/chat/completions"


def extract_json_payload(raw_text: str) -> Any:
    """Robustly parse JSON from an LLM response, stripping fences and repairing trailing commas."""
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("LLM returned empty text while JSON was expected.")

    # Prefer fenced ```json ... ``` blocks
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, re.IGNORECASE)
    if fence_match:
        candidate = fence_match.group(1).strip()
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            text = candidate

    # Direct parse
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # Locate outermost { ... } or [ ... ]
    first_obj = text.find("{")
    first_arr = text.find("[")
    starts = [idx for idx in (first_obj, first_arr) if idx != -1]
    if not starts:
        raise ValueError(f"Could not find JSON object or array in output: {text[:240]}")

    start = min(starts)
    open_ch = text[start]
    close_ch = "}" if open_ch == "{" else "]"
    depth = 0
    in_str = False
    escaped = False
    end = -1
    for i in range(start, len(text)):
        ch = text[i]
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_str:
            escaped = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if not in_str:
            if ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    end = i + 1
                    break

    slice_str = text[start:end] if end > start else text[start:]
    # Strip invalid trailing commas before } or ]
    cleaned = re.sub(r",\s*([}\]])", r"\1", slice_str)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Malformed JSON from LLM: {exc}\nSnippet: {cleaned[:400]}") from exc


def _has_complete_json(text_acc: list[str]) -> bool:
    raw = "".join(text_acc).strip()
    if not raw:
        return False
    try:
        extract_json_payload(raw)
        return True
    except ValueError:
        return False


def _parse_data_uri_or_b64(img_str: str) -> tuple[str, str, str]:
    """Return (full_data_uri, media_type, raw_base64) for an image data URI or base64 payload."""
    clean = (img_str or "").strip()
    m = re.match(r"^data:(image/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$", clean)
    if m:
        mtype = m.group(1).lower()
        b64 = re.sub(r"\s+", "", m.group(2))
        return f"data:{mtype};base64,{b64}", mtype, b64
    b64 = re.sub(r"\s+", "", clean)
    return f"data:image/png;base64,{b64}", "image/png", b64


def _build_anthropic_user_content(user_prompt: str, images: list[str] | None) -> Any:
    valid_imgs = [img for img in (images or []) if isinstance(img, str) and img.strip()]
    if not valid_imgs:
        return user_prompt
    blocks: list[dict[str, Any]] = []
    for img in valid_imgs[:4]:
        _, mtype, b64 = _parse_data_uri_or_b64(img)
        blocks.append(
            {
                "type": "image",
                "source": {"type": "base64", "media_type": mtype, "data": b64},
            }
        )
    blocks.append({"type": "text", "text": user_prompt})
    return blocks


def _build_openai_user_content(user_prompt: str, images: list[str] | None) -> Any:
    valid_imgs = [img for img in (images or []) if isinstance(img, str) and img.strip()]
    if not valid_imgs:
        return user_prompt
    parts: list[dict[str, Any]] = []
    for img in valid_imgs[:4]:
        data_uri, _, _ = _parse_data_uri_or_b64(img)
        parts.append({"type": "image_url", "image_url": {"url": data_uri}})
    parts.append({"type": "text", "text": user_prompt})
    return parts


def _build_openai_payload(
    *,
    cfg: RuntimeLLMConfig,
    system_prompt: str,
    user_prompt: str,
    eff_max_tokens: int,
    eff_temp: float,
    stream: bool,
    images: list[str] | None = None,
    include_template_kwargs: bool = True,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "model": cfg.model,
        "max_tokens": eff_max_tokens,
        "temperature": eff_temp,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": _build_openai_user_content(user_prompt, images)},
        ],
    }
    if stream:
        payload["stream"] = True
    if include_template_kwargs and cfg.should_disable_thinking():
        # Match haolpku/Omni-Edu qwen3_5_nothink inference contract
        payload["chat_template_kwargs"] = {"enable_thinking": False}
    return payload


async def _stream_llm_once(
    *,
    system_prompt: str,
    user_prompt: str,
    cfg: RuntimeLLMConfig,
    eff_max_tokens: int,
    eff_temp: float,
    timeout_sec: float,
    images: list[str] | None = None,
    fast_connect: bool = False,
) -> AsyncGenerator[dict[str, str], None]:
    thinking_acc: list[str] = []
    text_acc: list[str] = []
    eff_key = cfg.effective_api_key()

    if cfg.protocol == "anthropic":
        url = _anthropic_endpoint(cfg.base_url)
        headers = {
            "x-api-key": eff_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        payload = {
            "model": cfg.model,
            "max_tokens": eff_max_tokens,
            "temperature": eff_temp,
            "stream": True,
            "system": system_prompt,
            "messages": [{"role": "user", "content": _build_anthropic_user_content(user_prompt, images)}],
        }

        async with _make_http_client(cfg.base_url, timeout_sec, fast_connect=fast_connect) as client:
            async with client.stream("POST", url, headers=headers, json=payload) as resp:
                if resp.status_code >= 400:
                    err_body = (await resp.aread()).decode("utf-8", errors="replace")
                    if images and resp.status_code in (400, 415, 422):
                        # Graceful fallback if text-only Anthropic proxy rejects image blocks
                        payload["messages"] = [{"role": "user", "content": user_prompt + "\n\n[注：当前上游接口不支持图像块直传，请结合题干文字审题]"}]
                        async with client.stream("POST", url, headers=headers, json=payload) as retry_resp:
                            if retry_resp.status_code >= 400:
                                r_err = (await retry_resp.aread()).decode("utf-8", errors="replace")
                                raise LLMGatewayError(f"云端服务暂时繁忙 ({retry_resp.status_code})，请稍后重试。")
                            async for line in retry_resp.aiter_lines():
                                if not line or not line.startswith("data:"):
                                    continue
                                data_str = line[5:].strip()
                                if data_str == "[DONE]":
                                    break
                                try:
                                    evt = json.loads(data_str)
                                except json.JSONDecodeError:
                                    continue
                                if evt.get("type") == "content_block_delta":
                                    delta = evt.get("delta") or {}
                                    if delta.get("text"):
                                        d = str(delta["text"])
                                        text_acc.append(d)
                                        yield {"type": "text", "delta": d}
                            yield {"type": "done", "thinking": "".join(thinking_acc), "text": "".join(text_acc)}
                            return
                    raise LLMGatewayError(f"云端服务暂时繁忙 ({resp.status_code})，请稍后重试。")

                try:
                    async for line in resp.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            evt = json.loads(data_str)
                        except json.JSONDecodeError:
                            continue

                        evt_type = evt.get("type", "")
                        if evt_type == "content_block_start":
                            block = evt.get("content_block") or {}
                            btype = block.get("type", "text")
                            if btype == "thinking" and block.get("thinking"):
                                d = str(block["thinking"])
                                thinking_acc.append(d)
                                yield {"type": "thinking", "delta": d}
                            elif btype == "text" and block.get("text"):
                                d = str(block["text"])
                                text_acc.append(d)
                                yield {"type": "text", "delta": d}
                        elif evt_type == "content_block_delta":
                            delta = evt.get("delta") or {}
                            dtype = delta.get("type", "")
                            if dtype == "thinking_delta" or "thinking" in delta:
                                d = str(delta.get("thinking", ""))
                                if d:
                                    thinking_acc.append(d)
                                    yield {"type": "thinking", "delta": d}
                            elif dtype == "text_delta" or "text" in delta:
                                d = str(delta.get("text", ""))
                                if d:
                                    text_acc.append(d)
                                    yield {"type": "text", "delta": d}
                        elif evt_type == "error":
                            err = evt.get("error") or {}
                            raise LLMGatewayError(f"模型流式返回错误: {err.get('message', str(evt))}")
                except (httpx.RemoteProtocolError, httpx.ReadError, httpx.StreamError):
                    if not _has_complete_json(text_acc):
                        raise

    else:
        url = _openai_endpoint(cfg.base_url)
        headers = {
            "Authorization": f"Bearer {eff_key}",
            "content-type": "application/json",
        }
        payload = _build_openai_payload(
            cfg=cfg,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            eff_max_tokens=eff_max_tokens,
            eff_temp=eff_temp,
            stream=True,
            images=images,
            include_template_kwargs=True,
        )
        async with _make_http_client(cfg.base_url, timeout_sec, fast_connect=fast_connect) as client:
            async with client.stream("POST", url, headers=headers, json=payload) as resp:
                if resp.status_code >= 400:
                    err_body = (await resp.aread()).decode("utf-8", errors="replace")
                    if "chat_template_kwargs" in payload and resp.status_code in (400, 422):
                        retry_payload = _build_openai_payload(
                            cfg=cfg,
                            system_prompt=system_prompt,
                            user_prompt=user_prompt,
                            eff_max_tokens=eff_max_tokens,
                            eff_temp=eff_temp,
                            stream=True,
                            images=images,
                            include_template_kwargs=False,
                        )
                        async with client.stream("POST", url, headers=headers, json=retry_payload) as r_resp:
                            if r_resp.status_code >= 400:
                                r_err = (await r_resp.aread()).decode("utf-8", errors="replace")
                                raise LLMGatewayError(f"云端服务暂时繁忙 ({r_resp.status_code})，请稍后重试。")
                            async for line in r_resp.aiter_lines():
                                if not line or not line.startswith("data:"):
                                    continue
                                data_str = line[5:].strip()
                                if data_str == "[DONE]":
                                    break
                                try:
                                    evt = json.loads(data_str)
                                except json.JSONDecodeError:
                                    continue
                                choices = evt.get("choices") or []
                                if not choices:
                                    continue
                                delta = choices[0].get("delta") or {}
                                if delta.get("content"):
                                    c = str(delta["content"])
                                    text_acc.append(c)
                                    yield {"type": "text", "delta": c}
                            yield {"type": "done", "thinking": "".join(thinking_acc), "text": "".join(text_acc)}
                            return
                    raise LLMGatewayError(f"云端服务暂时繁忙 ({resp.status_code})，请稍后重试。")

                try:
                    async for line in resp.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        data_str = line[5:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            evt = json.loads(data_str)
                        except json.JSONDecodeError:
                            continue
                        choices = evt.get("choices") or []
                        if not choices:
                            continue
                        delta = choices[0].get("delta") or {}
                        rc = delta.get("reasoning_content")
                        if rc:
                            thinking_acc.append(str(rc))
                            yield {"type": "thinking", "delta": str(rc)}
                        content = delta.get("content")
                        if content:
                            text_acc.append(str(content))
                            yield {"type": "text", "delta": str(content)}
                except (httpx.RemoteProtocolError, httpx.ReadError, httpx.StreamError):
                    if not _has_complete_json(text_acc):
                        raise

    yield {
        "type": "done",
        "thinking": "".join(thinking_acc),
        "text": "".join(text_acc),
    }


async def _stream_llm_unlimited(
    *,
    system_prompt: str,
    user_prompt: str,
    config: RuntimeLLMConfig | None = None,
    max_tokens: int | None = None,
    temperature: float | None = None,
    timeout_sec: float = 180.0,
    role_hint: str = "general",
    images: list[str] | None = None,
) -> AsyncGenerator[dict[str, str], None]:
    """Stream LLM output with optional Dual-Model OmniEdu tutor routing & graceful fallback."""
    base_cfg = config or runtime_llm_config
    cfg = base_cfg.resolve_for_role(role_hint) if config is None else base_cfg
    if not cfg.effective_api_key():
        raise LLMGatewayError("云端推理网关尚未就绪，请联系管理员检查服务端环境变量密钥配置。")

    eff_max_tokens = max_tokens or cfg.max_tokens
    eff_temp = cfg.temperature if temperature is None else temperature

    yielded_any = False
    try:
        async for evt in _stream_llm_once(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            cfg=cfg,
            eff_max_tokens=eff_max_tokens,
            eff_temp=eff_temp,
            timeout_sec=timeout_sec,
            images=images,
            fast_connect=(cfg is not base_cfg),
        ):
            if evt.get("type") in ("text", "thinking") and evt.get("delta"):
                yielded_any = True
            yield evt
    except (LLMGatewayError, httpx.HTTPError) as exc:
        # If Dual-Model tutor endpoint is unreachable or returns an upstream error before streaming partial text, fall back to primary base_cfg!
        if cfg is not base_cfg and not yielded_any and base_cfg.effective_api_key():
            async for evt in _stream_llm_once(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                cfg=base_cfg,
                eff_max_tokens=max_tokens or base_cfg.max_tokens,
                eff_temp=base_cfg.temperature if temperature is None else temperature,
                timeout_sec=timeout_sec,
                images=images,
            ):
                yield evt
            return
        if not isinstance(
            exc,
            (
                httpx.RemoteProtocolError,
                httpx.ReadTimeout,
                httpx.ReadError,
                httpx.StreamError,
                httpx.ConnectError,
                httpx.ConnectTimeout,
            ),
        ):
            raise
        fallback_model = "deepseek-chat" if (cfg.protocol == "anthropic" and "deepseek" in cfg.model) else cfg.model
        fallback_cfg = RuntimeLLMConfig(
            protocol=cfg.protocol,
            base_url=cfg.base_url,
            api_key=cfg.api_key,
            model=fallback_model,
            temperature=eff_temp,
            max_tokens=min(eff_max_tokens, 8192),
            disable_thinking=cfg.disable_thinking,
        )
        last_err: Exception | None = None
        text, thinking = "", ""
        for attempt in range(2):
            try:
                text, thinking = await _call_llm_unlimited(
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    config=fallback_cfg,
                    max_tokens=fallback_cfg.max_tokens,
                    temperature=eff_temp,
                    timeout_sec=timeout_sec,
                    images=images,
                )
                last_err = None
                break
            except (httpx.HTTPError, LLMGatewayError) as retry_exc:
                last_err = retry_exc
                if attempt == 0:
                    await asyncio.sleep(1.0)
        if last_err is not None:
            raise LLMGatewayError(f"流式传输与稳健恢复均中断：{last_err}") from last_err
        if text:
            yield {"type": "text", "delta": text}
        yield {"type": "done", "thinking": thinking, "text": text}


async def _call_llm_unlimited(
    *,
    system_prompt: str,
    user_prompt: str,
    config: RuntimeLLMConfig | None = None,
    max_tokens: int | None = None,
    temperature: float | None = None,
    timeout_sec: float = 180.0,
    role_hint: str = "general",
    images: list[str] | None = None,
) -> tuple[str, str]:
    """Call LLM non-streamingly and return (text, thinking)."""
    base_cfg = config or runtime_llm_config
    cfg = base_cfg.resolve_for_role(role_hint) if config is None else base_cfg
    eff_key = cfg.effective_api_key()
    if not eff_key:
        raise LLMGatewayError("云端推理网关尚未就绪，请联系管理员检查服务端环境变量密钥配置。")

    eff_max_tokens = max_tokens or cfg.max_tokens
    eff_temp = cfg.temperature if temperature is None else temperature

    if cfg.protocol == "anthropic":
        url = _anthropic_endpoint(cfg.base_url)
        headers = {
            "x-api-key": eff_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        payload = {
            "model": cfg.model,
            "max_tokens": eff_max_tokens,
            "temperature": eff_temp,
            "system": system_prompt,
            "messages": [{"role": "user", "content": _build_anthropic_user_content(user_prompt, images)}],
        }
        try:
            async with _make_http_client(cfg.base_url, timeout_sec, fast_connect=(cfg is not base_cfg)) as client:
                resp = await client.post(url, headers=headers, json=payload)
                if resp.status_code >= 400 and images and resp.status_code in (400, 415, 422):
                    payload["messages"] = [{"role": "user", "content": user_prompt}]
                    resp = await client.post(url, headers=headers, json=payload)
                if resp.status_code >= 400:
                    raise LLMGatewayError(f"云端服务暂时繁忙 ({resp.status_code})，请稍后重试。")
                data = resp.json()
        except (LLMGatewayError, httpx.HTTPError) as anth_exc:
            if cfg is not base_cfg and base_cfg.effective_api_key():
                return await _call_llm_unlimited(
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    config=base_cfg,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    timeout_sec=timeout_sec,
                    images=images,
                )
            if isinstance(anth_exc, LLMGatewayError):
                raise
            raise LLMGatewayError("暂时无法连接云端教学服务，请稍后重试。") from anth_exc

        thinking_parts: list[str] = []
        text_parts: list[str] = []
        for block in data.get("content", []):
            btype = block.get("type")
            if btype == "thinking":
                thinking_parts.append(str(block.get("thinking", "")))
            elif btype == "text":
                text_parts.append(str(block.get("text", "")))
        return "".join(text_parts), "".join(thinking_parts)

    url = _openai_endpoint(cfg.base_url)
    headers = {
        "Authorization": f"Bearer {eff_key}",
        "content-type": "application/json",
    }
    payload = _build_openai_payload(
        cfg=cfg,
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        eff_max_tokens=eff_max_tokens,
        eff_temp=eff_temp,
        stream=False,
        images=images,
        include_template_kwargs=True,
    )
    try:
        async with _make_http_client(cfg.base_url, timeout_sec, fast_connect=(cfg is not base_cfg)) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code in (400, 422) and "chat_template_kwargs" in payload:
                retry_payload = _build_openai_payload(
                    cfg=cfg,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    eff_max_tokens=eff_max_tokens,
                    eff_temp=eff_temp,
                    stream=False,
                    images=images,
                    include_template_kwargs=False,
                )
                resp = await client.post(url, headers=headers, json=retry_payload)
            if resp.status_code >= 400:
                raise LLMGatewayError(f"云端服务暂时繁忙 ({resp.status_code})，请稍后重试。")
            data = resp.json()
    except (LLMGatewayError, httpx.HTTPError) as conn_exc:
        if cfg is not base_cfg and base_cfg.effective_api_key():
            return await _call_llm_unlimited(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                config=base_cfg,
                max_tokens=max_tokens,
                temperature=temperature,
                timeout_sec=timeout_sec,
                images=images,
            )
        if isinstance(conn_exc, LLMGatewayError):
            raise
        raise LLMGatewayError("暂时无法连接云端教学服务，请稍后重试。") from conn_exc

    msg = (data.get("choices") or [{}])[0].get("message", {})
    return str(msg.get("content") or ""), str(msg.get("reasoning_content") or "")


async def call_llm_json(
    *,
    system_prompt: str,
    user_prompt: str,
    config: RuntimeLLMConfig | None = None,
    max_tokens: int | None = None,
    temperature: float | None = None,
    role_hint: str = "general",
    images: list[str] | None = None,
) -> tuple[Any, str]:
    """Call LLM and parse JSON with one automatic repair retry on format errors."""
    text, thinking = await call_llm(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        config=config,
        max_tokens=max_tokens,
        temperature=temperature,
        role_hint=role_hint,
        images=images,
    )
    try:
        return extract_json_payload(text), thinking
    except ValueError as first_err:
        repair_text, _ = await call_llm(
            system_prompt="你是严格的JSON格式修复器。只输出合法且完整的JSON，不要输出任何解释或多余字符。",
            user_prompt=f"以下内容应当是一个合法JSON，但解析报错（{first_err}）。请修复并输出纯JSON：\n\n{text[:10000]}",
            config=config,
            max_tokens=max_tokens or 12000,
            temperature=0.0,
            role_hint=role_hint,
        )
        return extract_json_payload(repair_text), thinking

_gate_lock = threading.Lock()
_active_calls = 0

def llm_concurrency_limit():
    try:
        return max(1, int(os.getenv("EDUFORGE_LLM_MAX_CONCURRENCY", "12")))
    except ValueError:
        return 12

@asynccontextmanager
async def llm_slot():
    global _active_calls
    acquired = False
    try:
        while not acquired:
            with _gate_lock:
                if _active_calls < llm_concurrency_limit():
                    _active_calls += 1
                    acquired = True
            if not acquired:
                await asyncio.sleep(.01)
        yield
    finally:
        if acquired:
            with _gate_lock:
                _active_calls -= 1

@asynccontextmanager
async def _deadline(seconds):
    """Timeout scope compatible with Python 3.10, without changing stream tasks."""
    task = asyncio.current_task()
    fired = False
    baseline = task.cancelling() if hasattr(task, "cancelling") else 0
    def expire():
        nonlocal fired
        fired = True
        task.cancel()
    timer = asyncio.get_running_loop().call_later(max(0, seconds), expire)
    try:
        yield
    except asyncio.CancelledError:
        if fired:
            remaining = task.uncancel() if hasattr(task, "uncancel") else baseline
            if remaining <= baseline:
                raise TimeoutError("LLM deadline exceeded") from None
        raise
    finally:
        timer.cancel()


async def call_llm(**kwargs):
    try:
        async with _deadline(kwargs.get("timeout_sec", 180.0)):
            async with llm_slot():
                return await _call_llm_unlimited(**kwargs)
    except TimeoutError as exc:
        raise LLMGatewayError("教学服务等待或推理超时，请稍后重试。") from exc


async def stream_llm(**kwargs):
    try:
        async with _deadline(kwargs.get("timeout_sec", 180.0)):
            async with llm_slot():
                stream = _stream_llm_unlimited(**kwargs)
                try:
                    async for event in stream:
                        yield event
                finally:
                    await stream.aclose()
    except TimeoutError as exc:
        raise LLMGatewayError("教学服务等待或推理超时，请稍后重试。") from exc
