import { assetUrl } from '../utils/assets';

let demoRuntimePromise: Promise<typeof import('./demoRuntime')> | null = null;

function loadDemoRuntime(): Promise<typeof import('./demoRuntime')> {
  if (!demoRuntimePromise) {
    demoRuntimePromise = import('./demoRuntime');
  }
  return demoRuntimePromise;
}

export const API_BASE_STORAGE_KEY = 'eduforge_api_base';
let runtimeDiscoveredApiBase = '';

function normalizeApiBase(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\/+$/, '');
}

async function probeApiHealth(base: string, timeoutMs = 3500): Promise<boolean> {
  const clean = normalizeApiBase(base);
  if (!/^https?:\/\//i.test(clean)) return false;
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(`${clean}/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: ctrl.signal,
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function readQueryApiParam(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const searchParam = new URLSearchParams(window.location.search).get('api');
    if (searchParam !== null) return searchParam.trim();
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hashParam = new URLSearchParams(hash.slice(qIdx + 1)).get('api');
      if (hashParam !== null) return hashParam.trim();
    }
  } catch {
    /* ignore malformed URL params */
  }
  return null;
}

export async function initRuntimeApiBase(): Promise<string> {
  if (typeof window === 'undefined') return '';
  const env = (import.meta as { env?: Record<string, unknown> }).env || {};

  // 1. Explicit URL parameter override (?api=https://... or ?api=demo)
  const queryApi = readQueryApiParam();
  if (queryApi !== null) {
    if (!queryApi || queryApi === 'demo' || queryApi === 'off' || queryApi === 'static') {
      setApiBase('');
      runtimeDiscoveredApiBase = '';
      return '';
    }
    const clean = normalizeApiBase(queryApi);
    if (await probeApiHealth(clean, 4500)) {
      setApiBase(clean);
      runtimeDiscoveredApiBase = clean;
      return clean;
    }
  }

  // 2. Local dev server or same-origin backend ports use built-in proxy directly
  if (env.DEV || ['8008', '8000'].includes(window.location.port)) {
    return '';
  }

  // 3. Validate any saved localStorage endpoint (auto-clear if stale)
  const saved = normalizeApiBase(
    window.localStorage ? window.localStorage.getItem(API_BASE_STORAGE_KEY) || '' : ''
  );
  if (saved) {
    if (await probeApiHealth(saved, 3500)) {
      runtimeDiscoveredApiBase = saved;
      return saved;
    }
    setApiBase('');
  }

  // 4. Static GitHub Pages runtime discovery via ./runtime-config.json with automatic demo fallback
  const envBase = normalizeApiBase(String(env.VITE_API_BASE || ''));
  if (envBase) {
    if (await probeApiHealth(envBase, 3500)) {
      runtimeDiscoveredApiBase = envBase;
      return envBase;
    }
    return '';
  }

  try {
    const cfgUrl = `${assetUrl('/runtime-config.json')}?t=${Date.now()}`;
    const ctrl = new AbortController();
    const timer = globalThis.setTimeout(() => ctrl.abort(), 3000);
    try {
      const resp = await fetch(cfgUrl, { cache: 'no-store', signal: ctrl.signal });
      if (!resp.ok) return '';
      const data = (await resp.json()) as { apiBase?: string };
      const candidate = normalizeApiBase(data?.apiBase || '');
      if (candidate && (await probeApiHealth(candidate, 3500))) {
        runtimeDiscoveredApiBase = candidate;
        return candidate;
      }
    } finally {
      globalThis.clearTimeout(timer);
    }
  } catch {
    /* unreachable or absent runtime-config.json -> seamlessly remain in static demo mode */
  }
  return '';
}

export function getApiBase(): string {
  try {
    const saved =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(API_BASE_STORAGE_KEY)
        : '';
    const envBase = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE || '';
    return normalizeApiBase(saved || envBase || runtimeDiscoveredApiBase || '');
  } catch {
    return runtimeDiscoveredApiBase;
  }
}

export function setApiBase(nextBase: string): string {
  const clean = String(nextBase || '')
    .trim()
    .replace(/\/+$/, '');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (clean) {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      }
    }
  } catch {
    /* ignore storage unavailable */
  }
  return clean;
}

export function isStaticDemoMode(): boolean {
  if (getApiBase()) return false;
  const env = (import.meta as { env?: Record<string, unknown> }).env || {};
  if (env.DEV) return false;
  if (typeof window !== 'undefined' && ['8008', '8000'].includes(window.location.port)) {
    return false;
  }
  return true;
}

export function resolveApiUrl(url: string): string {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  const base = getApiBase();
  if (!base) return url;
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

export function handleSafeDownload(
  e: { preventDefault: () => void },
  url?: string | null,
  fallbackFilename?: string
): void {
  if (!url) return;
  if (isStaticDemoMode()) {
    e.preventDefault();
    void loadDemoRuntime().then((m) => m.downloadStaticDemoFile(url, fallbackFilename));
  }
}

export async function triggerArtifactDownload(
  url?: string | null,
  fallbackFilename?: string
): Promise<void> {
  if (!url) return;
  if (isStaticDemoMode()) {
    const m = await loadDemoRuntime();
    await m.downloadStaticDemoFile(url, fallbackFilename);
    return;
  }
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = resolveApiUrl(url);
  if (fallbackFilename) a.download = fallbackFilename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  if (isStaticDemoMode()) {
    const m = await loadDemoRuntime();
    return m.demoApiJson<T>(url, options);
  }
  const resp = await fetch(resolveApiUrl(url), {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const err = await resp.json();
      detail = err.detail || err.message || detail;
    } catch {
      detail = (await resp.text()) || detail;
    }
    throw new Error(detail);
  }
  return (await resp.json()) as T;
}

export interface StreamCallbacks<TResult> {
  onStage?: (stage: string, message: string) => void;
  onThinking?: (delta: string) => void;
  onText?: (delta: string) => void;
  onResult: (data: TResult) => void;
  onError?: (message: string) => void;
}

export async function postSseStream<TResult>(
  url: string,
  body: unknown,
  callbacks: StreamCallbacks<TResult>,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('已停止当前任务', 'AbortError');
  }
  if (isStaticDemoMode()) {
    const m = await loadDemoRuntime();
    await m.demoSseStream(
      url,
      (body && typeof body === 'object' ? body : {}) as Record<string, unknown>,
      {
        onStage: callbacks.onStage,
        onThinking: callbacks.onThinking,
        onText: callbacks.onText,
        onResult: (data) => {
          if (signal?.aborted) {
            throw new DOMException('已停止当前任务', 'AbortError');
          }
          callbacks.onResult(data as TResult);
        },
        onError: callbacks.onError,
      },
      signal
    );
    return;
  }

  const resp = await fetch(resolveApiUrl(url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const errTxt = await resp.text();
    throw new Error(errTxt || `网络连接异常，请稍后重试 (${resp.status})`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent = 'message';

  const dispatch = (evt: string, rawData: string) => {
    if (!rawData) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }
    if (evt === 'stage') {
      callbacks.onStage?.(String(parsed.stage || ''), String(parsed.message || ''));
    } else if (evt === 'thinking') {
      callbacks.onThinking?.(String(parsed.delta || ''));
    } else if (evt === 'text') {
      callbacks.onText?.(String(parsed.delta || ''));
    } else if (evt === 'result') {
      callbacks.onResult(parsed as unknown as TResult);
    } else if (evt === 'error') {
      callbacks.onError?.(String(parsed.message || '未知流式错误'));
    }
  };

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('已停止当前任务', 'AbortError');
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const rawData = line.slice(5).trim();
          dispatch(currentEvent, rawData);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function uploadSourceFile(file: File): Promise<{
  source_id: string;
  filename: string;
  converter: string;
  char_count: number;
  chunk_count?: number;
  quality_note?: string;
  chapters_preview?: string[];
  markdown_preview: string;
  markdown_full: string;
}> {
  if (isStaticDemoMode()) {
    const m = await loadDemoRuntime();
    return m.demoUploadFile(file);
  }
  const form = new FormData();
  form.append('file', file);
  const resp = await fetch(resolveApiUrl('/api/sources/upload'), { method: 'POST', body: form });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ detail: resp.statusText }));
    throw new Error(err.detail || '文件上传解析失败');
  }
  return await resp.json();
}

export async function postEventStream(
  url: string,
  body: unknown,
  onEvent: (event: string, data: Record<string, unknown>) => void,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('已停止当前任务', 'AbortError');
  }
  if (isStaticDemoMode()) {
    const m = await loadDemoRuntime();
    await m.demoEventStream(
      url,
      (body && typeof body === 'object' ? body : {}) as Record<string, unknown>,
      (evt, data) => {
        if (signal?.aborted) {
          throw new DOMException('已停止当前任务', 'AbortError');
        }
        onEvent(evt, data);
      },
      signal
    );
    return;
  }
  const resp = await fetch(resolveApiUrl(url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!resp.ok || !resp.body) {
    const errTxt = await resp.text();
    throw new Error(errTxt || `请求失败 (${resp.status})`);
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent = 'message';
  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('已停止当前任务', 'AbortError');
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const raw = line.slice(5).trim();
          if (!raw) continue;
          try {
            onEvent(currentEvent, JSON.parse(raw) as Record<string, unknown>);
          } catch {
            /* ignore malformed event chunk */
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
