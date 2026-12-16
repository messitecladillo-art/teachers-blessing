import {SpotlightCard} from '../components/SpotlightCard';
import { HomeAcademicPulseStrip, type HomePulseProps } from '../components/home/HomeAcademicPulseStrip';
import { HomeFileIntentBanner, detectIntent, type FileIntent, type IntentTarget } from '../components/home/HomeFileIntentBanner';
import { HomeQuickWorkflowCards } from '../components/home/HomeQuickWorkflowCards';
import { buildInstantFollowupChips, homeCopy } from '../components/home/homeCopy';
import '../components/home/home.css';
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { apiJson, handleSafeDownload, postEventStream, resolveApiUrl, uploadSourceFile } from '../services/api';
import {
  AgentLinkedItem,
  AgentPlanStep,
  AgentThread,
  AgentToolTrace,
  CourseRecord,
  HkRoute,
  HomeTab,
  LearnerWeakTopic,
  MarketplaceCourse,
  PedagogyTopic,
  SandboxPresetConfig,
  SourceDocMeta,
} from '../types';
import { HkIcon, HkMascot } from '../components/HkAssets';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { MathText } from '../components/MathText';
import { assetUrl } from '../utils/assets';
import { cleanUserFacingText, smoothScrollBehavior, useAutoDismiss, usePersistedDraft } from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';
import { neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';
import { OpticalBackdrop } from '../components/OpticalBackdrop';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import { GlassLayer } from '../components/liquid-glass';
import { CourseCoverArt } from '../components/CourseCoverArt';
import { IconEditPen, IconLessonDoc, IconSpeakerPlay, IconStopSquare } from '../components/EduIcons';

const FunctionPlotCard = lazy(() =>
  import('../components/FunctionPlotCard').then((m) => ({ default: m.FunctionPlotCard }))
);

interface HkHomeViewProps extends HomePulseProps {
  onOpenBenchmarks: () => void;
  onStartCraft: () => void;
  onFileRoute: (target: Exclude<IntentTarget, 'craft' | 'attach'>, intent: FileIntent) => void;
  homeTab: HomeTab;
  activeThreadId: string | null;
  courses?: CourseRecord[];
  onOpenCourseSpace?: (courseId: string) => void;
  externalCraftDraft?: string | null;
  onConsumeCraftDraft?: () => void;
  externalInstantPrompt?: string | null;
  externalInstantAutoRun?: boolean;
  onConsumeInstantPrompt?: () => void;
  externalSandboxPreset?: SandboxPresetConfig | null;
  onConsumeSandboxPreset?: () => void;
  onSelectThread: (tid: string | null) => void;
  onCourseCrafted: (course: CourseRecord) => void;
  onOpenMarketplaceCourse: (marketId: string) => void;
  onNavigate: (route: HkRoute) => void;
  onOpenLinkedItem: (item: AgentLinkedItem, mode?: 'take' | 'view') => void;
  onThreadsChanged: () => void;
  onArtifactsChanged: () => void;
  onOpenCustomCheatsheet: (topic: string) => void;
}

function normHomeCourseTitle(s: string): string {
  return (s || '').replace(/[\s的·：:—\-()（）]/g, '').toLowerCase();
}

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return msg.includes('Abort') || msg.includes('abort') || msg.includes('已停止');
}

function appendUniqueThought(prev: string[], raw: string): string[] {
  const clean = raw.trim();
  if (!clean || prev.includes(clean)) return prev;
  return [...prev, clean];
}

function formatDurationMs(ms?: number): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const HkHomeView: React.FC<HkHomeViewProps> = ({
  userRole, artifacts, weeklyTracker, onOpenVault, onOpenMistakes, onStartCraft, onFileRoute, onOpenBenchmarks,
  homeTab,
  activeThreadId,
  courses = [],
  onOpenCourseSpace,
  externalCraftDraft,
  onConsumeCraftDraft,
  externalInstantPrompt,
  externalInstantAutoRun = false,
  onConsumeInstantPrompt,
  externalSandboxPreset,
  onConsumeSandboxPreset,
  onSelectThread,
  onCourseCrafted,
  onOpenMarketplaceCourse,
  onNavigate,
  onOpenLinkedItem,
  onThreadsChanged,
  onArtifactsChanged,
  onOpenCustomCheatsheet,
}) => {
  // Craft state
  const [craftPrompt, setCraftPrompt, clearCraftDraft] = usePersistedDraft('eduforge_draft_craft_v1', '');
  const [intent, setIntent] = useState<FileIntent | null>(null);
  const [modeOverride, setCraftMode] = useState<'self_study' | 'teaching'>();
  const craftMode = modeOverride ?? (userRole === 'teacher' ? 'teaching' : 'self_study');
  const [craftDepth, setCraftDepth] = useState<'deep' | 'fast'>('deep');
  const [craftModelMenu, setCraftModelMenu] = useState(false);
  const [craftSourceIds, setCraftSourceIds] = useState<string[]>([]);
  const [craftPlusMenu, setCraftPlusMenu] = useState(false);
  const [crafting, setCrafting] = useState(false);
  const [craftStage, setCraftStage] = useState('');
  const [craftElapsedSec, setCraftElapsedSec] = useState(0);
  const [craftTipsOpen, setCraftTipsOpen] = useState(false);
  const [suggestIdx, setSuggestIdx] = useState(0);
  const [composerActive, setComposerActive] = useState(false);
  const [swapSpinNonce, setSwapSpinNonce] = useState(0);

  // Instant assist state
  const [instantPrompt, setInstantPrompt, clearInstantDraft] = usePersistedDraft('eduforge_draft_instant_v1', '');
  const [instantSpeed, setInstantSpeed] = useState<'standard' | 'fast'>('standard');
  const [confirmBeforeRun, setConfirmBeforeRun] = useState(false);
  const [referencedDocs, setReferencedDocs] = useState<SourceDocMeta[]>([]);
  const [hoveredSpeed, setHoveredSpeed] = useState<'standard' | 'fast' | null>(null);
  const [instantToolsOpen, setInstantToolsOpen] = useState(false);
  const [instantAddOpen, setInstantAddOpen] = useState(false);
  const [instantKbOpen, setInstantKbOpen] = useState(false);
  const [instantSpeedOpen, setInstantSpeedOpen] = useState(false);
  const [convKbOpen, setConvKbOpen] = useState(false);
  const [convSpeedOpen, setConvSpeedOpen] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [visualSandboxOpen, setVisualSandboxOpen] = useState(false);
  const [activeSandboxPreset, setActiveSandboxPreset] = useState<SandboxPresetConfig | null>(null);
  const [sandboxPresetNonce, setSandboxPresetNonce] = useState(0);

  // Feed & Thread execution
  const [feedMode, setFeedMode] = useState<'today' | 'weak'>('today');
  const [topics, setTopics] = useState<PedagogyTopic[]>([]);
  const [topicOffset, setTopicOffset] = useState(0);
  const [weakTopics, setWeakTopics] = useState<LearnerWeakTopic[]>([]);
  const [marketPreview, setMarketPreview] = useState<MarketplaceCourse[]>([]);
  const [docs, setDocs] = useState<SourceDocMeta[]>([]);

  // Active instant conversation state
  const [thread, setThread] = useState<AgentThread | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [runningAgent, setRunningAgent] = useState(false);
  const [liveStages, setLiveStages] = useState<string[]>([]);
  const [liveThoughts, setLiveThoughts] = useState<string[]>([]);
  const [liveTraces, setLiveTraces] = useState<AgentToolTrace[]>([]);
  const [livePlanSummary, setLivePlanSummary] = useState('');
  const [livePlanSteps, setLivePlanSteps] = useState<AgentPlanStep[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [stopNote, setStopNote] = useState('');
  const [retryingStepIdx, setRetryingStepIdx] = useState<number | null>(null);
  const [collapsedThoughtIds, setCollapsedThoughtIds] = useState<Record<string, boolean>>({});
  const [renamingThreadTitle, setRenamingThreadTitle] = useState(false);
  const [threadTitleDraft, setThreadTitleDraft] = useState('');
  const [savingThreadTitle, setSavingThreadTitle] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const craftAbortRef = useRef<AbortController | null>(null);
  const inFlightThreadRef = useRef<string | null>(null);
  const instantComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const craftComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const convComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);
  const autoCraftTemplateRef = useRef<string>('');
  const homeTabRef = useRef<HomeTab>(homeTab);
  const craftPromptRef = useRef<string>(craftPrompt);
  const instantPromptRef = useRef<string>(instantPrompt);
  homeTabRef.current = homeTab;
  craftPromptRef.current = craftPrompt;
  instantPromptRef.current = instantPrompt;
  const [draggingFile, setDraggingFile] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState('');
  const [uploadNotice, setUploadNotice] = useState('');
  const [pendingUserPrompt, setPendingUserPrompt] = useState<string | null>(null);
  const [showJumpLatestPill, setShowJumpLatestPill] = useState(false);
  const isNearBottomRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  const justCreatedThreadIdRef = useRef<string | null>(null);
  const stableConvKeyRef = useRef<string>('live-0');
  const prevConvThreadIdRef = useRef<string | null>(activeThreadId);
  useAutoDismiss(uploadNotice, () => setUploadNotice(''), 3400);
  useAutoDismiss(stopNote, () => setStopNote(''), 4200);

  const resetRunningAgentStream = () => {
    const active = abortControllerRef.current;
    if (active) {
      abortControllerRef.current = null;
      active.abort();
    }
    inFlightThreadRef.current = null;
    setPendingUserPrompt(null);
    setRunningAgent(false);
    setLiveStages([]);
    setLiveThoughts([]);
    setLiveTraces([]);
    setLivePlanSteps([]);
    setLivePlanSummary('');
  };

  const speechState = useNeuralSpeech();
  const activeHomeSpeechMsgId =
    speechState.status !== 'idle' && speechState.activeKey?.startsWith('home:msg:')
      ? speechState.activeKey.slice('home:msg:'.length)
      : null;

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      craftAbortRef.current?.abort();
      craftAbortRef.current = null;
      neuralSpeech.stopIfKeyPrefix('home:msg:');
    };
  }, []);

  useEffect(() => {
    neuralSpeech.stopIfKeyPrefix('home:msg:');
    setSpeakingMsgId(null);
    setConvKbOpen(false);
    setConvSpeedOpen(false);
    if (activeThreadId !== justCreatedThreadIdRef.current && !inFlightThreadRef.current) {
      setReferencedDocs([]);
    }
  }, [homeTab, activeThreadId]);

  useEffect(() => {
    const validIds = new Set(docs.map((d) => d.id));
    setReferencedDocs((prev) =>
      prev.some((x) => !validIds.has(x.id)) ? prev.filter((x) => validIds.has(x.id)) : prev
    );
  }, [docs]);

  useEffect(() => {
    if (!externalSandboxPreset) return;
    setActiveSandboxPreset(externalSandboxPreset);
    setSandboxPresetNonce((n) => n + 1);
    setVisualSandboxOpen(true);
    onConsumeSandboxPreset?.();
    window.setTimeout(() => {
      document.querySelector('[data-testid="function-plot-card"]')?.scrollIntoView({
        behavior: smoothScrollBehavior(),
        block: 'center',
      });
    }, 80);
  }, [externalSandboxPreset, onConsumeSandboxPreset]);

  const handleToggleSpeakMsg = (msgId: string, content: string) => {
    setSpeakingMsgId(activeHomeSpeechMsgId === msgId ? null : msgId);
    neuralSpeech.toggle({
      key: `home:msg:${msgId}`,
      title: '即时协助回复朗读',
      text: latexToSpokenZh(content) || content,
    });
  };

  useEffect(() => {
    if (homeTab !== 'instant' && abortControllerRef.current) {
      resetRunningAgentStream();
    }
    if (homeTab !== 'craft' && craftAbortRef.current) {
      const activeCraft = craftAbortRef.current;
      craftAbortRef.current = null;
      activeCraft.abort();
      setCrafting(false);
    }
    setErrorMsg('');
    setStopNote('');
    setDraggingFile(false);
  }, [homeTab]);

  const anyPopoverOpen =
    craftModelMenu ||
    craftPlusMenu ||
    craftTipsOpen ||
    instantToolsOpen ||
    instantAddOpen ||
    instantKbOpen ||
    instantSpeedOpen ||
    convKbOpen ||
    convSpeedOpen;

  useEffect(() => {
    if (!anyPopoverOpen) return;
    const closeAllPopovers = () => {
      setCraftModelMenu(false);
      setCraftPlusMenu(false);
      setCraftTipsOpen(false);
      setInstantToolsOpen(false);
      setInstantAddOpen(false);
      setInstantKbOpen(false);
      setInstantSpeedOpen(false);
      setConvKbOpen(false);
      setConvSpeedOpen(false);
      setHoveredSpeed(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAllPopovers();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const openMenus = Array.from(document.querySelectorAll<HTMLElement>('[data-hk-popover-root="true"] .hk-popover-menu'));
        const activeMenu = openMenus[openMenus.length - 1];
        if (!activeMenu) return;
        const rows = Array.from(activeMenu.querySelectorAll<HTMLButtonElement>('button.hk-popover-row:not(:disabled)'));
        if (!rows.length) return;
        e.preventDefault();
        const curIdx = rows.indexOf(document.activeElement as HTMLButtonElement);
        const nextIdx =
          curIdx < 0
            ? e.key === 'ArrowDown'
              ? 0
              : rows.length - 1
            : (curIdx + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
        rows[nextIdx]?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-hk-popover-root="true"]')) return;
      closeAllPopovers();
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [anyPopoverOpen]);

  useEffect(() => {
    if (!crafting) {
      setCraftElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCraftElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [crafting]);

  useEffect(() => {
    const fitTextarea = (el: HTMLTextAreaElement | null, minH: number, maxH = 210) => {
      if (!el) return;
      el.style.height = 'auto';
      const nextH = Math.min(maxH, Math.max(minH, el.scrollHeight));
      el.style.height = `${nextH}px`;
      el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
    };
    fitTextarea(craftComposerRef.current, 74, 210);
    fitTextarea(instantComposerRef.current, 74, 210);
    fitTextarea(convComposerRef.current, 54, 150);
  }, [craftPrompt, instantPrompt, homeTab, activeThreadId, Boolean(thread), runningAgent]);

  useEffect(() => {
    if (composerActive) return;
    const timer = window.setInterval(() => {
      setSuggestIdx((i) => i + 1);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [composerActive]);

  useEffect(() => {
    apiJson<{ featured_bento: MarketplaceCourse[] }>('/api/courses/marketplace')
      .then((res) => setMarketPreview((res.featured_bento || []).slice(0, 3)))
      .catch(() => {});
    apiJson<{ topics: PedagogyTopic[] }>('/api/pedagogy/topics')
      .then((res) => setTopics(res.topics || []))
      .catch(() => {});
    apiJson<{ weak_topics: LearnerWeakTopic[] }>('/api/agent/memory')
      .then((res) => setWeakTopics(res.weak_topics || []))
      .catch(() => {});
    apiJson<{ documents: SourceDocMeta[] }>('/api/sources/list')
      .then((res) => setDocs(res.documents || []))
      .catch(() => {});
    const onMemoryUpdated = (ev: Event) => {
      const dismissedId = (ev as CustomEvent<{ dismissedWeakId?: string }>).detail?.dismissedWeakId;
      if (dismissedId) {
        setWeakTopics((prev) => prev.filter((item) => item.id !== dismissedId));
      } else {
        apiJson<{ weak_topics: LearnerWeakTopic[] }>('/api/agent/memory')
          .then((res) => setWeakTopics(res.weak_topics || []))
          .catch(() => {});
      }
    };
    window.addEventListener('eduforge:memory-updated', onMemoryUpdated);
    return () => window.removeEventListener('eduforge:memory-updated', onMemoryUpdated);
  }, []);

  useEffect(() => {
    setRenamingThreadTitle(false);
    if (abortControllerRef.current && activeThreadId !== inFlightThreadRef.current) {
      resetRunningAgentStream();
    }
    if (!activeThreadId) {
      setThread(null);
      setLoadingThread(false);
      return;
    }
    let cancelled = false;
    setLoadingThread(true);
    setThread((curr) => (curr?.id === activeThreadId ? curr : null));
    apiJson<{ thread: AgentThread }>(`/api/agent/threads/${activeThreadId}`)
      .then((res) => {
        if (!cancelled) setThread(res.thread);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeThreadId]);

  useEffect(() => {
    if (externalCraftDraft) {
      setCraftPrompt(externalCraftDraft);
      onConsumeCraftDraft?.();
    }
  }, [externalCraftDraft, onConsumeCraftDraft]);

  useEffect(() => {
    if (!externalInstantPrompt) return;
    const promptVal = externalInstantPrompt;
    const shouldAutoRun = Boolean(externalInstantAutoRun);
    resetRunningAgentStream();
    setThread(null);
    setReferencedDocs([]);
    onConsumeInstantPrompt?.();
    if (shouldAutoRun) {
      void runInstantAssist(promptVal, null);
    } else {
      setInstantPrompt(promptVal);
      window.requestAnimationFrame(() => instantComposerRef.current?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalInstantPrompt, externalInstantAutoRun]);

  useEffect(() => {
    const inConversation = homeTab === 'instant' && (Boolean(activeThreadId) || Boolean(thread) || runningAgent);
    if (!inConversation || typeof IntersectionObserver === 'undefined') {
      isNearBottomRef.current = true;
      setShowJumpLatestPill(false);
      return;
    }
    const anchor = threadBottomRef.current;
    if (!anchor) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isNearBottomRef.current = entry.isIntersecting;
        if (entry.isIntersecting) {
          setShowJumpLatestPill(false);
        } else {
          setShowJumpLatestPill(runningAgent || (thread?.messages?.length || 0) >= 2);
        }
      },
      { root: null, rootMargin: '0px 0px 140px 0px', threshold: 0.01 }
    );
    obs.observe(anchor);
    return () => obs.disconnect();
  }, [homeTab, activeThreadId, thread?.id, thread?.messages?.length, runningAgent]);

  useEffect(() => {
    const curMsgCount = thread?.messages?.length || 0;
    const msgGrew = curMsgCount > prevMsgCountRef.current;
    prevMsgCountRef.current = curMsgCount;
    if (homeTab === 'instant' && (runningAgent || msgGrew) && isNearBottomRef.current) {
      threadBottomRef.current?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'end' });
    }
  }, [homeTab, runningAgent, liveStages.length, livePlanSteps.length, liveTraces.length, thread?.messages?.length]);

  const copy = homeCopy[userRole];
  const currentCraftHint = copy.craft[suggestIdx % copy.craft.length];
  const currentHeadline = copy.headlines[suggestIdx % copy.headlines.length];
  const currentInstantHint = copy.instant[suggestIdx % copy.instant.length];

  const feedTopics = useMemo(() => {
    if (!topics.length) return [];
    const out: PedagogyTopic[] = [];
    for (let i = 0; i < Math.min(5, topics.length); i++) {
      out.push(topics[(topicOffset + i) % topics.length]);
    }
    return out;
  }, [topics, topicOffset]);

  const ingestComposerFile = async (f: File, asAttachment = false) => {
    if (uploadingFileName) return;
    const detected = asAttachment ? null : detectIntent(f);
    setIntent(detected);
    const targetTab = homeTabRef.current;
    setErrorMsg('');
    setUploadNotice('');
    if (detected && detected.kind !== 'material') return;
    setUploadingFileName(f.name);
    try {
      const up = await uploadSourceFile(f);
      const list = await apiJson<{ documents: SourceDocMeta[] }>('/api/sources/list');
      setDocs(list.documents || []);
      setIntent(prev => prev?.kind === 'material' && prev.file === f
        ? { ...prev, source: { id: up.source_id, preview: up.markdown_preview || '' } } : prev);
      setUploadNotice(`✓ 已附入资料《${up.filename}》`);
      if (targetTab === 'craft') {
        setCraftSourceIds((prev) => Array.from(new Set([...prev, up.source_id])));
        const latestCraft = craftPromptRef.current;
        if (!latestCraft.trim() || latestCraft === autoCraftTemplateRef.current) {
          const tpl = `根据上传讲义《${up.filename}》梳理一门结构化课程，包含讲次板书、速查表与巩固练习`;
          autoCraftTemplateRef.current = tpl;
          setCraftPrompt(tpl);
        }
      } else if (targetTab === 'instant') {
        const latestInstant = instantPromptRef.current;
        if (!latestInstant.trim()) {
          setInstantPrompt(`结合刚上传的资料《${up.filename}》，帮我梳理重点并出 4 道巩固测试题`);
        } else if (!latestInstant.includes(up.filename)) {
          setInstantPrompt(`${latestInstant.trim()}（结合刚上传的资料《${up.filename}》）`);
        }
      }
    } catch (err) {
      setIntent(null);
      setErrorMsg(err instanceof Error ? err.message : '文件解析失败');
    } finally {
      setUploadingFileName('');
    }
  };

  const handleUploadTrigger = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    await ingestComposerFile(f);
  };

  const isFileDrag = (e: React.DragEvent<HTMLDivElement>) =>
    Array.from(e.dataTransfer?.types || []).includes('Files');

  const handleComposerDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setDraggingFile(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) {
      await ingestComposerFile(f);
    }
  };

  const submitCraftCourse = async (material?: { id: string; name: string }) => {
    const fromInstant = material && homeTab === 'instant';
    const promptVal = (fromInstant ? '' : craftPrompt.trim()) || (material ? '依据《' + material.name + '》生成互动白板课' : '');
    const sources = new Set(fromInstant ? [] : craftSourceIds);
    if (material) sources.add(material.id);
    if (!promptVal || crafting) return;
    const prevCraft = craftAbortRef.current;
    craftAbortRef.current = null;
    prevCraft?.abort();
    const controller = new AbortController();
    craftAbortRef.current = controller;
    setCrafting(true);
    setCraftStage('正在解析课程主题与讲义资料…');
    setErrorMsg('');
    setStopNote('');
    try {
      await postEventStream(
        '/api/courses/craft',
        {
          prompt: promptVal,
          mode: craftMode,
          depth: craftDepth,
          source_doc_ids: [...sources],
        },
        (evt, data) => {
          if (craftAbortRef.current !== controller) return;
          if (evt === 'stage') {
            setCraftStage(String(data.message || '正在生成…'));
          } else if (evt === 'result' && data.course) {
            craftAbortRef.current = null;
            setCrafting(false);
            clearCraftDraft();
            onArtifactsChanged();
            onCourseCrafted(data.course as unknown as CourseRecord);
          } else if (evt === 'error') {
            setErrorMsg(String(data.message || '课程生成遇到问题'));
          }
        },
        controller.signal
      );
    } catch (err) {
      if (craftAbortRef.current !== controller) return;
      if (isAbortError(err)) {
        setErrorMsg('');
        setStopNote('已取消本次课程生成，已填写的课程需求仍保留在输入框中。');
      } else {
        setErrorMsg(err instanceof Error ? err.message : '课程生成失败');
      }
    } finally {
      if (craftAbortRef.current === controller) {
        craftAbortRef.current = null;
        setCrafting(false);
      }
    }
  };

  const toggleReferencedDoc = (doc: SourceDocMeta) => {
    setReferencedDocs((prev) =>
      prev.some((x) => x.id === doc.id) ? prev.filter((x) => x.id !== doc.id) : [...prev, doc]
    );
  };

  const runInstantAssist = async (customText?: string, explicitThreadId?: string | null) => {
    const isCustom = customText !== undefined;
    const rawInput = (customText ?? instantPrompt).trim();
    const attachedDocs = isCustom ? [] : referencedDocs;
    if (!rawInput && attachedDocs.length === 0) return;
    if (runningAgent && explicitThreadId === undefined) return;
    const docTitles = attachedDocs.map((d) => `《${d.title}》`).join('、');
    const textVal =
      attachedDocs.length > 0
        ? rawInput
          ? `${rawInput}\n（请结合个人知识库讲义：${docTitles}）`
          : `请查阅个人知识库讲义${docTitles}，梳理核心要点、易错边界与典型例题`
        : rawInput;
    const prevCtrl = abortControllerRef.current;
    abortControllerRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const targetThreadId = explicitThreadId !== undefined ? explicitThreadId : (thread?.id || null);
    inFlightThreadRef.current = targetThreadId || '__new__';

    if (!isCustom) {
      clearInstantDraft();
      setReferencedDocs([]);
    }
    setPendingUserPrompt(textVal);
    isNearBottomRef.current = true;
    setShowJumpLatestPill(false);
    setRunningAgent(true);
    setErrorMsg('');
    setStopNote('');
    setLiveStages(['正在梳理需求并匹配知识库与学习记录…']);
    setLiveThoughts([]);
    setLiveTraces([]);
    setLivePlanSteps([]);
    setLivePlanSummary('');

    let hasResult = false;

    window.requestAnimationFrame(() => {
      threadBottomRef.current?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'nearest' });
    });

    try {
      await postEventStream(
        '/api/agent/chat',
        {
          thread_id: targetThreadId,
          message: textVal,
          require_confirmation: instantSpeed === 'standard' && confirmBeforeRun,
          speed_mode: instantSpeed,
        },
        (evt, data) => {
          if (abortControllerRef.current !== controller) return;
          if (evt === 'stage') {
            setLiveStages((s) => [...s, String(data.message || '')]);
          } else if (evt === 'thought') {
            setLiveThoughts((prev) => appendUniqueThought(prev, String(data.thought || '')));
          } else if (evt === 'replan') {
            const replanThought = String(data.thought || '').trim();
            setLiveThoughts((prev) =>
              appendUniqueThought(prev, replanThought ? `[动态重规划] ${replanThought}` : '[动态重规划]')
            );
            setLivePlanSteps((data.steps as AgentPlanStep[]) || []);
          } else if (evt === 'plan') {
            setLivePlanSummary(String(data.summary || '') || '');
            setLivePlanSteps((data.steps as AgentPlanStep[]) || []);
          } else if (evt === 'step_start') {
            setLiveStages((s) => [...s, `正在执行：${String(data.label || '')}`]);
          } else if (evt === 'step_done') {
            setLiveTraces((t) => [...t, data as unknown as AgentToolTrace]);
          } else if (evt === 'clarify' || evt === 'plan_confirmation') {
            hasResult = true;
            setPendingUserPrompt(null);
            const th = data.thread as unknown as AgentThread;
            if (th) {
              if (!targetThreadId) {
                justCreatedThreadIdRef.current = th.id;
              }
              inFlightThreadRef.current = th.id;
              setThread(th);
              onSelectThread(th.id);
              onThreadsChanged();
            }
          } else if (evt === 'result') {
            hasResult = true;
            setPendingUserPrompt(null);
            const th = data.thread as unknown as AgentThread;
            if (th) {
              if (!targetThreadId) {
                justCreatedThreadIdRef.current = th.id;
              }
              inFlightThreadRef.current = th.id;
              setThread(th);
              onSelectThread(th.id);
              onThreadsChanged();
              onArtifactsChanged();
            }
          } else if (evt === 'error') {
            setPendingUserPrompt(null);
            setErrorMsg(String(data.message || '执行遇到异常'));
            if (!isCustom) {
              if (rawInput) setInstantPrompt((curr) => (curr.trim() ? curr : rawInput));
              if (attachedDocs.length > 0) setReferencedDocs((curr) => (curr.length > 0 ? curr : attachedDocs));
            }
          }
        },
        controller.signal
      );
    } catch (err) {
      if (abortControllerRef.current !== controller) return;
      setPendingUserPrompt(null);
      if (isAbortError(err)) {
        setErrorMsg('');
        setStopNote('已手动停止当前执行');
        setLiveStages((s) => [...s, '已手动停止当前执行']);
        if (!hasResult && !isCustom) {
          if (rawInput) setInstantPrompt((curr) => (curr.trim() ? curr : rawInput));
          if (attachedDocs.length > 0) setReferencedDocs((curr) => (curr.length > 0 ? curr : attachedDocs));
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : '任务请求失败');
        if (!isCustom) {
          if (rawInput) setInstantPrompt((curr) => (curr.trim() ? curr : rawInput));
          if (attachedDocs.length > 0) setReferencedDocs((curr) => (curr.length > 0 ? curr : attachedDocs));
        }
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        inFlightThreadRef.current = null;
        setPendingUserPrompt(null);
        setRunningAgent(false);
      }
    }
  };

  const handleConfirmPlan = async (tid: string) => {
    const prevCtrl = abortControllerRef.current;
    abortControllerRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    inFlightThreadRef.current = tid;
    setPendingUserPrompt(null);

    setRunningAgent(true);
    setErrorMsg('');
    setStopNote('');
    setLiveStages(['正在按确认步骤执行…']);
    setLiveThoughts([]);
    setLiveTraces([]);
    try {
      await postEventStream(
        `/api/agent/threads/${tid}/execute-plan`,
        {},
        (evt, data) => {
          if (abortControllerRef.current !== controller) return;
          if (evt === 'stage') {
            setLiveStages((s) => [...s, String(data.message || '')]);
          } else if (evt === 'thought') {
            setLiveThoughts((prev) => appendUniqueThought(prev, String(data.thought || '')));
          } else if (evt === 'replan') {
            const replanThought = String(data.thought || '').trim();
            setLiveThoughts((prev) =>
              appendUniqueThought(prev, replanThought ? `[动态重规划] ${replanThought}` : '[动态重规划]')
            );
            setLivePlanSteps((data.steps as AgentPlanStep[]) || []);
          } else if (evt === 'plan') {
            setLivePlanSummary(String(data.summary || ''));
            setLivePlanSteps((data.steps as AgentPlanStep[]) || []);
          } else if (evt === 'step_start') {
            setLiveStages((s) => [...s, `正在执行：${String(data.label || '')}`]);
          } else if (evt === 'step_done') {
            setLiveTraces((t) => [...t, data as unknown as AgentToolTrace]);
          } else if (evt === 'result') {
            const th = data.thread as unknown as AgentThread;
            if (th) setThread(th);
            onThreadsChanged();
            onArtifactsChanged();
          } else if (evt === 'error') {
            setErrorMsg(String(data.message || '方案执行遇到异常'));
          }
        },
        controller.signal
      );
    } catch (err) {
      if (abortControllerRef.current !== controller) return;
      if (isAbortError(err)) {
        setErrorMsg('');
        setStopNote('已手动停止当前执行');
        setLiveStages((s) => [...s, '已手动停止当前执行']);
      } else {
        setErrorMsg(err instanceof Error ? err.message : '方案执行失败');
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        inFlightThreadRef.current = null;
        setRunningAgent(false);
      }
    }
  };

  const handleRetryStep = async (tid: string, stepIndex: number) => {
    if (runningAgent || retryingStepIdx !== null) return;
    setRetryingStepIdx(stepIndex);
    setErrorMsg('');
    setStopNote('');
    try {
      const res = await apiJson<{ ok?: boolean; thread?: AgentThread; trace?: AgentToolTrace }>(
        `/api/agent/threads/${tid}/retry-step`,
        {
          method: 'POST',
          body: JSON.stringify({ step_index: stepIndex }),
        }
      );
      if (res.thread) {
        setThread(res.thread);
      } else {
        const latest = await apiJson<{ thread: AgentThread }>(`/api/agent/threads/${tid}`);
        if (latest.thread) setThread(latest.thread);
      }
      if (res.trace) {
        setLiveTraces((prev) => prev.map((t) => (t.index === stepIndex ? res.trace! : t)));
      }
      onThreadsChanged();
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '单步重试失败');
    } finally {
      setRetryingStepIdx(null);
    }
  };

  const renderToolTraceBadge = (tr: AgentToolTrace, idx: number, showSummary = false) => {
    const durLabel = formatDurationMs(tr.duration_ms);
    const isRetrying = retryingStepIdx === tr.index;
    const cleanLabel = cleanUserFacingText(tr.label);
    const cleanSum = tr.summary ? cleanUserFacingText(tr.summary) : '';
    return (
      <span
        key={`${tr.round ?? 0}-${tr.index}-${idx}`}
        className={`badge ${tr.ok ? 'badge-verified' : 'badge-warn'}`}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', lineHeight: 1.35 }}
      >
        <span>
          {tr.ok ? '✓' : '!'} {cleanLabel}
          {showSummary && cleanSum ? ` — ${cleanSum}` : ''}
        </span>
        {durLabel && (
          <span style={{ fontSize: 10.5, opacity: 0.8, fontFamily: 'var(--font-mono)' }}>{durLabel}</span>
        )}
        {!tr.ok && thread?.id && (
          <button
            type="button"
            disabled={runningAgent || retryingStepIdx !== null}
            onClick={() => handleRetryStep(thread.id, tr.index)}
            style={{
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-paper)',
              color: 'var(--warn)',
              borderRadius: 999,
              padding: '1px 7px',
              fontSize: 11,
              fontWeight: 700,
              cursor: runningAgent || retryingStepIdx !== null ? 'not-allowed' : 'pointer',
              marginLeft: 2,
              fontFamily: 'inherit',
            }}
          >
            {isRetrying ? '↻ 重试中…' : '↻ 重试此步'}
          </button>
        )}
      </span>
    );
  };

  const inInstantConv = homeTab === 'instant' && (Boolean(activeThreadId) || Boolean(thread) || runningAgent);
  const effectiveTid = activeThreadId || thread?.id || null;
  if (!inInstantConv) {
    prevConvThreadIdRef.current = null;
  } else if (effectiveTid !== prevConvThreadIdRef.current) {
    if (effectiveTid && justCreatedThreadIdRef.current === effectiveTid) {
      justCreatedThreadIdRef.current = null;
    } else {
      stableConvKeyRef.current = effectiveTid ? `thread-${effectiveTid}` : `live-${Date.now()}`;
    }
    prevConvThreadIdRef.current = effectiveTid;
  }

  const pulse = <HomeAcademicPulseStrip {...{ userRole, artifacts, weeklyTracker, courses, weakTopics, onOpenVault, onOpenMistakes, onNavigate }} />;
  const flows = <HomeQuickWorkflowCards userRole={userRole} onNavigate={onNavigate} />;
  const clearSuggestion = (id: string) => {
    if (intent?.kind === 'material' && intent.source?.id === id) setIntent(null);
  };
  const banner = intent && <HomeFileIntentBanner intent={intent} busy={crafting || runningAgent}
    onDismiss={() => setIntent(null)} onChoose={target => {
      if (target === 'attach') void ingestComposerFile(intent.file, true);
      else if (target === 'craft') {
        if (intent.kind !== 'material' || !intent.source) return;
        onStartCraft();
        void submitCraftCourse({ id: intent.source.id, name: intent.file.name });
      } else onFileRoute(target, intent);
    }} />;

  return (
    <div className="hk-home-stage">
      <OpticalBackdrop variant={inInstantConv ? 'compact' : 'hero'} />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.pptx,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.md,.txt,.csv,.tex,.html,.zip"
        style={{ display: 'none' }}
        onChange={handleUploadTrigger}
      />

      {/* ACTIVE THREAD CONVERSATION VIEW FOR INSTANT ASSIST */}
      <div
        key={inInstantConv ? stableConvKeyRef.current : homeTab}
        className="hk-stage-swap"
        style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}
      >
      {homeTab === 'instant' && (Boolean(activeThreadId) || thread || runningAgent) ? (
        <div style={{ width: '100%', maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="hk-pill-control"
                onClick={() => {
                  resetRunningAgentStream();
                  setThread(null);
                  setLoadingThread(false);
                  setReferencedDocs([]);
                  onSelectThread(null);
                  setStopNote('');
                }}
              >
                <span>←</span>
                <span>返回即时协助主页</span>
              </button>
              <button
                type="button"
                className="hk-pill-control"
                data-testid="instant-new-thread-btn"
                onClick={() => {
                  resetRunningAgentStream();
                  setThread(null);
                  setLoadingThread(false);
                  setReferencedDocs([]);
                  onSelectThread(null);
                  setStopNote('');
                  setErrorMsg('');
                  window.requestAnimationFrame(() => instantComposerRef.current?.focus());
                }}
              >
                <span>+</span>
                <span>新建对话</span>
              </button>
            </div>
            {thread && renamingThreadTitle ? (
              <form
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanTitle = threadTitleDraft.trim();
                  if (!cleanTitle || cleanTitle === thread.title) {
                    setRenamingThreadTitle(false);
                    return;
                  }
                  setSavingThreadTitle(true);
                  try {
                    const res = await apiJson<{ thread?: AgentThread }>(`/api/agent/threads/${thread.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ title: cleanTitle }),
                    });
                    setThread((prev) => (prev ? { ...prev, title: res.thread?.title || cleanTitle } : prev));
                    onThreadsChanged();
                    setRenamingThreadTitle(false);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : '修改对话标题失败');
                  } finally {
                    setSavingThreadTitle(false);
                  }
                }}
              >
                <input
                  autoFocus
                  className="input"
                  style={{ height: 30, fontSize: 13, width: 220, padding: '2px 8px' }}
                  value={threadTitleDraft}
                  disabled={savingThreadTitle}
                  onChange={(e) => setThreadTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      setRenamingThreadTitle(false);
                    }
                  }}
                  data-testid="instant-thread-rename-input"
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingThreadTitle}>
                  保存
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={savingThreadTitle}
                  onClick={() => setRenamingThreadTitle(false)}
                >
                  取消
                </button>
              </form>
            ) : thread ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)', padding: '4px 8px' }}
                title="点击重命名此对话"
                onClick={() => {
                  setThreadTitleDraft(thread.title);
                  setRenamingThreadTitle(true);
                }}
                data-testid="instant-thread-title-btn"
              >
                <span>{thread.title}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', opacity: 0.65, marginLeft: 5 }}>
                  <IconEditPen size={12} />
                </span>
              </button>
            ) : (
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                {loadingThread ? '正在载入对话记录…' : '正在处理中…'}
              </div>
            )}
          </div>

          {loadingThread && !thread && !runningAgent && (
            <div
              className="paper-folio hk-stage-swap"
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '18px 20px', color: 'var(--ink-muted)', fontSize: 13.5 }}
            >
              <HkMascot state="thinking" size={30} />
              <span>正在读取对话内容…</span>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {(() => {
              const allMsgs = thread?.messages || [];
              let lastAssistId = '';
              for (let i = allMsgs.length - 1; i >= 0; i -= 1) {
                if (allMsgs[i].role === 'assistant') {
                  lastAssistId = allMsgs[i].id;
                  break;
                }
              }
              return allMsgs.map((msg) => {
                const isLatestAssistant = msg.role === 'assistant' && msg.id === lastAssistId;
                return (
              <div
                key={msg.id}
                style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'stretch',
                  maxWidth: msg.role === 'user' ? '78%' : '100%',
                  background: msg.role === 'user' ? 'var(--accent)' : 'var(--bg-elevated)',
                  color: msg.role === 'user' ? '#ffffff' : 'var(--ink-primary)',
                  border: msg.role === 'user' ? 'none' : '1px solid var(--border-hairline)',
                  borderRadius: 16,
                  padding: '14px 18px',
                  boxShadow: 'var(--shadow-paper)',
                }}
              >
                {msg.role === 'user' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 14, lineHeight: 1.6 }}>{msg.content}</div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setInstantPrompt(msg.content);
                          window.requestAnimationFrame(() => {
                            const el = convComposerRef.current;
                            if (el) {
                              el.focus();
                              el.setSelectionRange(msg.content.length, msg.content.length);
                            }
                          });
                        }}
                        style={{
                          border: 'none',
                          background: 'rgba(255,255,255,0.16)',
                          color: 'rgba(255,255,255,0.92)',
                          borderRadius: 999,
                          padding: '2px 8px',
                          fontSize: 11,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                        }}
                        data-testid={`instant-reedit-msg-${msg.id}`}
                      >
                        ↻ 重新编辑
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <MathText text={msg.content} />
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, alignItems: 'center' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${(activeHomeSpeechMsgId || speakingMsgId) === msg.id ? 'btn-danger-soft' : 'btn-ghost'}`}
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        onClick={() => handleToggleSpeakMsg(msg.id, msg.content)}
                        data-testid={`instant-speak-msg-${msg.id}`}
                      >
                        {activeHomeSpeechMsgId === msg.id ? <IconStopSquare size={12} /> : <IconSpeakerPlay size={13} />}
                        <span>{activeHomeSpeechMsgId === msg.id ? '停止' : '朗读'}</span>
                      </button>
                      <CopyActionBtn text={msg.content} compact />
                    </div>

                    {msg.tool_traces && msg.tool_traces.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {msg.tool_traces.map((tr, idx) => renderToolTraceBadge(tr, idx, false))}
                      </div>
                    )}

                    {isLatestAssistant && msg.needs_confirmation && thread?.status === 'awaiting_confirmation' && (
                      <div style={{ display: 'flex', gap: 8, paddingTop: 4, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={runningAgent}
                          onClick={() => handleConfirmPlan(thread.id)}
                          data-testid="instant-confirm-plan-btn"
                        >
                          确认执行方案
                        </button>
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          disabled={runningAgent}
                          onClick={() => {
                            if (!instantPrompt.trim()) {
                              setInstantPrompt('请调整上述执行方案：');
                            }
                            window.requestAnimationFrame(() => convComposerRef.current?.focus());
                          }}
                          data-testid="instant-refine-plan-btn"
                        >
                          <IconEditPen size={12} /> 补充调整要求
                        </button>
                      </div>
                    )}

                    {msg.linked_items && msg.linked_items.length > 0 && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, paddingTop: 4 }}>
                        {msg.linked_items.map((item) => (
                          <div
                            key={`${item.kind}-${item.id}`}
                            className="hk-linked-card"
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                              onOpenLinkedItem(item, item.kind === 'exam' ? 'take' : 'view');
                            }}
                            onKeyDown={(e) => {
                              if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onOpenLinkedItem(item, item.kind === 'exam' ? 'take' : 'view');
                              }
                            }}
                            style={{
                              border: '1px solid var(--border-hairline)',
                              borderRadius: 12,
                              padding: '11px 13px',
                              background: 'var(--bg-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: 8,
                              cursor: 'pointer',
                            }}
                          >
                            <div>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>{item.subtitle}</div>
                              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)', marginTop: 2 }}>{item.title}</div>
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => onOpenLinkedItem(item, item.kind === 'exam' ? 'take' : 'view')}
                              >
                                {item.kind === 'exam'
                                  ? '在线作答'
                                  : item.kind === 'course'
                                  ? '进入课程'
                                  : item.kind === 'cheatsheet'
                                  ? '打开速查表'
                                  : item.kind === 'plan'
                                  ? '查看学习日历'
                                  : '打开查看'}
                              </button>
                              {item.kind === 'exam' && (
                                <button
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  onClick={() => onOpenLinkedItem(item, 'view')}
                                  data-testid={`instant-exam-teacher-${item.id}`}
                                >
                                  查看解析
                                </button>
                              )}
                              {item.download_url && (() => {
                                const usePdf = item.kind !== 'mindmap' && !/\.(ics|mp3|drawio)$/i.test(item.download_url);
                                const dlUrl = usePdf
                                  ? `${item.download_url}${item.download_url.includes('?') ? '&' : '?'}format=pdf`
                                  : item.download_url;
                                const dlName = usePdf ? `${item.title}.pdf` : item.title;
                                return (
                                  <a
                                    href={resolveApiUrl(dlUrl)}
                                    download={dlName}
                                    onClick={(e) => handleSafeDownload(e, dlUrl, dlName)}
                                    className="btn btn-surface btn-sm"
                                    style={{ textDecoration: 'none' }}
                                  >
                                    {usePdf ? '下载 PDF' : '下载'}
                                  </a>
                                );
                              })()}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {isLatestAssistant && !runningAgent && !msg.needs_confirmation && (
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4 }}
                        data-testid="instant-followup-chips"
                      >
                        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>继续联动：</span>
                        {buildInstantFollowupChips(msg.linked_items).map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            className="hk-chip-btn"
                            style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                            onClick={() => void runInstantAssist(chip.prompt)}
                          >
                            <span>↗ {chip.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
                );
              });
            })()}

            {pendingUserPrompt && (
              <div
                className="hk-stage-swap"
                data-testid="instant-optimistic-bubble"
                style={{
                  alignSelf: 'flex-end',
                  maxWidth: '78%',
                  background: 'var(--accent)',
                  color: '#ffffff',
                  borderRadius: 16,
                  padding: '14px 18px',
                  boxShadow: 'var(--shadow-paper)',
                }}
              >
                <div style={{ fontSize: 14, lineHeight: 1.6 }}>{pendingUserPrompt}</div>
              </div>
            )}

            {runningAgent && (
              <div className="stream-trace hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, minWidth: 0 }}>
                    <HkMascot state="thinking" size={32} />
                    <span>{cleanUserFacingText(livePlanSummary || liveStages[liveStages.length - 1] || '正在处理请求…')}</span>
                  </div>
                  <button
                    type="button"
                    data-testid="agent-stop-btn"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => abortControllerRef.current?.abort()}
                  >
                    <IconStopSquare size={12} /> 停止
                  </button>
                </div>
                {livePlanSteps.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                    <span>执行步骤：</span>
                    {livePlanSteps.map((s, idx) => (
                      <React.Fragment key={`${s.tool}-${idx}`}>
                        {idx > 0 && <span style={{ color: 'var(--ink-faint)' }}>→</span>}
                        <span>{cleanUserFacingText(s.step_label)}</span>
                      </React.Fragment>
                    ))}
                  </div>
                )}
                {liveTraces.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {liveTraces.map((tr, idx) => renderToolTraceBadge(tr, idx, true))}
                  </div>
                )}
              </div>
            )}
            <div ref={threadBottomRef} />
          </div>

          {!runningAgent && stopNote && (
            <div
              className="stream-trace hk-stage-swap"
              style={{ color: 'var(--ink-secondary)', borderLeftColor: 'var(--border-strong)', background: 'var(--bg-subtle)' }}
            >
              {stopNote}
            </div>
          )}

          {errorMsg && <div className="callout-danger hk-stage-swap">{errorMsg}</div>}
          {(uploadingFileName || uploadNotice) && (
            <div className="callout-verified hk-stage-swap" style={{ padding: '6px 12px', fontSize: 12.5 }}>
              {uploadingFileName ? `正在解析资料《${uploadingFileName}》…` : uploadNotice}
            </div>
          )}

          {showJumpLatestPill && (
            <div style={{ display: 'flex', justifyContent: 'center', position: 'sticky', bottom: 138, zIndex: 12, pointerEvents: 'none' }}>
              <button
                type="button"
                className="hk-pill-control hk-stage-swap"
                style={{ pointerEvents: 'auto', boxShadow: 'var(--shadow-float)' }}
                onClick={() => {
                  isNearBottomRef.current = true;
                  setShowJumpLatestPill(false);
                  threadBottomRef.current?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'end' });
                }}
                data-testid="instant-scroll-bottom-pill"
              >
                <span>↓</span>
                <span>{runningAgent ? '查看实时进展' : '回到最新回复'}</span>
              </button>
            </div>
          )}

          <div
            className="hk-composer-card"
            style={{
              maxWidth: '100%',
              ...(draggingFile ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-soft)' } : null),
            }}
            onDragOver={(e) => {
              if (!isFileDrag(e)) return;
              e.preventDefault();
              if (!draggingFile) setDraggingFile(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDraggingFile(false);
            }}
            onDrop={handleComposerDrop}
          >
            <div className="hk-composer-input-row" style={{ padding: '12px 16px' }}>
              {referencedDocs.length > 0 && (
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}
                  data-testid="instant-ref-docs-strip"
                >
                  {referencedDocs.map((rd) => (
                    <span
                      key={rd.id}
                      className="badge badge-info hk-stage-swap"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px' }}
                      data-testid={`instant-ref-pill-${rd.id}`}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <IconLessonDoc size={13} />
                      <span>《{rd.title}》</span>
                    </span>
                      <button
                        type="button"
                        onClick={() => toggleReferencedDoc(rd)}
                        aria-label={`移除引用《${rd.title}》`}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'inherit',
                          cursor: 'pointer',
                          padding: '0 2px',
                          fontSize: 13,
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <textarea
                ref={convComposerRef}
                className="hk-composer-textarea"
                rows={2}
                placeholder={draggingFile ? '松开鼠标即可导入参考资料…' : '继续追问，或拖入讲义要求联动调整教案、课件或测验卷…'}
                value={instantPrompt}
                onChange={(e) => setInstantPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    runInstantAssist();
                  }
                }}
              />
            </div>
            {banner}
            <div className="hk-composer-toolbar" style={{ paddingTop: 0 }}>
              <div className="hk-composer-tools-left">
                <button type="button" className="hk-circle-btn" onClick={() => fileInputRef.current?.click()} title="上传补充资料">
                  +
                </button>
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className={`hk-circle-btn ${referencedDocs.length > 0 ? 'active' : ''}`}
                    title="引用个人知识库讲义"
                    aria-label="引用个人知识库讲义"
                    onClick={() => {
                      setConvKbOpen((v) => !v);
                      setConvSpeedOpen(false);
                    }}
                    data-testid="conv-kb-btn"
                  >
                    <HkIcon name="kb" size={16} />
                  </button>
                  {convKbOpen && (
                    <div className="hk-popover-menu up" style={{ minWidth: 230 }}>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', padding: '4px 8px 6px' }}>引用已收录讲义（可多选）</div>
                      {docs.slice(0, 6).map((d) => {
                        const picked = referencedDocs.some((x) => x.id === d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={picked}
                            className="hk-popover-row"
                            onClick={() => {
                              toggleReferencedDoc(d);
                              window.requestAnimationFrame(() => convComposerRef.current?.focus());
                            }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</span>
                            {picked && <span style={{ color: 'var(--accent)', fontWeight: 700, flexShrink: 0 }}>✓</span>}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="hk-popover-row"
                        style={{ color: 'var(--accent)', fontWeight: 600 }}
                        onClick={() => {
                          setConvKbOpen(false);
                          onNavigate('kb');
                        }}
                      >
                        <span>管理全部资料 ↗</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="hk-composer-tools-right">
                {instantPrompt.length > 50 && !runningAgent && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 12, padding: '2px 8px' }}
                    onClick={() => clearInstantDraft()}
                    data-testid="conv-clear-btn"
                  >
                    清空
                  </button>
                )}
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className="hk-chip-btn"
                    onClick={() => {
                      setConvSpeedOpen((v) => !v);
                      setConvKbOpen(false);
                    }}
                    data-testid="conv-speed-btn"
                  >
                    <span>
                      {instantSpeed === 'standard'
                        ? confirmBeforeRun
                          ? '标准 · 先确认 ▾'
                          : '标准 ▾'
                        : '快速 ▾'}
                    </span>
                  </button>
                  {convSpeedOpen && (
                    <div className="hk-popover-menu up right" style={{ minWidth: 196 }}>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantSpeed('standard');
                          setConvSpeedOpen(false);
                        }}
                      >
                        <span>标准</span>
                        {instantSpeed === 'standard' && <span>✓</span>}
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantSpeed('fast');
                          setConvSpeedOpen(false);
                        }}
                      >
                        <span>快速</span>
                        {instantSpeed === 'fast' && <span>✓</span>}
                      </button>
                      <div style={{ height: 1, background: 'var(--border-hairline)', margin: '4px 6px' }} />
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={instantSpeed === 'standard' && confirmBeforeRun}
                        disabled={instantSpeed === 'fast'}
                        className="hk-popover-row"
                        style={instantSpeed === 'fast' ? { opacity: 0.52, cursor: 'not-allowed' } : undefined}
                        onClick={() => setConfirmBeforeRun((v) => !v)}
                        data-testid="toggle-confirm-before-run"
                      >
                        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                          <span>先确认步骤再执行</span>
                          {instantSpeed === 'fast' && (
                            <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>快速模式直接作答</span>
                          )}
                        </span>
                        {instantSpeed === 'standard' && confirmBeforeRun && <span>✓</span>}
                      </button>
                    </div>
                  )}
                </div>
                {runningAgent ? (
                  <button
                    type="button"
                    data-testid="agent-composer-stop-btn"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => abortControllerRef.current?.abort()}
                    aria-label="停止执行"
                  >
                    <IconStopSquare size={12} /> 停止
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`hk-circle-btn submit ${instantPrompt.trim() || referencedDocs.length > 0 ? 'ready' : ''}`}
                    disabled={!instantPrompt.trim() && referencedDocs.length === 0}
                    onClick={() => runInstantAssist()}
                    aria-label="发送"
                  >
                    ↑
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : homeTab === 'craft' ? (
        /* ===========================
           MODE 1: CRAFT COURSES
           =========================== */
        <>
          <h1 className="hk-hero-heading">
            <span>{copy.intro}</span>
            <HkMascot state={crafting ? 'thinking' : 'welcome'} size={48} />
            <span className="hk-brush-blue">{copy.focus}</span>
          </h1>
          <p className="hk-hero-sub">{copy.subtitle}</p>
          {pulse}
          <button className="eh-home-entry" onClick={onOpenBenchmarks}><span>◈</span><span><strong>Harness 评测与压测基准</strong><small>三大教育场景 · 真实符号核验 · 并发工程证据</small></span><span>查看证据 ↗</span></button>

          {!crafting && stopNote && (
            <div
              className="stream-trace"
              style={{ maxWidth: 650, width: '100%', marginBottom: 14, color: 'var(--ink-secondary)', borderLeftColor: 'var(--border-strong)', background: 'var(--bg-subtle)' }}
            >
              {stopNote}
            </div>
          )}

          {errorMsg && (
            <div className="callout-danger" style={{ maxWidth: 650, width: '100%', marginBottom: 14 }}>
              {errorMsg}
            </div>
          )}

          <div
            className="hk-composer-card home-enter"
            style={draggingFile ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-soft)' } : undefined}
            onMouseEnter={() => setComposerActive(true)}
            onMouseLeave={() => setComposerActive(false)}
            onFocus={() => setComposerActive(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setComposerActive(false);
              }
            }}
            onDragOver={(e) => {
              if (!isFileDrag(e)) return;
              e.preventDefault();
              if (!draggingFile) setDraggingFile(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDraggingFile(false);
            }}
            onDrop={handleComposerDrop}
          >
            <div className="hk-composer-input-row">
              <textarea
                ref={craftComposerRef}
                className="hk-composer-textarea"
                rows={3}
                placeholder={draggingFile ? '松开鼠标即可导入讲义文件并附入课程…' : '输入想学或要备课的主题、课程描述，或直接拖入讲义文件…'}
                value={craftPrompt}
                onChange={(e) => setCraftPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab' && !craftPrompt.trim()) {
                    e.preventDefault();
                    setCraftPrompt(currentCraftHint);
                  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submitCraftCourse();
                  }
                }}
                data-testid="craft-composer-textarea"
              />
              {!craftPrompt.trim() && (
                <button
                  type="button"
                  className="hk-tab-hint-btn"
                  onClick={() => setCraftPrompt(currentCraftHint)}
                >
                  <span key={suggestIdx} className="hk-stage-swap">示例：{currentCraftHint}</span>
                  <span className="hk-tab-cap">tab</span>
                </button>
              )}
              {(uploadingFileName || uploadNotice) && (
                <div className="hk-stage-swap" style={{ marginTop: 8, fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>
                  {uploadingFileName ? `正在解析讲义《${uploadingFileName}》…` : uploadNotice}
                </div>
              )}
              {craftSourceIds.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {craftSourceIds.map((sid) => {
                    const doc = docs.find((d) => d.id === sid);
                    return (
                      <span key={sid} className="badge badge-info">
                        已附讲义：{doc?.title || sid}
                        <button
                          type="button"
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', marginLeft: 4, color: 'inherit' }}
                          onClick={() => {
                            clearSuggestion(sid);
                            const next = craftSourceIds.filter((x) => x !== sid);
                            setCraftSourceIds(next);
                            if (next.length === 0 && craftPrompt === autoCraftTemplateRef.current) {
                              autoCraftTemplateRef.current = '';
                              setCraftPrompt('');
                            }
                          }}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {banner}
            <div className="hk-composer-toolbar">
              <div className="hk-composer-tools-left">
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className="hk-circle-btn"
                    aria-label="添加文件或讲义"
                    onClick={() => {
                      setCraftPlusMenu((v) => !v);
                      setCraftModelMenu(false);
                      setCraftTipsOpen(false);
                    }}
                  >
                    +
                  </button>
                  {craftPlusMenu && (
                    <div className="hk-popover-menu" style={{ minWidth: 248 }} data-testid="craft-plus-menu">
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setCraftPlusMenu(false);
                          fileInputRef.current?.click();
                        }}
                      >
                        <span>+ 上传本地讲义文件</span>
                      </button>
                      {docs.length > 0 && (
                        <>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', padding: '6px 8px 4px', borderTop: '1px solid var(--border-hairline)', marginTop: 4 }}>
                            勾选引用已收录讲义（可多选）
                          </div>
                          <div style={{ maxHeight: 196, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {docs.map((d) => {
                              const checked = craftSourceIds.includes(d.id);
                              return (
                                <button
                                  key={d.id}
                                  type="button"
                                  className="hk-popover-row"
                                  aria-pressed={checked}
                                  data-testid={`craft-plus-doc-${d.id}`}
                                  style={checked ? { color: 'var(--accent)', fontWeight: 700, background: 'var(--accent-soft)' } : undefined}
                                  onClick={() => {
                                    if (checked) {
                                      clearSuggestion(d.id);
                                      const next = craftSourceIds.filter((x) => x !== d.id);
                                      setCraftSourceIds(next);
                                      if (next.length === 0 && craftPrompt === autoCraftTemplateRef.current) {
                                        autoCraftTemplateRef.current = '';
                                        setCraftPrompt('');
                                      }
                                    } else {
                                      setCraftSourceIds((arr) => Array.from(new Set([...arr, d.id])));
                                      if (!craftPrompt.trim() || craftPrompt === autoCraftTemplateRef.current) {
                                        const tpl = `按《${d.title}》分章构建系统课程，附带板书路线图与巩固自测`;
                                        autoCraftTemplateRef.current = tpl;
                                        setCraftPrompt(tpl);
                                      }
                                    }
                                  }}
                                >
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {d.title}
                                  </span>
                                  <span style={{ flexShrink: 0, color: checked ? 'var(--accent)' : 'var(--ink-faint)' }}>
                                    {checked ? '✓' : '+'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                      <button
                        type="button"
                        className="hk-popover-row"
                        style={{ color: 'var(--accent)', fontWeight: 600, borderTop: '1px solid var(--border-hairline)', marginTop: 4 }}
                        onClick={() => {
                          setCraftPlusMenu(false);
                          onNavigate('kb');
                        }}
                      >
                        <span>打开个人知识库 ↗</span>
                      </button>
                    </div>
                  )}
                </div>

                <LiquidSegmentedTabs<'self_study' | 'teaching'>
                  ariaLabel="打造课程场景模式切换"
                  size="sm"
                  value={craftMode}
                  onChange={setCraftMode}
                  options={[
                    { value: 'self_study', label: '自学' },
                    { value: 'teaching', label: '课堂教学' },
                  ]}
                />
              </div>

              <div className="hk-composer-tools-right">
                {craftPrompt.length > 50 && !crafting && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 12, padding: '2px 8px' }}
                    onClick={() => {
                      autoCraftTemplateRef.current = '';
                      clearCraftDraft();
                    }}
                    data-testid="craft-clear-btn"
                  >
                    清空
                  </button>
                )}
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className="hk-chip-btn"
                    onClick={() => {
                      setCraftModelMenu((v) => !v);
                      setCraftPlusMenu(false);
                      setCraftTipsOpen(false);
                    }}
                  >
                    <span>{craftDepth === 'deep' ? '精编课程 ▾' : '快速大纲 ▾'}</span>
                  </button>
                  {craftModelMenu && (
                    <div className="hk-popover-menu right" style={{ minWidth: 210 }}>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setCraftDepth('deep');
                          setCraftModelMenu(false);
                        }}
                      >
                        <span>精编课程（含板书与速查）</span>
                        {craftDepth === 'deep' && <span>✓</span>}
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setCraftDepth('fast');
                          setCraftModelMenu(false);
                        }}
                      >
                        <span>快速大纲（3 单元轻量生成）</span>
                        {craftDepth === 'fast' && <span>✓</span>}
                      </button>
                    </div>
                  )}
                </div>

                {crafting ? (
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => craftAbortRef.current?.abort()}
                    aria-label="停止生成课程"
                    data-testid="craft-stop-btn"
                  >
                    <IconStopSquare size={12} /> 停止生成
                  </button>
                ) : (
                  <button
                    type="button"
                    data-glass-host={craftPrompt.trim() ? '' : undefined}
                    className={`hk-circle-btn submit relative isolate ${craftPrompt.trim() ? 'ready' : ''}`}
                    disabled={!craftPrompt.trim() || Boolean(uploadingFileName)}
                    title="开始生成课程 (Ctrl+Enter)"
                    aria-label="开始生成课程"
                    onClick={() => void submitCraftCourse()}
                  >
                    {craftPrompt.trim() && <GlassLayer material="tinted" pull />}
                    <span className="relative z-10">↑</span>
                  </button>
                )}
              </div>
            </div>

            <div className="hk-composer-tray">
              <span>或直接选用已上传的讲义：</span>
              {docs.slice(0, 2).map((d) => {
                const attached = craftSourceIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="hk-tray-link"
                    title={d.title}
                    aria-pressed={attached}
                    style={attached ? { color: 'var(--accent)', fontWeight: 700 } : undefined}
                    onClick={() => {
                      if (attached) {
                        clearSuggestion(d.id);
                        setCraftSourceIds((arr) => arr.filter((x) => x !== d.id));
                        if (craftPrompt === autoCraftTemplateRef.current) {
                          autoCraftTemplateRef.current = '';
                          setCraftPrompt('');
                        }
                      } else {
                        setCraftSourceIds((arr) => Array.from(new Set([...arr, d.id])));
                        if (!craftPrompt.trim() || craftPrompt === autoCraftTemplateRef.current) {
                          const tpl = `按《${d.title}》分章构建系统课程，附带板书路线图与巩固自测`;
                          autoCraftTemplateRef.current = tpl;
                          setCraftPrompt(tpl);
                        }
                      }
                    }}
                  >
                    {attached ? `✓ ${d.title}` : d.title}
                  </button>
                );
              })}
              {docs.length === 0 && (
                <button type="button" className="hk-tray-link" onClick={() => fileInputRef.current?.click()}>
                  上传讲义文件
                </button>
              )}
            </div>
          </div>

          {crafting && (() => {
            const CRAFT_STEPS = [
              '解析主题与讲义脉络',
              '编排单元与精讲板书',
              '提炼速查表与随堂测验',
              '核对公式并写入课程空间',
            ];
            const stageIdxFromMsg = /写入|完成|空间|核对/.test(craftStage)
              ? 3
              : /速查|测验|练习|自测/.test(craftStage)
              ? 2
              : /单元|板书|讲次|大纲/.test(craftStage)
              ? 1
              : 0;
            const activeStepIdx = Math.max(stageIdxFromMsg, Math.min(3, Math.floor(craftElapsedSec / 4)));
            const mins = String(Math.floor(craftElapsedSec / 60)).padStart(2, '0');
            const secs = String(craftElapsedSec % 60).padStart(2, '0');
            return (
              <div
                className="paper-folio hk-stage-swap"
                data-testid="craft-progress-card"
                style={{
                  maxWidth: 650,
                  width: '100%',
                  marginTop: 14,
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="hk-wb-wave" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <strong style={{ fontSize: 13.5, color: 'var(--ink-primary)' }}>正在打造专属课程</strong>
                    <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{craftStage}</span>
                  </div>
                  <span className="mono-num tabular-nums badge badge-info" data-testid="craft-elapsed-timer">
                    {mins}:{secs}
                  </span>
                </div>
                <div style={{ height: 4, borderRadius: 999, background: 'var(--bg-muted)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      background: 'var(--accent)',
                      transformOrigin: 'left center',
                      transform: `scaleX(${Math.min(0.95, 0.18 + activeStepIdx * 0.25)})`,
                      transition: 'transform 360ms var(--ease-out-expo)',
                    }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 6 }}>
                  {CRAFT_STEPS.map((label, idx) => {
                    const done = idx < activeStepIdx;
                    const cur = idx === activeStepIdx;
                    return (
                      <div
                        key={label}
                        style={{
                          fontSize: 11.5,
                          padding: '5px 8px',
                          borderRadius: 8,
                          background: cur ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          border: `1px solid ${cur ? 'var(--accent)' : 'var(--border-hairline)'}`,
                          color: done ? 'var(--success)' : cur ? 'var(--accent)' : 'var(--ink-muted)',
                          fontWeight: cur || done ? 700 : 500,
                        }}
                      >
                        {done ? '✓ ' : cur ? '● ' : '○ '}
                        {label}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div style={{ marginTop: 14, position: 'relative' }} data-hk-popover-root="true">
            <button
              type="button"
              style={{ border: 'none', background: 'transparent', fontSize: 12.5, color: 'var(--ink-muted)', cursor: 'pointer' }}
              onClick={() => {
                setCraftTipsOpen((v) => !v);
                setCraftPlusMenu(false);
                setCraftModelMenu(false);
              }}
            >
              ? 生成课程时可以输入什么主题？
            </button>
            <div className={`hk-accordion-wrap ${craftTipsOpen ? 'open' : ''}`}>
              <div className="hk-accordion-inner">
                <div className="card-compact" style={{ marginTop: 8, maxWidth: 520, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  支持学科专题（如“极值与最值辨析”）、教材章节讲义、备课目标（如“15分钟微格试讲”），也可附加自定义补充说明。
                </div>
              </div>
            </div>
          </div>

          {flows}
          {/* Marketplace 3-card preview below the fold */}
          <div className="home-market home-enter">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700 }}>
                <HkIcon name="market" size={18} />
                <span>课程集市</span>
              </div>
              <button
                type="button"
                className="hk-tray-link"
                style={{ textDecoration: 'none', color: 'var(--accent)' }}
                onClick={() => onNavigate('marketplace')}
              >
                查看全部 ↗
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16 }}>
              {marketPreview.map((item) => {
                const enrolled = courses.find(
                  (c) =>
                    normHomeCourseTitle(c.title) === normHomeCourseTitle(item.title) &&
                    (c.mode || 'self_study') === 'self_study'
                );
                return (
                  <SpotlightCard as="button"
                    key={item.market_id}
                    type="button"
                    className="hk-market-preview-card"
                    onClick={() => {
                      if (enrolled && onOpenCourseSpace) {
                        onOpenCourseSpace(enrolled.id);
                      } else {
                        onOpenMarketplaceCourse(item.market_id);
                      }
                    }}
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 16,
                      overflow: 'hidden',
                      textAlign: 'left',
                      padding: 0,
                      cursor: 'pointer',
                      boxShadow: 'var(--shadow-paper)',
                    }}
                  >
                    <div style={{ height: 138, overflow: 'hidden', background: 'var(--bg-subtle)', position: 'relative' }}>
                      <CourseCoverArt coverImage={item.cover_image} title={item.title} subject={item.subject} />
                      {enrolled && (
                        <span
                          className="badge badge-verified"
                          style={{
                            position: 'absolute',
                            top: 10,
                            right: 10,
                            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                            backdropFilter: 'blur(6px)',
                          }}
                          data-testid={`home-market-enrolled-${item.market_id}`}
                        >
                          ✓ 已加入 · 继续学习
                        </span>
                      )}
                    </div>
                    <div style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>
                        {item.curator} · {item.hours}
                      </div>
                      <div className="serif-heading" style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: 'var(--ink-primary)' }}>
                        <MathText inline text={item.title} />
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 6, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        <MathText inline text={item.description} />
                      </div>
                    </div>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        /* ===========================
           MODE 2: INSTANT ASSIST
           =========================== */
        <>
          <h1 className="hk-hero-heading">
            <HkMascot state="welcome" size={50} />
            <span key={suggestIdx} className="hk-stage-swap">{currentHeadline}</span>
          </h1>
          <p className="hk-hero-sub">{userRole === 'teacher' ? '从学情分析到课堂设计，随时讨论教学难点。' : '上传题目截图或输入问题，逐步找到解题思路。'}</p>
          {pulse}
          <button className="eh-home-entry" onClick={onOpenBenchmarks}><span>◈</span><span><strong>Harness 评测与压测基准</strong><small>三大教育场景 · 真实符号核验 · 并发工程证据</small></span><span>查看证据 ↗</span></button>

          {!runningAgent && stopNote && (
            <div
              className="stream-trace"
              style={{ maxWidth: 650, width: '100%', marginBottom: 14, color: 'var(--ink-secondary)', borderLeftColor: 'var(--border-strong)', background: 'var(--bg-subtle)' }}
            >
              {stopNote}
            </div>
          )}

          {errorMsg && (
            <div className="callout-danger" style={{ maxWidth: 650, width: '100%', marginBottom: 14 }}>
              {errorMsg}
            </div>
          )}

          <div
            className="hk-composer-card home-enter"
            style={draggingFile ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-soft)' } : undefined}
            onMouseEnter={() => setComposerActive(true)}
            onMouseLeave={() => setComposerActive(false)}
            onFocus={() => setComposerActive(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setComposerActive(false);
              }
            }}
            onDragOver={(e) => {
              if (!isFileDrag(e)) return;
              e.preventDefault();
              if (!draggingFile) setDraggingFile(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDraggingFile(false);
            }}
            onDrop={handleComposerDrop}
          >
            <div className="hk-composer-input-row">
              {referencedDocs.length > 0 && (
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}
                  data-testid="instant-ref-docs-strip"
                >
                  {referencedDocs.map((rd) => (
                    <span
                      key={rd.id}
                      className="badge badge-info hk-stage-swap"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px' }}
                      data-testid={`instant-ref-pill-${rd.id}`}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <IconLessonDoc size={13} />
                      <span>《{rd.title}》</span>
                    </span>
                      <button
                        type="button"
                        onClick={() => toggleReferencedDoc(rd)}
                        aria-label={`移除引用《${rd.title}》`}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'inherit',
                          cursor: 'pointer',
                          padding: '0 2px',
                          fontSize: 13,
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <textarea
                ref={instantComposerRef}
                className="hk-composer-textarea"
                rows={3}
                placeholder={draggingFile ? '松开鼠标即可添加参考文档…' : currentInstantHint}
                value={instantPrompt}
                onChange={(e) => setInstantPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Tab' && !instantPrompt.trim()) {
                    e.preventDefault();
                    setInstantPrompt(currentInstantHint);
                  } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    runInstantAssist();
                  }
                }}
              />
              {(uploadingFileName || uploadNotice) && (
                <div className="hk-stage-swap" style={{ marginTop: 8, fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>
                  {uploadingFileName ? `正在解析资料《${uploadingFileName}》…` : uploadNotice}
                </div>
              )}
            </div>

            {banner}
            <div className="hk-composer-toolbar">
              <div className="hk-composer-tools-left">
                {/* + Upload (direct 1-click file picker) */}
                <button
                  type="button"
                  className="hk-circle-btn"
                  aria-label="添加资料"
                  title="添加本地文档"
                  data-testid="instant-upload-btn"
                  onClick={() => {
                    setInstantAddOpen(false);
                    setInstantKbOpen(false);
                    setInstantToolsOpen(false);
                    setInstantSpeedOpen(false);
                    fileInputRef.current?.click();
                  }}
                >
                  +
                </button>

                {/* KB Quick Import */}
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className={`hk-circle-btn ${referencedDocs.length > 0 ? 'active' : ''}`}
                    title="引用个人知识库讲义"
                    aria-label="个人知识库"
                    data-testid="instant-kb-btn"
                    onClick={() => {
                      setInstantKbOpen((v) => !v);
                      setInstantAddOpen(false);
                      setInstantToolsOpen(false);
                      setInstantSpeedOpen(false);
                    }}
                  >
                    <HkIcon name="kb" size={16} />
                  </button>
                  {instantKbOpen && (
                    <div className="hk-popover-menu" style={{ minWidth: 230 }}>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', padding: '4px 8px 6px' }}>引用已收录讲义（可多选）</div>
                      {docs.slice(0, 6).map((d) => {
                        const picked = referencedDocs.some((x) => x.id === d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={picked}
                            className="hk-popover-row"
                            onClick={() => {
                              toggleReferencedDoc(d);
                              window.requestAnimationFrame(() => instantComposerRef.current?.focus());
                            }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</span>
                            {picked && <span style={{ color: 'var(--accent)', fontWeight: 700, flexShrink: 0 }}>✓</span>}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        className="hk-popover-row"
                        style={{ color: 'var(--accent)', fontWeight: 600 }}
                        onClick={() => {
                          setInstantKbOpen(false);
                          onNavigate('kb');
                        }}
                      >
                        <span>管理全部资料 ↗</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Tools Popover */}
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className="hk-chip-btn"
                    onClick={() => {
                      setInstantToolsOpen((v) => !v);
                      setInstantAddOpen(false);
                      setInstantKbOpen(false);
                      setInstantSpeedOpen(false);
                    }}
                  >
                    <span>工具 ▾</span>
                  </button>
                  {instantToolsOpen && (
                    <div className="hk-popover-menu" style={{ minWidth: 190 }}>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantToolsOpen(false);
                          onNavigate('whiteboard');
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <HkIcon name="whiteboard" size={16} />
                          白板课堂
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantToolsOpen(false);
                          onNavigate('cheatsheet');
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <HkIcon name="cheatsheet" size={16} />
                          速查表
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantToolsOpen(false);
                          onNavigate('calendar');
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <HkIcon name="calendar" size={16} />
                          学习规划
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantToolsOpen(false);
                          onNavigate('tool_exam');
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <HkIcon name="quiz" size={16} />
                          题库组卷与测评
                        </span>
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantToolsOpen(false);
                          onNavigate('tool_ppt');
                        }}
                      >
                        <span>制作演示课件</span>
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onClick={() => {
                          setInstantToolsOpen(false);
                          onNavigate('tool_lesson');
                        }}
                      >
                        <span>编写教学教案</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="hk-composer-tools-right">
                {instantPrompt.length > 50 && !runningAgent && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 12, padding: '2px 8px' }}
                    onClick={() => clearInstantDraft()}
                    data-testid="instant-clear-btn"
                  >
                    清空
                  </button>
                )}
                {/* Speed Selector with Dark Hover Tooltip */}
                <div style={{ position: 'relative' }} data-hk-popover-root="true">
                  <button
                    type="button"
                    className="hk-chip-btn"
                    data-testid="instant-speed-btn"
                    onClick={() => {
                      setInstantSpeedOpen((v) => !v);
                      setInstantToolsOpen(false);
                      setInstantAddOpen(false);
                      setInstantKbOpen(false);
                    }}
                  >
                    <span>
                      {instantSpeed === 'standard'
                        ? confirmBeforeRun
                          ? '标准 · 先确认 ▾'
                          : '标准 ▾'
                        : '快速 ▾'}
                    </span>
                  </button>
                  {instantSpeedOpen && (
                    <div className="hk-popover-menu right" style={{ minWidth: 196 }}>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onMouseEnter={() => setHoveredSpeed('standard')}
                        onMouseLeave={() => setHoveredSpeed(null)}
                        onClick={() => {
                          setInstantSpeed('standard');
                          setInstantSpeedOpen(false);
                        }}
                      >
                        <span>标准</span>
                        {instantSpeed === 'standard' && <span>✓</span>}
                      </button>
                      <button
                        type="button"
                        className="hk-popover-row"
                        onMouseEnter={() => setHoveredSpeed('fast')}
                        onMouseLeave={() => setHoveredSpeed(null)}
                        onClick={() => {
                          setInstantSpeed('fast');
                          setInstantSpeedOpen(false);
                        }}
                      >
                        <span>快速</span>
                        {instantSpeed === 'fast' && <span>✓</span>}
                      </button>
                      <div style={{ height: 1, background: 'var(--border-hairline)', margin: '4px 6px' }} />
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={instantSpeed === 'standard' && confirmBeforeRun}
                        disabled={instantSpeed === 'fast'}
                        className="hk-popover-row"
                        style={instantSpeed === 'fast' ? { opacity: 0.52, cursor: 'not-allowed' } : undefined}
                        onClick={() => setConfirmBeforeRun((v) => !v)}
                        data-testid="toggle-confirm-before-run"
                      >
                        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                          <span>先确认步骤再执行</span>
                          {instantSpeed === 'fast' && (
                            <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>快速模式直接作答</span>
                          )}
                        </span>
                        {instantSpeed === 'standard' && confirmBeforeRun && <span>✓</span>}
                      </button>
                      {hoveredSpeed && (
                        <div className="hk-dark-tooltip">
                          {hoveredSpeed === 'standard'
                            ? '回答更完整，适合需要同时产出多份资料或详细步骤检验的任务。'
                            : '轻量直接回答，适合快速概念确认或单项改写。'}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {runningAgent ? (
                  <button
                    type="button"
                    data-testid="agent-composer-stop-btn"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => abortControllerRef.current?.abort()}
                    aria-label="停止执行"
                  >
                    <IconStopSquare size={12} /> 停止
                  </button>
                ) : (
                  <button
                    type="button"
                    data-glass-host={instantPrompt.trim() || referencedDocs.length > 0 ? '' : undefined}
                    className={`hk-circle-btn submit relative isolate ${instantPrompt.trim() || referencedDocs.length > 0 ? 'ready' : ''}`}
                    disabled={!instantPrompt.trim() && referencedDocs.length === 0}
                    aria-label="发送需求"
                    onClick={() => runInstantAssist()}
                  >
                    {(instantPrompt.trim() || referencedDocs.length > 0) && <GlassLayer material="tinted" pull />}
                    <span className="relative z-10">↑</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 5 Capability Chips */}
          <div className="hk-cap-chips-grid">
            <button
              type="button"
              className="hk-cap-chip"
              onClick={() =>
                setInstantPrompt('请用直观几何或生活类比讲解《f(x)=x³ 在 x=0 导数为零为何仍单调递增》')
              }
            >
              <HkIcon name="concept" size={16} />
              <span>概念讲解</span>
              <span className="hk-badge-upgraded">已升级</span>
            </button>

            <button
              type="button"
              className="hk-cap-chip"
              onClick={() => onOpenCustomCheatsheet(instantPrompt.trim() || '函数单调性与导数')}
            >
              <HkIcon name="cheatsheet" size={16} />
              <span>学习资料生成</span>
            </button>

            <button
              type="button"
              className="hk-cap-chip"
              onClick={() =>
                setInstantPrompt('请查阅讲义并围绕《导数单调性》生成思维导图、微格教案与 5 道巩固卷')
              }
            >
              <HkIcon name="kb" size={16} />
              <span>长讲义消化</span>
            </button>

            <button
              type="button"
              className="hk-cap-chip"
              onClick={() => onNavigate('tool_tutor')}
            >
              <HkIcon name="solve" size={16} />
              <span>问题求解</span>
            </button>

            <button
              type="button"
              className={`hk-cap-chip ${visualSandboxOpen ? 'active' : ''}`}
              aria-expanded={visualSandboxOpen}
              style={visualSandboxOpen ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined}
              onClick={() => setVisualSandboxOpen((v) => !v)}
            >
              <HkIcon name="visual" size={16} />
              <span>图形可视化</span>
              <span className="hk-badge-new">直观</span>
            </button>
          </div>

          <div className={`hk-accordion-wrap ${visualSandboxOpen ? 'open' : ''}`} style={{ width: '100%', maxWidth: 820 }}>
            <div className="hk-accordion-inner">
              {visualSandboxOpen && (
                <div style={{ marginTop: 18 }}>
                  <Suspense
                    fallback={
                      <div className="paper-folio" style={{ padding: 20, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                        正在载入函数画板…
                      </div>
                    }
                  >
                    <FunctionPlotCard
                      initialExpr="x^3 - 3*x^2 + 2"
                      activePreset={activeSandboxPreset}
                      activePresetNonce={sandboxPresetNonce}
                      onArtifactsChanged={onArtifactsChanged}
                      onOpenInsertedTarget={(target, targetId, targetTitle, slideNumber) =>
                        onOpenLinkedItem({
                          kind: target,
                          id: targetId || '',
                          title: targetTitle || '',
                          subtitle: target === 'lesson' ? '教学设计' : '演示课件',
                          slide_number: slideNumber,
                        })
                      }
                    />
                  </Suspense>
                </div>
              )}
            </div>
          </div>

          {flows}
          {/* Worth Learning Today + Swap Batch */}
          <div className="hk-feed-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div
                role="tablist"
                aria-label="学习推荐与待复习切换"
                style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  e.preventDefault();
                  const next = feedMode === 'today' ? 'weak' : 'today';
                  setFeedMode(next);
                  const container = e.currentTarget;
                  window.requestAnimationFrame(() => {
                    container.querySelector<HTMLButtonElement>(`[data-feed-mode="${next}"]`)?.focus();
                  });
                }}
              >
                <button
                  type="button"
                  role="tab"
                  data-feed-mode="today"
                  aria-selected={feedMode === 'today'}
                  tabIndex={feedMode === 'today' ? 0 : -1}
                  className={`hk-chip-btn ${feedMode === 'today' ? 'active' : ''}`}
                  style={{ height: 30, fontSize: 12.5 }}
                  onClick={() => setFeedMode('today')}
                >
                  <span>今日值得学</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  data-feed-mode="weak"
                  aria-selected={feedMode === 'weak'}
                  tabIndex={feedMode === 'weak' ? 0 : -1}
                  className={`hk-chip-btn ${feedMode === 'weak' ? 'active' : ''}`}
                  style={{ height: 30, fontSize: 12.5 }}
                  onClick={() => setFeedMode('weak')}
                >
                  <span>待复习焦点 ({weakTopics.length})</span>
                </button>
              </div>
              {feedMode === 'today' && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setTopicOffset((o) => o + 5);
                    setSwapSpinNonce((n) => n + 1);
                  }}
                >
                  <span key={swapSpinNonce} className={swapSpinNonce > 0 ? 'hk-spin-once' : ''}>↻</span> 换一批
                </button>
              )}
            </div>

            <div key={`${feedMode}-${topicOffset}`} className="hk-stage-swap">
              {feedMode === 'today' ? (
                <div>
                  {feedTopics.map((tp) => (
                    <button
                      key={tp.id}
                      type="button"
                      className="hk-feed-row"
                      onClick={() =>
                        runInstantAssist(
                          `请围绕《${tp.title.split('：')[0]}》（${tp.subject}）用直观模型讲解核心要点，并绘制思维导图。`
                        )
                      }
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ color: 'var(--ink-faint)' }}>↗</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tp.title}
                        </span>
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--ink-faint)', flexShrink: 0 }}>{tp.subject}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  {weakTopics.length === 0 ? (
                    <div style={{ padding: '18px 8px', color: 'var(--ink-muted)', fontSize: 13 }}>暂无待复习薄弱点，去测验或白板课堂练习后将自动汇总。</div>
                  ) : (
                    weakTopics.map((wk) => (
                      <button
                        key={wk.id}
                        type="button"
                        className="hk-feed-row"
                        onClick={() => runInstantAssist(`针对我的薄弱点「${wk.topic_tag}」出一套 4 题靶向巩固测验并附上解析要点。`)}
                      >
                        <span>↗ {wk.topic_tag}（掌握度 {Math.round(wk.mastery_score)}%）</span>
                        <span className="badge badge-warn">点击强化</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      </div>
    </div>
  );
};
