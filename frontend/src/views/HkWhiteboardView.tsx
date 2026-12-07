import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson, handleSafeDownload, isStaticDemoMode, postEventStream, resolveApiUrl } from '../services/api';
import {
  AgentLinkedItem,
  AgentToolTrace,
  BoardBlock,
  CourseLecture,
  CourseRecord,
  MindMapRecord,
  OmniEduTaskId,
  SandboxPresetConfig,
} from '../types';
import { MathText } from '../components/MathText';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { HkIcon, HkMascot } from '../components/HkAssets';
import { buildBlockNarration, extractPlottableFromBlock, latexToSpokenZh } from '../utils/speechMath';
import { extractPastedImageFiles, fileToCompressedDataUrl } from '../utils/imageDraft';
import { cleanUserFacingText, isAbortError, smoothScrollBehavior, useAnimatedPresence, useAutoDismiss } from '../utils/motion';
import type { BoardEditorPayload } from '../components/WhiteboardBlockEditorModal';

const FunctionPlotCard = lazy(() =>
  import('../components/FunctionPlotCard').then((m) => ({ default: m.FunctionPlotCard }))
);
const MindMapDrawioWorkbench = lazy(() =>
  import('../components/MindMapDrawioWorkbench').then((m) => ({ default: m.MindMapDrawioWorkbench }))
);
const WhiteboardQuizPane = lazy(() =>
  import('../components/WhiteboardQuizPane').then((m) => ({ default: m.WhiteboardQuizPane }))
);
const WhiteboardBlockEditorModal = lazy(() =>
  import('../components/WhiteboardBlockEditorModal').then((m) => ({ default: m.WhiteboardBlockEditorModal }))
);

interface HkWhiteboardViewProps {
  course: CourseRecord;
  lectureId: string;
  onExit: () => void;
  onCourseUpdated: (c: CourseRecord) => void;
  onOpenCheatsheet: () => void;
  onSelectLecture: (lid: string) => void;
  onOpenLinkedItem?: (item: AgentLinkedItem, mode?: 'take' | 'view') => void;
  onOpenErrorBook?: () => void;
  onArtifactsChanged?: () => void;
}

function getWbLinkedActionLabel(kind: AgentLinkedItem['kind']): string {
  switch (kind) {
    case 'exam':
      return '在线作答';
    case 'ppt':
      return '打开课件';
    case 'lesson':
      return '打开教案';
    case 'plan':
      return '查看学习日历';
    case 'cheatsheet':
      return '打开速查表';
    case 'course':
      return '进入课程';
    case 'mindmap':
      return '打开导图';
    default:
      return '打开查看';
  }
}

const VOICE_OPTIONS = [
  { id: 'zh_female_clear', name: '清晰女声 · 课堂领读', desc: '节奏平稳，适合板书梳理' },
  { id: 'zh_male_steady', name: '沉稳男声 · 推导精讲', desc: '逻辑感强，适合公式推导' },
  { id: 'zh_female_warm', name: '温和讲师 · 启发追问', desc: '适合反例讨论与问答' },
  { id: 'zh_male_fast', name: '精炼男声 · 考前串讲', desc: '语速紧凑，适合快速复习' },
];

const BLOCK_TYPE_BADGES: Record<string, { label: string; cls: string }> = {
  concept: { label: '核心概念', cls: 'hk-wb-type-concept' },
  derivation: { label: '推导步骤', cls: 'hk-wb-type-derivation' },
  example: { label: '典例演算', cls: 'hk-wb-type-example' },
  trap: { label: '易错反例', cls: 'hk-wb-type-trap' },
  summary: { label: '课堂小结', cls: 'hk-wb-type-summary' },
};

const STROKES_STORAGE_KEY = 'eduforge_wb_strokes_v50';
const GROUP_Z6_PRESET: SandboxPresetConfig = { preset_id: 'cyclic_group', dimension: '2d' };
const RIEMANN_PRESET: SandboxPresetConfig = { preset_id: 'complex_surface', dimension: '3d' };

interface SavedStroke {
  id: string;
  color: string;
  width: number;
  opacity: number;
  d: string;
}

function loadSavedStrokes(): Record<string, SavedStroke[]> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STROKES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SavedStroke[]>) : {};
  } catch {
    return {};
  }
}

interface LectureStep {
  stepIndex: number;
  pageIndex: number;
  blockIndex: number;
  pageTitle: string;
  block: BoardBlock;
}

export const HkWhiteboardView: React.FC<HkWhiteboardViewProps> = ({
  course,
  lectureId,
  onExit,
  onCourseUpdated,
  onOpenCheatsheet,
  onSelectLecture,
  onOpenLinkedItem,
  onOpenErrorBook,
  onArtifactsChanged,
}) => {
  const flatLectures = useMemo(() => course.units.flatMap((u) => u.lectures), [course.units]);
  const foundLecture: CourseLecture | undefined =
    flatLectures.find((l) => l.id === lectureId) || flatLectures[0];
  const currentLectureIdx = foundLecture ? flatLectures.findIndex((l) => l.id === foundLecture.id) : -1;
  const prevLectureInCourse =
    currentLectureIdx > 0 ? flatLectures[currentLectureIdx - 1] : null;
  const nextLectureInCourse =
    currentLectureIdx >= 0 && currentLectureIdx + 1 < flatLectures.length
      ? flatLectures[currentLectureIdx + 1]
      : null;

  const [boardMode, setBoardMode] = useState<'board' | 'split' | 'visual' | 'mindmap' | 'quiz'>('board');
  const [splitRatio, setSplitRatio] = useState<'board_wide' | 'balanced' | 'plot_wide'>('balanced');
  const [classroomRole, setClassroomRole] = useState<'self_study' | 'teaching'>(() =>
    course.mode === 'teaching' ? 'teaching' : 'self_study'
  );
  const [drawerTab, setDrawerTab] = useState<'chat' | 'outline'>('chat');
  const [zoomPct, setZoomPct] = useState(100);
  const [pageIdx, setPageIdx] = useState(0);
  const [drawerWidth, setDrawerWidth] = useState(375);
  const [focusMode, setFocusMode] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [handwritingFont, setHandwritingFont] = useState(true);
  const [showDots, setShowDots] = useState(true);
  const [speechRate, setSpeechRate] = useState(1.1);
  const [voiceId, setVoiceId] = useState(VOICE_OPTIONS[0].id);

  // Interactive Lecture Player State
  const [lecturePlaying, setLecturePlaying] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [stepByStepReveal, setStepByStepReveal] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [autoReadReply, setAutoReadReply] = useState(false);
  const [lectureCompletedBar, setLectureCompletedBar] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Visual / Plot bridge state
  const [visualExprOverride, setVisualExprOverride] = useState(() => {
    const firstPg = (foundLecture?.board_pages || []).find((pg) => (pg.blocks || []).length > 0);
    const firstBlk = firstPg?.blocks?.[0];
    return (firstBlk ? extractPlottableFromBlock(firstBlk) : '') || '';
  });

  // Modals & Highlights
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsHovered, setSettingsHovered] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const { mounted: settingsMounted, phase: settingsPhase } = useAnimatedPresence(settingsOpen);
  const { mounted: exitMounted, phase: exitPhase } = useAnimatedPresence(exitConfirmOpen);
  const { mounted: mobileBackdropMounted, phase: mobileBackdropPhase } = useAnimatedPresence(
    mobileDrawerOpen && !focusMode,
    220,
    false
  );
  const [pulsedBlockId, setPulsedBlockId] = useState<string>('');
  const [focusedBlockId, setFocusedBlockId] = useState<string>('');
  const [pendingAnchorReq, setPendingAnchorReq] = useState<{ id: string; nonce: number } | null>(null);
  const [boardEditorState, setBoardEditorState] = useState<{
    open: boolean;
    mode: 'add_block' | 'edit_block' | 'add_page';
    initialBlock?: BoardBlock | null;
  }>({ open: false, mode: 'add_block', initialBlock: null });
  const [mutatingBoard, setMutatingBoard] = useState(false);
  const [boardMutationError, setBoardMutationError] = useState('');
  useAutoDismiss(boardMutationError, () => setBoardMutationError(''), 4500);
  const [togglingMastery, setTogglingMastery] = useState(false);
  const [masteryNotice, setMasteryNotice] = useState('');
  const [masteryNoticeSeq, setMasteryNoticeSeq] = useState(0);
  useAutoDismiss(masteryNotice, () => setMasteryNotice(''), 2800, masteryNoticeSeq);

  // Annotations, Eraser & Laser Pointer
  const [annotateMode, setAnnotateMode] = useState<'off' | 'draw' | 'erase' | 'laser'>('off');
  const [penColor, setPenColor] = useState<'#facc15' | '#ef4444' | '#2563eb'>('#facc15');
  const [strokesByPage, setStrokesByPage] = useState<Record<string, SavedStroke[]>>(() => loadSavedStrokes());
  const [strokeHistoryByPage, setStrokeHistoryByPage] = useState<Record<string, SavedStroke[][]>>({});
  const [strokeFutureByPage, setStrokeFutureByPage] = useState<Record<string, SavedStroke[][]>>({});
  const [lastClearedPageKey, setLastClearedPageKey] = useState<string>('');
  const strokesRef = useRef(strokesByPage);
  strokesRef.current = strokesByPage;
  const historyRef = useRef(strokeHistoryByPage);
  historyRef.current = strokeHistoryByPage;
  const futureRef = useRef(strokeFutureByPage);
  futureRef.current = strokeFutureByPage;
  const erasingDragSnapshotRef = useRef<SavedStroke[] | null>(null);

  const pushStrokeSnapshot = useCallback((key: string, prevSnapshot: SavedStroke[]) => {
    const nextHist = [...(historyRef.current[key] || []).slice(-19), prevSnapshot];
    historyRef.current = { ...historyRef.current, [key]: nextHist };
    futureRef.current = { ...futureRef.current, [key]: [] };
    setStrokeHistoryByPage(historyRef.current);
    setStrokeFutureByPage(futureRef.current);
  }, []);

  const handleUndoStroke = useCallback((key: string) => {
    const hList = historyRef.current[key] || [];
    if (!hList.length) return;
    const prevSnapshot = hList[hList.length - 1];
    const nextHist = hList.slice(0, -1);
    const curList = strokesRef.current[key] || [];
    const nextFut = [...(futureRef.current[key] || []), curList];
    historyRef.current = { ...historyRef.current, [key]: nextHist };
    futureRef.current = { ...futureRef.current, [key]: nextFut };
    strokesRef.current = { ...strokesRef.current, [key]: prevSnapshot };
    setStrokeHistoryByPage(historyRef.current);
    setStrokeFutureByPage(futureRef.current);
    setStrokesByPage(strokesRef.current);
    setLastClearedPageKey((cur) => (cur === key ? '' : cur));
  }, []);

  const handleRedoStroke = useCallback((key: string) => {
    const fList = futureRef.current[key] || [];
    if (!fList.length) return;
    const restoredSnapshot = fList[fList.length - 1];
    const nextFut = fList.slice(0, -1);
    const curList = strokesRef.current[key] || [];
    const nextHist = [...(historyRef.current[key] || []).slice(-19), curList];
    futureRef.current = { ...futureRef.current, [key]: nextFut };
    historyRef.current = { ...historyRef.current, [key]: nextHist };
    strokesRef.current = { ...strokesRef.current, [key]: restoredSnapshot };
    setStrokeFutureByPage(futureRef.current);
    setStrokeHistoryByPage(historyRef.current);
    setStrokesByPage(strokesRef.current);
    setLastClearedPageKey((cur) => (cur === key ? '' : cur));
  }, []);
  const [activeStroke, setActiveStroke] = useState<{
    id: string;
    color: string;
    width: number;
    opacity: number;
    pts: [number, number][];
  } | null>(null);
  const [laserTrail, setLaserTrail] = useState<{ x: number; y: number; ts: number }[]>([]);

  // Chat & Streaming State
  const wbDraftStorageKey = `eduforge_wb_chat_${course.id}_${foundLecture?.id || lectureId}`;
  const [chatInput, setChatInput] = useState(() => {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage?.getItem(wbDraftStorageKey) || '' : '';
    } catch {
      return '';
    }
  });
  const [wbImages, setWbImages] = useState<string[]>([]);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [isChatImgDrag, setIsChatImgDrag] = useState(false);
  const wbImgInputRef = useRef<HTMLInputElement | null>(null);
  const [sending, setSending] = useState(false);
  const [wbStopNote, setWbStopNote] = useState('');
  useAutoDismiss(wbStopNote, () => setWbStopNote(''), 3400);
  const [optimisticUserMsg, setOptimisticUserMsg] = useState('');
  const [streamingStage, setStreamingStage] = useState('');
  const [streamingReply, setStreamingReply] = useState('');
  const [linkedMap, setLinkedMap] = useState<MindMapRecord | null>(null);
  const [listeningMic, setListeningMic] = useState(false);
  const [wbAgentMode, setWbAgentMode] = useState(false);
  const [wbOmniTask, setWbOmniTask] = useState<OmniEduTaskId>('standard');
  const [liveWbTraces, setLiveWbTraces] = useState<AgentToolTrace[]>([]);
  const wbAbortRef = useRef<AbortController | null>(null);
  const [confirmDeleteBlockId, setConfirmDeleteBlockId] = useState<string | null>(null);
  const [confirmClearStrokes, setConfirmClearStrokes] = useState(false);
  useAutoDismiss(confirmDeleteBlockId, () => setConfirmDeleteBlockId(null), 4000);
  useAutoDismiss(confirmClearStrokes, () => setConfirmClearStrokes(false), 4000);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const liveResizeWidthRef = useRef<number>(drawerWidth);
  const dragResizingRef = useRef(false);
  const blockRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const ttsFetchTimerRef = useRef<number | null>(null);
  const playTokenRef = useRef(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const seededLectureIdRef = useRef<string>('');
  const pendingAutoSpeechRef = useRef<string>('');
  const activeSpeechSpecRef = useRef<{
    text: string;
    onDone?: () => void;
    keepLecturePlaying?: boolean;
  } | null>(null);
  const prevVoiceIdRef = useRef<string>(voiceId);
  const prevSpeechRateRef = useRef<number>(speechRate);

  const pages = foundLecture?.board_pages || [];
  const safePageIdx = Math.min(pageIdx, Math.max(0, pages.length - 1));
  const currentPage = pages[safePageIdx];

  const lectureSteps: LectureStep[] = useMemo(() => {
    const out: LectureStep[] = [];
    let idx = 0;
    (foundLecture?.board_pages || []).forEach((pg, pi) => {
      (pg.blocks || []).forEach((blk, bi) => {
        out.push({
          stepIndex: idx++,
          pageIndex: pi,
          blockIndex: bi,
          pageTitle: pg.roadmap_title || `第 ${pi + 1} 页`,
          block: blk,
        });
      });
    });
    return out;
  }, [foundLecture?.board_pages]);

  const initialStepPlotExpr = useMemo(() => {
    const firstBlk = lectureSteps[0]?.block;
    return (firstBlk ? extractPlottableFromBlock(firstBlk) : '') || '';
  }, [lectureSteps]);

  const safeActiveStepIdx = Math.min(activeStepIdx, Math.max(0, lectureSteps.length - 1));
  const currentStep = lectureSteps[safeActiveStepIdx];

  const clearTimersAndAudio = useCallback(() => {
    playTokenRef.current += 1;
    activeSpeechSpecRef.current = null;
    if (ttsFetchTimerRef.current !== null) {
      window.clearTimeout(ttsFetchTimerRef.current);
      ttsFetchTimerRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    clearTimersAndAudio();
    setSpeaking(false);
    setLecturePlaying(false);
  }, [clearTimersAndAudio]);

  // Persist whiteboard strokes whenever updated
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STROKES_STORAGE_KEY, JSON.stringify(strokesByPage));
      }
    } catch {
      /* ignore quota limits */
    }
  }, [strokesByPage]);

  // Prune old laser trail points cleanly while in laser mode, and clear transient strokes on mode/page exit
  useEffect(() => {
    if (annotateMode !== 'laser') {
      if (laserTrail.length > 0) setLaserTrail([]);
      return;
    }
    if (laserTrail.length === 0) return;
    const t = window.setTimeout(() => {
      const cutoff = Date.now() - 650;
      setLaserTrail((prev) => prev.filter((pt) => pt.ts >= cutoff));
    }, 90);
    return () => window.clearTimeout(t);
  }, [annotateMode, laserTrail]);

  useEffect(() => {
    if (annotateMode !== 'draw') {
      setActiveStroke(null);
    }
    if (annotateMode !== 'erase') {
      erasingDragSnapshotRef.current = null;
    }
  }, [annotateMode, safePageIdx]);

  // Class timer ticks while lecture is actively playing
  useEffect(() => {
    if (!speaking) setSpeakingMsgId(null);
  }, [speaking]);

  useEffect(() => {
    if (!lecturePlaying) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lecturePlaying]);

  // Reset per-lecture ephemeral state on lecture switch
  useEffect(() => {
    setPageIdx(0);
    setBoardMode('board');
    setAnnotateMode('off');
    setActiveStroke(null);
    setLaserTrail([]);
    erasingDragSnapshotRef.current = null;
    setConfirmDeleteBlockId(null);
    setConfirmClearStrokes(false);
    setLightboxSrc(null);
    setActiveStepIdx(0);
    setElapsedSec(0);
    setLectureCompletedBar(false);
    setFocusedBlockId('');
    setPendingAnchorReq(null);
    setBoardMutationError('');
    setWbStopNote('');
    const prevCtrl = wbAbortRef.current;
    wbAbortRef.current = null;
    prevCtrl?.abort();
    setSending(false);
    setLiveWbTraces([]);
    isChatNearBottomRef.current = true;
    setShowWbJumpBottom(false);
    try {
      const savedDraft = typeof window !== 'undefined' ? window.sessionStorage?.getItem(wbDraftStorageKey) || '' : '';
      setChatInput(savedDraft);
    } catch {
      setChatInput('');
    }
    pendingAutoSpeechRef.current = '';
    const firstPg = (foundLecture?.board_pages || []).find((pg) => (pg.blocks || []).length > 0);
    const firstBlk = firstPg?.blocks?.[0];
    setVisualExprOverride((firstBlk ? extractPlottableFromBlock(firstBlk) : '') || '');
    seededLectureIdRef.current = foundLecture?.id || lectureId;
    stopAudioPlayback();
    canvasScrollRef.current?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lectureId, stopAudioPlayback]);

  useEffect(() => {
    const el = wbChatInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (chatInput) {
      el.style.height = `${Math.min(92, el.scrollHeight)}px`;
    }
  }, [chatInput, drawerTab, mobileDrawerOpen, focusMode]);

  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return;
      if (chatInput.trim()) {
        window.sessionStorage.setItem(wbDraftStorageKey, chatInput);
      } else {
        window.sessionStorage.removeItem(wbDraftStorageKey);
      }
    } catch {
      /* ignore */
    }
  }, [chatInput, wbDraftStorageKey]);

  useEffect(() => {
    const clearDrag = () => setIsChatImgDrag(false);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
    };
  }, []);

  useEffect(() => {
    canvasScrollRef.current?.scrollTo({ top: 0 });
  }, [safePageIdx, boardMode]);

  // Seed visualExprOverride if active lecture resolves asynchronously or via fallback
  useEffect(() => {
    const lid = foundLecture?.id || lectureId;
    if (seededLectureIdRef.current === lid) return;
    seededLectureIdRef.current = lid;
    const firstBlk = lectureSteps[0]?.block;
    setVisualExprOverride((firstBlk ? extractPlottableFromBlock(firstBlk) : '') || '');
  }, [foundLecture?.id, lectureId, lectureSteps]);

  useEffect(
    () => () => {
      const prevCtrl = wbAbortRef.current;
      wbAbortRef.current = null;
      prevCtrl?.abort();
      stopAudioPlayback();
    },
    [stopAudioPlayback]
  );

  const wbChatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const isChatNearBottomRef = useRef(true);
  const [showWbJumpBottom, setShowWbJumpBottom] = useState(false);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    if (isChatNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowWbJumpBottom(false);
    } else if (sending || (foundLecture?.messages?.length || 0) > 0) {
      setShowWbJumpBottom(true);
    }
  }, [foundLecture?.messages?.length, sending, liveWbTraces.length, streamingStage]);

  useEffect(() => {
    if (boardMode === 'mindmap' && course.linked_ids?.mindmap_id && !linkedMap) {
      apiJson<{ mindmaps: MindMapRecord[] }>('/api/mindmap/list')
        .then((res) => {
          const hit = res.mindmaps.find((m) => m.id === course.linked_ids.mindmap_id) || res.mindmaps[0];
          if (hit) setLinkedMap(hit);
        })
        .catch(() => {});
    }
  }, [boardMode, course.linked_ids, linkedMap]);

  useEffect(() => {
    liveResizeWidthRef.current = drawerWidth;
  }, [drawerWidth]);

  useEffect(() => {
    let rafId = 0;
    const onMove = (e: PointerEvent) => {
      if (!dragResizingRef.current) return;
      const newW = Math.min(540, Math.max(290, window.innerWidth - e.clientX - 18));
      liveResizeWidthRef.current = newW;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        shellRef.current?.style.setProperty('--wb-drawer-w', `${newW}px`);
      });
    };
    const onUp = () => {
      if (!dragResizingRef.current) return;
      dragResizingRef.current = false;
      delete document.body.dataset.resizing;
      if (rafId) window.cancelAnimationFrame(rafId);
      setDrawerWidth(liveResizeWidthRef.current);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
      if (rafId) window.cancelAnimationFrame(rafId);
      delete document.body.dataset.resizing;
    };
  }, []);

  const handleAnchorJump = useCallback(
    (blockId?: string) => {
      if (!blockId) return;
      stopAudioPlayback();
      setMobileDrawerOpen(false);
      setLectureCompletedBar(false);
      setBoardMode((prev) => (prev === 'split' ? 'split' : 'board'));
      const pIndex = pages.findIndex((p) => (p.blocks || []).some((b) => b.id === blockId));
      if (pIndex !== -1 && pIndex !== safePageIdx) {
        setPageIdx(pIndex);
      }
      const stIdx = lectureSteps.findIndex((st) => st.block.id === blockId);
      if (stIdx >= 0) {
        setActiveStepIdx(stIdx);
        const expr = extractPlottableFromBlock(lectureSteps[stIdx].block);
        if (expr) setVisualExprOverride(expr);
      }
      window.setTimeout(() => {
        const el = blockRefs.current[blockId];
        if (el) {
          el.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
        }
        setPulsedBlockId(blockId);
        window.setTimeout(() => setPulsedBlockId(''), 1600);
      }, 65);
    },
    [stopAudioPlayback, pages, safePageIdx, lectureSteps]
  );

  const speakPlainText = useCallback(
    (
      rawText: string,
      options?: {
        cacheKey?: string;
        onDone?: () => void;
        rateOverride?: number;
        keepLecturePlaying?: boolean;
      }
    ) => {
      clearTimersAndAudio();
      activeSpeechSpecRef.current = {
        text: rawText,
        onDone: options?.onDone,
        keepLecturePlaying: options?.keepLecturePlaying,
      };
      if (!options?.keepLecturePlaying) {
        setLecturePlaying(false);
      }
      const myToken = playTokenRef.current;
      const spoken = latexToSpokenZh(rawText);
      if (!spoken) {
        setSpeaking(false);
        options?.onDone?.();
        return;
      }

      const rate = options?.rateOverride ?? speechRate;
      const safeFallbackMs = Math.min(11000, Math.max(3200, Math.round((spoken.length * 105) / rate)));
      setSpeaking(true);

      let audioConfirmedStarted = false;

      const scheduleTimer = (ms: number) => {
        if (safetyTimerRef.current !== null) window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = window.setTimeout(() => {
          if (playTokenRef.current !== myToken) return;
          setSpeaking(false);
          options?.onDone?.();
        }, ms);
      };

      const finishNow = () => {
        if (playTokenRef.current !== myToken) return;
        activeSpeechSpecRef.current = null;
        if (safetyTimerRef.current !== null) {
          window.clearTimeout(safetyTimerRef.current);
          safetyTimerRef.current = null;
        }
        setSpeaking(false);
        options?.onDone?.();
      };

      const runBrowserSpeech = () => {
        if (playTokenRef.current !== myToken) return;
        // Start safety fallback immediately in case headless browser has zero voices / never fires onend
        scheduleTimer(safeFallbackMs);
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          return;
        }
        try {
          const utter = new SpeechSynthesisUtterance(spoken);
          utter.lang = 'zh-CN';
          utter.rate = rate;
          utter.onstart = () => {
            if (playTokenRef.current !== myToken) return;
            audioConfirmedStarted = true;
            // Extend upper ceiling slightly when real TTS starts
            scheduleTimer(Math.min(35000, Math.max(safeFallbackMs + 2500, Math.round((spoken.length * 170) / rate))));
          };
          utter.onend = () => {
            if (audioConfirmedStarted) finishNow();
          };
          utter.onerror = () => {
            /* keep safety timer pace */
          };
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(utter);
        } catch {
          /* keep safety timer */
        }
      };

      if (isStaticDemoMode() || !foundLecture) {
        runBrowserSpeech();
        return;
      }

      // Abort /tts fetch after 10000ms and fall back to browser speech instead of prematurely firing onDone
      let timedOut = false;
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      ttsFetchTimerRef.current = window.setTimeout(() => {
        if (playTokenRef.current !== myToken) return;
        timedOut = true;
        controller.abort();
      }, 10000);

      const clearFetchTimeout = () => {
        if (ttsFetchTimerRef.current !== null) {
          window.clearTimeout(ttsFetchTimerRef.current);
          ttsFetchTimerRef.current = null;
        }
      };

      fetch(resolveApiUrl(`/api/courses/${course.id}/lectures/${foundLecture.id}/tts`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: spoken, voice: voiceId }),
        signal: controller.signal,
      })
        .then(async (resp) => {
          if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
          if (playTokenRef.current !== myToken) {
            clearFetchTimeout();
            return;
          }
          if (!resp.ok) throw new Error('tts failed');
          const blob = await resp.blob();
          clearFetchTimeout();
          if (playTokenRef.current !== myToken) return;
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audio.playbackRate = rate;
          audioRef.current = audio;

          const updateWatchdogFromDuration = () => {
            if (playTokenRef.current !== myToken) return;
            if (Number.isFinite(audio.duration) && audio.duration > 0) {
              const effectiveRate = audio.playbackRate || rate;
              const realMs = Math.round((audio.duration * 1000) / Math.max(0.4, effectiveRate)) + 1500;
              scheduleTimer(Math.min(120000, Math.max(3000, realMs)));
            }
          };

          audio.onloadedmetadata = updateWatchdogFromDuration;
          audio.onended = () => finishNow();
          audio.onerror = () => {
            if (playTokenRef.current !== myToken) return;
            if (!audioConfirmedStarted) {
              runBrowserSpeech();
            } else {
              finishNow();
            }
          };

          scheduleTimer(Math.min(60000, safeFallbackMs + 15000));
          await audio.play();
          if (playTokenRef.current !== myToken) return;
          audioConfirmedStarted = true;
          updateWatchdogFromDuration();
        })
        .catch((err) => {
          clearFetchTimeout();
          if (playTokenRef.current !== myToken) return;
          if (!timedOut && err && (err as { name?: string }).name === 'AbortError') return;
          runBrowserSpeech();
        });
    },
    [clearTimersAndAudio, speechRate, foundLecture, course.id, voiceId]
  );

  // Real-time speechRate & voiceId synchronization during active playback
  useEffect(() => {
    const prevRate = prevSpeechRateRef.current;
    prevSpeechRateRef.current = speechRate;
    if (prevRate === speechRate || !speaking) return;
    if (audioRef.current) {
      audioRef.current.playbackRate = speechRate;
      const audio = audioRef.current;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        const remSec = Math.max(0.2, audio.duration - audio.currentTime);
        const myToken = playTokenRef.current;
        const spec = activeSpeechSpecRef.current;
        if (safetyTimerRef.current !== null) window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = window.setTimeout(() => {
          if (playTokenRef.current !== myToken) return;
          activeSpeechSpecRef.current = null;
          setSpeaking(false);
          spec?.onDone?.();
        }, Math.min(120000, Math.max(2000, Math.round((remSec * 1000) / Math.max(0.4, speechRate)) + 1500)));
      }
      return;
    }
    const spec = activeSpeechSpecRef.current;
    if (spec) {
      speakPlainText(spec.text, {
        onDone: spec.onDone,
        rateOverride: speechRate,
        keepLecturePlaying: spec.keepLecturePlaying,
      });
    }
  }, [speechRate, speaking, speakPlainText]);

  useEffect(() => {
    const prevVoice = prevVoiceIdRef.current;
    prevVoiceIdRef.current = voiceId;
    if (prevVoice === voiceId || !speaking) return;
    const spec = activeSpeechSpecRef.current;
    if (spec) {
      speakPlainText(spec.text, {
        onDone: spec.onDone,
        keepLecturePlaying: spec.keepLecturePlaying,
      });
    }
  }, [voiceId, speaking, speakPlainText]);

  const playStepRef = useRef<(idx: number, continueSequence: boolean) => void>(() => {});

  const playStep = useCallback(
    (idx: number, continueSequence: boolean) => {
      if (!lectureSteps.length || !foundLecture) return;
      const clamped = Math.max(0, Math.min(lectureSteps.length - 1, idx));
      const targetStep = lectureSteps[clamped];
      const expr = extractPlottableFromBlock(targetStep.block);
      if (expr) {
        setVisualExprOverride(expr);
      }
      setActiveStepIdx(clamped);
      setPageIdx(targetStep.pageIndex);
      setBoardMode((prev) => (prev === 'split' ? 'split' : 'board'));
      setLectureCompletedBar(false);
      setLecturePlaying(continueSequence);

      window.setTimeout(() => {
        const el = blockRefs.current[targetStep.block.id];
        if (el) el.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
      }, 60);

      const narration = buildBlockNarration(targetStep.block, foundLecture.title);
      speakPlainText(narration, {
        keepLecturePlaying: continueSequence,
        onDone: () => {
          if (!continueSequence) return;
          if (clamped + 1 < lectureSteps.length) {
            playStepRef.current(clamped + 1, true);
          } else {
            setLecturePlaying(false);
            setSpeaking(false);
            setLectureCompletedBar(true);
          }
        },
      });
    },
    [lectureSteps, foundLecture, speakPlainText]
  );

  useEffect(() => {
    if (!pendingAnchorReq) return;
    const targetId = pendingAnchorReq.id;
    const readyInSteps = lectureSteps.some((st) => st.block.id === targetId);
    const readyInPages = pages.some((p) => (p.blocks || []).some((b) => b.id === targetId));
    if (readyInSteps || readyInPages) {
      handleAnchorJump(targetId);
      setPendingAnchorReq(null);
      if (pendingAutoSpeechRef.current) {
        const queuedSpeech = pendingAutoSpeechRef.current;
        pendingAutoSpeechRef.current = '';
        speakPlainText(queuedSpeech);
      }
    }
  }, [pendingAnchorReq, course, lectureSteps, pages, handleAnchorJump, speakPlainText]);

  useEffect(() => {
    playStepRef.current = playStep;
  }, [playStep]);

  const handleToggleLecturePlay = useCallback(() => {
    if (lecturePlaying) {
      stopAudioPlayback();
    } else {
      playStep(safeActiveStepIdx, true);
    }
  }, [lecturePlaying, stopAudioPlayback, playStep, safeActiveStepIdx]);

  const jumpToStepSilently = useCallback(
    (idx: number) => {
      if (!lectureSteps.length) return;
      const clamped = Math.max(0, Math.min(lectureSteps.length - 1, idx));
      const target = lectureSteps[clamped];
      stopAudioPlayback();
      const expr = extractPlottableFromBlock(target.block);
      if (expr) {
        setVisualExprOverride(expr);
      }
      setActiveStepIdx(clamped);
      setPageIdx(target.pageIndex);
      setLectureCompletedBar(false);
      setBoardMode((prev) => (prev === 'split' ? 'split' : 'board'));
      window.setTimeout(() => {
        const el = blockRefs.current[target.block.id];
        if (el) el.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
        setPulsedBlockId(target.block.id);
        window.setTimeout(() => setPulsedBlockId(''), 1200);
      }, 60);
    },
    [lectureSteps, stopAudioPlayback]
  );

  const handleStepDelta = useCallback(
    (delta: number) => {
      if (!lectureSteps.length) return;
      const next = Math.max(0, Math.min(lectureSteps.length - 1, safeActiveStepIdx + delta));
      if (lecturePlaying) {
        playStep(next, true);
      } else {
        jumpToStepSilently(next);
      }
    },
    [lectureSteps.length, safeActiveStepIdx, lecturePlaying, playStep, jumpToStepSilently]
  );

  // Keyboard Shortcuts (Escape closes modals/modes first; stage keys ignored inside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (typeof document !== 'undefined' && document.querySelector('[data-testid="command-palette-modal"]')) return;

      const target = e.target as HTMLElement | null;
      const isTypingTarget = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      if (e.key === 'Escape' || e.code === 'Escape') {
        if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
          return;
        }
        if (exitConfirmOpen) {
          e.preventDefault();
          setExitConfirmOpen(false);
          return;
        }
        if (boardEditorState.open) {
          if (!mutatingBoard) {
            e.preventDefault();
            setBoardEditorState((prev) => ({ ...prev, open: false }));
          }
          return;
        }
        if (!isTypingTarget) {
          if (annotateMode !== 'off') {
            e.preventDefault();
            setAnnotateMode('off');
            return;
          }
          if (focusMode) {
            e.preventDefault();
            setFocusMode(false);
            return;
          }
          if (mobileDrawerOpen) {
            e.preventDefault();
            setMobileDrawerOpen(false);
            return;
          }
        }
        return;
      }

      if (isTypingTarget) return;
      if (
        boardEditorState.open ||
        settingsOpen ||
        exitConfirmOpen ||
        (typeof document !== 'undefined' && document.querySelector('.modal-backdrop'))
      ) {
        return;
      }

      const onBoardOrSplit = boardMode === 'board' || boardMode === 'split';
      const strokeKey = `${course.id}:${foundLecture?.id || lectureId}:${safePageIdx}`;

      if (onBoardOrSplit && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey && (historyRef.current[strokeKey]?.length || 0) > 0) {
          e.preventDefault();
          handleUndoStroke(strokeKey);
          return;
        }
        if (((k === 'z' && e.shiftKey) || k === 'y') && (futureRef.current[strokeKey]?.length || 0) > 0) {
          e.preventDefault();
          handleRedoStroke(strokeKey);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '\\') {
        e.preventDefault();
        if (typeof window !== 'undefined' && window.innerWidth <= 1100) {
          setMobileDrawerOpen((v) => !v);
        } else {
          setFocusMode((v) => !v);
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const isInteractiveControl = Boolean(
        target?.closest('button, a, [role="button"], [role="tab"], [role="separator"], [role="slider"]')
      );

      if (e.code === 'Space' && onBoardOrSplit && !isInteractiveControl) {
        e.preventDefault();
        handleToggleLecturePlay();
      } else if (e.code === 'ArrowLeft' && onBoardOrSplit && !isInteractiveControl) {
        e.preventDefault();
        handleStepDelta(-1);
      } else if (e.code === 'ArrowRight' && onBoardOrSplit && !isInteractiveControl) {
        e.preventDefault();
        handleStepDelta(1);
      } else if (e.code === 'KeyL' && onBoardOrSplit) {
        e.preventDefault();
        setAnnotateMode((m) => (m === 'laser' ? 'off' : 'laser'));
      } else if (e.code === 'KeyA' && onBoardOrSplit) {
        e.preventDefault();
        setAnnotateMode((m) => (m === 'draw' ? 'off' : 'draw'));
      } else if (e.code === 'KeyE' && onBoardOrSplit) {
        e.preventDefault();
        setAnnotateMode((m) => (m === 'erase' ? 'off' : 'erase'));
      } else if (e.code === 'KeyF' && boardMode !== 'quiz') {
        e.preventDefault();
        setFocusMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    boardEditorState.open,
    mutatingBoard,
    settingsOpen,
    exitConfirmOpen,
    annotateMode,
    focusMode,
    mobileDrawerOpen,
    boardMode,
    course.id,
    foundLecture?.id,
    lectureId,
    safePageIdx,
    handleUndoStroke,
    handleRedoStroke,
    handleToggleLecturePlay,
    handleStepDelta,
  ]);

  if (!foundLecture) {
    return (
      <div className="hk-page-wrap">
        <button type="button" className="hk-pill-control" onClick={onExit}>
          ← 返回课程
        </button>
        <div style={{ marginTop: 20 }}>该课程暂无讲次板书。</div>
      </div>
    );
  }

  const handleTeachAction = async (
    action:
      | 'next_segment'
      | 'reexplain_analogy'
      | 'worked_example'
      | 'counterexample'
      | 'socratic_check'
      | 'summarize'
      | 'teacher_script',
    targetBlock?: BoardBlock | null,
    labelHint?: string
  ) => {
    if (sending) return;
    stopAudioPlayback();
    setDrawerTab('chat');
    setBoardMutationError('');
    setWbStopNote('');

    const prevCtrl = wbAbortRef.current;
    wbAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    wbAbortRef.current = controller;

    setSending(true);
    setOptimisticUserMsg(
      labelHint ||
        (targetBlock
          ? `围绕「${targetBlock.heading}」执行教学增强`
          : action === 'socratic_check'
          ? '请围绕本讲内容出一道随堂诊断题'
          : '请继续讲解并补充白板内容')
    );
    setStreamingStage('正在构建交互讲解并同步白板…');
    setStreamingReply('');

    let createdBlockId = '';
    let receivedQuiz = false;
    let replyToSpeak = '';
    try {
      await postEventStream(
        `/api/courses/${course.id}/lectures/${foundLecture.id}/teach-step`,
        {
          action,
          block_id: targetBlock?.id || focusedBlockId || currentStep?.block?.id || '',
          page_index: safePageIdx + 1,
          teaching_mode: classroomRole,
        },
        (evt, data) => {
          if (wbAbortRef.current !== controller) return;
          if (evt === 'stage') {
            setStreamingStage(String(data.message || ''));
          } else if (evt === 'delta') {
            setStreamingReply((prev) => prev + String(data.text || ''));
          } else if (evt === 'result') {
            if (data.course) onCourseUpdated(data.course as unknown as CourseRecord);
            const pIdx = Number(data.page_index || 0);
            if (pIdx >= 1) setPageIdx(pIdx - 1);
            const blk = data.new_board_block as unknown as BoardBlock | undefined;
            if (blk?.id) createdBlockId = blk.id;
            if (data.new_quiz_item) receivedQuiz = true;
            const rep = data.reply as { content?: string } | undefined;
            if (rep?.content) replyToSpeak = String(rep.content);
          } else if (evt === 'error') {
            setBoardMutationError(String(data.message || '课堂讲解同步遇到异常'));
          }
        },
        controller.signal
      );
      if (wbAbortRef.current !== controller) return;
      if (receivedQuiz) {
        setBoardMode('quiz');
        if (autoReadReply && replyToSpeak) {
          speakPlainText(replyToSpeak);
        }
      } else if (createdBlockId) {
        if (autoReadReply && replyToSpeak) {
          pendingAutoSpeechRef.current = replyToSpeak;
        }
        setPendingAnchorReq({ id: createdBlockId, nonce: Date.now() });
      } else if (autoReadReply && replyToSpeak) {
        speakPlainText(replyToSpeak);
      }
    } catch (err) {
      if (wbAbortRef.current === controller) {
        if (isAbortError(err)) {
          setWbStopNote('已停止本次讲解补充，当前板书保持不变。');
        } else {
          setBoardMutationError(err instanceof Error && err.message ? err.message : '课堂讲解请求失败，请稍后重试');
        }
      }
    } finally {
      if (wbAbortRef.current === controller) {
        wbAbortRef.current = null;
        setSending(false);
        setOptimisticUserMsg('');
        setStreamingStage('');
        setStreamingReply('');
      }
    }
  };

  const handleRunWhiteboardAgent = async (customPrompt?: string, quickIntent: string = '') => {
    const textToSend = (customPrompt ?? chatInput).trim();
    if ((!textToSend && !quickIntent) || sending) return;
    isChatNearBottomRef.current = true;
    setShowWbJumpBottom(false);
    stopAudioPlayback();
    const usedChatDraft = customPrompt === undefined;
    if (usedChatDraft) {
      setChatInput('');
    }
    setDrawerTab('chat');
    if (focusMode) setFocusMode(false);
    setBoardMutationError('');
    setWbStopNote('');

    const prevCtrl = wbAbortRef.current;
    wbAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    wbAbortRef.current = controller;
    setSending(true);
    setOptimisticUserMsg(textToSend || '正在同步生成课堂资料…');
    setStreamingStage('正在结合当前板书整理配套资料…');
    setStreamingReply('');
    setLiveWbTraces([]);

    let createdBlockId = '';
    let receivedQuiz = false;
    let replyToSpeak = '';
    try {
      await postEventStream(
        `/api/courses/${course.id}/lectures/${foundLecture.id}/agent-assist`,
        {
          message: textToSend,
          focused_block_id: focusedBlockId || currentStep?.block?.id || '',
          quick_intent: quickIntent,
        },
        (evt, data) => {
          if (wbAbortRef.current !== controller) return;
          if (evt === 'stage') {
            setStreamingStage(String(data.message || ''));
          } else if (evt === 'step_start') {
            setStreamingStage(`正在生成：${String(data.label || data.step_label || '')}`);
          } else if (evt === 'step_done') {
            setLiveWbTraces((prev) => [...prev, data as unknown as AgentToolTrace]);
          } else if (evt === 'delta') {
            setStreamingReply((prev) => prev + String(data.text || ''));
          } else if (evt === 'result') {
            if (data.course) onCourseUpdated(data.course as unknown as CourseRecord);
            onArtifactsChanged?.();
            const pIdx = Number(data.page_index || 0);
            if (pIdx >= 1) setPageIdx(pIdx - 1);
            const blk = data.new_board_block as unknown as BoardBlock | undefined;
            if (blk?.id) createdBlockId = blk.id;
            if (data.new_quiz_item) receivedQuiz = true;
            const repObj = data.reply as { content?: string } | string | undefined;
            const msgObj = data.message as { content?: string } | string | undefined;
            const extracted =
              typeof repObj === 'string'
                ? repObj
                : repObj?.content
                ? String(repObj.content)
                : typeof msgObj === 'string'
                ? msgObj
                : msgObj?.content
                ? String(msgObj.content)
                : '';
            if (extracted) replyToSpeak = extracted;
          } else if (evt === 'error') {
            setBoardMutationError(String(data.message || '课堂助教回复遇到异常'));
          }
        },
        controller.signal
      );
      if (wbAbortRef.current !== controller) return;

      if (receivedQuiz) {
        setBoardMode('quiz');
        if (autoReadReply && replyToSpeak) {
          speakPlainText(replyToSpeak);
        }
      } else if (createdBlockId) {
        if (autoReadReply && replyToSpeak) {
          pendingAutoSpeechRef.current = replyToSpeak;
        }
        setPendingAnchorReq({ id: createdBlockId, nonce: Date.now() });
      } else if (autoReadReply && replyToSpeak) {
        speakPlainText(replyToSpeak);
      }
    } catch (err) {
      if (wbAbortRef.current === controller) {
        if (isAbortError(err)) {
          if (usedChatDraft && textToSend) setChatInput((prev) => prev || textToSend);
          setWbStopNote('已停止同步生成，原输入内容已保留。');
        } else {
          if (usedChatDraft && textToSend) setChatInput((prev) => prev || textToSend);
          if (err instanceof Error && err.message) setBoardMutationError(err.message);
        }
      }
    } finally {
      if (wbAbortRef.current === controller) {
        wbAbortRef.current = null;
        setSending(false);
        setOptimisticUserMsg('');
        setStreamingStage('');
        setStreamingReply('');
        setLiveWbTraces([]);
      }
    }
  };

  const handleAttachWbImages = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, 2);
    if (!arr.length) return;
    try {
      const encoded = await Promise.all(arr.map((f) => fileToCompressedDataUrl(f)));
      setWbImages((prev) => [...prev, ...encoded].slice(0, 2));
    } catch {
      setBoardMutationError('图片读取失败');
    }
  };

  const handleSendChat = async () => {
    const q = chatInput.trim();
    if ((!q && wbImages.length === 0) || sending) return;
    isChatNearBottomRef.current = true;
    setShowWbJumpBottom(false);
    const isCrossArtifactIntent =
      wbImages.length === 0 &&
      /(生成|制作|出一套|出\d+题|排入|安排).*(教案|课件|PPT|试卷|巩固卷|测验|复习日历|学习计划|速查表)/i.test(q);
    if ((wbAgentMode || isCrossArtifactIntent) && wbImages.length === 0) {
      await handleRunWhiteboardAgent(undefined, '');
      return;
    }
    const imgsToSend = [...wbImages];
    const autoTask: OmniEduTaskId = imgsToSend.length > 0 ? 'diagnose_and_correct' : wbOmniTask;
    stopAudioPlayback();
    setChatInput('');
    setWbImages([]);
    setDrawerTab('chat');
    setBoardMutationError('');
    setWbStopNote('');

    const prevCtrl = wbAbortRef.current;
    wbAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    wbAbortRef.current = controller;

    setSending(true);
    setOptimisticUserMsg(q || '📷 已上传手写草稿请求批改');
    setStreamingStage(imgsToSend.length > 0 ? '正在识别草稿配图并结合板书批改…' : '正在结合当前板书梳理回答…');
    setStreamingReply('');
    let createdBlockId = '';
    let replyToSpeak = '';
    try {
      await postEventStream(
        `/api/courses/${course.id}/lectures/${foundLecture.id}/chat-stream`,
        {
          message: q,
          focus_block_id: focusedBlockId,
          teaching_mode: classroomRole,
          pedagogical_task: autoTask,
          images: imgsToSend,
        },
        (evt, data) => {
          if (wbAbortRef.current !== controller) return;
          if (evt === 'stage') {
            setStreamingStage(String(data.message || ''));
          } else if (evt === 'delta') {
            setStreamingReply((prev) => prev + String(data.text || ''));
          } else if (evt === 'result') {
            if (data.course) onCourseUpdated(data.course as unknown as CourseRecord);
            onArtifactsChanged?.();
            const pIdx = Number(data.page_index || 0);
            if (pIdx >= 1) setPageIdx(pIdx - 1);
            const blk = data.new_board_block as unknown as BoardBlock | undefined;
            if (blk?.id) createdBlockId = blk.id;
            const rep = data.reply as { content?: string } | undefined;
            if (rep?.content) replyToSpeak = String(rep.content);
          } else if (evt === 'error') {
            setBoardMutationError(String(data.message || '课堂追问遇到异常'));
          }
        },
        controller.signal
      );
      if (wbAbortRef.current !== controller) return;
      if (createdBlockId) {
        if (autoReadReply && replyToSpeak) {
          pendingAutoSpeechRef.current = replyToSpeak;
        }
        setPendingAnchorReq({ id: createdBlockId, nonce: Date.now() });
      } else if (autoReadReply && replyToSpeak) {
        speakPlainText(replyToSpeak);
      }
    } catch (err) {
      if (wbAbortRef.current === controller) {
        if (q) setChatInput((prev) => prev || q);
        if (imgsToSend.length > 0) setWbImages((prev) => (prev.length ? prev : imgsToSend));
        if (isAbortError(err)) {
          setWbStopNote('已停止本次回答，原提问与草稿配图已保留。');
        } else {
          setBoardMutationError(err instanceof Error && err.message ? err.message : '发送提问失败，原提问已为你保留');
        }
      }
    } finally {
      if (wbAbortRef.current === controller) {
        wbAbortRef.current = null;
        setSending(false);
        setOptimisticUserMsg('');
        setStreamingStage('');
        setStreamingReply('');
      }
    }
  };

  const handleBoardModalSubmit = async (payload: BoardEditorPayload) => {
    if (mutatingBoard) return;
    stopAudioPlayback();
    setMutatingBoard(true);
    setBoardMutationError('');
    try {
      const res = await apiJson<{ ok: boolean; course: CourseRecord; page_index: number; block?: BoardBlock }>(
        `/api/courses/${course.id}/lectures/${foundLecture.id}/board`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      if (res.course) onCourseUpdated(res.course);
      if (res.page_index >= 1) setPageIdx(res.page_index - 1);
      setBoardEditorState((prev) => ({ ...prev, open: false }));
      if (res.block) {
        const editedExpr = extractPlottableFromBlock(res.block);
        if (editedExpr) setVisualExprOverride(editedExpr);
      }
      let targetBlockId = res.block?.id || payload.block_id || '';
      if (!targetBlockId && payload.op === 'add_page' && res.course) {
        const updatedLec = res.course.units.flatMap((u) => u.lectures).find((l) => l.id === foundLecture.id);
        const targetPg =
          updatedLec?.board_pages?.[
            res.page_index >= 1 ? res.page_index - 1 : Math.max(0, (updatedLec?.board_pages?.length || 1) - 1)
          ];
        if (targetPg?.blocks?.[0]?.id) {
          targetBlockId = targetPg.blocks[0].id;
        }
      }
      if (targetBlockId) {
        setBoardMode((prev) => (prev === 'split' ? 'split' : 'board'));
        setPendingAnchorReq({ id: targetBlockId, nonce: Date.now() });
      }
    } catch (err) {
      setBoardMutationError(err instanceof Error ? err.message : '保存板书更改失败，请稍后重试');
    } finally {
      setMutatingBoard(false);
    }
  };

  const handleMoveOrDeleteBlock = async (op: 'move_block' | 'delete_block', blockId: string, direction?: 'up' | 'down') => {
    if (mutatingBoard) return;
    stopAudioPlayback();
    setMutatingBoard(true);
    setBoardMutationError('');
    try {
      const res = await apiJson<{ ok: boolean; course: CourseRecord; page_index: number }>(
        `/api/courses/${course.id}/lectures/${foundLecture.id}/board`,
        {
          method: 'PATCH',
          body: JSON.stringify({ op, block_id: blockId, page_index: safePageIdx + 1, direction: direction || 'up' }),
        }
      );
      if (res.course) onCourseUpdated(res.course);
      if (res.page_index >= 1) setPageIdx(res.page_index - 1);
      if (op === 'delete_block' && focusedBlockId === blockId) {
        setFocusedBlockId('');
      }
    } catch (err) {
      setBoardMutationError(err instanceof Error ? err.message : '调整板书模块失败，请稍后重试');
    } finally {
      setMutatingBoard(false);
    }
  };

  const handleToggleVoiceMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) return;

    if (listeningMic && speechRecRef.current) {
      speechRecRef.current.stop();
      setListeningMic(false);
      return;
    }

    try {
      const rec = new Rec();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const txt = ev.results?.[0]?.[0]?.transcript;
        if (txt) setChatInput((prev) => (prev ? `${prev} ${txt}` : txt));
      };
      rec.onend = () => setListeningMic(false);
      rec.onerror = () => setListeningMic(false);
      speechRecRef.current = rec;
      setListeningMic(true);
      rec.start();
    } catch {
      setListeningMic(false);
    }
  };

  const pageStrokeKey = `${course.id}:${foundLecture.id}:${safePageIdx}`;
  const currentStrokes = strokesByPage[pageStrokeKey] || [];
  const currentStrokeHistory = strokeHistoryByPage[pageStrokeKey] || [];
  const currentStrokeFuture = strokeFutureByPage[pageStrokeKey] || [];
  const BOARD_SVG_VIEW_W = 860;
  const BOARD_SVG_VIEW_H = 1100;

  const eraseStrokesAt = (x: number, y: number) => {
    const cur = strokesRef.current[pageStrokeKey] || [];
    if (!cur.length) return;
    const hitStroke = (st: SavedStroke): boolean => {
      const thresh = Math.max(18, st.width * 1.1 + 10);
      const pts: [number, number][] = [];
      const re = /[ML]\s*([-\d.]+)\s+([-\d.]+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(st.d)) !== null) {
        pts.push([Number(m[1]), Number(m[2])]);
      }
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = pts[i];
        if (Math.hypot(x - px, y - py) <= thresh) return true;
        if (i > 0) {
          const [ax, ay] = pts[i - 1];
          const dx = px - ax;
          const dy = py - ay;
          const lenSq = dx * dx + dy * dy;
          if (lenSq > 0) {
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq));
            if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= thresh) return true;
          }
        }
      }
      return false;
    };
    const nextList = cur.filter((st) => !hitStroke(st));
    if (nextList.length !== cur.length) {
      if (!erasingDragSnapshotRef.current) {
        erasingDragSnapshotRef.current = cur;
        pushStrokeSnapshot(pageStrokeKey, cur);
      }
      strokesRef.current = { ...strokesRef.current, [pageStrokeKey]: nextList };
      setStrokesByPage(strokesRef.current);
    }
  };

  const getScaledCoords = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rw = Math.max(1, rect.width);
    const rh = Math.max(1, rect.height);
    return [
      Math.round(((e.clientX - rect.left) / rw) * BOARD_SVG_VIEW_W * 10) / 10,
      Math.round(((e.clientY - rect.top) / rh) * BOARD_SVG_VIEW_H * 10) / 10,
    ];
  };

  const handleExportBoardMd = () => {
    const lines: string[] = [`# ${course.title} · ${foundLecture.title}`, ''];
    pages.forEach((pg, pi) => {
      lines.push(`## 第 ${pi + 1} 页：${pg.roadmap_title}`, '');
      (pg.blocks || []).forEach((b) => {
        lines.push(`### ${b.heading}${b.verified_badge ? `（${b.verified_badge}）` : ''}`);
        b.lines.forEach((ln) => lines.push(`- ${ln}`));
        if (b.highlight_note) lines.push(`> 重点：${b.highlight_note}`);
        if (b.teaching_tip) lines.push(`> 授课提示：${b.teaching_tip}`);
        lines.push('');
      });
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${foundLecture.title}_板书.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isLectureMastered = foundLecture.mastery === 'mastered';

  const handleToggleLectureMastery = async () => {
    if (togglingMastery) return;
    const nextMastery = isLectureMastered ? 'familiar' : 'mastered';
    setTogglingMastery(true);
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ lecture_id: foundLecture.id, mastery: nextMastery }),
      });
      if (res.course) onCourseUpdated(res.course);
      setMasteryNotice(nextMastery === 'mastered' ? '✓ 本讲已标为已掌握' : '已收回为继续巩固');
      setMasteryNoticeSeq((n) => n + 1);
    } catch {
      setBoardMutationError('同步本讲掌握状态失败，请稍后重试');
    } finally {
      setTogglingMastery(false);
    }
  };

  const handleMarkCompleted = async () => {
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ lecture_id: foundLecture.id, mastery: 'mastered' }),
      });
      if (res.course) onCourseUpdated(res.course);
    } catch {
      /* ignore */
    }
    onExit();
  };

  const defaultVisualExpr =
    foundLecture.visualizer_preset === 'ln_quad'
      ? 'ln(x) + 0.5*x^2'
      : foundLecture.visualizer_preset === 'kepler'
      ? '1/(x^2 + 0.35)'
      : 'x^3 - 3*x^2 + 2';

  const activePlotPreset: SandboxPresetConfig | null =
    foundLecture.visualizer_preset === 'group_z6'
      ? GROUP_Z6_PRESET
      : foundLecture.visualizer_preset === 'riemann'
      ? RIEMANN_PRESET
      : null;

  const resolvedPlotExpr = visualExprOverride || initialStepPlotExpr || defaultVisualExpr;
  const isBoardStage = boardMode === 'board' || boardMode === 'split';

  const quizCount = (foundLecture.quiz_items || []).length;
  const focusedBlock = lectureSteps.find((s) => s.block.id === focusedBlockId)?.block || null;
  const hasSpeechRec =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  const fmtTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const activeCaptionText = currentStep ? buildBlockNarration(currentStep.block, foundLecture.title) : '';

  const renderBoardPageContent = (inSplit: boolean) => {
    if (!currentPage) return null;
    const pageBlocks = currentPage.blocks || [];
    return (
      <div
        key={`${foundLecture.id}-${safePageIdx}-${inSplit ? 's' : 'b'}`}
        className="hk-stage-swap"
        style={{
          position: 'relative',
          maxWidth: inSplit ? 'none' : 780,
          margin: '0 auto',
          transform: `scale(${zoomPct / 100})`,
          transformOrigin: inSplit ? 'top left' : 'top center',
          transition: 'transform 0.16s var(--ease-out-expo)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <h2
            className={`hk-marker-yellow ${handwritingFont ? '' : 'serif-heading'}`}
            style={{
              margin: 0,
              fontSize: inSplit ? 24 : 27,
              fontFamily: handwritingFont ? 'var(--font-hand)' : 'var(--font-sans)',
              color: 'var(--ink-primary)',
            }}
          >
            {currentPage.roadmap_title}
          </h2>
        </div>

        {pageBlocks.map((blk, blkIdxInPage) => {
          const stepEntry = lectureSteps.find((s) => s.block.id === blk.id);
          const blkStepIdx = stepEntry ? stepEntry.stepIndex : 0;
          const isActiveStep = currentStep?.block.id === blk.id;
          const isFutureStep = stepByStepReveal && blkStepIdx > safeActiveStepIdx;
          const typeMeta = BLOCK_TYPE_BADGES[blk.block_type || 'concept'] || BLOCK_TYPE_BADGES.concept;
          const plotExpr = extractPlottableFromBlock(blk);

          return (
            <div
              key={blk.id}
              ref={(el) => {
                blockRefs.current[blk.id] = el;
              }}
              className={`hk-wb-block ${handwritingFont ? 'handwriting' : ''} ${
                isActiveStep ? 'active-step' : ''
              } ${pulsedBlockId === blk.id ? 'pulsed' : ''} ${isFutureStep ? 'dim-future' : ''}`}
              title={isFutureStep ? '点击展开至此段板书' : undefined}
              onClick={
                isFutureStep
                  ? (e) => {
                      if ((e.target as HTMLElement | null)?.closest('button, a, input, textarea')) return;
                      if (lecturePlaying) {
                        playStep(blkStepIdx, true);
                      } else {
                        jumpToStepSilently(blkStepIdx);
                      }
                    }
                  : undefined
              }
              style={{
                borderLeft: `3px solid ${isActiveStep ? 'var(--accent)' : 'var(--brush-blue)'}`,
                background: isActiveStep ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                cursor: isFutureStep ? 'pointer' : undefined,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className={`hk-wb-type-badge ${typeMeta.cls}`}>{typeMeta.label}</span>
                  <div
                    style={{
                      fontSize: handwritingFont ? 21 : 17.5,
                      fontWeight: 700,
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <MathText text={blk.heading} />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {isActiveStep && speaking && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11,
                        fontWeight: 700,
                        color: 'var(--accent)',
                        background: 'var(--accent-soft)',
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontFamily: 'var(--font-sans)',
                      }}
                    >
                      <span className="hk-wb-wave">
                        <span />
                        <span />
                        <span />
                      </span>
                      正在讲解
                    </span>
                  )}
                  {blk.verified_badge && (
                    <span
                      className="badge badge-verified"
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        fontFamily: 'var(--font-sans)',
                      }}
                    >
                      ✓ {cleanUserFacingText(blk.verified_badge)}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: handwritingFont ? 18 : 15 }}>
                {blk.lines.map((line, i) => (
                  <div key={i} style={{ paddingLeft: 12 }}>
                    <MathText text={line} />
                  </div>
                ))}
              </div>

              {blk.highlight_note && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: 'var(--warn-soft)',
                    color: 'var(--warn)',
                    fontSize: 13.5,
                    fontWeight: 600,
                  }}
                >
                  重点：<MathText text={blk.highlight_note} />
                </div>
              )}

              {classroomRole === 'teaching' && blk.teaching_tip && (
                <div className="hk-wb-tip-box">
                  <strong>授课提示：</strong>
                  {blk.teaching_tip}
                </div>
              )}

              {/* Per-Block Interactive Micro-Actions */}
              <div className="hk-wb-micro-actions">
                <button
                  type="button"
                  className="hk-wb-micro-btn"
                  style={isActiveStep && speaking ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent)' } : undefined}
                  onClick={() => {
                    if (isActiveStep && speaking) {
                      stopAudioPlayback();
                    } else {
                      playStep(blkStepIdx, false);
                    }
                  }}
                  data-testid={`wb-speak-blk-${blk.id}`}
                >
                  {isActiveStep && speaking ? '⏹ 停止朗读' : '▶ 精讲此段'}
                </button>
                <button
                  type="button"
                  className="hk-wb-micro-btn"
                  disabled={sending}
                  onClick={() => handleTeachAction('reexplain_analogy', blk, `请为「${blk.heading}」换个通俗类比`)}
                >
                  💡 换个比喻
                </button>
                <button
                  type="button"
                  className="hk-wb-micro-btn"
                  disabled={sending}
                  onClick={() => handleTeachAction('worked_example', blk, `围绕「${blk.heading}」补一道分步例题`)}
                >
                  📝 看个例题
                </button>
                {plotExpr && (
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    style={{ color: 'var(--accent)', borderColor: 'var(--border-strong)', background: 'var(--accent-soft)' }}
                    onClick={() => {
                      setVisualExprOverride(plotExpr);
                      setBoardMode(typeof window !== 'undefined' && window.innerWidth > 1080 ? 'split' : 'visual');
                    }}
                    data-testid={`wb-plot-blk-${blk.id}`}
                  >
                    📈 画图
                  </button>
                )}
                <button
                  type="button"
                  className="hk-wb-micro-btn"
                  style={focusedBlockId === blk.id ? { background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent)' } : undefined}
                  onClick={() => {
                    if (focusedBlockId === blk.id) {
                      setFocusedBlockId('');
                    } else {
                      setFocusedBlockId(blk.id);
                      setDrawerTab('chat');
                      if (focusMode) setFocusMode(false);
                      setMobileDrawerOpen(true);
                    }
                  }}
                >
                  {focusedBlockId === blk.id ? '✓ 已聚焦此块' : '💬 追问此块'}
                </button>
                <CopyActionBtn
                  compact
                  label="复制"
                  getText={() =>
                    [
                      blk.heading,
                      ...(blk.lines || []),
                      blk.highlight_note ? `重点提醒：${blk.highlight_note}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n')
                  }
                />

                {classroomRole === 'teaching' && (
                  <>
                    <button
                      type="button"
                      className="hk-wb-micro-btn"
                      style={{ marginLeft: 'auto' }}
                      disabled={mutatingBoard}
                      onClick={() => setBoardEditorState({ open: true, mode: 'edit_block', initialBlock: blk })}
                    >
                      ✎ 编辑
                    </button>
                    {blkIdxInPage > 0 && (
                      <button
                        type="button"
                        className="hk-wb-micro-btn"
                        disabled={mutatingBoard}
                        title="上移"
                        onClick={() => handleMoveOrDeleteBlock('move_block', blk.id, 'up')}
                      >
                        ↑
                      </button>
                    )}
                    {blkIdxInPage + 1 < pageBlocks.length && (
                      <button
                        type="button"
                        className="hk-wb-micro-btn"
                        disabled={mutatingBoard}
                        title="下移"
                        onClick={() => handleMoveOrDeleteBlock('move_block', blk.id, 'down')}
                      >
                        ↓
                      </button>
                    )}
                    {lectureSteps.length > 1 && (
                      confirmDeleteBlockId === blk.id ? (
                        <span className="hk-inline-confirm">
                          <button
                            type="button"
                            className="hk-wb-micro-btn"
                            style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                            disabled={mutatingBoard}
                            onClick={() => {
                              setConfirmDeleteBlockId(null);
                              void handleMoveOrDeleteBlock('delete_block', blk.id);
                            }}
                          >
                            确认删
                          </button>
                          <button
                            type="button"
                            className="hk-wb-micro-btn"
                            onClick={() => setConfirmDeleteBlockId(null)}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="hk-wb-micro-btn"
                          style={{ color: 'var(--danger)' }}
                          disabled={mutatingBoard}
                          onClick={() => setConfirmDeleteBlockId(blk.id)}
                        >
                          删
                        </button>
                      )
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Freehand Annotation & Ephemeral Laser Overlay */}
        <svg
          viewBox={`0 0 ${BOARD_SVG_VIEW_W} ${BOARD_SVG_VIEW_H}`}
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            zIndex: 8,
            pointerEvents: annotateMode !== 'off' ? 'auto' : 'none',
            cursor:
              annotateMode === 'laser'
                ? 'none'
                : annotateMode === 'draw'
                ? 'crosshair'
                : annotateMode === 'erase'
                ? 'cell'
                : 'default',
            touchAction: annotateMode !== 'off' ? 'none' : 'auto',
          }}
          onPointerDown={(e) => {
            if (annotateMode === 'off') return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const [x, y] = getScaledCoords(e);
            if (annotateMode === 'laser') {
              setLaserTrail([{ x, y, ts: Date.now() }]);
              return;
            }
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* ignore synthetic pointer */
            }
            if (annotateMode === 'erase') {
              erasingDragSnapshotRef.current = null;
              eraseStrokesAt(x, y);
              return;
            }
            setActiveStroke({
              id: `strk_${Date.now()}`,
              color: penColor,
              width: penColor === '#facc15' ? 14 : 3.2,
              opacity: penColor === '#facc15' ? 0.38 : 0.88,
              pts: [[x, y]],
            });
          }}
          onPointerMove={(e) => {
            if (annotateMode === 'off') return;
            const [x, y] = getScaledCoords(e);
            if (annotateMode === 'laser') {
              const nowTs = Date.now();
              setLaserTrail((prev) => [...prev.filter((p) => nowTs - p.ts < 650), { x, y, ts: nowTs }]);
              return;
            }
            if (annotateMode === 'erase') {
              if (e.buttons === 1 || e.pointerType !== 'mouse') {
                eraseStrokesAt(x, y);
              }
              return;
            }
            if (!activeStroke) return;
            setActiveStroke((prev) => (prev ? { ...prev, pts: [...prev.pts, [x, y]] } : null));
          }}
          onPointerUp={(e) => {
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              /* ignore */
            }
            if (annotateMode === 'erase') {
              erasingDragSnapshotRef.current = null;
              return;
            }
            if (annotateMode === 'laser' || !activeStroke) return;
            if (activeStroke.pts.length >= 2) {
              const d = activeStroke.pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
              const nextStroke: SavedStroke = {
                id: activeStroke.id,
                color: activeStroke.color,
                width: activeStroke.width,
                opacity: activeStroke.opacity,
                d,
              };
              const prevList = strokesRef.current[pageStrokeKey] || [];
              pushStrokeSnapshot(pageStrokeKey, prevList);
              const nextList = [...prevList, nextStroke];
              strokesRef.current = { ...strokesRef.current, [pageStrokeKey]: nextList };
              setStrokesByPage(strokesRef.current);
              setLastClearedPageKey((cur) => (cur === pageStrokeKey ? '' : cur));
            }
            setActiveStroke(null);
          }}
          onPointerCancel={() => {
            erasingDragSnapshotRef.current = null;
            setActiveStroke(null);
            if (annotateMode === 'laser') setLaserTrail([]);
          }}
          onLostPointerCapture={() => {
            erasingDragSnapshotRef.current = null;
            setActiveStroke(null);
          }}
          onPointerLeave={() => {
            if (annotateMode === 'laser') setLaserTrail([]);
          }}
        >
          {currentStrokes.map((st) => (
            <path
              key={st.id}
              d={st.d}
              fill="none"
              stroke={st.color}
              strokeWidth={st.width}
              strokeOpacity={st.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {annotateMode === 'draw' && activeStroke && activeStroke.pts.length >= 2 && (
            <path
              d={activeStroke.pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ')}
              fill="none"
              stroke={activeStroke.color}
              strokeWidth={activeStroke.width}
              strokeOpacity={activeStroke.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {annotateMode === 'laser' && laserTrail.length >= 2 && (
            <polyline
              points={laserTrail.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#ef4444"
              strokeWidth={4}
              strokeOpacity={0.45}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {annotateMode === 'laser' && laserTrail.length > 0 && (
            <g>
              <circle
                cx={laserTrail[laserTrail.length - 1].x}
                cy={laserTrail[laserTrail.length - 1].y}
                r={11}
                fill="#ef4444"
                fillOpacity={0.22}
              />
              <circle
                cx={laserTrail[laserTrail.length - 1].x}
                cy={laserTrail[laserTrail.length - 1].y}
                r={4.5}
                fill="#dc2626"
              />
            </g>
          )}
        </svg>
      </div>
    );
  };

  return (
    <div
      ref={shellRef}
      className="hk-whiteboard-shell"
      style={{ '--wb-drawer-w': `${drawerWidth}px` } as React.CSSProperties}
    >
      {/* LEFT MAIN WHITEBOARD PANE */}
      <div className={`hk-wb-board-pane ${showDots ? 'hk-dot-canvas' : ''}`}>
        {/* Top Floating Controls */}
        <div className="hk-wb-float-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="hk-pill-control"
              style={{ height: 32, padding: '0 11px' }}
              title="返回课程空间"
              aria-label="返回课程空间"
              onClick={onExit}
            >
              <span>←</span>
              <span>返回课程</span>
            </button>

            <div className="hk-wb-pill-bar" style={{ padding: '4px 10px', gap: 5 }}>
              {flatLectures.length > 1 && (
                <button
                  type="button"
                  className="hk-collapse-btn"
                  style={{ width: 22, height: 22 }}
                  disabled={!prevLectureInCourse}
                  title={prevLectureInCourse ? `上一讲：${prevLectureInCourse.title}` : '已是第一讲'}
                  aria-label="切换上一讲"
                  onClick={() => {
                    if (prevLectureInCourse) onSelectLecture(prevLectureInCourse.id);
                  }}
                  data-testid="wb-prev-lecture-btn"
                >
                  ‹
                </button>
              )}
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)' }}>{foundLecture.title}</span>
              {flatLectures.length > 1 && currentLectureIdx >= 0 && (
                <span className="mono-num tabular-nums" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  {currentLectureIdx + 1}/{flatLectures.length}
                </span>
              )}
              {flatLectures.length > 1 && (
                <button
                  type="button"
                  className="hk-collapse-btn"
                  style={{ width: 22, height: 22 }}
                  disabled={!nextLectureInCourse}
                  title={nextLectureInCourse ? `下一讲：${nextLectureInCourse.title}` : '已是最后一讲'}
                  aria-label="切换下一讲"
                  onClick={() => {
                    if (nextLectureInCourse) onSelectLecture(nextLectureInCourse.id);
                  }}
                  data-testid="wb-next-lecture-btn"
                >
                  ›
                </button>
              )}
              <span
                title="板书与对话已实时同步"
                style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 2, height: 12, marginLeft: 2 }}
              >
                <span style={{ width: 2.5, height: 5, background: '#16a34a', borderRadius: 2 }} />
                <span style={{ width: 2.5, height: 8, background: '#16a34a', borderRadius: 2 }} />
                <span style={{ width: 2.5, height: 11, background: '#16a34a', borderRadius: 2 }} />
              </span>
            </div>

            <button
              type="button"
              className="hk-pill-control"
              style={{
                height: 32,
                padding: '0 10px',
                fontSize: 12,
                borderColor: isLectureMastered ? 'var(--success)' : undefined,
                color: isLectureMastered ? 'var(--success)' : 'var(--ink-secondary)',
                background: isLectureMastered ? 'var(--accent-soft)' : undefined,
              }}
              disabled={togglingMastery}
              aria-pressed={isLectureMastered}
              title={isLectureMastered ? '点击收回为继续巩固' : '标记本讲为已掌握（留在当前课堂）'}
              onClick={() => void handleToggleLectureMastery()}
              data-testid="wb-top-mastery-toggle"
            >
              <span>{isLectureMastered ? '✓ 已掌握' : '○ 标为已掌握'}</span>
            </button>

            {/* Dual Role Switch */}
            <div
              className="hk-segmented"
              role="tablist"
              aria-label="课堂角色模式切换"
              style={{ '--seg-count': 2, '--seg-index': classroomRole === 'self_study' ? 0 : 1, padding: 2, borderRadius: 999 } as React.CSSProperties}
              data-testid="wb-role-switch"
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const next = classroomRole === 'self_study' ? 'teaching' : 'self_study';
                setClassroomRole(next);
                const container = e.currentTarget;
                window.requestAnimationFrame(() => {
                  container.querySelector<HTMLButtonElement>(`[data-wb-role="${next}"]`)?.focus();
                });
              }}
            >
              <button
                type="button"
                role="tab"
                data-wb-role="self_study"
                aria-selected={classroomRole === 'self_study'}
                tabIndex={classroomRole === 'self_study' ? 0 : -1}
                className={`hk-segmented-btn ${classroomRole === 'self_study' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 999 }}
                onClick={() => setClassroomRole('self_study')}
              >
                学生听课
              </button>
              <button
                type="button"
                role="tab"
                data-wb-role="teaching"
                aria-selected={classroomRole === 'teaching'}
                tabIndex={classroomRole === 'teaching' ? 0 : -1}
                className={`hk-segmented-btn ${classroomRole === 'teaching' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 999 }}
                onClick={() => setClassroomRole('teaching')}
              >
                教师授课
              </button>
            </div>
          </div>

          <div className="hk-wb-pill-bar" style={{ flexWrap: 'wrap' }}>
            {isBoardStage && (
              <>
                <button
                  type="button"
                  className="hk-collapse-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={() => setZoomPct((z) => Math.max(70, z - 10))}
                  aria-label="缩小画板"
                >
                  −
                </button>
                <button
                  type="button"
                  className="mono-num"
                  style={{
                    fontSize: 12,
                    minWidth: 42,
                    height: 24,
                    padding: '0 4px',
                    textAlign: 'center',
                    fontWeight: 600,
                    border: 'none',
                    borderRadius: 6,
                    background: zoomPct !== 100 ? 'var(--accent-soft)' : 'transparent',
                    color: zoomPct !== 100 ? 'var(--accent)' : 'var(--ink-primary)',
                    cursor: zoomPct !== 100 ? 'pointer' : 'default',
                    transition: 'background-color 150ms var(--ease-out-expo), color 150ms var(--ease-out-expo)',
                  }}
                  title={zoomPct !== 100 ? '点击恢复 100% 原始比例' : '当前画板缩放 100%'}
                  aria-label={zoomPct !== 100 ? `当前缩放 ${zoomPct}%，点击恢复 100%` : '画板缩放 100%'}
                  onClick={() => {
                    if (zoomPct !== 100) setZoomPct(100);
                  }}
                  data-testid="wb-zoom-reset-btn"
                >
                  {zoomPct}%
                </button>
                <button
                  type="button"
                  className="hk-collapse-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={() => setZoomPct((z) => Math.min(140, z + 10))}
                  aria-label="放大画板"
                >
                  +
                </button>
                {pages.length > 1 && (
                  <>
                    <span style={{ width: 1, height: 16, background: 'var(--border-strong)' }} />
                    <button
                      type="button"
                      className="hk-collapse-btn"
                      style={{ width: 24, height: 24 }}
                      disabled={safePageIdx <= 0}
                      onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                      aria-label="上一页板书"
                    >
                      ‹
                    </button>
                    <span className="mono-num" style={{ fontSize: 12, minWidth: 32, textAlign: 'center', fontWeight: 600 }}>
                      {safePageIdx + 1}/{pages.length}
                    </span>
                    <button
                      type="button"
                      className="hk-collapse-btn"
                      style={{ width: 24, height: 24 }}
                      disabled={safePageIdx >= pages.length - 1}
                      onClick={() => setPageIdx((p) => Math.min(pages.length - 1, p + 1))}
                      aria-label="下一页板书"
                    >
                      ›
                    </button>
                  </>
                )}
                <span style={{ width: 1, height: 16, background: 'var(--border-strong)' }} />
              </>
            )}

            <div
              role="tablist"
              aria-label="白板工作模式"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                e.preventDefault();
                const modes: Array<'board' | 'split' | 'visual' | 'mindmap' | 'quiz'> = [
                  'board',
                  'split',
                  'visual',
                  'mindmap',
                  'quiz',
                ];
                const cur = Math.max(0, modes.indexOf(boardMode));
                const next = modes[(cur + (e.key === 'ArrowRight' ? 1 : modes.length - 1)) % modes.length];
                setBoardMode(next);
                const container = e.currentTarget;
                window.requestAnimationFrame(() => {
                  container.querySelector<HTMLButtonElement>(`[data-wb-mode="${next}"]`)?.focus();
                });
              }}
            >
              <button
                type="button"
                role="tab"
                data-wb-mode="board"
                aria-selected={boardMode === 'board'}
                tabIndex={boardMode === 'board' ? 0 : -1}
                className={`seg-switch-btn ${boardMode === 'board' ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setBoardMode('board')}
              >
                板书
              </button>
              <button
                type="button"
                role="tab"
                data-wb-mode="split"
                aria-selected={boardMode === 'split'}
                tabIndex={boardMode === 'split' ? 0 : -1}
                className={`seg-switch-btn ${boardMode === 'split' ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setBoardMode('split')}
                data-testid="wb-mode-split"
              >
                板书+画图
              </button>
              <button
                type="button"
                role="tab"
                data-wb-mode="visual"
                aria-selected={boardMode === 'visual'}
                tabIndex={boardMode === 'visual' ? 0 : -1}
                className={`seg-switch-btn ${boardMode === 'visual' ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setBoardMode('visual')}
              >
                函数画板
              </button>
              <button
                type="button"
                role="tab"
                data-wb-mode="mindmap"
                aria-selected={boardMode === 'mindmap'}
                tabIndex={boardMode === 'mindmap' ? 0 : -1}
                className={`seg-switch-btn ${boardMode === 'mindmap' ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setBoardMode('mindmap')}
              >
                结构导图
              </button>
              <button
                type="button"
                role="tab"
                data-wb-mode="quiz"
                aria-selected={boardMode === 'quiz'}
                tabIndex={boardMode === 'quiz' ? 0 : -1}
                className={`seg-switch-btn ${boardMode === 'quiz' ? 'active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setBoardMode('quiz')}
                data-testid="wb-mode-quiz"
              >
                随堂检验 ({quizCount})
              </button>
            </div>
            <button
              type="button"
              className="seg-switch-btn"
              style={{ padding: '4px 9px', fontSize: 12 }}
              onClick={onOpenCheatsheet}
            >
              速查表
            </button>

            {isBoardStage && (
              <>
                <span style={{ width: 1, height: 16, background: 'var(--border-strong)' }} />
                <button
                  type="button"
                  className="seg-switch-btn"
                  style={{ padding: '4px 9px', fontSize: 12, color: 'var(--accent)' }}
                  onClick={() => setBoardEditorState({ open: true, mode: 'add_block', initialBlock: null })}
                  data-testid="wb-add-block-btn"
                >
                  + 记板书
                </button>
                {classroomRole === 'teaching' && (
                  <button
                    type="button"
                    className="seg-switch-btn"
                    style={{ padding: '4px 9px', fontSize: 12 }}
                    onClick={() => setBoardEditorState({ open: true, mode: 'add_page', initialBlock: null })}
                  >
                    + 新建页
                  </button>
                )}
                <button
                  type="button"
                  className={`seg-switch-btn ${annotateMode !== 'off' ? 'active' : ''}`}
                  style={{ padding: '4px 9px', fontSize: 12 }}
                  onClick={() => setAnnotateMode((v) => (v === 'off' ? 'draw' : 'off'))}
                  data-testid="wb-annotate-toggle"
                >
                  ✎ 批注
                </button>
                <button
                  type="button"
                  className="seg-switch-btn"
                  style={{ padding: '4px 9px', fontSize: 12 }}
                  title="导出本讲板书文稿"
                  onClick={handleExportBoardMd}
                >
                  导出
                </button>
              </>
            )}

            {focusMode && (
              <button
                type="button"
                className="seg-switch-btn active"
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => setFocusMode(false)}
                data-testid="wb-exit-focus-top"
              >
                展开互动栏
              </button>
            )}

            <button
              type="button"
              className={`seg-switch-btn hk-wb-mobile-drawer-btn${mobileDrawerOpen && !focusMode ? ' active' : ''}`}
              style={{ fontSize: 12 }}
              onClick={() => {
                if (focusMode) {
                  setFocusMode(false);
                  setMobileDrawerOpen(true);
                } else {
                  setMobileDrawerOpen((v) => !v);
                }
              }}
              data-testid="wb-mobile-drawer-toggle"
            >
              💬 互动/大纲
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="hk-collapse-btn"
                aria-label="白板设置"
                onMouseEnter={() => setSettingsHovered(true)}
                onMouseLeave={() => setSettingsHovered(false)}
                onClick={() => setSettingsOpen((v) => !v)}
              >
                ⚙
              </button>
              {settingsHovered && !settingsOpen && (
                <div
                  className="hk-dark-tooltip"
                  style={{ left: 'auto', right: 0, top: 'calc(100% + 8px)', width: 256 }}
                >
                  设置：字体/语音/语速/快捷键 (空格/←/→/A/L/F/Esc)
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Floating Highlighter & Laser Sub-bar (never shifts board layout) */}
        {isBoardStage && annotateMode !== 'off' && (
          <div
            style={{
              position: 'absolute',
              top: 56,
              right: 16,
              zIndex: 18,
              background: 'var(--bg-paper)',
              border: '1px solid var(--border-strong)',
              borderRadius: 999,
              padding: '5px 10px',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
              boxShadow: '0 8px 22px rgba(15, 23, 42, 0.12)',
              fontSize: 12,
              animation: 'hk-pop 150ms var(--ease-out-expo)',
            }}
          >
            <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>工具:</span>
            {[
              { c: '#facc15' as const, label: '荧光黄' },
              { c: '#ef4444' as const, label: '红笔' },
              { c: '#2563eb' as const, label: '蓝笔' },
            ].map((p) => (
              <button
                key={p.c}
                type="button"
                title={p.label}
                onClick={() => {
                  setAnnotateMode('draw');
                  setPenColor(p.c);
                }}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: '999px',
                  background: p.c,
                  border: annotateMode === 'draw' && penColor === p.c ? '2px solid var(--ink-primary)' : '1px solid var(--border-strong)',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
            <button
              type="button"
              className={`btn btn-sm ${annotateMode === 'erase' ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '2px 8px', fontSize: 11.5 }}
              title="擦除单笔批注 (快捷键 E)"
              onClick={() => setAnnotateMode((m) => (m === 'erase' ? 'draw' : 'erase'))}
              data-testid="wb-eraser-btn"
            >
              橡皮
            </button>
            <button
              type="button"
              className={`btn btn-sm ${annotateMode === 'laser' ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '2px 8px', fontSize: 11.5 }}
              onClick={() => setAnnotateMode((m) => (m === 'laser' ? 'draw' : 'laser'))}
              data-testid="wb-laser-btn"
            >
              🔴 激光笔
            </button>
            <span style={{ width: 1, height: 14, background: 'var(--border-hairline)' }} />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 7px', fontSize: 11.5 }}
              disabled={currentStrokeHistory.length === 0}
              title="快捷键 Ctrl+Z"
              onClick={() => handleUndoStroke(pageStrokeKey)}
            >
              撤销
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 7px', fontSize: 11.5 }}
              disabled={currentStrokeFuture.length === 0}
              title="快捷键 Ctrl+Shift+Z"
              onClick={() => handleRedoStroke(pageStrokeKey)}
            >
              重做
            </button>
            {currentStrokes.length === 0 && lastClearedPageKey === pageStrokeKey && currentStrokeHistory.length > 0 ? (
              <button
                type="button"
                className="btn btn-surface btn-sm"
                style={{ padding: '2px 8px', fontSize: 11.5, color: 'var(--accent)', fontWeight: 700 }}
                onClick={() => handleUndoStroke(pageStrokeKey)}
                data-testid="wb-undo-clear-strokes-btn"
              >
                ↶ 撤回清空
              </button>
            ) : confirmClearStrokes ? (
              <span className="hk-inline-confirm">
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  style={{ padding: '2px 8px', fontSize: 11.5 }}
                  onClick={() => {
                    setConfirmClearStrokes(false);
                    if (currentStrokes.length > 0) {
                      pushStrokeSnapshot(pageStrokeKey, currentStrokes);
                      setLastClearedPageKey(pageStrokeKey);
                    }
                    strokesRef.current = { ...strokesRef.current, [pageStrokeKey]: [] };
                    setStrokesByPage(strokesRef.current);
                  }}
                >
                  确认清空
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 6px', fontSize: 11.5 }}
                  onClick={() => setConfirmClearStrokes(false)}
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '2px 7px', fontSize: 11.5 }}
                disabled={currentStrokes.length === 0}
                onClick={() => setConfirmClearStrokes(true)}
              >
                清空
              </button>
            )}
            <span style={{ width: 1, height: 14, background: 'var(--border-hairline)' }} />
            <button
              type="button"
              className="btn btn-surface btn-sm"
              style={{ padding: '2px 9px', fontSize: 11.5 }}
              onClick={() => setAnnotateMode('off')}
              data-testid="wb-annotate-done-btn"
            >
              完成
            </button>
          </div>
        )}

        {/* Whiteboard Main Body */}
        <div ref={canvasScrollRef} className="hk-wb-canvas-scroll">
          {boardMode === 'board' && currentPage && renderBoardPageContent(false)}

          {boardMode === 'split' && (
            <div
              className="hk-wb-split-grid"
              style={
                {
                  '--wb-split-cols':
                    splitRatio === 'board_wide'
                      ? 'minmax(0, 1.38fr) minmax(300px, 0.82fr)'
                      : splitRatio === 'plot_wide'
                      ? 'minmax(0, 0.85fr) minmax(340px, 1.25fr)'
                      : 'minmax(0, 1.12fr) minmax(320px, 0.88fr)',
                } as React.CSSProperties
              }
            >
              <div>{currentPage ? renderBoardPageContent(true) : null}</div>
              <div style={{ position: 'sticky', top: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    flexWrap: 'wrap',
                    padding: '5px 10px',
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-hairline)',
                  }}
                  data-testid="wb-split-ratio-bar"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>分栏比例：</span>
                    {(
                      [
                        { id: 'board_wide', label: '板书宽' },
                        { id: 'balanced', label: '均衡' },
                        { id: 'plot_wide', label: '画板宽' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={splitRatio === opt.id}
                        className={`hk-chip-btn ${splitRatio === opt.id ? 'active' : ''}`}
                        style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                        onClick={() => setSplitRatio(opt.id)}
                        data-testid={`wb-split-ratio-${opt.id}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                    onClick={() => setBoardMode('board')}
                    data-testid="wb-split-close-plot"
                  >
                    ✕ 收起画板
                  </button>
                </div>
                <Suspense fallback={<div style={{ padding: 24, color: 'var(--ink-muted)' }}>正在加载函数画板…</div>}>
                  <FunctionPlotCard
                    initialExpr={resolvedPlotExpr}
                    activePreset={activePlotPreset}
                    subject={course.subject}
                    onArtifactsChanged={onArtifactsChanged}
                    onOpenInsertedTarget={
                      onOpenLinkedItem
                        ? (target, targetId, targetTitle, slideNumber) =>
                            onOpenLinkedItem({
                              kind: target,
                              id: targetId || '',
                              title: targetTitle || '',
                              subtitle: target === 'lesson' ? '教学设计' : '演示课件',
                              slide_number: slideNumber,
                            })
                        : undefined
                    }
                  />
                </Suspense>
              </div>
            </div>
          )}

          {boardMode === 'visual' && (
            <div style={{ maxWidth: 820, margin: '0 auto' }}>
              <Suspense fallback={<div style={{ padding: 24, color: 'var(--ink-muted)' }}>正在加载函数画板…</div>}>
                <FunctionPlotCard
                  initialExpr={resolvedPlotExpr}
                  activePreset={activePlotPreset}
                  subject={course.subject}
                  onArtifactsChanged={onArtifactsChanged}
                  onOpenInsertedTarget={
                    onOpenLinkedItem
                      ? (target, targetId, targetTitle, slideNumber) =>
                          onOpenLinkedItem({
                            kind: target,
                            id: targetId || '',
                            title: targetTitle || '',
                            subtitle: target === 'lesson' ? '教学设计' : '演示课件',
                            slide_number: slideNumber,
                          })
                      : undefined
                  }
                />
              </Suspense>
            </div>
          )}

          {boardMode === 'mindmap' && (
            <div style={{ maxWidth: 920, margin: '0 auto' }}>
              <Suspense fallback={<div style={{ padding: 24, color: 'var(--ink-muted)' }}>正在加载结构导图…</div>}>
                <MindMapDrawioWorkbench
                  compact
                  subject={course.subject}
                  externalMap={linkedMap}
                  onArtifactsChanged={onArtifactsChanged}
                />
              </Suspense>
            </div>
          )}

          {boardMode === 'quiz' && (
            <Suspense fallback={<div style={{ padding: 24, color: 'var(--ink-muted)' }}>正在载入随堂检验…</div>}>
              <WhiteboardQuizPane
                courseId={course.id}
                lecture={foundLecture}
                subject={course.subject}
                gradeLevel={course.grade_level}
                generatingQuiz={sending}
                onCourseUpdated={onCourseUpdated}
                onGenerateQuiz={() =>
                  handleTeachAction('socratic_check', currentStep?.block || null, '围绕当前本讲内容出一道随堂诊断题')
                }
                onJumpToBlock={(bid) => handleAnchorJump(bid)}
                onBackToBoard={() => setBoardMode('board')}
                onOpenErrorBook={onOpenErrorBook}
                onAskAboutWrongQuiz={(q, chosenLetter, expectedLetter) => {
                  const promptText = `我在随堂检验题「${String(q.question || '').slice(0, 42)}」中选了 ${
                    chosenLetter || '未作答'
                  }（正确答案为 ${expectedLetter}），请结合本讲板书帮我剖析错因并给出一道同类辨析题。`;
                  setDrawerTab('chat');
                  setFocusMode(false);
                  if (typeof window !== 'undefined' && window.innerWidth <= 1100) {
                    setMobileDrawerOpen(true);
                  }
                  setChatInput(promptText);
                  window.requestAnimationFrame(() => {
                    const el = wbChatInputRef.current;
                    if (el) {
                      el.focus();
                      el.setSelectionRange(promptText.length, promptText.length);
                    }
                  });
                }}
              />
            </Suspense>
          )}
        </div>

        {/* Bottom Flex Footer Tray (Subtitle Bar + Lecture Player Dock) */}
        {isBoardStage && lectureSteps.length > 0 && (
          <div className="hk-wb-footer-tray">
            {showCaptions && currentStep && (
              <div className="hk-wb-caption-bar" data-testid="wb-caption-bar">
                {lectureCompletedBar ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontWeight: 700, color: '#86efac' }}>✓ 本讲 {lectureSteps.length} 块板书梳理完成！</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: '3px 10px', fontSize: 12 }}
                        onClick={() => setBoardMode('quiz')}
                      >
                        进入随堂检验
                      </button>
                      {nextLectureInCourse && (
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          style={{ padding: '3px 10px', fontSize: 12 }}
                          onClick={() => onSelectLecture(nextLectureInCourse.id)}
                        >
                          下一讲 →
                        </button>
                      )}
                      <button
                        type="button"
                        className={`btn btn-sm ${isLectureMastered ? 'btn-primary' : 'btn-surface'}`}
                        style={{ padding: '3px 10px', fontSize: 12 }}
                        disabled={togglingMastery}
                        aria-pressed={isLectureMastered}
                        onClick={() => void handleToggleLectureMastery()}
                        data-testid="wb-banner-mastery-toggle"
                      >
                        {isLectureMastered ? '✓ 已掌握' : '○ 标为已掌握'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                      <span className="mono-num" style={{ fontSize: 11, fontWeight: 700, color: '#93c5fd' }}>
                        讲课同步字幕 · 第 {safeActiveStepIdx + 1}/{lectureSteps.length} 步
                      </span>
                      {classroomRole === 'teaching' && currentStep.block.teaching_tip && (
                        <span style={{ fontSize: 11, color: '#fde68a' }}>
                          [教研提示: {currentStep.block.teaching_tip}]
                        </span>
                      )}
                    </div>
                    <div>{activeCaptionText}</div>
                  </div>
                )}
              </div>
            )}

            <div className="hk-wb-dock" data-testid="wb-lecture-dock">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ borderRadius: 999, padding: '5px 12px', fontSize: 12 }}
                onClick={handleToggleLecturePlay}
                data-testid="wb-play-lecture-btn"
              >
                {lecturePlaying ? '⏸ 暂停' : '▶ 开始讲课'}
              </button>

              <button
                type="button"
                className="hk-collapse-btn"
                style={{ width: 26, height: 26 }}
                disabled={safeActiveStepIdx <= 0}
                title="上一步 (←)"
                aria-label="上一步讲解"
                onClick={() => handleStepDelta(-1)}
                data-testid="wb-prev-step-btn"
              >
                ⏮
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '0 3px' }}>
                {lectureSteps.map((st) => {
                  const isCur = st.stepIndex === safeActiveStepIdx;
                  return (
                    <button
                      key={st.block.id}
                      type="button"
                      className="mono-num"
                      title={`${st.stepIndex + 1}. ${st.block.heading}`}
                      onClick={() => (lecturePlaying ? playStep(st.stepIndex, true) : jumpToStepSilently(st.stepIndex))}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 999,
                        border: 'none',
                        background: isCur ? 'var(--accent)' : st.stepIndex < safeActiveStepIdx ? 'var(--accent-soft)' : 'var(--bg-muted)',
                        color: isCur ? '#ffffff' : st.stepIndex < safeActiveStepIdx ? 'var(--accent)' : 'var(--ink-secondary)',
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: 'pointer',
                        transform: isCur ? 'scale(1.18)' : 'scale(1)',
                        transition: 'transform 180ms var(--ease-spring), background-color 150ms var(--ease-out-expo), color 150ms var(--ease-out-expo)',
                        padding: 0,
                      }}
                    >
                      {st.stepIndex + 1}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="hk-collapse-btn"
                style={{ width: 26, height: 26 }}
                disabled={safeActiveStepIdx >= lectureSteps.length - 1}
                title="下一步 (→)"
                aria-label="下一步讲解"
                onClick={() => handleStepDelta(1)}
                data-testid="wb-next-step-btn"
              >
                ⏭
              </button>

              <span style={{ width: 1, height: 16, background: 'var(--border-hairline)' }} />

              <button
                type="button"
                className="seg-switch-btn"
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                title="切换语速"
                onClick={() => {
                  const cycle = [0.8, 1.0, 1.2, 1.5];
                  const idx = cycle.findIndex((r) => Math.abs(r - speechRate) < 0.12);
                  setSpeechRate(cycle[(idx + 1) % cycle.length]);
                }}
              >
                {speechRate.toFixed(1)}×
              </button>

              <button
                type="button"
                className={`seg-switch-btn ${stepByStepReveal ? 'active' : ''}`}
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                title="切换全览/逐段渐进揭示"
                onClick={() => setStepByStepReveal((v) => !v)}
                data-testid="wb-reveal-toggle"
              >
                {stepByStepReveal ? '逐段' : '全览'}
              </button>

              <button
                type="button"
                className={`seg-switch-btn ${showCaptions ? 'active' : ''}`}
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                onClick={() => setShowCaptions((v) => !v)}
                data-testid="wb-caption-toggle"
              >
                字幕
              </button>

              <span className="mono-num hk-hide-mobile" style={{ fontSize: 11, color: 'var(--ink-muted)', padding: '0 4px' }}>
                {fmtTimer(elapsedSec)} / {foundLecture.duration_min}m
              </span>

              <button
                type="button"
                className={`seg-switch-btn ${focusMode ? 'active' : ''}`}
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                title="沉浸全屏白板 (F)"
                onClick={() => setFocusMode((v) => !v)}
                data-testid="wb-focus-toggle"
              >
                {focusMode ? '还原' : '沉浸'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SPLITTER HANDLE */}
      {!focusMode && (
        <div
          className="hk-wb-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整板书与互动栏宽度（双击恢复默认宽度，左右方向键微调）"
          aria-valuemin={290}
          aria-valuemax={540}
          aria-valuenow={Math.round(drawerWidth)}
          tabIndex={0}
          title="拖动调整对话栏宽度（双击恢复默认宽度）"
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            dragResizingRef.current = true;
            document.body.dataset.resizing = 'col';
          }}
          onDoubleClick={() => {
            liveResizeWidthRef.current = 375;
            shellRef.current?.style.setProperty('--wb-drawer-w', '375px');
            setDrawerWidth(375);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              const delta = e.key === 'ArrowLeft' ? 24 : -24;
              const nextW = Math.min(540, Math.max(290, liveResizeWidthRef.current + delta));
              liveResizeWidthRef.current = nextW;
              shellRef.current?.style.setProperty('--wb-drawer-w', `${nextW}px`);
              setDrawerWidth(nextW);
            } else if (e.key === 'Home' || e.key === 'Enter') {
              e.preventDefault();
              liveResizeWidthRef.current = 375;
              shellRef.current?.style.setProperty('--wb-drawer-w', '375px');
              setDrawerWidth(375);
            }
          }}
          data-testid="wb-splitter"
        >
          <div className="hk-wb-resizer-bar" />
        </div>
      )}

      {/* RIGHT CONVERSATION & OUTLINE DRAWER */}
      {mobileBackdropMounted && (
        <div
          className={`hk-wb-mobile-backdrop ${mobileBackdropPhase}`}
          onClick={() => setMobileDrawerOpen(false)}
          data-testid="wb-mobile-drawer-backdrop"
        />
      )}

      {!focusMode && (
        <aside
          className={`hk-wb-drawer ${mobileDrawerOpen ? 'mobile-open' : ''}`}
          style={{ width: 'var(--wb-drawer-w, 370px)' }}
        >
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--border-hairline)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div
              className="hk-segmented"
              role="tablist"
              aria-label="课堂互动与大纲切换"
              style={{ '--seg-count': 2, '--seg-index': drawerTab === 'chat' ? 0 : 1, padding: 2 } as React.CSSProperties}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const next = drawerTab === 'chat' ? 'outline' : 'chat';
                setDrawerTab(next);
                const container = e.currentTarget;
                window.requestAnimationFrame(() => {
                  container.querySelector<HTMLButtonElement>(`[data-wb-drawer-tab="${next}"]`)?.focus();
                });
              }}
            >
              <button
                type="button"
                role="tab"
                data-wb-drawer-tab="chat"
                aria-selected={drawerTab === 'chat'}
                tabIndex={drawerTab === 'chat' ? 0 : -1}
                className={`hk-segmented-btn ${drawerTab === 'chat' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                onClick={() => setDrawerTab('chat')}
              >
                <HkIcon name="history" size={13} />
                <span>课堂互动</span>
              </button>
              <button
                type="button"
                role="tab"
                data-wb-drawer-tab="outline"
                aria-selected={drawerTab === 'outline'}
                tabIndex={drawerTab === 'outline' ? 0 : -1}
                className={`hk-segmented-btn tabular-nums ${drawerTab === 'outline' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => setDrawerTab('outline')}
                data-testid="wb-drawer-outline-tab"
              >
                本讲大纲 ({lectureSteps.length})
              </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <select
                className="select"
                style={{ width: 'auto', maxWidth: 132, padding: '4px 6px', fontSize: 11.5 }}
                value={foundLecture.id}
                onChange={(e) => onSelectLecture(e.target.value)}
                aria-label="切换讲次"
              >
                {course.units.flatMap((u) =>
                  u.lectures.map((l) => (
                    <option key={l.id} value={l.id}>
                      单元{u.unit_index}: {l.title}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                className="hk-wb-mobile-drawer-close"
                onClick={() => setMobileDrawerOpen(false)}
                data-testid="wb-mobile-drawer-close"
              >
                ✕ 收起
              </button>
            </div>
          </div>

          {drawerTab === 'outline' ? (
            <div key="outline" className="hk-stage-swap" style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4 }}>
                <MathText text={foundLecture.summary || '点击下方步骤卡片即可跳转并点亮对应板书模块'} />
              </div>
              {lectureSteps.map((st) => {
                const isCur = st.stepIndex === safeActiveStepIdx;
                const isStepSpeaking = isCur && speaking;
                const typeMeta = BLOCK_TYPE_BADGES[st.block.block_type || 'concept'] || BLOCK_TYPE_BADGES.concept;
                const triggerJump = () => {
                  setMobileDrawerOpen(false);
                  if (lecturePlaying) {
                    playStep(st.stepIndex, true);
                  } else {
                    jumpToStepSilently(st.stepIndex);
                  }
                };
                return (
                  <div
                    key={st.block.id}
                    role="button"
                    tabIndex={0}
                    className="hk-continue-card"
                    style={{
                      borderColor: isCur ? 'var(--accent)' : 'var(--border-hairline)',
                      background: isCur ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      padding: '10px 12px',
                      cursor: 'pointer',
                    }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('button')) return;
                      triggerJump();
                    }}
                    onKeyDown={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('button')) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerJump();
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span className={`hk-wb-type-badge ${typeMeta.cls}`}>{typeMeta.label}</span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="mono-num" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          第 {st.pageIndex + 1} 页 · 步 {st.stepIndex + 1}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ height: 22, padding: '0 7px', fontSize: 11, color: isStepSpeaking ? 'var(--accent)' : undefined }}
                          title={isStepSpeaking ? '停止试听本步' : '语音精讲本步'}
                          aria-label={isStepSpeaking ? `停止朗读步 ${st.stepIndex + 1}` : `语音精讲步 ${st.stepIndex + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMobileDrawerOpen(false);
                            if (isStepSpeaking) {
                              stopAudioPlayback();
                            } else {
                              playStep(st.stepIndex, false);
                            }
                          }}
                          data-testid={`wb-outline-play-${st.stepIndex}`}
                        >
                          {isStepSpeaking ? '⏹' : '▶'}
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-primary)', marginTop: 6 }}>
                      <MathText text={st.block.heading} />
                    </div>
                  </div>
                );
              })}

              {nextLectureInCourse && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ marginTop: 10 }}
                  onClick={() => onSelectLecture(nextLectureInCourse.id)}
                >
                  进入下一讲：{nextLectureInCourse.title} →
                </button>
              )}
            </div>
          ) : (
            <div key="chat" className="hk-stage-swap" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
              <div
                ref={chatScrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
                  isChatNearBottomRef.current = near;
                  if (near && showWbJumpBottom) setShowWbJumpBottom(false);
                }}
                style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                {(foundLecture.messages || []).map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'stretch',
                      maxWidth: m.role === 'user' ? '85%' : '100%',
                    }}
                  >
                    {m.role === 'user' ? (
                      <div
                        style={{
                          background: 'var(--bg-muted)',
                          color: 'var(--ink-primary)',
                          borderRadius: '14px 14px 4px 14px',
                          padding: '9px 13px',
                          fontSize: 13.5,
                          lineHeight: 1.55,
                        }}
                      >
                        {m.has_image && (
                          <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700, marginBottom: 3 }}>
                            📷 附手写草稿/配图
                          </div>
                        )}
                        <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setChatInput(m.content);
                              window.requestAnimationFrame(() => {
                                const el = wbChatInputRef.current;
                                if (el) {
                                  el.focus();
                                  el.setSelectionRange(m.content.length, m.content.length);
                                }
                              });
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--ink-muted)',
                              fontSize: 11,
                              padding: '1px 4px',
                              cursor: 'pointer',
                              fontFamily: 'inherit',
                            }}
                            data-testid={`wb-reedit-msg-${m.id}`}
                          >
                            ↻ 重新编辑
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          {m.board_anchor_id && (
                            <button
                              type="button"
                              className="hk-wb-anchor-chip"
                              style={{ marginBottom: 0 }}
                              onClick={() => handleAnchorJump(m.board_anchor_id)}
                            >
                              <span>✎</span>
                              <span>定位板书</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="hk-wb-anchor-chip"
                            style={{ marginBottom: 0 }}
                            onClick={() => {
                              if (speaking && speakingMsgId === m.id) {
                                stopAudioPlayback();
                              } else {
                                setSpeakingMsgId(m.id);
                                speakPlainText(m.content);
                              }
                            }}
                            title={speaking && speakingMsgId === m.id ? '停止朗读' : '朗读这段回答'}
                          >
                            <span>{speaking && speakingMsgId === m.id ? '⏹' : '🔊'}</span>
                            <span>{speaking && speakingMsgId === m.id ? '停止' : '朗读'}</span>
                          </button>
                          <CopyActionBtn text={m.content} compact />
                        </div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--ink-secondary)' }}>
                          <MathText text={m.content} />
                        </div>

                        {m.tool_traces && m.tool_traces.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
                            {m.tool_traces.map((tr, tIdx) => (
                              <span
                                key={`${tr.index ?? tIdx}-${tr.tool}`}
                                className={`badge ${tr.ok ? 'badge-verified' : 'badge-warn'}`}
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                title={cleanUserFacingText(tr.summary || tr.label)}
                              >
                                <span>{tr.ok ? '✓' : '!'}</span>
                                <span>{cleanUserFacingText(tr.label)}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {m.linked_items && m.linked_items.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8 }}>
                            {m.linked_items.map((item) => (
                              <div
                                key={`${item.kind}-${item.id}`}
                                role="button"
                                tabIndex={0}
                                className="hk-diag-loop-card"
                                style={{ padding: '9px 11px', background: 'var(--bg-subtle)', cursor: 'pointer' }}
                                onClick={(e) => {
                                  if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                                  onOpenLinkedItem?.(item, item.kind === 'exam' ? 'take' : 'view');
                                }}
                                onKeyDown={(e) => {
                                  if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenLinkedItem?.(item, item.kind === 'exam' ? 'take' : 'view');
                                  }
                                }}
                              >
                                <div>
                                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>{item.subtitle}</div>
                                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)', marginTop: 2 }}>
                                    {item.title}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                                    onClick={() => onOpenLinkedItem?.(item, item.kind === 'exam' ? 'take' : 'view')}
                                  >
                                    {getWbLinkedActionLabel(item.kind)}
                                  </button>
                                  {item.download_url && (
                                    <a
                                      href={resolveApiUrl(item.download_url)}
                                      download
                                      onClick={(e) => handleSafeDownload(e, item.download_url, item.title)}
                                      className="btn btn-surface btn-sm"
                                      style={{ padding: '4px 10px', fontSize: 11.5, textDecoration: 'none' }}
                                    >
                                      下载
                                    </a>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {sending && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {optimisticUserMsg && (
                      <div
                        style={{
                          alignSelf: 'flex-end',
                          maxWidth: '85%',
                          background: 'var(--bg-muted)',
                          color: 'var(--ink-primary)',
                          borderRadius: '14px 14px 4px 14px',
                          padding: '9px 13px',
                          fontSize: 13.5,
                          lineHeight: 1.55,
                        }}
                      >
                        {optimisticUserMsg}
                      </div>
                    )}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12.5,
                        color: 'var(--ink-muted)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                        <HkMascot state="thinking" size={28} />
                        <span>{cleanUserFacingText(streamingStage || '正在整理思路并同步左侧板书…')}</span>
                      </div>
                      <button
                        type="button"
                        className="hk-wb-micro-btn"
                        style={{ color: 'var(--seal)', borderColor: 'var(--seal)', background: 'var(--seal-soft)', flexShrink: 0 }}
                        onClick={() => wbAbortRef.current?.abort()}
                        data-testid="wb-agent-stop-btn"
                      >
                        ⏹ 停止
                      </button>
                    </div>
                    {liveWbTraces.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {liveWbTraces.map((tr, tIdx) => (
                          <span
                            key={`${tr.index ?? tIdx}-${tr.tool}`}
                            className={`badge ${tr.ok ? 'badge-verified' : 'badge-warn'}`}
                            style={{ fontSize: 11, padding: '2px 8px' }}
                          >
                            <span>{tr.ok ? '✓' : '!'}</span>
                            <span>{cleanUserFacingText(tr.label)}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {streamingReply && (
                      <div
                        style={{
                          fontSize: 13.5,
                          lineHeight: 1.65,
                          color: 'var(--ink-secondary)',
                          background: 'var(--bg-subtle)',
                          padding: '10px 12px',
                          borderRadius: 12,
                        }}
                      >
                        <MathText text={streamingReply} />
                      </div>
                    )}
                  </div>
                )}
                {wbStopNote && !sending && (
                  <div
                    className="hk-stage-swap"
                    style={{
                      fontSize: 12,
                      color: 'var(--ink-secondary)',
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 10,
                      padding: '7px 10px',
                    }}
                    data-testid="wb-stop-note"
                  >
                    {wbStopNote}
                  </div>
                )}
              </div>

              {/* Quick Pedagogical Action Chips & Focus Pill */}
              <div style={{ padding: '8px 12px 0', borderTop: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {focusedBlock && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 11.5,
                      padding: '4px 10px',
                      borderRadius: 8,
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      聚焦板块：{focusedBlock.heading}
                    </span>
                    <button
                      type="button"
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--accent)', fontWeight: 700 }}
                      onClick={() => setFocusedBlockId('')}
                    >
                      ×
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    disabled={sending}
                    onClick={() => handleTeachAction('reexplain_analogy', currentStep?.block, '换个直观比喻重讲当前要点')}
                  >
                    💡 换个比喻
                  </button>
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    disabled={sending}
                    onClick={() => handleTeachAction('worked_example', currentStep?.block, '补一道分步例题')}
                  >
                    📝 补道例题
                  </button>
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    disabled={sending}
                    onClick={() => handleTeachAction('counterexample', currentStep?.block, '举个反例警示')}
                  >
                    ⚠ 易错反例
                  </button>
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    disabled={sending}
                    onClick={() => handleTeachAction('socratic_check', currentStep?.block, '出一道随堂检验')}
                  >
                    🎯 随堂出一题
                  </button>
                  {classroomRole === 'teaching' && (
                    <button
                      type="button"
                      className="hk-wb-micro-btn"
                      disabled={sending}
                      onClick={() => handleTeachAction('teacher_script', currentStep?.block, '生成试讲口播逐字稿')}
                    >
                      🎤 试讲口播
                    </button>
                  )}
                </div>

                <div
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
                  data-testid="wb-agent-quick-bar"
                >
                  {classroomRole === 'teaching' && (
                    <button
                      type="button"
                      className="hk-wb-micro-btn"
                      disabled={sending}
                      onClick={() =>
                        void handleRunWhiteboardAgent('结合本讲板书内容同步生成配套教案与课堂演示课件', 'sync_lesson_ppt')
                      }
                      data-testid="wb-agent-sync-teach"
                    >
                      📄 生成配套教案与课件
                    </button>
                  )}
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    disabled={sending}
                    onClick={() =>
                      void handleRunWhiteboardAgent('围绕本讲核心易错点生成4题靶向巩固测验卷', 'remediation_quiz')
                    }
                    data-testid="wb-agent-remediation"
                  >
                    🎯 出本讲4题巩固卷
                  </button>
                  <button
                    type="button"
                    className="hk-wb-micro-btn"
                    disabled={sending}
                    onClick={() =>
                      void handleRunWhiteboardAgent('将本讲重点整理为速查表并排入7日复习日历', 'study_calendar')
                    }
                    data-testid="wb-agent-calendar"
                  >
                    📅 排入7日复习计划
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-muted)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={autoReadReply}
                      onChange={(e) => setAutoReadReply(e.target.checked)}
                    />
                    <span>回答后自动语音朗读</span>
                  </label>
                </div>
              </div>

              {showWbJumpBottom && (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 2px' }}>
                  <button
                    type="button"
                    className="hk-pill-control hk-stage-swap"
                    style={{ padding: '4px 12px', fontSize: 11.5, boxShadow: 'var(--shadow-paper)' }}
                    onClick={() => {
                      isChatNearBottomRef.current = true;
                      setShowWbJumpBottom(false);
                      chatScrollRef.current?.scrollTo({
                        top: chatScrollRef.current.scrollHeight,
                        behavior: smoothScrollBehavior(),
                      });
                    }}
                    data-testid="wb-chat-scroll-bottom-pill"
                  >
                    <span>↓</span>
                    <span>{sending ? '查看实时进展' : '查看最新回复'}</span>
                  </button>
                </div>
              )}

              <div style={{ padding: '8px 12px 10px' }}>
                {wbImages.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, marginBottom: 6 }} data-testid="wb-image-preview-strip">
                    {wbImages.map((src, idx) => (
                      <div
                        key={idx}
                        style={{
                          position: 'relative',
                          width: 48,
                          height: 48,
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: '1px solid var(--border-strong)',
                        }}
                      >
                        <button
                          type="button"
                          title="点击放大查看草稿大图"
                          aria-label={`放大查看待发送草稿图 ${idx + 1}`}
                          onClick={() => setLightboxSrc(src)}
                          style={{
                            padding: 0,
                            border: 'none',
                            background: 'transparent',
                            width: '100%',
                            height: '100%',
                            cursor: 'zoom-in',
                            display: 'block',
                          }}
                        >
                          <img src={src} alt="待发送草稿图" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setWbImages((arr) => arr.filter((_, i) => i !== idx))}
                          style={{
                            position: 'absolute',
                            top: 1,
                            right: 1,
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            border: 'none',
                            background: 'rgba(15,23,42,0.72)',
                            color: '#fff',
                            fontSize: 10,
                            cursor: 'pointer',
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div
                  onDragOver={(e) => {
                    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
                    e.preventDefault();
                    if (!isChatImgDrag) setIsChatImgDrag(true);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setIsChatImgDrag(false);
                    }
                  }}
                  onDrop={(e) => {
                    const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files');
                    setIsChatImgDrag(false);
                    if (!hasFiles) return;
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) void handleAttachWbImages(e.dataTransfer.files);
                  }}
                  style={{
                    border: isChatImgDrag ? '1.5px dashed var(--accent)' : '1px solid var(--border-strong)',
                    borderRadius: 16,
                    padding: '6px 8px 6px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    background: isChatImgDrag ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    transition: 'border-color 140ms var(--ease-out-expo), background-color 140ms var(--ease-out-expo)',
                  }}
                >
                  <button
                    type="button"
                    className="hk-collapse-btn"
                    style={{ width: 28, height: 28, color: 'var(--ink-muted)', borderColor: 'transparent', flexShrink: 0 }}
                    title="上传或粘贴手写草稿/配图"
                    aria-label="上传手写草稿或题目配图"
                    onClick={() => wbImgInputRef.current?.click()}
                    data-testid="wb-upload-image-btn"
                  >
                    📷
                  </button>
                  <input
                    ref={wbImgInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) void handleAttachWbImages(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <textarea
                    ref={wbChatInputRef}
                    rows={1}
                    style={{
                      flex: 1,
                      border: 'none',
                      outline: 'none',
                      resize: 'none',
                      fontSize: 13.5,
                      lineHeight: 1.45,
                      maxHeight: 92,
                      overflowY: 'auto',
                      padding: '4px 0',
                      fontFamily: 'inherit',
                      background: 'transparent',
                      color: 'var(--ink-primary)',
                    }}
                    placeholder={
                      focusedBlock
                        ? `针对「${focusedBlock.heading.slice(0, 12)}」提问或粘贴草稿图…`
                        : classroomRole === 'teaching'
                        ? '输入备课需求或课堂设问（Shift+Enter 换行）…'
                        : '输入追问、算式，或 Ctrl+V 粘贴草稿（Shift+Enter 换行）…'
                    }
                    value={chatInput}
                    onPaste={(e) => {
                      const pasted = extractPastedImageFiles(e);
                      if (pasted.length > 0) {
                        e.preventDefault();
                        void handleAttachWbImages(pasted);
                      }
                    }}
                    onChange={(e) => {
                      setChatInput(e.target.value);
                      e.currentTarget.style.height = 'auto';
                      e.currentTarget.style.height = `${Math.min(92, e.currentTarget.scrollHeight)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        isChatNearBottomRef.current = true;
                        setShowWbJumpBottom(false);
                        if (wbChatInputRef.current) wbChatInputRef.current.style.height = 'auto';
                        handleSendChat();
                      }
                    }}
                    data-testid="wb-chat-textarea"
                  />
                  {hasSpeechRec && (
                    <button
                      type="button"
                      className="hk-collapse-btn"
                      style={{
                        width: 28,
                        height: 28,
                        color: listeningMic ? 'var(--danger)' : 'var(--ink-muted)',
                        borderColor: listeningMic ? 'var(--danger)' : 'transparent',
                      }}
                      title={listeningMic ? '停止语音输入' : '语音提问'}
                      onClick={handleToggleVoiceMic}
                    >
                      🎤
                    </button>
                  )}
                  <button
                    type="button"
                    className={`hk-circle-btn submit ${chatInput.trim() || wbImages.length > 0 ? 'ready' : ''}`}
                    style={{ width: 30, height: 30 }}
                    disabled={(!chatInput.trim() && wbImages.length === 0) || sending}
                    aria-label="发送追问"
                    onClick={handleSendChat}
                  >
                    ↑
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* BOARD MUTATION ERROR / MASTERY NOTICE TOAST */}
      {(boardMutationError || masteryNotice) && (
        <div
          style={{
            position: 'fixed',
            top: 16,
            left: 0,
            right: 0,
            zIndex: 90,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            role={boardMutationError ? 'alert' : 'status'}
            className="hk-stage-swap"
            style={{
              pointerEvents: 'auto',
              background: boardMutationError ? 'var(--seal-soft)' : 'var(--bg-elevated)',
              border: `1px solid ${boardMutationError ? 'var(--seal)' : 'var(--success)'}`,
              color: boardMutationError ? 'var(--seal)' : 'var(--success)',
              borderRadius: 12,
              padding: '8px 14px',
              fontSize: 13,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              boxShadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
              maxWidth: '92vw',
            }}
            data-testid="wb-top-status-toast"
          >
            <span>{boardMutationError || masteryNotice}</span>
            {boardMutationError && (
              <button
                type="button"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--seal)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: '0 2px',
                }}
                onClick={() => setBoardMutationError('')}
                aria-label="关闭错误提示"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      {/* BOARD BLOCK EDITOR MODAL */}
      <Suspense fallback={null}>
        <WhiteboardBlockEditorModal
          open={boardEditorState.open}
          mode={boardEditorState.mode}
          pageIndex={safePageIdx + 1}
          totalPages={pages.length}
          initialBlock={boardEditorState.initialBlock}
          saving={mutatingBoard}
          onClose={() => {
            if (!mutatingBoard) {
              setBoardMutationError('');
              setBoardEditorState((prev) => ({ ...prev, open: false }));
            }
          }}
          onSubmit={handleBoardModalSubmit}
        />
      </Suspense>

      {/* EXIT CONFIRMATION MODAL */}
      {exitMounted && typeof document !== 'undefined' && createPortal(
        <div className={`modal-backdrop ${exitPhase}`} onClick={() => setExitConfirmOpen(false)}>
          <div
            className={`modal-panel ${exitPhase}`}
            role="dialog"
            aria-modal="true"
            aria-label="离开本节白板课堂"
            style={{ maxWidth: 420 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>离开本节白板课堂？</h3>
            <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--ink-muted)' }}>
              你可以直接标记本讲为已掌握并更新学习进度，或仅返回课程空间保留当前进度。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExitConfirmOpen(false)}>
                继续学习
              </button>
              <button type="button" className="btn btn-surface btn-sm" onClick={onExit}>
                返回课程
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleMarkCompleted}>
                标为已掌握并返回
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* WHITEBOARD SETTINGS MODAL */}
      {settingsMounted && typeof document !== 'undefined' && createPortal(
        <div className={`modal-backdrop ${settingsPhase}`} onClick={() => setSettingsOpen(false)}>
          <div
            className={`modal-panel ${settingsPhase}`}
            role="dialog"
            aria-modal="true"
            aria-label="课堂显示与朗读设置"
            style={{ maxWidth: 560 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>课堂显示与朗读设置</h2>
              <button type="button" className="hk-collapse-btn" aria-label="关闭设置" onClick={() => setSettingsOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>白板语音选择</div>
                <div className="hk-wb-grid-2">
                  {VOICE_OPTIONS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className="hk-continue-card"
                      style={{
                        borderColor: voiceId === v.id ? 'var(--accent)' : 'var(--border-hairline)',
                        background: voiceId === v.id ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      }}
                      onClick={() => setVoiceId(v.id)}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--ink-primary)' }}>{v.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>{v.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>
                  <span>朗读语速</span>
                  <span className="mono-num">{speechRate.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min="0.6"
                  max="2.2"
                  step="0.1"
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid var(--border-hairline)' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>板书手写体渲染</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>开启后白板推导采用手写楷体风格</div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${handwritingFont ? 'btn-primary' : 'btn-surface'}`}
                  onClick={() => setHandwritingFont((v) => !v)}
                >
                  {handwritingFont ? '手写体' : '标准体'}
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid var(--border-hairline)' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>白板背景网点</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>辅助板书与图形排版对齐</div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${showDots ? 'btn-primary' : 'btn-surface'}`}
                  onClick={() => setShowDots((v) => !v)}
                >
                  {showDots ? '显示点阵' : '纯色底'}
                </button>
              </div>

              <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-hairline)', fontSize: 12, color: 'var(--ink-muted)', lineHeight: 1.8 }}>
                <div style={{ fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 4 }}>键盘快捷键</div>
                <div>
                  <kbd className="hk-tab-cap">空格</kbd> 播放/暂停 · <kbd className="hk-tab-cap">← / →</kbd> 上一步/下一步 · <kbd className="hk-tab-cap">A</kbd> 荧光批注 · <kbd className="hk-tab-cap">E</kbd> 橡皮擦 · <kbd className="hk-tab-cap">Ctrl+Z</kbd> 撤销 · <kbd className="hk-tab-cap">Ctrl+Shift+Z</kbd> 重做 · <kbd className="hk-tab-cap">L</kbd> 激光笔 · <kbd className="hk-tab-cap">F</kbd> 沉浸全屏 · <kbd className="hk-tab-cap">Esc</kbd> 返回/收起
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ImageLightboxModal
        src={lightboxSrc}
        alt="手写草稿与配图预览"
        onClose={() => setLightboxSrc(null)}
      />
    </div>
  );
};
