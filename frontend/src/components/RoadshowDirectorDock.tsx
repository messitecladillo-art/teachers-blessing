import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CourseRecord, HkRoute, HomeTab, TutorSubTab } from '../types';
import {
  IconAnalyticsRadar,
  IconChevronLeft,
  IconChevronRight,
  IconCloseX,
  IconCompassBook,
  IconExamPaper,
  IconFunctionCurve,
  IconShieldLock,
  IconSlideDeck,
  IconSparkPulse,
  IconSpeakerPlay,
  IconStopSquare,
  IconTeachLectern,
  IconVoiceWave,
} from './EduIcons';
import { neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';

export interface RoadshowAct {
  index: number;
  code: string;
  timeRange: string;
  shortTitle: string;
  fullTitle: string;
  durationMs: number;
  pitchScript: string;
  highlights: [string, string, string];
  icon: React.ReactNode;
}

export const ROADSHOW_ACTS: readonly RoadshowAct[] = [
  {
    index: 0,
    code: '01',
    timeRange: '0:00 - 0:40',
    shortTitle: '一语成课',
    fullTitle: '痛点破局：个人讲义智库与一语贯通成课',
    durationMs: 11000,
    pitchScript:
      '传统备课散落在十几个工具里。在知学工作台，教师只需拖入一份讲义或输入一句话目标，即可自动解析章节脉络，一键贯通互动板书、动态画板、高密度速查表与分层测验。',
    highlights: ['十三门核心学科讲义库', '章节结构自动切分', '一语贯通备教学评'],
    icon: <IconCompassBook size={14} />,
  },
  {
    index: 1,
    code: '02',
    timeRange: '0:40 - 1:25',
    shortTitle: '互动板书',
    fullTitle: '沉浸课堂：分步互动板书与拟人讲师流式领读',
    durationMs: 12000,
    pitchScript:
      '课堂不再是冰冷的长文本。左侧黑板按认知节拍逐幕推演公式与反例警示，底部内置四款超拟人讲师音色流式领读与同步字幕，右侧助教专注两句话不剧透启发追问。',
    highlights: ['逐幕高亮互动板书', '四音色流式拟人领读', '两句话不剧透启发'],
    icon: <IconTeachLectern size={14} />,
  },
  {
    index: 2,
    code: '03',
    timeRange: '1:25 - 2:10',
    shortTitle: '首错诊断与画板',
    fullTitle: '精准辅导：手写草稿保对抓首错与动态几何实验',
    durationMs: 12000,
    pitchScript:
      '针对理科刷题剧透与计算失真痛点，系统支持拍照检查手写草稿，先肯定做对的步骤再精准定位第一处失误；所有结论均经精确计算核对，并联动函数画板实时演示驻点变号与水平切线。',
    highlights: ['手写草稿保对抓首错', '计算结果自动核对', '原函数与导函数动态联动'],
    icon: <IconFunctionCurve size={14} />,
  },
  {
    index: 3,
    code: '04',
    timeRange: '2:10 - 2:55',
    shortTitle: '生图微格课件',
    fullTitle: '视觉跃迁：全生图融合版式与朱砂数智微格课件',
    durationMs: 12000,
    pitchScript:
      '演示课件每一页均由定制清线磨砂艺术插画与可编辑版式深度融合，内置朱砂数智等学术配色，支持单页一键智能换图、画布文字即点即改，并直出高清宽屏 PDF 与原生可编辑幻灯片。',
    highlights: ['九类生图融合教学版式', '单页一键智能换图', '全文字原生可改与 PDF 直出'],
    icon: <IconSlideDeck size={14} />,
  },
  {
    index: 4,
    code: '05',
    timeRange: '2:55 - 3:35',
    shortTitle: '高考标准组卷',
    fullTitle: '权威命制：全国高考标准密封线版式与细目校核',
    durationMs: 12000,
    pitchScript:
      '组卷工坊完整复刻全国高考卷排版规范，包含左侧竖排虚线密封线、注意事项、统分栏、自适应四列选项与朱砂采分点框；干扰项精准映射常见错因，一键导出学生卷与解析卷标准 PDF。',
    highlights: ['全国高考密封线标准版式', '双向细目与采分点校核', '学生卷与解析卷 PDF 直出'],
    icon: <IconExamPaper size={14} />,
  },
  {
    index: 5,
    code: '06',
    timeRange: '3:35 - 4:15',
    shortTitle: '隐私脱敏闭环',
    fullTitle: '数据飞轮：本机零上传隐私脱敏与诊后巩固闭环',
    durationMs: 12000,
    pitchScript:
      '考后导入成绩表时，系统在本机毫秒级隐去 144 项姓名、学号与手机号，零敏感隐私外传；自动测算掌握率与区分度，并一键流转生成分层巩固卷、讲评课件与七日复习计划，真正跑通教学全闭环。',
    highlights: ['本机毫秒隐去 144 项隐私', '掌握率与区分度自动诊断', '一键生成诊后讲评巩固包'],
    icon: <IconAnalyticsRadar size={14} />,
  },
];

interface RoadshowDirectorDockProps {
  open: boolean;
  onClose: () => void;
  courses: CourseRecord[];
  onNavigateHome: (tab: HomeTab, draftPrompt?: string) => void;
  onOpenWhiteboard: (courseId: string, lectureId?: string) => void;
  onNavigateTutor: (tab: TutorSubTab) => void;
  onNavigateRoute: (route: HkRoute) => void;
}

function pulseSpotlight(selector: string): () => void {
  const timers: number[] = [];
  let highlightedEl: HTMLElement | null = null;
  const t = window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return;
    highlightedEl = el;
    el.classList.add('hk-roadshow-spotlight');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const removeTimer = window.setTimeout(() => {
      el.classList.remove('hk-roadshow-spotlight');
    }, 5200);
    timers.push(removeTimer);
  }, 380);
  timers.push(t);
  return () => {
    timers.forEach((id) => window.clearTimeout(id));
    if (highlightedEl) highlightedEl.classList.remove('hk-roadshow-spotlight');
    document.querySelectorAll('.hk-roadshow-spotlight').forEach((n) => n.classList.remove('hk-roadshow-spotlight'));
  };
}

function setReactRangeValue(input: HTMLInputElement, nextVal: number): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (setter) {
    setter.call(input, String(nextVal));
  } else {
    input.value = String(nextVal);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export const RoadshowDirectorDock: React.FC<RoadshowDirectorDockProps> = ({
  open,
  onClose,
  courses,
  onNavigateHome,
  onOpenWhiteboard,
  onNavigateTutor,
  onNavigateRoute,
}) => {
  const [actIdx, setActIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [voiceoverOn, setVoiceoverOn] = useState(false);
  const [showScript, setShowScript] = useState(true);
  const [progressPct, setProgressPct] = useState(0);
  const speech = useNeuralSpeech();
  const cleanupStageEffectsRef = useRef<(() => void) | null>(null);

  const currentAct = ROADSHOW_ACTS[actIdx] || ROADSHOW_ACTS[0];

  const runActChoreography = useCallback(
    (targetIdx: number) => {
      cleanupStageEffectsRef.current?.();
      const stageTimers: number[] = [];
      let removeSpot: (() => void) | null = null;

      if (targetIdx === 0) {
        onNavigateHome(
          'craft',
          '按《函数单调性与导数》讲义打造一门含互动板书、动态切线实验、高密度速查表与高考标准测验的精编课程'
        );
        removeSpot = pulseSpotlight('.hk-composer-card');
      } else if (targetIdx === 1) {
        const firstCourse = courses[0];
        if (firstCourse) {
          const firstLecId =
            firstCourse.units?.[0]?.lectures?.[0]?.id ||
            firstCourse.last_lecture_id ||
            undefined;
          onOpenWhiteboard(firstCourse.id, firstLecId);
        } else {
          onNavigateRoute('courses');
        }
        removeSpot = pulseSpotlight('.hk-wb-board-pane');
      } else if (targetIdx === 2) {
        onNavigateTutor('solve');
        removeSpot = pulseSpotlight('.func-plot-card, [aria-label="切线点位 x₀"]');
        // Animate tangent point x0 smoothly across extrema 0 and 2
        const waypoints = [-0.6, 0.0, 0.85, 2.0, 0.0];
        waypoints.forEach((wp, wi) => {
          const tid = window.setTimeout(() => {
            const slider = document.querySelector<HTMLInputElement>('input[type="range"]');
            if (slider) setReactRangeValue(slider, wp);
          }, 950 + wi * 1150);
          stageTimers.push(tid);
        });
      } else if (targetIdx === 3) {
        onNavigateRoute('tool_ppt');
        removeSpot = pulseSpotlight('[data-testid="ppt-slide-stage"], .ppt-canvas-frame');
        // After showing cover art, jump to Slide 2 & demonstrate Math-for-AI crimson palette
        stageTimers.push(
          window.setTimeout(() => {
            const thumb2 = document.querySelectorAll<HTMLElement>('[data-testid^="ppt-thumb-"]')[1];
            thumb2?.click();
          }, 2300),
          window.setTimeout(() => {
            const crimsonBtn = document.querySelector<HTMLButtonElement>('[data-testid="theme-btn-math_for_ai"]');
            crimsonBtn?.click();
          }, 4200)
        );
      } else if (targetIdx === 4) {
        onNavigateRoute('tool_exam');
        removeSpot = pulseSpotlight('[data-testid="exam-student-sheet"], [data-testid="exam-teacher-sheet"]');
        stageTimers.push(
          window.setTimeout(() => {
            const stuTab = document.querySelector<HTMLButtonElement>('[data-testid="exam-view-student"]');
            stuTab?.click();
          }, 450),
          window.setTimeout(() => {
            const teaTab = document.querySelector<HTMLButtonElement>('[data-testid="exam-view-teacher"]');
            teaTab?.click();
          }, 3400)
        );
      } else if (targetIdx === 5) {
        onNavigateRoute('tool_analytics');
        removeSpot = pulseSpotlight('[data-testid="btn-run-diag-loop"], [data-testid="btn-download-analytics-pdf"]');
      }

      cleanupStageEffectsRef.current = () => {
        stageTimers.forEach((id) => window.clearTimeout(id));
        removeSpot?.();
      };
    },
    [courses, onNavigateHome, onNavigateRoute, onNavigateTutor, onOpenWhiteboard]
  );

  // Trigger choreography & optional voiceover whenever open or actIdx changes
  useEffect(() => {
    if (!open) {
      cleanupStageEffectsRef.current?.();
      cleanupStageEffectsRef.current = null;
      setAutoPlay(false);
      setProgressPct(0);
      if (speech.activeKey?.startsWith('roadshow-act-')) {
        neuralSpeech.stop();
      }
      return;
    }
    setProgressPct(0);
    runActChoreography(actIdx);
    if (voiceoverOn) {
      const act = ROADSHOW_ACTS[actIdx];
      if (act) {
        void neuralSpeech.speak({
          key: `roadshow-act-${act.code}`,
          title: `路演第 ${act.code} 幕 · ${act.shortTitle}`,
          text: act.pitchScript,
        });
      }
    }
    return () => {
      cleanupStageEffectsRef.current?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, actIdx]);

  // Auto-play progress ticker
  useEffect(() => {
    if (!open || !autoPlay) return;
    const duration = currentAct.durationMs;
    const startedAt = performance.now();
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgressPct(pct);
      if (elapsed >= duration) {
        window.clearInterval(interval);
        if (actIdx < ROADSHOW_ACTS.length - 1) {
          setActIdx((prev) => prev + 1);
        } else {
          setAutoPlay(false);
        }
      }
    }, 80);
    return () => window.clearInterval(interval);
  }, [open, autoPlay, actIdx, currentAct.durationMs]);

  // Presenter remote / keyboard navigation: Alt+Left / Alt+Right
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        setAutoPlay(false);
        setActIdx((p) => (p + 1) % ROADSHOW_ACTS.length);
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        setAutoPlay(false);
        setActIdx((p) => (p - 1 + ROADSHOW_ACTS.length) % ROADSHOW_ACTS.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return (
    <aside
      className="hk-roadshow-dock no-print"
      role="region"
      aria-label="路演答辩演示导览台"
      data-testid="roadshow-director-dock"
    >
      {/* Top Progress Hairline */}
      <div className="hk-roadshow-progress-track" aria-hidden="true">
        <div
          className="hk-roadshow-progress-fill"
          style={{
            width: `${((actIdx + (autoPlay ? progressPct / 100 : 1)) / ROADSHOW_ACTS.length) * 100}%`,
          }}
        />
      </div>

      {/* Header & Act Pills */}
      <div className="hk-roadshow-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className="hk-roadshow-live-badge">
            <IconSparkPulse size={12} />
            <span>路演答辩演示</span>
          </span>
          <span className="mono-num" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>
            {currentAct.code} / 06 · {currentAct.timeRange}
          </span>
          <strong
            style={{
              fontSize: 13,
              color: 'var(--ink-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentAct.fullTitle}
          </strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className={`btn btn-sm ${autoPlay ? 'btn-danger-soft' : 'btn-primary'}`}
            onClick={() => setAutoPlay((v) => !v)}
            data-testid="roadshow-autoplay-btn"
            title="自动切换六幕实机演示流程"
          >
            {autoPlay ? <IconStopSquare size={11} /> : <IconSpeakerPlay size={12} />}
            <span>{autoPlay ? '暂停联播' : '自动路演'}</span>
          </button>

          <button
            type="button"
            className={`btn btn-sm ${voiceoverOn ? 'btn-primary' : 'btn-surface'}`}
            onClick={() => {
              const next = !voiceoverOn;
              setVoiceoverOn(next);
              if (next) {
                void neuralSpeech.speak({
                  key: `roadshow-act-${currentAct.code}`,
                  title: `路演第 ${currentAct.code} 幕 · ${currentAct.shortTitle}`,
                  text: currentAct.pitchScript,
                });
              } else if (speech.activeKey?.startsWith('roadshow-act-')) {
                neuralSpeech.stop();
              }
            }}
            data-testid="roadshow-voice-btn"
            title="开启或关闭拟人讲师自动路演解说"
          >
            <IconVoiceWave size={13} />
            <span>{voiceoverOn ? '解说开' : '语音解说'}</span>
          </button>

          <button
            type="button"
            className="btn btn-surface btn-sm"
            onClick={() => setShowScript((v) => !v)}
            data-testid="roadshow-toggle-script-btn"
          >
            {showScript ? '收起提词' : '展开提词'}
          </button>

          <button
            type="button"
            className="hk-icon-square-btn"
            style={{ width: 28, height: 28 }}
            title="退出路演导览 (Alt+D)"
            aria-label="退出路演导览"
            onClick={onClose}
            data-testid="roadshow-close-btn"
          >
            <IconCloseX size={14} />
          </button>
        </div>
      </div>

      {/* 6-Act Interactive Stepper */}
      <div className="hk-roadshow-acts-row" role="tablist" aria-label="路演六幕流程">
        <button
          type="button"
          className="hk-icon-square-btn"
          style={{ width: 28, height: 28, flexShrink: 0 }}
          title="上一幕 (Alt+←)"
          aria-label="上一幕"
          onClick={() => {
            setAutoPlay(false);
            setActIdx((p) => (p - 1 + ROADSHOW_ACTS.length) % ROADSHOW_ACTS.length);
          }}
          data-testid="roadshow-prev-btn"
        >
          <IconChevronLeft size={14} />
        </button>

        <div style={{ display: 'flex', gap: 5, flex: 1, overflowX: 'auto', paddingBottom: 1 }}>
          {ROADSHOW_ACTS.map((act) => {
            const active = act.index === actIdx;
            return (
              <button
                key={act.code}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hk-roadshow-act-pill ${active ? 'active' : ''}`}
                onClick={() => {
                  setAutoPlay(false);
                  setActIdx(act.index);
                }}
                data-testid={`roadshow-act-${act.code}`}
              >
                <span className="mono-num" style={{ opacity: 0.78, fontWeight: 700 }}>
                  {act.code}
                </span>
                {act.icon}
                <span>{act.shortTitle}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="hk-icon-square-btn"
          style={{ width: 28, height: 28, flexShrink: 0 }}
          title="下一幕 (Alt+→)"
          aria-label="下一幕"
          onClick={() => {
            setAutoPlay(false);
            setActIdx((p) => (p + 1) % ROADSHOW_ACTS.length);
          }}
          data-testid="roadshow-next-btn"
        >
          <IconChevronRight size={14} />
        </button>
      </div>

      {/* Collapsible Presenter Teleprompter & Highlight Metrics */}
      {showScript && (
        <div className="hk-roadshow-script-box">
          <div style={{ fontSize: 12.8, lineHeight: 1.62, color: 'var(--ink-primary)' }}>
            <strong style={{ color: 'var(--accent)', marginRight: 6 }}>答辩提词：</strong>
            {currentAct.pitchScript}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {currentAct.highlights.map((hl) => (
                <span key={hl} className="hk-roadshow-metric-tag">
                  <IconShieldLock size={11} color="var(--accent)" />
                  <span>{hl}</span>
                </span>
              ))}
            </div>
            <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
              翻页笔 / 键盘快捷键：Alt + ← / →
            </span>
          </div>
        </div>
      )}
    </aside>
  );
};
