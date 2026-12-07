import React, { useCallback, useEffect, useRef, useState } from 'react';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function smoothScrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

let activeModalLocks = 0;
let savedBodyOverflow = '';

function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (activeModalLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeModalLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeModalLocks = Math.max(0, activeModalLocks - 1);
    if (activeModalLocks === 0 && typeof document !== 'undefined') {
      document.body.style.overflow = savedBodyOverflow;
    }
  };
}

/**
 * Symmetric two-phase presence hook for Modals, Drawers, and Popovers.
 * Ensures elements animate smoothly BOTH on entrance and on dismissal.
 */
export function useAnimatedPresence(
  open: boolean,
  exitDurationMs = 170,
  lockScroll = true
): { mounted: boolean; phase: 'enter' | 'leave' } {
  const [mounted, setMounted] = useState(open);
  const [phase, setPhase] = useState<'enter' | 'leave'>(open ? 'enter' : 'leave');
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef<boolean>(open);

  useEffect(() => {
    const restoreFocusSafely = () => {
      if (!lockScroll || typeof document === 'undefined') return;
      const saved = triggerRef.current;
      triggerRef.current = null;
      if (!saved || !document.contains(saved)) return;
      const active = document.activeElement as HTMLElement | null;
      const shouldRestore =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        Boolean(active.closest('.modal-backdrop, .drawer-backdrop'));
      if (shouldRestore) {
        try {
          saved.focus({ preventScroll: true });
        } catch {
          /* ignore focus failure */
        }
      }
    };

    if (open) {
      if (!wasOpenRef.current && lockScroll && typeof document !== 'undefined') {
        const cur = document.activeElement;
        if (cur instanceof HTMLElement && cur !== document.body && cur !== document.documentElement) {
          triggerRef.current = cur;
        }
      }
      wasOpenRef.current = true;
      setMounted(true);
      if (prefersReducedMotion()) {
        setPhase('enter');
        return;
      }
      // Double rAF guarantees initial CSS frame commits before transitioning to 'enter'
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setPhase('enter');
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    const closingFromOpen = wasOpenRef.current;
    wasOpenRef.current = false;
    setPhase('leave');
    if (prefersReducedMotion()) {
      setMounted(false);
      if (closingFromOpen) restoreFocusSafely();
      return;
    }
    const timer = window.setTimeout(() => {
      setMounted(false);
      if (closingFromOpen) restoreFocusSafely();
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, exitDurationMs, lockScroll]);

  useEffect(() => {
    if (!mounted || !lockScroll) return;
    return lockBodyScroll();
  }, [mounted, lockScroll]);

  return { mounted, phase };
}

/**
 * Smooth exponential-ease-out numeric counter for credits, scores, and counts.
 * Respects prefers-reduced-motion and avoids layout jitter when paired with tabular-nums.
 */
export function useAnimatedNumber(target: number, durationMs = 360): { value: number; pulsing: boolean } {
  const safeTarget = Number.isFinite(target) ? target : 0;
  const [display, setDisplay] = useState<number>(safeTarget);
  const [pulsing, setPulsing] = useState(false);
  const prevTargetRef = useRef<number>(safeTarget);
  const currentValRef = useRef<number>(safeTarget);

  useEffect(() => {
    const from = currentValRef.current;
    const to = safeTarget;
    if (from === to) return;

    const changed = prevTargetRef.current !== to;
    prevTargetRef.current = to;

    if (prefersReducedMotion()) {
      currentValRef.current = to;
      setDisplay(to);
      return;
    }

    if (changed) {
      setPulsing(true);
    }

    const startTime = performance.now();
    let rafId = 0;
    const isInt = Number.isInteger(to) && Number.isInteger(from);

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Apple-style exponential ease-out
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const nextRaw = from + (to - from) * eased;
      const nextVal = isInt ? Math.round(nextRaw) : Math.round(nextRaw * 10) / 10;
      currentValRef.current = nextVal;
      setDisplay(nextVal);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentValRef.current = to;
        setDisplay(to);
      }
    };

    rafId = window.requestAnimationFrame(step);
    const pulseTimer = window.setTimeout(() => setPulsing(false), 260);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(pulseTimer);
    };
  }, [safeTarget, durationMs]);

  return { value: display, pulsing };
}

/**
 * Scrubs any residual backend/cached technical stack names from user-facing labels.
 */
export function cleanUserFacingText(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .replace(/OmniEdu-Pro|OmniEdu|Omni-Edu/gi, '智能导学')
    .replace(/DeepSeek/gi, '深度备课')
    .replace(/×\s*SymPy\s*已核验|SymPy\s*符号验算|SymPy\s*算式验算|SymPy/gi, '推导与计算')
    .replace(/KaTeX|LaTeX/gi, '数学公式')
    .replace(/Draw\.io/gi, '思维导图')
    .replace(/ErrorRadar/gi, '草稿诊断')
    .replace(/MathFish\s*课标锚定|MathFish/gi, '前后知识串联')
    .replace(/Stage-6\s*|ReAct\s*|DAG\s*|SSE\s*/gi, '')
    .replace(/双核驱动|双核/g, '协同')
    .replace(/微指令协议/g, '互动规则')
    .replace(/PII\s*脱敏|PII/gi, '隐私脱敏')
    .replace(/智能体推理与动态观测|思维链/g, '执行思路')
    .replace(/并行工具链/g, '配套资料')
    .replace(/大模型深度推理/g, '深度解析')
    .replace(/（parallel_group=\d+）|\(parallel_group=\d+\)/gi, '')
    .replace(/算力积分/g, '学习积分')
    .replace(/算力加油包/g, '积分加油包')
    .replace(/算力/g, '学习')
    .trim();
}

export function isAbortError(err: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

export type ThemePreference = 'light' | 'dark' | 'system';
const THEME_STORAGE_KEY = 'eduforge_theme_pref_v1';

export function getSavedThemePreference(): ThemePreference {
  if (typeof window === 'undefined' || !window.localStorage) return 'light';
  const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  return 'light';
}

let systemThemeListenerBound = false;

function bindSystemThemeListener(): void {
  if (systemThemeListenerBound || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  const onSysChange = () => {
    if (getSavedThemePreference() === 'system') {
      applyThemePreference('system');
    }
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onSysChange);
  }
  systemThemeListenerBound = true;
}

export function applyThemePreference(pref: ThemePreference): 'light' | 'dark' {
  bindSystemThemeListener();
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  }
  const sysDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved: 'light' | 'dark' = pref === 'system' ? (sysDark ? 'dark' : 'light') : pref;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const prev = root.dataset.theme;
    if (prev && prev !== resolved) {
      root.dataset.themeSwitching = '1';
      root.dataset.theme = resolved;
      void root.offsetHeight;
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            delete root.dataset.themeSwitching;
          });
        });
      } else {
        delete root.dataset.themeSwitching;
      }
    } else {
      root.dataset.theme = resolved;
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent('eduforge:theme-change', {
        detail: { pref, resolved },
      })
    );
  }
  return resolved;
}

/**
 * Auto-dismisses transient positive toast/notice messages after `delayMs` so stale banners never linger.
 */
export function useAutoDismiss(
  message: string | boolean | null | undefined,
  onClear: () => void,
  delayMs = 3800,
  triggerKey?: number | string
): void {
  const clearRef = useRef(onClear);
  clearRef.current = onClear;
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => {
      clearRef.current();
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [message, delayMs, triggerKey]);
}

/**
 * Persists unsent input drafts in sessionStorage so route switches or F5 reloads never lose user work.
 */
export function usePersistedDraft(
  storageKey: string,
  defaultValue = ''
): [string, React.Dispatch<React.SetStateAction<string>>, () => void] {
  const [value, setValue] = useState<string>(() => {
    if (typeof window === 'undefined') return defaultValue;
    try {
      const saved = window.sessionStorage?.getItem(storageKey);
      return saved !== null ? saved : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (value === defaultValue || !value) {
        window.sessionStorage?.removeItem(storageKey);
      } else {
        window.sessionStorage?.setItem(storageKey, value);
      }
    } catch {
      /* ignore quota / sandbox errors */
    }
  }, [storageKey, value, defaultValue]);

  const clearDraft = useCallback(() => {
    setValue('');
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage?.removeItem(storageKey);
      } catch {
        /* ignore */
      }
    }
  }, [storageKey]);

  return [value, setValue, clearDraft];
}

function readCurrentDomTheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined') {
    const dt = document.documentElement.dataset.theme;
    if (dt === 'dark' || dt === 'light') return dt;
  }
  const pref = getSavedThemePreference();
  if (pref === 'dark' || pref === 'light') return pref;
  const sysDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return sysDark ? 'dark' : 'light';
}

/**
 * Tracks the active resolved theme ('light' | 'dark') across TopBar, Settings, and system media changes.
 */
export function useResolvedTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(readCurrentDomTheme);

  useEffect(() => {
    const sync = () => setTheme(readCurrentDomTheme());
    sync();
    window.addEventListener('eduforge:theme-change', sync);
    let obs: MutationObserver | null = null;
    if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
      obs = new MutationObserver(sync);
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    return () => {
      window.removeEventListener('eduforge:theme-change', sync);
      obs?.disconnect();
    };
  }, []);

  return theme;
}
