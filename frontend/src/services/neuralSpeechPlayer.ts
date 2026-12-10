import { useSyncExternalStore } from 'react';
import { isStaticDemoMode, resolveApiUrl } from './api';
import { latexToSpokenZh } from '../utils/speechMath';

export type LecturerVoiceId = 'xiaoran' | 'yunze' | 'yunzheng' | 'zhixia';

export interface LecturerPersona {
  id: LecturerVoiceId;
  label: string;
  shortLabel: string;
  gender: '女声' | '男声';
  scene: string;
  sampleText: string;
  localPitch: number;
}

export const LECTURER_PERSONAS: readonly LecturerPersona[] = [
  {
    id: 'xiaoran',
    label: '晓然 · 温润精讲',
    shortLabel: '晓然',
    gender: '女声',
    scene: '亲切细腻，适合概念拆解与启发答疑',
    sampleText: '各位同学好，我们先把题目里的隐藏边界条件圈出来，一步一步看清它的变化规律。',
    localPitch: 1.04,
  },
  {
    id: 'yunze',
    label: '云泽 · 沉稳推导',
    shortLabel: '云泽',
    gender: '男声',
    scene: '清晰醇厚，适合定理推导与板书讲授',
    sampleText: '注意看黑板上的导函数符号变化：在驻点左侧大于零、右侧小于零，曲线在此处取得极大值。',
    localPitch: 0.92,
  },
  {
    id: 'yunzheng',
    label: '云峥 · 课堂试讲',
    shortLabel: '云峥',
    gender: '男声',
    scene: '富有感染力，适合课堂导入与微格试讲',
    sampleText: '同学们请思考一个问题：为什么切线在这一瞬间完全水平，却没有阻断函数继续向上攀升？',
    localPitch: 0.96,
  },
  {
    id: 'zhixia',
    label: '知夏 · 轻快串讲',
    shortLabel: '知夏',
    gender: '女声',
    scene: '明快利落，适合考前速查与重点复盘',
    sampleText: '记住这四步口诀：一标定义域，二求导分解，三定临界点，四列表核验单调区间。',
    localPitch: 1.08,
  },
] as const;

export const SPEECH_RATE_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0.85, label: '0.85x' },
  { value: 1.0, label: '1.0x' },
  { value: 1.15, label: '1.15x' },
  { value: 1.3, label: '1.3x' },
] as const;

const VOICE_STORAGE_KEY = 'eduforge_lecturer_voice';
const RATE_STORAGE_KEY = 'eduforge_speech_rate';

export function normalizeVoiceId(raw?: string | null): LecturerVoiceId {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'yunze' || s === 'zh_male_steady' || s.includes('yunxi')) return 'yunze';
  if (s === 'yunzheng' || s === 'zh_male_fast' || s.includes('yunjian')) return 'yunzheng';
  if (s === 'zhixia' || s === 'zh_female_warm' || s.includes('xiaoyi')) return 'zhixia';
  return 'xiaoran';
}

function readSavedVoice(): LecturerVoiceId {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return normalizeVoiceId(window.localStorage.getItem(VOICE_STORAGE_KEY));
    }
  } catch {
    /* ignore */
  }
  return 'xiaoran';
}

function readSavedRate(): number {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const n = Number(window.localStorage.getItem(RATE_STORAGE_KEY));
      if (Number.isFinite(n) && n >= 0.65 && n <= 1.6) return n;
    }
  } catch {
    /* ignore */
  }
  return 1.0;
}

export function splitSpokenClauses(rawSpoken: string): string[] {
  const clean = (rawSpoken || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const primary = clean
    .split(/(?<=[。！？；!?;\n])\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (let i = 0; i < primary.length; i += 1) {
    const seg = primary[i];
    const maxLen = chunks.length === 0 ? 44 : 96;
    if (seg.length <= maxLen) {
      if (chunks.length > 0 && seg.length < 10 && chunks[chunks.length - 1].length + seg.length <= maxLen) {
        chunks[chunks.length - 1] = `${chunks[chunks.length - 1]}${seg}`;
      } else {
        chunks.push(seg);
      }
      continue;
    }
    const subParts = seg.split(/(?<=[，、：,:])\s*/).filter(Boolean);
    let acc = '';
    for (const sp of subParts) {
      const cap = chunks.length === 0 ? 42 : 92;
      if (!acc) {
        acc = sp;
      } else if (acc.length + sp.length <= cap) {
        acc += sp;
      } else {
        chunks.push(acc);
        acc = sp;
      }
    }
    if (acc) chunks.push(acc);
  }
  return chunks.length > 0 ? chunks : [clean];
}

export interface NeuralSpeechState {
  activeKey: string | null;
  title: string;
  status: 'idle' | 'loading' | 'playing' | 'paused';
  mode: 'neural' | 'local';
  voiceId: LecturerVoiceId;
  rate: number;
  clauses: string[];
  clauseIndex: number;
  currentClause: string;
  fullSpokenText: string;
  downloading: boolean;
  canDownload: boolean;
}

export interface SpeakOptions {
  key: string;
  text: string;
  title?: string;
  voiceOverride?: string;
  rateOverride?: number;
  onDone?: () => void;
}

class NeuralSpeechController {
  private state: NeuralSpeechState = {
    activeKey: null,
    title: '',
    status: 'idle',
    mode: isStaticDemoMode() ? 'local' : 'neural',
    voiceId: readSavedVoice(),
    rate: readSavedRate(),
    clauses: [],
    clauseIndex: 0,
    currentClause: '',
    fullSpokenText: '',
    downloading: false,
    canDownload: !isStaticDemoMode(),
  };

  private listeners = new Set<() => void>();
  private token = 0;
  private currentAudio: HTMLAudioElement | null = null;
  private safetyTimer: number | null = null;
  private firstFrameTimer: number | null = null;
  private prefetchControllers = new Map<string, AbortController>();
  private blobCache = new Map<string, string>();
  private blobPromises = new Map<string, Promise<string | null>>();
  private onDoneCallback: (() => void) | undefined;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): NeuralSpeechState => this.state;

  private emit(patch: Partial<NeuralSpeechState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private clearActiveMedia() {
    if (this.safetyTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    if (this.firstFrameTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.firstFrameTimer);
      this.firstFrameTimer = null;
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
        this.currentAudio.onplaying = null;
        this.currentAudio.pause();
        this.currentAudio.removeAttribute('src');
      } catch {
        /* ignore */
      }
      this.currentAudio = null;
    }
    for (const ctrl of this.prefetchControllers.values()) {
      ctrl.abort();
    }
    this.prefetchControllers.clear();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
  }

  private cacheKey(voiceId: LecturerVoiceId, clause: string): string {
    return `${voiceId}|${clause}`;
  }

  private buildStreamUrl(voiceId: LecturerVoiceId, clause: string): string {
    const params = new URLSearchParams({
      text: clause,
      voice: voiceId,
      rate: '1.0',
    });
    return resolveApiUrl(`/api/tts/stream?${params.toString()}`);
  }

  private rememberBlobUrl(key: string, url: string) {
    if (this.blobCache.has(key)) return;
    if (this.blobCache.size >= 48) {
      const oldestKey = this.blobCache.keys().next().value;
      if (oldestKey) {
        const oldUrl = this.blobCache.get(oldestKey);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        this.blobCache.delete(oldestKey);
      }
    }
    this.blobCache.set(key, url);
  }

  private prefetchClause(voiceId: LecturerVoiceId, clause: string): Promise<string | null> {
    if (isStaticDemoMode() || !clause) return Promise.resolve(null);
    const key = this.cacheKey(voiceId, clause);
    const hit = this.blobCache.get(key);
    if (hit) return Promise.resolve(hit);
    const inflight = this.blobPromises.get(key);
    if (inflight) return inflight;

    const ctrl = new AbortController();
    this.prefetchControllers.set(key, ctrl);
    const promise = fetch(this.buildStreamUrl(voiceId, clause), { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) return null;
        const blob = await res.blob();
        if (blob.size < 256) return null;
        const url = URL.createObjectURL(blob);
        this.rememberBlobUrl(key, url);
        return url;
      })
      .catch(() => null)
      .finally(() => {
        this.prefetchControllers.delete(key);
        this.blobPromises.delete(key);
      });

    this.blobPromises.set(key, promise);
    return promise;
  }

  stop = () => {
    this.token += 1;
    this.onDoneCallback = undefined;
    this.clearActiveMedia();
    if (this.state.status !== 'idle' || this.state.activeKey !== null) {
      this.emit({
        activeKey: null,
        title: '',
        status: 'idle',
        clauses: [],
        clauseIndex: 0,
        currentClause: '',
        fullSpokenText: '',
      });
    }
  };

  stopIfKeyPrefix = (prefix: string) => {
    if (this.state.activeKey && this.state.activeKey.startsWith(prefix)) {
      this.stop();
    }
  };

  toggle = (opts: SpeakOptions) => {
    if (
      this.state.activeKey === opts.key &&
      (this.state.status === 'playing' || this.state.status === 'loading' || this.state.status === 'paused')
    ) {
      this.stop();
      return;
    }
    this.speak(opts);
  };

  togglePause = () => {
    if (this.state.status === 'playing') {
      if (this.currentAudio) {
        this.currentAudio.pause();
        this.emit({ status: 'paused' });
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
        window.speechSynthesis.pause();
        this.emit({ status: 'paused' });
      }
    } else if (this.state.status === 'paused') {
      if (this.currentAudio) {
        void this.currentAudio.play().catch(() => {});
        this.emit({ status: 'playing' });
      } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.resume();
        this.emit({ status: 'playing' });
      }
    }
  };

  setVoice = (voiceRaw: string) => {
    const nextVoice = normalizeVoiceId(voiceRaw);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(VOICE_STORAGE_KEY, nextVoice);
      }
    } catch {
      /* ignore */
    }
    const wasActive =
      this.state.activeKey &&
      (this.state.status === 'playing' || this.state.status === 'loading' || this.state.status === 'paused');
    if (!wasActive) {
      this.emit({ voiceId: nextVoice });
      return;
    }
    const resumeIdx = this.state.clauseIndex;
    const clauses = this.state.clauses;
    this.token += 1;
    const myToken = this.token;
    this.clearActiveMedia();
    this.emit({
      voiceId: nextVoice,
      status: isStaticDemoMode() ? 'playing' : 'loading',
      mode: isStaticDemoMode() ? 'local' : 'neural',
    });
    this.playClauseAt(myToken, clauses, resumeIdx, nextVoice, this.state.rate, isStaticDemoMode());
  };

  setRate = (nextRate: number) => {
    const clamped = Math.max(0.65, Math.min(1.6, Number(nextRate) || 1.0));
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(RATE_STORAGE_KEY, String(clamped));
      }
    } catch {
      /* ignore */
    }
    this.emit({ rate: clamped });
    if (this.currentAudio) {
      this.currentAudio.playbackRate = clamped;
    } else if (this.state.mode === 'local' && this.state.status === 'playing' && this.state.activeKey) {
      const resumeIdx = this.state.clauseIndex;
      const clauses = this.state.clauses;
      this.token += 1;
      const myToken = this.token;
      this.clearActiveMedia();
      this.playClauseAt(myToken, clauses, resumeIdx, this.state.voiceId, clamped, true);
    }
  };

  speak = (opts: SpeakOptions) => {
    this.token += 1;
    const myToken = this.token;
    this.clearActiveMedia();

    const voiceId = opts.voiceOverride ? normalizeVoiceId(opts.voiceOverride) : this.state.voiceId;
    const rate = opts.rateOverride !== undefined ? Math.max(0.65, Math.min(1.6, opts.rateOverride)) : this.state.rate;
    const spoken = latexToSpokenZh(opts.text) || String(opts.text || '').trim();
    if (!spoken) {
      this.emit({
        activeKey: null,
        title: '',
        status: 'idle',
        clauses: [],
        clauseIndex: 0,
        currentClause: '',
        fullSpokenText: '',
      });
      opts.onDone?.();
      return;
    }

    const clauses = splitSpokenClauses(spoken);
    this.onDoneCallback = opts.onDone;
    const forceLocal = isStaticDemoMode();

    this.emit({
      activeKey: opts.key,
      title: opts.title || '课堂拟人领读',
      status: forceLocal ? 'playing' : 'loading',
      mode: forceLocal ? 'local' : 'neural',
      voiceId,
      rate,
      clauses,
      clauseIndex: 0,
      currentClause: clauses[0] || spoken,
      fullSpokenText: spoken,
      canDownload: !forceLocal,
    });

    this.playClauseAt(myToken, clauses, 0, voiceId, rate, forceLocal);
  };

  auditionVoice = (voiceRaw: string) => {
    const vid = normalizeVoiceId(voiceRaw);
    const persona = LECTURER_PERSONAS.find((p) => p.id === vid) || LECTURER_PERSONAS[0];
    this.setVoice(vid);
    this.speak({
      key: `audition:${vid}`,
      title: `音色试听 · ${persona.shortLabel}`,
      text: persona.sampleText,
      voiceOverride: vid,
    });
  };

  downloadCurrentMp3 = async (customFilename?: string): Promise<boolean> => {
    if (isStaticDemoMode() || !this.state.fullSpokenText || this.state.downloading) return false;
    this.emit({ downloading: true });
    try {
      const safeTitle = (customFilename || this.state.title || '课堂讲师领读').replace(/[\\/:*?"<>|]/g, '_');
      const resp = await fetch(resolveApiUrl('/api/tts/synthesize'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: this.state.fullSpokenText,
          voice: this.state.voiceId,
          rate: this.state.rate,
          download: true,
          filename: `${safeTitle}.mp3`,
        }),
      });
      if (!resp.ok) return false;
      const blob = await resp.blob();
      if (typeof document !== 'undefined') {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeTitle}.mp3`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      return true;
    } catch {
      return false;
    } finally {
      this.emit({ downloading: false });
    }
  };

  private finishPlayback(myToken: number) {
    if (this.token !== myToken) return;
    const cb = this.onDoneCallback;
    this.onDoneCallback = undefined;
    this.clearActiveMedia();
    this.emit({
      activeKey: null,
      title: '',
      status: 'idle',
      clauses: [],
      clauseIndex: 0,
      currentClause: '',
      fullSpokenText: '',
    });
    cb?.();
  }

  private playClauseAt(
    myToken: number,
    clauses: string[],
    idx: number,
    voiceId: LecturerVoiceId,
    rate: number,
    useLocalFallback: boolean
  ) {
    if (this.token !== myToken) return;
    if (idx >= clauses.length) {
      this.finishPlayback(myToken);
      return;
    }

    const clause = clauses[idx];
    this.emit({
      clauseIndex: idx,
      currentClause: clause,
      mode: useLocalFallback ? 'local' : 'neural',
    });

    if (!useLocalFallback) {
      // Prefetch next 2 clauses in parallel so inter-sentence transitions are instantaneous
      if (idx + 1 < clauses.length) void this.prefetchClause(voiceId, clauses[idx + 1]);
      if (idx + 2 < clauses.length) void this.prefetchClause(voiceId, clauses[idx + 2]);

      const key = this.cacheKey(voiceId, clause);
      const cachedBlobUrl = this.blobCache.get(key);
      const inflightPromise = this.blobPromises.get(key);

      const startAudioWithSrc = (srcUrl: string) => {
        if (this.token !== myToken) return;
        const audio = new Audio(srcUrl);
        audio.preload = 'auto';
        audio.playbackRate = this.state.rate || rate;
        this.currentAudio = audio;

        let started = false;
        if (typeof window !== 'undefined') {
          this.firstFrameTimer = window.setTimeout(() => {
            if (this.token !== myToken || started) return;
            // Server stream took too long; seamlessly switch to local voice from current clause
            this.clearActiveMedia();
            this.playClauseAt(myToken, clauses, idx, voiceId, this.state.rate || rate, true);
          }, 5200);
        }

        const armDurationSafety = () => {
          if (this.token !== myToken || typeof window === 'undefined') return;
          if (this.safetyTimer !== null) window.clearTimeout(this.safetyTimer);
          const effRate = Math.max(0.5, audio.playbackRate || rate);
          const durMs =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? Math.round((audio.duration * 1000) / effRate) + 1800
              : Math.min(45000, Math.max(4500, Math.round((clause.length * 220) / effRate)));
          this.safetyTimer = window.setTimeout(() => {
            if (this.token !== myToken) return;
            this.playClauseAt(myToken, clauses, idx + 1, voiceId, this.state.rate || rate, false);
          }, durMs);
        };

        audio.onplaying = () => {
          if (this.token !== myToken) return;
          started = true;
          if (this.firstFrameTimer !== null && typeof window !== 'undefined') {
            window.clearTimeout(this.firstFrameTimer);
            this.firstFrameTimer = null;
          }
          this.emit({ status: 'playing', mode: 'neural' });
          armDurationSafety();
        };

        audio.onloadedmetadata = () => {
          if (started) armDurationSafety();
        };

        audio.onended = () => {
          if (this.token !== myToken) return;
          if (this.safetyTimer !== null && typeof window !== 'undefined') {
            window.clearTimeout(this.safetyTimer);
            this.safetyTimer = null;
          }
          this.currentAudio = null;
          this.playClauseAt(myToken, clauses, idx + 1, voiceId, this.state.rate || rate, false);
        };

        audio.onerror = () => {
          if (this.token !== myToken) return;
          this.clearActiveMedia();
          if (!started) {
            this.playClauseAt(myToken, clauses, idx, voiceId, this.state.rate || rate, true);
          } else {
            this.playClauseAt(myToken, clauses, idx + 1, voiceId, this.state.rate || rate, false);
          }
        };

        void audio.play().catch(() => {
          if (this.token !== myToken) return;
          this.clearActiveMedia();
          this.playClauseAt(myToken, clauses, idx, voiceId, this.state.rate || rate, true);
        });
      };

      if (cachedBlobUrl) {
        startAudioWithSrc(cachedBlobUrl);
      } else if (inflightPromise) {
        void inflightPromise.then((blobUrl) => {
          if (this.token !== myToken) return;
          startAudioWithSrc(blobUrl || this.buildStreamUrl(voiceId, clause));
        });
      } else {
        // Stream first clause directly over chunked HTTP for lowest first-byte latency
        startAudioWithSrc(this.buildStreamUrl(voiceId, clause));
      }
      return;
    }

    // Local browser speechSynthesis fallback (instant, works offline & on GitHub Pages)
    this.emit({ status: 'playing', mode: 'local' });
    const effRate = Math.max(0.65, Math.min(1.6, this.state.rate || rate));
    const safeMs = Math.min(18000, Math.max(2200, Math.round((clause.length * 145) / effRate)));

    if (typeof window !== 'undefined') {
      if (this.safetyTimer !== null) window.clearTimeout(this.safetyTimer);
      this.safetyTimer = window.setTimeout(() => {
        if (this.token !== myToken) return;
        this.playClauseAt(myToken, clauses, idx + 1, voiceId, this.state.rate || rate, true);
      }, safeMs);
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    try {
      const utter = new SpeechSynthesisUtterance(clause);
      utter.lang = 'zh-CN';
      utter.rate = effRate;
      const persona = LECTURER_PERSONAS.find((p) => p.id === voiceId) || LECTURER_PERSONAS[0];
      utter.pitch = persona.localPitch;

      const voices = window.speechSynthesis.getVoices?.() || [];
      const zhVoices = voices.filter((v) => /^zh/i.test(v.lang));
      if (zhVoices.length > 0) {
        const wantMale = persona.gender === '男声';
        const matched =
          zhVoices.find((v) =>
            wantMale
              ? /yunxi|yunjian|kangkang|male/i.test(v.name)
              : /xiaoxiao|xiaoyi|huihui|yaoyao|female/i.test(v.name)
          ) || zhVoices[0];
        if (matched) utter.voice = matched;
      }

      let confirmed = false;
      utter.onstart = () => {
        if (this.token !== myToken) return;
        confirmed = true;
        if (this.safetyTimer !== null) window.clearTimeout(this.safetyTimer);
        this.safetyTimer = window.setTimeout(() => {
          if (this.token !== myToken) return;
          this.playClauseAt(myToken, clauses, idx + 1, voiceId, this.state.rate || rate, true);
        }, Math.min(28000, safeMs + 3500));
      };
      utter.onend = () => {
        if (this.token !== myToken || !confirmed) return;
        if (this.safetyTimer !== null) {
          window.clearTimeout(this.safetyTimer);
          this.safetyTimer = null;
        }
        this.playClauseAt(myToken, clauses, idx + 1, voiceId, this.state.rate || rate, true);
      };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      /* safetyTimer advances cleanly */
    }
  }
}

export const neuralSpeech = new NeuralSpeechController();

export function useNeuralSpeech(): NeuralSpeechState {
  return useSyncExternalStore(neuralSpeech.subscribe, neuralSpeech.getSnapshot, neuralSpeech.getSnapshot);
}
