import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson, handleSafeDownload, isStaticDemoMode, postSseStream, resolveApiUrl, triggerArtifactDownload, uploadSourceFile } from '../services/api';
import { buildPptSlidesPdfBlob, triggerPdfBlobDownload } from '../utils/pdfExporter';
import { ArtifactItem, PptDeck, PptTheme, TeacherPreferences, TeachingTransferPayload } from '../types';
import {
  applyLiveSvgTextEdits,
  isAbortError,
  resolveSubjectDomainBranch,
  scrollStageToTop,
  smoothScrollBehavior,
  useAnimatedPresence,
  useAutoDismiss,
} from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';
import { neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';
import { AgentStreamTrace } from '../components/AgentStreamTrace';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { DisciplineCascadePicker } from '../components/DisciplineCascadePicker';
import { MathText } from '../components/MathText';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClockTimer,
  IconCloseX,
  IconDownloadBox,
  IconEditPen,
  IconExamPaper,
  IconLessonDoc,
  IconPaletteSwatch,
  IconRefreshSwap,
  IconShieldLock,
  IconSlideDeck,
  IconSpeakerPlay,
  IconStageExpand,
  IconStopSquare,
  IconUploadCloud,
  IconVerifyCheck,
  IconVoiceWave,
  IconWandRefine,
  ThemeMiniSwatch,
} from '../components/EduIcons';

interface PptStudioWorkspaceProps {
  transferPayload: TeachingTransferPayload | null;
  onConsumeTransfer: () => void;
  externalDeckId?: string | null;
  externalSlideNumber?: number | null;
  onConsumeExternalDeck?: () => void;
  onArtifactsChanged: () => void;
  onExportDeckToLesson?: (
    title: string,
    subject: string,
    grade: string,
    material: string,
    domain?: string,
    branch?: string
  ) => void;
  onCreateQuizFromDeck?: (
    topics: string[],
    subject?: string,
    gradeLevel?: string
  ) => Promise<void> | void;
}

function formatDeckForLesson(deck: PptDeck): string {
  const lines = [`课件课题：《${deck.title}》（${deck.subject} · ${deck.grade_level}）`];
  for (const sl of deck.slides || []) {
    lines.push(`第 ${sl.slide_number} 页【${sl.title}】：${sl.subtitle || sl.takeaway || ''}`);
    if (sl.speaker_notes) {
      lines.push(`  讲解要点：${sl.speaker_notes.slice(0, 140)}`);
    }
  }
  return lines.join('\n').slice(0, 2600);
}

const PPT_PRESETS = [
  { label: '高二数学·导数几何意义', domainId: 'math', branch: '初等与高中数学', subject: '高中数学', grade: '高二年级', title: '导数的几何意义与切线求解策略', themeId: 'porcelain_daylight' },
  { label: '数智交叉·凸函数与梯度下降', domainId: 'cs_ai', branch: '机器学习与优化基础', subject: '人工智能数学基础', grade: '本科/研究生', title: '凸损失地形、梯度下降与矩阵奇异值分解', themeId: 'math_for_ai' },
  { label: '随机过程·马尔可夫链与布朗运动', domainId: 'math', branch: '概率论与数理统计', subject: '应用概率与随机过程', grade: '大学数学', title: '条件期望、马尔可夫转移与布朗运动导引', themeId: 'azure_scholar' },
  { label: '跨学科项目·传染病增长防控', domainId: 'interdisciplinary', branch: '数学×生态×公卫（动力学建模）', subject: '跨学科项目式学习', grade: '高中/大学通识', title: '受限增长动力学与公共卫生干预阈值', themeId: 'emerald_chalkboard' },
];

const PPT_REGEN_PRESETS = [
  '精简字数突出结论',
  '改为左右对比卡',
  '补充典型例题步骤',
  '强化易错反例警示',
];

const EDITORIAL_THEME_IDS = new Set(['porcelain_daylight', 'math_for_ai', 'emerald_chalkboard', 'warm_academy']);

const ELEMENT_ROLE_ZH: Record<string, string> = {
  title: '主标题',
  subtitle: '副标题',
  kicker: '眉题标签',
  card: '要点卡片',
  body: '正文内容',
  callout: '重点提示',
  step: '步骤卡片',
  metric: '关键指标',
  caption: '图注说明',
  footer: '页脚注释',
};

function getReadableElementLabel(
  textId: string,
  items: { id: string; role: string; text: string }[]
): string {
  const hit = items.find((x) => x.id === textId);
  if (hit) {
    return ELEMENT_ROLE_ZH[hit.role] || '画布文本';
  }
  if (textId.includes('title')) return '主标题';
  if (textId.includes('sub')) return '副标题';
  if (textId.includes('card')) return '要点卡片';
  return '画布文本';
}

export const PptStudioWorkspace: React.FC<PptStudioWorkspaceProps> = ({
  transferPayload,
  onConsumeTransfer,
  externalDeckId,
  externalSlideNumber = null,
  onConsumeExternalDeck,
  onArtifactsChanged,
  onExportDeckToLesson,
  onCreateQuizFromDeck,
}) => {
  const [creatingDeckQuiz, setCreatingDeckQuiz] = useState(false);
  const [themes, setThemes] = useState<PptTheme[]>([]);
  const [voices, setVoices] = useState<{ id: string; label: string }[]>([]);
  const [decks, setDecks] = useState<PptDeck[]>([]);
  const [activeDeck, setActiveDeck] = useState<PptDeck | null>(null);
  const [loadingDecks, setLoadingDecks] = useState(true);
  const [showExtraThemes, setShowExtraThemes] = useState(false);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<'text' | 'notes' | 'regen'>('text');

  // Generation form state
  const [domainId, setDomainId] = useState('math');
  const [branch, setBranch] = useState('初等与高中数学');
  const [title, setTitle] = useState('导数的几何意义与切线求解策略');
  const [subject, setSubject] = useState('高中数学');
  const [gradeLevel, setGradeLevel] = useState('高二年级');
  const [selectedTheme, setSelectedTheme] = useState('porcelain_daylight');
  const [slideCount, setSlideCount] = useState(6);
  const [sourceMaterial, setSourceMaterial] = useState('');
  const [uploadedName, setUploadedName] = useState('');
  const [uploadingSource, setUploadingSource] = useState(false);
  const [focusStage, setFocusStage] = useState(false);

  // Stream & edit state
  const [isStreaming, setIsStreaming] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [thinkingText, setThinkingText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [stopNote, setStopNote] = useState('');
  const streamAbortRef = useRef<AbortController | null>(null);

  // Inline SVG text editing state (multi-field map prevents switching elements from discarding unsaved edits)
  const [selectedTextId, setSelectedTextId] = useState<string>('');
  const [slideEditsMap, setSlideEditsMap] = useState<Record<string, string>>({});
  const [editNotesValue, setEditNotesValue] = useState<string>('');
  const [fontScale, setFontScale] = useState<number>(1.0);
  const [draftSlideKey, setDraftSlideKey] = useState<string>('');
  const [savingSlide, setSavingSlide] = useState(false);
  const [switchingTheme, setSwitchingTheme] = useState(false);
  const [regenInstruction, setRegenInstruction] = useState('强化典型例题易错提醒，并用直观比喻精简投影文字');
  const [regenerating, setRegenerating] = useState(false);
  const [reillustrating, setReillustrating] = useState(false);

  // TTS & Presenter view
  const [selectedVoice, setSelectedVoice] = useState('zh-CN-XiaoxiaoNeural');
  const [narrating, setNarrating] = useState(false);
  const [audioArtifact, setAudioArtifact] = useState<ArtifactItem | null>(null);
  const [presenterMode, setPresenterMode] = useState(false);
  const [pureFullStage, setPureFullStage] = useState(false);
  const [laserActive, setLaserActive] = useState(false);
  const laserDotRef = useRef<HTMLSpanElement | null>(null);
  const { mounted: presenterMounted, phase: presenterPhase } = useAnimatedPresence(presenterMode);
  const [browserSpeaking, setBrowserSpeaking] = useState(false);
  const [timerPaused, setTimerPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [undoElapsedSec, setUndoElapsedSec] = useState<number | null>(null);
  const [targetSec, setTargetSec] = useState<number>(900);
  const [notesFontSize, setNotesFontSize] = useState<15.5 | 18.5 | 22>(18.5);
  const [archiveQuery, setArchiveQuery] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [pendingSwitchDeck, setPendingSwitchDeck] = useState<PptDeck | null>(null);
  const [pendingSlideIdx, setPendingSlideIdx] = useState<number | null>(null);
  const [structuringSlide, setStructuringSlide] = useState(false);
  const [confirmDeleteSlide, setConfirmDeleteSlide] = useState(false);
  useAutoDismiss(confirmDeleteSlide, () => setConfirmDeleteSlide(false), 3800);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const presenterBtnRef = useRef<HTMLButtonElement | null>(null);
  const inlineTextEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const thumbRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const hasSelectedDeckRef = useRef(false);
  const userTouchedFormRef = useRef(Boolean(transferPayload));
  useAutoDismiss(toastMsg, () => setToastMsg(''), 4000);
  useAutoDismiss(stopNote, () => setStopNote(''), 3600);
  useAutoDismiss(undoElapsedSec !== null ? String(undoElapsedSec) : null, () => setUndoElapsedSec(null), 4500);

  useEffect(() => {
    const applyPrefs = (prefs?: Partial<TeacherPreferences>) => {
      if (!prefs || userTouchedFormRef.current) return;
      if (prefs.preferred_grade) setGradeLevel(prefs.preferred_grade);
      if (prefs.preferred_slide_count) {
        const sc = Number(prefs.preferred_slide_count);
        if (Number.isFinite(sc) && sc >= 5 && sc <= 8) setSlideCount(sc);
      }
      if (prefs.preferred_theme) {
        setSelectedTheme(prefs.preferred_theme);
      }
      if (prefs.preferred_subject) {
        setSubject(prefs.preferred_subject);
        const hit = resolveSubjectDomainBranch(prefs.preferred_subject);
        if (hit) {
          setDomainId(hit.domainId);
          setBranch(hit.branch);
          const pr = PPT_PRESETS.find((p) => p.domainId === hit.domainId);
          if (pr) setTitle(pr.title);
        }
      }
    };
    if (!transferPayload) {
      apiJson<{ preferences?: Partial<TeacherPreferences> }>('/api/agent/memory')
        .then((res) => applyPrefs(res.preferences))
        .catch(() => {});
    }
    const onPrefsUpdated = (ev: Event) => {
      applyPrefs((ev as CustomEvent<Partial<TeacherPreferences>>).detail);
    };
    window.addEventListener('eduforge:prefs-updated', onPrefsUpdated);
    return () => window.removeEventListener('eduforge:prefs-updated', onPrefsUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      const c = streamAbortRef.current;
      streamAbortRef.current = null;
      c?.abort();
    };
  }, []);

  const loadInitial = async () => {
    try {
      const [thRes, dkRes] = await Promise.all([
        apiJson<{ themes: PptTheme[]; voices: { id: string; label: string }[] }>('/api/ppt/themes'),
        apiJson<{ decks: PptDeck[] }>('/api/ppt/decks'),
      ]);
      setThemes(thRes.themes);
      setVoices(thRes.voices);
      setDecks(dkRes.decks);
      if (!activeDeck && !externalDeckId && !hasSelectedDeckRef.current && dkRes.decks.length > 0) {
        setActiveDeck(dkRes.decks[0]);
        setSelectedTheme(dkRes.decks[0].theme_id || 'porcelain_daylight');
        setActiveSlideIdx(0);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载课件工作台数据失败');
    } finally {
      setLoadingDecks(false);
    }
  };

  useEffect(() => {
    void loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!externalDeckId) return;
    hasSelectedDeckRef.current = true;
    apiJson<{ decks: PptDeck[] }>('/api/ppt/decks')
      .then((dkRes) => {
        setDecks(dkRes.decks);
        const found = dkRes.decks.find((d) => d.id === externalDeckId);
        if (found) {
          const prevCtrl = streamAbortRef.current;
          streamAbortRef.current = null;
          prevCtrl?.abort();
          setIsStreaming(false);
          setStopNote('');
          hasSelectedDeckRef.current = true;
          setActiveDeck(found);
          setSelectedTheme(found.theme_id || 'porcelain_daylight');
          const targetIdx =
            externalSlideNumber && externalSlideNumber >= 1
              ? Math.min(Math.max(0, found.slides.length - 1), externalSlideNumber - 1)
              : 0;
          setActiveSlideIdx(targetIdx);
          setAudioArtifact(null);
          setPendingSwitchDeck(null);
          setPendingSlideIdx(null);
          setToastMsg('');
          setErrorMsg('');
          setMobilePane('stage');
          scrollStageToTop(stageRef.current);
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : '加载指定课件失败');
      })
      .finally(() => onConsumeExternalDeck?.());
  }, [externalDeckId, externalSlideNumber, onConsumeExternalDeck]);

  useEffect(() => {
    if (transferPayload && transferPayload.target_tab === 'ppt') {
      userTouchedFormRef.current = true;
      setTitle(transferPayload.title);
      setSubject(transferPayload.subject);
      setGradeLevel(transferPayload.grade_level);
      if (transferPayload.domain) setDomainId(transferPayload.domain);
      if (transferPayload.branch) setBranch(transferPayload.branch);
      setSourceMaterial(transferPayload.context_summary);
      setErrorMsg('');
      setToastMsg('');
      setMobilePane('input');
      onConsumeTransfer();
    }
  }, [transferPayload, onConsumeTransfer]);

  const [mobilePane, setMobilePane] = useState<'stage' | 'input'>('stage');
  const [draggingSource, setDraggingSource] = useState(false);

  const currentSlide = activeDeck?.slides[activeSlideIdx] || null;
  const currentSlideKey = activeDeck && currentSlide ? `${activeDeck.id}:${currentSlide.slide_number}` : '';
  const currentEditValue = selectedTextId ? (slideEditsMap[selectedTextId] ?? '') : '';

  const isSlideDirty = useMemo(() => {
    if (!currentSlide || !currentSlideKey || draftSlideKey !== currentSlideKey) return false;
    const anyTextChanged = currentSlide.editable_texts.some(
      (t) => (slideEditsMap[t.id] ?? t.text) !== t.text
    );
    const origNotes = currentSlide.speaker_notes || '';
    return anyTextChanged || editNotesValue !== origNotes || fontScale !== 1.0;
  }, [currentSlide, currentSlideKey, draftSlideKey, slideEditsMap, editNotesValue, fontScale]);

  const livePreviewSvgCode = useMemo(() => {
    if (!currentSlide) return '';
    if (!currentSlideKey || draftSlideKey !== currentSlideKey) return currentSlide.svg_code;
    const dirtyEdits: Record<string, string> = {};
    for (const item of currentSlide.editable_texts) {
      const nextVal = slideEditsMap[item.id] ?? item.text;
      if (nextVal !== item.text || (fontScale !== 1.0 && item.id === selectedTextId)) {
        dirtyEdits[item.id] = nextVal;
      }
    }
    if (Object.keys(dirtyEdits).length === 0) {
      return currentSlide.svg_code;
    }
    return applyLiveSvgTextEdits(currentSlide.svg_code, dirtyEdits, fontScale);
  }, [currentSlide, currentSlideKey, draftSlideKey, slideEditsMap, fontScale, selectedTextId]);

  const requestSwitchSlide = (nextIdx: number) => {
    if (!activeDeck) return;
    const bounded = Math.max(0, Math.min(activeDeck.slides.length - 1, nextIdx));
    if (bounded === activeSlideIdx) return;
    if (isSlideDirty) {
      setPendingSlideIdx(bounded);
      return;
    }
    setPendingSlideIdx(null);
    setActiveSlideIdx(bounded);
  };

  const applySwitchDeck = (d: PptDeck) => {
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    setIsStreaming(false);
    setStopNote('');
    hasSelectedDeckRef.current = true;
    setActiveDeck(d);
    setSelectedTheme(d.theme_id || 'porcelain_daylight');
    setActiveSlideIdx(0);
    setAudioArtifact(null);
    setToastMsg('');
    setErrorMsg('');
    setPendingSwitchDeck(null);
    setPendingSlideIdx(null);
    setMobilePane('stage');
    scrollStageToTop(stageRef.current);
  };

  useEffect(() => {
    if (!currentSlide || !activeDeck) return;
    setEditNotesValue(currentSlide.speaker_notes || '');
    const initMap: Record<string, string> = {};
    for (const item of currentSlide.editable_texts) {
      initMap[item.id] = item.text;
    }
    setSlideEditsMap(initMap);
    const firstEditable = currentSlide.editable_texts.find((t) => t.role === 'title') || currentSlide.editable_texts[0];
    setSelectedTextId((prev) =>
      prev && currentSlide.editable_texts.some((t) => t.id === prev)
        ? prev
        : firstEditable
        ? firstEditable.id
        : ''
    );
    setFontScale(1.0);
    setConfirmDeleteSlide(false);
    setDraftSlideKey(`${activeDeck.id}:${currentSlide.slide_number}`);
  }, [activeDeck?.id, activeSlideIdx, currentSlide]);

  useEffect(() => {
    thumbRefs.current[activeSlideIdx]?.scrollIntoView({
      behavior: smoothScrollBehavior(),
      block: 'nearest',
      inline: 'nearest',
    });
  }, [activeSlideIdx]);

  const speechState = useNeuralSpeech();
  const isPptSpeaking =
    speechState.status !== 'idle' && Boolean(speechState.activeKey?.startsWith('ppt:slide:'));

  useEffect(() => {
    neuralSpeech.stopIfKeyPrefix('ppt:slide:');
    setBrowserSpeaking(false);
  }, [activeSlideIdx, presenterMode, activeDeck?.id]);

  useEffect(() => {
    return () => {
      neuralSpeech.stopIfKeyPrefix('ppt:slide:');
    };
  }, []);

  useEffect(() => {
    if (!presenterMode || !activeDeck) return;
    const timer = window.setInterval(() => {
      if (!timerPaused) setElapsedSec((s) => s + 1);
    }, 1000);
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[data-testid="command-palette-modal"]')) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      const isTypingField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);
      const isInteractiveButton =
        tag === 'button' || tag === 'a' || Boolean(target?.closest('button, a'));

      if (isTypingField) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setPresenterMode(false);
          window.requestAnimationFrame(() => presenterBtnRef.current?.focus());
        }
        return;
      }

      if (
        e.key === 'ArrowRight' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageDown' ||
        (e.key === ' ' && !isInteractiveButton)
      ) {
        e.preventDefault();
        setActiveSlideIdx((i) => Math.min(activeDeck.slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        setActiveSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveSlideIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveSlideIdx(Math.max(0, activeDeck.slides.length - 1));
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setTimerPaused((p) => !p);
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setLaserActive((v) => !v);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setPureFullStage((v) => !v);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setPresenterMode(false);
        window.requestAnimationFrame(() => presenterBtnRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [presenterMode, activeDeck, timerPaused]);

  useEffect(() => {
    if (presenterMode || !activeDeck) return;
    const onStageKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop, .drawer-backdrop')) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      const isField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);
      if (e.key === 'Escape' && !isField) {
        if (confirmDeleteSlide) {
          e.preventDefault();
          setConfirmDeleteSlide(false);
          return;
        }
        if (focusStage && pendingSlideIdx === null && !pendingSwitchDeck) {
          e.preventDefault();
          setFocusStage(false);
          return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isField) {
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        setPureFullStage(true);
        setLaserActive(true);
        setPresenterMode(true);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        requestSwitchSlide(activeSlideIdx + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        requestSwitchSlide(activeSlideIdx - 1);
      }
    };
    window.addEventListener('keydown', onStageKey);
    return () => window.removeEventListener('keydown', onStageKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenterMode, activeDeck, activeSlideIdx, isSlideDirty, focusStage, confirmDeleteSlide, pendingSlideIdx, pendingSwitchDeck]);

  const handleBrowserSpeak = () => {
    const rawNotes =
      editNotesValue ||
      activeDeck?.slides[activeSlideIdx]?.speaker_notes ||
      activeDeck?.title ||
      '试讲示范文稿';
    setBrowserSpeaking(!isPptSpeaking);
    neuralSpeech.toggle({
      key: `ppt:slide:${activeDeck?.id || 'deck'}:${activeSlideIdx}`,
      title: `课件第 ${activeSlideIdx + 1} 页试讲示范`,
      text: latexToSpokenZh(rawNotes) || rawNotes,
    });
  };

  const ingestPptSourceFile = async (file: File) => {
    setErrorMsg('');
    setUploadingSource(true);
    try {
      const res = await uploadSourceFile(file);
      setUploadedName(res.filename);
      setSourceMaterial(res.markdown_full);
      setToastMsg(`已解析参考资料《${res.filename}》（${res.char_count} 字符）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文档上传失败');
    } finally {
      setUploadingSource(false);
    }
  };

  const handleUploadSource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await ingestPptSourceFile(file);
  };

  const handleGenerateDeck = async () => {
    if (!title.trim() || isStreaming) return;
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setMobilePane('stage');
    scrollStageToTop(stageRef.current);
    setIsStreaming(true);
    setStageMsg('正在规划课件结构与版式…');
    setThinkingText('');
    setErrorMsg('');
    setStopNote('');
    setToastMsg('');
    setAudioArtifact(null);

    try {
      await postSseStream<{ deck: PptDeck; artifact: ArtifactItem }>(
        '/api/ppt/generate',
        {
          title,
          subject,
          grade_level: gradeLevel,
          domain: domainId,
          branch,
          theme_id: selectedTheme,
          slide_count: slideCount,
          source_material: sourceMaterial,
        },
        {
          onStage: (_, msg) => {
            if (streamAbortRef.current === controller) setStageMsg(msg);
          },
          onThinking: (d) => {
            if (streamAbortRef.current === controller) setThinkingText((p) => p + d);
          },
          onResult: (data) => {
            if (streamAbortRef.current !== controller) return;
            hasSelectedDeckRef.current = true;
            setActiveDeck(data.deck);
            setActiveSlideIdx(0);
            setPendingSwitchDeck(null);
            setPendingSlideIdx(null);
            setDecks((prev) => [data.deck, ...prev]);
            setToastMsg(`课件已生成，共 ${data.deck.slides.length} 页，可在右侧直接修改文本与备注。`);
            onArtifactsChanged();
          },
          onError: (msg) => {
            if (streamAbortRef.current === controller) setErrorMsg(msg);
          },
        },
        controller.signal
      );
    } catch (err) {
      if (streamAbortRef.current === controller) {
        if (isAbortError(err)) {
          setErrorMsg('');
          setStopNote('已停止本次课件生成，原有课件与左侧参数保持不变。');
        } else {
          setErrorMsg(err instanceof Error ? err.message : '生成失败');
        }
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const cycleEditableTextItem = (delta: -1 | 1) => {
    if (!currentSlide || currentSlide.editable_texts.length < 2) return;
    const list = currentSlide.editable_texts;
    const curIdx = Math.max(0, list.findIndex((t) => t.id === selectedTextId));
    const nextIdx = (curIdx + delta + list.length) % list.length;
    setSelectedTextId(list[nextIdx].id);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentSlide) return;
    const target = e.target as Element | null;
    const textNode = target?.closest('text[id]');
    if (!textNode) return;
    const tid = textNode.getAttribute('id') || '';
    const found = currentSlide.editable_texts.find((item) => item.id === tid);
    if (found) {
      setSelectedTextId(found.id);
      setInspectorTab('text');
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!currentSlide) return;
    const target = e.target as Element | null;
    const textNode = target?.closest('text[id]');
    if (!textNode) return;
    const tid = textNode.getAttribute('id') || '';
    const found = currentSlide.editable_texts.find((item) => item.id === tid);
    if (found) {
      setSelectedTextId(found.id);
      setInspectorTab('text');
      window.requestAnimationFrame(() => {
        const el = inlineTextEditorRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      });
    }
  };

  const handleSaveInlineEdit = async () => {
    if (!activeDeck || !currentSlide) return false;
    setSavingSlide(true);
    setToastMsg('');
    setErrorMsg('');
    try {
      const edits: Record<string, string> = {};
      for (const item of currentSlide.editable_texts) {
        const nextVal = slideEditsMap[item.id] ?? item.text;
        if (nextVal !== item.text || (fontScale !== 1.0 && item.id === selectedTextId)) {
          edits[item.id] = nextVal;
        }
      }
      const res = await apiJson<{ slides: PptDeck['slides']; pptx_audit: PptDeck['pptx_audit']; edit_count: number }>(
        `/api/ppt/decks/${activeDeck.id}/slides/${currentSlide.slide_number}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            edits,
            speaker_notes: editNotesValue,
            font_scale: fontScale,
          }),
        }
      );
      const updatedDeck = { ...activeDeck, slides: res.slides, pptx_audit: res.pptx_audit, edit_count: res.edit_count };
      setActiveDeck(updatedDeck);
      setDecks((prev) => prev.map((d) => (d.id === updatedDeck.id ? updatedDeck : d)));
      setFontScale(1.0);
      setToastMsg(`第 ${currentSlide.slide_number} 页修改已保存。`);
      onArtifactsChanged();
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存本页修改失败');
      return false;
    } finally {
      setSavingSlide(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeDeck && currentSlide && isSlideDirty && !savingSlide) {
          e.preventDefault();
          void handleSaveInlineEdit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDeck, currentSlide, isSlideDirty, savingSlide, selectedTextId, slideEditsMap, editNotesValue, fontScale]);

  const handleSwitchTheme = async (themeId: string) => {
    if (!activeDeck || switchingTheme) return;
    if (isSlideDirty) {
      const saved = await handleSaveInlineEdit();
      if (!saved) return;
    }
    setSwitchingTheme(true);
    setToastMsg('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ theme_id: string; slides: PptDeck['slides']; pptx_audit: PptDeck['pptx_audit'] }>(
        `/api/ppt/decks/${activeDeck.id}/theme`,
        { method: 'POST', body: JSON.stringify({ theme_id: themeId }) }
      );
      setSelectedTheme(res.theme_id);
      setActiveDeck((prev) =>
        prev
          ? { ...prev, theme_id: res.theme_id, slides: res.slides, pptx_audit: res.pptx_audit }
          : prev
      );
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeck.id
            ? { ...d, theme_id: res.theme_id, slides: res.slides, pptx_audit: res.pptx_audit }
            : d
        )
      );
      setToastMsg('主题已切换并更新课件文件。');
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换主题失败');
    } finally {
      setSwitchingTheme(false);
    }
  };

  const handleRegenerateSlide = async () => {
    if (!activeDeck || !currentSlide || !regenInstruction.trim()) return;
    if (isSlideDirty) {
      const saved = await handleSaveInlineEdit();
      if (!saved) return;
    }
    setRegenerating(true);
    setToastMsg('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ slides: PptDeck['slides']; pptx_audit: PptDeck['pptx_audit'] }>(
        `/api/ppt/decks/${activeDeck.id}/slides/${currentSlide.slide_number}/regenerate`,
        { method: 'POST', body: JSON.stringify({ instruction: regenInstruction }) }
      );
      setActiveDeck((prev) =>
        prev ? { ...prev, slides: res.slides, pptx_audit: res.pptx_audit } : prev
      );
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeck.id ? { ...d, slides: res.slides, pptx_audit: res.pptx_audit } : d
        )
      );
      setToastMsg(`第 ${currentSlide.slide_number} 页已更新。`);
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '单页重构失败');
    } finally {
      setRegenerating(false);
    }
  };

  const handleReillustrateSlide = async () => {
    if (!activeDeck || !currentSlide || reillustrating || savingSlide) return;
    if (isSlideDirty) {
      const saved = await handleSaveInlineEdit();
      if (!saved) return;
    }
    setReillustrating(true);
    setToastMsg('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ slides: PptDeck['slides']; art_label?: string; pptx_audit: PptDeck['pptx_audit']; edit_count?: number }>(
        `/api/ppt/decks/${activeDeck.id}/slides/${currentSlide.slide_number}/reillustrate`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setActiveDeck((prev) =>
        prev
          ? {
              ...prev,
              slides: res.slides,
              pptx_audit: res.pptx_audit,
              edit_count: res.edit_count ?? prev.edit_count + 1,
            }
          : prev
      );
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeck.id
            ? {
                ...d,
                slides: res.slides,
                pptx_audit: res.pptx_audit,
                edit_count: res.edit_count ?? d.edit_count + 1,
              }
            : d
        )
      );
      setToastMsg(`第 ${currentSlide.slide_number} 页已更换视觉艺术配图（${res.art_label || '知学艺术画幅'}）。`);
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换配图失败');
    } finally {
      setReillustrating(false);
    }
  };

  const handleDeckStructureChange = async (
    nextSlides: PptDeck['slides'],
    nextIdx: number,
    toastLabel: string
  ) => {
    if (!activeDeck || structuringSlide || savingSlide) return;
    if (isSlideDirty) {
      const saved = await handleSaveInlineEdit();
      if (!saved) return;
    }
    setStructuringSlide(true);
    setConfirmDeleteSlide(false);
    setToastMsg('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ slides: PptDeck['slides']; pptx_audit: PptDeck['pptx_audit']; edit_count?: number }>(
        `/api/ppt/decks/${activeDeck.id}/structure`,
        {
          method: 'PUT',
          body: JSON.stringify({ slides: nextSlides }),
        }
      );
      const safeIdx = Math.max(0, Math.min(res.slides.length - 1, nextIdx));
      const updatedDeck = {
        ...activeDeck,
        slides: res.slides,
        pptx_audit: res.pptx_audit,
        edit_count: res.edit_count ?? (activeDeck.edit_count || 0) + 1,
      };
      setActiveDeck(updatedDeck);
      setDecks((prev) => prev.map((d) => (d.id === updatedDeck.id ? updatedDeck : d)));
      setPendingSlideIdx(null);
      setActiveSlideIdx(safeIdx);
      setToastMsg(toastLabel);
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '调整页面结构失败');
    } finally {
      setStructuringSlide(false);
    }
  };

  const handleSynthesizeNarration = async () => {
    if (!activeDeck || narrating || savingSlide) return;
    if (isSlideDirty) {
      const ok = await handleSaveInlineEdit();
      if (!ok) return;
    }
    setNarrating(true);
    setToastMsg('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ audio_artifact: ArtifactItem }>(
        `/api/ppt/decks/${activeDeck.id}/narrate`,
        { method: 'POST', body: JSON.stringify({ voice: selectedVoice }) }
      );
      setAudioArtifact(res.audio_artifact);
      setActiveDeck((prev) =>
        prev ? { ...prev, audio_artifact_id: res.audio_artifact.id } : prev
      );
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeck.id ? { ...d, audio_artifact_id: res.audio_artifact.id } : d
        )
      );
      setToastMsg('试讲示范语音已合成完成。');
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '语音合成失败');
    } finally {
      setNarrating(false);
    }
  };

  const downloadPptxUrl = activeDeck?.pptx_artifact_id ? `/api/artifacts/${activeDeck.pptx_artifact_id}/download` : '';
  const audioUrl = audioArtifact?.download_url || (activeDeck?.audio_artifact_id ? `/api/artifacts/${activeDeck.audio_artifact_id}/download` : '');

  return (
    <>
      {!focusStage && (
        <div className="mobile-tutor-toggle no-print" data-testid="ppt-mobile-pane-toggle">
          <div
            className="hk-segmented"
            role="tablist"
            aria-label="课件画布与设定切换"
            style={{ width: '100%', '--seg-count': 2, '--seg-index': mobilePane === 'stage' ? 0 : 1 } as React.CSSProperties}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const next = mobilePane === 'stage' ? 'input' : 'stage';
              setMobilePane(next);
              const container = e.currentTarget;
              window.requestAnimationFrame(() => {
                container.querySelector<HTMLButtonElement>(`[data-ppt-pane="${next}"]`)?.focus();
              });
            }}
          >
            <button
              type="button"
              role="tab"
              data-ppt-pane="stage"
              aria-selected={mobilePane === 'stage'}
              tabIndex={mobilePane === 'stage' ? 0 : -1}
              className={`hk-segmented-btn ${mobilePane === 'stage' ? 'active' : ''}`}
              style={{ padding: '6px 10px', fontSize: 12.5 }}
              onClick={() => setMobilePane('stage')}
            >
              课件画布与修改{isSlideDirty ? ' ●' : ''}
            </button>
            <button
              type="button"
              role="tab"
              data-ppt-pane="input"
              aria-selected={mobilePane === 'input'}
              tabIndex={mobilePane === 'input' ? 0 : -1}
              className={`hk-segmented-btn tabular-nums ${mobilePane === 'input' ? 'active' : ''}`}
              style={{ padding: '6px 10px', fontSize: 12.5 }}
              onClick={() => setMobilePane('input')}
            >
              {`生成设定与课件库 (${decks.length})`}
            </button>
          </div>
        </div>
      )}

      <div className="desk-split" style={focusStage ? { gridTemplateColumns: '1fr' } : undefined}>
      {/* Left Intent Column */}
      {!focusStage && (
      <div className={`pane-intent ${mobilePane === 'input' ? '' : 'mobile-hidden-pane'}`}>
        <div className="pane-intent-scroll">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <h2 className="serif-heading" style={{ margin: 0, fontSize: 16.5 }}>课件生成设定</h2>
              <span className="stamp-badge stamp-accent">可编辑形状</span>
            </div>
            <div className="preset-strip">
              {PPT_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="preset-chip"
                  onClick={() => {
                    userTouchedFormRef.current = true;
                    setDomainId(p.domainId);
                    setBranch(p.branch);
                    setSubject(p.subject);
                    setGradeLevel(p.grade);
                    setTitle(p.title);
                    if (p.themeId) setSelectedTheme(p.themeId);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pane-section-div">
            <label className="field-label">课件课题</label>
            <input
              className="input"
              value={title}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setTitle(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleGenerateDeck();
                }
              }}
              data-testid="ppt-title-input"
            />
          </div>

          <DisciplineCascadePicker
            domainId={domainId}
            branch={branch}
            subject={subject}
            gradeLevel={gradeLevel}
            onChange={(next) => {
              userTouchedFormRef.current = true;
              setDomainId(next.domainId);
              setBranch(next.branch);
              setSubject(next.subject);
              setGradeLevel(next.gradeLevel);
              if (next.domainId === 'cs_ai') {
                setSelectedTheme('math_for_ai');
              }
            }}
          />

          <div>
            <label className="field-label">页数</label>
            <select
              className="select"
              value={slideCount}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setSlideCount(Number(e.target.value));
              }}
            >
              <option value={5}>5 页 · 精炼微格</option>
              <option value={6}>6 页 · 标准试讲</option>
              <option value={7}>7 页 · 数形增强</option>
              <option value={8}>8 页 · 完整新授</option>
            </select>
          </div>

          <div
            onDragOver={(e) => {
              if (!e.dataTransfer?.types?.includes('Files')) return;
              e.preventDefault();
              if (!draggingSource) setDraggingSource(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDraggingSource(false);
              }
            }}
            onDrop={(e) => {
              if (!e.dataTransfer?.files?.length) return;
              e.preventDefault();
              setDraggingSource(false);
              const f = e.dataTransfer.files[0];
              if (f && !uploadingSource) void ingestPptSourceFile(f);
            }}
          >
            <label className="field-label">参考资料（点击上传或直接拖入文件）</label>
            <label
              className="btn btn-surface btn-sm"
              style={{
                width: '100%',
                cursor: 'pointer',
                ...(draggingSource
                  ? { borderColor: 'var(--accent)', borderStyle: 'dashed', background: 'var(--accent-soft)' }
                  : null),
              }}
              data-testid="ppt-upload-dropzone"
            >
              <IconUploadCloud size={14} />
              {uploadingSource
                ? '正在解析资料…'
                : draggingSource
                ? '松开鼠标即可导入参考资料…'
                : uploadedName
                ? `已导入：${uploadedName}`
                : '上传或拖入参考资料'}
              <input
                type="file"
                hidden
                disabled={uploadingSource}
                accept=".pdf,.docx,.pptx,.tex,.latex,.html,.zip,.md,.txt"
                onClick={(e) => {
                  (e.currentTarget as HTMLInputElement).value = '';
                }}
                onChange={handleUploadSource}
              />
            </label>
            {sourceMaterial && (
              <div className="callout-pedagogy" style={{ fontSize: 11.5, marginTop: 6, padding: '6px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>已导入参考内容（{sourceMaterial.length} 字）</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0 6px', fontSize: 11 }}
                  onClick={() => {
                    setSourceMaterial('');
                    setUploadedName('');
                  }}
                >
                  × 移除
                </button>
              </div>
            )}
          </div>

          <div className="pane-section-div">
            <div className="tabular-nums" style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: 'var(--ink-muted)' }}>
              我的课件 ({decks.length})
            </div>
            {pendingSwitchDeck && (
              <div className="callout-warn hk-stage-swap" style={{ marginBottom: 8, fontSize: 12, padding: '8px 10px' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>本页文字或讲稿尚未保存，如何处理？</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={savingSlide}
                    onClick={async () => {
                      const target = pendingSwitchDeck;
                      const ok = await handleSaveInlineEdit();
                      if (ok && target) applySwitchDeck(target);
                    }}
                  >
                    保存并切换
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => applySwitchDeck(pendingSwitchDeck)}
                  >
                    放弃修改
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPendingSwitchDeck(null)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            {decks.length >= 5 && (
              <div className="hk-input-clear-wrap" style={{ marginBottom: 6 }}>
                <input
                  className="input"
                  style={{ height: 30, fontSize: 12, paddingLeft: 10, paddingRight: 26, borderRadius: 8 }}
                  placeholder="筛选历史课件…"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && archiveQuery && !e.nativeEvent.isComposing) {
                      e.stopPropagation();
                      setArchiveQuery('');
                    }
                  }}
                  data-testid="ppt-archive-filter"
                />
                {archiveQuery && (
                  <button
                    type="button"
                    className="hk-input-clear-btn"
                    aria-label="清空课件筛选"
                    onClick={() => setArchiveQuery('')}
                  >
                    ×
                  </button>
                )}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 170, overflowY: 'auto' }}>
              {(() => {
                const filteredDecks = decks.filter(
                  (d) => !archiveQuery.trim() || `${d.title} ${d.subject}`.toLowerCase().includes(archiveQuery.trim().toLowerCase())
                );
                if (archiveQuery.trim() && filteredDecks.length === 0) {
                  return (
                    <div style={{ padding: '8px 4px', fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
                      未匹配到相关归档记录
                    </div>
                  );
                }
                return filteredDecks.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`spine-item ${activeDeck?.id === d.id ? 'active' : ''}`}
                  style={{ padding: '7px 10px' }}
                  onClick={() => {
                    if (activeDeck?.id === d.id) return;
                    if (isSlideDirty) {
                      setPendingSwitchDeck(d);
                      return;
                    }
                    applySwitchDeck(d);
                  }}
                >
                  <span className="spine-item-text" style={{ fontSize: 12.5 }}>{d.title}</span>{' '}
                  <span className="spine-count">{d.slides.length} 页</span>
                </button>
              ));
              })()}
            </div>
          </div>
        </div>

        <div className="pane-sticky-cta">
          {isStreaming ? (
            <button
              type="button"
              className="btn btn-danger-soft"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={() => streamAbortRef.current?.abort()}
              data-testid="btn-stop-ppt"
            >
              <IconStopSquare size={12} /> 停止生成
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={handleGenerateDeck}
              disabled={!title.trim()}
              data-testid="btn-generate-ppt"
            >
              <IconSlideDeck size={15} />
              生成课件
            </button>
          )}
        </div>
      </div>
      )}

      {/* Right Stage: Keynote Filmstrip + 16:9 Stage + Tabbed Inspector */}
      <div ref={stageRef} className={`pane-stage ${focusStage || mobilePane === 'stage' ? '' : 'mobile-hidden-pane'}`}>
        <div className="stage-inner" style={{ maxWidth: 1120 }}>
          <AgentStreamTrace
            isStreaming={isStreaming}
            stageMessage={stageMsg}
            thinkingText={thinkingText}
            errorMessage={errorMsg}
            onStop={() => streamAbortRef.current?.abort()}
            stopNote={stopNote}
          />

          {!activeDeck && loadingDecks && (
            <div className="paper-folio" style={{ minHeight: 360, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>正在加载课件…</div>
              <div style={{ height: 26, width: '55%', background: 'var(--bg-subtle)', borderRadius: 4 }} />
              <div style={{ aspectRatio: '16 / 9', width: '100%', background: 'var(--bg-subtle)', borderRadius: 6 }} />
            </div>
          )}

          {!activeDeck && !loadingDecks && !isStreaming && (
            <div className="paper-folio hk-stage-swap" style={{ textAlign: 'center', padding: '56px 24px' }} data-testid="ppt-empty-state">
              <div className="serif-heading" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 8 }}>
                当前暂无演示课件
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', maxWidth: 440, margin: '0 auto 18px', lineHeight: 1.65 }}>
                在左侧填写授课主题并选择版式主题，即可生成 16:9 矢量课件画布、配套试讲逐字稿与可编辑演示文稿。
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setFocusStage(false);
                  setMobilePane('input');
                  window.requestAnimationFrame(() => {
                    document.querySelector<HTMLElement>('.pane-intent input, .pane-intent textarea')?.focus();
                  });
                }}
              >
                开始新建课件
              </button>
            </div>
          )}

          {activeDeck && currentSlide && (
            <>
              {/* Audit & Theme Header Bar */}
              <div className="folio-strip" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="serif-heading" style={{ fontWeight: 600, fontSize: 18.5 }}>
                      <MathText inline text={activeDeck.title} />
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4, fontSize: 12, color: 'var(--ink-muted)' }}>
                      <span className="stamp-badge stamp-verified">
                        <IconShieldLock size={12} /> 艺术图文精排已核对
                      </span>
                      {currentSlide.art_label && (
                        <span className="stamp-badge stamp-accent">
                          <IconPaletteSwatch size={12} /> {currentSlide.art_label}
                        </span>
                      )}
                      <span className="mono-num">
                        共 {activeDeck.slides.length} 页 · 点击画布文字可直接修改
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      onClick={() => setFocusStage((f) => !f)}
                      data-testid="btn-toggle-focus-stage"
                    >
                      <IconStageExpand size={14} /> {focusStage ? '展开左侧设置' : '收起侧栏'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savingSlide}
                      title="全屏课堂放映并开启激光教鞭 (F5)"
                      onClick={async () => {
                        if (isSlideDirty) {
                          if (savingSlide) return;
                          const ok = await handleSaveInlineEdit();
                          if (!ok) return;
                        }
                        setPureFullStage(true);
                        setLaserActive(true);
                        setPresenterMode(true);
                      }}
                      data-testid="btn-ppt-fullscreen"
                    >
                      <IconSpeakerPlay size={12} /> 全屏放映
                    </button>
                    <button
                      ref={presenterBtnRef}
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={savingSlide}
                      onClick={async () => {
                        if (isSlideDirty) {
                          if (savingSlide) return;
                          const ok = await handleSaveInlineEdit();
                          if (!ok) return;
                        }
                        const slideLen = activeDeck?.slides?.length || 6;
                        setTargetSec(slideLen <= 5 ? 600 : slideLen <= 7 ? 900 : 2700);
                        setElapsedSec(0);
                        setTimerPaused(false);
                        setPureFullStage(false);
                        setPresenterMode(true);
                      }}
                      data-testid="btn-presenter-mode"
                    >
                      <IconClockTimer size={14} /> 试讲计时
                    </button>
                    {onExportDeckToLesson && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={savingSlide}
                        onClick={async () => {
                          if (isSlideDirty) {
                            if (savingSlide) return;
                            const ok = await handleSaveInlineEdit();
                            if (!ok) return;
                          }
                          onExportDeckToLesson(
                            activeDeck.title,
                            activeDeck.subject,
                            activeDeck.grade_level,
                            formatDeckForLesson(activeDeck),
                            domainId,
                            branch
                          );
                        }}
                        data-testid="btn-ppt-to-lesson"
                      >
                        <IconLessonDoc size={13} /> 同步教案
                      </button>
                    )}
                    {onCreateQuizFromDeck && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={savingSlide || creatingDeckQuiz}
                        onClick={async () => {
                          if (creatingDeckQuiz) return;
                          if (isSlideDirty) {
                            if (savingSlide) return;
                            const ok = await handleSaveInlineEdit();
                            if (!ok) return;
                          }
                          const topics = Array.from(
                            new Set(
                              [
                                activeDeck.title,
                                ...(activeDeck.slides || [])
                                  .slice(1, 5)
                                  .map((s) => (s.title || '').trim())
                                  .filter(Boolean),
                              ].slice(0, 4)
                            )
                          );
                          setCreatingDeckQuiz(true);
                          setErrorMsg('');
                          try {
                            await onCreateQuizFromDeck(topics, activeDeck.subject, activeDeck.grade_level);
                          } catch (err) {
                            setErrorMsg(err instanceof Error ? err.message : '生成配套随堂卷失败，请稍后重试');
                          } finally {
                            setCreatingDeckQuiz(false);
                          }
                        }}
                        data-testid="btn-ppt-to-exam"
                      >
                        {creatingDeckQuiz ? '组卷中…' : <><IconExamPaper size={13} /> 出随堂卷</>}
                      </button>
                    )}
                    {activeDeck && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={savingSlide}
                        onClick={async (e) => {
                          const pdfName = `${activeDeck.title || '演示课件'}.pdf`;
                          if (isStaticDemoMode() || !downloadPptxUrl) {
                            const blob = await buildPptSlidesPdfBlob(activeDeck.slides, activeDeck.title);
                            triggerPdfBlobDownload(blob, pdfName);
                            setToastMsg('已导出 16:9 高清图文课件 PDF。');
                            return;
                          }
                          const pdfUrl = `${downloadPptxUrl}${downloadPptxUrl.includes('?') ? '&' : '?'}format=pdf`;
                          if (isSlideDirty) {
                            const ok = await handleSaveInlineEdit();
                            if (!ok) return;
                            await triggerArtifactDownload(pdfUrl, pdfName);
                            return;
                          }
                          handleSafeDownload(e, pdfUrl, pdfName);
                        }}
                        data-testid="btn-download-ppt-pdf"
                      >
                        <IconDownloadBox size={13} /> 导出 PDF
                      </button>
                    )}
                    {downloadPptxUrl && (
                      <a
                        href={resolveApiUrl(downloadPptxUrl)}
                        download
                        onClick={async (e) => {
                          if (savingSlide) {
                            e.preventDefault();
                            return;
                          }
                          if (isStaticDemoMode()) {
                            e.preventDefault();
                            const blob = await buildPptSlidesPdfBlob(activeDeck?.slides || [], activeDeck?.title || '演示课件');
                            triggerPdfBlobDownload(blob, `${activeDeck?.title || '演示课件'}.pdf`);
                            setToastMsg('已导出 16:9 高清图文课件 PDF。');
                            return;
                          }
                          if (isSlideDirty) {
                            e.preventDefault();
                            const ok = await handleSaveInlineEdit();
                            if (!ok) return;
                            await triggerArtifactDownload(downloadPptxUrl, `${activeDeck?.title || '演示课件'}.pptx`);
                            return;
                          }
                          handleSafeDownload(e, downloadPptxUrl, `${activeDeck?.title || '演示课件'}.pptx`);
                        }}
                        className="btn btn-primary btn-sm"
                        style={{ textDecoration: 'none' }}
                        data-testid="btn-download-pptx"
                      >
                        <IconDownloadBox size={14} /> 导出课件
                      </a>
                    )}
                  </div>
                </div>

                {/* Theme Palette Selector */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-hairline)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>
                    <IconPaletteSwatch size={14} color="var(--accent)" />
                    幻灯片视觉主题：
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {themes
                      .filter((t) => showExtraThemes || EDITORIAL_THEME_IDS.has(t.id) || t.id === activeDeck.theme_id)
                      .map((t) => {
                        const active = activeDeck.theme_id === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={switchingTheme}
                            onClick={() => {
                              setSelectedTheme(t.id);
                              handleSwitchTheme(t.id);
                            }}
                            className={`btn btn-sm ${active ? 'btn-primary' : 'btn-surface'}`}
                            data-testid={`theme-btn-${t.id}`}
                          >
                            <ThemeMiniSwatch bg={t.bg_primary} surface={t.surface} accent={t.accent} border={t.border || '#CBD5E1'} />
                            {t.short_name}
                          </button>
                        );
                      })}
                    {themes.length > 3 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: 11.5 }}
                        onClick={() => setShowExtraThemes((v) => !v)}
                        data-testid="btn-toggle-extra-themes"
                      >
                        {showExtraThemes ? '收起配色' : '更多配色'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {toastMsg && (
                <div className="callout-verified hk-stage-swap" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IconVerifyCheck size={15} color="var(--success)" /> {toastMsg}
                </div>
              )}

              {/* Keynote-style Left Vertical Filmstrip + 16:9 Stage */}
              <div
                className="ppt-stage-layout"
                style={{
                  opacity: isStreaming ? 0.62 : 1,
                  transition: 'opacity 180ms var(--ease-out-expo)',
                }}
              >
                <div
                  className="slide-filmstrip-vertical"
                  role="listbox"
                  aria-label="幻灯片页序缩略图"
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                    e.preventDefault();
                    const nextIdx =
                      e.key === 'ArrowDown'
                        ? Math.min(activeDeck.slides.length - 1, activeSlideIdx + 1)
                        : Math.max(0, activeSlideIdx - 1);
                    if (nextIdx !== activeSlideIdx) {
                      requestSwitchSlide(nextIdx);
                      thumbRefs.current[nextIdx]?.focus();
                    }
                  }}
                >
                  {activeDeck.slides.map((sl, idx) => (
                    <button
                      key={sl.slide_number}
                      ref={(el) => {
                        thumbRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={idx === activeSlideIdx}
                      className={`slide-thumb ${idx === activeSlideIdx ? 'active' : ''}`}
                      onClick={() => requestSwitchSlide(idx)}
                      data-testid={`slide-thumb-${idx + 1}`}
                    >
                      <div
                        className="slide-thumb-svg"
                        dangerouslySetInnerHTML={{
                          __html: idx === activeSlideIdx ? livePreviewSvgCode || sl.svg_code : sl.svg_code,
                        }}
                      />
                      <div className="slide-thumb-label">
                        <span className="mono-num">{sl.slide_number}.</span> <MathText inline text={sl.title} />
                      </div>
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {pendingSlideIdx !== null && (
                    <div className="callout-warn hk-stage-swap" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <span>第 {currentSlide.slide_number} 页有未保存修改，切换前是否保存？</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={savingSlide}
                          onClick={async () => {
                            const targetIdx = pendingSlideIdx;
                            const ok = await handleSaveInlineEdit();
                            if (ok && targetIdx !== null) {
                              setPendingSlideIdx(null);
                              setActiveSlideIdx(targetIdx);
                            }
                          }}
                        >
                          保存并翻页
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          onClick={() => {
                            const targetIdx = pendingSlideIdx;
                            setPendingSlideIdx(null);
                            if (targetIdx !== null) setActiveSlideIdx(targetIdx);
                          }}
                        >
                          放弃修改
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setPendingSlideIdx(null)}
                        >
                          留在本页
                        </button>
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontSize: 12, color: 'var(--ink-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <IconEditPen size={13} color="var(--accent)" />
                      {selectedTextId ? (
                        <>
                          已选中 <span className="stamp-badge stamp-accent">{getReadableElementLabel(selectedTextId, currentSlide.editable_texts)}</span> — 可直接在下方修改文字
                        </>
                      ) : (
                        '点击画布中任意文字，即可原地高亮选中并编辑'
                      )}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={reillustrating || structuringSlide || savingSlide}
                        title="为当前页智能切换或重新生成主题艺术配图"
                        onClick={() => void handleReillustrateSlide()}
                        data-testid="btn-ppt-reillustrate"
                      >
                        <IconWandRefine size={13} color="var(--accent)" />
                        {reillustrating ? '生成配图中…' : '切换本页配图'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={structuringSlide || savingSlide || activeDeck.slides.length >= 20}
                        title="在当前页后复制新增一页"
                        onClick={() => {
                          const cloned = JSON.parse(JSON.stringify(currentSlide)) as PptDeck['slides'][number];
                          if (cloned.layout === 'cover') cloned.layout = 'cards_grid';
                          if (cloned.title && !cloned.title.endsWith('（续）')) {
                            cloned.title = `${cloned.title}（续）`;
                          }
                          const nextList = [
                            ...activeDeck.slides.slice(0, activeSlideIdx + 1),
                            cloned,
                            ...activeDeck.slides.slice(activeSlideIdx + 1),
                          ];
                          void handleDeckStructureChange(nextList, activeSlideIdx + 1, '已复制新增一页并同步更新页码。');
                        }}
                        data-testid="btn-ppt-duplicate-slide"
                      >
                        + 复制新增页
                      </button>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={structuringSlide || savingSlide || activeSlideIdx === 0}
                        title="将本页上移"
                        onClick={() => {
                          const nextList = [...activeDeck.slides];
                          const [moved] = nextList.splice(activeSlideIdx, 1);
                          nextList.splice(activeSlideIdx - 1, 0, moved);
                          void handleDeckStructureChange(nextList, activeSlideIdx - 1, '已将本页上移。');
                        }}
                        data-testid="btn-ppt-move-up"
                      >
                        ↑ 上移
                      </button>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={structuringSlide || savingSlide || activeSlideIdx >= activeDeck.slides.length - 1}
                        title="将本页下移"
                        onClick={() => {
                          const nextList = [...activeDeck.slides];
                          const [moved] = nextList.splice(activeSlideIdx, 1);
                          nextList.splice(activeSlideIdx + 1, 0, moved);
                          void handleDeckStructureChange(nextList, activeSlideIdx + 1, '已将本页下移。');
                        }}
                        data-testid="btn-ppt-move-down"
                      >
                        ↓ 下移
                      </button>
                      {activeDeck.slides.length > 2 && (
                        confirmDeleteSlide ? (
                          <span className="hk-inline-confirm">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={structuringSlide}
                              onClick={() => {
                                const nextList = activeDeck.slides.filter((_, idx) => idx !== activeSlideIdx);
                                const targetIdx = Math.max(0, Math.min(nextList.length - 1, activeSlideIdx));
                                void handleDeckStructureChange(nextList, targetIdx, '已删除该页并重排页码。');
                              }}
                              data-testid="btn-ppt-delete-slide-confirm"
                            >
                              {structuringSlide ? '处理中…' : '确认删除'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={structuringSlide}
                              onClick={() => setConfirmDeleteSlide(false)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--seal)' }}
                            disabled={structuringSlide || savingSlide}
                            onClick={() => setConfirmDeleteSlide(true)}
                            data-testid="btn-ppt-delete-slide"
                          >
                            删除本页
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        aria-label="上一页"
                        disabled={activeSlideIdx === 0 || structuringSlide}
                        onClick={() => requestSwitchSlide(activeSlideIdx - 1)}
                      >
                        <IconChevronLeft size={14} />
                      </button>
                      <span className="mono-num" style={{ fontSize: 12.5, fontWeight: 700 }}>
                        {activeSlideIdx + 1} / {activeDeck.slides.length}
                      </span>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        aria-label="下一页"
                        disabled={activeSlideIdx >= activeDeck.slides.length - 1 || structuringSlide}
                        onClick={() => requestSwitchSlide(activeSlideIdx + 1)}
                      >
                        <IconChevronRight size={14} />
                      </button>
                    </div>
                  </div>

                  {selectedTextId && /^[a-zA-Z0-9_-]+$/.test(selectedTextId) && (
                    <style>{`[data-testid="ppt-svg-stage"] svg text[id="${selectedTextId}"] { text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 4px; }`}</style>
                  )}
                  <div
                    key={activeSlideIdx}
                    className="slide-stage-frame hk-view-enter"
                    onClick={handleCanvasClick}
                    onDoubleClick={handleCanvasDoubleClick}
                    title="单击选中画布文字，双击直达下方文字编辑框"
                    data-testid="ppt-svg-stage"
                    dangerouslySetInnerHTML={{ __html: livePreviewSvgCode || currentSlide.svg_code }}
                  />
                </div>
              </div>

              {/* Compact Tabbed Slide Inspector */}
              <div className="paper-folio" style={{ padding: '16px 20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingBottom: 12, borderBottom: '1px solid var(--border-hairline)', marginBottom: 14 }}>
                  <LiquidSegmentedTabs<'text' | 'notes' | 'regen'>
                    ariaLabel="幻灯片编辑面板切换"
                    size="md"
                    value={inspectorTab}
                    onChange={setInspectorTab}
                    options={[
                      { value: 'text', label: `画布文字（第 ${currentSlide.slide_number} 页）` },
                      { value: 'notes', label: '讲稿与示范配音' },
                      { value: 'regen', label: '重排本页' },
                    ]}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isSlideDirty && <span className="hk-dirty-pill">● 本页未保存</span>}
                    {isSlideDirty && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm hk-stage-swap"
                        disabled={savingSlide}
                        onClick={() => {
                          if (!currentSlide) return;
                          const initMap: Record<string, string> = {};
                          for (const item of currentSlide.editable_texts) {
                            initMap[item.id] = item.text;
                          }
                          setSlideEditsMap(initMap);
                          setEditNotesValue(currentSlide.speaker_notes || '');
                          setFontScale(1.0);
                        }}
                        data-testid="btn-revert-slide"
                      >
                        还原
                      </button>
                    )}
                    {(inspectorTab !== 'regen' || isSlideDirty) && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savingSlide}
                        onClick={() => void handleSaveInlineEdit()}
                        title="快捷键 Ctrl+S / Ctrl+Enter"
                        data-testid="btn-apply-slide-edit"
                      >
                        {savingSlide ? '保存中…' : '保存本页修改'}
                      </button>
                    )}
                  </div>
                </div>

                {inspectorTab === 'text' && (
                  <div className="hk-stage-swap hk-ppt-inspector-grid">
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <label className="field-label" style={{ margin: 0 }}>本页可改文字项 ({currentSlide.editable_texts.length})</label>
                        {currentSlide.editable_texts.length > 1 && (
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '1px 6px', fontSize: 11.5, height: 22 }}
                              onClick={() => cycleEditableTextItem(-1)}
                              title="切换到上一处文字（Alt + ↑）"
                              data-testid="ppt-prev-text-item"
                            >
                              ‹ 上一项
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '1px 6px', fontSize: 11.5, height: 22 }}
                              onClick={() => cycleEditableTextItem(1)}
                              title="切换到下一处文字（Alt + ↓）"
                              data-testid="ppt-next-text-item"
                            >
                              下一项 ›
                            </button>
                          </div>
                        )}
                      </div>
                      <select
                        className="select"
                        value={selectedTextId}
                        onChange={(e) => {
                          setSelectedTextId(e.target.value);
                        }}
                        data-testid="ppt-text-item-select"
                      >
                        {currentSlide.editable_texts.map((item) => {
                          const displayVal = slideEditsMap[item.id] ?? item.text;
                          const editedMark = displayVal !== item.text ? '● ' : '';
                          return (
                            <option key={item.id} value={item.id}>
                              {editedMark}[{ELEMENT_ROLE_ZH[item.role] || '文本'}] {displayVal.replace(/\n/g, ' ').slice(0, 34)}
                            </option>
                          );
                        })}
                      </select>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12 }}>
                        字号微调：
                        {[0.9, 1.0, 1.1].map((sc) => (
                          <button
                            key={sc}
                            type="button"
                            className={`btn btn-sm ${fontScale === sc ? 'btn-primary' : 'btn-surface'}`}
                            onClick={() => setFontScale(sc)}
                          >
                            {sc}x
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="field-label">
                        修改文字内容
                        {selectedTextId && (
                          <span style={{ fontWeight: 400, color: 'var(--ink-muted)', marginLeft: 6 }}>
                            （{getReadableElementLabel(selectedTextId, currentSlide.editable_texts)}）
                          </span>
                        )}
                      </label>
                      <textarea
                        ref={inlineTextEditorRef}
                        className="textarea"
                        rows={3}
                        value={currentEditValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (selectedTextId) {
                            setSlideEditsMap((prev) => ({ ...prev, [selectedTextId]: val }));
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return;
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !savingSlide) {
                            e.preventDefault();
                            void handleSaveInlineEdit();
                          } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                            e.preventDefault();
                            cycleEditableTextItem(e.key === 'ArrowUp' ? -1 : 1);
                          }
                        }}
                        data-testid="ppt-inline-text-editor"
                      />
                    </div>
                  </div>
                )}

                {inspectorTab === 'notes' && (
                  <div className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <textarea
                      className="textarea"
                      rows={3}
                      value={editNotesValue}
                      onChange={(e) => setEditNotesValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && !savingSlide) {
                          e.preventDefault();
                          void handleSaveInlineEdit();
                        }
                      }}
                      placeholder="编写本页试讲逐字稿（导出课件时自动附在备注栏，也可直接生成示范配音）…"
                    />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <select className="select" style={{ maxWidth: 260 }} value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
                        {voices.map((v) => (
                          <option key={v.id} value={v.id}>{v.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        onClick={handleSynthesizeNarration}
                        disabled={narrating}
                        data-testid="btn-synthesize-tts"
                      >
                        <IconVoiceWave size={14} color="var(--accent)" />
                        {narrating ? '合成中…' : '生成试讲配音'}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${isPptSpeaking || browserSpeaking ? 'btn-danger-soft' : 'btn-surface'}`}
                        onClick={handleBrowserSpeak}
                        data-testid="btn-browser-tts-preview"
                      >
                        {isPptSpeaking ? (
                          <><IconStopSquare size={12} /> 停止朗读</>
                        ) : (
                          <><IconSpeakerPlay size={13} /> 本页拟人试听</>
                        )}
                      </button>
                      <CopyActionBtn
                        compact
                        label="复制全套讲稿"
                        testId="ppt-copy-full-script"
                        className="btn btn-surface btn-sm"
                        getText={() =>
                          activeDeck.slides
                            .map((sl, sIdx) => {
                              const notes =
                                sIdx === activeSlideIdx && draftSlideKey === currentSlideKey
                                  ? editNotesValue
                                  : sl.speaker_notes;
                              return `【第 ${sl.slide_number} 页】${sl.title}\n${(notes || '（暂无逐字稿）').trim()}`;
                            })
                            .join('\n\n')
                        }
                      />
                    </div>
                    {audioUrl && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--bg-subtle)', padding: '8px 10px', borderRadius: 8 }}>
                        {!isStaticDemoMode() && (
                          <audio key={audioUrl} controls preload="metadata" src={resolveApiUrl(audioUrl)} style={{ flex: 1, height: 34 }} />
                        )}
                        <a
                          href={resolveApiUrl(audioUrl)}
                          download
                          onClick={(e) =>
                            handleSafeDownload(
                              e,
                              audioUrl,
                              audioArtifact?.filename || `${activeDeck?.title || '试讲配音'}.mp3`
                            )
                          }
                          className="btn btn-surface btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <IconDownloadBox size={13} /> 下载音频
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {inspectorTab === 'regen' && (
                  <div className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid="ppt-regen-presets">
                      {PPT_REGEN_PRESETS.map((pr) => (
                        <button
                          key={pr}
                          type="button"
                          className={`preset-chip ${regenInstruction === pr ? 'active' : ''}`}
                          onClick={() => setRegenInstruction(pr)}
                        >
                          {pr}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <div className="hk-input-clear-wrap" style={{ flex: 1 }}>
                        <input
                          className="input"
                          value={regenInstruction}
                          onChange={(e) => setRegenInstruction(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing && !regenerating) {
                              e.preventDefault();
                              void handleRegenerateSlide();
                            }
                          }}
                          placeholder="输入对当前页的修改要求…"
                          data-testid="ppt-regen-input"
                        />
                        {regenInstruction && (
                          <button
                            type="button"
                            className="hk-input-clear-btn"
                            aria-label="清空修改要求"
                            onClick={() => setRegenInstruction('')}
                          >
                            ×
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={regenerating || !regenInstruction.trim()}
                        onClick={handleRegenerateSlide}
                        data-testid="btn-ppt-regen-slide"
                      >
                        <IconWandRefine size={13} /> {regenerating ? '更新中…' : '重写本页'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Immersive Presenter Mode */}
      {presenterMounted && activeDeck && currentSlide && typeof document !== 'undefined' && createPortal((() => {
        const isOvertime = targetSec > 0 && elapsedSec > targetSec;
        const isNearTarget = targetSec > 0 && !isOvertime && elapsedSec >= targetSec * 0.85;
        const overSec = isOvertime ? elapsedSec - targetSec : 0;
        const timerColor = isOvertime ? '#FCA5A5' : isNearTarget ? '#FBBF24' : '#8FD3B8';
        return (
        <div
          className={`modal-backdrop ${presenterPhase}`}
          onClick={() => {
            setPresenterMode(false);
            window.requestAnimationFrame(() => presenterBtnRef.current?.focus());
          }}
          data-testid="presenter-modal"
        >
          <div
            className={`modal-panel ${presenterPhase}`}
            role="dialog"
            aria-modal="true"
            aria-label="试讲计时视图"
            style={{ width: 'min(1380px, 97vw)', background: '#111916', color: '#F4F1EA', borderColor: '#253831' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="stamp-badge stamp-accent">试讲计时视图</span>
                <span className="mono-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: timerColor }} data-testid="presenter-timer-display">
                  <IconClockTimer size={16} color={timerColor} /> {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:{String(elapsedSec % 60).padStart(2, '0')}
                  {targetSec > 0 && (
                    <span style={{ fontSize: 12, opacity: 0.82 }}>
                      / {Math.round(targetSec / 60)}:00
                    </span>
                  )}
                  {isOvertime && (
                    <span style={{ fontSize: 11.5, padding: '1px 6px', borderRadius: 999, background: 'rgba(248, 113, 113, 0.2)', color: '#FCA5A5' }}>
                      超时 +{String(Math.floor(overSec / 60)).padStart(2, '0')}:{String(overSec % 60).padStart(2, '0')}
                    </span>
                  )}
                </span>
                <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} data-testid="presenter-target-pills">
                  {(
                    [
                      { sec: 600, label: '10分' },
                      { sec: 900, label: '15分' },
                      { sec: 2700, label: '45分' },
                      { sec: 0, label: '不限' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.sec}
                      type="button"
                      onClick={() => setTargetSec(opt.sec)}
                      style={{
                        border: `1px solid ${targetSec === opt.sec ? '#8FD3B8' : '#2A3F38'}`,
                        background: targetSec === opt.sec ? 'rgba(143, 211, 184, 0.18)' : 'transparent',
                        color: targetSec === opt.sec ? '#8FD3B8' : '#CBD5E1',
                        borderRadius: 999,
                        padding: '2px 8px',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ background: 'rgba(255,255,255,0.08)', borderColor: '#2A3F38', color: '#F4F1EA' }}
                  onClick={() => setTimerPaused((p) => !p)}
                >
                  {timerPaused ? '继续' : '暂停'}
                </button>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ background: 'rgba(255,255,255,0.08)', borderColor: '#2A3F38', color: '#F4F1EA' }}
                  onClick={() => {
                    if (elapsedSec > 0) setUndoElapsedSec(elapsedSec);
                    setElapsedSec(0);
                  }}
                  data-testid="btn-presenter-reset-timer"
                >
                  归零
                </button>
                {undoElapsedSec !== null && (
                  <button
                    type="button"
                    className="btn btn-surface btn-sm hk-stage-swap mono-num"
                    style={{ background: 'rgba(143, 211, 184, 0.18)', borderColor: '#8FD3B8', color: '#8FD3B8' }}
                    onClick={() => {
                      setElapsedSec(undoElapsedSec);
                      setUndoElapsedSec(null);
                    }}
                    data-testid="btn-presenter-undo-reset"
                  >
                    <IconRefreshSwap size={12} /> 恢复计时 ({String(Math.floor(undoElapsedSec / 60)).padStart(2, '0')}:{String(undoElapsedSec % 60).padStart(2, '0')})
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{
                    background: laserActive ? 'rgba(244, 63, 94, 0.24)' : 'rgba(255,255,255,0.08)',
                    borderColor: laserActive ? '#FB7185' : '#2A3F38',
                    color: laserActive ? '#FECDD3' : '#F4F1EA',
                  }}
                  onClick={() => setLaserActive((v) => !v)}
                  title="开启或关闭激光教鞭 (快捷键 L)"
                  data-testid="btn-presenter-laser"
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      background: laserActive ? '#FF2A4B' : '#94A3B8',
                      boxShadow: laserActive ? '0 0 8px #FF2A4B' : 'none',
                    }}
                  />
                  激光教鞭
                </button>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{
                    background: pureFullStage ? 'rgba(143, 211, 184, 0.2)' : 'rgba(255,255,255,0.08)',
                    borderColor: pureFullStage ? '#8FD3B8' : '#2A3F38',
                    color: pureFullStage ? '#8FD3B8' : '#F4F1EA',
                  }}
                  onClick={() => setPureFullStage((v) => !v)}
                  title="切换纯大屏放映或分栏提词器 (快捷键 N)"
                  data-testid="btn-presenter-toggle-layout"
                >
                  {pureFullStage ? '显示提词 (N)' : '纯大屏放映 (N)'}
                </button>
                <span className="mono-num" style={{ fontSize: 12.5, opacity: 0.78 }}>
                  {activeSlideIdx + 1} / {activeDeck.slides.length} · ← / → 翻页
                </span>
                {targetSec > 0 && (
                  <span
                    className="mono-num"
                    style={{ fontSize: 11.5, color: '#8FD3B8', padding: '1px 8px', borderRadius: 999, background: 'rgba(143, 211, 184, 0.14)' }}
                    data-testid="presenter-pace-hint"
                  >
                    {(() => {
                      const perSlide = Math.max(15, Math.round(targetSec / Math.max(1, activeDeck.slides.length)));
                      return `约 ${Math.floor(perSlide / 60)}:${String(perSlide % 60).padStart(2, '0')} / 页`;
                    })()}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                style={{ background: 'rgba(255,255,255,0.08)', borderColor: '#2A3F38', color: '#F4F1EA' }}
                aria-label="退出试讲"
                onClick={() => {
                  setPresenterMode(false);
                  window.requestAnimationFrame(() => presenterBtnRef.current?.focus());
                }}
              >
                <IconCloseX size={15} /> 退出试讲
              </button>
            </div>

            <div style={{ height: 3, background: '#1F302A', borderRadius: 999, overflow: 'hidden', marginBottom: 10 }}>
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: '#8FD3B8',
                  transformOrigin: 'left center',
                  transform: `scaleX(${Math.min(1, (activeSlideIdx + 1) / Math.max(1, activeDeck.slides.length))})`,
                  transition: 'transform 220ms var(--ease-out-expo)',
                }}
              />
            </div>

            {activeDeck.slides.length > 1 && (
              <div
                style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}
                data-testid="presenter-slide-pills"
              >
                <span style={{ fontSize: 11, color: '#94A3B8' }}>直达页码：</span>
                {activeDeck.slides.map((sl, sIdx) => {
                  const isCur = sIdx === activeSlideIdx;
                  return (
                    <button
                      key={sl.slide_number}
                      type="button"
                      className="mono-num"
                      onClick={() => setActiveSlideIdx(sIdx)}
                      title={`第 ${sl.slide_number} 页：${sl.title}`}
                      data-testid={`presenter-pill-${sl.slide_number}`}
                      style={{
                        minWidth: 26,
                        height: 24,
                        padding: '0 7px',
                        borderRadius: 6,
                        border: `1px solid ${isCur ? '#8FD3B8' : '#2A3F38'}`,
                        background: isCur ? 'rgba(143, 211, 184, 0.2)' : 'rgba(255,255,255,0.04)',
                        color: isCur ? '#8FD3B8' : '#CBD5E1',
                        fontSize: 11.5,
                        fontWeight: isCur ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      {sl.slide_number}
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className="presenter-grid"
              style={pureFullStage ? { gridTemplateColumns: 'minmax(0, 1fr)', maxWidth: 1180, margin: '0 auto' } : undefined}
            >
              <div
                style={{ position: 'relative' }}
                onPointerMove={(e) => {
                  if (!laserActive || !laserDotRef.current) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = e.clientX - rect.left;
                  const y = e.clientY - rect.top;
                  laserDotRef.current.style.opacity = '1';
                  laserDotRef.current.style.transform = `translate3d(${x - 9}px, ${y - 9}px, 0)`;
                }}
                onPointerLeave={() => {
                  if (laserDotRef.current) laserDotRef.current.style.opacity = '0';
                }}
              >
                <div
                  key={`pres-slide-${activeSlideIdx}`}
                  className="slide-stage-frame hk-stage-swap"
                  title={activeSlideIdx < activeDeck.slides.length - 1 ? '点击画面翻至下一页' : '已是最后一页'}
                  style={{
                    cursor: laserActive
                      ? 'crosshair'
                      : activeSlideIdx < activeDeck.slides.length - 1
                      ? 'pointer'
                      : 'default',
                  }}
                  onClick={() => {
                    if (activeSlideIdx < activeDeck.slides.length - 1) {
                      setActiveSlideIdx((i) => Math.min(activeDeck.slides.length - 1, i + 1));
                    }
                  }}
                  data-testid="presenter-slide-stage"
                  dangerouslySetInnerHTML={{ __html: livePreviewSvgCode || currentSlide.svg_code }}
                />
                {laserActive && (
                  <span
                    ref={laserDotRef}
                    aria-hidden="true"
                    data-testid="presenter-laser-dot"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: 18,
                      height: 18,
                      borderRadius: 999,
                      pointerEvents: 'none',
                      opacity: 0,
                      background: 'radial-gradient(circle, #ffffff 0%, #ff2a4b 42%, rgba(255, 42, 75, 0) 75%)',
                      boxShadow: '0 0 18px 5px rgba(255, 42, 75, 0.72)',
                      transition: 'opacity 120ms ease',
                      willChange: 'transform',
                    }}
                  />
                )}
              </div>
              {!pureFullStage && (
              <div style={{ background: '#192622', padding: 20, borderRadius: 12, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14, border: '1px solid #2A3F38' }}>
                <div key={`pres-notes-${activeSlideIdx}`} className="hk-stage-swap">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                    <span style={{ fontSize: 11.5, color: '#8FD3B8', fontWeight: 700 }}>试讲提词器 / 演讲者备注</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }} data-testid="presenter-font-size-group">
                      {(
                        [
                          { sz: 15.5, label: '标准' },
                          { sz: 18.5, label: '大字' },
                          { sz: 22, label: '特大' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.sz}
                          type="button"
                          onClick={() => setNotesFontSize(f.sz)}
                          style={{
                            border: `1px solid ${notesFontSize === f.sz ? '#8FD3B8' : '#2A3F38'}`,
                            background: notesFontSize === f.sz ? 'rgba(143, 211, 184, 0.18)' : 'transparent',
                            color: notesFontSize === f.sz ? '#8FD3B8' : '#CBD5E1',
                            borderRadius: 6,
                            padding: '1px 7px',
                            fontSize: 11,
                            cursor: 'pointer',
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleBrowserSpeak}
                        data-testid="btn-presenter-tts"
                        style={{
                          border: `1px solid ${isPptSpeaking ? '#FCA5A5' : '#2A3F38'}`,
                          background: isPptSpeaking ? 'rgba(248, 113, 113, 0.2)' : 'transparent',
                          color: isPptSpeaking ? '#FCA5A5' : '#8FD3B8',
                          borderRadius: 6,
                          padding: '1px 8px',
                          fontSize: 11,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {isPptSpeaking ? (
                          <><IconStopSquare size={10} /> 停止</>
                        ) : (
                          <><IconSpeakerPlay size={11} /> 拟人领读</>
                        )}
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: notesFontSize, lineHeight: 1.78, color: '#F4F1EA', whiteSpace: 'pre-wrap' }}>
                    <MathText text={draftSlideKey === currentSlideKey ? editNotesValue : currentSlide.speaker_notes} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    style={{ background: 'rgba(255,255,255,0.08)', borderColor: '#2A3F38', color: '#F4F1EA' }}
                    disabled={activeSlideIdx === 0}
                    onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                  >
                    <IconChevronLeft size={14} /> 上一页
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={activeSlideIdx >= activeDeck.slides.length - 1}
                    onClick={() => setActiveSlideIdx((i) => Math.min(activeDeck.slides.length - 1, i + 1))}
                  >
                    下一页 <IconChevronRight size={14} />
                  </button>
                </div>
              </div>
              )}
            </div>
          </div>
        </div>
        );
      })(), document.body)}
      </div>
    </>
  );
};
