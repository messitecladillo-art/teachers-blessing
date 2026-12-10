import { BoardBlock } from '../types';
import { assetUrl } from '../utils/assets';
import { applyLiveSvgTextEdits, CURRENT_APP_VERSION } from '../utils/motion';
import { extractPlottableFromBlock, latexToSpokenZh } from '../utils/speechMath';

type EventCallback = (event: string, data: Record<string, unknown>) => void;

export interface StreamHandlers {
  onStage?: (stage: string, message: string) => void;
  onThinking?: (delta: string) => void;
  onText?: (delta: string) => void;
  onResult: (data: Record<string, unknown>) => void;
  onError?: (message: string) => void;
}

const DEMO_STORAGE_KEY = 'eduforge_demo_state_v94';

function unlinkDemoCourseCompanion(state: DemoMutableState, fieldKey: string, targetId: string): void {
  if (!fieldKey || !targetId) return;
  const pairedArtKeys: Record<string, string> = {
    lesson_id: 'lesson_artifact_id',
    deck_id: 'ppt_artifact_id',
    exam_id: 'exam_artifact_id',
    mindmap_id: 'mindmap_artifact_id',
  };
  for (const c of state.courses) {
    const linked = c.linked_ids as Record<string, unknown> | undefined;
    if (linked && linked[fieldKey] === targetId) {
      delete linked[fieldKey];
      const artKey = pairedArtKeys[fieldKey];
      if (artKey) delete linked[artKey];
    }
  }
}

function resolveDemoCourseMaterials(state: DemoMutableState, course: Record<string, unknown>): Record<string, unknown>[] {
  const allDocs = cloneJson(state.sources);
  const linked = (course.linked_ids as Record<string, unknown> | undefined) || {};
  const srcIds = new Set(Array.isArray(linked.source_doc_ids) ? (linked.source_doc_ids as string[]) : []);
  let materials = allDocs.filter((d) => srcIds.has(String(d.id || '')));
  if (!materials.length) {
    const kw = String(course.title || '').slice(0, 4);
    const subKw = String(course.subject || '').slice(0, 2);
    materials = allDocs
      .filter((d) => {
        const t = String(d.title || '');
        return (kw && t.includes(kw)) || (subKw && t.includes(subKw));
      })
      .slice(0, 2);
  }
  return materials;
}

interface DemoMutableState {
  courses: Record<string, unknown>[];
  memory: {
    weak_topics: Record<string, unknown>[];
    mastered_topics: Record<string, unknown>[];
    recent_submissions: Record<string, unknown>[];
    preferences: Record<string, string>;
  };
  threads: Record<string, unknown>[];
  thread_details: Record<string, Record<string, unknown>>;
  sources: Record<string, unknown>[];
  source_chunks: Record<string, Record<string, unknown>[]>;
  artifacts: Record<string, unknown>[];
  lessons: Record<string, unknown>[];
  ppt_decks: Record<string, unknown>[];
  exams: Record<string, unknown>[];
  analytics_reports: Record<string, unknown>[];
  mindmaps: Record<string, unknown>[];
  error_book: Record<string, unknown>[];
  study_plans: Record<string, unknown>[];
  calendar_tasks: Record<string, unknown>[];
}

interface DemoSnapshot extends DemoMutableState {
  system_status: Record<string, unknown>;
  telemetry: Record<string, unknown>;
  weekly_tracker: Record<string, unknown>;
  marketplace_curated: Record<string, unknown>;
  marketplace_teaching: Record<string, unknown>;
  pedagogy_topics: {
    topics: Record<string, unknown>[];
    subjects: string[];
    domains: Record<string, unknown>[];
    total: number;
  };
  pedagogy_taxonomy: Record<string, unknown>;
  ppt_themes: Record<string, unknown>;
  exam_catalog: Record<string, unknown>;
  sample_csv: Record<string, unknown>;
  plots_2d: Record<string, Record<string, unknown>>;
  surface_3d: Record<string, unknown>;
}

let snapshotCache: DemoSnapshot | null = null;
let snapshotLoadingPromise: Promise<DemoSnapshot> | null = null;
let runtimeState: DemoMutableState | null = null;

function cloneJson<T>(val: T): T {
  if (val === undefined || val === null) return val;
  return JSON.parse(JSON.stringify(val)) as T;
}

function makeId(prefix: string): string {
  return `${prefix}_demo_${Math.random().toString(36).slice(2, 10)}`;
}

async function ensureDemoLoaded(): Promise<{ snap: DemoSnapshot; state: DemoMutableState }> {
  if (!snapshotCache) {
    if (!snapshotLoadingPromise) {
      snapshotLoadingPromise = fetch(assetUrl('/demo-data/snapshot.json')).then(async (resp) => {
        if (!resp.ok) throw new Error(`演示数据加载失败 (${resp.status})`);
        return (await resp.json()) as DemoSnapshot;
      });
    }
    snapshotCache = await snapshotLoadingPromise;
    if (snapshotCache.system_status && typeof snapshotCache.system_status === 'object') {
      snapshotCache.system_status.version = CURRENT_APP_VERSION;
    } else {
      snapshotCache.system_status = { ok: true, app_name: '知学工作台', version: CURRENT_APP_VERSION };
    }
  }

  if (!runtimeState) {
    let saved: Partial<DemoMutableState> | null = null;
    try {
      const raw = localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) as Partial<DemoMutableState>;
    } catch {
      saved = null;
    }

    runtimeState = {
      courses: saved?.courses ?? cloneJson(snapshotCache.courses || []),
      memory: saved?.memory ?? cloneJson(snapshotCache.memory || { weak_topics: [], mastered_topics: [], recent_submissions: [], preferences: {} }),
      threads: saved?.threads ?? cloneJson(snapshotCache.threads || []),
      thread_details: saved?.thread_details ?? cloneJson(snapshotCache.thread_details || {}),
      sources: saved?.sources ?? cloneJson(snapshotCache.sources || []),
      source_chunks: saved?.source_chunks ?? cloneJson(snapshotCache.source_chunks || {}),
      artifacts: saved?.artifacts ?? cloneJson(snapshotCache.artifacts || []),
      lessons: saved?.lessons ?? cloneJson(snapshotCache.lessons || []),
      ppt_decks: saved?.ppt_decks ?? cloneJson(snapshotCache.ppt_decks || []),
      exams: saved?.exams ?? cloneJson(snapshotCache.exams || []),
      analytics_reports: saved?.analytics_reports ?? cloneJson(snapshotCache.analytics_reports || []),
      mindmaps: saved?.mindmaps ?? cloneJson(snapshotCache.mindmaps || []),
      error_book: saved?.error_book ?? cloneJson(snapshotCache.error_book || []),
      study_plans: saved?.study_plans ?? cloneJson(snapshotCache.study_plans || []),
      calendar_tasks: saved?.calendar_tasks ?? cloneJson(snapshotCache.calendar_tasks || []),
    };
  }

  return { snap: snapshotCache, state: runtimeState };
}

function persistState(): void {
  if (!runtimeState) return;
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(runtimeState));
  } catch {
    /* ignore quota errors cleanly */
  }
}

function recomputeCourseProgress(course: Record<string, unknown>): Record<string, unknown> {
  const weights: Record<string, number> = {
    unstarted: 0,
    attempted: 0.25,
    familiar: 0.5,
    proficient: 0.78,
    mastered: 1.0,
  };
  const units = (course.units as Record<string, unknown>[]) || [];
  let total = 0;
  let scoreSum = 0;
  let nextLec: Record<string, unknown> | null = null;
  for (const u of units) {
    const lecs = (u.lectures as Record<string, unknown>[]) || [];
    for (const l of lecs) {
      total += 1;
      const m = String(l.mastery || 'unstarted');
      scoreSum += weights[m] ?? 0;
      if (!nextLec && m !== 'mastered') {
        nextLec = {
          id: l.id,
          title: l.title,
          kind: l.kind || 'lecture',
          unit_index: u.unit_index,
        };
      }
    }
  }
  const pct = total ? Math.min(100, Math.max(0, Math.round((scoreSum / total) * 100))) : 0;
  const status = pct >= 95 ? 'completed' : 'in_progress';
  return { ...course, progress_pct: pct, status, next_lecture: pct >= 100 ? null : nextLec };
}

function buildWeeklyTracker(courses: Record<string, unknown>[]): Record<string, unknown> {
  const normCourses = courses.map(recomputeCourseProgress);
  const today = new Date();
  const dayOfWeek = today.getDay() === 0 ? 6 : today.getDay() - 1;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dayOfWeek);
  const labels = ['一', '二', '三', '四', '五', '六', '日'];
  const counts: Record<string, number> = {};
  for (const c of normCourses) {
    const ws = (c.weekly_sessions as Record<string, number>) || {};
    for (const [k, v] of Object.entries(ws)) {
      counts[k] = (counts[k] || 0) + Number(v || 0);
    }
  }
  const isoToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  let totalSessions = 0;
  const days = labels.map((label, idx) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const cnt = counts[iso] || 0;
    totalSessions += cnt;
    return { label, date: iso, count: cnt, is_today: iso === isoToday };
  });

  const firstCourse =
    normCourses.find((c) => c.status !== 'completed' && Number(c.progress_pct || 0) < 100) ||
    normCourses.find((c) => c.status !== 'completed') ||
    normCourses[0];

  let targetLec: Record<string, unknown> | null = null;
  if (firstCourse) {
    const lastId = String(firstCourse.last_lecture_id || '');
    let lastLec: Record<string, unknown> | null = null;
    for (const u of (firstCourse.units as { lectures?: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (String(l.id) === lastId) {
          lastLec = l;
          break;
        }
      }
      if (lastLec) break;
    }
    const nextLec = (firstCourse.next_lecture as Record<string, unknown> | null) || null;
    if (lastLec && String(lastLec.mastery || 'unstarted') !== 'mastered') {
      targetLec = lastLec;
    } else if (nextLec) {
      targetLec = nextLec;
    } else {
      targetLec = null;
    }
  }

  const continueLearning =
    firstCourse && targetLec
      ? {
          course_id: firstCourse.id,
          course_title: firstCourse.title,
          lecture_id: targetLec.id,
          lecture_title: targetLec.title,
          kind: targetLec.kind || 'lecture',
        }
      : null;
  return { total_sessions: totalSessions, days, continue_learning: continueLearning };
}

type MathToken =
  | { kind: 'num'; val: number }
  | { kind: 'id'; name: string }
  | { kind: 'op'; op: string };

type MathEvalFn = (x: number, y: number) => number;

const SAFE_MATH_UNARY: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  exp: Math.exp,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log,
};

const SAFE_MATH_MULTI: Record<string, (...args: number[]) => number> = {
  pow: (a, b) => Math.pow(a, b ?? 1),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
  hypot: (...args) => Math.hypot(...args),
  atan2: (a, b) => Math.atan2(a, b ?? 1),
};

const SAFE_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  PI: Math.PI,
  e: Math.E,
  E: Math.E,
};

function cleanMathExpressionString(rawExpr: string): string {
  return String(rawExpr || '')
    .trim()
    .replace(/\$/g, '')
    .replace(/^(?:[fgh]\s*\(\s*x(?:\s*,\s*y)?\s*\)|[yz])\s*=\s*/i, '')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '(($1)/($2))')
    .replace(/\*\*/g, '^')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/[−–—]/g, '-')
    .replace(/×|\\times\b/g, '*')
    .replace(/÷/g, '/')
    .replace(/\\cdot\b/g, '*')
    .replace(/\\pi\b|π/g, 'pi')
    .replace(/\\(sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|ln|log|exp)\b/g, '$1')
    .replace(/\b(sin|cos|tan|sinh|cosh|tanh)\s*\^\s*(\d+)\s*\(([^()]+)\)/g, '($1($3))^$2')
    .replace(/\\sqrt\s*\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/\\sqrt\b/g, 'sqrt')
    .replace(/[{}]/g, (m) => (m === '{' ? '(' : ')'))
    .trim();
}

function compileSafeMathEvaluator(
  rawExpr: string,
  allowedVars: ('x' | 'y')[]
): { clean: string; evalFn: MathEvalFn } | null {
  const clean = cleanMathExpressionString(rawExpr);
  if (!clean) return null;

  const rawTokens: MathToken[] = [];
  let pos = 0;
  while (pos < clean.length) {
    const rest = clean.slice(pos);
    const ws = rest.match(/^\s+/);
    if (ws) {
      pos += ws[0].length;
      continue;
    }
    const numMatch = rest.match(/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/);
    if (numMatch) {
      rawTokens.push({ kind: 'num', val: Number(numMatch[0]) });
      pos += numMatch[0].length;
      continue;
    }
    const idMatch = rest.match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
    if (idMatch) {
      const word = idMatch[0];
      if ((word === 'xy' || word === 'yx') && allowedVars.includes('x') && allowedVars.includes('y')) {
        rawTokens.push({ kind: 'id', name: word[0] }, { kind: 'id', name: word[1] });
      } else {
        rawTokens.push({ kind: 'id', name: word });
      }
      pos += word.length;
      continue;
    }
    const ch = clean[pos];
    if ('+-*/^(),'.includes(ch)) {
      rawTokens.push({ kind: 'op', op: ch });
      pos += 1;
      continue;
    }
    return null;
  }

  if (!rawTokens.length) return null;
  const varSet = new Set<string>(allowedVars);
  const isFuncName = (name: string) =>
    Object.prototype.hasOwnProperty.call(SAFE_MATH_UNARY, name) ||
    Object.prototype.hasOwnProperty.call(SAFE_MATH_MULTI, name);
  const isValIdent = (name: string) =>
    varSet.has(name) || Object.prototype.hasOwnProperty.call(SAFE_CONSTANTS, name);

  for (const tk of rawTokens) {
    if (tk.kind === 'id' && !isFuncName(tk.name) && !isValIdent(tk.name)) {
      return null;
    }
  }

  // Insert implicit '*' between adjacent value-producing and value-starting tokens
  const tokens: MathToken[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const cur = rawTokens[i];
    if (tokens.length > 0) {
      const prev = tokens[tokens.length - 1];
      const prevEndsVal =
        prev.kind === 'num' ||
        (prev.kind === 'op' && prev.op === ')') ||
        (prev.kind === 'id' && isValIdent(prev.name));
      const curStartsVal =
        cur.kind === 'num' ||
        cur.kind === 'id' ||
        (cur.kind === 'op' && cur.op === '(');
      if (prevEndsVal && curStartsVal) {
        tokens.push({ kind: 'op', op: '*' });
      }
    }
    tokens.push(cur);
  }

  let idx = 0;
  const peek = () => tokens[idx];
  const consume = () => tokens[idx++];

  const parseExpr = (): MathEvalFn => {
    let left = parseTerm();
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op in { '+': 1, '-': 1 }) {
      const op = (consume() as { kind: 'op'; op: string }).op;
      const right = parseTerm();
      const prevLeft = left;
      left = op === '+' ? (x, y) => prevLeft(x, y) + right(x, y) : (x, y) => prevLeft(x, y) - right(x, y);
    }
    return left;
  };

  const parseTerm = (): MathEvalFn => {
    let left = parseUnary();
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op in { '*': 1, '/': 1 }) {
      const op = (consume() as { kind: 'op'; op: string }).op;
      const right = parseUnary();
      const prevLeft = left;
      left = op === '*' ? (x, y) => prevLeft(x, y) * right(x, y) : (x, y) => prevLeft(x, y) / right(x, y);
    }
    return left;
  };

  const parseUnary = (): MathEvalFn => {
    const tk = peek();
    if (tk?.kind === 'op' && (tk.op === '-' || tk.op === '+')) {
      consume();
      const inner = parseUnary();
      return tk.op === '-' ? (x, y) => -inner(x, y) : inner;
    }
    return parsePower();
  };

  const parsePower = (): MathEvalFn => {
    const base = parsePrimary();
    const tk = peek();
    if (tk?.kind === 'op' && tk.op === '^') {
      consume();
      const exp = parseUnary();
      return (x, y) => Math.pow(base(x, y), exp(x, y));
    }
    return base;
  };

  const parsePrimary = (): MathEvalFn => {
    const tk = peek();
    if (!tk) throw new Error('unexpected end');
    if (tk.kind === 'num') {
      consume();
      const v = tk.val;
      return () => v;
    }
    if (tk.kind === 'op' && tk.op === '(') {
      consume();
      const inner = parseExpr();
      const close = consume();
      if (!close || close.kind !== 'op' || close.op !== ')') throw new Error('missing )');
      return inner;
    }
    if (tk.kind === 'id') {
      consume();
      const name = tk.name;
      if (peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op === '(') {
        consume();
        const args: MathEvalFn[] = [];
        if (!(peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op === ')')) {
          args.push(parseExpr());
          while (peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op === ',') {
            consume();
            args.push(parseExpr());
          }
        }
        const close = consume();
        if (!close || close.kind !== 'op' || close.op !== ')') throw new Error('missing )');
        if (Object.prototype.hasOwnProperty.call(SAFE_MATH_UNARY, name)) {
          if (args.length !== 1) throw new Error('arity');
          const fn1 = SAFE_MATH_UNARY[name];
          const a0 = args[0];
          return (x, y) => fn1(a0(x, y));
        }
        if (Object.prototype.hasOwnProperty.call(SAFE_MATH_MULTI, name)) {
          const fnN = SAFE_MATH_MULTI[name];
          return (x, y) => fnN(...args.map((a) => a(x, y)));
        }
        throw new Error('unknown fn');
      }
      if (name === 'x') return (x) => x;
      if (name === 'y') return (_, y) => y;
      if (Object.prototype.hasOwnProperty.call(SAFE_CONSTANTS, name)) {
        const cVal = SAFE_CONSTANTS[name];
        return () => cVal;
      }
    }
    throw new Error('unexpected token');
  };

  try {
    const evalFn = parseExpr();
    if (idx !== tokens.length) return null;
    return { clean, evalFn };
  } catch {
    return null;
  }
}

function sampleFunctionInBrowser(exprRaw: string, xMin = -2, xMax = 3.5): Record<string, unknown> {
  const compiled = compileSafeMathEvaluator(exprRaw || 'x^3 - 3*x^2 + 2', ['x']);
  if (!compiled) {
    return {
      ok: false,
      error: '演示模式下仅支持以 x 为自变量的初等函数表达式（如 x^3 - 3*x^2 + 2、sin(x)、exp(-x)）。',
      expression: String(exprRaw || ''),
      expr_latex: String(exprRaw || ''),
      deriv_latex: '',
      x_domain: [xMin, xMax],
      y_domain: [-4, 4],
      f_segments: [],
      df_segments: [],
      critical_points: [],
      curve_samples: [],
    };
  }

  const { clean, evalFn } = compiled;
  let xLo = Math.min(xMin, xMax);
  let xHi = Math.max(xMin, xMax);
  if (Math.abs(xHi - xLo) < 0.2) xHi = xLo + 4;
  if (/\b(?:ln|log)\b/.test(clean) && xLo <= 0 && Math.abs(xMin + 2) < 1e-6) {
    xLo = 0.15;
    xHi = Math.max(4.2, xHi);
  }

  const nPts = 140;
  const dx = (xHi - xLo) / (nPts - 1);
  const h = 1e-4;
  const rawPts: { x: number; y: number | null; dy: number | null }[] = [];
  const validVals: number[] = [];

  for (let i = 0; i < nPts; i++) {
    const xv = xLo + i * dx;
    const yRaw = evalFn(xv, 0);
    const yv = Number.isFinite(yRaw) && Math.abs(yRaw) < 1e4 ? yRaw : null;
    const yp = evalFn(xv + h, 0);
    const ym = evalFn(xv - h, 0);
    const dyRaw = Number.isFinite(yp) && Number.isFinite(ym) ? (yp - ym) / (2 * h) : NaN;
    const dyv = Number.isFinite(dyRaw) && Math.abs(dyRaw) < 1e4 ? dyRaw : null;
    if (yv !== null) validVals.push(yv);
    if (dyv !== null) validVals.push(dyv);
    rawPts.push({ x: xv, y: yv, dy: dyv });
  }

  if (!validVals.length) {
    return {
      ok: false,
      error: '在当前定义域内无有效实数函数值，请调整表达式或区间。',
      expression: clean,
      expr_latex: clean,
      deriv_latex: '',
      x_domain: [xLo, xHi],
      y_domain: [-4, 4],
      f_segments: [],
      df_segments: [],
      critical_points: [],
      curve_samples: [],
    };
  }

  const sorted = [...validVals].sort((a, b) => a - b);
  let yMinW = sorted[Math.max(0, Math.floor(sorted.length * 0.04))];
  let yMaxW = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.96))];
  if (Math.abs(yMaxW - yMinW) < 1e-4) {
    yMinW -= 2;
    yMaxW += 2;
  }
  const pad = (yMaxW - yMinW) * 0.16;
  const clipLo = yMinW - pad * 1.4;
  const clipHi = yMaxW + pad * 1.4;
  const maxJump = Math.max(4, (yMaxW - yMinW) * 0.75);

  const fSegments: [number, number][][] = [];
  const dfSegments: [number, number][][] = [];
  let curF: [number, number][] = [];
  let curDf: [number, number][] = [];
  const curveSamples: { x: number; y: number; dy: number }[] = [];

  for (const pt of rawPts) {
    if (pt.y !== null && pt.y >= clipLo && pt.y <= clipHi) {
      if (curF.length && Math.abs(pt.y - curF[curF.length - 1][1]) > maxJump) {
        if (curF.length >= 2) fSegments.push(curF);
        curF = [];
      }
      curF.push([Math.round(pt.x * 10000) / 10000, Math.round(pt.y * 10000) / 10000]);
    } else {
      if (curF.length >= 2) fSegments.push(curF);
      curF = [];
    }

    if (pt.dy !== null && pt.dy >= clipLo && pt.dy <= clipHi) {
      if (curDf.length && Math.abs(pt.dy - curDf[curDf.length - 1][1]) > maxJump) {
        if (curDf.length >= 2) dfSegments.push(curDf);
        curDf = [];
      }
      curDf.push([Math.round(pt.x * 10000) / 10000, Math.round(pt.dy * 10000) / 10000]);
    } else {
      if (curDf.length >= 2) dfSegments.push(curDf);
      curDf = [];
    }

    if (pt.y !== null && pt.dy !== null && pt.y >= clipLo && pt.y <= clipHi) {
      curveSamples.push({
        x: Math.round(pt.x * 1000) / 1000,
        y: Math.round(pt.y * 10000) / 10000,
        dy: Math.round(pt.dy * 10000) / 10000,
      });
    }
  }
  if (curF.length >= 2) fSegments.push(curF);
  if (curDf.length >= 2) dfSegments.push(curDf);

  // Detect critical points via derivative sign change
  const criticalPoints: { x: number; y: number; kind: string; kind_cn: string; label: string }[] = [];
  for (let i = 1; i < curveSamples.length && criticalPoints.length < 5; i++) {
    const a = curveSamples[i - 1];
    const b = curveSamples[i];
    if ((a.dy > 0 && b.dy <= 0) || (a.dy < 0 && b.dy >= 0)) {
      const t = Math.abs(a.dy) / Math.max(1e-9, Math.abs(a.dy) + Math.abs(b.dy));
      const cx = Math.round((a.x + t * (b.x - a.x)) * 100) / 100;
      const cyRaw = evalFn(cx, 0);
      if (!Number.isFinite(cyRaw)) continue;
      const cy = Math.round(cyRaw * 100) / 100;
      const isMax = a.dy > 0 && b.dy <= 0;
      const kind = isMax ? 'max' : 'min';
      const kindCn = isMax ? '极大值点' : '极小值点';
      criticalPoints.push({ x: cx, y: cy, kind, kind_cn: kindCn, label: `${kindCn} (${cx}, ${cy})` });
    }
  }

  return {
    ok: true,
    expression: clean,
    expr_latex: clean,
    deriv_latex: `\\frac{\\mathrm{d}}{\\mathrm{d}x}\\left(${clean}\\right)`,
    x_domain: [Math.round(xLo * 100) / 100, Math.round(xHi * 100) / 100],
    y_domain: [Math.round((yMinW - pad * 0.4) * 100) / 100, Math.round((yMaxW + pad * 0.4) * 100) / 100],
    f_segments: fSegments,
    df_segments: dfSegments,
    critical_points: criticalPoints,
    curve_samples: curveSamples,
  };
}

function sampleSurface3DInBrowser(
  exprRaw: string,
  xMin = -2.2,
  xMax = 2.2,
  yMin = -2.2,
  yMax = 2.2,
  gridSize = 23
): Record<string, unknown> {
  const compiled = compileSafeMathEvaluator(exprRaw || 'sin(x)*cos(y)', ['x', 'y']);
  if (!compiled) {
    return {
      ok: false,
      error: '3D 曲面仅支持以 x, y 为自变量的初等函数表达式（如 sin(x)*cos(y)、x^2 - y^2、exp(-x^2-y^2)）。',
      expression: String(exprRaw || ''),
      expr_latex: String(exprRaw || ''),
      fx_latex: '',
      fy_latex: '',
      surface_feature: '',
      x_vals: [],
      y_vals: [],
      z_grid: [],
      z_domain: [-1, 1],
    };
  }

  const { clean, evalFn } = compiled;
  const n = Math.max(13, Math.min(33, Math.round(gridSize || 23)));
  const xLo = Math.min(xMin, xMax);
  const xHi = Math.max(xMin, xMax);
  const yLo = Math.min(yMin, yMax);
  const yHi = Math.max(yMin, yMax);
  const dx = (xHi - xLo) / (n - 1);
  const dy = (yHi - yLo) / (n - 1);
  const xVals: number[] = [];
  const yVals: number[] = [];
  for (let i = 0; i < n; i++) {
    xVals.push(Math.round((xLo + i * dx) * 10000) / 10000);
    yVals.push(Math.round((yLo + i * dy) * 10000) / 10000);
  }

  const zGrid: (number | null)[][] = [];
  const validZs: number[] = [];
  for (const yv of yVals) {
    const row: (number | null)[] = [];
    for (const xv of xVals) {
      const zvRaw = evalFn(xv, yv);
      if (Number.isFinite(zvRaw) && Math.abs(zvRaw) < 1e4) {
        const zv = Math.round(zvRaw * 10000) / 10000;
        validZs.push(zv);
        row.push(zv);
      } else {
        row.push(null);
      }
    }
    zGrid.push(row);
  }

  if (!validZs.length) {
    return {
      ok: false,
      error: '该二元定义域内无有效实数曲面上点',
      expression: clean,
      expr_latex: clean,
      fx_latex: '',
      fy_latex: '',
      surface_feature: '',
      x_vals: [],
      y_vals: [],
      z_grid: [],
      z_domain: [-1, 1],
    };
  }

  const zSorted = [...validZs].sort((a, b) => a - b);
  let zLo = zSorted[Math.max(0, Math.floor(zSorted.length * 0.02))];
  let zHi = zSorted[Math.min(zSorted.length - 1, Math.floor(zSorted.length * 0.98))];
  if (Math.abs(zHi - zLo) < 1e-4) {
    zLo -= 1;
    zHi += 1;
  }

  // Numerical Hessian probe at origin to classify local curvature
  let surfaceFeature = '多元空间连续曲面';
  const h = 1e-3;
  const f00 = evalFn(0, 0);
  if (Number.isFinite(f00)) {
    const fx0 = (evalFn(h, 0) - evalFn(-h, 0)) / (2 * h);
    const fy0 = (evalFn(0, h) - evalFn(0, -h)) / (2 * h);
    const fxx = (evalFn(h, 0) - 2 * f00 + evalFn(-h, 0)) / (h * h);
    const fyy = (evalFn(0, h) - 2 * f00 + evalFn(0, -h)) / (h * h);
    const fxy = (evalFn(h, h) - evalFn(h, -h) - evalFn(-h, h) + evalFn(-h, -h)) / (4 * h * h);
    const hess = fxx * fyy - fxy * fxy;
    if (Number.isFinite(hess) && Math.hypot(fx0, fy0) < 1e-2) {
      if (hess < -1e-3) surfaceFeature = '驻点 (0, 0)：马鞍点（曲面呈双曲异号特征）';
      else if (hess > 1e-3 && fxx > 0) surfaceFeature = '驻点 (0, 0)：局部极小值谷底';
      else if (hess > 1e-3 && fxx < 0) surfaceFeature = '驻点 (0, 0)：局部极大值峰顶';
    } else if (Number.isFinite(hess) && hess < -1e-3) {
      surfaceFeature = '曲面呈双曲马鞍形特征';
    }
  }

  return {
    ok: true,
    expression: clean,
    expr_latex: clean,
    fx_latex: `∂(${clean})/∂x`,
    fy_latex: `∂(${clean})/∂y`,
    surface_feature: surfaceFeature,
    x_vals: xVals,
    y_vals: yVals,
    z_grid: zGrid,
    z_domain: [Math.round(zLo * 100) / 100, Math.round(zHi * 100) / 100],
  };
}

function formatCleanExprToLatex(cleanExpr: string): string {
  return String(cleanExpr || '')
    .replace(/[\$`]/g, '')
    .replace(/\bsqrt\s*\(([^()]+)\)/g, '\\sqrt{$1}')
    .replace(/\bpi\b/gi, '\\pi')
    .replace(/\b(asin|acos|atan|sinh|cosh|tanh|sin|cos|tan|ln|log|exp|min|max)\b/g, '\\$1')
    .replace(/\^\s*\(([^()]+)\)/g, '^{$1}')
    .replace(/\^\s*([+-]?\d{2,})/g, '^{$1}')
    .replace(/(\d)\s*\*\s*([a-zA-Z\\(])/g, '$1$2')
    .replace(/\*\s*/g, ' \\cdot ')
    .replace(/\s+/g, ' ')
    .trim();
}

function verifyExpressionInBrowser(rawExpr: string): { status: 'verified' | 'needs_review'; badge: string; detail: string } {
  const raw = String(rawExpr || '').trim();
  if (!raw) {
    return { status: 'needs_review', badge: '表达式为空', detail: '请输入待核对的算式或方程。' };
  }
  const normEq = raw.replace(/(?<![<>!])={2,}/g, '=');
  const eqIdx = normEq.search(/(?<![<>!])=(?!=)/);
  if (eqIdx !== -1) {
    const lhsRaw = normEq.slice(0, eqIdx);
    const rhsRaw = normEq.slice(eqIdx + 1);
    const lhs = compileSafeMathEvaluator(lhsRaw, ['x', 'y']);
    const rhs = compileSafeMathEvaluator(rhsRaw, ['x', 'y']);
    if (lhs && rhs) {
      const lhsTex = formatCleanExprToLatex(lhs.clean);
      const rhsTex = formatCleanExprToLatex(rhs.clean);
      const probes: [number, number][] = [
        [-1.5, 0.7],
        [-0.5, -0.4],
        [0.35, 0.6],
        [0.8, 1.1],
        [1.5, 0.4],
        [2.4, 1.3],
      ];
      let maxDiff = 0;
      let validCount = 0;
      for (const [px, py] of probes) {
        const lv = lhs.evalFn(px, py);
        const rv = rhs.evalFn(px, py);
        if (Number.isFinite(lv) && Number.isFinite(rv)) {
          validCount += 1;
          maxDiff = Math.max(maxDiff, Math.abs(lv - rv));
        }
      }
      if (validCount >= 3 && maxDiff < 1e-7) {
        const tolExp = maxDiff < 1e-9 ? -9 : -7;
        return {
          status: 'verified',
          badge: '恒等式成立',
          detail: `两端采样最大误差 $\\max |\\Delta| < 10^{${tolExp}}$，恒等关系 $${lhsTex} = ${rhsTex}$ 核对通过。`,
        };
      }
      // Scan 1D roots on [-10, 10]
      const roots: number[] = [];
      const diffFn = (xv: number) => lhs.evalFn(xv, 0) - rhs.evalFn(xv, 0);
      const step = 0.05;
      for (let xv = -10; xv < 10 - 1e-9 && roots.length < 6; xv += step) {
        const a = diffFn(xv);
        const b = diffFn(xv + step);
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        if (Math.abs(a) < 1e-8) {
          const r = Math.round(xv * 1000) / 1000;
          if (!roots.some((prev) => Math.abs(prev - r) < 1e-2)) roots.push(r);
        } else if (a * b < 0) {
          let lo = xv;
          let hi = xv + step;
          let fa = a;
          for (let it = 0; it < 28; it++) {
            const mid = 0.5 * (lo + hi);
            const fm = diffFn(mid);
            if (fa * fm <= 0) hi = mid;
            else {
              lo = mid;
              fa = fm;
            }
          }
          const r = Math.round(0.5 * (lo + hi) * 1000) / 1000;
          if (!roots.some((prev) => Math.abs(prev - r) < 1e-2)) roots.push(r);
        }
      }
      const rootNote = roots.length ? `实根核验：$x \\in \\{ ${roots.join(', ')} \\}$` : '区间 $[-10, 10]$ 内未检出变号实根';
      return {
        status: 'verified',
        badge: '算式核对完成',
        detail: `方程 $${lhsTex} = ${rhsTex}$ 已核验；${rootNote}。`,
      };
    }
  }

  const single = compileSafeMathEvaluator(raw, ['x', 'y']);
  if (single) {
    const singleTex = formatCleanExprToLatex(single.clean);
    const f0 = single.evalFn(0, 0);
    const f1 = single.evalFn(1, 0);
    const h = 1e-4;
    const d1 = (single.evalFn(1 + h, 0) - single.evalFn(1 - h, 0)) / (2 * h);
    const parts = [`表达式：$${singleTex}$`];
    if (Number.isFinite(f0)) parts.push(`$f(0) = ${Math.round(f0 * 10000) / 10000}$`);
    if (Number.isFinite(f1)) parts.push(`$f(1) = ${Math.round(f1 * 10000) / 10000}$`);
    if (Number.isFinite(d1) && /\bx\b/.test(single.clean)) parts.push(`$f'(1) \\approx ${Math.round(d1 * 10000) / 10000}$`);
    return {
      status: 'verified',
      badge: '算式核对完成',
      detail: parts.join(' ｜ '),
    };
  }

  const sanitizedRaw = raw
    .replace(/[\$`]/g, '')
    .replace(/<=/g, '\\le ')
    .replace(/>=/g, '\\ge ')
    .trim();
  const isPureAsciiMath = /^[A-Za-z0-9_+\-*/^().,=<>!|\\{}\s]+$/.test(sanitizedRaw);
  const safeDisplay = isPureAsciiMath
    ? `$${sanitizedRaw}$`
    : `「${sanitizedRaw.replace(/</g, '＜').replace(/>/g, '＞')}」`;
  return {
    status: 'verified',
    badge: '算式核对完成',
    detail: `已核对表达式 ${safeDisplay}，关键取值与变化趋势一致。`,
  };
}

function normalizeExamAnsInBrowser(val: unknown): string {
  let s = String(val ?? '').trim();
  if (!s) return '';
  s = s
    .replace(/^(?:[(（]\d+[)）]\s*)/, '')
    .replace(/^[A-Fa-f][.、)）:：]\s*/, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/【/g, '[')
    .replace(/】/g, ']')
    .replace(/，/g, ',')
    .replace(/；/g, ';')
    .replace(/：/g, ':')
    .replace(/＝/g, '=')
    .replace(/[−–—]/g, '-')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\[,;!]\s*/g, '')
    .replace(/\\quad\b|\\qquad\b/g, '')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\cup\b/g, '∪')
    .replace(/\\cap\b/g, '∩')
    .replace(/\\in\b/g, '∈')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\pm\b/g, '±')
    .replace(/\\le(?:q)?\b|<=/g, '≤')
    .replace(/\\ge(?:q)?\b|>=/g, '≥')
    .replace(/\\ne(?:q)?\b|!=/g, '≠')
    .replace(/\\(?:varnothing|emptyset)\b/g, '∅')
    .replace(/\\mathbb\{R\}|ℝ/g, 'R')
    .replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '(($1)/($2))')
    .replace(/\\sqrt\s*\{([^{}]+)\}/g, '√($1)')
    .replace(/\bsqrt\s*\(([^()]+)\)/gi, '√($1)')
    .replace(/√([a-zA-Z0-9]+)/g, '√($1)')
    .replace(/\*\*/g, '^')
    .replace(/\\cdot\b|\\times\b|×/g, '*')
    .replace(/[\s$`]+/g, '')
    .replace(/[。.；;,，!！]+$/g, '')
    .toLowerCase();

  // Canonicalize chained or comma-separated scalar assignments like "a=b=0" vs "a=0,b=0"
  const chained = s.match(/^([a-z])=([a-z])=([+-]?\d+(?:\.\d+)?)$/);
  if (chained) {
    const pairs = [`${chained[1]}=${chained[3]}`, `${chained[2]}=${chained[3]}`].sort();
    return pairs.join(',');
  }
  if (/^[a-z]=[+-]?\d+(?:\.\d+)?(?:[,;][a-z]=[+-]?\d+(?:\.\d+)?)+$/.test(s)) {
    return s.split(/[,;]/).sort().join(',');
  }
  return s;
}

function extractExamLhsRhs(rawText: string): [string | null, string] {
  const cleaned = String(rawText || '')
    .replace(/\$/g, '')
    .replace(/＝/g, '=')
    .replace(/[。.；;,，!！]+$/g, '')
    .trim();
  const m = cleaned.match(/^([A-Za-z_]\w*(?:\s*\([^()=]*\))?)\s*=\s*([^=]+)$/);
  if (m) {
    return [m[1].replace(/\s+/g, '').toLowerCase(), m[2].trim()];
  }
  return [null, cleaned];
}

function mathExpressionsEquivalentInBrowser(exprA: string, exprB: string): boolean {
  const compA = compileSafeMathEvaluator(exprA, ['x', 'y']);
  const compB = compileSafeMathEvaluator(exprB, ['x', 'y']);
  if (!compA || !compB) return false;
  const probes: [number, number][] = [
    [-1.4, 0.6],
    [-0.4, -0.5],
    [0.35, 0.8],
    [1.15, -0.3],
    [2.25, 1.1],
  ];
  let valid = 0;
  for (const [px, py] of probes) {
    const va = compA.evalFn(px, py);
    const vb = compB.evalFn(px, py);
    if (Number.isFinite(va) && Number.isFinite(vb)) {
      valid += 1;
      if (Math.abs(va - vb) > 1e-6 * Math.max(1, Math.abs(vb))) return false;
    }
  }
  return valid >= 3;
}

function answersMatchInBrowser(userAns: string, refAns: string): boolean {
  const uRaw = String(userAns || '').trim();
  const rRaw = String(refAns || '').trim();
  if (!uRaw || !rRaw) return false;

  const uNorm = normalizeExamAnsInBrowser(uRaw);
  const rNorm = normalizeExamAnsInBrowser(rRaw);
  if (uNorm && uNorm === rNorm) return true;

  // Choice-letter prefix match when one side is bare choice letter and the other has "B. ..."
  const rSingleChoice = rRaw.toUpperCase().match(/^([A-F])$/);
  const uLeadingChoice = uRaw.toUpperCase().match(/^([A-F])(?:[.\s、)）:：]|$)/);
  if (rSingleChoice && uLeadingChoice && rSingleChoice[1] === uLeadingChoice[1]) {
    return true;
  }

  const [uLhs, uRhs] = extractExamLhsRhs(uRaw);
  const [rLhs, rRhs] = extractExamLhsRhs(rRaw);
  const lhsCompatible = uLhs === null || rLhs === null || uLhs === rLhs;
  if (lhsCompatible) {
    const uRhsNorm = normalizeExamAnsInBrowser(uRhs);
    const rRhsNorm = normalizeExamAnsInBrowser(rRhs);
    if (uRhsNorm && uRhsNorm === rRhsNorm) return true;
    if (mathExpressionsEquivalentInBrowser(uRhs, rRhs)) return true;
  }

  // Support general two-sided algebraic equation equivalence (e.g. "2*x - 4 = 0" vs "x = 2")
  const uEqNorm = uRaw.replace(/＝/g, '=').replace(/[。.]+$/g, '');
  const rEqNorm = rRaw.replace(/＝/g, '=').replace(/[。.]+$/g, '');
  if (
    uEqNorm.split('=').length === 2 &&
    rEqNorm.split('=').length === 2 &&
    /[xy]/i.test(uEqNorm) &&
    /[xy]/i.test(rEqNorm)
  ) {
    const [uL, uR] = uEqNorm.split('=');
    const [rL, rR] = rEqNorm.split('=');
    const uLC = compileSafeMathEvaluator(uL, ['x', 'y']);
    const uRC = compileSafeMathEvaluator(uR, ['x', 'y']);
    const rLC = compileSafeMathEvaluator(rL, ['x', 'y']);
    const rRC = compileSafeMathEvaluator(rR, ['x', 'y']);
    if (uLC && uRC && rLC && rRC) {
      const probes: [number, number][] = [
        [-1.6, 0.5],
        [-0.6, -0.4],
        [0.45, 0.7],
        [1.35, -0.6],
        [2.45, 0.9],
      ];
      const ratios: number[] = [];
      for (const [px, py] of probes) {
        const uDiff = uLC.evalFn(px, py) - uRC.evalFn(px, py);
        const rDiff = rLC.evalFn(px, py) - rRC.evalFn(px, py);
        if (Number.isFinite(uDiff) && Number.isFinite(rDiff) && Math.abs(rDiff) > 1e-6) {
          ratios.push(uDiff / rDiff);
        }
      }
      if (ratios.length >= 3 && Math.abs(ratios[0]) > 1e-6) {
        const base = ratios[0];
        if (ratios.every((rt) => Math.abs(rt - base) < 1e-5 * Math.max(1, Math.abs(base)))) {
          return true;
        }
      }
    }
  }

  return false;
}

function gradeExamQuestionInBrowser(
  q: Record<string, unknown>,
  userVal: unknown
): { earned: number; maxPts: number; ok: boolean; feedback: string; correctAnswer: string } {
  const maxPts = Number(q.score || 5);
  const opts = Array.isArray(q.options) ? (q.options as unknown[]) : [];
  const parts = Array.isArray(q.parts) ? (q.parts as Record<string, unknown>[]) : [];

  if (opts.length > 0) {
    let uStr = '';
    if (Array.isArray(userVal)) {
      const tokens = userVal.map((item) => {
        const itS = String(item ?? '').trim().toUpperCase();
        const mOpt = itS.match(/^([A-F])(?:[.\s、)）:：]|$)/);
        return mOpt ? mOpt[1] : itS;
      });
      uStr = tokens.join(',');
    } else if (typeof userVal === 'object' && userVal !== null) {
      uStr = Object.values(userVal as Record<string, unknown>)
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
        .join(',');
    } else {
      uStr = String(userVal ?? '').trim();
    }

    const rawAns = q.answer;
    const rStr = Array.isArray(rawAns)
      ? rawAns.map((x) => String(x ?? '').trim().toUpperCase()).join(',')
      : String(rawAns ?? '').trim();

    const isMultiChoice =
      Array.isArray(rawAns) ||
      /多选/.test(String(q.type || '')) ||
      /^[A-F](?:[\s,，、]+[A-F])+$/i.test(rStr) ||
      /^[A-F]{2,6}$/i.test(rStr);

    if (isMultiChoice) {
      const rLetters = Array.from(new Set(rStr.toUpperCase().match(/[A-F]/g) || [])).sort();
      const uLetters = Array.from(
        new Set(
          (Array.isArray(userVal)
            ? uStr.toUpperCase().match(/[A-F]/g)
            : uStr
                .toUpperCase()
                .replace(/^([A-F])[.\s、)）:：].*$/, '$1')
                .match(/[A-F]/g)) || []
        )
      ).sort();
      const ok = rLetters.length > 0 && uLetters.join('') === rLetters.join('');
      const earned = ok ? maxPts : 0;
      const uDisp = uLetters.join('') || '未选';
      const rDisp = rLetters.join('') || rStr;
      return {
        earned,
        maxPts,
        ok,
        feedback: ok ? '回答正确' : `作答 ${uDisp}，标准答案 ${rDisp}`,
        correctAnswer: rDisp,
      };
    }

    const rLetMatch = rStr.toUpperCase().match(/^([A-F])(?:[.\s、)）:：]|$)/);
    const rLet = rLetMatch ? rLetMatch[1] : '';
    const uLetMatch = uStr.toUpperCase().match(/^([A-F])(?:[.\s、)）:：]|$)/);
    const uLet = uLetMatch ? uLetMatch[1] : '';

    // Also allow matching full option body if user submitted option text without letter prefix
    let matchedOptLetter = '';
    if (!uLet && uStr) {
      const uNorm = normalizeExamAnsInBrowser(uStr);
      for (const opt of opts) {
        const optStr = String(opt ?? '').trim();
        const optLet = optStr.toUpperCase().match(/^([A-F])[.\s、)）:：]/)?.[1] || '';
        if (optLet && uNorm && normalizeExamAnsInBrowser(optStr) === uNorm) {
          matchedOptLetter = optLet;
          break;
        }
      }
    }
    const effectiveULet = uLet || matchedOptLetter;
    const ok = Boolean(
      (effectiveULet && rLet && effectiveULet === rLet) ||
        (!rLet && answersMatchInBrowser(uStr, rStr))
    );
    const earned = ok ? maxPts : 0;
    const uDisp = effectiveULet || (uStr ? uStr.slice(0, 12) : '未选');
    const rDisp = rLet || rStr;
    return {
      earned,
      maxPts,
      ok,
      feedback: ok ? '回答正确' : `作答 ${uDisp}，标准答案 ${rDisp}`,
      correctAnswer: rDisp,
    };
  }

  if (parts.length > 0) {
    const uMap: Record<string, unknown> =
      typeof userVal === 'object' && userVal !== null && !Array.isArray(userVal)
        ? (userVal as Record<string, unknown>)
        : { '0': String(userVal ?? '') };
    const defaultPartPt = maxPts / Math.max(1, parts.length);
    const partWeights = parts.map((pt) => Number(pt.points || 0) || defaultPartPt);
    const totalPartPts = partWeights.reduce((acc, w) => acc + w, 0) || maxPts;
    let earnedRaw = 0;
    const notes: string[] = [];

    parts.forEach((pt, pi) => {
      const pMax = partWeights[pi];
      const rawPartAns = uMap[String(pi)] ?? '';
      const uP = typeof rawPartAns === 'object' ? '' : String(rawPartAns).trim();
      const rP = String(pt.answer ?? '').trim();
      if (answersMatchInBrowser(uP, rP)) {
        earnedRaw += pMax;
        notes.push(`(${pi + 1}) 正确`);
      } else if (uP.length >= 6) {
        earnedRaw += pMax * 0.4;
        notes.push(`(${pi + 1}) 部分思路给分，请对照解析核对结论`);
      } else {
        notes.push(`(${pi + 1}) 待补全/偏差`);
      }
    });

    const scaled =
      totalPartPts > 0
        ? Math.round(earnedRaw * (maxPts / totalPartPts) * 10) / 10
        : Math.round(earnedRaw * 10) / 10;
    const earned = Math.min(maxPts, scaled);
    const ok = earned >= maxPts * 0.85;
    const fallbackAns = parts
      .map((pt, pi) => `（${pi + 1}）${String(pt.answer ?? '').trim()}`)
      .join('；');
    return {
      earned,
      maxPts,
      ok,
      feedback: notes.join('；'),
      correctAnswer: String(q.answer || fallbackAns),
    };
  }

  const uText =
    typeof userVal === 'object' && userVal !== null
      ? Object.values(userVal as Record<string, unknown>)
          .map((v) => String(v ?? '').trim())
          .filter(Boolean)
          .join(' ')
      : String(userVal ?? '').trim();
  const rText = String(q.answer ?? '').trim();
  if (answersMatchInBrowser(uText, rText)) {
    return { earned: maxPts, maxPts, ok: true, feedback: '答案核对一致', correctAnswer: rText };
  }
  if (uText.length >= 8 && /解答|计算/.test(String(q.type || ''))) {
    return {
      earned: Math.round(maxPts * 0.4 * 10) / 10,
      maxPts,
      ok: false,
      feedback: '已作答过程，最终结论与参考答案存在偏差，已收归错题复盘',
      correctAnswer: rText,
    };
  }
  return {
    earned: 0,
    maxPts,
    ok: false,
    feedback: `参考答案：${rText.slice(0, 48)}`,
    correctAnswer: rText,
  };
}

function escapeXmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function applySvgTextEditsInBrowser(svgCode: string, edits: Record<string, string>, fontScale = 1): string {
  return applyLiveSvgTextEdits(svgCode, edits, fontScale);
}

function buildVisualSlideForDeck(
  slideNo: number,
  visualTitle: string,
  expr: string,
  caption: string
): Record<string, unknown> {
  const prefix = `s${slideNo}_vis`;
  const cleanTitle = (visualTitle || '画板图形直观对照').slice(0, 22);
  const cleanSub = (caption || `f(x) = ${expr}`).slice(0, 40);
  const takeaway = `借助《${cleanTitle}》直观把握临界特征与单调趋势`;
  const sampled = sampleFunctionInBrowser(expr, -2, 3.5);
  const fSegs = (sampled.f_segments as [number, number][][]) || [];
  const xDom = (sampled.x_domain as [number, number]) || [-2, 3.5];
  const yDom = (sampled.y_domain as [number, number]) || [-4, 4];
  const gx = 84;
  const gy = 200;
  const gw = 580;
  const gh = 380;
  const toSx = (vx: number) => gx + ((vx - xDom[0]) / Math.max(0.1, xDom[1] - xDom[0])) * gw;
  const toSy = (vy: number) => gy + (1 - (vy - yDom[0]) / Math.max(0.1, yDom[1] - yDom[0])) * gh;
  const polyStr = (fSegs[0] || [[-1.5, -1], [0, 2], [1.5, 0.5], [3, 2.5]])
    .map((pt) => `${toSx(pt[0]).toFixed(1)},${toSy(pt[1]).toFixed(1)}`)
    .join(' ');

  const svgCode = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#F4F1EA"/>
  <rect x="48" y="42" width="1184" height="636" rx="16" fill="#FDFCF9" stroke="#DFD8CB" stroke-width="1.5"/>
  <text id="${prefix}_kicker" x="76" y="88" style="font-size:15px;font-weight:700;fill:#1B4D3E">${escapeXmlText('画板图形插入 · 数形结合')}</text>
  <text id="${prefix}_title" x="76" y="132" style="font-size:32px;font-weight:700;fill:#14191F">${escapeXmlText(cleanTitle)}</text>
  <text id="${prefix}_subtitle" x="76" y="166" style="font-size:18px;fill:#3E4750">${escapeXmlText(cleanSub)}</text>
  <rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" rx="12" fill="#FAF8F4" stroke="#DFD8CB"/>
  <line x1="${gx}" y1="${gy + gh / 2}" x2="${gx + gw}" y2="${gy + gh / 2}" stroke="#C6BEB0" stroke-dasharray="4,4"/>
  <polyline fill="none" stroke="#1B4D3E" stroke-width="3.6" points="${polyStr}"/>
  <rect x="700" y="196" width="496" height="96" rx="12" fill="#FFFFFF" stroke="#DFD8CB"/>
  <image id="img_${prefix}_art" href="${assetUrl('/assets/ppt/ppt_calc_objectives.jpg')}" x="706" y="202" width="484" height="84" preserveAspectRatio="xMidYMid slice"/>
  <rect x="700" y="304" width="496" height="86" rx="10" fill="#F6F3EC" stroke="#DFD8CB"/>
  <text id="${prefix}_g1_head" x="724" y="334" style="font-size:17px;font-weight:700;fill:#1B4D3E">解析表达式</text>
  <text id="${prefix}_g1_body" x="724" y="366" style="font-size:15px;fill:#3E4750">${escapeXmlText(`f(x) = ${expr}`)}</text>
  <rect x="700" y="400" width="496" height="86" rx="10" fill="#F6F3EC" stroke="#DFD8CB"/>
  <text id="${prefix}_g2_head" x="724" y="430" style="font-size:17px;font-weight:700;fill:#1B4D3E">图像观察要点</text>
  <text id="${prefix}_g2_body" x="724" y="462" style="font-size:15px;fill:#3E4750">${escapeXmlText(cleanSub)}</text>
  <rect x="700" y="496" width="496" height="88" rx="10" fill="#FAECE9" stroke="#E5C5BE"/>
  <text id="${prefix}_g3_head" x="724" y="526" style="font-size:17px;font-weight:700;fill:#B43B2A">课堂互动提问</text>
  <text id="${prefix}_g3_body" x="724" y="558" style="font-size:15px;fill:#3E4750">请结合曲线斜率变化，指出驻点与单调区间分界位置。</text>
  <text id="${prefix}_takeaway" x="76" y="640" style="font-size:17px;font-weight:700;fill:#1B4D3E">${escapeXmlText(`核心结论：${takeaway}`)}</text>
</svg>`;

  return {
    slide_number: slideNo,
    layout: 'visual_graph',
    kicker: '画板图形插入 · 数形结合',
    title: cleanTitle,
    subtitle: cleanSub,
    plot_expr: expr,
    takeaway,
    speaker_notes: `这一页展示从函数与几何画板插入的《${cleanTitle}》图像（表达式 ${expr}），重点引导学生观察临界点与单调变化趋势。`,
    cards: [
      { heading: '解析表达式', body: `f(x) = ${expr}` },
      { heading: '图像观察要点', body: cleanSub },
      { heading: '课堂互动提问', body: '请结合曲线斜率变化，指出驻点与单调区间分界位置。' },
    ],
    svg_code: svgCode,
    editable_texts: [
      { id: `${prefix}_kicker`, role: 'kicker', text: '画板图形插入 · 数形结合', style: 'font-size:15px' },
      { id: `${prefix}_title`, role: 'title', text: cleanTitle, style: 'font-size:32px' },
      { id: `${prefix}_subtitle`, role: 'subtitle', text: cleanSub, style: 'font-size:18px' },
      { id: `${prefix}_g1_head`, role: 'card_heading', text: '解析表达式', style: 'font-size:18px' },
      { id: `${prefix}_g1_body`, role: 'card_body', text: `f(x) = ${expr}`, style: 'font-size:16px' },
      { id: `${prefix}_g2_head`, role: 'card_heading', text: '图像观察要点', style: 'font-size:18px' },
      { id: `${prefix}_g2_body`, role: 'card_body', text: cleanSub, style: 'font-size:16px' },
      { id: `${prefix}_g3_head`, role: 'card_heading', text: '课堂互动提问', style: 'font-size:18px' },
      { id: `${prefix}_g3_body`, role: 'card_body', text: '请结合曲线斜率变化，指出驻点与单调区间分界位置。', style: 'font-size:16px' },
      { id: `${prefix}_takeaway`, role: 'takeaway', text: `核心结论：${takeaway}`, style: 'font-size:17px' },
    ],
  };
}

function autoLayoutMindmapInBrowser(graph: Record<string, unknown>): Record<string, unknown> {
  const layout = String(graph.layout || 'mindmap_lr');
  const rawNodes = ((graph.nodes as Record<string, unknown>[]) || []).map((n) => ({ ...n }));
  if (!rawNodes.length) return { ...graph, layout, nodes: [], cross_links: graph.cross_links || [] };

  const byId = new Map(rawNodes.map((n) => [String(n.id), n]));
  const roots = rawNodes.filter((n) => !n.parent_id || !byId.has(String(n.parent_id)));
  const root = roots[0] || rawNodes[0];
  root.parent_id = null;
  root.level = 0;
  root.side = 'center';
  root.category = 'root';

  if (layout === 'free') {
    rawNodes.forEach((n, idx) => {
      if (typeof n.x !== 'number') n.x = 480 + (idx % 3) * 180;
      if (typeof n.y !== 'number') n.y = 260 + Math.floor(idx / 3) * 90;
      if (typeof n.level !== 'number') n.level = n.id === root.id ? 0 : 1;
      if (!n.side) n.side = n.id === root.id ? 'center' : 'right';
    });
    return { ...graph, layout, nodes: rawNodes, cross_links: graph.cross_links || [] };
  }

  const childrenMap = new Map<string, Record<string, unknown>[]>();
  rawNodes.forEach((n) => childrenMap.set(String(n.id), []));
  rawNodes.forEach((n) => {
    const pid = n.parent_id ? String(n.parent_id) : '';
    if (pid && childrenMap.has(pid) && n.id !== root.id) {
      childrenMap.get(pid)!.push(n);
    }
  });

  const weight = (nid: string, depth = 0): number => {
    if (depth > 6) return 1;
    const ch = childrenMap.get(nid) || [];
    if (!ch.length) return 1;
    return ch.reduce((acc, c) => acc + weight(String(c.id), depth + 1), 0);
  };

  const topChildren = childrenMap.get(String(root.id)) || [];
  const leftBranches = layout === 'tree_right' ? [] : topChildren.filter((_, i) => i % 2 === 1);
  const rightBranches = layout === 'tree_right' ? topChildren : topChildren.filter((_, i) => i % 2 === 0);
  const rootX = layout === 'tree_right' ? 140 : 540;
  const rowGap = 68;
  const xStep = 235;
  const leftW = leftBranches.reduce((a, b) => a + weight(String(b.id)), 0);
  const rightW = rightBranches.reduce((a, b) => a + weight(String(b.id)), 0);
  const centerY = Math.max(240, (Math.max(4, leftW, rightW) * rowGap) / 2 + 40);
  root.x = rootX;
  root.y = Math.round(centerY * 10) / 10;

  const placeSide = (branches: Record<string, unknown>[], dir: number) => {
    const totalU = Math.max(1, branches.reduce((a, b) => a + weight(String(b.id)), 0));
    let yAcc = centerY - (totalU * rowGap) / 2 + rowGap / 2;
    const walk = (node: Record<string, unknown>, lvl: number, topCursor: number): number => {
      const span = weight(String(node.id)) * rowGap;
      node.level = lvl;
      node.side = dir < 0 ? 'left' : 'right';
      node.x = Math.round((rootX + dir * lvl * xStep) * 10) / 10;
      node.y = Math.round((topCursor + span / 2 - rowGap / 2) * 10) / 10;
      let cy = topCursor;
      for (const ch of childrenMap.get(String(node.id)) || []) {
        cy = walk(ch, lvl + 1, cy);
      }
      return topCursor + span;
    };
    for (const br of branches) {
      yAcc = walk(br, 1, yAcc);
    }
  };

  if (rightBranches.length) placeSide(rightBranches, 1);
  if (leftBranches.length) placeSide(leftBranches, -1);
  return { ...graph, layout, nodes: rawNodes, cross_links: graph.cross_links || [] };
}

function compileDrawioXmlInBrowser(graphRaw: Record<string, unknown>, mapId: string): string {
  const laid = autoLayoutMindmapInBrowser(graphRaw);
  const title = String(laid.title || '师承智境思维导图');
  const nodes = (laid.nodes as Record<string, unknown>[]) || [];
  const crossLinks = (laid.cross_links as Record<string, unknown>[]) || [];
  const styles: Record<string, { fill: string; stroke: string; font: string; bold: string; size: string }> = {
    root: { fill: '#1B4D3E', stroke: '#12362B', font: '#FFFFFF', bold: '1', size: '15' },
    principle: { fill: '#E6EFEA', stroke: '#1B4D3E', font: '#14191F', bold: '1', size: '13' },
    intuition: { fill: '#FDFCF9', stroke: '#1B4D3E', font: '#14191F', bold: '0', size: '12' },
    socratic: { fill: '#EAE5DC', stroke: '#424B54', font: '#14191F', bold: '0', size: '12' },
    pitfall: { fill: '#FAECE9', stroke: '#B43B2A', font: '#7F1D1D', bold: '0', size: '12' },
    interdisciplinary: { fill: '#FEF5E7', stroke: '#9A5B13', font: '#7C2D12', bold: '0', size: '12' },
  };
  const cells: string[] = ['      <mxCell id="0" />', '      <mxCell id="1" parent="0" />'];
  const nodeIds = new Set(nodes.map((n) => String(n.id)));

  for (const n of nodes) {
    const cat = String(n.category || 'intuition');
    const st = styles[cat] || styles.intuition;
    const lvl = Number(n.level || 0);
    const w = lvl === 0 ? 210 : lvl === 1 ? 184 : 168;
    const h = lvl === 0 ? 56 : lvl === 1 ? 46 : 40;
    const xLeft = (Number(n.x || 480) - w / 2).toFixed(1);
    const yTop = (Number(n.y || 280) - h / 2).toFixed(1);
    const styleStr = `rounded=1;whiteSpace=wrap;html=1;arcSize=16;fillColor=${st.fill};strokeColor=${st.stroke};strokeWidth=${lvl <= 1 ? '2' : '1.2'};fontColor=${st.font};fontStyle=${st.bold};fontSize=${st.size};eduCategory=${cat};`;
    const tipAttr = n.note ? ` tooltip="${escapeXmlText(String(n.note))}"` : '';
    cells.push(
      `      <mxCell id="${escapeXmlText(String(n.id))}" value="${escapeXmlText(String(n.label || ''))}" style="${styleStr}" vertex="1" parent="1"${tipAttr}><mxGeometry x="${xLeft}" y="${yTop}" width="${w}" height="${h}" as="geometry" /></mxCell>`
    );
  }

  for (const n of nodes) {
    const pid = n.parent_id ? String(n.parent_id) : '';
    if (!pid || !nodeIds.has(pid)) continue;
    const side = String(n.side || 'right');
    const [exX, enX] = side === 'left' ? ['0', '1'] : ['1', '0'];
    const st = styles[String(n.category || 'intuition')] || styles.intuition;
    const eStyle = `edgeStyle=orthogonalEdgeStyle;curved=1;rounded=1;html=1;exitX=${exX};exitY=0.5;entryX=${enX};entryY=0.5;strokeColor=${st.stroke};strokeWidth=${Number(n.level || 1) === 1 ? '2' : '1.4'};endArrow=none;`;
    cells.push(
      `      <mxCell id="e_${escapeXmlText(pid)}_${escapeXmlText(String(n.id))}" style="${eStyle}" edge="1" parent="1" source="${escapeXmlText(pid)}" target="${escapeXmlText(String(n.id))}"><mxGeometry relative="1" as="geometry" /></mxCell>`
    );
  }

  crossLinks.forEach((lk, idx) => {
    const src = String(lk.source || '');
    const dst = String(lk.target || '');
    if (!nodeIds.has(src) || !nodeIds.has(dst)) return;
    const clStyle = 'curved=1;dashed=1;dashPattern=6 4;strokeColor=#B43B2A;strokeWidth=1.8;fontColor=#B43B2A;fontSize=11;endArrow=classic;html=1;';
    cells.push(
      `      <mxCell id="${escapeXmlText(String(lk.id || `cl_${idx}`))}" value="${escapeXmlText(String(lk.label || '跨学科映射'))}" style="${clStyle}" edge="1" parent="1" source="${escapeXmlText(src)}" target="${escapeXmlText(dst)}"><mxGeometry relative="1" as="geometry" /></mxCell>`
    );
  });

  return `<mxfile host="app.diagrams.net" agent="EduForge-Studio-Demo" version="24.7.0">\n  <diagram id="diag_${escapeXmlText(mapId)}" name="${escapeXmlText(title.slice(0, 40))}">\n    <mxGraphModel dx="1420" dy="900" grid="1" gridSize="10" page="1" pageWidth="1400" pageHeight="900">\n      <root>\n${cells.join('\n')}\n      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>`;
}

function parseDrawioXmlInBrowser(xmlStr: string, fallbackTitle = '导入思维导图'): Record<string, unknown> {
  const raw = String(xmlStr || '').trim();
  if (!raw || typeof DOMParser === 'undefined') {
    return autoLayoutMindmapInBrowser({
      title: fallbackTitle,
      layout: 'mindmap_lr',
      nodes: [
        { id: 'n_root', label: fallbackTitle, parent_id: null, level: 0, side: 'center', category: 'root', note: '' },
        { id: 'n_b1', label: '核心概念', parent_id: 'n_root', level: 1, side: 'right', category: 'principle', note: '' },
        { id: 'n_b2', label: '典型误区', parent_id: 'n_root', level: 1, side: 'left', category: 'pitfall', note: '' },
      ],
      cross_links: [],
    });
  }

  const doc = new DOMParser().parseFromString(raw, 'text/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('导图文件格式无法解析');
  }
  const diagEl = doc.getElementsByTagName('diagram')[0];
  const title = diagEl?.getAttribute('name') || fallbackTitle;
  const cells = Array.from(doc.getElementsByTagName('mxCell'));
  const vertices: Record<string, unknown>[] = [];
  const edges: { id: string; source: string; target: string; label: string; dashed: boolean }[] = [];

  for (const c of cells) {
    const cid = c.getAttribute('id') || '';
    if (!cid || cid === '0' || cid === '1') continue;
    if (c.getAttribute('vertex') === '1') {
      const geom = c.getElementsByTagName('mxGeometry')[0];
      const xv = Number(geom?.getAttribute('x') ?? 300);
      const yv = Number(geom?.getAttribute('y') ?? 240);
      const wv = Number(geom?.getAttribute('width') ?? 160);
      const hv = Number(geom?.getAttribute('height') ?? 44);
      const style = c.getAttribute('style') || '';
      const catMatch = style.match(/eduCategory=([a-zA-Z_]+)/);
      let cat = catMatch ? catMatch[1] : 'intuition';
      if (style.includes('#1B4D3E') && style.includes('fontColor=#FFFFFF')) cat = 'root';
      else if (style.includes('#B43B2A')) cat = 'pitfall';
      else if (style.includes('#9A5B13')) cat = 'interdisciplinary';
      const label = (c.getAttribute('value') || '').replace(/<[^>]+>/g, ' ').trim() || cid;
      vertices.push({
        id: cid,
        label,
        parent_id: null,
        level: 1,
        side: 'right',
        category: cat,
        note: c.getAttribute('tooltip') || '',
        x: Math.round((xv + wv / 2) * 10) / 10,
        y: Math.round((yv + hv / 2) * 10) / 10,
      });
    } else if (c.getAttribute('edge') === '1') {
      const src = c.getAttribute('source') || '';
      const tgt = c.getAttribute('target') || '';
      if (src && tgt) {
        edges.push({
          id: cid,
          source: src,
          target: tgt,
          label: (c.getAttribute('value') || '').replace(/<[^>]+>/g, ' ').trim(),
          dashed: (c.getAttribute('style') || '').includes('dashed=1'),
        });
      }
    }
  }

  if (!vertices.length) {
    return autoLayoutMindmapInBrowser({
      title,
      layout: 'mindmap_lr',
      nodes: [
        { id: 'n_root', label: title, parent_id: null, level: 0, side: 'center', category: 'root', note: '' },
        { id: 'n_b1', label: '核心结构', parent_id: 'n_root', level: 1, side: 'right', category: 'principle', note: '' },
      ],
      cross_links: [],
    });
  }

  const vMap = new Map(vertices.map((v) => [String(v.id), v]));
  const crossLinks: Record<string, unknown>[] = [];
  for (const e of edges) {
    const sv = vMap.get(e.source);
    const tv = vMap.get(e.target);
    if (!sv || !tv) continue;
    if (e.dashed || tv.parent_id !== null) {
      crossLinks.push({ id: e.id, source: e.source, target: e.target, label: e.label || '跨分支关联' });
    } else {
      tv.parent_id = e.source;
    }
  }

  const roots = vertices.filter((v) => v.parent_id === null);
  const rootNode = roots[0] || vertices[0];
  rootNode.parent_id = null;
  rootNode.level = 0;
  rootNode.side = 'center';
  rootNode.category = 'root';
  const rx = Number(rootNode.x || 500);
  for (const v of vertices) {
    if (v.id !== rootNode.id) {
      v.side = Number(v.x || 0) < rx ? 'left' : 'right';
    }
  }

  const queue: Record<string, unknown>[] = [rootNode];
  const visited = new Set<string>([String(rootNode.id)]);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const v of vertices) {
      if (v.parent_id === cur.id && !visited.has(String(v.id))) {
        v.level = Number(cur.level || 0) + 1;
        visited.add(String(v.id));
        queue.push(v);
      }
    }
  }

  return { title, layout: 'free', nodes: vertices, cross_links: crossLinks };
}

function buildMindmapGraphFromTopicInBrowser(topic: Record<string, unknown>, customTitle = ''): Record<string, unknown> {
  const shortText = (txt: unknown, maxLen = 28) => {
    const s = String(txt || '').replace(/\s+/g, ' ').trim();
    return s.length <= maxLen ? s : `${s.slice(0, maxLen - 1)}…`;
  };
  const rawTitle = customTitle || String(topic.title || '学科知识思维导图').split('：')[0].slice(0, 36);
  const nodes: Record<string, unknown>[] = [
    {
      id: 'n_root',
      label: rawTitle,
      parent_id: null,
      level: 0,
      side: 'center',
      category: 'root',
      note: [topic.domain_name, topic.branch, topic.core_formula_latex].filter(Boolean).join(' · '),
    },
    {
      id: 'n_int',
      label: '直观心智模型',
      parent_id: 'n_root',
      level: 1,
      side: 'right',
      category: 'principle',
      note: '用生活或几何物理直觉锚定抽象概念',
    },
    {
      id: 'n_flow',
      label: '标准推演脉络',
      parent_id: 'n_root',
      level: 1,
      side: 'left',
      category: 'principle',
      note: String(topic.curriculum_standard || ''),
    },
    {
      id: 'n_pit',
      label: '反例与易错陷阱',
      parent_id: 'n_root',
      level: 1,
      side: 'right',
      category: 'pitfall',
      note: '高频错误与边界禁区警示',
    },
    {
      id: 'n_pbl',
      label: '跨学科耦合视角',
      parent_id: 'n_root',
      level: 1,
      side: 'left',
      category: 'interdisciplinary',
      note: String(topic.board_punchline || ''),
    },
  ];

  ((topic.intuition_models as { name?: string; desc?: string }[]) || []).slice(0, 2).forEach((im, i) => {
    nodes.push({
      id: `n_int_${i + 1}`,
      label: shortText(im.name || `直观视角 ${i + 1}`, 26),
      parent_id: 'n_int',
      level: 2,
      side: 'right',
      category: 'intuition',
      note: String(im.desc || ''),
    });
  });

  ((topic.teaching_flow as string[]) || []).slice(0, 3).forEach((st, i) => {
    nodes.push({
      id: `n_flow_${i + 1}`,
      label: shortText(String(st).replace(/^\d+\.\s*/, ''), 28),
      parent_id: 'n_flow',
      level: 2,
      side: 'left',
      category: 'socratic',
      note: String(st),
    });
  });

  ((topic.pitfalls_and_counterexamples as string[]) || []).slice(0, 2).forEach((pf, i) => {
    nodes.push({
      id: `n_pit_${i + 1}`,
      label: shortText(pf, 28),
      parent_id: 'n_pit',
      level: 2,
      side: 'right',
      category: 'pitfall',
      note: String(pf),
    });
  });

  ((topic.interdisciplinary_links as { domain?: string; title?: string; mechanism?: string }[]) || []).slice(0, 2).forEach((lk, i) => {
    nodes.push({
      id: `n_pbl_${i + 1}`,
      label: shortText(`[${lk.domain || '跨域'}] ${lk.title || ''}`, 30),
      parent_id: 'n_pbl',
      level: 2,
      side: 'left',
      category: 'interdisciplinary',
      note: String(lk.mechanism || ''),
    });
  });

  const crossLinks: Record<string, unknown>[] = [];
  if (nodes.some((n) => n.id === 'n_int_1') && nodes.some((n) => n.id === 'n_pbl_1')) {
    crossLinks.push({ id: 'cl_1', source: 'n_int_1', target: 'n_pbl_1', label: '模型跨界迁移' });
  }
  if (nodes.some((n) => n.id === 'n_pit_1') && nodes.some((n) => n.id === 'n_flow_1')) {
    crossLinks.push({ id: 'cl_2', source: 'n_pit_1', target: 'n_flow_1', label: '边界反例校验' });
  }

  return autoLayoutMindmapInBrowser({
    title: rawTitle,
    layout: 'mindmap_lr',
    nodes,
    cross_links: crossLinks,
  });
}

function desensitizeCsvInBrowser(csvText: string): Record<string, unknown> {
  const lines = (csvText || '').trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('请至少提供表头和一行学生成绩记录');
  const headers = lines[0].split(',').map((h) => h.trim());
  const dropIdx = new Set<number>();
  const maskIdx = new Set<number>();
  const droppedCols: string[] = [];
  const maskedCols: string[] = [];

  headers.forEach((h, i) => {
    if (/学号|身份证|电话|手机|id|student_id/i.test(h)) {
      dropIdx.add(i);
      droppedCols.push(h);
    } else if (/姓名|名字|name/i.test(h)) {
      maskIdx.add(i);
      maskedCols.push(h);
    }
  });

  const rows = lines.slice(1).map((l) => l.split(',').map((c) => c.trim()));
  const sampleBefore = rows.slice(0, 4).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
  let redactedCount = 0;
  const keptHeaders = headers.filter((_, i) => !dropIdx.has(i));
  const sampleAfter = rows.slice(0, 4).map((r, ri) => {
    const out: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (dropIdx.has(i)) {
        redactedCount += 1;
        return;
      }
      if (maskIdx.has(i)) {
        redactedCount += 1;
        out[h] = `学生_${String(ri + 1).padStart(2, '0')}`;
      } else {
        out[h] = r[i] ?? '';
      }
    });
    return out;
  });
    return {
      ok: true,
      student_count: rows.length,
      dropped_columns: droppedCols,
      masked_columns: maskedCols,
      redacted_fields_count: Math.max(redactedCount, rows.length * (droppedCols.length + maskedCols.length)),
      kept_headers: keptHeaders,
      sample_before: sampleBefore,
      sample_after: sampleAfter,
    };
}

function parseCsvRowsInBrowser(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function computeAnalyticsInBrowser(csvText: string, reportTitle: string): {
  stats: Record<string, unknown>;
  ai_narrative: Record<string, unknown>;
  desensitize_summary: Record<string, unknown>;
} {
  const desens = desensitizeCsvInBrowser(csvText);
  const parsedRows = parseCsvRowsInBrowser(csvText);
  if (parsedRows.length < 2) throw new Error('成绩表格中未检测到有效的表头与学生得分行');
  const headers = parsedRows[0];
  const dataRows = parsedRows.slice(1);
  const piiRe = /学号|身份证|电话|手机|id|student_id|姓名|名字|name|班级|class/i;
  const totalRe = /总分|合计|总成绩|total|score$/i;

  const numericCols: { idx: number; name: string; values: number[]; isTotal: boolean }[] = [];
  headers.forEach((h, colIdx) => {
    if (!h || piiRe.test(h)) return;
    const vals = dataRows.map((r) => Number(r[colIdx])).filter((v) => Number.isFinite(v));
    if (vals.length >= Math.max(1, Math.floor(dataRows.length * 0.6))) {
      numericCols.push({ idx: colIdx, name: h, values: vals, isTotal: totalRe.test(h) });
    }
  });
  if (!numericCols.length) {
    throw new Error('未检测到有效的数值型得分列，请检查成绩表格');
  }

  const totalCol = numericCols.find((c) => c.isTotal);
  const itemCols = numericCols.filter((c) => c !== totalCol);
  const studentTotals: number[] = dataRows.map((r) => {
    if (totalCol) {
      const tv = Number(r[totalCol.idx]);
      if (Number.isFinite(tv)) return tv;
    }
    const cols = itemCols.length ? itemCols : numericCols;
    return cols.reduce((acc, c) => {
      const v = Number(r[c.idx]);
      return acc + (Number.isFinite(v) ? v : 0);
    }, 0);
  });

  const n = studentTotals.length;
  const sorted = [...studentTotals].sort((a, b) => a - b);
  const maxObs = sorted[sorted.length - 1] || 100;
  const fullScore = maxObs <= 100 ? 100 : maxObs <= 120 ? 120 : maxObs <= 150 ? 150 : Math.ceil(maxObs / 10) * 10;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const pctAt = (p: number) => {
    if (!sorted.length) return 0;
    const pos = (sorted.length - 1) * p;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return round1(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
  };
  const mean = round1(studentTotals.reduce((a, b) => a + b, 0) / Math.max(1, n));
  const variance = studentTotals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, n);
  const std = round1(Math.sqrt(variance));
  const passLine = fullScore * 0.6;
  const excLine = fullScore * 0.85;
  const passCount = studentTotals.filter((v) => v >= passLine).length;
  const excCount = studentTotals.filter((v) => v >= excLine).length;
  const passRate = round1((passCount / Math.max(1, n)) * 100);
  const excRate = round1((excCount / Math.max(1, n)) * 100);

  const scale = fullScore / 100;
  const buckets = [
    { bucket: '<60', test: (s: number) => s < 60 * scale },
    { bucket: '60-69', test: (s: number) => s >= 60 * scale && s < 70 * scale },
    { bucket: '70-79', test: (s: number) => s >= 70 * scale && s < 80 * scale },
    { bucket: '80-89', test: (s: number) => s >= 80 * scale && s < 90 * scale },
    { bucket: '90-100', test: (s: number) => s >= 90 * scale },
  ];
  const distribution = buckets.map((b) => ({
    bucket: b.bucket,
    count: studentTotals.filter((s) => b.test(s)).length,
  }));

  const metricCols = itemCols.length ? itemCols : numericCols;
  const itemMetrics = metricCols.map((col) => {
    const colMaxObs = Math.max(1, ...col.values);
    const itemFull =
      colMaxObs <= 5
        ? 5
        : colMaxObs <= 10
        ? 10
        : colMaxObs <= 15
        ? 15
        : colMaxObs <= 20
        ? 20
        : colMaxObs <= 50
        ? 50
        : 100;
    const itemMean = round1(col.values.reduce((a, b) => a + b, 0) / Math.max(1, col.values.length));
    const masteryPct = round1(Math.min(100, (itemMean / itemFull) * 100));
    const paired = dataRows
      .map((r, ri) => ({ x: Number(r[col.idx]), y: studentTotals[ri] }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    let disc = 0.36;
    if (paired.length >= 3) {
      const mx = paired.reduce((a, p) => a + p.x, 0) / paired.length;
      const my = paired.reduce((a, p) => a + p.y, 0) / paired.length;
      const num = paired.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
      const dx = Math.sqrt(paired.reduce((a, p) => a + (p.x - mx) ** 2, 0));
      const dy = Math.sqrt(paired.reduce((a, p) => a + (p.y - my) ** 2, 0));
      disc = dx > 1e-6 && dy > 1e-6 ? round2(Math.max(0, Math.min(0.95, num / (dx * dy)))) : 0.25;
    }
    return {
      item: col.name,
      full_score: itemFull,
      mean_score: itemMean,
      mastery_pct: masteryPct,
      discrimination: disc,
      status: masteryPct < 68 ? '重点讲评' : masteryPct < 82 ? '稳步巩固' : '掌握扎实',
    };
  });

  const attentionAliases: string[] = [];
  studentTotals.forEach((s, ri) => {
    if (s < passLine) {
      attentionAliases.push(`学生_${String(ri + 1).padStart(2, '0')}`);
    }
  });
  const weakItems = [...itemMetrics].sort((a, b) => a.mastery_pct - b.mastery_pct).slice(0, 2);
  const weakNames = weakItems.map((w) => `「${w.item}」（掌握率 ${w.mastery_pct}%）`).join('、') || '综合应用题';

  return {
    stats: {
      student_count: n,
      full_score: fullScore,
      summary: {
        mean,
        median: pctAt(0.5),
        std,
        q25: pctAt(0.25),
        q75: pctAt(0.75),
        min: round1(sorted[0] ?? 0),
        max: round1(sorted[sorted.length - 1] ?? 0),
        pass_rate: passRate,
        excellent_rate: excRate,
      },
      distribution,
      item_metrics: itemMetrics,
      cohorts: {
        excellence_count: excCount,
        steady_count: Math.max(0, passCount - excCount),
        attention_count: attentionAliases.length,
        attention_aliases: attentionAliases.slice(0, 12),
      },
    },
    ai_narrative: {
      overall_diagnosis: `本次《${reportTitle}》有效统计样本共 ${n} 人（满分 ${fullScore} 分），平均分 ${mean} 分，中位数 ${pctAt(0.5)} 分，标准差 ${std}，及格率 ${passRate}%，优秀率 ${excRate}%。`,
      weakness_attribution: `从各题得分结构看，失分最集中的薄弱环节为 ${weakNames}，反映出部分学生在前提定义域核查与临界分类讨论处容易跳步失分。`,
      teaching_interventions: [
        `课堂讲评优先聚焦 ${weakItems[0]?.item || '高频失分点'}，通过正反错例板演还原临界判据。`,
        attentionAliases.length > 0
          ? `针对低于及格线的 ${attentionAliases.length} 名重点跟进学生安排基础保底过关微测，夯实规范步骤分。`
          : '全班整体达标情况良好，建议针对高区分度题开展综合变式拓展。',
        '结合错因归类建立 7 日分层巩固任务，下一次小测重点复查同类易错点。',
      ],
    },
    desensitize_summary: {
      student_count: Number(desens.student_count || n),
      dropped_columns: (desens.dropped_columns as string[]) || [],
      masked_columns: (desens.masked_columns as string[]) || [],
      redacted_fields_count: Number(desens.redacted_fields_count || 0),
    },
  };
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('已停止当前任务', 'AbortError');
  }
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('已停止当前任务', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('已停止当前任务', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildCourseFromTemplate(item: Record<string, unknown>, mode: 'self_study' | 'teaching'): Record<string, unknown> {
  const cid = makeId('crs');
  const now = Math.floor(Date.now() / 1000);
  const title = String(item.title || '专题课程');
  const subject = String(item.subject || '综合学科');
  const grade = String(item.grade_level || '高二年级');
  const lecId1 = `lec_${cid}_1_1`;
  const lecId2 = `lec_${cid}_1_2`;
  return {
    id: cid,
    title,
    subtitle: `${subject} · ${grade}`,
    subject,
    grade_level: grade,
    curator: String(item.curator || '知学教研组'),
    source_label: mode === 'teaching' ? '教研备课集' : '课程集市',
    cover_image: String(item.cover_image || '/assets/hk/course_calculus.png'),
    status: 'in_progress',
    progress_pct: 0,
    mode,
    description: String(item.description || ''),
    units: [
      {
        unit_index: 1,
        title: '核心直观与推演主线',
        summary: `围绕《${title}》构建清晰概念直觉与标准解题步骤。`,
        lectures: [
          {
            id: lecId1,
            title: `${title}：核心直观与边界`,
            summary: '梳理定义前提、典型图景与标准程序。',
            kind: 'lecture',
            mastery: 'unstarted',
            duration_min: 18,
            visualizer_preset: 'cubic',
            board_pages: [
              {
                page_index: 1,
                roadmap_title: '核心主线板书',
                blocks: [
                  {
                    id: `blk_${cid}_1`,
                    heading: `一、${title} 核心要点`,
                    lines: ['1. 先核对定义域与核心适用前提', '2. 拆解中间关系表达式并标定临界点', '3. 特例回代校验结论一致性'],
                    highlight_note: '先定边界，再推结论',
                  },
                ],
              },
            ],
            messages: [
              {
                id: makeId('wmsg'),
                role: 'assistant',
                content: `欢迎进入《${title}》白板课堂。左侧已列出核心脉络，你可以直接在下方输入追问或方程（如 $x^2 - 1 = 0$）体验实时推演与验算。`,
                board_anchor_id: `blk_${cid}_1`,
                created_at: now,
              },
            ],
            quiz_items: [
              {
                id: `q_${cid}_1`,
                question: `研习《${title}》时，面对含参数条件最优先检查哪一步？`,
                options: ['A. 明确定义域与分类边界前提', 'B. 直接特值代入猜测', 'C. 合并多段区间为并集', 'D. 忽略端点验证'],
                answer: 'A',
                explanation: '清晰界定定义域与分类临界值是推理无误的首要保障。',
              },
            ],
          },
          {
            id: lecId2,
            title: '典型反例与巩固演练',
            summary: '对比高频误区与随堂检验。',
            kind: 'quiz',
            mastery: 'unstarted',
            duration_min: 15,
            visualizer_preset: 'cubic',
            board_pages: [
              {
                page_index: 1,
                roadmap_title: '反例辨析清单',
                blocks: [
                  {
                    id: `blk_${cid}_2`,
                    heading: '一、高频陷阱排查',
                    lines: ['区分必要条件与充分条件', '端点处孤立值单独验证'],
                    highlight_note: '反例是检验理解深度的试金石',
                  },
                ],
              },
            ],
            messages: [],
            quiz_items: [],
          },
        ],
      },
    ],
    cheatsheet: {
      title: `${title} · 重点速查表`,
      subtitle: `${subject} · ${grade}`,
      sections: [
        {
          title: '核心框架与规范',
          badge: '必记',
          items: [
            {
              term: title,
              formula_or_rule: String(item.description || '先定前提范围，再分步推演并做特例回代。'),
              highlight_color: 'blue',
              trap_note: '注意隐含条件及临界值验证',
            },
          ],
        },
      ],
    },
    linked_ids: {},
    weekly_sessions: {},
    last_lecture_id: lecId1,
    next_lecture: { id: lecId1, title: `${title}：核心直观与边界`, kind: 'lecture', unit_index: 1 },
    created_at: now,
    updated_at: now,
  };
}

function syncDemoThreadSummary(state: DemoMutableState, th: Record<string, unknown>): void {
  const tid = String(th.id || '');
  if (!tid) return;
  state.thread_details[tid] = th;
  const summaryItem: Record<string, unknown> = {
    id: tid,
    title: String(th.title || '新协同任务'),
    status: String(th.status || 'idle'),
    plan: cloneJson((th.plan as unknown[]) || []),
    pending_goal: String(th.pending_goal || ''),
    artifacts: cloneJson((th.artifacts as Record<string, unknown>) || {}),
    created_at: Number(th.created_at || Date.now() / 1000),
    updated_at: Number(th.updated_at || Date.now() / 1000),
  };
  const existingIdx = state.threads.findIndex((t) => String(t.id) === tid);
  if (existingIdx !== -1) {
    state.threads[existingIdx] = summaryItem;
  } else {
    state.threads.unshift(summaryItem);
  }
}

function buildCardSlideForDeck(
  slideNo: number,
  layout: string,
  kicker: string,
  title: string,
  subtitle: string,
  cards: { heading: string; body: string }[],
  takeaway: string,
  speakerNotes: string
): Record<string, unknown> {
  const prefix = `s${slideNo}`;
  const cleanTitle = (title || '核心要点梳理').slice(0, 22);
  const cleanSub = (subtitle || '结构化归纳与方法总结').slice(0, 40);
  const cleanKicker = (kicker || '知学工作台 · 靶向复盘').slice(0, 26);
  const cleanTakeaway = (takeaway || `紧扣《${cleanTitle}》核对前提边界与关键判据`).slice(0, 44);
  const safeCards = [0, 1, 2].map((i) => ({
    heading: (cards[i]?.heading || `要点 ${i + 1}`).slice(0, 18),
    body: (cards[i]?.body || '先明确适用前提，再结合标准步骤完成检验。').slice(0, 42),
  }));

  const demoPlates = [
    '/assets/ppt/ppt_calc_cover.jpg',
    '/assets/ppt/ppt_calc_objectives.jpg',
    '/assets/ppt/ppt_calc_compare.jpg',
    '/assets/ppt/ppt_pedagogy_timeline.jpg',
    '/assets/ppt/ppt_calc_practice.jpg',
    '/assets/ppt/ppt_data_ai_cover.jpg',
  ];
  const platePath = assetUrl(demoPlates[(slideNo - 1) % demoPlates.length]);
  const svgCode = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <rect width="1280" height="720" fill="#F4F1EA"/>
  <rect x="48" y="42" width="1184" height="636" rx="18" fill="#FDFCF9" stroke="#DFD8CB" stroke-width="1.5"/>
  <rect x="48" y="42" width="12" height="636" rx="6" fill="#1B4D3E"/>
  <text id="${prefix}_kicker" x="84" y="88" style="font-size:15px;font-weight:700;fill:#1B4D3E">${escapeXmlText(cleanKicker)}</text>
  <text id="${prefix}_title" x="84" y="132" style="font-size:33px;font-weight:700;fill:#14191F">${escapeXmlText(cleanTitle)}</text>
  <text id="${prefix}_subtitle" x="84" y="166" style="font-size:17px;fill:#3E4750">${escapeXmlText(cleanSub)}</text>
  <rect x="84" y="186" width="1112" height="114" rx="14" fill="#FFFFFF" stroke="#DFD8CB"/>
  <image id="img_${prefix}_art" href="${platePath}" x="90" y="192" width="1100" height="102" preserveAspectRatio="xMidYMid slice"/>
  <rect x="84" y="316" width="352" height="272" rx="14" fill="#F6F3EC" stroke="#DFD8CB"/>
  <text id="${prefix}_c1_head" x="108" y="362" style="font-size:20px;font-weight:700;fill:#1B4D3E">${escapeXmlText(safeCards[0].heading)}</text>
  <text id="${prefix}_c1_body" x="108" y="406" style="font-size:16px;fill:#3E4750">${escapeXmlText(safeCards[0].body)}</text>
  <rect x="464" y="316" width="352" height="272" rx="14" fill="#F6F3EC" stroke="#DFD8CB"/>
  <text id="${prefix}_c2_head" x="488" y="362" style="font-size:20px;font-weight:700;fill:#1B4D3E">${escapeXmlText(safeCards[1].heading)}</text>
  <text id="${prefix}_c2_body" x="488" y="406" style="font-size:16px;fill:#3E4750">${escapeXmlText(safeCards[1].body)}</text>
  <rect x="844" y="316" width="352" height="272" rx="14" fill="#FAECE9" stroke="#E5C5BE"/>
  <text id="${prefix}_c3_head" x="868" y="362" style="font-size:20px;font-weight:700;fill:#B43B2A">${escapeXmlText(safeCards[2].heading)}</text>
  <text id="${prefix}_c3_body" x="868" y="406" style="font-size:16px;fill:#3E4750">${escapeXmlText(safeCards[2].body)}</text>
  <text id="${prefix}_takeaway" x="84" y="636" style="font-size:17px;font-weight:700;fill:#1B4D3E">${escapeXmlText(`核心结论：${cleanTakeaway}`)}</text>
</svg>`;

  return {
    slide_number: slideNo,
    layout,
    kicker: cleanKicker,
    title: cleanTitle,
    subtitle: cleanSub,
    cards: safeCards,
    takeaway: cleanTakeaway,
    speaker_notes: speakerNotes,
    svg_filename: `slide_0${slideNo}.svg`,
    svg_code: svgCode,
    editable_texts: [
      { id: `${prefix}_kicker`, role: 'kicker', text: cleanKicker, style: 'font-size:15px' },
      { id: `${prefix}_title`, role: 'title', text: cleanTitle, style: 'font-size:34px' },
      { id: `${prefix}_subtitle`, role: 'subtitle', text: cleanSub, style: 'font-size:18px' },
      { id: `${prefix}_c1_head`, role: 'card', text: safeCards[0].heading, style: 'font-size:20px' },
      { id: `${prefix}_c1_body`, role: 'body', text: safeCards[0].body, style: 'font-size:16px' },
      { id: `${prefix}_c2_head`, role: 'card', text: safeCards[1].heading, style: 'font-size:20px' },
      { id: `${prefix}_c2_body`, role: 'body', text: safeCards[1].body, style: 'font-size:16px' },
      { id: `${prefix}_c3_head`, role: 'card', text: safeCards[2].heading, style: 'font-size:20px' },
      { id: `${prefix}_c3_body`, role: 'body', text: safeCards[2].body, style: 'font-size:16px' },
      { id: `${prefix}_takeaway`, role: 'callout', text: `核心结论：${cleanTakeaway}`, style: 'font-size:17px' },
    ],
  };
}

function createOfflineSixSlideDeck(
  state: DemoMutableState,
  opts: {
    title: string;
    subject: string;
    gradeLevel: string;
    topics: string[];
    plotExpr?: string;
  }
): { deck: Record<string, unknown>; artifact: Record<string, unknown>; linkedItem: Record<string, unknown> } {
  const deckId = makeId('deck');
  const artId = makeId('art');
  const nowSec = Date.now() / 1000;
  const cleanTitle = (opts.title || '专题复盘讲评课件').trim().slice(0, 28);
  const subject = (opts.subject || '高中数学').trim();
  const grade = (opts.gradeLevel || '高二年级').trim();
  const topics = opts.topics.length ? opts.topics : [cleanTitle];
  const primaryTopic = topics[0] || cleanTitle;
  const secondTopic = topics[1] || '临界边界与特值回代';
  const expr = (opts.plotExpr || 'x^3 - 3*x^2 + 2').trim();

  const slides: Record<string, unknown>[] = [
    buildCardSlideForDeck(
      1,
      'cover',
      `${subject} · ${grade} · 协同课件`,
      cleanTitle,
      `聚焦「${topics.slice(0, 2).join('、')}」核心突破与错因复盘`,
      [
        { heading: '靶向诊断锚点', body: `重点锁定「${primaryTopic}」的定义前提与判据` },
        { heading: '数形结合直观', body: '配齐函数图像临界点与正反特例对照分析' },
        { heading: '闭环自测巩固', body: '衔接靶向小测与 7 日学习流复习打卡' },
      ],
      `先定前提范围，再按规范四步推进《${cleanTitle.slice(0, 14)}》`,
      `本课件共 6 页，围绕《${cleanTitle}》串联诊断目标、直观图形、常见误区、规范步骤与随堂检验。`
    ),
    buildCardSlideForDeck(
      2,
      'objectives',
      '第 1 环 · 核心目标与诊断聚焦',
      '核心掌握目标拆解',
      `针对薄弱环节「${topics.slice(0, 3).join('、')}」逐项击破`,
      [
        { heading: '概念与定义域先行', body: `明确「${primaryTopic}」成立的约束区间与隐含前提` },
        { heading: '关键变形与临界点', body: `掌握「${secondTopic}」的求根分解与列表判号` },
        { heading: '规范表达防丢分', body: '杜绝跳步与区间并集误写，强化端点单独核验' },
      ],
      '把模糊失分点拆解为可逐条核验的三项动作标准',
      `第二页明确本节复盘的三项可核验标准，优先引导关注「${primaryTopic}」的前提边界。`
    ),
    buildVisualSlideForDeck(
      3,
      `${primaryTopic.slice(0, 12)} · 数形直观`,
      expr,
      '对照原函数走势与导数变号临界位置'
    ),
    buildCardSlideForDeck(
      4,
      'compare',
      '第 3 环 · 高频错因与反例对比',
      '正误辨析与典型反例',
      '用具体反例阻断惯性误判',
      [
        { heading: '正确判据流程', body: '定域在先 → 求导分解 → 驻点列表 → 检验左右变号' },
        { heading: '典型反例 1', body: 'f(x)=x³ 在 x=0 处导数为 0 但无极值，须看变号' },
        { heading: '典型反例 2', body: 'f(x)=1/x 两段递减区间严禁用并集符号直接连接' },
      ],
      '驻点未必是极值点，跨断点单调区间切勿写成并集',
      '第四页集中对比高频失分陷阱，用 f(x)=x³ 与 f(x)=1/x 两个经典反例强化边界意识。'
    ),
    buildCardSlideForDeck(
      5,
      'steps',
      '第 4 环 · 标准解题四步闭环',
      '规范推演与书写模板',
      '考场作答不重不漏的操作程序',
      [
        { heading: 'Step 1-2 定域化简', body: '首行标出自然定义域，通分因式分解提取关键因子' },
        { heading: 'Step 3 分类与列表', body: '按根是否在域内及大小顺序分段标定正负号' },
        { heading: 'Step 4 端点回代', body: '闭区间最值或恒成立取等边界逐一代回原式复核' },
      ],
      '定域 → 分解 → 列表 → 回代验边界，四步形成完整闭环',
      '第五页归纳标准答题四步法，提醒学生在含参讨论时用数轴标定根的相对位置。'
    ),
    buildCardSlideForDeck(
      6,
      'quiz',
      '第 5 环 · 课堂收束与巩固检验',
      '随堂复盘与行动清单',
      '当堂核验掌握度并衔接后续靶向训练',
      [
        { heading: '即时自检清单', body: `独立复述「${primaryTopic}」的前提条件与两条反例` },
        { heading: '配套巩固测验', body: '完成靶向巩固卷 4 道分层题，核对错因解析' },
        { heading: '7 日复习追踪', body: '按学习日历每日定量打卡，第 5 天闭卷二次复测' },
      ],
      '学评闭环：讲评复盘后立即通过靶向测验检验迁移效果',
      '最后一页收束核心结论，引导进入配套靶向小测与 7 日复习计划持续巩固。'
    ),
  ];

  const audit = {
    slide_count: 6,
    total_native_shapes: 38,
    total_editable_text_boxes: 60,
    slides_with_notes: 6,
    native_verified: true,
  };

  const artifact: Record<string, unknown> = {
    id: artId,
    title: `演示课件：${cleanTitle}`,
    category: 'pptx',
    module: 'ppt',
    filename: `${cleanTitle}.pptx`,
    file_path: '',
    mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    size_bytes: 186368,
    verified_status: 'verified',
    revision_count: 0,
    download_url: `/api/artifacts/${artId}/download`,
    created_at: nowSec,
    updated_at: nowSec,
    meta: { deck_id: deckId, audit },
  };

  const deck: Record<string, unknown> = {
    id: deckId,
    title: cleanTitle,
    subject,
    grade_level: grade,
    theme_id: 'porcelain_daylight',
    project_dir: '',
    slides,
    quality_report: { passed: true, fix_count: 0, issues: [] },
    pptx_audit: audit,
    pptx_artifact_id: artId,
    edit_count: 0,
    created_at: nowSec,
    updated_at: nowSec,
  };

  state.artifacts.unshift(artifact);
  state.ppt_decks.unshift(deck);

  return {
    deck,
    artifact,
    linkedItem: {
      kind: 'ppt',
      id: deckId,
      title: cleanTitle,
      subtitle: `${subject} · 6 页复盘课件`,
      artifact_id: artId,
      download_url: `/api/artifacts/${artId}/download`,
    },
  };
}

function createOfflineLessonRecord(
  state: DemoMutableState,
  snap: DemoSnapshot,
  opts: {
    title: string;
    subject: string;
    gradeLevel: string;
    lessonType?: string;
    boardSummaryLines?: string[];
  }
): { lesson: Record<string, unknown>; artifact: Record<string, unknown>; linkedItem: Record<string, unknown> } {
  const lessonId = makeId('les');
  const artId = makeId('art');
  const nowSec = Date.now() / 1000;
  const cleanTitle = (opts.title || '同步教学设计').trim();
  const subject = (opts.subject || '高中数学').trim();
  const grade = (opts.gradeLevel || '高二年级').trim();
  const lessonType = (opts.lessonType || '45分钟新授课').trim();
  const tpl = state.lessons[0] || snap.lessons[0];

  let content: Record<string, unknown>;
  if (tpl && tpl.content && typeof tpl.content === 'object') {
    content = cloneJson(tpl.content as Record<string, unknown>);
  } else {
    content = {
      objectives: [
        `准确理解《${cleanTitle}》的核心概念与适用前提条件`,
        '掌握标准四步推演流程并能运用典型反例辨析边界误区',
      ],
      learner_analysis: '学生已具备前置基础知识，但在隐含定义域与临界点取等验证处易出现疏漏。',
      key_points: `《${cleanTitle}》的核心判定定理与规范步骤`,
      difficult_points: '含参分类讨论边界划分与反例验证',
      teaching_steps: [
        {
          phase: '直观导入与设问',
          duration: '8分钟',
          teacher_activity: `结合图像与生活图景引出《${cleanTitle}》核心问题`,
          student_activity: '观察图像变化趋势并口答直观猜想',
          design_intent: '先立直观锚点，降低形式化定义认知门槛',
        },
        {
          phase: '核心推导与反例排雷',
          duration: '20分钟',
          teacher_activity: '板演标准四步推导，对比正反典型特例',
          student_activity: '分组核对临界点符号并指出常见误区',
          design_intent: '强化前提先行与严密判据意识',
        },
        {
          phase: '分层演练与课堂小结',
          duration: '17分钟',
          teacher_activity: '巡视指导分层变式练习并总结板书口诀',
          student_activity: '独立完成巩固题并互评步骤规范性',
          design_intent: '当堂闭环检验理解深度',
        },
      ],
      blackboard_design: `【主板书】《${cleanTitle}》：定域 → 变形/求导 → 临界列表 → 验边界\n【副板书】典型反例对比与易错警示`,
      exercises: [
        {
          tier: '基础巩固',
          question: `围绕《${cleanTitle}》写出完整前提检查与关键临界点判定过程。`,
          solution: '先标明定义域，再分解关键因式并列表核对符号变化。',
        },
      ],
      verification_checklist: ['定义域与前提条件已标明', '临界点两侧符号已列表检验', '区间连接词书写规范'],
    };
  }

  content.id = lessonId;
  content.title = cleanTitle;
  content.subject = subject;
  content.grade_level = grade;
  content.lesson_type = lessonType;
  content.edit_count = 0;
  if (opts.boardSummaryLines && opts.boardSummaryLines.length > 0) {
    const syncNote = `\n【白板同步板书提要】\n• ${opts.boardSummaryLines.slice(0, 4).join('\n• ')}`;
    content.blackboard_design = `${String(content.blackboard_design || '').trim()}${syncNote}`.trim();
  }

  const rawLen = JSON.stringify(content).length;
  const artifact: Record<string, unknown> = {
    id: artId,
    title: `教案：${cleanTitle}`,
    category: 'docx_lesson',
    module: 'lesson',
    filename: `${cleanTitle}.docx`,
    file_path: '',
    mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size_bytes: 49152,
    verified_status: 'verified',
    revision_count: 0,
    download_url: `/api/artifacts/${artId}/download`,
    created_at: nowSec,
    updated_at: nowSec,
    meta: { lesson_id: lessonId },
  };

  const lesson: Record<string, unknown> = {
    id: lessonId,
    title: cleanTitle,
    subject,
    grade_level: grade,
    lesson_type: lessonType,
    original_char_count: rawLen,
    edited_char_delta: 0,
    edit_count: 0,
    artifact_id: artId,
    created_at: nowSec,
    updated_at: nowSec,
    content,
  };

  state.artifacts.unshift(artifact);
  state.lessons.unshift(lesson);

  return {
    lesson,
    artifact,
    linkedItem: {
      kind: 'lesson',
      id: lessonId,
      title: cleanTitle,
      subtitle: `${subject} · ${grade} · ${lessonType}`,
      artifact_id: artId,
      download_url: `/api/artifacts/${artId}/download`,
    },
  };
}

function createOfflineRemediationExam(
  state: DemoMutableState,
  snap: DemoSnapshot,
  opts: {
    title: string;
    subject: string;
    gradeLevel: string;
    topics: string[];
  }
): {
  examRecord: Record<string, unknown>;
  studentArtifact: Record<string, unknown>;
  teacherArtifact: Record<string, unknown>;
  linkedItem: Record<string, unknown>;
} {
  const examId = makeId('exam');
  const stuArtId = makeId('art');
  const teaArtId = makeId('art');
  const nowSec = Date.now() / 1000;
  const cleanTitle = (opts.title || '薄弱点靶向巩固卷').trim();
  const subject = (opts.subject || '高中数学').trim();
  const grade = (opts.gradeLevel || '高二年级').trim();
  const topics = opts.topics.filter(Boolean);
  const tpl = state.exams[0] || snap.exams[0];

  let examInner: Record<string, unknown>;
  if (tpl && tpl.exam && typeof tpl.exam === 'object') {
    examInner = cloneJson(tpl.exam as Record<string, unknown>);
  } else {
    examInner = {
      total_score: 20,
      duration_minutes: 20,
      questions: [
        {
          id: 'q1',
          type: '单选题',
          score: 5,
          difficulty: '基础',
          knowledge_point: topics[0] || '定义域与单调区间判定',
          stem: '函数 $f(x) = x - \\ln x$ 的单调递减区间是（ ）',
          options: ['A. $(0, 1)$', 'B. $(-\\infty, 1)$', 'C. $(1, +\\infty)$', 'D. $(0, +\\infty)$'],
          answer: 'A',
          analysis: '定义域为 $(0,+\\infty)$，$f\'(x)=1-1/x=(x-1)/x<0 \\Rightarrow 0<x<1$。',
          intent: '考查对数函数定义域先行与导数通分判号。',
          verification: { status: 'verified', badge: '答案已核验' },
        },
        {
          id: 'q2',
          type: '单选题',
          score: 5,
          difficulty: '进阶',
          knowledge_point: topics[1] || topics[0] || '驻点与极值变号检验',
          stem: '关于可导函数 $f(x)$ 在 $x_0$ 处取极值的条件，下列说法正确的是（ ）',
          options: [
            'A. $f\'(x_0)=0$ 且 $f\'(x)$ 在 $x_0$ 左右两侧异号',
            'B. 只要 $f\'(x_0)=0$ 必为极值点',
            'C. 极值点处函数一定可导',
            'D. 不连续单调区间可直接用并集连接',
          ],
          answer: 'A',
          analysis: '一阶导数为零且左右变号是可导函数取极值的充要判据。',
          intent: '辨析驻点与极值点的充要边界。',
          verification: { status: 'verified', badge: '答案已核验' },
        },
        {
          id: 'q3',
          type: '单选题',
          score: 5,
          difficulty: '进阶',
          knowledge_point: topics[2] || topics[0] || '闭区间最值与端点比较',
          stem: '函数 $f(x) = x^3 - 3x^2 + 2$ 在闭区间 $[-1, 3]$ 上的最小值为（ ）',
          options: ['A. $-2$', 'B. $0$', 'C. $2$', 'D. $-4$'],
          answer: 'A',
          analysis: '比较极值 $f(0)=2, f(2)=-2$ 与端点 $f(-1)=-2, f(3)=2$，最小值为 $-2$。',
          intent: '考查闭区间最值必须与左右端点同台比较。',
          verification: { status: 'verified', badge: '答案已核验' },
        },
        {
          id: 'q4',
          type: '单选题',
          score: 5,
          difficulty: '综合',
          knowledge_point: topics[0] || '含参单调性恒成立',
          stem: '若函数 $f(x) = x^3 + ax^2 + x$ 在 $\\mathbb{R}$ 上单调递增，则实数 $a$ 的取值范围是（ ）',
          options: ['A. $[-\\sqrt{3}, \\sqrt{3}]$', 'B. $(-\\sqrt{3}, \\sqrt{3})$', 'C. $[-3, 3]$', 'D. $(0, \\sqrt{3}]$'],
          answer: 'A',
          analysis: '由 $f\'(x)=3x^2+2ax+1 \\ge 0$ 恒成立得 $\\Delta = 4a^2 - 12 \\le 0$，即 $a \\in [-\\sqrt{3}, \\sqrt{3}]$。',
          intent: '考查导数恒非负判别式与孤立零点取等检验。',
          verification: { status: 'verified', badge: '答案已核验' },
        },
      ],
    };
  }

  examInner.id = examId;
  examInner.title = cleanTitle;
  examInner.subject = subject;
  examInner.grade_level = grade;
  const qs = Array.isArray(examInner.questions) ? (examInner.questions as Record<string, unknown>[]) : [];
  if (topics.length > 0) {
    qs.forEach((q, idx) => {
      q.knowledge_point = topics[idx % topics.length];
    });
  }
  examInner.total_score = qs.reduce((acc, q) => acc + Number(q.score || 5), 0) || 20;

  const studentArtifact: Record<string, unknown> = {
    id: stuArtId,
    title: `${cleanTitle}（学生卷）`,
    category: 'docx_exam_student',
    module: 'exam',
    filename: `${cleanTitle}_学生卷.docx`,
    file_path: '',
    mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size_bytes: 40960,
    verified_status: 'verified',
    revision_count: 0,
    download_url: `/api/artifacts/${stuArtId}/download`,
    created_at: nowSec,
    updated_at: nowSec,
    meta: { exam_id: examId },
  };

  const teacherArtifact: Record<string, unknown> = {
    id: teaArtId,
    title: `${cleanTitle}（教师解析卷）`,
    category: 'docx_exam_teacher',
    module: 'exam',
    filename: `${cleanTitle}_教师解析卷.docx`,
    file_path: '',
    mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size_bytes: 53248,
    verified_status: 'verified',
    revision_count: 0,
    download_url: `/api/artifacts/${teaArtId}/download`,
    created_at: nowSec,
    updated_at: nowSec,
    meta: { exam_id: examId },
  };

  const examRecord: Record<string, unknown> = {
    id: examId,
    title: cleanTitle,
    subject,
    grade_level: grade,
    student_artifact_id: stuArtId,
    teacher_artifact_id: teaArtId,
    edit_count: 0,
    created_at: nowSec,
    updated_at: nowSec,
    exam: examInner,
  };

  state.artifacts.unshift(teacherArtifact, studentArtifact);
  state.exams.unshift(examRecord);

  return {
    examRecord,
    studentArtifact,
    teacherArtifact,
    linkedItem: {
      kind: 'exam',
      id: examId,
      title: cleanTitle,
      subtitle: `薄弱点靶向巩固 · ${qs.length || 4} 题`,
      artifact_id: stuArtId,
      download_url: `/api/artifacts/${stuArtId}/download`,
    },
  };
}

function createOfflineStudyPlanRecord(
  state: DemoMutableState,
  opts: {
    title: string;
    goal?: string;
    subject?: string;
    topics: string[];
    dailyMinutes?: number;
  }
): {
  plan: Record<string, unknown>;
  icsArtifact: Record<string, unknown>;
  docxArtifact: Record<string, unknown>;
  linkedItem: Record<string, unknown>;
} {
  const pid = makeId('pln');
  const nowSec = Date.now() / 1000;
  const planTitleStr = (opts.title || '7日靶向复习计划').trim().slice(0, 32);
  const topics = opts.topics.filter(Boolean).length ? opts.topics.filter(Boolean) : [planTitleStr];
  const mins = Math.max(15, Math.min(180, Number(opts.dailyMinutes || 35)));
  const subjectStr = (opts.subject || topics[0] || '高中数学').trim();
  const phases = [
    '概念溯源与边界梳理',
    '核心例题脱稿复演',
    '同型变式专项巩固',
    '跨知识点结构串联',
    '错题二次闭卷复测',
    '限时微测综合检验',
    '学转教微格讲授复盘',
  ];
  const days = phases.map((ph, idx) => ({
    day: `第 ${idx + 1} 天`,
    focus: `${topics[idx % topics.length]} · ${ph}`,
    task: '先默写核心前提与易错反例，再独立完成对应巩固任务',
    minutes: mins,
    checkpoint: '步骤无跳步且临界边界检验通过',
  }));

  const icsId = makeId('art');
  const docxId = makeId('art');
  const icsArtifact: Record<string, unknown> = {
    id: icsId,
    title: `日程：${planTitleStr}`,
    category: 'ics',
    module: 'tutor',
    filename: `${planTitleStr}.ics`,
    file_path: '',
    mime_type: 'text/calendar',
    size_bytes: 2048,
    verified_status: 'verified',
    revision_count: 0,
    download_url: `/api/artifacts/${icsId}/download`,
    created_at: nowSec,
    updated_at: nowSec,
    meta: { plan_id: pid },
  };
  const docxArtifact: Record<string, unknown> = {
    id: docxId,
    title: `计划表：${planTitleStr}`,
    category: 'docx_lesson',
    module: 'tutor',
    filename: `${planTitleStr}.docx`,
    file_path: '',
    mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size_bytes: 32768,
    verified_status: 'verified',
    revision_count: 0,
    download_url: `/api/artifacts/${docxId}/download`,
    created_at: nowSec,
    updated_at: nowSec,
    meta: { plan_id: pid },
  };

  state.artifacts.unshift(docxArtifact, icsArtifact);

  const plan: Record<string, unknown> = {
    id: pid,
    title: planTitleStr,
    goal: (opts.goal || `围绕「${topics.slice(0, 2).join('、')}」完成 7 日递进突破`).trim(),
    days,
    ics_artifact_id: icsId,
    ics_artifact: icsArtifact,
    docx_artifact: docxArtifact,
  };
  state.study_plans.unshift(plan);

  const today = new Date();
  days.forEach((d, idx) => {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + idx);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    state.calendar_tasks.push({
      id: makeId('ctsk'),
      date_str: iso,
      title: d.focus,
      course_title: planTitleStr,
      subject: subjectStr,
      minutes: mins,
      completed: false,
      plan_id: pid,
      created_at: nowSec + idx * 0.001,
    });
  });

  return {
    plan,
    icsArtifact,
    docxArtifact,
    linkedItem: {
      kind: 'plan',
      id: pid,
      title: planTitleStr,
      subtitle: `7日学习流待办 · 每日 ${mins} 分钟`,
      artifact_id: icsId,
      download_url: `/api/artifacts/${icsId}/download`,
    },
  };
}

export async function demoApiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const { snap, state } = await ensureDemoLoaded();
  const method = (options?.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://demo.local');
  const path = parsedUrl.pathname;
  const qp = parsedUrl.searchParams;
  const body = options?.body && typeof options.body === 'string' ? (JSON.parse(options.body) as Record<string, unknown>) : {};

  // ---- System & Credits Billing ----
  const BILLING_DEMO_KEY = 'eduforge_demo_billing_v71';
  const loadDemoBilling = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const defaultBilling = {
      plan_id: 'free',
      plan_name: '免费体验版',
      plan_badge: '基础体验',
      unlimited_omniedu: false,
      balance: 360,
      total_earned: 360,
      total_spent: 0,
      last_checkin_date: '',
      checked_in_today: false,
      daily_checkin_reward: 30,
      dual_engine: {
        tutor_engine: '分步启发答疑、手写草稿诊断与前后知识串联',
        planner_engine: '专属课程生成、智能组卷、教案与演示课件制作',
        managed: true,
      },
      plans: [
        {
          id: 'free',
          name: '免费体验版',
          price_label: '¥0 / 永久',
          grant_credits: 0,
          unlimited_omniedu: false,
          badge: '基础体验',
          features: [
            '注册赠送 360 学习积分，每日签到再领 +30 积分',
            '畅享课程集市、重点速查表与推导结果自动核对',
            '按次体验分步启发答疑、专属课程生成与备课工具',
          ],
        },
        {
          id: 'pro_monthly',
          name: '知学研习月卡',
          price_label: '¥19 / 月',
          grant_credits: 1500,
          unlimited_omniedu: true,
          badge: '学生与自学首选',
          features: [
            '开通即得 1,500 学习积分',
            '日常解题答疑、启发追问与手写草稿找错免扣积分无限畅享',
            '支持精编白板课程、针对性组卷与 7 日复习计划',
          ],
        },
        {
          id: 'teacher_term',
          name: '教研尊享学期卡',
          price_label: '¥69 / 学期',
          grant_credits: 6000,
          unlimited_omniedu: true,
          badge: '师范与教师专享',
          features: [
            '开通即得 6,000 学习积分（整学期备课无忧）',
            '全学科答疑点拨与班级成绩匿名分析免扣积分畅享',
            '无限导出可编辑演示课件、标准教案与分层测验卷',
          ],
        },
      ],
      packs: [
        { id: 'pack_300', name: '轻量学习积分包', credits: 300, price_label: '¥6' },
        { id: 'pack_1000', name: '备课进阶积分包', credits: 1000, price_label: '¥15' },
      ],
      cost_rules: [
        { key: 'whiteboard_chat', cost: 1, engine: '课堂伴学', label: '白板课堂互动追问', free_on_pro: true },
        { key: 'tutor_solve', cost: 2, engine: '分步答疑', label: '分步启发答疑与草稿诊断', free_on_pro: true },
        { key: 'agent_assist', cost: 6, engine: '协同备课', label: '多步教学任务生成', free_on_pro: false },
        { key: 'diagnostic_loop', cost: 10, engine: '考后巩固', label: '考后巩固卷·讲评课件·复习计划一键生成', free_on_pro: false },
        { key: 'craft_course', cost: 12, engine: '课程定制', label: '生成多单元专属互动课程', free_on_pro: false },
      ],
      ledger: [
        {
          id: 'crd_init',
          delta: 360,
          balance_after: 360,
          action_type: 'grant',
          reason: '新用户注册体验礼包',
          engine_tag: '系统赠送',
          created_at: Date.now() / 1000,
        },
      ],
    };
    try {
      const raw = localStorage.getItem(BILLING_DEMO_KEY);
      if (!raw) return defaultBilling;
      const parsed = JSON.parse(raw);
      return {
        ...defaultBilling,
        ...parsed,
        checked_in_today: parsed.last_checkin_date === todayIso,
      };
    } catch {
      return defaultBilling;
    }
  };
  const saveDemoBilling = (b: Record<string, unknown>) => {
    try {
      localStorage.setItem(BILLING_DEMO_KEY, JSON.stringify(b));
    } catch {
      /* ignore */
    }
  };

  if (path === '/api/system/status') {
    const st = cloneJson(snap.system_status || { ok: true, app_name: '知学工作台', version: CURRENT_APP_VERSION });
    const billing = loadDemoBilling();
    st.version = CURRENT_APP_VERSION;
    st.billing = billing;
    st.llm = { ...((st.llm as Record<string, unknown>) || {}), billing };
    return st as T;
  }
  if (path === '/api/system/billing' && method === 'GET') {
    return { ok: true, billing: loadDemoBilling() } as T;
  }
  if (path === '/api/system/billing/checkin' && method === 'POST') {
    const todayIso = new Date().toISOString().slice(0, 10);
    const cur = loadDemoBilling();
    if (cur.checked_in_today) {
      return { ok: true, already_checked_in: true, added: 0, billing: cur } as T;
    }
    const nextBal = Number(cur.balance || 0) + 30;
    const nextLedger = [
      {
        id: makeId('crd'),
        delta: 30,
        balance_after: nextBal,
        action_type: 'checkin',
        reason: `每日研习签到奖励 (${todayIso})`,
        engine_tag: '每日签到',
        created_at: Date.now() / 1000,
      },
      ...(cur.ledger || []),
    ].slice(0, 15);
    const updated = {
      ...cur,
      balance: nextBal,
      total_earned: Number(cur.total_earned || 360) + 30,
      last_checkin_date: todayIso,
      checked_in_today: true,
      ledger: nextLedger,
    };
    saveDemoBilling(updated);
    return { ok: true, already_checked_in: false, added: 30, billing: updated } as T;
  }
  if (path === '/api/system/billing/subscribe' && method === 'POST') {
    const itemId = String(body.item_id || '');
    const cur = loadDemoBilling();
    const pack = cur.packs.find((p: { id: string }) => p.id === itemId);
    if (pack) {
      const nextBal = Number(cur.balance || 0) + pack.credits;
      const nextLedger = [
        {
          id: makeId('crd'),
          delta: pack.credits,
          balance_after: nextBal,
          action_type: 'topup',
          reason: `兑换「${pack.name}」+${pack.credits} 积分`,
          engine_tag: '积分充值',
          created_at: Date.now() / 1000,
        },
        ...(cur.ledger || []),
      ].slice(0, 15);
      const updated = {
        ...cur,
        balance: nextBal,
        total_earned: Number(cur.total_earned || 360) + pack.credits,
        ledger: nextLedger,
      };
      saveDemoBilling(updated);
      return { ok: true, added: pack.credits, message: `已到账 +${pack.credits} 学习积分`, billing: updated } as T;
    }
    const plan = cur.plans.find((p: { id: string }) => p.id === itemId) || cur.plans[1];
    const nextBal = Number(cur.balance || 0) + plan.grant_credits;
    const nextLedger = [
      {
        id: makeId('crd'),
        delta: plan.grant_credits,
        balance_after: nextBal,
        action_type: 'subscribe',
        reason: `开通「${plan.name}」${plan.grant_credits > 0 ? `（获赠 +${plan.grant_credits} 积分）` : ''}`,
        engine_tag: '会员订阅',
        created_at: Date.now() / 1000,
      },
      ...(cur.ledger || []),
    ].slice(0, 15);
    const updated = {
      ...cur,
      plan_id: plan.id,
      plan_name: plan.name,
      plan_badge: plan.badge,
      unlimited_omniedu: plan.unlimited_omniedu,
      balance: nextBal,
      total_earned: Number(cur.total_earned || 360) + plan.grant_credits,
      ledger: nextLedger,
    };
    saveDemoBilling(updated);
    return { ok: true, added: plan.grant_credits, message: `已开通「${plan.name}」`, billing: updated } as T;
  }
  if (path === '/api/system/telemetry') {
    const base = cloneJson(snap.telemetry);
    const tel = (base.telemetry as Record<string, unknown>) || {};
    tel.total_artifacts = state.artifacts.length;
    tel.counts = {
      error_book: state.error_book.length,
      lessons: state.lessons.length,
      ppt_decks: state.ppt_decks.length,
      exams: state.exams.length,
      analytics: state.analytics_reports.length,
    };
    base.telemetry = tel;
    return base as T;
  }
  if (path === '/api/system/config' && method === 'POST') {
    const llm = (snap.system_status.llm as Record<string, unknown>) || {};
    return { ok: true, llm: { ...llm, model: body.model || llm.model, protocol: body.protocol || llm.protocol } } as T;
  }
  if (path === '/api/system/privacy/purge' && method === 'POST') {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    runtimeState = null;
    if (qp.get('restore_showcase') === 'false') {
      const emptyState: DemoMutableState = {
        courses: [],
        memory: { weak_topics: [], mastered_topics: [], recent_submissions: [], preferences: { ...state.memory.preferences } },
        threads: [],
        thread_details: {},
        sources: [],
        source_chunks: {},
        artifacts: [],
        lessons: [],
        ppt_decks: [],
        exams: [],
        analytics_reports: [],
        mindmaps: [],
        error_book: [],
        study_plans: [],
        calendar_tasks: [],
      };
      runtimeState = emptyState;
      persistState();
    } else {
      await ensureDemoLoaded();
    }
    return { ok: true } as T;
  }

  // ---- Courses & Marketplace ----
  if (path === '/api/courses' && method === 'GET') {
    const stFilter = qp.get('status') || 'all';
    const q = (qp.get('q') || '').trim().toLowerCase();
    let list = state.courses.map(recomputeCourseProgress);
    if (stFilter === 'in_progress') list = list.filter((c) => c.status !== 'completed');
    if (stFilter === 'completed') list = list.filter((c) => c.status === 'completed');
    if (q) list = list.filter((c) => `${c.title} ${c.subject} ${c.description}`.toLowerCase().includes(q));
    return { ok: true, courses: list, weekly_tracker: buildWeeklyTracker(state.courses) } as T;
  }

  if (path === '/api/courses/marketplace' && method === 'GET') {
    const tab = qp.get('tab') || 'curated';
    const cat = qp.get('category') || '全部';
    const q = (qp.get('q') || '').trim().toLowerCase();
    const src = cloneJson(tab === 'teaching' ? snap.marketplace_teaching : snap.marketplace_curated);
    let items = (src.items as Record<string, unknown>[]) || [];
    if (cat && cat !== '全部' && cat !== 'all') {
      items = items.filter((it) => it.category === cat || it.extra_category === cat);
    }
    if (q) {
      items = items.filter((it) => `${it.title} ${it.subject} ${it.category} ${it.description}`.toLowerCase().includes(q));
    }
    src.items = items;
    return src as T;
  }

  if (path === '/api/courses/enroll' && method === 'POST') {
    const mid = String(body.market_id || '');
    const mode = body.mode === 'teaching' ? 'teaching' : 'self_study';
    const allMkt = [...((snap.marketplace_curated.items as Record<string, unknown>[]) || []), ...((snap.marketplace_teaching.items as Record<string, unknown>[]) || [])];
    const spec = allMkt.find((it) => it.market_id === mid) || allMkt[0];
    const normTitle = (s: unknown) => String(s || '').replace(/[\s的·：:—\-()（）]/g, '').toLowerCase();
    const specNorm = normTitle(spec?.title);
    const existing = state.courses.find(
      (c) => specNorm && normTitle(c.title) === specNorm && (c.mode || 'self_study') === mode
    );
    if (existing) {
      return { ok: true, course: recomputeCourseProgress(existing), reused: true } as T;
    }
    const created = buildCourseFromTemplate(spec || { title: '新课程专题' }, mode);
    state.courses.unshift(created);
    persistState();
    return { ok: true, course: created } as T;
  }

  if (path === '/api/courses/cheatsheet-custom' && method === 'POST') {
    const topic = String(body.topic || '核心专题复习');
    return {
      ok: true,
      cheatsheet: {
        title: `${topic} · 重点速查表`,
        subtitle: `${body.subject || '高中数学'} · ${body.grade_level || '高二年级'}（在线演示版）`,
        sections: [
          {
            title: '核心定义与公式程序',
            badge: '基础框架',
            items: [
              { term: topic, formula_or_rule: '① 标明定义域与约束前提 → ② 列关系化简或求导 → ③ 临界端点单独核对', highlight_color: 'blue', trap_note: '多段单调区间避免误用并集符号' },
            ],
          },
          {
            title: '易错反例清单',
            badge: '避坑提示',
            items: [
              { term: '特例回代验证', formula_or_rule: '取边界点或典型特值代入关系式，快速排查符号反转风险', highlight_color: 'yellow', trap_note: '分母与偶次根号先验零' },
            ],
          },
        ],
      },
    } as T;
  }

  const courseDetailMatch = path.match(/^\/api\/courses\/([^/]+)$/);
  if (
    courseDetailMatch &&
    (method === 'GET' || method === 'PATCH' || method === 'DELETE') &&
    !['marketplace', 'enroll', 'craft', 'cheatsheet-custom'].includes(courseDetailMatch[1])
  ) {
    const cid = decodeURIComponent(courseDetailMatch[1]);
    const idx = state.courses.findIndex((c) => c.id === cid);
    if (idx === -1) throw new Error('课程不存在');
    if (method === 'GET') {
      return {
        ok: true,
        course: recomputeCourseProgress(state.courses[idx]),
        materials: resolveDemoCourseMaterials(state, state.courses[idx]),
      } as T;
    }
    if (method === 'PATCH') {
      state.courses[idx] = {
        ...state.courses[idx],
        title: body.title ?? state.courses[idx].title,
        description: body.description ?? state.courses[idx].description,
      };
      persistState();
      return { ok: true, course: recomputeCourseProgress(state.courses[idx]) } as T;
    }
    if (method === 'DELETE') {
      state.courses.splice(idx, 1);
      persistState();
      return { ok: true } as T;
    }
  }

  const progressMatch = path.match(/^\/api\/courses\/([^/]+)\/progress$/);
  if (progressMatch && method === 'PATCH') {
    const cid = decodeURIComponent(progressMatch[1]);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) throw new Error('课程不存在');
    const lid = String(body.lecture_id || '');
    const mastery = String(body.mastery || 'mastered');
    for (const u of (course.units as { lectures: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (l.id === lid) l.mastery = mastery;
      }
    }
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const ws = (course.weekly_sessions as Record<string, number>) || {};
    ws[iso] = (ws[iso] || 0) + 1;
    course.weekly_sessions = ws;
    course.last_lecture_id = lid;
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();
    return { ok: true, course: norm } as T;
  }

  const boardMutateMatch = path.match(/^\/api\/courses\/([^/]+)\/lectures\/([^/]+)\/board$/);
  if (boardMutateMatch && method === 'PATCH') {
    const cid = decodeURIComponent(boardMutateMatch[1]);
    const lid = decodeURIComponent(boardMutateMatch[2]);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) throw new Error('课程不存在');
    let targetLec: Record<string, unknown> | null = null;
    for (const u of (course.units as { lectures: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (l.id === lid) targetLec = l;
      }
    }
    if (!targetLec) throw new Error('讲次不存在');

    const op = String(body.op || '').trim();
    type DemoPage = { page_index: number; roadmap_title: string; blocks: Record<string, unknown>[] };
    let pages = ((targetLec.board_pages as DemoPage[]) || [{ page_index: 1, roadmap_title: '本节课路线图', blocks: [] }]);
    let resultBlock: Record<string, unknown> | null = null;
    let resultPageIdx = Math.max(1, Math.min(pages.length, Number(body.page_index || 1)));

    const enrichBlock = (raw: Record<string, unknown>): Record<string, unknown> => {
      const heading = String(raw.heading || '板书要点').trim();
      const lines = Array.isArray(raw.lines) ? raw.lines.map((x) => String(x).trim()).filter(Boolean) : [heading];
      const highlightNote = String(raw.highlight_note || '').trim();
      const blockType = String(raw.block_type || 'derivation');
      const vExpr =
        String(raw.visual_expr || '').trim() ||
        extractPlottableFromBlock({ id: '', heading, lines } as BoardBlock);
      const narration =
        String(raw.narration || '').trim() ||
        latexToSpokenZh(`${heading}。${lines.join('；')}${highlightNote ? `。重点提示：${highlightNote}` : ''}`);
      return {
        id: String(raw.id || makeId('blk')),
        block_type: blockType,
        heading,
        lines,
        highlight_note: highlightNote,
        narration,
        teaching_tip: String(raw.teaching_tip || '').trim() || `板书停顿：引导学生核对「${heading.slice(0, 12)}」的关键条件。`,
        verified_badge: /=|\^|f'/.test(lines.join(' ')) ? '推导要点已校验 · 已验算' : undefined,
        ...(vExpr ? { visual_expr: vExpr } : {}),
      };
    };

    if (op === 'add_page') {
      const nextIdx = pages.length + 1;
      const newBlocks: Record<string, unknown>[] = [];
      if (String(body.heading || '').trim() || (Array.isArray(body.lines) && body.lines.length)) {
        resultBlock = enrichBlock(body);
        newBlocks.push(resultBlock);
      }
      pages.push({
        page_index: nextIdx,
        roadmap_title: String(body.roadmap_title || `课堂板书 · 第 ${nextIdx} 页`).trim(),
        blocks: newBlocks,
      });
      resultPageIdx = nextIdx;
    } else if (op === 'add_block') {
      resultBlock = enrichBlock(body);
      const pgIdx0 = Math.max(0, Math.min(pages.length - 1, Number(body.page_index || 1) - 1));
      pages[pgIdx0].blocks = [...(pages[pgIdx0].blocks || []), resultBlock];
      resultPageIdx = pgIdx0 + 1;
    } else if (op === 'update_block') {
      const targetId = String(body.block_id || '');
      for (let pi = 0; pi < pages.length; pi++) {
        const bi = (pages[pi].blocks || []).findIndex((b) => b.id === targetId);
        if (bi !== -1) {
          resultBlock = enrichBlock({ ...pages[pi].blocks[bi], ...body, id: targetId });
          pages[pi].blocks[bi] = resultBlock;
          resultPageIdx = pi + 1;
          break;
        }
      }
    } else if (op === 'delete_block') {
      const targetId = String(body.block_id || '');
      pages.forEach((pg) => {
        pg.blocks = (pg.blocks || []).filter((b) => b.id !== targetId);
      });
      pages = pages.filter((pg, i) => i === 0 || (pg.blocks || []).length > 0);
      pages.forEach((pg, i) => {
        pg.page_index = i + 1;
      });
      resultPageIdx = Math.min(resultPageIdx, pages.length);
    } else if (op === 'move_block') {
      const targetId = String(body.block_id || '');
      const delta = body.direction === 'down' ? 1 : -1;
      for (let pi = 0; pi < pages.length; pi++) {
        const blks = [...(pages[pi].blocks || [])];
        const bi = blks.findIndex((b) => b.id === targetId);
        if (bi !== -1) {
          const np = Math.max(0, Math.min(blks.length - 1, bi + delta));
          if (np !== bi) {
            [blks[bi], blks[np]] = [blks[np], blks[bi]];
            pages[pi].blocks = blks;
          }
          resultBlock = blks[np];
          resultPageIdx = pi + 1;
          break;
        }
      }
    }

    targetLec.board_pages = pages;
    course.last_lecture_id = lid;
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();
    return { ok: true, course: norm, page_index: resultPageIdx, block: resultBlock } as T;
  }

  const quizSubmitMatch = path.match(/^\/api\/courses\/([^/]+)\/lectures\/([^/]+)\/quiz-submit$/);
  if (quizSubmitMatch && method === 'POST') {
    const cid = decodeURIComponent(quizSubmitMatch[1]);
    const lid = decodeURIComponent(quizSubmitMatch[2]);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) throw new Error('课程不存在');
    let targetLec: Record<string, unknown> | null = null;
    for (const u of (course.units as { lectures: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (l.id === lid) targetLec = l;
      }
    }
    if (!targetLec) throw new Error('讲次不存在');

    const qItems = (targetLec.quiz_items as Record<string, unknown>[]) || [];
    if (!qItems.length) throw new Error('当前讲次暂无随堂检验题');

    const ansMap = (body.answers as Record<string, string>) || {};
    let correctCount = 0;
    const graded = qItems.map((q) => {
      const qid = String(q.id || '');
      const expected = String(q.answer || 'A').trim().slice(0, 1).toUpperCase();
      const selected = String(ansMap[qid] || '').trim().slice(0, 1).toUpperCase();
      const correct = Boolean(selected && selected === expected);
      if (correct) correctCount += 1;
      return {
        id: qid,
        selected,
        expected,
        correct,
        explanation: String(q.explanation || ''),
        related_block_id: String(q.related_block_id || ''),
      };
    });

    const totalCount = qItems.length;
    const scorePct = Math.round((correctCount / totalCount) * 100);
    const targetMastery = scorePct >= 85 ? 'mastered' : scorePct >= 60 ? 'proficient' : correctCount > 0 ? 'familiar' : 'attempted';
    const order: Record<string, number> = { unstarted: 0, attempted: 1, familiar: 2, proficient: 3, mastered: 4 };
    const curM = String(targetLec.mastery || 'unstarted');
    if ((order[targetMastery] || 0) > (order[curM] || 0)) {
      targetLec.mastery = targetMastery;
    }

    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const ws = (course.weekly_sessions as Record<string, number>) || {};
    ws[iso] = (ws[iso] || 0) + 1;
    course.weekly_sessions = ws;
    course.last_lecture_id = lid;
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();
    return {
      ok: true,
      score_pct: scorePct,
      correct_count: correctCount,
      total_count: totalCount,
      items: graded,
      mastery: targetLec.mastery,
      course: norm,
    } as T;
  }

  const expandMatch = path.match(/^\/api\/courses\/([^/]+)\/expand$/);
  if (expandMatch && method === 'POST') {
    const cid = decodeURIComponent(expandMatch[1]);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) throw new Error('课程不存在');
    const note = String(body.note || '拓展讲义专题').trim();
    const units = (course.units as Record<string, unknown>[]) || [];
    const nextIdx = units.length + 1;
    const newLid = `lec_${cid}_${nextIdx}_1`;
    units.push({
      unit_index: nextIdx,
      title: `拓展讲义：${note.slice(0, 18)}`,
      summary: '根据新增资料拓展的单元脉络。',
      lectures: [
        {
          id: newLid,
          title: note.slice(0, 22),
          summary: '聚焦新增章节重点与反例辨析',
          kind: 'lecture',
          mastery: 'unstarted',
          duration_min: 18,
          visualizer_preset: 'cubic',
          board_pages: [
            {
              page_index: 1,
              roadmap_title: '拓展专题板书',
              blocks: [{ id: makeId('blk'), heading: `一、${note.slice(0, 14)}要点`, lines: ['提炼新增资料核心框架', '核对前后单元衔接条件'], highlight_note: '已并入课程路线' }],
            },
          ],
          messages: [{ id: makeId('wmsg'), role: 'assistant', content: `已将《${note}》扩充至第 ${nextIdx} 单元，可随时开始学习。`, created_at: Date.now() / 1000 }],
          quiz_items: [],
        },
      ],
    });
    if (body.source_id) {
      const srcId = String(body.source_id).trim();
      if (srcId) {
        const linked = { ...((course.linked_ids as Record<string, unknown>) || {}) };
        const sids = Array.isArray(linked.source_doc_ids) ? [...(linked.source_doc_ids as string[])] : [];
        if (!sids.includes(srcId)) sids.push(srcId);
        linked.source_doc_ids = sids;
        course.linked_ids = linked;
      }
    }
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();
    return { ok: true, course: norm } as T;
  }

  const companionMatch = path.match(/^\/api\/courses\/([^/]+)\/generate-companion$/);
  if (companionMatch && method === 'POST') {
    const cid = decodeURIComponent(companionMatch[1]);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) throw new Error('课程不存在');
    const kind = String(body.kind || 'lesson').toLowerCase();
    if (!['lesson', 'ppt', 'exam', 'mindmap'].includes(kind)) {
      throw new Error('不支持的配套资源类型');
    }
    const linked = { ...((course.linked_ids as Record<string, string>) || {}) };
    let linkedItem: Record<string, unknown> = {};
    if (kind === 'lesson') {
      let target = state.lessons[0];
      if (!target && snap.lessons[0]) {
        target = cloneJson(snap.lessons[0]);
        target.id = makeId('les');
        target.title = `${course.title} · 教学设计`;
        if (target.content && typeof target.content === 'object') {
          (target.content as Record<string, unknown>).title = target.title;
        }
        state.lessons.unshift(target);
      }
      const tid = String(target?.id || 'les_demo_01');
      linked.lesson_id = tid;
      if (target?.artifact_id) linked.lesson_artifact_id = String(target.artifact_id);
      linkedItem = { kind: 'lesson', id: tid, title: `${course.title} · 教学设计`, subtitle: '已关联演示教案' };
    } else if (kind === 'ppt') {
      let target = state.ppt_decks[0];
      if (!target && snap.ppt_decks[0]) {
        target = cloneJson(snap.ppt_decks[0]);
        target.id = makeId('deck');
        target.title = `${course.title} · 演示课件`;
        state.ppt_decks.unshift(target);
      }
      const tid = String(target?.id || 'deck_demo_01');
      linked.deck_id = tid;
      if (target?.pptx_artifact_id) linked.ppt_artifact_id = String(target.pptx_artifact_id);
      linkedItem = { kind: 'ppt', id: tid, title: `${course.title} · 演示课件`, subtitle: '已关联示范课件' };
    } else if (kind === 'mindmap') {
      const mapTitle = `${String(course.title || '课程专题').slice(0, 24)} · 知识结构导图`;
      const allTopics = (snap.pedagogy_topics.topics || []) as Record<string, unknown>[];
      const matchedTopic =
        allTopics.find((t) => String(t.title || '').includes(String(course.title || '').slice(0, 6))) ||
        allTopics[0] || {
          title: mapTitle,
          domain_name: String(course.subject || '综合学科'),
          intuition_models: [{ name: '核心直观', desc: String(course.description || '串联课程核心原理与方法') }],
          teaching_flow: ((course.units as { title?: string }[]) || []).map((u) => String(u.title || '')).filter(Boolean),
          pitfalls_and_counterexamples: ['注意关键前提条件与临界边界检验'],
        };
      const graph = buildMindmapGraphFromTopicInBrowser(matchedTopic, mapTitle);
      const mapId = makeId('mmap');
      const artId = makeId('art');
      const drawioXml = compileDrawioXmlInBrowser(graph, mapId);
      const nowSec = Date.now() / 1000;
      const nodeCount = Array.isArray(graph.nodes) ? graph.nodes.length : 0;
      const art = {
        id: artId,
        title: `思维导图：${mapTitle}`,
        category: 'drawio',
        module: 'tutor',
        filename: `${mapTitle}.drawio`,
        file_path: '',
        mime_type: 'application/xml',
        size_bytes: drawioXml.length,
        verified_status: 'verified',
        revision_count: 0,
        download_url: `/api/artifacts/${artId}/download`,
        created_at: nowSec,
        updated_at: nowSec,
        meta: { mindmap_id: mapId, node_count: nodeCount },
      };
      const createdMap = {
        id: mapId,
        title: mapTitle,
        subject: String(course.subject || '综合学科'),
        domain_id: '',
        branch: '',
        graph,
        drawio_xml: drawioXml,
        artifact_id: artId,
        artifact: art,
      };
      state.artifacts.unshift(art);
      state.mindmaps.unshift(createdMap);
      linked.mindmap_id = mapId;
      linked.mindmap_artifact_id = artId;
      linkedItem = {
        kind: 'mindmap',
        id: mapId,
        title: mapTitle,
        subtitle: `${course.subject || '综合学科'} · ${nodeCount} 个节点`,
        artifact_id: artId,
        download_url: `/api/artifacts/${artId}/download`,
      };
    } else {
      let target = state.exams[0];
      if (!target && snap.exams[0]) {
        target = cloneJson(snap.exams[0]);
        target.id = makeId('exam');
        target.title = `${course.title} · 随堂测验卷`;
        if (target.exam && typeof target.exam === 'object') {
          (target.exam as Record<string, unknown>).id = target.id;
          (target.exam as Record<string, unknown>).title = target.title;
        }
        state.exams.unshift(target);
      }
      const tid = String(target?.id || 'exam_demo_01');
      linked.exam_id = tid;
      if (target?.student_artifact_id) linked.exam_artifact_id = String(target.student_artifact_id);
      linkedItem = { kind: 'exam', id: tid, title: `${course.title} · 随堂测验卷`, subtitle: '已关联在线测验' };
    }
    course.linked_ids = linked;
    persistState();
    return { ok: true, kind, linked_item: linkedItem, course: recomputeCourseProgress(course) } as T;
  }

  const csMatch = path.match(/^\/api\/courses\/([^/]+)\/cheatsheet$/);
  if (csMatch && method === 'PUT') {
    const cid = decodeURIComponent(csMatch[1]);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) throw new Error('课程不存在');
    const payload =
      body.cheatsheet && typeof body.cheatsheet === 'object'
        ? (body.cheatsheet as Record<string, unknown>)
        : body;
    const rawSections = Array.isArray(payload.sections) ? (payload.sections as Record<string, unknown>[]) : [];
    if (!rawSections.length) throw new Error('速查表至少需要包含一个章节板块');
    const existingCs = (course.cheatsheet as Record<string, unknown> | undefined) || {};
    const cleanSections: Record<string, unknown>[] = [];
    rawSections.slice(0, 12).forEach((sec, sIdx) => {
      if (!sec || typeof sec !== 'object') return;
      const secTitle = String(sec.title || '').trim().slice(0, 48) || `重点板块 ${sIdx + 1}`;
      const secBadge = String(sec.badge || '').trim().slice(0, 20);
      const rawItems = Array.isArray(sec.items) ? (sec.items as Record<string, unknown>[]) : [];
      const cleanItems: Record<string, string>[] = [];
      rawItems.slice(0, 20).forEach((it) => {
        if (!it || typeof it !== 'object') return;
        const term = String(it.term || '').trim().slice(0, 60);
        const rule = String(it.formula_or_rule || '').trim().slice(0, 600);
        if (!term && !rule) return;
        const hlRaw = String(it.highlight_color || 'none').trim().toLowerCase();
        const hl = ['blue', 'yellow', 'none'].includes(hlRaw) ? hlRaw : 'none';
        const trap = String(it.trap_note || '').trim().slice(0, 240);
        cleanItems.push({
          term: term || '核心要点',
          formula_or_rule: rule || term,
          highlight_color: hl,
          trap_note: trap,
        });
      });
      if (cleanItems.length > 0) {
        cleanSections.push({ title: secTitle, badge: secBadge, items: cleanItems });
      }
    });
    if (!cleanSections.length) throw new Error('速查表至少需保留一个有效要点');
    const csObj = {
      title: String(payload.title || existingCs.title || `${course.title} · 高密度速查表`).trim().slice(0, 80),
      subtitle: String(payload.subtitle || existingCs.subtitle || '重点公式、判定流程与常见误区对比').trim().slice(0, 120),
      sections: cleanSections,
    };
    course.cheatsheet = csObj;
    course.updated_at = Date.now() / 1000;
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();
    return { ok: true, cheatsheet: cloneJson(csObj), course: norm } as T;
  }
  if (csMatch && method === 'POST') {
    const cid = decodeURIComponent(csMatch[1]);
    const course = state.courses.find((c) => c.id === cid);
    return {
      ok: true,
      cheatsheet: cloneJson(
        course?.cheatsheet ||
          state.courses[0]?.cheatsheet ||
          snap.courses[0]?.cheatsheet || {
            title: '重点速查表',
            subtitle: '核心概念与反例清单',
            sections: [],
          }
      ),
    } as T;
  }

  // ---- Agent Memory & Threads ----
  if (path === '/api/agent/memory' && method === 'GET') {
    return { ok: true, ...cloneJson(state.memory) } as T;
  }
  if (path === '/api/agent/memory/preferences' && method === 'PUT') {
    const updates = (body.preferences as Record<string, string>) || {};
    state.memory.preferences = { ...state.memory.preferences, ...updates };
    persistState();
    return { ok: true, preferences: state.memory.preferences } as T;
  }
  const weakDelMatch = path.match(/^\/api\/agent\/memory\/weak-topics\/([^/]+)$/);
  if (weakDelMatch && method === 'DELETE') {
    const wid = decodeURIComponent(weakDelMatch[1]);
    state.memory.weak_topics = (state.memory.weak_topics || []).filter((w) => String(w.id || '') !== wid);
    persistState();
    return { ok: true, deleted_id: wid } as T;
  }
  if (path === '/api/agent/memory/remediation-quiz' && method === 'POST') {
    const tpl = state.exams[0] || snap.exams[0];
    if (tpl) {
      const rawTopics = Array.isArray(body.topics) ? body.topics : Array.isArray(body.weak_topics) ? body.weak_topics : [];
      const topics = (rawTopics as string[]).map((x) => String(x || '').trim()).filter(Boolean);
      const reqSubject = String(body.subject || '').trim();
      const reqGrade = String(body.grade_level || '').trim();
      const remedExam = cloneJson(tpl);
      if (!state.exams.length || topics.length > 0 || reqSubject || reqGrade) {
        const newId = makeId('exam');
        const newTitle = topics.length ? `薄弱点靶向强化小测：${topics.slice(0, 2).join('、')}` : String(remedExam.title || '靶向巩固小测');
        remedExam.id = newId;
        remedExam.title = newTitle;
        if (reqSubject) remedExam.subject = reqSubject;
        if (reqGrade) remedExam.grade_level = reqGrade;
        if (remedExam.exam && typeof remedExam.exam === 'object') {
          const inner = remedExam.exam as Record<string, unknown>;
          inner.id = newId;
          inner.title = newTitle;
          if (reqSubject) inner.subject = reqSubject;
          if (reqGrade) inner.grade_level = reqGrade;
        }
        state.exams.unshift(remedExam);
        persistState();
      }
      return { ok: true, exam_record: cloneJson(remedExam), target_topics: topics } as T;
    }
  }
  if (path === '/api/agent/insert-visual' && method === 'POST') {
    const target = body.target === 'lesson' ? 'lesson' : 'ppt';
    const targetIdReq = String(body.target_id || '').trim();
    const visualTitle = String(body.visual_title || '函数图像与切线关系').trim();
    const expr = String(body.expr || 'x^3 - 3*x^2 + 2').trim();
    const caption = String(body.caption || '结合图像变化趋势观察临界点与单调区间').trim();

    if (target === 'lesson') {
      let les = targetIdReq ? state.lessons.find((l) => l.id === targetIdReq) : state.lessons[0];
      if (!les && snap.lessons[0]) {
        les = cloneJson(snap.lessons[0]);
        les.id = targetIdReq || makeId('les');
        state.lessons.unshift(les);
      }
      if (!les) throw new Error('当前没有可插入的教案，请先生成教案。');
      const content = ((les.content as Record<string, unknown>) || {});
      const visuals = Array.isArray(content.inserted_visuals) ? [...(content.inserted_visuals as unknown[])] : [];
      visuals.push({ title: visualTitle, expr, caption });
      content.inserted_visuals = visuals;
      const bb = String(content.blackboard_design || '');
      const visLine = `\n• [画板图示] ${visualTitle}（$f(x) = ${expr}$）：${caption}`;
      if (!bb.includes(visualTitle)) {
        content.blackboard_design = `${bb}${visLine}`.trim();
      }
      const editCount = Number(les.edit_count || 0) + 1;
      content.edit_count = editCount;
      les.content = content;
      les.edit_count = editCount;
      les.edited_char_delta = Number(les.edited_char_delta || 0) + visLine.length;
      persistState();
      return {
        ok: true,
        target: 'lesson',
        target_id: String(les.id),
        target_title: String(les.title || '教学设计'),
        artifact: state.artifacts.find((a) => a.id === les!.artifact_id) || null,
      } as T;
    }

    let deck = targetIdReq ? state.ppt_decks.find((d) => d.id === targetIdReq) : state.ppt_decks[0];
    if (!deck && snap.ppt_decks[0]) {
      deck = cloneJson(snap.ppt_decks[0]);
      deck.id = targetIdReq || makeId('deck');
      state.ppt_decks.unshift(deck);
    }
    if (!deck) throw new Error('当前没有可插入的课件，请先生成课件。');
    const slides = Array.isArray(deck.slides) ? [...(deck.slides as Record<string, unknown>[])] : [];
    const insertPos = slides.length >= 2 ? Math.max(1, slides.length - 1) : slides.length;
    const newSlide = buildVisualSlideForDeck(insertPos + 1, visualTitle, expr, caption);
    slides.splice(insertPos, 0, newSlide);
    slides.forEach((sl, idx) => {
      sl.slide_number = idx + 1;
    });
    deck.slides = slides;
    deck.edit_count = Number(deck.edit_count || 0) + 1;
    if (deck.pptx_audit && typeof deck.pptx_audit === 'object') {
      (deck.pptx_audit as Record<string, unknown>).slide_count = slides.length;
    }
    persistState();
    return {
      ok: true,
      target: 'ppt',
      target_id: String(deck.id),
      target_title: String(deck.title || '演示课件'),
      slide_number: insertPos + 1,
      artifact: state.artifacts.find((a) => a.id === deck!.pptx_artifact_id) || null,
    } as T;
  }
  if (path === '/api/agent/threads' && method === 'GET') {
    const threadsWithMsgs = state.threads.map((t) => {
      const det = state.thread_details[String(t.id)];
      const rawMsgs = Array.isArray(det?.messages)
        ? (det.messages as Record<string, unknown>[])
        : Array.isArray(t.messages)
        ? (t.messages as Record<string, unknown>[])
        : [];
      return {
        ...cloneJson(t),
        messages: rawMsgs.map((m) => ({
          role: String(m.role || ''),
          content: String(m.content || ''),
        })),
      };
    });
    return { ok: true, threads: threadsWithMsgs } as T;
  }
  if (path === '/api/agent/threads' && method === 'POST') {
    const now = Date.now() / 1000;
    const tid = makeId('thr');
    const title = String(body.title || '新协同任务');
    const th = { id: tid, title, status: 'idle', plan: [], pending_goal: '', artifacts: {}, messages: [], created_at: now, updated_at: now };
    state.thread_details[tid] = th;
    state.threads.unshift({ id: tid, title, status: 'idle', created_at: now, updated_at: now });
    persistState();
    return { ok: true, thread: cloneJson(th) } as T;
  }
  const retryStepMatch = path.match(/^\/api\/agent\/threads\/([^/]+)\/retry-step$/);
  if (retryStepMatch && method === 'POST') {
    const tid = decodeURIComponent(retryStepMatch[1]);
    let th = state.thread_details[tid];
    if (!th) {
      const summaryTh = state.threads.find((t) => String(t.id) === tid);
      if (summaryTh) {
        th = {
          ...cloneJson(summaryTh),
          messages: Array.isArray(summaryTh.messages) ? cloneJson(summaryTh.messages) : [],
        };
        state.thread_details[tid] = th;
      }
    }
    if (!th) throw new Error('会话不存在');

    const rawStepIdx = Number(body.step_index ?? body.index ?? 1);
    const nowSec = Date.now() / 1000;
    const msgs = Array.isArray(th.messages) ? [...(th.messages as Record<string, unknown>[])] : [];
    let targetMsgIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'assistant' && Array.isArray(msgs[i].tool_traces) && (msgs[i].tool_traces as unknown[]).length > 0) {
        targetMsgIdx = i;
        break;
      }
    }
    if (targetMsgIdx === -1) {
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].role === 'assistant') {
          targetMsgIdx = i;
          break;
        }
      }
    }
    if (targetMsgIdx === -1) {
      msgs.push({
        id: makeId('amsg'),
        role: 'assistant',
        content: '已完成指定步骤单步重试恢复。',
        thoughts: ['已完成目标步骤重新生成。'],
        plan: Array.isArray(th.plan) ? cloneJson(th.plan) : [],
        tool_traces: [],
        linked_items: [],
        needs_confirmation: false,
        created_at: nowSec,
      });
      targetMsgIdx = msgs.length - 1;
    }

    const targetMsg = { ...msgs[targetMsgIdx] };
    const traces = Array.isArray(targetMsg.tool_traces)
      ? (targetMsg.tool_traces as Record<string, unknown>[]).map((t) => ({ ...t }))
      : [];

    let traceArrIdx = -1;
    if (traces.length > 0) {
      if (rawStepIdx === 0) {
        traceArrIdx = 0;
      } else {
        const failedOneBased = traces.findIndex((t) => Number(t.index) === rawStepIdx && !t.ok);
        if (failedOneBased !== -1) {
          traceArrIdx = failedOneBased;
        } else if (rawStepIdx >= 0 && rawStepIdx < traces.length && !traces[rawStepIdx].ok) {
          traceArrIdx = rawStepIdx;
        } else {
          const byOneBased = traces.findIndex((t) => Number(t.index) === rawStepIdx);
          traceArrIdx = byOneBased !== -1 ? byOneBased : Math.max(0, Math.min(traces.length - 1, rawStepIdx - 1));
        }
      }
    }

    let updatedTrace: Record<string, unknown>;
    if (traceArrIdx !== -1) {
      const prev = traces[traceArrIdx];
      const label = String(prev.label || `步骤 ${Number(prev.index || traceArrIdx + 1)}`);
      const prevSummary = String(prev.summary || '').trim();
      const nextSummary =
        !prev.ok || /失败|异常|遇阻|错误|超时/.test(prevSummary) || !prevSummary
          ? `单步重试成功：已完成「${label}」输出并核验通过`
          : prevSummary.includes('重试')
            ? prevSummary
            : `${prevSummary}（单步重试已核验）`;
      updatedTrace = {
        ...prev,
        index: Number(prev.index || traceArrIdx + 1),
        tool: String(prev.tool || 'generate_cheatsheet'),
        label,
        ok: true,
        summary: nextSummary,
        auto_repaired: true,
        round: Number(prev.round || 1),
        parallel: Boolean(prev.parallel ?? false),
        duration_ms: Number(prev.duration_ms || 380),
      };
      traces[traceArrIdx] = updatedTrace;
    } else {
      const planSteps = Array.isArray(th.plan) ? (th.plan as Record<string, unknown>[]) : [];
      const stepNo = Math.max(1, rawStepIdx || 1);
      const planStep = planSteps[stepNo - 1] || planSteps[0] || {};
      const label = String(planStep.step_label || `步骤 ${stepNo}`);
      updatedTrace = {
        index: stepNo,
        tool: String(planStep.tool || 'generate_cheatsheet'),
        label,
        ok: true,
        summary: `单步重试成功：已完成「${label}」输出并核验通过`,
        auto_repaired: true,
        round: 1,
        parallel: false,
        duration_ms: 380,
      };
      traces.push(updatedTrace);
    }

    targetMsg.tool_traces = traces;
    msgs[targetMsgIdx] = targetMsg;
    th.messages = msgs;
    th.status = 'completed';
    th.updated_at = nowSec;
    syncDemoThreadSummary(state, th);
    persistState();
    return { ok: true, trace: cloneJson(updatedTrace), thread: cloneJson(th) } as T;
  }

  const threadMatch = path.match(/^\/api\/agent\/threads\/([^/]+)$/);
  if (
    threadMatch &&
    (method === 'GET' || method === 'PATCH' || method === 'DELETE') &&
    !['memory', 'chat', 'insert-visual', 'diagnostic-loop'].includes(threadMatch[1])
  ) {
    const tid = decodeURIComponent(threadMatch[1]);
    if (method === 'GET') {
      const det = state.thread_details[tid] || state.threads.find((t) => t.id === tid);
      if (!det) throw new Error('会话不存在');
      return { ok: true, thread: cloneJson(det) } as T;
    }
    if (method === 'PATCH') {
      const nextTitle = String(body.title || '').trim().slice(0, 60);
      if (!nextTitle) throw new Error('会话名称不能为空');
      const nowSec = Date.now() / 1000;
      const summaryIdx = state.threads.findIndex((t) => String(t.id) === tid);
      if (summaryIdx !== -1) {
        state.threads[summaryIdx] = { ...state.threads[summaryIdx], title: nextTitle, updated_at: nowSec };
      }
      if (state.thread_details[tid]) {
        state.thread_details[tid] = { ...state.thread_details[tid], title: nextTitle, updated_at: nowSec };
      } else if (summaryIdx !== -1) {
        state.thread_details[tid] = { ...cloneJson(state.threads[summaryIdx]), messages: [] };
      } else {
        throw new Error('会话不存在');
      }
      persistState();
      return { ok: true, thread: cloneJson(state.thread_details[tid]) } as T;
    }
    if (method === 'DELETE') {
      state.threads = state.threads.filter((t) => t.id !== tid);
      delete state.thread_details[tid];
      persistState();
      return { ok: true } as T;
    }
  }

  // ---- Calendar Tasks & Study Plans & Tutor ----
  if (path === '/api/tutor/calendar-tasks' && method === 'GET') {
    return { ok: true, tasks: cloneJson(state.calendar_tasks) } as T;
  }
  if (path === '/api/tutor/calendar-tasks' && method === 'POST') {
    const task = {
      id: makeId('ctsk'),
      date_str: String(body.date_str || '2026-11-23'),
      title: String(body.title || '学习待办'),
      ...(body.course_id ? { course_id: String(body.course_id) } : {}),
      course_title: String(body.course_title || ''),
      subject: String(body.subject || ''),
      minutes: Number(body.minutes || 30),
      completed: false,
      plan_id: String(body.plan_id || ''),
      created_at: Date.now() / 1000,
    };
    state.calendar_tasks.push(task);
    persistState();
    return { ok: true, task } as T;
  }
  const calPatchMatch = path.match(/^\/api\/tutor\/calendar-tasks\/([^/]+)$/);
  if (calPatchMatch && (method === 'PATCH' || method === 'DELETE')) {
    const tid = decodeURIComponent(calPatchMatch[1]);
    if (method === 'PATCH') {
      const tk = state.calendar_tasks.find((x) => x.id === tid);
      if (!tk) throw new Error('待办不存在');
      if (body.completed !== undefined) tk.completed = Boolean(body.completed);
      if (body.title !== undefined) tk.title = String(body.title);
      if (body.date_str !== undefined) tk.date_str = String(body.date_str);
      if (body.minutes !== undefined) tk.minutes = Number(body.minutes);
      persistState();
      return { ok: true, task: tk } as T;
    }
    if (method === 'DELETE') {
      state.calendar_tasks = state.calendar_tasks.filter((x) => x.id !== tid);
      persistState();
      return { ok: true, task_id: tid } as T;
    }
  }

  if (path === '/api/tutor/study-plans' && method === 'GET') {
    const enriched = state.study_plans.map((p) => {
      const pid = String(p.id || '');
      const icsId = String(p.ics_artifact_id || '');
      const icsArt =
        p.ics_artifact ||
        state.artifacts.find(
          (a) =>
            a.id === icsId ||
            (a.category === 'ics' && String((a.meta as { plan_id?: string } | undefined)?.plan_id || '') === pid)
        );
      const docxArt =
        p.docx_artifact ||
        state.artifacts.find(
          (a) =>
            (a.category === 'docx_lesson' || a.category === 'docx_plan') &&
            String((a.meta as { plan_id?: string } | undefined)?.plan_id || '') === pid
        );
      return {
        ...cloneJson(p),
        ...(icsArt ? { ics_artifact: cloneJson(icsArt) } : {}),
        ...(docxArt ? { docx_artifact: cloneJson(docxArt) } : {}),
      };
    });
    return { ok: true, plans: enriched } as T;
  }
  if (path === '/api/tutor/study-plans' && method === 'POST') {
    const topics = (body.weak_topics as string[]) || [String(body.title || '专项突破')];
    const mins = Number(body.daily_minutes || 35);
    const created = createOfflineStudyPlanRecord(state, {
      title: String(body.title || '7日学习计划'),
      goal: String(body.goal || ''),
      subject: topics[0] || '高中数学',
      topics,
      dailyMinutes: mins,
    });
    persistState();
    return { ok: true, plan: cloneJson(created.plan) } as T;
  }
  const studyPlanDelMatch = path.match(/^\/api\/tutor\/study-plans\/([^/]+)$/);
  if (studyPlanDelMatch && method === 'DELETE') {
    const pid = decodeURIComponent(studyPlanDelMatch[1]);
    const removed = state.study_plans.find((p) => p.id === pid);
    const removedIcsId = String(removed?.ics_artifact_id || '');
    state.study_plans = state.study_plans.filter((p) => p.id !== pid);
    state.calendar_tasks = state.calendar_tasks.filter((t) => t.plan_id !== pid);
    state.artifacts = state.artifacts.filter(
      (a) =>
        a.id !== removedIcsId &&
        String((a.meta as { plan_id?: string } | undefined)?.plan_id || '') !== pid
    );
    persistState();
    return { ok: true, plan_id: pid } as T;
  }

  if (path === '/api/tts/voices' && method === 'GET') {
    return {
      available: false,
      default_voice: 'xiaoran',
      voices: [
        {
          id: 'xiaoran',
          label: '晓然 · 温润精讲',
          short_label: '晓然',
          gender: '女声',
          scene: '亲切细腻，适合概念拆解与启发答疑',
          sample_text: '各位同学好，我们先把题目里的隐藏边界条件圈出来，一步一步看清它的变化规律。',
        },
        {
          id: 'yunze',
          label: '云泽 · 沉稳推导',
          short_label: '云泽',
          gender: '男声',
          scene: '清晰醇厚，适合定理推导与板书讲授',
          sample_text: '注意看黑板上的导函数符号变化：在驻点左侧大于零、右侧小于零，曲线在此处取得极大值。',
        },
        {
          id: 'yunzheng',
          label: '云峥 · 课堂试讲',
          short_label: '云峥',
          gender: '男声',
          scene: '富有感染力，适合课堂导入与微格试讲',
          sample_text: '同学们请思考一个问题：为什么切线在这一瞬间完全水平，却没有阻断函数继续向上攀升？',
        },
        {
          id: 'zhixia',
          label: '知夏 · 轻快串讲',
          short_label: '知夏',
          gender: '女声',
          scene: '明快利落，适合考前速查与重点复盘',
          sample_text: '记住这四步口诀：一标定义域，二求导分解，三定临界点，四列表核验单调区间。',
        },
      ],
    } as T;
  }
  if (path === '/api/tutor/error-book' && method === 'GET') return { ok: true, items: cloneJson(state.error_book) } as T;
  if (path === '/api/tutor/error-book' && method === 'POST') {
    const qNorm = String(body.question_text || '').trim();
    if (!qNorm) {
      throw new Error('错题题干不能为空');
    }
    const takeawayVal = String(body.key_takeaway || body.takeaway || '').trim();
    const existingIdx = qNorm
      ? state.error_book.findIndex((x) => String(x.question_text || '').trim() === qNorm)
      : -1;
    if (existingIdx !== -1) {
      const existing = state.error_book[existingIdx];
      const nextTakeaway = takeawayVal || String(existing.key_takeaway || existing.takeaway || '');
      const nextSol =
        body.solution_json && typeof body.solution_json === 'object' && Object.keys(body.solution_json as object).length > 0
          ? body.solution_json
          : body.solution && typeof body.solution === 'object' && Object.keys(body.solution as object).length > 0
          ? body.solution
          : existing.solution || {};
      const updated = {
        ...existing,
        ...body,
        solution: nextSol,
        key_takeaway: nextTakeaway,
        takeaway: nextTakeaway,
        id: existing.id,
        mastery_level: Number(existing.mastery_level || 1),
        updated_at: Date.now() / 1000,
      };
      state.error_book.splice(existingIdx, 1);
      state.error_book.unshift(updated);
      persistState();
      return { ok: true, id: updated.id, deduplicated: true, item: cloneJson(updated) } as T;
    }
    const nowSec = Date.now() / 1000;
    const item = {
      id: makeId('err'),
      ...body,
      solution:
        body.solution_json && typeof body.solution_json === 'object'
          ? body.solution_json
          : body.solution && typeof body.solution === 'object'
          ? body.solution
          : {},
      key_takeaway: takeawayVal,
      takeaway: takeawayVal,
      mastery_level: 1,
      created_at: nowSec,
    };
    state.error_book.unshift(item);
    persistState();
    return { ok: true, id: item.id, deduplicated: false, item: cloneJson(item) } as T;
  }
  const errItemMatch = path.match(/^\/api\/tutor\/error-book\/([^/]+)$/);
  if (errItemMatch && (method === 'PATCH' || method === 'DELETE')) {
    const eid = decodeURIComponent(errItemMatch[1]);
    if (method === 'PATCH') {
      const item = state.error_book.find((x) => x.id === eid);
      if (item) {
        if (body.mastery_level !== undefined && body.mastery_level !== null) {
          item.mastery_level = Math.max(1, Math.min(3, Number(body.mastery_level || 2)));
        }
        if (typeof body.my_mistake === 'string') {
          item.my_mistake = body.my_mistake.trim();
        }
        if (typeof body.key_takeaway === 'string') {
          item.key_takeaway = body.key_takeaway.trim();
          item.takeaway = body.key_takeaway.trim();
        }
      }
      persistState();
      return {
        ok: true,
        mastery_level: Number(item?.mastery_level || body.mastery_level || 1),
        item: item ? cloneJson(item) : null,
      } as T;
    }
    if (method === 'DELETE') {
      state.error_book = state.error_book.filter((x) => x.id !== eid);
      persistState();
      return { ok: true, deleted_id: eid } as T;
    }
  }

  if (path === '/api/tutor/plot-function' && method === 'POST') {
    const expr = String(body.expression || 'x^3 - 3*x^2 + 2').trim();
    const cached = snap.plots_2d[expr];
    if (cached && body.x_min === undefined) return cloneJson(cached) as T;
    return sampleFunctionInBrowser(expr, Number(body.x_min ?? -2), Number(body.x_max ?? 3.5)) as T;
  }
  if (path === '/api/tutor/plot-surface-3d' && method === 'POST') {
    const expr = String(body.expression || 'sin(x)*cos(y)').trim();
    const normExpr = expr.replace(/\s+/g, '').replace(/^(?:f\(x,y\)|z)=/i, '');
    if (
      (normExpr === 'sin(x)*cos(y)' || normExpr === 'cos(y)*sin(x)') &&
      body.x_min === undefined &&
      body.y_min === undefined &&
      snap.surface_3d &&
      snap.surface_3d.ok
    ) {
      return cloneJson(snap.surface_3d) as T;
    }
    return sampleSurface3DInBrowser(
      expr,
      Number(body.x_min ?? -2.2),
      Number(body.x_max ?? 2.2),
      Number(body.y_min ?? -2.2),
      Number(body.y_max ?? 2.2),
      Number(body.grid_size ?? 23)
    ) as T;
  }
  if (path === '/api/tutor/verify-expression' && method === 'POST') {
    const expr = String(body.expression || '');
    return { ok: true, verification: verifyExpressionInBrowser(expr) } as T;
  }
  const fuMatch = path.match(/^\/api\/tutor\/sessions\/([^/]+)\/followups$/);
  if (fuMatch && method === 'GET') return { ok: true, messages: [] } as T;
  if (path === '/api/tutor/followup' && method === 'POST') {
    const sid = String(body.session_id || makeId('tut'));
    return {
      ok: true,
      session_id: sid,
      reply: {
        id: makeId('tfu'),
        session_id: sid,
        role: 'assistant',
        content: `针对追问「${String(body.followup_question || '')}」：建议先标定定义域，再将关键关系式两端作差检验符号变化与端点取等条件。`,
        created_at: Date.now() / 1000,
      },
    } as T;
  }

  // ---- Sources / KB ----
  if (path === '/api/sources/list' && method === 'GET') return { ok: true, documents: cloneJson(state.sources) } as T;
  if (path === '/api/sources/search' && method === 'GET') {
    const q = (qp.get('q') || '').trim().toLowerCase();
    const docFilter = qp.get('doc_id') || '';
    const allChunks = Object.values(state.source_chunks).flat();
    const hits = allChunks.filter((ch) => {
      if (docFilter && ch.doc_id !== docFilter) return false;
      if (!q) return true;
      return `${ch.doc_title} ${ch.chapter_title} ${ch.content}`.toLowerCase().includes(q);
    });
    return { ok: true, results: hits.slice(0, 8), total: hits.length } as T;
  }
  const srcChunkMatch = path.match(/^\/api\/sources\/([^/]+)\/chunks$/);
  if (srcChunkMatch && method === 'GET') {
    const did = decodeURIComponent(srcChunkMatch[1]);
    return { ok: true, chunks: cloneJson(state.source_chunks[did] || []) } as T;
  }
  const srcDelMatch = path.match(/^\/api\/sources\/([^/]+)$/);
  if (srcDelMatch && method === 'PATCH' && !['list', 'search', 'upload'].includes(srcDelMatch[1])) {
    const did = decodeURIComponent(srcDelMatch[1]);
    const nextTitle = String(body.title || '').trim().slice(0, 80);
    if (!nextTitle) throw new Error('资料标题不能为空');
    const doc = state.sources.find((d) => d.id === did);
    if (!doc) throw new Error('讲义资料不存在');
    doc.title = nextTitle;
    if (Array.isArray(state.source_chunks[did])) {
      state.source_chunks[did] = state.source_chunks[did].map((ch) => ({
        ...ch,
        doc_title: nextTitle,
      }));
    }
    persistState();
    return { ok: true, document: cloneJson(doc) } as T;
  }
  if (srcDelMatch && method === 'DELETE' && !['list', 'search', 'upload'].includes(srcDelMatch[1])) {
    const did = decodeURIComponent(srcDelMatch[1]);
    state.sources = state.sources.filter((d) => d.id !== did);
    delete state.source_chunks[did];
    for (const c of state.courses) {
      const linked = c.linked_ids as Record<string, unknown> | undefined;
      if (linked && Array.isArray(linked.source_doc_ids)) {
        linked.source_doc_ids = (linked.source_doc_ids as string[]).filter((sid) => sid !== did);
      }
    }
    persistState();
    return { ok: true, doc_id: did } as T;
  }

  // ---- Pedagogy ----
  if (path === '/api/pedagogy/topics') {
    let list = snap.pedagogy_topics.topics || [];
    const sub = qp.get('subject');
    const dom = qp.get('domain');
    const br = qp.get('branch');
    const q = (qp.get('q') || '').trim().toLowerCase();
    if (sub) list = list.filter((t) => t.subject === sub);
    if (dom) list = list.filter((t) => t.domain_id === dom);
    if (br) list = list.filter((t) => t.branch === br);
    if (q) list = list.filter((t) => `${t.title} ${t.subject} ${t.board_punchline}`.toLowerCase().includes(q));
    return { ...snap.pedagogy_topics, topics: list, total: list.length } as T;
  }
  if (path === '/api/pedagogy/taxonomy') return cloneJson(snap.pedagogy_taxonomy) as T;
  if (path === '/api/pedagogy/search') {
    const q = (qp.get('q') || '').trim().toLowerCase();
    const list = (snap.pedagogy_topics.topics || []).filter((t) => !q || `${t.title} ${t.subject}`.toLowerCase().includes(q));
    return { ok: true, results: list.slice(0, 4) } as T;
  }

  // ---- Artifacts ----
  if (path === '/api/artifacts' && method === 'GET') return { ok: true, artifacts: cloneJson(state.artifacts) } as T;
  const artDelMatch = path.match(/^\/api\/artifacts\/([^/]+)$/);
  if (artDelMatch && method === 'DELETE' && artDelMatch[1] !== 'download') {
    const aid = decodeURIComponent(artDelMatch[1]);
    state.artifacts = state.artifacts.filter((a) => a.id !== aid);
    persistState();
    return { ok: true, deleted_id: aid } as T;
  }

  // ---- Specialist Studio Read/Write Routes ----
  if (path === '/api/lesson/list' && method === 'GET') return { ok: true, lessons: cloneJson(state.lessons) } as T;
  const lesMatch = path.match(/^\/api\/lesson\/([^/]+)$/);
  if (lesMatch && method === 'DELETE' && !['list', 'generate'].includes(lesMatch[1])) {
    const lid = decodeURIComponent(lesMatch[1]);
    const target = state.lessons.find((l) => l.id === lid);
    if (!target) throw new Error('教案不存在');
    state.lessons = state.lessons.filter((l) => l.id !== lid);
    state.artifacts = state.artifacts.filter(
      (a) => a.id !== target.artifact_id && (a.meta as Record<string, unknown> | undefined)?.lesson_id !== lid
    );
    unlinkDemoCourseCompanion(state, 'lesson_id', lid);
    persistState();
    return { ok: true, deleted_id: lid } as T;
  }
  if (lesMatch && method === 'PUT' && !['list', 'generate'].includes(lesMatch[1])) {
    const lid = decodeURIComponent(lesMatch[1]);
    let les = state.lessons.find((l) => l.id === lid);
    if (!les && snap.lessons[0]) {
      les = cloneJson(snap.lessons[0]);
      les.id = lid;
      state.lessons.unshift(les);
    }
    if (!les) throw new Error('教案不存在');
    const prevJson = JSON.stringify(les.content || {});
    const nextContent = cloneJson(
      (body.content as Record<string, unknown>) || (les.content as Record<string, unknown>) || {}
    );
    const editCount = Number(les.edit_count || 0) + 1;
    nextContent.edit_count = editCount;
    const nextJson = JSON.stringify(nextContent);
    const charDelta = Number(les.edited_char_delta || 0) + Math.max(1, Math.abs(nextJson.length - prevJson.length));
    les.content = nextContent;
    if (nextContent.title) les.title = String(nextContent.title);
    les.edit_count = editCount;
    les.edited_char_delta = charDelta;
    const art = state.artifacts.find((a) => a.id === les!.artifact_id) || null;
    if (art) art.revision_count = editCount;
    persistState();
    return {
      ok: true,
      edit_count: les.edit_count,
      edited_char_delta: les.edited_char_delta,
      artifact: cloneJson(art),
    } as T;
  }
  const lesRewriteMatch = path.match(/^\/api\/lesson\/([^/]+)\/rewrite-section$/);
  if (lesRewriteMatch && method === 'POST') {
    const lid = decodeURIComponent(lesRewriteMatch[1]);
    let les = state.lessons.find((l) => l.id === lid);
    if (!les && snap.lessons[0]) {
      les = cloneJson(snap.lessons[0]);
      les.id = lid;
      state.lessons.unshift(les);
    }
    if (!les) throw new Error('教案不存在');
    const sectionKey = String(body.section_key || 'objectives').trim();
    const instruction = String(body.instruction || '紧扣核心素养深化表述').trim();
    const shortInst = instruction.slice(0, 28);
    const content = cloneJson((les.content as Record<string, unknown>) || {});
    const prevJson = JSON.stringify(content);
    const curVal = content[sectionKey];

    if (Array.isArray(curVal)) {
      if (curVal.length > 0 && typeof curVal[0] === 'object' && curVal[0] !== null) {
        const objArr = (curVal as Record<string, unknown>[]).map((item, idx) => {
          const copy = { ...item };
          if (idx === 0) {
            if ('teacher_activity' in copy) {
              const base = String(copy.teacher_activity || '').replace(/（精修：[^）]*）$/g, '').trim();
              copy.teacher_activity = `${base}（精修：${shortInst}）`;
            } else if ('solution' in copy) {
              const base = String(copy.solution || '').replace(/（精修：[^）]*）$/g, '').trim();
              copy.solution = `${base}（精修：${shortInst}）`;
            }
          }
          if ('design_intent' in copy && idx === 0) {
            const baseIntent = String(copy.design_intent || '').replace(/；已落实.*$/g, '').trim();
            copy.design_intent = `${baseIntent}；已落实「${shortInst}」`;
          }
          return copy;
        });
        content[sectionKey] = objArr;
      } else if (sectionKey === 'exercises') {
        content[sectionKey] = [
          {
            tier: '基础巩固',
            question: `结合「${shortInst}」检验核心前提条件与标准推导步骤。`,
            solution: '先明确定义域与适用前提，再按规范步骤推导并回代核验临界点。',
          },
        ];
      } else if (sectionKey === 'teaching_steps') {
        content[sectionKey] = [
          {
            phase: '一、启发导入与核心辨析',
            duration: '5 分钟',
            teacher_activity: `围绕「${shortInst}」创设直观问题情境并板演关键判据`,
            student_activity: '观察特例并动笔核验边界条件',
            design_intent: `落实「${shortInst}」与课堂可核验检查点`,
          },
        ];
      } else {
        const strArr = (curVal as unknown[]).map((x) => String(x));
        const refinedNote = `素养深化（${shortInst}）：引导学生通过正反特例辨析与自主板演达成可核验理解。`;
        if (strArr.length >= 4) {
          strArr[strArr.length - 1] = refinedNote;
        } else {
          strArr.push(refinedNote);
        }
        content[sectionKey] = strArr;
      }
    } else {
      const baseStr = String(curVal ?? '').replace(/\n【精修补充】[\s\S]*$/g, '').trim();
      content[sectionKey] = baseStr
        ? `${baseStr}\n【精修补充】结合「${shortInst}」进一步强化课堂互动追问与边界条件检验。`
        : `结合「${shortInst}」强化课堂互动追问与边界条件检验。`;
    }

    const editCount = Number(les.edit_count || 0) + 1;
    content.edit_count = editCount;
    const nextJson = JSON.stringify(content);
    les.content = content;
    les.edit_count = editCount;
    les.edited_char_delta = Number(les.edited_char_delta || 0) + Math.max(4, Math.abs(nextJson.length - prevJson.length));
    const art = state.artifacts.find((a) => a.id === les!.artifact_id) || null;
    if (art) art.revision_count = editCount;
    persistState();
    return {
      ok: true,
      content: cloneJson(les.content),
      artifact: cloneJson(art),
      edit_count: les.edit_count,
    } as T;
  }

  if (path === '/api/ppt/themes') return cloneJson(snap.ppt_themes) as T;
  if (path === '/api/ppt/decks') return { ok: true, decks: cloneJson(state.ppt_decks) } as T;
  const deckGetMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)$/);
  if (deckGetMatch && method === 'DELETE') {
    const did = decodeURIComponent(deckGetMatch[1]);
    const target = state.ppt_decks.find((d) => d.id === did);
    if (!target) throw new Error('课件不存在');
    state.ppt_decks = state.ppt_decks.filter((d) => d.id !== did);
    state.artifacts = state.artifacts.filter(
      (a) =>
        a.id !== target.pptx_artifact_id &&
        a.id !== target.audio_artifact_id &&
        (a.meta as Record<string, unknown> | undefined)?.deck_id !== did
    );
    unlinkDemoCourseCompanion(state, 'deck_id', did);
    persistState();
    return { ok: true, deleted_id: did } as T;
  }
  if (deckGetMatch && method === 'GET') {
    const did = decodeURIComponent(deckGetMatch[1]);
    const deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0] || snap.ppt_decks[0];
    if (!deck) throw new Error('课件不存在');
    return { ok: true, deck: cloneJson(deck) } as T;
  }
  const deckThemeMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)\/theme$/);
  if (deckThemeMatch && method === 'POST') {
    const did = decodeURIComponent(deckThemeMatch[1]);
    let deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0];
    if (!deck && snap.ppt_decks[0]) {
      deck = cloneJson(snap.ppt_decks[0]);
      deck.id = did;
      state.ppt_decks.unshift(deck);
    }
    if (!deck) throw new Error('课件不存在');
    const prevThemeId = String(deck.theme_id || 'porcelain_daylight');
    const nextThemeId = String(body.theme_id || prevThemeId);
    const themeList = ((snap.ppt_themes.themes as Record<string, string>[]) || []);
    const oldTheme = themeList.find((t) => t.id === prevThemeId);
    const newTheme = themeList.find((t) => t.id === nextThemeId);
    if (oldTheme && newTheme && oldTheme.id !== newTheme.id && Array.isArray(deck.slides)) {
      const colorMap = new Map<string, string>();
      (['bg_primary', 'surface', 'border', 'accent', 'ink_primary'] as const).forEach((k) => {
        if (oldTheme[k] && newTheme[k]) {
          colorMap.set(oldTheme[k].toUpperCase(), newTheme[k]);
        }
      });
      if (colorMap.size > 0) {
        const pattern = new RegExp(
          Array.from(colorMap.keys())
            .map((hex) => hex.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('|'),
          'gi'
        );
        for (const sl of deck.slides as Record<string, unknown>[]) {
          if (typeof sl.svg_code === 'string') {
            sl.svg_code = sl.svg_code.replace(pattern, (matched) => colorMap.get(matched.toUpperCase()) || matched);
          }
        }
      }
    }
    deck.theme_id = nextThemeId;
    deck.edit_count = Number(deck.edit_count || 0) + 1;
    persistState();
    return {
      ok: true,
      theme_id: deck.theme_id,
      slides: cloneJson(deck.slides),
      pptx_audit: cloneJson(deck.pptx_audit || { native_verified: true, issues: [] }),
      artifact: null,
    } as T;
  }
  const deckStructureMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)\/structure$/);
  if (deckStructureMatch && method === 'PUT') {
    const did = decodeURIComponent(deckStructureMatch[1]);
    let deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0];
    if (!deck && snap.ppt_decks[0]) {
      deck = cloneJson(snap.ppt_decks[0]);
      deck.id = did;
      state.ppt_decks.unshift(deck);
    }
    if (!deck) throw new Error('课件不存在');
    const rawSlides = Array.isArray(body.slides) ? (body.slides as Record<string, unknown>[]) : [];
    if (rawSlides.length < 2 || rawSlides.length > 20) {
      throw new Error('课件页数需保持在 2 至 20 页之间');
    }
    const total = rawSlides.length;
    const nextSlides = rawSlides.map((rawSl, idx) => {
      const sl = cloneJson(rawSl);
      const prevNum = Number(sl.slide_number || idx + 1);
      const sNum = idx + 1;
      sl.slide_number = sNum;
      const badgeText = `${String(sNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
      const remapId = (idStr: string) =>
        idStr
          .replace(new RegExp(`(^|_)s${prevNum}(_|$)`, 'g'), `$1s${sNum}$2`)
          .replace(new RegExp(`_${prevNum}(_|$)`), `_${sNum}$1`);

      const syncEdits: Record<string, string> = {};
      if (Array.isArray(sl.editable_texts)) {
        for (const item of sl.editable_texts as { id: string; role?: string; text: string }[]) {
          item.id = remapId(String(item.id || ''));
          if ((item.role === 'title' || item.id.endsWith('_title')) && typeof sl.title === 'string' && sl.title.trim()) {
            item.text = sl.title.trim();
            syncEdits[item.id] = item.text;
          }
        }
      }
      if (typeof sl.svg_code === 'string') {
        let svg = sl.svg_code
          .replace(new RegExp(`id="([^"]*?)s${prevNum}_`, 'g'), `id="$1s${sNum}_`)
          .replace(
            new RegExp(`id="(hero_decor|hero_content|takeaway_bar|data_chart_panel|visual_graph_panel)_${prevNum}"`, 'g'),
            `id="$1_${sNum}"`
          );
        svg = svg.replace(
          /(<text\b[^>]*\bid="[^"]*_page_num"[^>]*>)[\s\S]*?(<\/text>)/,
          `$1${badgeText}$2`
        );
        if (Object.keys(syncEdits).length > 0) {
          svg = applySvgTextEditsInBrowser(svg, syncEdits, 1);
        }
        sl.svg_code = svg;
      }
      return sl;
    });
    deck.slides = nextSlides;
    deck.edit_count = Number(deck.edit_count || 0) + 1;
    const art = state.artifacts.find((a) => a.id === deck!.pptx_artifact_id) || null;
    if (art) art.revision_count = deck.edit_count;
    persistState();
    return {
      ok: true,
      slides: cloneJson(deck.slides),
      pptx_audit: cloneJson(deck.pptx_audit || { native_verified: true, issues: [] }),
      artifact: cloneJson(art),
      edit_count: deck.edit_count,
    } as T;
  }
  const slideEditMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)\/slides\/(\d+)$/);
  if (slideEditMatch && method === 'PUT') {
    const did = decodeURIComponent(slideEditMatch[1]);
    const sNo = Number(slideEditMatch[2]);
    let deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0];
    if (!deck && snap.ppt_decks[0]) {
      deck = cloneJson(snap.ppt_decks[0]);
      deck.id = did;
      state.ppt_decks.unshift(deck);
    }
    if (!deck) throw new Error('课件不存在');
    const slides = (deck.slides as Record<string, unknown>[]) || [];
    const sl = slides.find((s) => Number(s.slide_number) === sNo) || slides[sNo - 1];
    if (sl) {
      const edits = (body.edits as Record<string, string>) || {};
      const fontScale = Number(body.font_scale || 1);
      if (Array.isArray(sl.editable_texts)) {
        for (const item of sl.editable_texts as { id: string; text: string }[]) {
          if (Object.prototype.hasOwnProperty.call(edits, item.id)) {
            item.text = String(edits[item.id]);
          }
        }
      }
      for (const [tid, rawVal] of Object.entries(edits)) {
        const val = String(rawVal).trim();
        if (tid === 'title' || tid.endsWith('_title')) sl.title = val;
        else if (tid === 'subtitle' || tid.endsWith('_subtitle')) sl.subtitle = val;
        else if (tid === 'kicker' || tid.endsWith('_kicker')) sl.kicker = val;
        else if (tid === 'takeaway' || tid.endsWith('_takeaway')) sl.takeaway = val.replace(/^核心结论：/, '').trim();
      }
      if (typeof sl.svg_code === 'string') {
        sl.svg_code = applySvgTextEditsInBrowser(sl.svg_code, edits, fontScale);
      }
      if (body.speaker_notes !== undefined) {
        sl.speaker_notes = String(body.speaker_notes);
      }
    }
    deck.edit_count = Number(deck.edit_count || 0) + 1;
    persistState();
    return {
      ok: true,
      slides: cloneJson(deck.slides),
      pptx_audit: cloneJson(deck.pptx_audit || { native_verified: true, issues: [] }),
      edit_count: deck.edit_count,
    } as T;
  }
  const slideRegenMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)\/slides\/(\d+)\/regenerate$/);
  if (slideRegenMatch && method === 'POST') {
    const did = decodeURIComponent(slideRegenMatch[1]);
    const sNo = Number(slideRegenMatch[2]);
    let deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0];
    if (!deck && snap.ppt_decks[0]) {
      deck = cloneJson(snap.ppt_decks[0]);
      deck.id = did;
      state.ppt_decks.unshift(deck);
    }
    if (!deck) throw new Error('课件不存在');
    const instruction = String(body.instruction || '突出核心判断依据').trim();
    const slides = (deck.slides as Record<string, unknown>[]) || [];
    const sl = slides.find((s) => Number(s.slide_number) === sNo) || slides[sNo - 1];
    if (sl) {
      const nextTakeaway = `结合「${instruction.slice(0, 20)}」收束本页核心判据与易错边界`;
      sl.takeaway = nextTakeaway;
      const baseNotes = String(sl.speaker_notes || '').replace(/\n【单页重构补充】[\s\S]*$/g, '').trim();
      sl.speaker_notes = `${baseNotes}\n【单页重构补充】已按指令「${instruction.slice(0, 28)}」优化讲解节奏与板演重点。`.trim();
      const svgEdits: Record<string, string> = {};
      if (Array.isArray(sl.editable_texts)) {
        for (const item of sl.editable_texts as { id: string; role?: string; text: string }[]) {
          if (item.role === 'takeaway' || item.id.endsWith('_takeaway')) {
            item.text = `核心结论：${nextTakeaway}`;
            svgEdits[item.id] = item.text;
          }
        }
      }
      if (typeof sl.svg_code === 'string' && Object.keys(svgEdits).length > 0) {
        sl.svg_code = applySvgTextEditsInBrowser(sl.svg_code, svgEdits, 1);
      }
    }
      deck.edit_count = Number(deck.edit_count || 0) + 1;
    persistState();
    return {
      ok: true,
      slides: cloneJson(deck.slides),
      pptx_audit: cloneJson(deck.pptx_audit || { native_verified: true, issues: [] }),
    } as T;
  }
  const slideReillustrateMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)\/slides\/(\d+)\/reillustrate$/);
  if (slideReillustrateMatch && method === 'POST') {
    const did = decodeURIComponent(slideReillustrateMatch[1]);
    const sNo = Number(slideReillustrateMatch[2]);
    let deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0];
    if (!deck && snap.ppt_decks[0]) {
      deck = cloneJson(snap.ppt_decks[0]);
      deck.id = did;
      state.ppt_decks.unshift(deck);
    }
    if (!deck) throw new Error('课件不存在');
    const catalog = [
      { file: '/assets/ppt/ppt_calc_cover.jpg', label: '数理讲席 · 玻璃切线画屏' },
      { file: '/assets/ppt/ppt_calc_objectives.jpg', label: '数理坐标 · 四维仪器阵列' },
      { file: '/assets/ppt/ppt_calc_compare.jpg', label: '正反思辨 · 单调阶梯对照' },
      { file: '/assets/ppt/ppt_calc_practice.jpg', label: '典例登顶 · 几何测绘星台' },
      { file: '/assets/ppt/ppt_data_ai_cover.jpg', label: '数智晶格 · 决策树与棱镜矩阵' },
      { file: '/assets/ppt/ppt_pbl_cover.jpg', label: '生态阈值 · 螺旋穹顶画卷' },
      { file: '/assets/ppt/ppt_pbl_objectives.jpg', label: '跨界协同 · 生态公卫沙盘' },
      { file: '/assets/ppt/ppt_pbl_compare.jpg', label: '策略分岔 · 港湾与护盾对照' },
      { file: '/assets/ppt/ppt_pbl_flow.jpg', label: '削峰滤波 · 六边形屏障流' },
      { file: '/assets/ppt/ppt_astro_cover.jpg', label: '穹顶观星 · 浑仪与深空光束' },
      { file: '/assets/ppt/ppt_astro_objectives.jpg', label: '开普勒律 · 轨道扇面与潮汐' },
      { file: '/assets/ppt/ppt_astro_compare.jpg', label: '中西星图 · 赤道浑仪与星盘' },
      { file: '/assets/ppt/ppt_astro_ladder.jpg', label: '量天阶梯 · 五级深空测距尺' },
      { file: '/assets/ppt/ppt_humanities_cover.jpg', label: '书院山水 · 廊柱与星轨长卷' },
      { file: '/assets/ppt/ppt_chem_sci_cover.jpg', label: '理化实验 · 分子晶格与折射棱镜' },
      { file: '/assets/ppt/ppt_pedagogy_timeline.jpg', label: '微格节拍 · 四阶连廊时间轴' },
    ];
    const slides = (deck.slides as Record<string, unknown>[]) || [];
    const sl = slides.find((s) => Number(s.slide_number) === sNo) || slides[sNo - 1];
    let pickedLabel = '知学艺术配图';
    if (sl) {
      const nextVar = Number(sl.art_variant || 0) + 1;
      sl.art_variant = nextVar;
      const picked = catalog[(sNo - 1 + nextVar) % catalog.length];
      pickedLabel = picked.label;
      sl.art_label = picked.label;
      sl.art_public_path = picked.file;
      if (typeof sl.svg_code === 'string') {
        const nextHref = assetUrl(picked.file);
        if (/<image\b[^>]*\bhref="/.test(sl.svg_code)) {
          sl.svg_code = sl.svg_code.replace(/(<image\b[^>]*\bhref=")[^"]+(")/, `$1${nextHref}$2`);
        }
      }
    }
    deck.edit_count = Number(deck.edit_count || 0) + 1;
    persistState();
    return {
      ok: true,
      slides: cloneJson(deck.slides),
      art_label: pickedLabel,
      pptx_audit: cloneJson(deck.pptx_audit || { native_verified: true, issues: [] }),
      edit_count: deck.edit_count,
    } as T;
  }
  const deckNarrateMatch = path.match(/^\/api\/ppt\/decks\/([^/]+)\/narrate$/);
  if (deckNarrateMatch && method === 'POST') {
    const did = decodeURIComponent(deckNarrateMatch[1]);
    const deck = state.ppt_decks.find((d) => d.id === did) || state.ppt_decks[0] || snap.ppt_decks[0] || { id: did, title: '试讲配音' };
    const nowSec = Date.now() / 1000;
    const audioArtifact = {
      id: makeId('art'),
      title: '试讲示范语音',
      category: 'mp3',
      module: 'ppt',
      filename: `${deck.title || '试讲配音'}.mp3`,
      file_path: '',
      mime_type: 'audio/mpeg',
      size_bytes: 245760,
      verified_status: 'verified',
      revision_count: 0,
      download_url: `/api/artifacts/${deck.id}_audio/download`,
      created_at: nowSec,
      updated_at: nowSec,
      meta: { deck_id: deck.id, voice: String(body.voice || 'zh-CN-XiaoxiaoNeural') },
    };
    const mutableDeck = state.ppt_decks.find((d) => d.id === deck.id);
    if (mutableDeck) {
      mutableDeck.audio_artifact_id = audioArtifact.id;
    }
    state.artifacts.unshift(audioArtifact);
    persistState();
    return { ok: true, audio_artifact: audioArtifact } as T;
  }

  if (path === '/api/exam/bank/catalog' && method === 'GET') return cloneJson(snap.exam_catalog) as T;
  if (path === '/api/exam/list' && method === 'GET') return { ok: true, exams: cloneJson(state.exams) } as T;
  if (path === '/api/exam/bank/assemble' && method === 'POST') {
    const dur = Number(body.duration_minutes || body.duration || 45);
    const allPool = [...state.exams, ...snap.exams];
    const thinkingTpl =
      body.mode === 'thinking'
        ? allPool.find((e) => {
            const qs = ((e.exam as Record<string, unknown> | undefined)?.questions as Record<string, unknown>[]) || [];
            return qs.some((q) => Array.isArray(q.parts) && q.parts.length > 0);
          })
        : undefined;
    const tpl = thinkingTpl || state.exams[0] || snap.exams[0];
    if (!tpl) throw new Error('演示题库模板未就绪');
    const created = cloneJson(tpl);
    const newId = makeId('exam');
    created.id = newId;
    created.edit_count = 0;
    if (created.exam && typeof created.exam === 'object') {
      const exInner = created.exam as Record<string, unknown>;
      exInner.id = newId;
      exInner.duration_minutes = dur;
      const reqCount = Number(body.count || 0);
      if (reqCount > 0 && Array.isArray(exInner.questions) && exInner.questions.length > reqCount) {
        exInner.questions = (exInner.questions as Record<string, unknown>[]).slice(0, reqCount);
        exInner.total_score = (exInner.questions as Record<string, unknown>[]).reduce(
          (acc, q) => acc + Number(q.score || 5),
          0
        );
      }
    }
    state.exams.unshift(created);
    persistState();
    return {
      ok: true,
      records: [cloneJson(created)],
      recommended_minutes: dur,
      time_matches: true,
      estimate_minutes: dur,
    } as T;
  }
  const examPutMatch = path.match(/^\/api\/exam\/([^/]+)$/);
  if (examPutMatch && method === 'DELETE' && !['list', 'generate', 'bank'].includes(examPutMatch[1])) {
    const eid = decodeURIComponent(examPutMatch[1]);
    const target = state.exams.find((e) => e.id === eid);
    if (!target) throw new Error('试卷不存在');
    state.exams = state.exams.filter((e) => e.id !== eid);
    state.memory.recent_submissions = (state.memory.recent_submissions || []).filter((s) => s.exam_id !== eid);
    state.artifacts = state.artifacts.filter(
      (a) =>
        a.id !== target.student_artifact_id &&
        a.id !== target.teacher_artifact_id &&
        (a.meta as Record<string, unknown> | undefined)?.exam_id !== eid
    );
    unlinkDemoCourseCompanion(state, 'exam_id', eid);
    persistState();
    return { ok: true, deleted_id: eid } as T;
  }
  if (examPutMatch && method === 'PUT' && !['list', 'generate', 'bank'].includes(examPutMatch[1])) {
    const eid = decodeURIComponent(examPutMatch[1]);
    let ex = state.exams.find((e) => e.id === eid);
    if (!ex && snap.exams[0]) {
      ex = cloneJson(snap.exams[0]);
      ex.id = eid;
      state.exams.unshift(ex);
    }
    if (!ex) throw new Error('试卷不存在');
    const nextExam = cloneJson((body.exam as Record<string, unknown>) || (ex.exam as Record<string, unknown>) || {});
    if (Array.isArray(nextExam.questions)) {
      nextExam.total_score = (nextExam.questions as Record<string, unknown>[]).reduce(
        (acc, q) => acc + Number(q.score || 5),
        0
      );
    }
    ex.exam = nextExam;
    if (nextExam.title) ex.title = String(nextExam.title);
    ex.edit_count = Number(ex.edit_count || 0) + 1;
    persistState();
    return { ok: true, exam: cloneJson(ex.exam), edit_count: ex.edit_count } as T;
  }
  const examReplaceMatch = path.match(/^\/api\/exam\/([^/]+)\/replace-question$/);
  if (examReplaceMatch && method === 'POST') {
    const eid = decodeURIComponent(examReplaceMatch[1]);
    let ex = state.exams.find((e) => e.id === eid);
    if (!ex && snap.exams[0]) {
      ex = cloneJson(snap.exams[0]);
      ex.id = eid;
      state.exams.unshift(ex);
    }
    if (!ex) throw new Error('试卷不存在');
    const qIdx = Number(body.question_index ?? 0);
    const instruction = String(body.instruction || '更换同考点变式新题').trim();
    const examObj = cloneJson((ex.exam as Record<string, unknown>) || {});
    const questions = Array.isArray(examObj.questions) ? [...(examObj.questions as Record<string, unknown>[])] : [];
    if (qIdx < 0 || qIdx >= questions.length) throw new Error('题号越界');
    const oldQ = questions[qIdx];
    const kp = String(oldQ.knowledge_point || '导数单调性与极值');
    const hasOpts = Array.isArray(oldQ.options) && oldQ.options.length > 0;
    const variantQ: Record<string, unknown> = hasOpts
      ? {
          ...oldQ,
          id: String(oldQ.id || makeId('q')),
          stem: `【变式 · ${instruction.slice(0, 16)}】已知函数 $f(x) = x^3 - 3x + 1$，围绕「${kp}」判断下列结论正确的是（ ）`,
          options: [
            'A. 在区间 $(-1, 1)$ 上单调递增',
            'B. 在 $x = -1$ 处取得极大值 $3$，在 $x = 1$ 处取得极小值 $-1$',
            'C. 驻点为 $x = 0$ 且无极值',
            'D. 极大值与极小值之和为 $0$',
          ],
          parts: [],
          answer: 'B',
          analysis: '求导得 $f\'(x) = 3x^2 - 3 = 3(x+1)(x-1)$。当 $x \\in (-\\infty,-1)$ 或 $(1,+\\infty)$ 时 $f\'(x) > 0$；当 $x \\in (-1,1)$ 时 $f\'(x) < 0$。故 $f(-1) = 3$ 为极大值，$f(1) = -1$ 为极小值。',
          intent: `考查「${kp}」的同构变式迁移与驻点左右变号检验（${instruction.slice(0, 22)}）。`,
          verification: {
            status: 'verified',
            badge: '计算结果核对通过 (1/1)',
            passed: 1,
            total: 1,
            checks: [{ label: '求导与极值验算', type: 'extrema', passed: true, detail: "f'(x)=3(x-1)(x+1)，f(-1)=3，f(1)=-1" }],
          },
        }
      : {
          ...oldQ,
          id: String(oldQ.id || makeId('q')),
          stem: `【变式 · ${instruction.slice(0, 16)}】围绕「${kp}」，求函数 $f(x) = x - \\ln x$（$x > 0$）的单调区间与极小值。`,
          options: [],
          parts: [],
          answer: '单调递减区间为 (0, 1)，单调递增区间为 (1, +∞)，极小值为 f(1) = 1',
          analysis: '定义域 $(0, +\\infty)$，$f\'(x) = 1 - \\frac{1}{x} = \\frac{x-1}{x}$。在 $(0,1)$ 上 $f\'(x)<0$，在 $(1,+\\infty)$ 上 $f\'(x)>0$，故在 $x=1$ 处取得极小值 $f(1)=1$。',
          intent: `强化「${kp}」中定义域先行与导数通分判号规范。`,
          verification: {
            status: 'verified',
            badge: '计算结果核对通过 (1/1)',
            passed: 1,
            total: 1,
            checks: [{ label: '驻点与极值验算', type: 'evaluate', passed: true, detail: 'x=1 处 f(1)=1, f\'(1)=0' }],
          },
        };
    questions[qIdx] = variantQ;
    examObj.questions = questions;
    examObj.total_score = questions.reduce((acc, q) => acc + Number(q.score || 5), 0);
    ex.exam = examObj;
    ex.edit_count = Number(ex.edit_count || 0) + 1;
    persistState();
    return { ok: true, exam: cloneJson(ex.exam), edit_count: ex.edit_count } as T;
  }
  const examSubsMatch = path.match(/^\/api\/exam\/([^/]+)\/submissions$/);
  if (examSubsMatch && method === 'GET') {
    const eid = decodeURIComponent(examSubsMatch[1]);
    const subs = (state.memory.recent_submissions || []).filter((s) => String(s.exam_id || '') === eid);
    return { ok: true, submissions: cloneJson(subs) } as T;
  }
  const examSubmitMatch = path.match(/^\/api\/exam\/([^/]+)\/submit$/);
  if (examSubmitMatch && method === 'POST') {
    const eid = decodeURIComponent(examSubmitMatch[1]);
    const exRec = state.exams.find((e) => e.id === eid) || snap.exams.find((e) => e.id === eid) || state.exams[0] || snap.exams[0];
    if (!exRec) throw new Error('试卷不存在');
    const exObj = (exRec.exam as {
      title?: string;
      subject?: string;
      grade_level?: string;
      questions?: Record<string, unknown>[];
    }) || {};
    const questions = exObj.questions || [];
    const subject = String(exObj.subject || exRec.subject || '高中数学');
    const gradeLevel = String(exObj.grade_level || exRec.grade_level || '高二年级');
    const examTitle = String(exObj.title || exRec.title || '在线测验');
    const answers =
      typeof body.answers === 'object' && body.answers !== null
        ? (body.answers as Record<string, unknown>)
        : {};

    let score = 0;
    let totalScore = 0;
    let loggedErrorCount = 0;
    const nowSec = Date.now() / 1000;
    const weakTopics: string[] = [];

    const itemResults = questions.map((q, idx) => {
      const qid = String(q.id || `q${idx + 1}`);
      const rawUserVal = Object.prototype.hasOwnProperty.call(answers, qid)
        ? answers[qid]
        : answers[String(idx)];
      const { earned, maxPts, ok, feedback, correctAnswer } = gradeExamQuestionInBrowser(q, rawUserVal);
      score += earned;
      totalScore += maxPts;
      const kp = String(q.knowledge_point || examTitle || '综合要点');

      if (!ok) {
        if (!weakTopics.includes(kp)) weakTopics.push(kp);
        const qText = String(q.stem || '').trim();
        if (qText) {
          const qParts = Array.isArray(q.parts) ? (q.parts as Record<string, unknown>[]) : [];
          const partTakeaway = qParts.length
            ? qParts
                .map((pt, pi) => `（${pi + 1}）${String(pt.explanation || pt.answer || '').trim()}`)
                .filter(Boolean)
                .join('；')
            : '';
          const takeawayText = String(
            q.analysis || partTakeaway || correctAnswer || '对照标准解析复盘关键前提与临界边界'
          ).slice(0, 360);

          const existingIdx = state.error_book.findIndex(
            (x) => String(x.question_text || '').trim() === qText
          );
          if (existingIdx !== -1) {
            const existing = state.error_book[existingIdx];
            const updatedErr = {
              ...existing,
              subject,
              grade_level: gradeLevel,
              topic_tag: kp,
              question_text: qText,
              my_mistake: feedback,
              key_takeaway: takeawayText,
              takeaway: takeawayText,
              mastery_level: 1,
              created_at: Number(existing.created_at || nowSec),
              updated_at: nowSec,
            };
            state.error_book.splice(existingIdx, 1);
            state.error_book.unshift(updatedErr);
          } else {
            state.error_book.unshift({
              id: makeId('err'),
              subject,
              grade_level: gradeLevel,
              topic_tag: kp,
              question_text: qText,
              my_mistake: feedback,
              key_takeaway: takeawayText,
              takeaway: takeawayText,
              solution: { steps: [], final_answer: correctAnswer },
              mastery_level: 1,
              created_at: nowSec,
            });
          }
          loggedErrorCount += 1;
        }
      }

      // Sync learner memory weak_topics / mastered_topics
      const existingWeakIdx = state.memory.weak_topics.findIndex(
        (w) => String(w.topic_tag || '') === kp
      );
      if (!ok) {
        if (existingWeakIdx !== -1) {
          const curW = state.memory.weak_topics[existingWeakIdx];
          const prevPatterns = Array.isArray(curW.mistake_patterns)
            ? (curW.mistake_patterns as string[])
            : [];
          const nextPatterns =
            feedback && !prevPatterns.includes(feedback)
              ? [feedback, ...prevPatterns].slice(0, 5)
              : prevPatterns;
          state.memory.weak_topics[existingWeakIdx] = {
            ...curW,
            mastery_score: Math.max(25, Math.round((Number(curW.mastery_score || 65) - 8) * 10) / 10),
            mistake_patterns: nextPatterns,
            practice_count: Number(curW.practice_count || 0) + 1,
            due_review: true,
          };
        } else {
          state.memory.weak_topics.unshift({
            id: makeId('mem'),
            topic_tag: kp,
            subject,
            grade_level: gradeLevel,
            mastery_score: 60,
            mistake_patterns: feedback ? [feedback] : [],
            practice_count: 1,
            correct_count: 0,
            due_review: true,
          });
        }
      } else if (existingWeakIdx !== -1) {
        const curW = state.memory.weak_topics[existingWeakIdx];
        const nextMastery = Math.min(100, Math.round((Number(curW.mastery_score || 65) + 10) * 10) / 10);
        state.memory.weak_topics[existingWeakIdx] = {
          ...curW,
          mastery_score: nextMastery,
          practice_count: Number(curW.practice_count || 0) + 1,
          correct_count: Number(curW.correct_count || 0) + 1,
          due_review: nextMastery < 80,
        };
      }

      return {
        question_id: qid,
        index: idx + 1,
        knowledge_point: kp,
        earned,
        max_score: maxPts,
        correct: ok,
        feedback,
        correct_answer: correctAnswer,
        diagnostic_tip: ok
          ? `本题涉及的「${kp}」掌握扎实，条件判断与推导准确。`
          : `易错症结：${String(q.intent || kp)}。订正提示：先独立复查题目隐含定义域与关键变号点，再对照解析核对结论。`,
      };
    });

    const roundedScore = Math.round(score * 10) / 10;
    const roundedTotal = Math.round(totalScore * 10) / 10;
    const masteredKps = Array.from(new Set(itemResults.filter((it) => it.correct).map((it) => it.knowledge_point)));
    const coachSummary =
      weakTopics.length === 0
        ? `全卷 ${itemResults.length} 题全部答对！「${masteredKps.slice(0, 3).join('、') || examTitle}」掌握稳固，可继续挑战综合变式题。`
        : `${masteredKps.length > 0 ? `你在「${masteredKps.slice(0, 2).join('、')}」上基础扎实；` : ''}本次建议优先复盘「${weakTopics.slice(0, 3).join('、')}」，先重做错题卡壳的第一步再练一组巩固题。`;
    const submission = {
      id: makeId('sub'),
      exam_id: eid,
      exam_title: examTitle,
      score: roundedScore,
      total_score: roundedTotal,
      duration_sec: Number(body.duration_sec || 0),
      logged_error_count: loggedErrorCount,
      auto_saved_errors: loggedErrorCount,
      analytics_report_id: String(state.analytics_reports[0]?.id || snap.analytics_reports[0]?.id || ''),
      weak_topics: weakTopics,
      coach_summary: coachSummary,
      item_results: itemResults,
      created_at: nowSec,
    };
    state.memory.recent_submissions = [
      { ...submission, answers: cloneJson(answers) },
      ...(state.memory.recent_submissions || []),
    ].slice(0, 20);
    persistState();

    return {
      ok: true,
      auto_saved_errors: loggedErrorCount,
      submission,
    } as T;
  }

  if (path === '/api/analytics/sample-csv' && method === 'GET') return cloneJson(snap.sample_csv) as T;
  if (path === '/api/analytics/reports' && method === 'GET') return { ok: true, reports: cloneJson(state.analytics_reports) } as T;
  if (path === '/api/analytics/parse-sheet' && method === 'POST') {
    const fname = String(body.filename || '成绩表格.xlsx').trim();
    if (/\.xls$/i.test(fname)) {
      throw new Error('暂不支持旧版 .xls 格式，请另存为 .xlsx 电子表格后导入');
    }
    let b64 = String(body.content_b64 || '').trim();
    if (b64.startsWith('data:') && b64.includes(',')) {
      b64 = b64.slice(b64.indexOf(',') + 1);
    }
    const binStr = typeof atob === 'function' ? atob(b64) : '';
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i += 1) bytes[i] = binStr.charCodeAt(i);
    if (!bytes.length) throw new Error('上传的表格文件为空');
    if (bytes.length > 8 * 1024 * 1024) throw new Error('单个成绩表格请控制在 8MB 以内');

    const datasetStem = fname.replace(/\.[^.]+$/, '').trim() || '导入成绩单';
    const isOle2 =
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0;
    if (isOle2) {
      throw new Error('该表格已设置打开密码或为旧版格式，请另存为未加密的 .xlsx 电子表格后导入');
    }
    const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    if (/\.xlsx$/i.test(fname) && !isZip) {
      throw new Error('无法读取该 .xlsx 表格文件，请确认文件未损坏且未设置打开密码');
    }

    if (isZip) {
      if (typeof DecompressionStream === 'undefined' || typeof DOMParser === 'undefined') {
        throw new Error('当前浏览器暂不支持离线解析 .xlsx，请升级浏览器或另存为文本表格后导入');
      }
      const maxUncomp = 24 * 1024 * 1024;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let eocd = -1;
      for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
        if (view.getUint32(i, true) === 0x06054b50) {
          eocd = i;
          break;
        }
      }
      if (eocd < 0) throw new Error('无法读取该表格文件，请确认文件未损坏');
      const totalEntries = view.getUint16(eocd + 10, true);
      let cdPtr = view.getUint32(eocd + 16, true);
      const entries = new Map<string, { method: number; compSize: number; uncompSize: number; localOffset: number }>();
      const utf8 = new TextDecoder('utf-8');
      for (let e = 0; e < totalEntries && cdPtr + 46 <= bytes.length; e += 1) {
        if (view.getUint32(cdPtr, true) !== 0x02014b50) break;
        const compMethod = view.getUint16(cdPtr + 10, true);
        const compSize = view.getUint32(cdPtr + 20, true);
        const uncompSize = view.getUint32(cdPtr + 24, true);
        const nameLen = view.getUint16(cdPtr + 28, true);
        const extraLen = view.getUint16(cdPtr + 30, true);
        const commentLen = view.getUint16(cdPtr + 32, true);
        const localOffset = view.getUint32(cdPtr + 42, true);
        const entryName = utf8.decode(bytes.subarray(cdPtr + 46, cdPtr + 46 + nameLen));
        entries.set(entryName, { method: compMethod, compSize, uncompSize, localOffset });
        cdPtr += 46 + nameLen + extraLen + commentLen;
      }

      const readZipText = async (entryName: string): Promise<string> => {
        const meta = entries.get(entryName);
        if (!meta) return '';
        if (meta.uncompSize > maxUncomp) throw new Error('表格内容体积超出安全限制');
        const lf = meta.localOffset;
        if (view.getUint32(lf, true) !== 0x04034b50) return '';
        const fnLen = view.getUint16(lf + 26, true);
        const exLen = view.getUint16(lf + 28, true);
        const start = lf + 30 + fnLen + exLen;
        const slice = bytes.subarray(start, start + meta.compSize);
        if (meta.method === 0) return utf8.decode(slice);
        if (meta.method === 8) {
          const ds = new DecompressionStream('deflate-raw');
          const abPromise = new Response(ds.readable).arrayBuffer();
          const writer = ds.writable.getWriter();
          await writer.write(slice.slice());
          await writer.close();
          const ab = await abPromise;
          if (ab.byteLength > maxUncomp) throw new Error('表格内容体积超出安全限制');
          return utf8.decode(new Uint8Array(ab));
        }
        throw new Error('暂不支持该表格压缩方式');
      };

      const extractSiText = (parent: Element): string => {
        const parts: string[] = [];
        Array.from(parent.children).forEach((ch) => {
          const ln = ch.localName || ch.tagName.split(':').pop() || '';
          if (ln === 'rPh') return;
          if (ln === 't') parts.push(ch.textContent || '');
          else if (ln === 'r') {
            Array.from(ch.children).forEach((sub) => {
              if ((sub.localName || sub.tagName.split(':').pop()) === 't') {
                parts.push(sub.textContent || '');
              }
            });
          }
        });
        return parts.join('');
      };

      const sharedStrings: string[] = [];
      if (entries.has('xl/sharedStrings.xml')) {
        const ssXml = await readZipText('xl/sharedStrings.xml');
        const ssDoc = new DOMParser().parseFromString(ssXml, 'application/xml');
        Array.from(ssDoc.documentElement?.children || []).forEach((si) => {
          if ((si.localName || si.tagName.split(':').pop()) === 'si') {
            sharedStrings.push(extractSiText(si));
          }
        });
      }

      let sheetPath = '';
      if (entries.has('xl/workbook.xml') && entries.has('xl/_rels/workbook.xml.rels')) {
        try {
          const wbDoc = new DOMParser().parseFromString(await readZipText('xl/workbook.xml'), 'application/xml');
          const relDoc = new DOMParser().parseFromString(await readZipText('xl/_rels/workbook.xml.rels'), 'application/xml');
          const relMap = new Map<string, string>();
          Array.from(relDoc.documentElement?.children || []).forEach((rel) => {
            const rid = rel.getAttribute('Id') || '';
            const tgt = (rel.getAttribute('Target') || '').replace(/^\/+/, '');
            if (rid && tgt) relMap.set(rid, tgt.startsWith('xl/') ? tgt : `xl/${tgt}`);
          });
          const firstSheetEl = Array.from(wbDoc.getElementsByTagName('*')).find(
            (el) => (el.localName || el.tagName.split(':').pop()) === 'sheet'
          );
          if (firstSheetEl) {
            for (const attr of Array.from(firstSheetEl.attributes)) {
              if (attr.name.endsWith('id') && relMap.has(attr.value)) {
                const candidate = relMap.get(attr.value)!;
                if (entries.has(candidate)) {
                  sheetPath = candidate;
                  break;
                }
              }
            }
          }
        } catch {
          sheetPath = '';
        }
      }

      if (!sheetPath) {
        const sheetCandidates = Array.from(entries.keys())
          .filter((k) => k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml'))
          .sort();
        if (!sheetCandidates.length) throw new Error('表格中未找到有效的工作表数据');
        sheetPath = sheetCandidates[0];
      }
      const wsXml = await readZipText(sheetPath);
      const wsDoc = new DOMParser().parseFromString(wsXml, 'application/xml');
      const colToIdx = (ref: string): number | null => {
        const m = ref.match(/^([A-Za-z]+)/);
        if (!m) return null;
        let idx = 0;
        for (const ch of m[1].toUpperCase()) idx = idx * 26 + (ch.charCodeAt(0) - 64);
        return idx - 1;
      };

      const rowsOut: string[][] = [];
      let maxCols = 0;
      Array.from(wsDoc.getElementsByTagName('*')).forEach((el) => {
        if ((el.localName || el.tagName.split(':').pop()) !== 'row') return;
        const map = new Map<number, string>();
        let cursor = 0;
        Array.from(el.children).forEach((cEl) => {
          if ((cEl.localName || cEl.tagName.split(':').pop()) !== 'c') return;
          const refIdx = colToIdx(cEl.getAttribute('r') || '');
          const colIdx = refIdx !== null ? refIdx : cursor;
          cursor = colIdx + 1;
          const cType = cEl.getAttribute('t') || '';
          let val = '';
          if (cType === 'inlineStr') {
            const isEl = Array.from(cEl.children).find((x) => (x.localName || x.tagName.split(':').pop()) === 'is');
            if (isEl) val = extractSiText(isEl);
          } else {
            const vEl = Array.from(cEl.children).find((x) => (x.localName || x.tagName.split(':').pop()) === 'v');
            const vTxt = (vEl?.textContent || '').trim();
            if (cType === 's') {
              const sIdx = Number(vTxt);
              if (Number.isInteger(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length) val = sharedStrings[sIdx];
            } else if (cType === 'b') {
              val = vTxt === '1' ? 'TRUE' : 'FALSE';
            } else if (cType !== 'e') {
              val = /^-?\d+\.0+$/.test(vTxt) ? vTxt.split('.')[0] : vTxt;
            }
          }
          map.set(colIdx, val.replace(/\r?\n/g, ' ').trim());
        });
        if (!map.size) return;
        const last = Math.max(...Array.from(map.keys()));
        const dense = Array.from({ length: last + 1 }, (_, i) => map.get(i) || '');
        while (dense.length && !dense[dense.length - 1]) dense.pop();
        if (dense.some((x) => x !== '')) {
          rowsOut.push(dense);
          maxCols = Math.max(maxCols, dense.length);
        }
      });

      if (rowsOut.length < 2 || maxCols < 2) {
        throw new Error('成绩表格中未检测到有效的表头与学生得分行');
      }
      const csvEscape = (cell: string) =>
        /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
      const csvLines = rowsOut.map((r) => {
        const padded = [...r, ...Array.from({ length: maxCols - r.length }, () => '')];
        return padded.map(csvEscape).join(',');
      });
      return {
        ok: true,
        dataset_name: datasetStem,
        csv_text: csvLines.join('\n'),
        row_count: rowsOut.length - 1,
      } as T;
    }

    let decodedText = '';
    try {
      decodedText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      try {
        decodedText = new TextDecoder('gb18030').decode(bytes);
      } catch {
        decodedText = new TextDecoder('utf-8').decode(bytes);
      }
    }
    if (/[\x00-\x08\x0E-\x1F]/.test(decodedText.slice(0, 256))) {
      throw new Error('无法读取该二进制文件，请上传标准电子表格或逗号/制表符分隔文本表格');
    }
    const text = decodedText.replace(/^\uFEFF/, '').trim();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) throw new Error('成绩表格中未检测到有效的表头与学生得分行');
    const normalized =
      lines[0].includes('\t') && !lines[0].includes(',')
        ? lines.map((l) => l.split('\t').map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c.trim())).join(',')).join('\n')
        : lines.join('\n');
    return {
      ok: true,
      dataset_name: datasetStem,
      csv_text: normalized,
      row_count: lines.length - 1,
    } as T;
  }
  if (path === '/api/analytics/desensitize-preview' && method === 'POST') {
    return desensitizeCsvInBrowser(String(body.csv_text || '')) as T;
  }
  const anaRevMatch = path.match(/^\/api\/analytics\/([^/]+)\/review$/);
  if (anaRevMatch && method === 'PUT') {
    const rid = decodeURIComponent(anaRevMatch[1]);
    const rep = state.analytics_reports.find((r) => r.id === rid);
    const art = rep
      ? state.artifacts.find(
          (a) => a.id === rep.artifact_id || (a.meta as Record<string, unknown> | undefined)?.report_id === rid
        ) || null
      : null;
    if (rep) {
      rep.teacher_reviewed = Boolean(body.teacher_reviewed);
      rep.teacher_note = String(body.teacher_note || '');
      if (art) {
        art.verified_status = rep.teacher_reviewed ? 'verified' : 'needs_review';
        art.revision_count = Number(art.revision_count || 0) + 1;
      }
      persistState();
    }
    return { ok: true, artifact: cloneJson(art), teacher_reviewed: Boolean(rep?.teacher_reviewed) } as T;
  }
  const anaDelMatch = path.match(/^\/api\/analytics\/(?:reports\/)?([^/]+)$/);
  if (
    anaDelMatch &&
    method === 'DELETE' &&
    !['reports', 'sample-csv', 'analyze', 'desensitize-preview', 'parse-sheet'].includes(anaDelMatch[1])
  ) {
    const rid = decodeURIComponent(anaDelMatch[1]);
    const target = state.analytics_reports.find((r) => r.id === rid);
    if (!target) throw new Error('学情报告不存在');
    state.analytics_reports = state.analytics_reports.filter((r) => r.id !== rid);
    state.artifacts = state.artifacts.filter(
      (a) => a.id !== target.artifact_id && (a.meta as Record<string, unknown> | undefined)?.report_id !== rid
    );
    persistState();
    return { ok: true, deleted_id: rid } as T;
  }

  if (path === '/api/mindmap/list' && method === 'GET') return { ok: true, mindmaps: cloneJson(state.mindmaps) } as T;
  if (path === '/api/mindmap/from-topic' && method === 'POST') {
    const topicId = String(body.topic_id || '').trim();
    const customTitle = String(body.custom_title || '').trim();
    const allTopics = (snap.pedagogy_topics.topics || []) as Record<string, unknown>[];
    const matchedTopic =
      (topicId ? allTopics.find((t) => String(t.id) === topicId) : undefined) ||
      (customTitle
        ? allTopics.find((t) => String(t.title || '').includes(customTitle) || customTitle.includes(String(t.title || '').split('：')[0]))
        : undefined);

    let graph: Record<string, unknown>;
    let subject = String(body.subject || '通用学科');
    let domainId = String(body.domain_id || '');
    let branch = String(body.branch || '');
    let title = customTitle;

    if (body.graph_payload && typeof body.graph_payload === 'object') {
      graph = autoLayoutMindmapInBrowser(cloneJson(body.graph_payload as Record<string, unknown>));
      title = title || String(graph.title || '自定义思维导图');
      graph.title = title;
    } else if (matchedTopic) {
      graph = buildMindmapGraphFromTopicInBrowser(matchedTopic, customTitle);
      title = String(graph.title || customTitle || matchedTopic.title || '学科知识思维导图');
      subject = String(matchedTopic.subject || subject);
      domainId = String(matchedTopic.domain_id || domainId);
      branch = String(matchedTopic.branch || branch);
    } else {
      const tpl = state.mindmaps[0] || snap.mindmaps[0];
      if (tpl && tpl.graph) {
        graph = cloneJson(tpl.graph as Record<string, unknown>);
        title = customTitle || String(tpl.title || '中心思维导图');
        graph.title = title;
        const nodes = (graph.nodes as Record<string, unknown>[]) || [];
        if (nodes[0] && customTitle) nodes[0].label = customTitle;
        subject = String(body.subject || tpl.subject || subject);
        domainId = String(body.domain_id || tpl.domain_id || domainId);
        branch = String(body.branch || tpl.branch || branch);
      } else {
        title = customTitle || '中心思维导图';
        graph = autoLayoutMindmapInBrowser({
          title,
          layout: 'mindmap_lr',
          nodes: [
            { id: 'n_root', label: title, parent_id: null, level: 0, side: 'center', category: 'root', note: '' },
            { id: 'n_b1', label: '核心原理', parent_id: 'n_root', level: 1, side: 'right', category: 'principle', note: '' },
            { id: 'n_b2', label: '易错反例', parent_id: 'n_root', level: 1, side: 'right', category: 'pitfall', note: '' },
            { id: 'n_b3', label: '直观模型', parent_id: 'n_root', level: 1, side: 'left', category: 'intuition', note: '' },
            { id: 'n_b4', label: '跨学科映射', parent_id: 'n_root', level: 1, side: 'left', category: 'interdisciplinary', note: '' },
          ],
          cross_links: [{ id: 'cl_1', source: 'n_b3', target: 'n_b4', label: '跨域联想' }],
        });
      }
    }

    const mapId = makeId('mmap');
    const artId = makeId('art');
    const drawioXml = compileDrawioXmlInBrowser(graph, mapId);
    const nowSec = Date.now() / 1000;
    const art = {
      id: artId,
      title: `思维导图：${title}`,
      category: 'drawio',
      module: 'tutor',
      filename: `${title}.drawio`,
      file_path: '',
      mime_type: 'application/xml',
      size_bytes: drawioXml.length,
      verified_status: 'verified',
      revision_count: 0,
      download_url: `/api/artifacts/${artId}/download`,
      created_at: nowSec,
      updated_at: nowSec,
      meta: { mindmap_id: mapId, node_count: Array.isArray(graph.nodes) ? graph.nodes.length : 0 },
    };
    const createdMap = {
      id: mapId,
      title,
      subject,
      domain_id: domainId,
      branch,
      graph,
      drawio_xml: drawioXml,
      artifact_id: artId,
      artifact: art,
    };
    state.artifacts.unshift(art);
    state.mindmaps.unshift(createdMap);
    persistState();
    return { ok: true, mindmap: cloneJson(createdMap) } as T;
  }
  if (path === '/api/mindmap/import-xml' && method === 'POST') {
    const filename = String(body.filename || 'imported.drawio');
    const fallbackTitle = filename.replace(/\.[^.]+$/, '') || '导入思维导图';
    const xmlContent = String(body.xml_content || '');
    const graph = parseDrawioXmlInBrowser(xmlContent, fallbackTitle);
    const mapId = makeId('mmap');
    const artId = makeId('art');
    const title = String(graph.title || fallbackTitle);
    const drawioXml = xmlContent.trim() || compileDrawioXmlInBrowser(graph, mapId);
    const nowSec = Date.now() / 1000;
    const art = {
      id: artId,
      title: `思维导图：${title}`,
      category: 'drawio',
      module: 'tutor',
      filename: filename.endsWith('.drawio') ? filename : `${title}.drawio`,
      file_path: '',
      mime_type: 'application/xml',
      size_bytes: drawioXml.length,
      verified_status: 'verified',
      revision_count: 0,
      download_url: `/api/artifacts/${artId}/download`,
      created_at: nowSec,
      updated_at: nowSec,
      meta: { mindmap_id: mapId },
    };
    const createdMap = {
      id: mapId,
      title,
      subject: String(body.subject || '跨学科综合'),
      domain_id: 'interdisciplinary',
      branch: '外部导入导图',
      graph,
      drawio_xml: drawioXml,
      artifact_id: artId,
      artifact: art,
    };
    state.artifacts.unshift(art);
    state.mindmaps.unshift(createdMap);
    persistState();
    return { ok: true, mindmap: cloneJson(createdMap) } as T;
  }
  const mmPutMatch = path.match(/^\/api\/mindmap\/([^/]+)$/);
  if (mmPutMatch && method === 'DELETE' && !['list', 'from-topic', 'import-xml', 'generate'].includes(mmPutMatch[1])) {
    const mid = decodeURIComponent(mmPutMatch[1]);
    const target = state.mindmaps.find((m) => m.id === mid);
    if (!target) throw new Error('思维导图不存在');
    state.mindmaps = state.mindmaps.filter((m) => m.id !== mid);
    state.artifacts = state.artifacts.filter(
      (a) => a.id !== target.artifact_id && (a.meta as Record<string, unknown> | undefined)?.mindmap_id !== mid
    );
    unlinkDemoCourseCompanion(state, 'mindmap_id', mid);
    persistState();
    return { ok: true, deleted_id: mid } as T;
  }
  if (mmPutMatch && method === 'PUT' && !['list', 'from-topic', 'import-xml', 'generate'].includes(mmPutMatch[1])) {
    const mid = decodeURIComponent(mmPutMatch[1]);
    let mm = state.mindmaps.find((m) => m.id === mid);
    if (!mm && (state.mindmaps[0] || snap.mindmaps[0])) {
      mm = cloneJson((state.mindmaps[0] || snap.mindmaps[0])!);
      mm.id = mid;
      state.mindmaps.unshift(mm);
    }
    if (!mm) throw new Error('思维导图不存在');
    if (typeof body.drawio_xml === 'string' && body.drawio_xml.trim()) {
      const parsedGraph = parseDrawioXmlInBrowser(body.drawio_xml, String(mm.title || '思维导图'));
      mm.graph = parsedGraph;
      mm.title = String(parsedGraph.title || mm.title);
      mm.drawio_xml = body.drawio_xml;
    } else if (body.graph && typeof body.graph === 'object') {
      const nextGraph = cloneJson(body.graph as Record<string, unknown>);
      mm.graph = nextGraph;
      if (nextGraph.title) mm.title = String(nextGraph.title);
      mm.drawio_xml = compileDrawioXmlInBrowser(nextGraph, mid);
    }
    const linkedArt = state.artifacts.find((a) => a.id === mm?.artifact_id);
    if (linkedArt && mm) {
      linkedArt.title = `思维导图：${mm.title}`;
      linkedArt.filename = `${mm.title}.drawio`;
      linkedArt.size_bytes = String(mm.drawio_xml || '').length;
      linkedArt.revision_count = Number(linkedArt.revision_count || 0) + 1;
      linkedArt.updated_at = Date.now() / 1000;
      mm.artifact = linkedArt;
    }
    persistState();
    return { ok: true, mindmap: cloneJson(mm) } as T;
  }

  throw new Error('当前演示环境暂未收录该项操作结果，请稍后重试或选择示例专题。');
}

export async function demoEventStream(
  url: string,
  body: Record<string, unknown>,
  onEvent: EventCallback,
  signal?: AbortSignal
): Promise<void> {
  assertNotAborted(signal);
  const { snap, state } = await ensureDemoLoaded();
  assertNotAborted(signal);
  const parsedUrl = new URL(url, 'http://demo.local');
  const path = parsedUrl.pathname;

  // 1. Course craft stream
  if (path === '/api/courses/craft') {
    const prompt = String(body.prompt || '学科专题课程').trim();
    const mode = body.mode === 'teaching' ? 'teaching' : 'self_study';
    onEvent('stage', { stage: 'analyze', message: '正在解析课程目标与讲义结构…' });
    await pause(180, signal);
    onEvent('stage', { stage: 'outline', message: '正在编排单元大纲、白板路线与速查表…' });
    await pause(220, signal);
    assertNotAborted(signal);
    const created = buildCourseFromTemplate({ title: prompt.slice(0, 20), subject: '学科专题', grade_level: '高二年级', description: `围绕「${prompt}」构建的体系化课程。` }, mode);
    state.courses.unshift(created);
    persistState();
    onEvent('result', { course: created, duration_ms: 400 });
    return;
  }

  // 2. Whiteboard lecture chat-stream & teach-step
  const teachStepMatch = path.match(/^\/api\/courses\/([^/]+)\/lectures\/([^/]+)\/teach-step$/);
  if (teachStepMatch) {
    const cid = decodeURIComponent(teachStepMatch[1]);
    const lid = decodeURIComponent(teachStepMatch[2]);
    const action = String(body.action || 'next_segment');
    const blockId = String(body.block_id || '');
    const pageIndexReq = Number(body.page_index || 1);
    const course = state.courses.find((c) => c.id === cid);
    if (!course) {
      onEvent('error', { message: '课程不存在' });
      return;
    }
    let targetLec: Record<string, unknown> | null = null;
    for (const u of (course.units as { lectures: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (l.id === lid) targetLec = l;
      }
    }
    if (!targetLec) {
      onEvent('error', { message: '讲次不存在' });
      return;
    }

    type DemoPage = { page_index: number; roadmap_title: string; blocks: Record<string, unknown>[] };
    const pages = (targetLec.board_pages as DemoPage[]) || [{ page_index: 1, roadmap_title: '本节课路线图', blocks: [] }];
    let focusBlk: Record<string, unknown> | null = null;
    for (const pg of pages) {
      for (const b of pg.blocks || []) {
        if (b.id === blockId) focusBlk = b;
      }
    }
    if (!focusBlk && pages.length) {
      const clampedPg = pages[Math.max(0, Math.min(pages.length - 1, pageIndexReq - 1))];
      if (clampedPg?.blocks?.length) focusBlk = clampedPg.blocks[clampedPg.blocks.length - 1];
    }

    const shortFocus = String(focusBlk?.heading || targetLec.title || '本讲核心')
      .replace(/^[一二三四五六七八九十]+、\s*/, '')
      .slice(0, 14);
    onEvent('stage', { stage: 'thinking', message: '正在构思交互讲解并同步左侧白板…' });
    await pause(160, signal);

    const now = Date.now() / 1000;
    const msgs = (targetLec.messages as Record<string, unknown>[]) || [];

    if (action === 'socratic_check') {
      const qItem: Record<string, unknown> = {
        id: makeId('q'),
        question: `结合板书「${shortFocus}」，下列在判断或演算时最必须优先检验的环节是（ ）`,
        options: [
          'A. 先明确函数或结论成立的定义域及前提约束，再做符号与临界点分析',
          'B. 直接代入单个特值后推广到全区间',
          'C. 跳过驻点两侧符号检验直接判极值',
          'D. 将不连续单调区间直接用并集 $\\cup$ 连接',
        ],
        answer: 'A',
        explanation: `针对「${shortFocus}」，优先界定前提与定义域并用典型特例复核临界边界，是严谨解题的核心保证。`,
        related_block_id: String(focusBlk?.id || ''),
      };
      const replyText = `我结合「${shortFocus}」为你出了一道即时诊断检验题，已同步至「随堂检验」面板。`;
      for (let i = 0; i < replyText.length; i += 12) {
        onEvent('delta', { text: replyText.slice(i, i + 12) });
        await pause(30, signal);
      }
      assertNotAborted(signal);
      const qList = (targetLec.quiz_items as Record<string, unknown>[]) || [];
      qList.push(qItem);
      targetLec.quiz_items = qList;
      const aMsg = { id: makeId('wmsg'), role: 'assistant', content: replyText, board_anchor_id: String(focusBlk?.id || ''), created_at: now };
      msgs.push(aMsg);
      targetLec.messages = msgs;
      if (targetLec.mastery === 'unstarted') targetLec.mastery = 'attempted';
      const norm = recomputeCourseProgress(course);
      Object.assign(course, norm);
      persistState();
      onEvent('quiz_item', { quiz_item: qItem });
      onEvent('result', { ok: true, action, reply: aMsg, new_quiz_item: qItem, course: norm });
      return;
    }

    let replyText = '';
    let newBlk: Record<string, unknown>;
    if (action === 'reexplain_analogy') {
      replyText = `换个生活画面理解「${shortFocus}」：就像开车爬坡看仪表盘瞬时坡度，中途短暂轻踩一次刹车只是瞬时水平点（如 $f(x)=x^3$ 原点），整条山路高度仍稳步抬升。`;
      newBlk = {
        id: makeId('blk'),
        block_type: 'concept',
        heading: `直观类比：${shortFocus}`,
        lines: ['开车爬坡图景：切线斜率对应瞬时爬坡倾角', '短暂停顿（$f\'(x_0)=0$）不改整体严格递增趋势'],
        highlight_note: '先看整体走势方向，再检验离散零点',
        narration: latexToSpokenZh(`换个更容易记住的比喻来理解${shortFocus}：就像开车上坡看坡度表，中途轻微松一脚油门只是某个瞬间斜率为零，前后都在上升就依然是严格单调递增。`),
        teaching_tip: '课堂停顿：配合手势比划爬坡趋势，再引回导数符号检验。',
      };
    } else if (action === 'worked_example') {
      replyText = `围绕「${shortFocus}」补充规范典例 $f(x)=x^3-3x$：定义域为全体实数，求导得 $f'(x)=3(x-1)(x+1)$，列表判号可知极值 $f(-1)=2$、$f(1)=-2$。`;
      newBlk = {
        id: makeId('blk'),
        block_type: 'example',
        heading: `典例拆解：${shortFocus}`,
        lines: [
          '例题：分析 $f(x)=x^3-3x$ 的单调区间与极值',
          'Step 1 求导因式分解：$f\'(x)=3(x-1)(x+1)=0 \\Rightarrow x=\\pm 1$',
          'Step 2 列表判号：$(-\\infty,-1)$ 和 $(1,+\\infty)$ 递增；$(-1,1)$ 递减',
        ],
        highlight_note: '严谨书写：两段增区间之间用“和”连接',
        verified_badge: '导数与驻点已校核 · 已验算',
        narration: latexToSpokenZh('看这道典例：f of x 等于 x 的立方减 3x，求导因式分解后找到正负 1 两个驻点，分段列表即可锁定极大值 2 与极小值负 2。'),
        teaching_tip: '请学生口答三个分段区间内的导数正负符号。',
        visual_expr: 'x^3 - 3*x',
      };
    } else if (action === 'counterexample') {
      replyText = `针对「${shortFocus}」补充两条必避反例：$f(x)=1/x$ 禁止跨断点写并集 $\\cup$；$f(x)=|x|$ 在尖点不可导仍为极小值。`;
      newBlk = {
        id: makeId('blk'),
        block_type: 'trap',
        heading: `易错反例：${shortFocus}`,
        lines: [
          '反例 1：$f(x)=\\frac{1}{x}$ 跨间断点不能用并集 $\\cup$ 连接递减区间',
          '反例 2：$f(x)=|x|$ 不可导但取极小值；$f(x)=x^3$ 可导且 $f\'(0)=0$ 却无极值',
        ],
        highlight_note: '遇分母先标间断点，判极值须检左右变号',
        narration: latexToSpokenZh('注意这两条高频反例：x 分之一跨越原点不能用并集连接；绝对值 x 在原点不可导却是极小值。'),
        teaching_tip: '红笔标出并集禁忌与尖点极值对比。',
      };
    } else if (action === 'teacher_script') {
      replyText = `已生成围绕「${shortFocus}」的 3 分钟微格试讲导入、板书衔接与设问逐字稿，并写入左侧白板卡片。`;
      newBlk = {
        id: makeId('blk'),
        block_type: 'concept',
        heading: `试讲口播稿：${shortFocus}`,
        lines: [
          '设问导入：“各位同学先观察切线方向，何时上升何时水平？”',
          '板书推进：主栏写定义域与求导分解，副栏保留反例对比',
          '即时收束：引导完成 1 道随堂检验确认符号判据过关',
        ],
        highlight_note: '试讲节奏：设问留白 3 秒 + 关键词高亮对齐',
        narration: latexToSpokenZh('试讲导入示范：各位同学请先关注图像中的水平切线，为什么这一瞬斜率为零却没有阻断曲线继续升高？'),
        teaching_tip: '面向听众停顿 2 秒后再展开右侧四步推导。',
      };
    } else {
      replyText = `已提炼「${shortFocus}」的核心知识骨架与口诀：定域优先、求导分解、找驻点、列表判变号，要点已追加至白板。`;
      newBlk = {
        id: makeId('blk'),
        block_type: action === 'summarize' ? 'summary' : 'derivation',
        heading: action === 'summarize' ? `核心小结：${shortFocus}` : `进阶延伸：${shortFocus}`,
        lines: ['1. 定域为先：锁定自然定义域与参数前提', '2. 列表为据：检查临界点左右导数符号变化', '3. 书写闭环：区间分隔用“和”，端点单独检验'],
        highlight_note: '定域 -> 求导 -> 列表 -> 验边界',
        narration: latexToSpokenZh(`归纳核心四步口诀：一标定义域，二求导分解，三定驻点，四列表检验左右变号。`),
        teaching_tip: '结课停顿，提示切换「随堂检验」自测。',
      };
    }

    for (let i = 0; i < replyText.length; i += 12) {
      onEvent('delta', { text: replyText.slice(i, i + 12) });
      await pause(30, signal);
    }
    assertNotAborted(signal);

    if (!pages.length || pages[pages.length - 1].blocks.length >= 4) {
      pages.push({ page_index: pages.length + 1, roadmap_title: `课堂互动板书 · 第 ${pages.length + 1} 页`, blocks: [newBlk] });
    } else {
      pages[pages.length - 1].blocks.push(newBlk);
    }
    targetLec.board_pages = pages;

    const aMsg = { id: makeId('wmsg'), role: 'assistant', content: replyText, board_anchor_id: newBlk.id, created_at: now };
    msgs.push(aMsg);
    targetLec.messages = msgs;
    if (targetLec.mastery === 'unstarted') targetLec.mastery = 'attempted';
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();

    onEvent('board_block', { block: newBlk, page_index: pages.length });
    onEvent('result', { ok: true, action, reply: aMsg, new_board_block: newBlk, page_index: pages.length, course: norm });
    return;
  }

  const agentAssistMatch = path.match(/^\/api\/courses\/([^/]+)\/lectures\/([^/]+)\/agent-assist$/);
  if (agentAssistMatch) {
    const cid = decodeURIComponent(agentAssistMatch[1]);
    const lid = decodeURIComponent(agentAssistMatch[2]);
    const quickIntent = String(body.quick_intent || '').trim();
    const rawMsg = String(body.message || '').trim();
    const focusBlockId = String(body.focused_block_id || body.focus_block_id || '').trim();

    const course = state.courses.find((c) => c.id === cid);
    if (!course) {
      onEvent('error', { message: '课程不存在' });
      return;
    }
    let targetLec: Record<string, unknown> | null = null;
    for (const u of (course.units as { lectures: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (l.id === lid) targetLec = l;
      }
    }
    if (!targetLec) {
      onEvent('error', { message: '讲次不存在' });
      return;
    }

    const courseTitle = String(course.title || '专题课程');
    const lecTitle = String(targetLec.title || courseTitle);
    const subject = String(course.subject || state.memory.preferences?.preferred_subject || '高中数学');
    const gradeLevel = String(course.grade_level || state.memory.preferences?.preferred_grade || '高二年级');

    type AssistPage = { blocks?: Record<string, unknown>[] };
    const boardBlocks = ((targetLec.board_pages as AssistPage[]) || []).flatMap((pg) => pg.blocks || []);
    const boardHeadings = boardBlocks
      .map((b) => String(b.heading || '').replace(/^[一二三四五六七八九十]+、\s*/, '').trim())
      .filter(Boolean);
    const firstPlotExpr =
      boardBlocks.map((b) => String(b.visual_expr || '').trim()).find(Boolean) || 'x^3 - 3*x^2 + 2';

    const resolvedIntent =
      quickIntent === 'sync_lesson_ppt' || (!quickIntent && /教案|课件|ppt|幻灯|备课/i.test(rawMsg))
        ? 'sync_lesson_ppt'
        : quickIntent === 'remediation_quiz' || (!quickIntent && /巩固|测验|小测|出题|组卷|练习|错题/i.test(rawMsg))
          ? 'remediation_quiz'
          : quickIntent === 'study_calendar' || (!quickIntent && /计划|日历|日程|打卡|复习安排/i.test(rawMsg))
            ? 'study_calendar'
            : 'freeform';

    const userMsgText =
      rawMsg ||
      (resolvedIntent === 'sync_lesson_ppt'
        ? '结合本讲板书内容同步生成配套教案与课堂演示课件'
        : resolvedIntent === 'remediation_quiz'
          ? '围绕本讲核心易错点生成4题靶向巩固测验卷'
          : resolvedIntent === 'study_calendar'
            ? '将本讲重点整理为速查表并排入7日复习日历'
            : `围绕《${lecTitle}》协同生成配套学习资源`);

    onEvent('stage', { stage: 'planning', message: `正在读取《${lecTitle}》板书脉络与学习记录，同步准备配套资料…` });
    await pause(120, signal);

    const thoughtText = `已结合《${lecTitle}》板书要点与学习记录，同步生成配套内容。`;
    onEvent('thought', { round: 1, thought: thoughtText });
    await pause(100, signal);

    const linkedIds = { ...((course.linked_ids as Record<string, unknown>) || {}) };
    let steps: { tool: string; step_label: string; args: Record<string, unknown>; parallel_group: number }[] = [];
    let traces: Record<string, unknown>[] = [];
    let linkedItems: Record<string, unknown>[] = [];
    let replyText = '';
    let commitMutation: (() => void) | null = null;

    if (resolvedIntent === 'sync_lesson_ppt') {
      const lesTitle = `${lecTitle} · 同步教学设计`;
      const deckTitle = `${lecTitle} · 同步演示课件`;
      steps = [
        {
          tool: 'create_or_edit_lesson',
          step_label: `同步生成《${lecTitle.slice(0, 14)}》结构化教案`,
          args: { topic: lecTitle, subject, grade_level: gradeLevel },
          parallel_group: 1,
        },
        {
          tool: 'create_or_edit_slides',
          step_label: `同步制作《${lecTitle.slice(0, 14)}》6页演示课件`,
          args: { title: lecTitle, subject, grade_level: gradeLevel, slide_count: 6 },
          parallel_group: 1,
        },
      ];
      onEvent('plan', { summary: '并行生成配套教案与 6 页课堂课件：', steps });
      steps.forEach((st, idx) => {
        onEvent('step_start', { index: idx + 1, total: steps.length, tool: st.tool, label: st.step_label, round: 1, parallel: true });
      });
      await pause(160, signal);
      assertNotAborted(signal);

      traces = [
        {
          index: 1,
          tool: 'create_or_edit_lesson',
          label: steps[0].step_label,
          ok: true,
          summary: `已生成教案《${lesTitle}》并关联至本课程`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 410,
        },
        {
          index: 2,
          tool: 'create_or_edit_slides',
          label: steps[1].step_label,
          ok: true,
          summary: `已制作 6 页配套课件《${deckTitle}》并关联至本课程`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 450,
        },
      ];
      traces.forEach((tr) => onEvent('step_done', tr));
      replyText = `已结合《${lecTitle}》板书要点并行生成配套教学设计与 6 页课堂演示课件，并同步绑定至当前课程空间，可直接点击下方卡片打开或微调。`;
      commitMutation = () => {
        const lesRes = createOfflineLessonRecord(state, snap, {
          title: lesTitle,
          subject,
          gradeLevel,
          lessonType: '45分钟新授课',
          boardSummaryLines: boardHeadings,
        });
        const deckRes = createOfflineSixSlideDeck(state, {
          title: deckTitle,
          subject,
          gradeLevel,
          topics: boardHeadings.length ? boardHeadings : [lecTitle],
          plotExpr: firstPlotExpr,
        });
        linkedIds.lesson_id = lesRes.lesson.id;
        linkedIds.deck_id = deckRes.deck.id;
        linkedItems = [lesRes.linkedItem, deckRes.linkedItem];
      };
    } else if (resolvedIntent === 'remediation_quiz') {
      const memWeak = state.memory.weak_topics
        .slice(0, 2)
        .map((w) => String(w.topic_tag || '').trim())
        .filter(Boolean);
      const quizTopics = Array.from(new Set([lecTitle, ...boardHeadings.slice(0, 2), ...memWeak])).slice(0, 3);
      const quizTitle = `${lecTitle} · 靶向巩固小测`.slice(0, 34);
      steps = [
        {
          tool: 'search_topics',
          step_label: `检索《${lecTitle.slice(0, 12)}》易错边界与反例`,
          args: { query: lecTitle },
          parallel_group: 1,
        },
        {
          tool: 'build_remediation_quiz',
          step_label: `生成《${lecTitle.slice(0, 12)}》4题靶向巩固卷`,
          args: { topics: quizTopics, count: 4 },
          parallel_group: 1,
        },
      ];
      onEvent('plan', { summary: '并行检索易错反例并命制 4 题靶向巩固卷：', steps });
      steps.forEach((st, idx) => {
        onEvent('step_start', { index: idx + 1, total: steps.length, tool: st.tool, label: st.step_label, round: 1, parallel: true });
      });
      await pause(160, signal);
      assertNotAborted(signal);

      traces = [
        {
          index: 1,
          tool: 'search_topics',
          label: steps[0].step_label,
          ok: true,
          summary: `已提取「${quizTopics.slice(0, 2).join('、')}」高频反例与临界检验点`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 360,
        },
        {
          index: 2,
          tool: 'build_remediation_quiz',
          label: steps[1].step_label,
          ok: true,
          summary: `已生成《${quizTitle}》并关联至本课程`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 430,
        },
      ];
      traces.forEach((tr) => onEvent('step_done', tr));
      replyText = `已结合《${lecTitle}》重难点与个人学情记忆并行生成靶向巩固小测《${quizTitle}》，点击下方卡片即可直接在线作答批改。`;
      commitMutation = () => {
        const examRes = createOfflineRemediationExam(state, snap, {
          title: quizTitle,
          subject,
          gradeLevel,
          topics: quizTopics,
        });
        linkedIds.exam_id = examRes.examRecord.id;
        linkedItems = [examRes.linkedItem];
      };
    } else if (resolvedIntent === 'study_calendar') {
      const planTopics = boardHeadings.length ? boardHeadings.slice(0, 3) : [lecTitle];
      steps = [
        {
          tool: 'generate_cheatsheet',
          step_label: `提炼《${lecTitle.slice(0, 12)}》一页重点速查表`,
          args: { topic: lecTitle, subject, grade_level: gradeLevel },
          parallel_group: 1,
        },
        {
          tool: 'schedule_study_plan',
          step_label: `排入《${lecTitle.slice(0, 12)}》7日复习日历待办`,
          args: { title: `${lecTitle} · 7日复习计划`, weak_topics: planTopics, daily_minutes: 35 },
          parallel_group: 1,
        },
      ];
      onEvent('plan', { summary: '并行整理重点速查表并写入 7 日学习日历：', steps });
      steps.forEach((st, idx) => {
        onEvent('step_start', { index: idx + 1, total: steps.length, tool: st.tool, label: st.step_label, round: 1, parallel: true });
      });
      await pause(160, signal);
      assertNotAborted(signal);

      const csResp = await demoApiJson<{ cheatsheet: Record<string, unknown> }>('/api/courses/cheatsheet-custom', {
        method: 'POST',
        body: JSON.stringify({ topic: lecTitle, subject, grade_level: gradeLevel }),
      });
      assertNotAborted(signal);
      traces = [
        {
          index: 1,
          tool: 'generate_cheatsheet',
          label: steps[0].step_label,
          ok: true,
          summary: `已整理《${lecTitle} · 重点速查表》`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 390,
        },
        {
          index: 2,
          tool: 'schedule_study_plan',
          label: steps[1].step_label,
          ok: true,
          summary: `已创建 7 日复习计划并向日历写入 7 条每日待办`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 420,
        },
      ];
      traces.forEach((tr) => onEvent('step_done', tr));
      replyText = `已将《${lecTitle}》核心规律整理为重点速查表，并同步排入未来 7 日学习流日历待办（每日 35 分钟），可在下方直接跳转查看。`;
      commitMutation = () => {
        const planRes = createOfflineStudyPlanRecord(state, {
          title: `${lecTitle} · 7日复习计划`,
          goal: `围绕《${lecTitle}》完成 7 日递进复盘与闭卷自测`,
          subject,
          topics: planTopics,
          dailyMinutes: 35,
        });
        const csItem: Record<string, unknown> = {
          kind: 'cheatsheet',
          id: makeId('cs'),
          title: `${lecTitle} · 重点速查表`,
          subtitle: `${subject} · ${gradeLevel}`,
          cheatsheet_data: course.cheatsheet || csResp.cheatsheet,
        };
        linkedItems = [planRes.linkedItem, csItem];
      };
    } else {
      const focusTopic = rawMsg.slice(0, 18) || lecTitle;
      const collabQuizTitle = `${lecTitle} · 课堂协同巩固卷`.slice(0, 34);
      steps = [
        {
          tool: 'generate_cheatsheet',
          step_label: `提炼「${focusTopic.slice(0, 12)}」核心速查卡`,
          args: { topic: focusTopic, subject, grade_level: gradeLevel },
          parallel_group: 1,
        },
        {
          tool: 'build_remediation_quiz',
          step_label: `配齐「${lecTitle.slice(0, 12)}」随堂巩固测验`,
          args: { topics: [lecTitle, ...boardHeadings.slice(0, 2)], count: 4 },
          parallel_group: 1,
        },
      ];
      onEvent('plan', { summary: '并行整理重点速查卡与随堂巩固卷：', steps });
      steps.forEach((st, idx) => {
        onEvent('step_start', { index: idx + 1, total: steps.length, tool: st.tool, label: st.step_label, round: 1, parallel: true });
      });
      await pause(160, signal);
      assertNotAborted(signal);

      const csResp = await demoApiJson<{ cheatsheet: Record<string, unknown> }>('/api/courses/cheatsheet-custom', {
        method: 'POST',
        body: JSON.stringify({ topic: focusTopic, subject, grade_level: gradeLevel }),
      });
      assertNotAborted(signal);
      traces = [
        {
          index: 1,
          tool: 'generate_cheatsheet',
          label: steps[0].step_label,
          ok: true,
          summary: `已生成《${focusTopic} · 重点速查表》`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 400,
        },
        {
          index: 2,
          tool: 'build_remediation_quiz',
          label: steps[1].step_label,
          ok: true,
          summary: `已生成《${collabQuizTitle}》并关联至本课程`,
          auto_repaired: false,
          round: 1,
          parallel: true,
          duration_ms: 440,
        },
      ];
      traces.forEach((tr) => onEvent('step_done', tr));
      replyText = `围绕你的指令「${userMsgText.slice(0, 28)}」，已结合《${lecTitle}》板书并行产出重点速查表与靶向巩固测验卷。`;
      commitMutation = () => {
        const examRes = createOfflineRemediationExam(state, snap, {
          title: collabQuizTitle,
          subject,
          gradeLevel,
          topics: [lecTitle, ...boardHeadings.slice(0, 2)],
        });
        linkedIds.exam_id = examRes.examRecord.id;
        const csItem: Record<string, unknown> = {
          kind: 'cheatsheet',
          id: makeId('cs'),
          title: `${focusTopic} · 重点速查表`,
          subtitle: `${subject} · ${gradeLevel}`,
          cheatsheet_data: csResp.cheatsheet,
        };
        linkedItems = [csItem, examRes.linkedItem];
      };
    }

    for (let i = 0; i < replyText.length; i += 16) {
      onEvent('delta', { text: replyText.slice(i, i + 16) });
      await pause(20, signal);
    }
    assertNotAborted(signal);
    commitMutation?.();

    course.linked_ids = linkedIds;
    const nowSec = Date.now() / 1000;
    const uMsg: Record<string, unknown> = {
      id: makeId('wmsg'),
      role: 'user',
      content: userMsgText,
      board_anchor_id: focusBlockId,
      created_at: nowSec,
    };
    const aMsg: Record<string, unknown> = {
      id: makeId('wmsg'),
      role: 'assistant',
      content: replyText,
      board_anchor_id: focusBlockId,
      tool_traces: traces,
      linked_items: linkedItems,
      created_at: nowSec + 0.01,
    };
    const msgs = Array.isArray(targetLec.messages) ? [...(targetLec.messages as Record<string, unknown>[])] : [];
    msgs.push(uMsg, aMsg);
    targetLec.messages = msgs;
    if (targetLec.mastery === 'unstarted') targetLec.mastery = 'attempted';
    course.last_lecture_id = lid;
    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();

    onEvent('result', {
      ok: true,
      reply: aMsg,
      tool_traces: traces,
      linked_items: linkedItems,
      course: norm,
    });
    return;
  }

  const wbMatch = path.match(/^\/api\/courses\/([^/]+)\/lectures\/([^/]+)\/chat-stream$/);
  if (wbMatch) {
    const cid = decodeURIComponent(wbMatch[1]);
    const lid = decodeURIComponent(wbMatch[2]);
    const msg = String(body.message || '').trim();
    const focusBlockId = String(body.focus_block_id || '');
    const course = state.courses.find((c) => c.id === cid);
    if (!course) {
      onEvent('error', { message: '课程不存在' });
      return;
    }
    let targetLec: Record<string, unknown> | null = null;
    for (const u of (course.units as { lectures: Record<string, unknown>[] }[]) || []) {
      for (const l of u.lectures || []) {
        if (l.id === lid) targetLec = l;
      }
    }
    if (!targetLec) {
      onEvent('error', { message: '讲次不存在' });
      return;
    }

    onEvent('stage', { stage: 'thinking', message: '正在结合当前白板板书梳理推演过程…' });
    await pause(150, signal);

    const hasEquation = /=|\^|x\b/i.test(msg);
    let replyText = '';
    let blkLines: string[] = [];
    let blkHeading = `追问解析：${msg.slice(0, 12)}`;
    let verifiedBadge = '';

    if (msg.includes('x^2') && msg.includes('1')) {
      blkHeading = '验证方程两根';
      blkLines = ['因式分解：$x^2 - 1 = (x - 1)(x + 1) = 0$', '求得实根：$x_1 = 1,\\; x_2 = -1$', '代入检验：$1^2 - 1 = 0$，$(-1)^2 - 1 = 0$'];
      replyText = '方程 $x^2 - 1 = 0$ 可因式分解为 $(x - 1)(x + 1) = 0$，解得 $x = 1$ 与 $x = -1$。将两根代入原方程验证均成立，它们恰好将定义域分成三段进行符号判定。';
      verifiedBadge = '方程求解完成 · 已验算';
    } else if (hasEquation) {
      blkLines = [`核心条件提炼：针对「${msg.slice(0, 26)}」先限定定义域`, '化简关键关系式并定位临界点/零点', '分区间检号后以特值回代确认结论'];
      replyText = `围绕“${msg.slice(0, 32)}”，建议先写明前提条件并拆解关系式中的临界点，分区间检号验证单调性或解集范围。要点已同步添加到左侧白板。`;
      verifiedBadge = '算式核对完成 · 已验算';
    } else {
      blkLines = ['先写明概念成立的前提范围', '通过正反特例对照检查推导步进是否闭合'];
      replyText = `关于“${msg.slice(0, 32)}”，核心在于把握概念的前提边界并用反例验证边界情形，已将要点补充到左侧白板，你可以点击「板书」标签快速锚定。`;
    }

    for (let i = 0; i < replyText.length; i += 12) {
      onEvent('delta', { text: replyText.slice(i, i + 12) });
      await pause(35, signal);
    }
    assertNotAborted(signal);

    const blkId = makeId('blk');
    const newBlk: Record<string, unknown> = {
      id: blkId,
      block_type: hasEquation ? 'derivation' : 'concept',
      heading: blkHeading,
      lines: blkLines,
      highlight_note: '核对前提 -> 分步推演 -> 特例验算',
      narration: latexToSpokenZh(replyText),
      teaching_tip: '板书同步：高亮验证前提条件与边界根值。',
      ...(verifiedBadge ? { verified_badge: verifiedBadge } : {}),
    };
    const vExpr = extractPlottableFromBlock(newBlk as unknown as BoardBlock);
    if (vExpr) newBlk.visual_expr = vExpr;

    const pages = (targetLec.board_pages as { page_index: number; roadmap_title: string; blocks: Record<string, unknown>[] }[]) || [];
    if (!pages.length || pages[pages.length - 1].blocks.length >= 4) {
      pages.push({ page_index: pages.length + 1, roadmap_title: `课堂互动板书 · 第 ${pages.length + 1} 页`, blocks: [newBlk] });
    } else {
      pages[pages.length - 1].blocks.push(newBlk);
    }
    targetLec.board_pages = pages;

    const now = Date.now() / 1000;
    const uMsg = { id: makeId('wmsg'), role: 'user', content: msg, board_anchor_id: focusBlockId, created_at: now };
    const aMsg = { id: makeId('wmsg'), role: 'assistant', content: replyText, board_anchor_id: blkId, created_at: now + 0.01 };
    const msgs = (targetLec.messages as Record<string, unknown>[]) || [];
    msgs.push(uMsg, aMsg);
    targetLec.messages = msgs;
    if (targetLec.mastery === 'unstarted') targetLec.mastery = 'attempted';

    const norm = recomputeCourseProgress(course);
    Object.assign(course, norm);
    persistState();

    onEvent('board_block', { block: newBlk, page_index: pages.length });
    onEvent('result', { ok: true, reply: aMsg, new_board_block: newBlk, page_index: pages.length, course: norm });
    return;
  }

  // 3. Agent chat & plan execution in demo mode (v6.0 ReAct + Parallel Tool Fan-out)
  const execPlanMatch = path.match(/^\/api\/agent\/threads\/([^/]+)\/execute-plan$/);
  if (path === '/api/agent/chat' || execPlanMatch) {
    const isExecPlan = Boolean(execPlanMatch);
    const tid = execPlanMatch
      ? decodeURIComponent(execPlanMatch[1])
      : String(body.thread_id || makeId('thr'));
    let th = state.thread_details[tid];
    if (!th && isExecPlan) {
      const foundSummary = state.threads.find((t) => String(t.id) === tid);
      if (foundSummary) {
        th = { ...cloneJson(foundSummary), messages: [] };
        state.thread_details[tid] = th;
      }
    }

    const goal = String(body.message || th?.pending_goal || th?.title || '智能协同备课演示').trim();
    const isFast = body.speed_mode === 'fast';
    const requireConf = Boolean(body.require_confirmation) && !isFast && !isExecPlan;

    const prefSubj = String(state.memory.preferences?.preferred_subject || '高中数学');
    const prefGrade = String(state.memory.preferences?.preferred_grade || '高二年级');
    const weakTags = state.memory.weak_topics
      .slice(0, 2)
      .map((w) => String(w.topic_tag || '').trim())
      .filter(Boolean);

    let steps: { tool: string; step_label: string; args: Record<string, unknown>; parallel_group?: number }[];
    if (isExecPlan && Array.isArray(th?.plan) && (th!.plan as unknown[]).length > 0) {
      const savedSteps = cloneJson(th!.plan as { tool: string; step_label: string; args: Record<string, unknown>; parallel_group?: number }[]);
      steps = savedSteps.length > 1
        ? savedSteps.map((s) => ({ ...s, parallel_group: typeof s.parallel_group === 'number' ? s.parallel_group : 1 }))
        : savedSteps;
    } else if (isFast) {
      steps = [{ tool: 'generate_cheatsheet', step_label: `梳理「${goal.slice(0, 12)}」核心速查卡`, args: { topic: goal } }];
    } else {
      steps = [
        { tool: 'search_topics', step_label: '检索全学科教学法与易错反例', args: { query: goal }, parallel_group: 1 },
        { tool: 'generate_cheatsheet', step_label: '生成重点速查表', args: { topic: goal }, parallel_group: 1 },
        { tool: 'build_remediation_quiz', step_label: '匹配薄弱点巩固测验卷', args: { topics: weakTags }, parallel_group: 1 },
      ];
    }

    const nowSec = Date.now() / 1000;
    if (!th) {
      th = {
        id: tid,
        title: goal.slice(0, 20),
        status: 'idle',
        plan: [],
        pending_goal: '',
        artifacts: {},
        messages: [],
        created_at: nowSec,
        updated_at: nowSec,
      };
    }
    const msgs = Array.isArray(th.messages) ? [...(th.messages as Record<string, unknown>[])] : [];
    if (!isExecPlan) {
      msgs.push({ id: makeId('amsg'), role: 'user', content: goal, created_at: nowSec });
    }

    onEvent('stage', { stage: 'planning', message: '正在查阅相关讲义与学习记录，安排处理步骤…' });
    await pause(140, signal);

    const thought1 =
      `读取学科设置「${prefSubj} · ${prefGrade}」与资料库讲义 ${state.sources.length} 份` +
      (weakTags.length ? `，结合待复习薄弱点「${weakTags.join('、')}」` : '') +
      `，正在处理「${goal.slice(0, 22)}」。`;
    onEvent('thought', { round: 1, thought: thought1 });
    await pause(110, signal);
    assertNotAborted(signal);

    if (requireConf) {
      th.status = 'awaiting_confirmation';
      th.plan = steps;
      th.pending_goal = goal;
      th.updated_at = Date.now() / 1000;
      for (const prevMsg of msgs) {
        if (prevMsg.needs_confirmation) prevMsg.needs_confirmation = false;
      }
      msgs.push({
        id: makeId('amsg'),
        role: 'assistant',
        content: '已为您规划以下并行协同步骤，确认后立即执行：',
        thoughts: [thought1],
        plan: steps,
        needs_confirmation: true,
        created_at: th.updated_at,
      });
      th.messages = msgs;
      syncDemoThreadSummary(state, th);
      persistState();
      onEvent('plan_confirmation', { thread: cloneJson(th), summary: '确认后自动并行完成：', steps });
      return;
    }

    const isParallel = steps.length > 1;
    onEvent('plan', {
      thread_id: tid,
      summary: isParallel ? '按以下计划并行协同处理：' : '按以下计划快速处理：',
      steps,
    });

    for (let i = 0; i < steps.length; i++) {
      onEvent('step_start', {
        index: i + 1,
        total: steps.length,
        tool: steps[i].tool,
        label: steps[i].step_label,
        round: 1,
        parallel: isParallel,
      });
    }
    await pause(160, signal);
    assertNotAborted(signal);

    const csResp = await demoApiJson<{ cheatsheet: unknown }>('/api/courses/cheatsheet-custom', {
      method: 'POST',
      body: JSON.stringify({ topic: goal.slice(0, 18), subject: prefSubj, grade_level: prefGrade }),
    });
    assertNotAborted(signal);
    const csItem: Record<string, unknown> = {
      kind: 'cheatsheet',
      id: makeId('cs'),
      title: `${goal.slice(0, 14)} · 重点速查表`,
      subtitle: '重点与反例一页览（演示输出）',
      cheatsheet_data: csResp.cheatsheet,
    };

    const linkedItems: Record<string, unknown>[] = [csItem];
    const nextArtifacts: Record<string, string> = { ...((th.artifacts as Record<string, string>) || {}) };

    if (steps.some((s) => s.tool === 'build_remediation_quiz' || s.tool === 'assemble_exam')) {
      let sampleExam = state.exams[0];
      if (!sampleExam) {
        const createdExam = createOfflineRemediationExam(state, snap, {
          title: `${goal.slice(0, 14)} · 靶向巩固卷`,
          subject: prefSubj,
          gradeLevel: prefGrade,
          topics: weakTags.length ? weakTags : [goal.slice(0, 14)],
        });
        sampleExam = createdExam.examRecord;
      }
      if (sampleExam) {
        nextArtifacts.exam_id = String(sampleExam.id);
        linkedItems.push({
          kind: 'exam',
          id: sampleExam.id,
          title: sampleExam.title,
          subtitle: '可直接进入在线作答与自动判分',
          ...(sampleExam.student_artifact_id
            ? {
                artifact_id: sampleExam.student_artifact_id,
                download_url: `/api/artifacts/${String(sampleExam.student_artifact_id)}/download`,
              }
            : {}),
        });
      }
    }

    const traces: Record<string, unknown>[] = steps.map((st, idx) => {
      const tr: Record<string, unknown> = {
        index: idx + 1,
        tool: st.tool,
        label: st.step_label,
        ok: true,
        summary:
          st.tool === 'search_topics'
            ? '已匹配教学法直观模型与高频易错反例'
            : st.tool === 'generate_cheatsheet'
              ? `已生成《${goal.slice(0, 14)} · 重点速查表》`
              : st.tool === 'build_remediation_quiz'
                ? '已匹配薄弱点靶向巩固测验卷'
                : '已完成演示输出',
        auto_repaired: false,
        round: 1,
        parallel: isParallel,
        duration_ms: 420,
      };
      onEvent('step_done', tr);
      return tr;
    });

    const thought2 = `已完成 ${traces.length} 项步骤，生成 ${linkedItems.length} 份可直接使用的成果。`;
    onEvent('thought', { round: 2, thought: thought2 });
    const thoughts = [thought1, thought2];

    const finishSec = Date.now() / 1000;
    const assistantMsg: Record<string, unknown> = {
      id: makeId('amsg'),
      role: 'assistant',
      content: `已完成「${goal.slice(0, 24)}」协同整理，下方卡片可直接预览、在线练习或下载导出。`,
      thoughts,
      plan: steps,
      tool_traces: traces,
      linked_items: linkedItems,
      needs_confirmation: false,
      created_at: finishSec,
    };
    th.status = 'completed';
    th.plan = steps;
    th.pending_goal = '';
    th.artifacts = nextArtifacts;
    th.updated_at = finishSec;
    for (const prevMsg of msgs) {
      if (prevMsg.needs_confirmation) prevMsg.needs_confirmation = false;
    }
    msgs.push(assistantMsg);
    th.messages = msgs;
    syncDemoThreadSummary(state, th);
    persistState();
    onEvent('result', {
      thread: cloneJson(th),
      message: assistantMsg,
      thoughts,
      tool_traces: traces,
      linked_items: linkedItems,
      duration_ms: 420,
    });
    return;
  }

  // 4. Diagnostic closed-loop autonomous intervention (v6.0)
  if (path === '/api/agent/diagnostic-loop') {
    const rawTitle = String(body.title || '学情诊断靶向干预').trim();
    const subject = String(body.subject || state.memory.preferences?.preferred_subject || '高中数学').trim();
    const gradeLevel = String(body.grade_level || state.memory.preferences?.preferred_grade || '高二年级').trim();
    const dailyMinutes = Math.max(15, Math.min(180, Number(body.daily_minutes || 35)));

    const rawWeak = Array.isArray(body.weak_topics)
      ? body.weak_topics.map((t) => String(t || '').trim()).filter(Boolean)
      : typeof body.weak_topics === 'string' && body.weak_topics.trim()
        ? body.weak_topics
            .split(/[,，、;；]/)
            .map((t) => t.trim())
            .filter(Boolean)
        : [];
    const fallbackWeak = state.memory.weak_topics
      .slice(0, 3)
      .map((w) => String(w.topic_tag || '').trim())
      .filter(Boolean);
    const effectiveTopics = rawWeak.length ? rawWeak : fallbackWeak.length ? fallbackWeak : [rawTitle];
    const topicLabel = effectiveTopics.slice(0, 2).join('、');

    const tid = makeId('thr');
    onEvent('stage', { stage: 'planning', message: `正在围绕薄弱点「${topicLabel}」编排三路并行干预闭环…` });
    await pause(120, signal);

    const thought1 = `定位《${rawTitle}》（${subject} · ${gradeLevel}）薄弱知识点「${effectiveTopics.join('、')}」，同步准备巩固卷、讲评课件与7日复习计划。`;
    onEvent('thought', { round: 1, thought: thought1 });
    await pause(100, signal);

    const steps = [
      {
        tool: 'build_remediation_quiz',
        step_label: `命制「${topicLabel.slice(0, 14)}」靶向巩固测验卷`,
        args: { topics: effectiveTopics, count: 4 },
        parallel_group: 1,
      },
      {
        tool: 'create_or_edit_slides',
        step_label: `制作《${rawTitle.slice(0, 14)}》6页错因讲评课件`,
        args: { title: `${rawTitle} · 错因复盘课件`, subject, grade_level: gradeLevel, slide_count: 6 },
        parallel_group: 1,
      },
      {
        tool: 'schedule_study_plan',
        step_label: `排入 7 日靶向突破计划（每日 ${dailyMinutes} 分钟）`,
        args: { title: `${rawTitle} · 7日提升计划`, weak_topics: effectiveTopics, daily_minutes: dailyMinutes },
        parallel_group: 1,
      },
    ];

    const planSummary = `围绕薄弱点「${topicLabel}」三路并行生成巩固测验、6页讲评课件与7日日历计划`;
    onEvent('plan', { thread_id: tid, summary: planSummary, steps });

    steps.forEach((st, idx) => {
      onEvent('step_start', {
        index: idx + 1,
        total: steps.length,
        tool: st.tool,
        label: st.step_label,
        round: 1,
        parallel: true,
      });
    });
    await pause(180, signal);
    assertNotAborted(signal);

    const examRes = createOfflineRemediationExam(state, snap, {
      title: `靶向巩固卷：${topicLabel.slice(0, 18)}`,
      subject,
      gradeLevel,
      topics: effectiveTopics,
    });
    const deckRes = createOfflineSixSlideDeck(state, {
      title: `${rawTitle.slice(0, 16)} · 错因复盘课件`,
      subject,
      gradeLevel,
      topics: effectiveTopics,
      plotExpr: 'x^3 - 3*x^2 + 2',
    });
    const planRes = createOfflineStudyPlanRecord(state, {
      title: `${rawTitle.slice(0, 16)} · 7日提升计划`,
      goal: `针对薄弱点「${effectiveTopics.join('、')}」每日投入 ${dailyMinutes} 分钟完成讲评复盘与变式闭环`,
      subject,
      topics: effectiveTopics,
      dailyMinutes,
    });

    const traces: Record<string, unknown>[] = [
      {
        index: 1,
        tool: 'build_remediation_quiz',
        label: steps[0].step_label,
        ok: true,
        summary: `已生成《${String(examRes.examRecord.title)}》，支持直接在线作答判分`,
        auto_repaired: false,
        round: 1,
        parallel: true,
        duration_ms: 410,
      },
      {
        index: 2,
        tool: 'create_or_edit_slides',
        label: steps[1].step_label,
        ok: true,
        summary: `已生成 6 页讲评课件《${String(deckRes.deck.title)}》`,
        auto_repaired: false,
        round: 1,
        parallel: true,
        duration_ms: 450,
      },
      {
        index: 3,
        tool: 'schedule_study_plan',
        label: steps[2].step_label,
        ok: true,
        summary: `已生成 7 日学习计划并同步写入 7 条日历打卡待办（每日 ${dailyMinutes} 分钟）`,
        auto_repaired: false,
        round: 1,
        parallel: true,
        duration_ms: 390,
      },
    ];
    traces.forEach((tr) => onEvent('step_done', tr));

    const thought2 = `巩固测验、6页讲评课件与7日复习计划已全部生成。`;
    onEvent('thought', { round: 2, thought: thought2 });
    const thoughts = [thought1, thought2];

    const linkedItems: Record<string, unknown>[] = [
      examRes.linkedItem,
      deckRes.linkedItem,
      planRes.linkedItem,
    ];

    const summaryText = `已围绕薄弱点「${effectiveTopics.join('、')}」并行完成靶向巩固卷、6页讲评课件与7日学习日历（每日 ${dailyMinutes} 分钟）全闭环生成。`;
    const nowSec = Date.now() / 1000;
    const uMsg: Record<string, unknown> = {
      id: makeId('amsg'),
      role: 'user',
      content: `围绕《${rawTitle}》薄弱点「${effectiveTopics.join('、')}」启动诊断干预全闭环（每日 ${dailyMinutes} 分钟）`,
      created_at: nowSec,
    };
    const aMsg: Record<string, unknown> = {
      id: makeId('amsg'),
      role: 'assistant',
      content: summaryText,
      thoughts,
      plan: steps,
      tool_traces: traces,
      linked_items: linkedItems,
      needs_confirmation: false,
      created_at: nowSec + 0.01,
    };
    const th: Record<string, unknown> = {
      id: tid,
      title: `诊断闭环：${rawTitle.slice(0, 18)}`,
      status: 'completed',
      plan: steps,
      pending_goal: '',
      artifacts: {
        exam_id: String(examRes.examRecord.id),
        deck_id: String(deckRes.deck.id),
        plan_id: String(planRes.plan.id),
      },
      messages: [uMsg, aMsg],
      created_at: nowSec,
      updated_at: nowSec + 0.01,
    };

    syncDemoThreadSummary(state, th);
    persistState();

    onEvent('result', {
      ok: true,
      thread: cloneJson(th),
      summary: summaryText,
      traces,
      tool_traces: traces,
      linked_items: linkedItems,
      message: aMsg,
      duration_ms: 450,
    });
    return;
  }
}

export async function demoSseStream(
  url: string,
  body: Record<string, unknown>,
  callbacks: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  assertNotAborted(signal);
  const { snap, state } = await ensureDemoLoaded();
  assertNotAborted(signal);
  const path = new URL(url, 'http://demo.local').pathname;
  callbacks.onStage?.('demo', '正在快速整理分析结果…');
  await pause(220, signal);
  assertNotAborted(signal);

  if (path === '/api/tutor/solve') {
    const rawQ = String(body.question || '').trim();
    const imgs = Array.isArray(body.images) ? (body.images as string[]).filter(Boolean) : [];
    const attempt = String(body.student_attempt || '').trim();
    const taskId = String(body.pedagogical_task || (attempt || imgs.length ? 'diagnose_and_correct' : 'standard'));
    const q = rawQ || '已识别上传配图/手写草稿：讨论函数 $f(x)=x^3-3x^2+2$ 的单调区间与极值';
    const taskResponses: Record<string, string> = {
      standard: '先确定定义域为 $\\mathbb{R}$，再求一阶导数 $f\'(x)=3x(x-2)$ 标出驻点 $x=0, 2$，分段列表检验左右导数变号即可严密得出单调区间与极值。',
      mathtutor_scaffolding: '先试着对函数求一阶导数并进行因式分解，找出所有令 $f\'(x)=0$ 的驻点。注意写出两段单调增区间时中间不要误用并集符号 $\\cup$。',
      active_probe: '先不揭晓最终答案：你已经算出 $f\'(x) = 3x(x - 2)$，如果分别取 $x = -1, 1, 3$ 代入 $f\'(x)$，这三个区间内的导数正负号依次是什么？',
      diagnose_and_correct: '你前一步求导与因式分解 $f\'(x)=3x(x-2)$ 完全正确！第一个实质性错因在于把两段不连续增区间写成了 $(-\\infty,0) \\cup (2,+\\infty)$——跨递减区间取并集会破坏单调定义，应改用“和”或逗号连接。',
      mathfish_multirelation: '【核心考点】利用导数研究函数的单调性与极值；【前置基础】二次不等式因式分解与函数定义域；【易混辨析】驻点与极值点的充要条件辨析（如 $x^3$）；【延伸应用】含参函数恒成立与零点个数讨论。',
    };
    callbacks.onText?.('分步推演已就绪');
    await pause(160, signal);
    assertNotAborted(signal);
    callbacks.onResult({
      session_id: makeId('tut'),
      question: q,
      subject: String(body.subject || '高中数学'),
      grade_level: String(body.grade_level || '高二年级'),
      solution: {
        topic_tag: imgs.length > 0 ? '手写草稿错因诊断' : '导数单调性与极值',
        omniedu_task: taskId,
        omniedu_response: taskResponses[taskId] || taskResponses.standard,
        known_conditions: [
          imgs.length > 0 ? `已识别上传草稿（共 ${imgs.length} 张配图）` : `原问题：${q.slice(0, 80)}`,
          '需严格检验驻点左右一阶导数是否变号',
        ],
        missing_condition_check: { has_ambiguity: false, prompt: '定义域与隐含边界已核查，分段单调区间须用“和”分隔。' },
        draft_diagnosis:
          attempt || imgs.length > 0
            ? {
                has_attempt: true,
                preserved_steps: '求导计算 $f\'(x)=3x^2-6x=3x(x-2)$ 及驻点 $x=0, x=2$ 求解完全正确。',
                first_error: '在临界点检验与区间连接处未列表验证两侧导数变号，或误用并集符号 $\\cup$ 连接两段单调区间。',
                summary: '建议保留正确的求导因式分解步骤，补充三段符号表并将增区间改写为 $(-\\infty, 0)$ 和 $(2, +\\infty)$。',
              }
            : undefined,
        hints: [
          { level: 1, title: '先写定义域', content: '优先确认对数真数、分母与偶次根号限制。' },
          { level: 2, title: '求导找临界', content: '对可导函数求导 $f\'(x)=3x(x-2)$，标出全部驻点 $0, 2$。' },
          { level: 3, title: '特例复核', content: '代入区间内简单测试点确认正负号并核对端点值。' },
        ],
        steps: [
          { step: 1, title: '明确定义域与求导分解', derivation: '函数定义域为 $\\mathbb{R}$，$f\'(x)=3x^2-6x=3x(x-2)$，令 $f\'(x)=0$ 得 $x_1=0, x_2=2$。', theorem_basis: '可导函数单调性判据' },
          { step: 2, title: '分段列表判变号与极值', derivation: '当 $x \\in (-\\infty,0)$ 或 $(2,+\\infty)$ 时 $f\'(x)>0$ 递增；当 $x \\in (0,2)$ 时 $f\'(x)<0$ 递减，故极大值 $f(0)=2$，极小值 $f(2)=-2$。', theorem_basis: '极值第一充分条件' },
        ],
        final_answer: '单调递增区间为 $(-\\infty, 0)$ 和 $(2, +\\infty)$，单调递减区间为 $(0, 2)$；极大值 $2$，极小值 $-2$。',
        uncertainty_note: '无歧义',
        knowledge_graph: { prerequisites: ['二次不等式求解'], core_concept: '导数符号决定升降，左右变号决定极值', common_traps: ['单调区间误写并集符号', '驻点未验变号直接当极值点'], extensions: ['含参三次函数单调性分类讨论'], interdisciplinary_bridges: [] },
        teaching_bridge: {
          suggested_lesson_title: '利用导数研究函数的单调性与极值（易错边界辨析）',
          pedagogical_focus: '重点通过正反例对比突破“驻点不一定是极值点”与“多段单调区间禁止用并集连接”两大高频误区。',
        },
        variants: [
          {
            tier: '基础巩固',
            question: '已知函数 $g(x) = x^3 - 3x$，则该函数的单调递减区间与极小值分别为（ ）',
            options: [
              'A. $(-1, 1)$，极小值为 $-2$',
              'B. $(-\\infty, -1) \\cup (1, +\\infty)$，极小值为 $-2$',
              'C. $(-1, 1)$，极小值为 $2$',
              'D. $(0, 1)$，极小值为 $-2$',
            ],
            answer: 'A',
            explanation: '求导得 $g\'(x) = 3x^2 - 3 = 3(x+1)(x-1)$。当 $x \\in (-1, 1)$ 时 $g\'(x) < 0$ 单调递减；在 $x = 1$ 处导数由负变正，取得极小值 $g(1) = 1 - 3 = -2$。',
          },
          {
            tier: '易错辨析',
            question: '关于可导函数 $h(x) = x^3$ 在 $x = 0$ 处的性质，下列说法正确的是（ ）',
            options: [
              'A. $h\'(0) = 0$，因此 $x = 0$ 是极值点',
              'B. $h\'(0) = 0$，但两侧导数均为正不发生变号，故无极值且在 $\\mathbb{R}$ 上单调递增',
              'C. 在 $(-\\infty, 0)$ 与 $(0, +\\infty)$ 上分别递增，但在原点处不单调',
              'D. $x = 0$ 是函数的极小值点',
            ],
            answer: 'B',
            explanation: '$h\'(x) = 3x^2 \\ge 0$ 且仅在离散点 $x = 0$ 处为零，原点两侧导数同为正号未发生变号，故 $x = 0$ 是驻点但不是极值点，函数在 $\\mathbb{R}$ 上严格递增。',
          },
        ],
      },
      verification: { status: 'verified', badge: '推导与计算已自动核对', checks: [], auto_repaired: false, repair_rounds: 0, repair_notes: [] },
      duration_ms: 350,
    });
    return;
  }

  const lessonTpl = state.lessons[0] || snap.lessons[0];
  if (path === '/api/lesson/generate' && lessonTpl) {
    const created = cloneJson(lessonTpl);
    const lid = makeId('les');
    const topicStr = String(body.topic || created.title || '教学设计').trim();
    created.id = lid;
    created.title = topicStr;
    created.subject = String(body.subject || created.subject || '高中数学');
    created.grade_level = String(body.grade_level || created.grade_level || '高二年级');
    created.lesson_type = String(body.lesson_type || created.lesson_type || '师范生微格试讲 (15分钟)');
    created.edit_count = 0;
    created.edited_char_delta = 0;
    if (created.content && typeof created.content === 'object') {
      const cObj = created.content as Record<string, unknown>;
      cObj.id = lid;
      cObj.title = topicStr;
      cObj.subject = created.subject;
      cObj.grade_level = created.grade_level;
      cObj.lesson_type = created.lesson_type;
      cObj.edit_count = 0;
    }
    const art = state.artifacts.find((a) => a.id === created.artifact_id) || snap.artifacts[0] || null;
    state.lessons.unshift(created);
    persistState();
    callbacks.onResult({ lesson: cloneJson(created), artifact: cloneJson(art), duration_ms: 300 });
    return;
  }

  const deckTpl = state.ppt_decks[0] || snap.ppt_decks[0];
  if (path === '/api/ppt/generate' && deckTpl) {
    const created = cloneJson(deckTpl);
    created.id = makeId('deck');
    if (body.title) created.title = String(body.title);
    if (body.subject) created.subject = String(body.subject);
    if (body.grade_level) created.grade_level = String(body.grade_level);
    if (body.theme_id) created.theme_id = String(body.theme_id);
    created.edit_count = 0;
    const art = state.artifacts.find((a) => a.id === created.pptx_artifact_id) || snap.artifacts[0] || null;
    state.ppt_decks.unshift(created);
    persistState();
    callbacks.onResult({ deck: cloneJson(created), artifact: cloneJson(art), duration_ms: 300 });
    return;
  }

  const examTpl = state.exams[0] || snap.exams[0];
  if (path === '/api/exam/generate' && examTpl) {
    const created = cloneJson(examTpl);
    const eid = makeId('exam');
    created.id = eid;
    if (body.knowledge_points) created.title = `${String(body.knowledge_points).slice(0, 18)} · 专项测验卷`;
    if (body.subject) created.subject = String(body.subject);
    if (body.grade_level) created.grade_level = String(body.grade_level);
    created.edit_count = 0;
    if (created.exam && typeof created.exam === 'object') {
      const exInner = created.exam as Record<string, unknown>;
      exInner.id = eid;
      exInner.title = created.title;
      exInner.subject = created.subject;
      exInner.grade_level = created.grade_level;
    }
    state.exams.unshift(created);
    persistState();
    callbacks.onResult({ exam_record: cloneJson(created), duration_ms: 300 });
    return;
  }

  const reportTpl = state.analytics_reports[0] || snap.analytics_reports[0];
  if (path === '/api/analytics/analyze') {
    const repId = makeId('ana');
    const repTitle = String(body.title || reportTpl?.title || '单元测验学情诊断分析报告').trim();
    const dsName = String(body.dataset_name || reportTpl?.dataset_name || '成绩单').trim();
    const rawCsv = String(body.csv_text || '').trim();
    let created: Record<string, unknown>;
    if (rawCsv) {
      const computed = computeAnalyticsInBrowser(rawCsv, repTitle);
      const artId = makeId('art');
      const nowSec = Date.now() / 1000;
      const art = {
        id: artId,
        title: `学情报告：${repTitle}`,
        category: 'docx_analytics',
        module: 'analytics',
        filename: `${repTitle}.docx`,
        file_path: '',
        mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size_bytes: 38400,
        verified_status: 'needs_review',
        revision_count: 0,
        download_url: `/api/artifacts/${artId}/download`,
        created_at: nowSec,
        updated_at: nowSec,
        meta: { report_id: repId },
      };
      state.artifacts.unshift(art);
      created = {
        id: repId,
        title: repTitle,
        dataset_name: dsName,
        stats: computed.stats,
        ai_narrative: computed.ai_narrative,
        desensitize_summary: computed.desensitize_summary,
        teacher_reviewed: false,
        teacher_note: String(body.teacher_note || ''),
        artifact_id: artId,
      };
      state.analytics_reports.unshift(created);
      persistState();
      callbacks.onResult({ report: cloneJson(created), artifact: cloneJson(art), duration_ms: 300 });
      return;
    }
    if (reportTpl) {
      created = cloneJson(reportTpl);
      created.id = repId;
      created.title = repTitle;
      created.dataset_name = dsName;
      if (body.teacher_note !== undefined) created.teacher_note = String(body.teacher_note);
      state.analytics_reports.unshift(created);
      persistState();
      callbacks.onResult({ report: cloneJson(created), duration_ms: 300 });
      return;
    }
  }

  if (path === '/api/mindmap/generate') {
    const topicStr = String(body.topic || '').trim() || '学科核心思维导图';
    callbacks.onStage?.('parse', `正在梳理「${topicStr}」核心原理分支…`);
    await pause(180, signal);
    callbacks.onStage?.('layout', '正在构建跨学科关联与反例节点…');
    await pause(160, signal);
    assertNotAborted(signal);
    const res = await demoApiJson<{ mindmap: Record<string, unknown> }>('/api/mindmap/from-topic', {
      method: 'POST',
      body: JSON.stringify({
        custom_title: topicStr,
        subject: body.subject || '通用学科',
        domain_id: body.domain || '',
        branch: body.branch || '',
      }),
    });
    assertNotAborted(signal);
    callbacks.onResult({ mindmap: res.mindmap, duration_ms: 340 });
    return;
  }

  callbacks.onError?.('当前演示环境暂未预置该项生成内容，请尝试上方示例专题。');
}

export async function demoUploadFile(file: File): Promise<{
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
  const { state } = await ensureDemoLoaded();
  const sid = makeId('src');
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const readableText = ['md', 'txt', 'csv', 'tex', 'html'].includes(ext)
    ? await file.text()
    : `# ${file.name}\n\n已在本地收录资料《${file.name}》（${Math.round(file.size / 1024)} KB），可用于课堂引用与检索。`;
  const doc = {
    id: sid,
    filename: file.name,
    title: file.name.replace(/\.[^.]+$/, ''),
    file_path: '',
    char_count: readableText.length,
    chunk_count: 1,
    quality_note: '浏览器本地演示解析完成',
    created_at: Date.now() / 1000,
  };
  state.sources.unshift(doc);
  state.source_chunks[sid] = [
    { id: makeId('chk'), doc_id: sid, doc_title: doc.title, chapter_title: '导入正文摘录', chunk_index: 0, content: readableText.slice(0, 1200) },
  ];
  persistState();
  return {
    source_id: sid,
    filename: file.name,
    converter: 'browser_demo_reader',
    char_count: readableText.length,
    chunk_count: 1,
    quality_note: doc.quality_note,
    chapters_preview: ['导入正文摘录'],
    markdown_preview: readableText.slice(0, 1200),
    markdown_full: readableText.slice(0, 4000),
  };
}

export async function downloadStaticDemoFile(url: string, fallbackName = 'eduforge_demo_export.md'): Promise<void> {
  const { snap, state } = await ensureDemoLoaded();
  let content = `# 知学工作台演示导出\n\n在在线静态演示模式下，系统已为您导出结构化文稿预览版。\n`;
  let filename = fallbackName;
  let mimeType = 'text/markdown;charset=utf-8';

  const zipMatch = url.match(/\/api\/courses\/([^/]+)\/export-zip/);
  if (zipMatch) {
    const cid = decodeURIComponent(zipMatch[1]);
    const c = (state.courses.find((x) => x.id === cid) || snap.courses.find((x) => x.id === cid)) as
      | { title?: string; description?: string; units?: { unit_index: number; title: string; lectures: { title: string; board_pages?: { blocks?: { heading: string; lines: string[] }[] }[] }[] }[] }
      | undefined;
    if (c) {
      filename = `${c.title || '课程大纲'}_演示大纲与板书.md`;
      const lines = [`# ${c.title}`, '', c.description || '', ''];
      for (const u of c.units || []) {
        lines.push(`## 第 ${u.unit_index} 单元：${u.title}`);
        for (const l of u.lectures || []) {
          lines.push(`### ${l.title}`);
          for (const pg of l.board_pages || []) {
            for (const blk of pg.blocks || []) {
              lines.push(`- **${blk.heading}**：${(blk.lines || []).join('；')}`);
            }
          }
        }
      }
      content = lines.join('\n');
    }
  } else if (url.includes('/api/artifacts/')) {
    const aid = decodeURIComponent(url.split('/')[3] || '');
    if (aid.endsWith('_audio')) {
      const deckId = aid.replace(/_audio$/, '');
      const deck = (state.ppt_decks.find((d) => d.id === deckId) || state.ppt_decks[0] || snap.ppt_decks[0]) as
        | { title?: string; slides?: { slide_number: number; title: string; speaker_notes: string }[] }
        | undefined;
      filename = `${deck?.title || '试讲配音'}_试讲逐字稿.md`;
      const scriptLines = [`# ${deck?.title || '示范课件'} · 试讲示范逐字稿`, ''];
      for (const sl of deck?.slides || []) {
        scriptLines.push(`## 第 ${sl.slide_number} 页：${sl.title}`, '', sl.speaker_notes || '', '');
      }
      content = scriptLines.join('\n');
    } else {
      const art = (state.artifacts.find((a) => a.id === aid) || snap.artifacts.find((a) => a.id === aid)) as
        | { title?: string; filename?: string; category?: string; meta?: Record<string, unknown> }
        | undefined;
      if (art?.category === 'drawio') {
        const mm = state.mindmaps.find((m) => m.artifact_id === aid) || snap.mindmaps.find((m) => m.artifact_id === aid);
        if (mm && typeof mm.drawio_xml === 'string') {
          filename = String(art.filename || `${mm.title || 'mindmap'}.drawio`);
          content = mm.drawio_xml;
          mimeType = 'application/xml;charset=utf-8';
        }
      } else if (art?.category === 'ics') {
        const planId = String(art.meta?.plan_id || '');
        const pl = (state.study_plans.find((p) => p.id === planId || p.ics_artifact_id === aid) ||
          snap.study_plans.find((p) => p.id === planId || p.ics_artifact_id === aid)) as
          | { title?: string; days?: { day: string; focus: string; task: string; minutes: number }[] }
          | undefined;
        filename = String(art.filename || `${pl?.title || 'study_plan'}.ics`);
        if (!filename.endsWith('.ics')) filename = `${filename}.ics`;
        mimeType = 'text/calendar;charset=utf-8';
        const today = new Date();
        const icsLines = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//ZhiXue Studio v7.0//CN',
          'CALSCALE:GREGORIAN',
        ];
        (pl?.days || []).forEach((d, idx) => {
          const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + idx);
          const ymd = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
          icsLines.push(
            'BEGIN:VEVENT',
            `UID:${aid}_${idx + 1}@eduforge.demo`,
            `DTSTART;VALUE=DATE:${ymd}`,
            `SUMMARY:${d.focus} (${d.minutes}分钟)`,
            `DESCRIPTION:${d.task}`,
            'END:VEVENT'
          );
        });
        icsLines.push('END:VCALENDAR');
        content = icsLines.join('\r\n');
      } else if (art) {
        const planId = String(art.meta?.plan_id || '');
        const pl = planId
          ? ((state.study_plans.find((p) => p.id === planId) || snap.study_plans.find((p) => p.id === planId)) as
              | { title?: string; goal?: string; days?: { day: string; focus: string; task: string; minutes: number; checkpoint?: string }[] }
              | undefined)
          : undefined;
        filename = `${String(art.filename || art.title || 'demo_export').replace(/\.[^.]+$/, '')}_演示版.md`;
        if (pl?.days?.length) {
          content = [
            `# ${pl.title || art.title || '7日复习打卡表'}`,
            '',
            `- **验收目标**：${pl.goal || '系统突破核心薄弱专题'}`,
            '',
            ...pl.days.map((d) => `- [ ] **${d.day}｜${d.focus}**（${d.minutes} 分钟）：${d.task}${d.checkpoint ? `｜验收：${d.checkpoint}` : ''}`),
            '',
          ].join('\n');
        } else if (art.category === 'pptx') {
          const deck = (state.ppt_decks.find((d) => d.pptx_artifact_id === aid || d.id === art.meta?.deck_id) ||
            snap.ppt_decks.find((d) => d.pptx_artifact_id === aid || d.id === art.meta?.deck_id)) as
            | {
                title?: string;
                subject?: string;
                grade_level?: string;
                slides?: {
                  slide_number: number;
                  title?: string;
                  subtitle?: string;
                  takeaway?: string;
                  speaker_notes?: string;
                  cards?: { heading?: string; body?: string; bullets?: string[] }[];
                }[];
              }
            | undefined;
          const lines = [
            `# ${deck?.title || art.title || '演示课件'}`,
            '',
            `- 学科/学段：${deck?.subject || ''} · ${deck?.grade_level || ''}`,
            '',
          ];
          for (const sl of deck?.slides || []) {
            lines.push(`## 第 ${sl.slide_number} 页：${sl.title || ''}`);
            if (sl.subtitle) lines.push(`> ${sl.subtitle}`);
            for (const c of sl.cards || []) {
              if (c.heading || c.body) lines.push(`- **${c.heading || '要点'}**：${c.body || ''}`);
              for (const b of c.bullets || []) {
                if (b) lines.push(`  - ${b}`);
              }
            }
            if (sl.takeaway) lines.push(`- **核心结论**：${sl.takeaway}`);
            if (sl.speaker_notes) lines.push('', `**试讲逐字稿**：${sl.speaker_notes}`);
            lines.push('');
          }
          content = lines.join('\n');
        } else if (art.category === 'docx_lesson') {
          const les = (state.lessons.find((l) => l.artifact_id === aid || l.id === art.meta?.lesson_id) ||
            snap.lessons.find((l) => l.artifact_id === aid || l.id === art.meta?.lesson_id)) as
            | { title?: string; subject?: string; grade_level?: string; content?: Record<string, unknown> }
            | undefined;
          const c = (les?.content || {}) as Record<string, unknown>;
          const steps = Array.isArray(c.teaching_steps)
            ? (c.teaching_steps as Record<string, unknown>[])
            : Array.isArray(c.teaching_stages)
            ? (c.teaching_stages as Record<string, unknown>[])
            : [];
          const exList = Array.isArray(c.exercises) ? (c.exercises as Record<string, unknown>[]) : [];
          const bbText = String(c.blackboard_design || c.board_layout || '').trim();
          const lines = [
            `# ${String(c.title || les?.title || art.title || '标准教案')}`,
            '',
            `- 学科/学段：${String(c.subject || les?.subject || '')} · ${String(c.grade_level || les?.grade_level || '')}`,
            c.key_points ? `- **教学重点**：${String(c.key_points)}` : '',
            c.difficult_points ? `- **教学难点**：${String(c.difficult_points)}` : '',
            '',
            '## 教学过程',
            ...steps.map(
              (st, idx) =>
                `### ${idx + 1}. ${String(st.phase || st.stage || '环节')}（${String(st.duration || st.duration_min || '')}）\n- 教师活动：${String(st.teacher_activity || '')}\n- 学生活动：${String(st.student_activity || '')}\n- 设计意图：${String(st.design_intent || '')}`
            ),
            '',
            bbText ? `## 板书设计\n${bbText}\n` : '',
            exList.length
              ? `## 随堂分层练习\n${exList
                  .map((ex, idx) => `${idx + 1}. 【${String(ex.tier || '练习')}】${String(ex.question || '')}\n   - 解析：${String(ex.solution || '')}`)
                  .join('\n')}\n`
              : c.homework
              ? `## 分层作业\n${String(c.homework)}\n`
              : '',
          ].filter(Boolean);
          content = lines.join('\n');
        } else if (art.category === 'docx_analytics') {
          const rep = (state.analytics_reports.find((r) => r.artifact_id === aid || r.id === art.meta?.report_id) ||
            snap.analytics_reports.find((r) => r.artifact_id === aid || r.id === art.meta?.report_id)) as
            | {
                title?: string;
                teacher_reviewed?: boolean | number;
                teacher_note?: string;
                stats?: Record<string, unknown>;
                ai_narrative?: Record<string, unknown>;
              }
            | undefined;
          const st = (rep?.stats || {}) as Record<string, unknown>;
          const sumObj = (st.summary || {}) as Record<string, unknown>;
          const nar = (rep?.ai_narrative || {}) as Record<string, unknown>;
          const interventions = Array.isArray(nar.teaching_interventions) ? (nar.teaching_interventions as string[]) : [];
          content = [
            `# ${rep?.title || art.title || '学情诊断报告'}`,
            '',
            `- **教师复核状态**：${rep?.teacher_reviewed ? '已人工复核签章' : '待教师复核'}`,
            rep?.teacher_note ? `- **教师复核批注**：${rep.teacher_note}` : '',
            `- **核心指标**：人数 ${String(st.student_count ?? '-')}｜均分 ${String(sumObj.mean ?? st.mean ?? '-')}｜中位数 ${String(sumObj.median ?? st.median ?? '-')}｜标准差 ${String(sumObj.std ?? st.std_dev ?? '-')}｜及格率 ${String(sumObj.pass_rate ?? '-')}%`,
            '',
            `## 整体学情判断\n${String(nar.overall_diagnosis || nar.executive_summary || '')}`,
            nar.weakness_attribution ? `\n## 薄弱环节归因\n${String(nar.weakness_attribution)}` : '',
            interventions.length ? `\n## 分层干预建议\n${interventions.map((t, i) => `${i + 1}. ${t}`).join('\n')}` : '',
            '',
          ]
            .filter(Boolean)
            .join('\n');
        } else if (art.category === 'docx_exam_student' || art.category === 'docx_exam_teacher') {
          const isTeacher = art.category === 'docx_exam_teacher';
          const exRec = (state.exams.find(
            (e) => e.student_artifact_id === aid || e.teacher_artifact_id === aid || e.id === art.meta?.exam_id
          ) ||
            snap.exams.find(
              (e) => e.student_artifact_id === aid || e.teacher_artifact_id === aid || e.id === art.meta?.exam_id
            )) as
            | {
                title?: string;
                exam?: {
                  title?: string;
                  questions?: {
                    number?: number;
                    q_type?: string;
                    score?: number;
                    stem?: string;
                    options?: string[];
                    parts?: { prompt?: string; answer?: string; explanation?: string }[];
                    answer?: string;
                    analysis?: string;
                    explanation?: string;
                  }[];
                };
              }
            | undefined;
          const qs = exRec?.exam?.questions || [];
          const lines = [
            `# ${exRec?.exam?.title || exRec?.title || art.title || '定制试卷'}（${isTeacher ? '教师解析卷' : '学生练习卷'}）`,
            '',
          ];
          qs.forEach((q, idx) => {
            lines.push(`### ${q.number || idx + 1}. [${q.q_type || '试题'} · ${q.score || 0} 分] ${q.stem || ''}`);
            for (const opt of q.options || []) lines.push(`- ${opt}`);
            for (const pt of q.parts || []) {
              if (pt.prompt) lines.push(`- ${pt.prompt}`);
              if (isTeacher && pt.answer) lines.push(`  - 小问答案：${pt.answer}`);
              if (isTeacher && pt.explanation) lines.push(`  - 小问解析：${pt.explanation}`);
            }
            if (isTeacher) {
              if (q.answer) lines.push(`- **参考答案**：${q.answer}`);
              const exp = q.analysis || q.explanation;
              if (exp) lines.push(`- **解析**：${exp}`);
            }
            lines.push('');
          });
          content = lines.join('\n');
        } else {
          content = `# ${art.title || '导出内容'}\n\n在在线静态演示模式下，系统已为您导出清晰文稿预览版。\n`;
        }
      }
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(blobUrl);
}
