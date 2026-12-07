import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { DISCIPLINE_TAXONOMY, DOMAIN_QUICK_PRESETS } from '../data/disciplineTaxonomy';
import { apiJson, handleSafeDownload, postSseStream, resolveApiUrl } from '../services/api';
import {
  DisciplineDomain,
  ErrorBookEntry,
  FunctionPlotData,
  MindMapRecord,
  OmniEduTaskId,
  PedagogyTopic,
  SandboxPresetConfig,
  StudyPlanRecord,
  TeachingTransferPayload,
  TutorFollowupMsg,
  TutorSolution,
  TutorSubTab,
  VerificationReport,
} from '../types';
import { AgentStreamTrace } from '../components/AgentStreamTrace';
import { MathText } from '../components/MathText';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { TrustBadgeBar } from '../components/TrustBadgeBar';
import { DisciplineCascadePicker } from '../components/DisciplineCascadePicker';
import { InterdisciplinaryMatrixSection } from '../components/InterdisciplinaryMatrixSection';
import { extractPastedImageFiles, fileToCompressedDataUrl } from '../utils/imageDraft';
import {
  cleanUserFacingText,
  isAbortError,
  resolveSubjectDomainBranch,
  scrollStageToTop,
  smoothScrollBehavior,
  useAutoDismiss,
  usePersistedDraft,
} from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';
import {
  IconUnlockStep,
  IconVerifyCheck,
  IconCrossCircle,
  IconBookmarkPlus,
  IconTrashClean,
  IconCalendarPlan,
  IconDownloadBox,
  IconBridgeFlow,
  IconSympySigma,
  IconCompassBook,
  IconStarBadge,
  IconFunctionCurve,
  IconEditPen,
} from '../components/EduIcons';

const FunctionPlotCard = lazy(() =>
  import('../components/FunctionPlotCard').then((m) => ({ default: m.FunctionPlotCard }))
);
const MindMapDrawioWorkbench = lazy(() =>
  import('../components/MindMapDrawioWorkbench').then((m) => ({ default: m.MindMapDrawioWorkbench }))
);

interface TutorWorkspaceProps {
  activeSubTab: TutorSubTab;
  onChangeSubTab: (tab: TutorSubTab) => void;
  onArtifactsChanged: () => void;
  onErrorBookCountChange?: (count: number) => void;
  onSolutionReady: (solution: TutorSolution | null, question: string, subject: string, grade: string) => void;
  onTransferToTeach: (payload: TeachingTransferPayload) => void;
  externalPrompt?: { subject: string; grade: string; question: string } | null;
  onConsumeExternalPrompt?: () => void;
  externalErrorId?: string | null;
  onConsumeExternalError?: () => void;
  externalMindmap?: MindMapRecord | null;
  onConsumeExternalMindmap?: () => void;
  onOpenPedagogyVault?: () => void;
  onStartRemediationExam?: (examId: string) => void;
  onOpenCalendar?: () => void;
  onOpenCourseWhiteboard?: (courseId: string, lectureId?: string) => void;
  onOpenInsertedTarget?: (
    target: 'lesson' | 'ppt',
    targetId?: string,
    targetTitle?: string,
    slideNumber?: number
  ) => void;
}

export const TutorWorkspace: React.FC<TutorWorkspaceProps> = ({
  activeSubTab,
  onChangeSubTab,
  onArtifactsChanged,
  onErrorBookCountChange,
  onSolutionReady,
  onTransferToTeach,
  externalPrompt,
  onConsumeExternalPrompt,
  externalErrorId,
  onConsumeExternalError,
  externalMindmap,
  onConsumeExternalMindmap,
  onOpenPedagogyVault,
  onStartRemediationExam,
  onOpenCalendar,
  onOpenCourseWhiteboard,
  onOpenInsertedTarget,
}) => {
  const [domainId, setDomainId] = useState('math');
  const [branch, setBranch] = useState('初等与高中数学');
  const [subject, setSubject] = useState('高中数学');
  const [gradeLevel, setGradeLevel] = useState('高二年级');
  const [mode, setMode] = useState<'progressive' | 'walkthrough'>('progressive');
  const [omniTask, setOmniTask] = useState<OmniEduTaskId>('standard');
  const [question, setQuestion] = usePersistedDraft('eduforge_draft_tutor_q_v1', DOMAIN_QUICK_PRESETS[0].question);
  const [mobilePane, setMobilePane] = useState<'input' | 'stage'>('stage');
  const [activePlotExpr, setActivePlotExpr] = useState('x^3 - 3*x^2 + 2');
  const [activePreset, setActivePreset] = useState<SandboxPresetConfig | null>(null);
  const [activePresetNonce, setActivePresetNonce] = useState(0);
  const [inlineMindmap, setInlineMindmap] = useState<MindMapRecord | null>(null);
  const [fullWorkbenchMode, setFullWorkbenchMode] = useState<'mindmap' | 'space'>('mindmap');

  const [isStreaming, setIsStreaming] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [thinkingText, setThinkingText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [stopNote, setStopNote] = useState('');
  const solveAbortRef = useRef<AbortController | null>(null);

  const [solution, setSolution] = useState<TutorSolution | null>(null);
  const [solvedQuestion, setSolvedQuestion] = useState<string>('');
  const [sessionId, setSessionId] = useState<string>('');
  const [studentAttempt, setStudentAttempt, clearAttemptDraft] = usePersistedDraft('eduforge_draft_tutor_att_v1', '');
  const [draftImages, setDraftImages] = useState<string[]>([]);
  const [draggingTutorImg, setDraggingTutorImg] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const draftImgInputRef = useRef<HTMLInputElement | null>(null);
  const followupInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [expandedErrSolIds, setExpandedErrSolIds] = useState<Record<string, boolean>>({});
  const [speakingStepIdx, setSpeakingStepIdx] = useState<number | null>(null);
  const [speakingFollowupId, setSpeakingFollowupId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingStepIdx(null);
    setSpeakingFollowupId(null);
  }, [solution, activeSubTab]);
  const [followups, setFollowups] = useState<TutorFollowupMsg[]>([]);
  const [followupInput, setFollowupInput, clearFollowupDraft] = usePersistedDraft('eduforge_draft_tutor_fu_v1', '');
  const [sendingFollowup, setSendingFollowup] = useState<boolean>(false);
  const followupInFlightRef = useRef<boolean>(false);
  const [verification, setVerification] = useState<VerificationReport | null>(null);
  const [pedagogyRefs, setPedagogyRefs] = useState<PedagogyTopic[]>([]);
  const [plotData, setPlotData] = useState<FunctionPlotData | null>(null);
  const [domains, setDomains] = useState<DisciplineDomain[]>(DISCIPLINE_TAXONOMY);
  const [allTopics, setAllTopics] = useState<PedagogyTopic[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const followupEndRef = useRef<HTMLDivElement | null>(null);
  const [unlockedHints, setUnlockedHints] = useState<number>(1);
  const [showFullSolution, setShowFullSolution] = useState(false);
  const [variantAnswers, setVariantAnswers] = useState<Record<number, string>>({});
  const [savingVariantIdx, setSavingVariantIdx] = useState<number | null>(null);
  const [savedVariantIdxs, setSavedVariantIdxs] = useState<Record<number, boolean>>({});

  // Quick standalone expression verifier
  const [quickExpr, setQuickExpr] = useState('x^3 - 3*x^2 + 2');
  const [quickResult, setQuickResult] = useState<{ badge: string; detail: string } | null>(null);
  const [confirmDeleteErrId, setConfirmDeleteErrId] = useState<string | null>(null);
  const [calcExpanded, setCalcExpanded] = useState(false);

  // Error book & study plans
  const [errorBook, setErrorBook] = useState<ErrorBookEntry[]>([]);
  const [loadingErrorBook, setLoadingErrorBook] = useState<boolean>(true);
  const [highlightedErrId, setHighlightedErrId] = useState<string | null>(null);
  const [highlightedErrSeq, setHighlightedErrSeq] = useState<number>(0);
  const errBookReqRef = useRef<number>(0);
  const retriedExternalErrRef = useRef<string | null>(null);
  const didMountSubTabRef = useRef<boolean>(false);
  const errCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [errorSubjectFilter, setErrorSubjectFilter] = useState<string>('ALL');
  const [errorMasteryFilter, setErrorMasteryFilter] = useState<'ALL' | 1 | 2 | 3>('ALL');
  const [errorKeyword, setErrorKeyword] = useState<string>('');
  const [savingErrorBook, setSavingErrorBook] = useState<boolean>(false);
  const saveErrorBookLockRef = useRef<boolean>(false);
  const [updatingMasteryId, setUpdatingMasteryId] = useState<string | null>(null);
  const masteryLockRef = useRef<Set<string>>(new Set());
  const [mistakeNote, setMistakeNote] = useState('');
  const [savedToast, setSavedToast] = useState('');
  const [editingErrId, setEditingErrId] = useState<string | null>(null);
  const [editMistakeVal, setEditMistakeVal] = useState('');
  const [editTakeawayVal, setEditTakeawayVal] = useState('');
  const [savingErrEdit, setSavingErrEdit] = useState(false);
  const [studyPlans, setStudyPlans] = useState<StudyPlanRecord[]>([]);
  const [planTitle, setPlanTitle] = useState('导数单调性与极值专项巩固');
  const [planGoal, setPlanGoal] = useState('7 天内彻底攻克定义域优先陷阱与含参分类讨论');
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [planNotice, setPlanNotice] = useState('');
  const [planNoticeSeq, setPlanNoticeSeq] = useState(0);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [generatingErrQuiz, setGeneratingErrQuiz] = useState(false);
  const userTouchedMetaRef = useRef(Boolean(externalPrompt));
  const userTouchedPlanRef = useRef(false);
  useAutoDismiss(savedToast, () => setSavedToast(''), 3500);
  useAutoDismiss(planNotice, () => setPlanNotice(''), 3800, planNoticeSeq);
  useAutoDismiss(confirmDeleteErrId, () => setConfirmDeleteErrId(null), 4000);
  useAutoDismiss(confirmDeletePlanId, () => setConfirmDeletePlanId(null), 4000);

  const suggestedPlanTopics = useMemo(() => {
    const raw = [
      solution?.topic_tag?.trim() || '',
      ...errorBook.map((e) => (e.topic_tag || '').trim()),
    ].filter(Boolean);
    return Array.from(new Set(raw)).slice(0, 5);
  }, [solution?.topic_tag, errorBook]);

  useEffect(() => {
    if (userTouchedPlanRef.current) return;
    const primaryTopic = (solution?.topic_tag || errorBook[0]?.topic_tag || '').trim();
    if (!primaryTopic) return;
    setPlanTitle(`${primaryTopic} · 7日专项巩固`);
    setPlanGoal(`7 天内系统攻克「${primaryTopic}」核心推导步骤、临界条件检验与高频易错陷阱`);
  }, [solution?.topic_tag, errorBook]);

  useEffect(() => {
    const el = followupInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(38, Math.min(120, el.scrollHeight))}px`;
  }, [followupInput, activeSubTab, solution]);

  useEffect(() => {
    if (activeSubTab !== 'solve' || !solution) return;
    const totalHints = (solution.hints || []).length;
    if (totalHints <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() !== 'h') return;
      if (unlockedHints >= totalHints) return;
      if (typeof document !== 'undefined' && document.querySelector('.modal-backdrop, .drawer-backdrop')) return;
      const target = e.target as HTMLElement | null;
      const tag = (target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      e.preventDefault();
      setUnlockedHints((cur) => Math.min(totalHints, cur + 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSubTab, solution, unlockedHints]);

  useEffect(() => {
    return () => {
      const c = solveAbortRef.current;
      solveAbortRef.current = null;
      c?.abort();
    };
  }, []);

  const activeSolvedQuestion = useMemo(
    () =>
      (
        solvedQuestion.trim() ||
        question.trim() ||
        (solution ? `【${solution.topic_tag || '拍照答疑'}】配图题目` : '')
      ).trim(),
    [solvedQuestion, question, solution]
  );

  const existingErrorEntry = useMemo(
    () =>
      activeSolvedQuestion
        ? errorBook.find((it) => it.question_text.trim() === activeSolvedQuestion)
        : undefined,
    [errorBook, activeSolvedQuestion]
  );

  const errorBookSubjects = useMemo(
    () => Array.from(new Set(errorBook.map((it) => it.subject).filter(Boolean))),
    [errorBook]
  );

  const baseMatchedErrorBook = useMemo(() => {
    const kw = errorKeyword.trim().toLowerCase();
    return errorBook.filter((it) => {
      if (errorSubjectFilter !== 'ALL' && it.subject !== errorSubjectFilter) return false;
      if (!kw) return true;
      const hay = `${it.subject} ${it.topic_tag} ${it.question_text} ${it.my_mistake} ${it.key_takeaway}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [errorBook, errorSubjectFilter, errorKeyword]);

  const filteredErrorBook = useMemo(() => {
    if (errorMasteryFilter === 'ALL') return baseMatchedErrorBook;
    return baseMatchedErrorBook.filter(
      (it) => Math.min(3, Math.max(1, it.mastery_level || 1)) === errorMasteryFilter
    );
  }, [baseMatchedErrorBook, errorMasteryFilter]);

  useAutoDismiss(highlightedErrId || '', () => setHighlightedErrId(null), 1800, highlightedErrSeq);

  useEffect(() => {
    if (!externalErrorId) {
      retriedExternalErrRef.current = null;
      return;
    }
    if (activeSubTab !== 'errorbook') {
      onChangeSubTab('errorbook');
      return;
    }
    if (loadingErrorBook) return;
    const existsInAll = errorBook.some((it) => it.id === externalErrorId);
    if (!existsInAll && retriedExternalErrRef.current !== externalErrorId) {
      retriedExternalErrRef.current = externalErrorId;
      void refreshErrorBook();
      return;
    }
    const existsInFiltered = filteredErrorBook.some((it) => it.id === externalErrorId);
    if (existsInAll && !existsInFiltered) {
      setErrorSubjectFilter('ALL');
      setErrorMasteryFilter('ALL');
      setErrorKeyword('');
      return;
    }
    const targetId = externalErrorId;
    retriedExternalErrRef.current = null;
    onConsumeExternalError?.();
    if (existsInAll) {
      setHighlightedErrId(targetId);
      setHighlightedErrSeq((n) => n + 1);
      window.requestAnimationFrame(() => {
        errCardRefs.current[targetId]?.scrollIntoView({
          behavior: smoothScrollBehavior(),
          block: 'center',
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalErrorId, activeSubTab, loadingErrorBook, errorBook, filteredErrorBook, onChangeSubTab, onConsumeExternalError]);

  const clearCurrentSolutionState = () => {
    const activeCtrl = solveAbortRef.current;
    solveAbortRef.current = null;
    activeCtrl?.abort();
    setIsStreaming(false);
    setSolution(null);
    setSolvedQuestion('');
    setVerification(null);
    setFollowups([]);
    setPlotData(null);
    setPedagogyRefs([]);
    setSessionId('');
    setVariantAnswers({});
    setSavingVariantIdx(null);
    setSavedVariantIdxs({});
    setUnlockedHints(1);
    setShowFullSolution(false);
    setErrorMsg('');
    setStopNote('');
    setThinkingText('');
    setStageMsg('');
    setDraftImages([]);
    clearAttemptDraft();
  };

  const [verifyingExpr, setVerifyingExpr] = useState(false);
  const [quickError, setQuickError] = useState('');
  const [errBookNotice, setErrBookNotice] = useState('');
  useAutoDismiss(errBookNotice, () => setErrBookNotice(''), 3400);

  const handleSaveErrNote = async (itemId: string) => {
    if (savingErrEdit) return;
    setSavingErrEdit(true);
    setErrorMsg('');
    try {
      await apiJson(`/api/tutor/error-book/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ my_mistake: editMistakeVal, key_takeaway: editTakeawayVal }),
      });
      setErrorBook((prev) =>
        prev.map((x) =>
          x.id === itemId
            ? { ...x, my_mistake: editMistakeVal.trim(), key_takeaway: editTakeawayVal.trim() }
            : x
        )
      );
      setEditingErrId(null);
      setErrBookNotice('✓ 错题笔记已更新');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存错题笔记失败');
    } finally {
      setSavingErrEdit(false);
    }
  };

  const handleAttachDraftImages = async (files: FileList | File[]) => {
    const allFiles = Array.from(files);
    if (!allFiles.length) return;
    const arr = allFiles.filter((f) => f.type.startsWith('image/')).slice(0, 3);
    if (!arr.length) {
      setErrorMsg('仅支持粘贴或拖入 PNG、JPG、WebP 等图片截图');
      return;
    }
    try {
      const encoded = await Promise.all(arr.map((f) => fileToCompressedDataUrl(f)));
      setDraftImages((prev) => [...prev, ...encoded].slice(0, 3));
      if (omniTask === 'standard') {
        setOmniTask('diagnose_and_correct');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '图片处理失败');
    }
  };

  const refreshErrorBook = async () => {
    const reqId = ++errBookReqRef.current;
    setLoadingErrorBook(true);
    try {
      const res = await apiJson<{ items: ErrorBookEntry[] }>('/api/tutor/error-book');
      if (reqId !== errBookReqRef.current) return;
      setErrorBook(res.items);
      onErrorBookCountChange?.(res.items.length);
    } catch {
      /* ignore */
    } finally {
      if (reqId === errBookReqRef.current) {
        setLoadingErrorBook(false);
      }
    }
  };

  const refreshPlans = async () => {
    try {
      const res = await apiJson<{ plans: StudyPlanRecord[] }>('/api/tutor/study-plans');
      setStudyPlans(res.plans);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    refreshErrorBook();
    refreshPlans();
    apiJson<{ topics: PedagogyTopic[]; domains?: DisciplineDomain[] }>('/api/pedagogy/topics')
      .then((res) => {
        setAllTopics(res.topics || []);
        if (res.domains?.length) setDomains(res.domains);
      })
      .catch(() => {});
    const applyTutorPreferences = (prefs?: { preferred_subject?: string; preferred_grade?: string }) => {
      if (!prefs || userTouchedMetaRef.current || externalPrompt) return;
      const prefSub = prefs.preferred_subject;
      const prefGrd = prefs.preferred_grade;
      if (prefGrd) setGradeLevel(prefGrd);
      if (prefSub) {
        setSubject(prefSub);
        const hit = resolveSubjectDomainBranch(prefSub);
        if (hit) {
          setDomainId(hit.domainId);
          setBranch(hit.branch);
          const hasSavedDraft =
            typeof window !== 'undefined' &&
            window.sessionStorage?.getItem('eduforge_draft_tutor_q_v1') !== null;
          if (!hasSavedDraft) {
            const domainPreset = DOMAIN_QUICK_PRESETS.find((p) => p.domainId === hit.domainId);
            if (domainPreset) {
              setQuestion(domainPreset.question);
              if (domainPreset.plotExpr) {
                setQuickExpr(domainPreset.plotExpr);
                setActivePlotExpr(domainPreset.plotExpr);
              }
            }
          }
        }
      }
    };

    if (!externalPrompt) {
      apiJson<{ preferences?: { preferred_subject?: string; preferred_grade?: string } }>('/api/agent/memory')
        .then((res) => applyTutorPreferences(res.preferences))
        .catch(() => {});
    }

    const onPrefsUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ preferred_subject?: string; preferred_grade?: string }>).detail;
      applyTutorPreferences(detail);
    };
    window.addEventListener('eduforge:prefs-updated', onPrefsUpdated);
    return () => window.removeEventListener('eduforge:prefs-updated', onPrefsUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!didMountSubTabRef.current) {
      didMountSubTabRef.current = true;
      return;
    }
    if (activeSubTab === 'errorbook') {
      void refreshErrorBook();
    } else if (activeSubTab === 'plan') {
      void refreshPlans();
    }
    setErrorMsg('');
    setStopNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSubTab]);

  useEffect(() => {
    if (externalMindmap) {
      setInlineMindmap(externalMindmap);
      setFullWorkbenchMode('mindmap');
      onConsumeExternalMindmap?.();
    }
  }, [externalMindmap, onConsumeExternalMindmap]);

  const visiblePresets = useMemo(() => {
    const matched = DOMAIN_QUICK_PRESETS.filter((p) => p.domainId === domainId);
    const crossPicks = DOMAIN_QUICK_PRESETS.filter((p) => p.domainId !== domainId && (p.domainId === 'interdisciplinary' || p.domainId === 'math' || p.domainId === 'humanities'));
    return [...matched, ...crossPicks].slice(0, 4);
  }, [domainId]);

  useEffect(() => {
    if (externalPrompt) {
      userTouchedMetaRef.current = true;
      setSubject(externalPrompt.subject);
      setGradeLevel(externalPrompt.grade);
      setQuestion(externalPrompt.question);
      clearCurrentSolutionState();
      onSolutionReady(null, externalPrompt.question, externalPrompt.subject, externalPrompt.grade);
      onChangeSubTab('solve');
      onConsumeExternalPrompt?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt, onConsumeExternalPrompt, onChangeSubTab]);

  const handleSolve = async () => {
    if ((!question.trim() && draftImages.length === 0) || isStreaming) return;
    const prevCtrl = solveAbortRef.current;
    solveAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    solveAbortRef.current = controller;
    const prevSnapshot = {
      solution,
      solvedQuestion,
      sessionId,
      followups,
      verification,
      pedagogyRefs,
      plotData,
      unlockedHints,
      showFullSolution,
      variantAnswers,
    };
    const submittedQuestion = question.trim();

    const hasDraft = draftImages.length > 0 || studentAttempt.trim().length > 0;
    const autoTask: OmniEduTaskId = hasDraft
      ? 'diagnose_and_correct'
      : mode === 'progressive'
      ? 'mathtutor_scaffolding'
      : 'standard';
    setOmniTask(autoTask);
    setIsStreaming(true);
    setStageMsg(
      draftImages.length > 0
        ? '正在识别配图与手写草稿…'
        : studentAttempt.trim()
        ? '正在核查你的演算思路并定位卡点…'
        : '正在审题并梳理步骤…'
    );
    setThinkingText('');
    setErrorMsg('');
    setStopNote('');
    setSolution(null);
    setSessionId('');
    setFollowups([]);
    setVerification(null);
    setPedagogyRefs([]);
    setPlotData(null);
    setUnlockedHints(1);
    setShowFullSolution(mode === 'walkthrough');
    setVariantAnswers({});

    try {
      await postSseStream<{
        session_id?: string;
        solution: TutorSolution;
        verification: VerificationReport;
        pedagogy_refs?: PedagogyTopic[];
        plot_data?: FunctionPlotData | null;
      }>(
        '/api/tutor/solve',
        {
          subject,
          grade_level: gradeLevel,
          domain: domainId,
          branch,
          question,
          mode,
          pedagogical_task: autoTask,
          student_attempt: studentAttempt,
          images: draftImages,
        },
        {
          onStage: (_, msg) => {
            if (solveAbortRef.current === controller) setStageMsg(msg);
          },
          onThinking: (delta) => {
            if (solveAbortRef.current === controller) setThinkingText((prev) => prev + delta);
          },
          onResult: (data) => {
            if (solveAbortRef.current !== controller) return;
            if (data.session_id) setSessionId(data.session_id);
            const snapQ =
              submittedQuestion ||
              `【${data.solution.topic_tag || '拍照答疑'}】配图题目（${
                data.solution.known_conditions?.[0]?.slice(0, 48) || data.solution.final_answer?.slice(0, 36) || '草稿识别'
              }）`;
            setSolvedQuestion(snapQ);
            setSolution(data.solution);
            setVerification(data.verification);
            setPedagogyRefs(data.pedagogy_refs || []);
            setPlotData(data.plot_data || null);
            setShowFullSolution(mode === 'walkthrough');
            const diagFirstErr = data.solution.draft_diagnosis?.first_error?.trim();
            if (diagFirstErr) {
              setMistakeNote((prev) => (prev.trim() ? prev : diagFirstErr));
            }
            onSolutionReady(data.solution, snapQ, subject, gradeLevel);
            onArtifactsChanged();
          },
          onError: (msg) => {
            if (solveAbortRef.current === controller) setErrorMsg(msg);
          },
        },
        controller.signal
      );
    } catch (err) {
      if (isAbortError(err)) {
        if (solveAbortRef.current === controller) {
          setSolution(prevSnapshot.solution);
          setSolvedQuestion(prevSnapshot.solvedQuestion);
          setSessionId(prevSnapshot.sessionId);
          setFollowups(prevSnapshot.followups);
          setVerification(prevSnapshot.verification);
          setPedagogyRefs(prevSnapshot.pedagogyRefs);
          setPlotData(prevSnapshot.plotData);
          setUnlockedHints(prevSnapshot.unlockedHints);
          setShowFullSolution(prevSnapshot.showFullSolution);
          setVariantAnswers(prevSnapshot.variantAnswers);
          setErrorMsg('');
          setStopNote('已停止本次解答，原输入草稿与上一份解析均已保留。');
        }
      } else if (solveAbortRef.current === controller) {
        setErrorMsg(err instanceof Error ? err.message : '请求失败');
      }
    } finally {
      if (solveAbortRef.current === controller) {
        solveAbortRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleSendFollowup = async (overrideText?: string) => {
    const qText = (overrideText ?? followupInput).trim();
    if (!qText || sendingFollowup || followupInFlightRef.current || !solution) return;
    followupInFlightRef.current = true;
    if (!overrideText) clearFollowupDraft();
    setSendingFollowup(true);
    const optimisticUser: TutorFollowupMsg = {
      id: `local_${Date.now()}`,
      session_id: sessionId || 'local',
      role: 'user',
      content: qText,
      created_at: Date.now() / 1000,
    };
    setFollowups((prev) => [...prev, optimisticUser]);
    try {
      const res = await apiJson<{ ok: boolean; session_id: string; reply: TutorFollowupMsg }>(
        '/api/tutor/followup',
        {
          method: 'POST',
          body: JSON.stringify({
            session_id: sessionId,
            question_context: activeSolvedQuestion,
            solution_summary: `${solution.final_answer}\n${(solution.steps || []).map((s) => `${s.step}. ${s.title}: ${s.derivation}`).join('\n')}`,
            followup_question: qText,
            subject,
            pedagogical_task: omniTask,
          }),
        }
      );
      if (res.session_id) setSessionId(res.session_id);
      if (res.reply) {
        setFollowups((prev) => [...prev, res.reply]);
        window.setTimeout(() => {
          followupEndRef.current?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'nearest' });
        }, 50);
      }
    } catch (err) {
      setFollowups((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      if (!overrideText) setFollowupInput((curr) => (curr.trim() ? curr : qText));
      setErrorMsg(err instanceof Error ? err.message : '追问请求失败');
    } finally {
      followupInFlightRef.current = false;
      setSendingFollowup(false);
    }
  };

  const handleQuickVerify = async () => {
    if (!quickExpr.trim() || verifyingExpr) return;
    setVerifyingExpr(true);
    setQuickError('');
    try {
      const res = await apiJson<{ verification: { badge: string; detail: string } }>(
        '/api/tutor/verify-expression',
        { method: 'POST', body: JSON.stringify({ expression: quickExpr }) }
      );
      setQuickResult(res.verification);
    } catch (err) {
      setQuickResult(null);
      setQuickError(err instanceof Error ? err.message : '算式校验未完成，请检查括号或乘号书写');
    } finally {
      setVerifyingExpr(false);
    }
  };

  const handleSaveToErrorBook = async () => {
    if (!solution || savingErrorBook || saveErrorBookLockRef.current) return;
    saveErrorBookLockRef.current = true;
    setSavingErrorBook(true);
    setErrorMsg('');
    try {
      await apiJson('/api/tutor/error-book', {
        method: 'POST',
        body: JSON.stringify({
          subject,
          grade_level: gradeLevel,
          topic_tag: solution.topic_tag,
          question_text: activeSolvedQuestion,
          my_mistake: mistakeNote || '推导步骤容易遗漏边界/定义域检验',
          key_takeaway: solution.knowledge_graph?.core_concept || solution.final_answer,
          solution_json: solution,
        }),
      });
      setSavedToast(existingErrorEntry ? '已更新错题本笔记。' : '已加入错题本。');
      setMistakeNote('');
      await refreshErrorBook();
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加入错题本失败');
    } finally {
      saveErrorBookLockRef.current = false;
      setSavingErrorBook(false);
    }
  };

  const handleSetMastery = async (itemId: string, lvl: number) => {
    if (masteryLockRef.current.has(itemId)) return;
    masteryLockRef.current.add(itemId);
    const prevLevel = errorBook.find((it) => it.id === itemId)?.mastery_level || 1;
    setErrorBook((prev) => prev.map((it) => (it.id === itemId ? { ...it, mastery_level: lvl } : it)));
    setUpdatingMasteryId(itemId);
    setErrorMsg('');
    try {
      await apiJson(`/api/tutor/error-book/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ mastery_level: lvl }),
      });
    } catch (err) {
      setErrorBook((prev) => prev.map((it) => (it.id === itemId ? { ...it, mastery_level: prevLevel } : it)));
      setErrorMsg(err instanceof Error ? err.message : '更新掌握星级失败');
    } finally {
      masteryLockRef.current.delete(itemId);
      setUpdatingMasteryId((cur) => (cur === itemId ? null : cur));
    }
  };

  const handleCreatePlan = async () => {
    if (creatingPlan) return;
    setCreatingPlan(true);
    setErrorMsg('');
    try {
      const rawCustom = planTitle
        .trim()
        .replace(/[·\s]*(7日|七日)?(复习|学习)?计划$/g, '')
        .trim();
      const errTags = errorBook.slice(0, 3).map((e) => e.topic_tag);
      const mergedTopics = rawCustom
        ? [rawCustom, ...errTags.filter((t) => t !== rawCustom)].slice(0, 3)
        : errTags.length
        ? errTags
        : [solution?.topic_tag || planTitle.trim() || '核心专题巩固'];
      const res = await apiJson<{ plan: StudyPlanRecord }>('/api/tutor/study-plans', {
        method: 'POST',
        body: JSON.stringify({
          title: planTitle,
          goal: planGoal,
          weak_topics: mergedTopics,
          daily_minutes: 45,
        }),
      });
      setStudyPlans((prev) => [res.plan, ...prev]);
      setMobilePane('stage');
      setPlanNotice('✓ 已生成 7 日复习计划并同步写入学习动态日历');
      setPlanNoticeSeq((n) => n + 1);
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成复习计划失败');
    } finally {
      setCreatingPlan(false);
    }
  };

  const handlePushSandboxPreset = (preset: SandboxPresetConfig) => {
    setActivePreset(preset);
    setActivePresetNonce((n) => n + 1);
    if (preset.expr && !preset.dimension) {
      setQuickExpr(preset.expr);
      setActivePlotExpr(preset.expr);
    }
    setMobilePane('stage');
    stageRef.current?.scrollTo({ top: 0, behavior: smoothScrollBehavior() });
  };

  const handleBuildMindmapFromTopic = async (topic: PedagogyTopic) => {
    try {
      const res = await apiJson<{ mindmap: MindMapRecord }>('/api/mindmap/from-topic', {
        method: 'POST',
        body: JSON.stringify({ topic_id: topic.id }),
      });
      setInlineMindmap(res.mindmap);
      setActivePreset({ preset_id: 'custom', dimension: 'mindmap' });
      setActivePresetNonce((n) => n + 1);
      onArtifactsChanged();
      setMobilePane('stage');
      scrollStageToTop(stageRef.current);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成思维导图失败，请稍后重试');
    }
  };

  if (activeSubTab === 'mindmap') {
    return (
      <div className="pane-stage hk-mindmap-fullstage" data-testid="full-mindmap-workspace">
        <div className="stage-inner" style={{ maxWidth: 1180 }}>
          <div className="folio-strip" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="serif-heading" style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>
                图形画板与思维导图
              </h2>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                绘制思维导图、函数图像与三维几何图形
              </div>
            </div>
            <div
              className="hk-segmented"
              role="tablist"
              aria-label="全屏导图与画板模式切换"
              style={{ '--seg-count': 2, '--seg-index': fullWorkbenchMode === 'mindmap' ? 0 : 1 } as React.CSSProperties}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const next = fullWorkbenchMode === 'mindmap' ? 'space' : 'mindmap';
                setFullWorkbenchMode(next);
                const container = e.currentTarget;
                window.requestAnimationFrame(() => {
                  const targetBtn = container.querySelector<HTMLButtonElement>(
                    `[data-testid="full-mode-${next}"]`
                  );
                  targetBtn?.focus();
                });
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={fullWorkbenchMode === 'mindmap'}
                tabIndex={fullWorkbenchMode === 'mindmap' ? 0 : -1}
                className={`hk-segmented-btn ${fullWorkbenchMode === 'mindmap' ? 'active' : ''}`}
                onClick={() => setFullWorkbenchMode('mindmap')}
                data-testid="full-mode-mindmap"
              >
                思维导图
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={fullWorkbenchMode === 'space'}
                tabIndex={fullWorkbenchMode === 'space' ? 0 : -1}
                className={`hk-segmented-btn ${fullWorkbenchMode === 'space' ? 'active' : ''}`}
                onClick={() => setFullWorkbenchMode('space')}
                data-testid="full-mode-space"
              >
                函数与三维画板
              </button>
            </div>
          </div>

          <Suspense
            fallback={
              <div className="paper-folio" style={{ padding: 28, textAlign: 'center', fontSize: 12.5, color: 'var(--ink-muted)' }}>
                正在载入图形与思维导图画板…
              </div>
            }
          >
            {fullWorkbenchMode === 'mindmap' ? (
              <div key="wb-mindmap" className="paper-folio hk-stage-swap" style={{ padding: '16px 20px' }}>
                <MindMapDrawioWorkbench
                  subject={subject}
                  domainId={domainId}
                  branch={branch}
                  externalMap={inlineMindmap}
                  onArtifactsChanged={onArtifactsChanged}
                  onTransferToTeach={(targetTab, mapTitle, material, meta) =>
                    onTransferToTeach({
                      title: mapTitle,
                      subject: meta?.subject || subject,
                      grade_level: gradeLevel,
                      domain: meta?.domainId || domainId,
                      branch: meta?.branch || branch,
                      context_summary: material,
                      target_tab: targetTab,
                    })
                  }
                />
              </div>
            ) : (
              <div key="wb-space" className="hk-stage-swap">
                <FunctionPlotCard
                  initialExpr={activePlotExpr}
                  initialPlotData={plotData}
                  activePreset={activePreset}
                  activePresetNonce={activePresetNonce}
                  subject={subject}
                  domainId={domainId}
                  branch={branch}
                  externalMindmap={inlineMindmap}
                  onArtifactsChanged={onArtifactsChanged}
                  onOpenInsertedTarget={onOpenInsertedTarget}
                  onTransferToTeach={(targetTab, mapTitle, material, meta) =>
                    onTransferToTeach({
                      title: mapTitle,
                      subject: meta?.subject || subject,
                      grade_level: gradeLevel,
                      domain: meta?.domainId || domainId,
                      branch: meta?.branch || branch,
                      context_summary: material,
                      target_tab: targetTab,
                    })
                  }
                />
              </div>
            )}
          </Suspense>
        </div>
      </div>
    );
  }

  const tutorTopTabs = (
    <div
      className="no-print"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 10,
        padding: '8px 22px',
        background: 'var(--bg-paper)',
        borderBottom: '1px solid var(--border-hairline)',
      }}
    >
      <div
        className="hk-segmented"
        role="tablist"
        aria-label="答疑、错题本与复习计划切换"
        style={{
          '--seg-count': 3,
          '--seg-index': activeSubTab === 'errorbook' ? 1 : activeSubTab === 'plan' ? 2 : 0,
        } as React.CSSProperties}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const tabs: ('solve' | 'errorbook' | 'plan')[] = ['solve', 'errorbook', 'plan'];
          const curIdx = Math.max(0, tabs.indexOf(activeSubTab === 'errorbook' ? 'errorbook' : activeSubTab === 'plan' ? 'plan' : 'solve'));
          const next = tabs[(curIdx + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          onChangeSubTab(next);
          const container = e.currentTarget;
          window.requestAnimationFrame(() => {
            container.querySelector<HTMLButtonElement>(`[data-testid="tutor-tab-${next}"]`)?.focus();
          });
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'solve'}
          tabIndex={activeSubTab === 'solve' ? 0 : -1}
          className={`hk-segmented-btn ${activeSubTab === 'solve' ? 'active' : ''}`}
          style={{ padding: '5px 14px', fontSize: 12.5 }}
          onClick={() => onChangeSubTab('solve')}
          data-testid="tutor-tab-solve"
        >
          分步答疑与验算
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'errorbook'}
          tabIndex={activeSubTab === 'errorbook' ? 0 : -1}
          className={`hk-segmented-btn ${activeSubTab === 'errorbook' ? 'active' : ''}`}
          style={{ padding: '5px 14px', fontSize: 12.5 }}
          onClick={() => onChangeSubTab('errorbook')}
          data-testid="tutor-tab-errorbook"
        >
          {`错题本 (${errorBook.length})`}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'plan'}
          tabIndex={activeSubTab === 'plan' ? 0 : -1}
          className={`hk-segmented-btn ${activeSubTab === 'plan' ? 'active' : ''}`}
          style={{ padding: '5px 14px', fontSize: 12.5 }}
          onClick={() => onChangeSubTab('plan')}
          data-testid="tutor-tab-plan"
        >
          {`复习计划 (${studyPlans.length})`}
        </button>
      </div>
    </div>
  );

  if (activeSubTab === 'errorbook') {
    return (
      <>
        {tutorTopTabs}
        <div key="sub-errorbook" className="pane-stage hk-stage-swap hk-tutor-substage">
        <div className="stage-inner" style={{ maxWidth: 900 }}>
          {errorMsg && (
            <div className="callout-danger" style={{ marginBottom: 12, fontSize: 12.5 }}>
              {errorMsg}
            </div>
          )}
          <div className="paper-folio">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="serif-heading" style={{ margin: 0, fontSize: 20 }}>错题本</h2>
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                  点击星标记录掌握程度，支持按学科与关键词检索巩固
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="stamp-badge stamp-accent mono-num">
                  {filteredErrorBook.length === errorBook.length
                    ? `共 ${errorBook.length} 题`
                    : `筛选 ${filteredErrorBook.length} / ${errorBook.length} 题`}
                </span>
                {filteredErrorBook.length > 0 && onStartRemediationExam && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={generatingErrQuiz}
                    data-testid="btn-errorbook-quiz"
                    onClick={async () => {
                      if (generatingErrQuiz) return;
                      setGeneratingErrQuiz(true);
                      setErrorMsg('');
                      try {
                        const topics = Array.from(
                          new Set(filteredErrorBook.map((x) => x.topic_tag).filter(Boolean))
                        ).slice(0, 4);
                        const res = await apiJson<{ exam_record?: { id: string }; exam_id?: string }>(
                          '/api/agent/memory/remediation-quiz',
                          {
                            method: 'POST',
                            body: JSON.stringify({ topics, weak_topics: topics, count: 4 }),
                          }
                        );
                        const examId = res.exam_record?.id || res.exam_id;
                        if (examId) {
                          onArtifactsChanged();
                          onStartRemediationExam(examId);
                        }
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : '生成错题巩固卷失败');
                      } finally {
                        setGeneratingErrQuiz(false);
                      }
                    }}
                  >
                    {generatingErrQuiz ? '组卷中…' : '生成错题巩固卷'}
                  </button>
                )}
              </div>
            </div>

            {errorBook.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    className="select"
                    style={{ width: 156, padding: '6px 10px', fontSize: 12.5 }}
                    value={errorSubjectFilter}
                    onChange={(e) => setErrorSubjectFilter(e.target.value)}
                    aria-label="错题学科筛选"
                    data-testid="errorbook-subject-filter"
                  >
                    <option value="ALL">全部学科</option>
                    {errorBookSubjects.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                  <div className="hk-input-clear-wrap" style={{ flex: 1, minWidth: 200 }}>
                    <input
                      className="input"
                      style={{ width: '100%', padding: '6px 30px 6px 10px', fontSize: 12.5 }}
                      value={errorKeyword}
                      onChange={(e) => setErrorKeyword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && errorKeyword && !e.nativeEvent.isComposing) {
                          e.stopPropagation();
                          setErrorKeyword('');
                        }
                      }}
                      placeholder="搜索知识点、题干、错因或要点总结…"
                      data-testid="errorbook-keyword-input"
                    />
                    {errorKeyword && (
                      <button
                        type="button"
                        className="hk-input-clear-btn"
                        aria-label="清空搜索词"
                        onClick={() => setErrorKeyword('')}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {(errorSubjectFilter !== 'ALL' || errorMasteryFilter !== 'ALL' || errorKeyword.trim()) && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setErrorSubjectFilter('ALL');
                        setErrorMasteryFilter('ALL');
                        setErrorKeyword('');
                      }}
                    >
                      清除筛选
                    </button>
                  )}
                </div>
                <div
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
                  data-testid="errorbook-mastery-filter"
                >
                  {(
                    [
                      { id: 'ALL', label: '全部掌握度', count: baseMatchedErrorBook.length },
                      {
                        id: 1,
                        label: '★ 待巩固',
                        count: baseMatchedErrorBook.filter((x) => Math.min(3, Math.max(1, x.mastery_level || 1)) === 1).length,
                      },
                      {
                        id: 2,
                        label: '★★ 较熟悉',
                        count: baseMatchedErrorBook.filter((x) => Math.min(3, Math.max(1, x.mastery_level || 1)) === 2).length,
                      },
                      {
                        id: 3,
                        label: '★★★ 已掌握',
                        count: baseMatchedErrorBook.filter((x) => Math.min(3, Math.max(1, x.mastery_level || 1)) === 3).length,
                      },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={String(chip.id)}
                      type="button"
                      className={`hk-chip-btn tabular-nums ${errorMasteryFilter === chip.id ? 'active' : ''}`}
                      style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                      aria-pressed={errorMasteryFilter === chip.id}
                      onClick={() => setErrorMasteryFilter(chip.id)}
                      data-testid={`errorbook-mastery-chip-${chip.id}`}
                    >
                      <span>{chip.label} ({chip.count})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {errBookNotice && (
              <div className="callout-verified hk-stage-swap" style={{ fontSize: 12.5 }}>
                {errBookNotice}
              </div>
            )}

            {errorBook.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: 'var(--ink-muted)' }}>
                暂无错题记录，在答疑解析底部点击「收入错题本」即可沉淀。
              </div>
            ) : filteredErrorBook.length === 0 ? (
              <div
                style={{
                  padding: 28,
                  textAlign: 'center',
                  color: 'var(--ink-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>未找到匹配的错题记录，请调整学科、掌握度或关键词筛选条件。</div>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  onClick={() => {
                    setErrorSubjectFilter('ALL');
                    setErrorMasteryFilter('ALL');
                    setErrorKeyword('');
                  }}
                >
                  清除筛选条件
                </button>
              </div>
            ) : (
              <div key={`${errorSubjectFilter}-${errorMasteryFilter}-${Boolean(errorKeyword.trim())}`} className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {filteredErrorBook.map((item) => (
                  <div
                    key={item.id}
                    ref={(el) => { errCardRefs.current[item.id] = el; }}
                    data-testid={`err-card-${item.id}`}
                    data-highlighted={highlightedErrId === item.id ? 'true' : undefined}
                    style={{
                      borderTop: highlightedErrId === item.id ? 'none' : '1px solid var(--border-hairline)',
                      border: highlightedErrId === item.id ? '1.5px solid var(--accent)' : undefined,
                      borderRadius: highlightedErrId === item.id ? 12 : undefined,
                      background: highlightedErrId === item.id ? 'var(--accent-soft)' : undefined,
                      padding: highlightedErrId === item.id ? '14px 14px 12px' : '14px 0 0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      transition: 'background-color 220ms var(--ease-out-expo), border-color 220ms var(--ease-out-expo)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="stamp-badge stamp-accent">{item.subject}</span>
                        <span className="stamp-badge stamp-warn">{item.topic_tag}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, marginRight: 6 }} title="掌握程度">
                          {[1, 2, 3].map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: 3, transition: 'transform 160ms var(--ease-spring)' }}
                              disabled={updatingMasteryId === item.id}
                              onClick={() => handleSetMastery(item.id, lvl)}
                              aria-label={`标记为 ${lvl} 星掌握`}
                            >
                              <IconStarBadge
                                size={15}
                                filled={lvl <= (item.mastery_level || 1)}
                                color={lvl <= (item.mastery_level || 1) ? '#9A5B13' : 'var(--ink-faint)'}
                              />
                            </button>
                          ))}
                          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginLeft: 3, fontWeight: 600 }}>
                            {(item.mastery_level || 1) >= 3 ? '已掌握' : (item.mastery_level || 1) === 2 ? '较熟悉' : '待巩固'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            if (editingErrId === item.id) {
                              setEditingErrId(null);
                            } else {
                              setEditingErrId(item.id);
                              setEditMistakeVal(item.my_mistake || '');
                              setEditTakeawayVal(item.key_takeaway || '');
                            }
                          }}
                          data-testid={`err-edit-btn-${item.id}`}
                        >
                          <IconEditPen size={13} color="var(--accent)" /> {editingErrId === item.id ? '收起编辑' : '编辑笔记'}
                        </button>
                        <CopyActionBtn
                          text={`【错题】${item.question_text}\n【错因】${item.my_mistake}\n【要点】${item.key_takeaway}`}
                          compact
                        />
                        {(() => {
                          const solObj = (item.solution || {}) as Record<string, unknown>;
                          const wbCourseId = typeof solObj.course_id === 'string' ? solObj.course_id : '';
                          const wbLecId = typeof solObj.lecture_id === 'string' ? solObj.lecture_id : undefined;
                          const solSteps = Array.isArray(solObj.steps) ? solObj.steps : [];
                          const hasOrigSol =
                            solSteps.length > 0 ||
                            Boolean(solObj.final_answer) ||
                            Boolean(solObj.explanation);
                          return (
                            <>
                              {wbCourseId && onOpenCourseWhiteboard && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => onOpenCourseWhiteboard(wbCourseId, wbLecId)}
                                  data-testid={`err-open-wb-${item.id}`}
                                >
                                  回看课堂板书 ↗
                                </button>
                              )}
                              {hasOrigSol && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  aria-expanded={Boolean(expandedErrSolIds[item.id])}
                                  onClick={() =>
                                    setExpandedErrSolIds((prev) => ({
                                      ...prev,
                                      [item.id]: !prev[item.id],
                                    }))
                                  }
                                  data-testid={`err-toggle-sol-${item.id}`}
                                >
                                  {expandedErrSolIds[item.id] ? '收起原解析 ▴' : '查看原解析 ▾'}
                                </button>
                              )}
                            </>
                          );
                        })()}
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          onClick={() => {
                            userTouchedMetaRef.current = true;
                            setSubject(item.subject);
                            setGradeLevel(item.grade_level);
                            const simPrompt = `请围绕专题「${item.topic_tag}」，针对我此前出现的典型错因（${item.my_mistake.slice(
                              0,
                              64
                            )}），出一道同类梯度变式题，并提供分步引导与检验。`;
                            setQuestion(simPrompt);
                            clearCurrentSolutionState();
                            onSolutionReady(null, simPrompt, item.subject, item.grade_level);
                            onChangeSubTab('solve');
                            setMobilePane('input');
                          }}
                          data-testid={`err-practice-similar-${item.id}`}
                        >
                          练同类题 →
                        </button>
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          onClick={() => {
                            userTouchedMetaRef.current = true;
                            setSubject(item.subject);
                            setGradeLevel(item.grade_level);
                            setQuestion(item.question_text);
                            clearCurrentSolutionState();
                            onSolutionReady(null, item.question_text, item.subject, item.grade_level);
                            onChangeSubTab('solve');
                            setMobilePane('input');
                          }}
                        >
                          重做此题
                        </button>
                        {confirmDeleteErrId === item.id ? (
                          <span className="hk-inline-confirm">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              onClick={async () => {
                                setConfirmDeleteErrId(null);
                                try {
                                  setErrorMsg('');
                                  await apiJson(`/api/tutor/error-book/${item.id}`, { method: 'DELETE' });
                                  await refreshErrorBook();
                                } catch (err) {
                                  setErrorMsg(err instanceof Error ? err.message : '移除错题失败');
                                }
                              }}
                            >
                              确认移除
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmDeleteErrId(null)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label="删除错题"
                            onClick={() => setConfirmDeleteErrId(item.id)}
                          >
                            <IconTrashClean size={14} color="var(--seal)" />
                          </button>
                        )}
                      </div>
                    </div>
                    <MathText text={item.question_text} />
                    {editingErrId === item.id ? (
                      <div className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', borderRadius: 8, background: 'var(--bg-subtle)', border: '1px solid var(--border-strong)' }}>
                        <div>
                          <label className="field-label">我的错因</label>
                          <input
                            className="input"
                            value={editMistakeVal}
                            onChange={(e) => setEditMistakeVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing) return;
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingErrId(null);
                              } else if (
                                e.key === 'Enter' &&
                                (e.ctrlKey || e.metaKey) &&
                                !savingErrEdit
                              ) {
                                e.preventDefault();
                                void handleSaveErrNote(item.id);
                              }
                            }}
                            data-testid={`err-mistake-input-${item.id}`}
                          />
                        </div>
                        <div>
                          <label className="field-label">要点总结</label>
                          <textarea
                            className="textarea"
                            rows={2}
                            value={editTakeawayVal}
                            onChange={(e) => setEditTakeawayVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing) return;
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingErrId(null);
                              } else if (
                                e.key === 'Enter' &&
                                (e.ctrlKey || e.metaKey) &&
                                !savingErrEdit
                              ) {
                                e.preventDefault();
                                void handleSaveErrNote(item.id);
                              }
                            }}
                            data-testid={`err-takeaway-input-${item.id}`}
                          />
                        </div>
                        {(/\$|\\[a-zA-Z]/.test(editMistakeVal) || /\$|\\[a-zA-Z]/.test(editTakeawayVal)) && (
                          <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', fontSize: 12 }}>
                            <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>公式排版预览</div>
                            {editMistakeVal.trim() && (
                              <div><strong>我的错因：</strong><MathText inline text={editMistakeVal} /></div>
                            )}
                            {editTakeawayVal.trim() && (
                              <div style={{ marginTop: 2 }}><strong>要点总结：</strong><MathText inline text={editTakeawayVal} /></div>
                            )}
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingErrId(null)}>
                            取消
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={savingErrEdit}
                            data-testid={`err-save-note-btn-${item.id}`}
                            onClick={() => void handleSaveErrNote(item.id)}
                          >
                            {savingErrEdit ? '保存中…' : '保存笔记'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="callout-danger" style={{ fontSize: 12.5 }}>
                          <strong>我的错因：</strong><MathText text={item.my_mistake} />
                        </div>
                        <div className="callout-verified" style={{ fontSize: 12.5 }}>
                          <strong>要点总结：</strong><MathText text={item.key_takeaway} />
                        </div>
                        {(() => {
                          const solObj = (item.solution || {}) as Record<string, unknown>;
                          const solSteps = Array.isArray(solObj.steps)
                            ? (solObj.steps as { step?: number; title?: string; derivation?: string }[])
                            : [];
                          const finalAns = typeof solObj.final_answer === 'string' ? solObj.final_answer : '';
                          const expl = typeof solObj.explanation === 'string' ? solObj.explanation : '';
                          if (!solSteps.length && !finalAns && !expl) return null;
                          return (
                            <div className={`hk-accordion-wrap ${expandedErrSolIds[item.id] ? 'open' : ''}`}>
                              <div className="hk-accordion-inner">
                                <div
                                  style={{
                                    marginTop: 4,
                                    padding: '10px 12px',
                                    borderRadius: 8,
                                    background: 'var(--bg-subtle)',
                                    border: '1px solid var(--border-hairline)',
                                    fontSize: 12.5,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 6,
                                  }}
                                  data-testid={`err-orig-sol-${item.id}`}
                                >
                                  <div style={{ fontWeight: 700, color: 'var(--accent)' }}>原题参考解析</div>
                                  {solSteps.map((st, sIdx) => (
                                    <div key={sIdx}>
                                      <strong>第 {st.step ?? sIdx + 1} 步（{st.title || '关键推导'}）：</strong>
                                      <MathText text={st.derivation || ''} />
                                    </div>
                                  ))}
                                  {expl && <MathText text={expl} />}
                                  {finalAns && (
                                    <div style={{ color: 'var(--success)', fontWeight: 700 }}>
                                      标准结论：<MathText inline text={finalAns} />
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </div>
      </>
    );
  }

  if (activeSubTab === 'plan') {
    return (
      <>
        {tutorTopTabs}
        <div className="mobile-tutor-toggle no-print" data-testid="plan-mobile-pane-toggle">
          <div
            className="hk-segmented"
            role="tablist"
            aria-label="复习计划详情与目标设定切换"
            style={{ width: '100%', '--seg-count': 2, '--seg-index': mobilePane === 'stage' ? 0 : 1 } as React.CSSProperties}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const next = mobilePane === 'stage' ? 'input' : 'stage';
              setMobilePane(next);
              const container = e.currentTarget;
              window.requestAnimationFrame(() => {
                container.querySelector<HTMLButtonElement>(`[data-plan-pane="${next}"]`)?.focus();
              });
            }}
          >
            <button
              type="button"
              role="tab"
              data-plan-pane="stage"
              aria-selected={mobilePane === 'stage'}
              tabIndex={mobilePane === 'stage' ? 0 : -1}
              className={`hk-segmented-btn ${mobilePane === 'stage' ? 'active' : ''}`}
              style={{ padding: '6px 10px', fontSize: 12.5 }}
              onClick={() => setMobilePane('stage')}
            >
              复习计划详情{studyPlans.length > 0 ? `（${studyPlans.length}）` : ''}
            </button>
            <button
              type="button"
              role="tab"
              data-plan-pane="input"
              aria-selected={mobilePane === 'input'}
              tabIndex={mobilePane === 'input' ? 0 : -1}
              className={`hk-segmented-btn ${mobilePane === 'input' ? 'active' : ''}`}
              style={{ padding: '6px 10px', fontSize: 12.5 }}
              onClick={() => setMobilePane('input')}
            >
              计划目标设定
            </button>
          </div>
        </div>
        <div key="sub-plan" className="desk-split hk-tutor-desk-split hk-stage-swap">
        <div className={`pane-intent ${mobilePane === 'input' ? '' : 'mobile-hidden-pane'}`}>
          <div className="pane-intent-scroll">
            <div>
              <h2 className="serif-heading" style={{ margin: '0 0 6px', fontSize: 17 }}>7 日复习计划</h2>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', margin: 0, lineHeight: 1.6 }}>
                根据薄弱专题安排每日复习任务，支持导出日历与计划表。
              </p>
            </div>
            {suggestedPlanTopics.length > 0 && (
              <div className="pane-section-div" data-testid="tutor-plan-topic-chips">
                <label className="field-label">薄弱专题快捷带入</label>
                <div className="preset-strip">
                  {suggestedPlanTopics.map((tp) => {
                    const isPicked = planTitle.includes(tp);
                    return (
                      <button
                        key={tp}
                        type="button"
                        className={`hk-chip-btn ${isPicked ? 'active' : ''}`}
                        style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                        onClick={() => {
                          userTouchedPlanRef.current = true;
                          setPlanTitle(`${tp} · 7日专项巩固`);
                          setPlanGoal(`7 天内系统攻克「${tp}」核心推导步骤、临界条件检验与高频易错陷阱`);
                        }}
                      >
                        {tp}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="pane-section-div">
              <label className="field-label">计划标题</label>
              <input
                className="input"
                value={planTitle}
                onChange={(e) => {
                  userTouchedPlanRef.current = true;
                  setPlanTitle(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !creatingPlan) {
                    e.preventDefault();
                    void handleCreatePlan();
                  }
                }}
              />
            </div>
            <div>
              <label className="field-label">7 日验收目标</label>
              <textarea
                className="textarea"
                rows={4}
                value={planGoal}
                onChange={(e) => {
                  userTouchedPlanRef.current = true;
                  setPlanGoal(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && !creatingPlan) {
                    e.preventDefault();
                    void handleCreatePlan();
                  }
                }}
              />
            </div>
          </div>
          <div className="pane-sticky-cta">
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleCreatePlan}
              disabled={creatingPlan}
              data-testid="btn-create-study-plan"
            >
              <IconCalendarPlan size={15} />
              {creatingPlan ? '生成中…' : '生成复习计划'}
            </button>
          </div>
        </div>

        <div className={`pane-stage ${mobilePane === 'stage' ? '' : 'mobile-hidden-pane'}`}>
          <div className="stage-inner">
            {errorMsg && (
              <div className="callout-danger" style={{ marginBottom: 12, fontSize: 12.5 }}>
                {errorMsg}
              </div>
            )}
            {planNotice && (
              <div
                className="callout-verified hk-stage-swap"
                style={{ marginBottom: 12, fontSize: 12.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}
              >
                <span>{planNotice}</span>
                {onOpenCalendar && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--accent)', fontWeight: 700, padding: '2px 8px', height: 24 }}
                    onClick={onOpenCalendar}
                  >
                    查看学习日历 →
                  </button>
                )}
              </div>
            )}
            <div className="paper-folio-sheet">
              <h2 className="serif-heading" style={{ margin: '0 0 14px', fontSize: 19 }}>可执行 7 日复习档案</h2>
              {studyPlans.length === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: 'var(--ink-muted)' }}>
                  在左侧填写目标后点击生成，日历事件将可直接导入系统日历。
                </div>
              ) : (
                studyPlans.map((pl) => (
                  <div key={pl.id} style={{ marginBottom: 24, paddingBottom: 16, borderBottom: '1px solid var(--border-hairline)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                      <div>
                        <div className="serif-heading" style={{ fontWeight: 700, fontSize: 16.5 }}>{pl.title}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>{pl.goal}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        {onOpenCalendar && (
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            onClick={onOpenCalendar}
                            data-testid={`btn-plan-open-calendar-${pl.id}`}
                          >
                            <IconCalendarPlan size={13} color="var(--accent)" /> 查看学习日历 →
                          </button>
                        )}
                        <CopyActionBtn
                          getText={() =>
                            [
                              `【7日复习计划】${pl.title}`,
                              `【目标】${pl.goal}`,
                              ...pl.days.map(
                                (d) => `${d.day}（${d.minutes || 45} 分钟）｜${d.focus}：${d.task}（验收：${d.checkpoint}）`
                              ),
                            ].join('\n')
                          }
                          label="复制计划"
                          compact
                        />
                        {pl.ics_artifact && (
                          <a
                            href={resolveApiUrl(pl.ics_artifact.download_url)}
                            download
                            onClick={(e) => handleSafeDownload(e, pl.ics_artifact?.download_url, pl.ics_artifact?.filename || `${pl.title}.ics`)}
                            className="btn btn-primary btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <IconDownloadBox size={13} /> 导出日历
                          </a>
                        )}
                        {pl.docx_artifact && (
                          <a
                            href={resolveApiUrl(pl.docx_artifact.download_url)}
                            download
                            onClick={(e) => handleSafeDownload(e, pl.docx_artifact?.download_url, pl.docx_artifact?.filename || `${pl.title}.docx`)}
                            className="btn btn-surface btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <IconDownloadBox size={13} /> 导出计划表
                          </a>
                        )}
                        {confirmDeletePlanId === pl.id ? (
                          <span className="hk-inline-confirm">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              onClick={async () => {
                                setConfirmDeletePlanId(null);
                                try {
                                  await apiJson(`/api/tutor/study-plans/${pl.id}`, { method: 'DELETE' });
                                  setStudyPlans((prev) => prev.filter((x) => x.id !== pl.id));
                                  onArtifactsChanged();
                                } catch (err) {
                                  setErrorMsg(err instanceof Error ? err.message : '删除复习计划失败');
                                }
                              }}
                            >
                              确认删除
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDeletePlanId(null)}>
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label="删除复习计划"
                            onClick={() => setConfirmDeletePlanId(pl.id)}
                          >
                            <IconTrashClean size={14} color="var(--seal)" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="hk-table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th style={{ whiteSpace: 'nowrap', minWidth: 74 }}>日程</th>
                            <th style={{ whiteSpace: 'nowrap', minWidth: 82 }}>预计时长</th>
                            <th style={{ minWidth: 150 }}>核心聚焦</th>
                            <th>每日微任务</th>
                            <th>验收标准</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pl.days.map((d) => (
                            <tr key={d.day}>
                              <td className="mono-num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{d.day}</td>
                              <td className="mono-num tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--accent)', fontWeight: 600 }}>
                                {d.minutes || 45} 分钟
                              </td>
                              <td>{d.focus}</td>
                              <td>{d.task}</td>
                              <td>{d.checkpoint}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        </div>
      </>
    );
  }

  return (
    <>
      {tutorTopTabs}
      <div className="mobile-tutor-toggle">
        <div
          className="hk-segmented"
          role="tablist"
          aria-label="移动端画板与输入切换"
          style={{ width: '100%', '--seg-count': 2, '--seg-index': mobilePane === 'stage' ? 0 : 1 } as React.CSSProperties}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = mobilePane === 'stage' ? 'input' : 'stage';
            setMobilePane(next);
            const container = e.currentTarget;
            window.requestAnimationFrame(() => {
              container.querySelector<HTMLButtonElement>(`[data-mobile-pane="${next}"]`)?.focus();
            });
          }}
        >
          <button
            type="button"
            role="tab"
            data-mobile-pane="stage"
            aria-selected={mobilePane === 'stage'}
            tabIndex={mobilePane === 'stage' ? 0 : -1}
            className={`hk-segmented-btn ${mobilePane === 'stage' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('stage')}
          >
            函数画板与解析
          </button>
          <button
            type="button"
            role="tab"
            data-mobile-pane="input"
            aria-selected={mobilePane === 'input'}
            tabIndex={mobilePane === 'input' ? 0 : -1}
            className={`hk-segmented-btn ${mobilePane === 'input' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('input')}
          >
            题干输入与解答
          </button>
        </div>
      </div>

      <div key="sub-solve" className="desk-split hk-tutor-desk-split hk-stage-swap">
        {/* Left Intent Column: Minimalist Hairline Sections + Sticky Primary CTA */}
        <div className={`pane-intent ${mobilePane === 'input' ? '' : 'mobile-hidden-pane'}`}>
          <div className="pane-intent-scroll">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <h2 className="serif-heading" style={{ margin: 0, fontSize: 16.5 }}>题目输入</h2>
                <span className="stamp-badge stamp-accent">分步引导</span>
              </div>
              <div className="preset-strip">
                {visiblePresets.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    className="preset-chip"
                    onClick={() => {
                      userTouchedMetaRef.current = true;
                      setDomainId(s.domainId);
                      setBranch(s.branch);
                      setSubject(s.subject);
                      setGradeLevel(s.grade);
                      setQuestion(s.question);
                      if (s.plotExpr) {
                        setQuickExpr(s.plotExpr);
                        setActivePlotExpr(s.plotExpr);
                      }
                      if (s.sandboxPreset) {
                        handlePushSandboxPreset(s.sandboxPreset);
                      }
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pane-section-div">
              <DisciplineCascadePicker
                domainId={domainId}
                branch={branch}
                subject={subject}
                gradeLevel={gradeLevel}
                domains={domains}
                onChange={(next) => {
                  userTouchedMetaRef.current = true;
                  setDomainId(next.domainId);
                  setBranch(next.branch);
                  setSubject(next.subject);
                  setGradeLevel(next.gradeLevel);
                  const isStillPreset =
                    !question.trim() || DOMAIN_QUICK_PRESETS.some((p) => p.question === question);
                  const preset = DOMAIN_QUICK_PRESETS.find((p) => p.domainId === next.domainId);
                  if (preset && isStillPreset) {
                    setQuestion(preset.question);
                    if (preset.sandboxPreset) {
                      setActivePreset(preset.sandboxPreset);
                      setActivePresetNonce((n) => n + 1);
                    }
                  }
                }}
              />
            </div>

            <div>
              <label className="field-label">解答方式</label>
              <div
                className="hk-segmented"
                role="tablist"
                aria-label="解答方式"
                style={{ width: '100%', '--seg-count': 2, '--seg-index': mode === 'progressive' ? 0 : 1 } as React.CSSProperties}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                  e.preventDefault();
                  const next = mode === 'progressive' ? 'walkthrough' : 'progressive';
                  setMode(next);
                  const container = e.currentTarget;
                  window.requestAnimationFrame(() => {
                    container.querySelector<HTMLButtonElement>(`[data-tutor-mode="${next}"]`)?.focus();
                  });
                }}
              >
                <button
                  type="button"
                  role="tab"
                  data-tutor-mode="progressive"
                  aria-selected={mode === 'progressive'}
                  tabIndex={mode === 'progressive' ? 0 : -1}
                  className={`hk-segmented-btn ${mode === 'progressive' ? 'active' : ''}`}
                  style={{ fontSize: 12.5, padding: '6px 10px' }}
                  onClick={() => setMode('progressive')}
                >
                  一步步提示我
                </button>
                <button
                  type="button"
                  role="tab"
                  data-tutor-mode="walkthrough"
                  aria-selected={mode === 'walkthrough'}
                  tabIndex={mode === 'walkthrough' ? 0 : -1}
                  className={`hk-segmented-btn ${mode === 'walkthrough' ? 'active' : ''}`}
                  style={{ fontSize: 12.5, padding: '6px 10px' }}
                  onClick={() => setMode('walkthrough')}
                >
                  直接看完整解析
                </button>
              </div>
            </div>

            <div
              data-testid="tutor-image-dropzone"
              onDragOver={(e) => {
                if (!e.dataTransfer?.types?.includes('Files')) return;
                e.preventDefault();
                if (!draggingTutorImg) setDraggingTutorImg(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDraggingTutorImg(false);
                }
              }}
              onDrop={(e) => {
                if (!e.dataTransfer?.files?.length) return;
                e.preventDefault();
                setDraggingTutorImg(false);
                void handleAttachDraftImages(e.dataTransfer.files);
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                borderRadius: 10,
                transition: 'box-shadow 150ms var(--ease-out-expo), background-color 150ms var(--ease-out-expo)',
                ...(draggingTutorImg
                  ? {
                      background: 'var(--accent-soft)',
                      boxShadow: '0 0 0 2px var(--accent)',
                      padding: 6,
                      margin: -6,
                    }
                  : null),
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                  <label className="field-label" style={{ margin: 0 }}>
                    {draggingTutorImg ? '松开鼠标即可导入题目配图或草稿…' : '题目内容（可粘贴或拖入截图）'}
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {(question.trim() || studentAttempt.trim() || draftImages.length > 0) && !isStreaming && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 7px', fontSize: 11.5 }}
                        onClick={() => {
                          setQuestion('');
                          setStudentAttempt('');
                          setDraftImages([]);
                          if (omniTask === 'diagnose_and_correct') {
                            setOmniTask('standard');
                          }
                        }}
                        data-testid="tutor-clear-question-btn"
                      >
                        清空
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11.5 }}
                      onClick={() => draftImgInputRef.current?.click()}
                      data-testid="tutor-upload-image-btn"
                    >
                      📷 拍题/传草稿图
                    </button>
                  </div>
                  <input
                    ref={draftImgInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files?.length) void handleAttachDraftImages(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>
              <textarea
                className="textarea"
                rows={4}
                value={question}
                onPaste={(e) => {
                  const pasted = extractPastedImageFiles(e);
                  if (pasted.length > 0) {
                    e.preventDefault();
                    void handleAttachDraftImages(pasted);
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuestion(val);
                  const m = val.match(/(?:[fgh]\(x\)|y)\s*=\s*([A-Za-z0-9\s+\-*/^().²³]+)/);
                  if (m && m[1]) {
                    const ex = m[1].trim().replace(/\$$/, '');
                    setQuickExpr(ex);
                    setActivePlotExpr(ex);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    setMobilePane('stage');
                    void handleSolve();
                  }
                }}
                placeholder="输入想弄懂的题目，或直接粘贴/上传题目配图与手写草稿（Ctrl+Enter 快捷解答）…"
                data-testid="tutor-question-input"
              />
              {draftImages.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }} data-testid="tutor-image-preview-strip">
                  {draftImages.map((src, idx) => (
                    <div
                      key={idx}
                      style={{
                        position: 'relative',
                        width: 66,
                        height: 66,
                        borderRadius: 8,
                        overflow: 'hidden',
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        title="点击放大查看草稿大图"
                        aria-label={`放大查看草稿图 ${idx + 1}`}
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
                        <img src={src} alt={`草稿图 ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </button>
                      <button
                        type="button"
                        aria-label="移除图片"
                        onClick={() => {
                          setDraftImages((arr) => {
                            const next = arr.filter((_, i) => i !== idx);
                            if (next.length === 0 && !studentAttempt.trim() && omniTask === 'diagnose_and_correct') {
                              setOmniTask('standard');
                            }
                            return next;
                          });
                        }}
                        style={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          width: 18,
                          height: 18,
                          borderRadius: 999,
                          border: 'none',
                          background: 'rgba(15,23,42,0.72)',
                          color: '#fff',
                          fontSize: 11,
                          cursor: 'pointer',
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {question.includes('$') && (
                <div style={{ marginTop: 6, padding: '7px 10px', borderRadius: 6, background: 'var(--bg-subtle)', border: '1px solid var(--border-hairline)', fontSize: 12.5 }}>
                  <MathText text={question} />
                </div>
              )}
            </div>

              <div>
                <label className="field-label">我的思路或卡点（选填，写下或传草稿会自动帮你找错）</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={studentAttempt}
                  onPaste={(e) => {
                    const pasted = extractPastedImageFiles(e);
                    if (pasted.length > 0) {
                      e.preventDefault();
                      void handleAttachDraftImages(pasted);
                    }
                  }}
                  onChange={(e) => setStudentAttempt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      setMobilePane('stage');
                      void handleSolve();
                    }
                  }}
                  placeholder="例如：我求导后直接令 f'(x)>0 解出来，但不确定端点 x=0 怎么判断…"
                  data-testid="tutor-attempt-input"
                />
              </div>
            </div>

            {/* Collapsible Quick Calculator */}
            <div className="pane-section-div">
              <button
                type="button"
                onClick={() => setCalcExpanded((v) => !v)}
                aria-expanded={calcExpanded}
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 12.5,
                  color: 'var(--accent)',
                  fontFamily: 'inherit',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconSympySigma size={15} color="var(--accent)" />
                  算式快速验算
                </span>
                <span className={`hk-chevron-rot ${calcExpanded ? 'open' : ''}`} style={{ fontSize: 11 }}>
                  ▸
                </span>
              </button>
              <div className={`hk-accordion-wrap ${calcExpanded ? 'open' : ''}`}>
                <div className="hk-accordion-inner">
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <input
                      className="input mono-num"
                      style={{ fontSize: 12 }}
                      value={quickExpr}
                      onChange={(e) => setQuickExpr(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void handleQuickVerify();
                          if (!quickExpr.includes('=')) setActivePlotExpr(quickExpr);
                        }
                      }}
                      placeholder="如 3*x*(x-2)=0"
                    />
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={verifyingExpr || !quickExpr.trim()}
                      onClick={() => {
                        void handleQuickVerify();
                        if (!quickExpr.includes('=')) setActivePlotExpr(quickExpr);
                      }}
                    >
                      {verifyingExpr ? '验算中…' : '验算'}
                    </button>
                  </div>
                  {quickError && (
                    <div className="callout-danger hk-stage-swap" style={{ marginTop: 8, fontSize: 12 }}>
                      {quickError}
                    </div>
                  )}
                  {quickResult && (
                    <div className="callout-verified hk-stage-swap" style={{ marginTop: 8, fontSize: 12 }}>
                      <strong>{cleanUserFacingText(quickResult.badge)}：</strong>
                      <MathText text={cleanUserFacingText(quickResult.detail)} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="pane-sticky-cta">
            {isStreaming ? (
              <button
                type="button"
                className="btn btn-danger-soft"
                style={{ width: '100%', padding: '9px 14px' }}
                onClick={() => solveAbortRef.current?.abort()}
                data-testid="tutor-stop-btn"
              >
                ⏹ 停止解答（保留原草稿）
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '9px 14px' }}
                onClick={() => {
                  setMobilePane('stage');
                  void handleSolve();
                }}
                disabled={!question.trim() && draftImages.length === 0}
                data-testid="btn-tutor-solve"
              >
                <IconFunctionCurve size={15} />
                开始解答
              </button>
            )}
          </div>
        </div>

        {/* Right Stage Column: Interactive Plot + Marginalia Folio Solution */}
        <div ref={stageRef} className={`pane-stage ${mobilePane === 'stage' ? '' : 'mobile-hidden-pane'}`}>
          <div className="stage-inner">
            <AgentStreamTrace
              isStreaming={isStreaming}
              stageMessage={stageMsg}
              thinkingText={thinkingText}
              errorMessage={errorMsg}
              stopNote={stopNote}
              onStop={() => solveAbortRef.current?.abort()}
            />

            {/* Interactive Plot Card (only when a plottable curve or science preset is active) */}
            {(Boolean(plotData?.ok) || (!solution && (domainId === 'math' || activePreset !== null))) && !isStreaming && (
              <Suspense
                fallback={
                  <div className="paper-folio" style={{ padding: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    正在载入函数与几何画板…
                  </div>
                }
              >
                <FunctionPlotCard
                  initialExpr={activePlotExpr}
                  initialPlotData={plotData}
                  activePreset={activePreset}
                  activePresetNonce={activePresetNonce}
                  subject={subject}
                  domainId={domainId}
                  branch={branch}
                  externalMindmap={inlineMindmap}
                  onExpandMindmap={() => onChangeSubTab('mindmap')}
                  onArtifactsChanged={onArtifactsChanged}
                  onOpenInsertedTarget={onOpenInsertedTarget}
                  onTransferToTeach={(targetTab, mapTitle, material, meta) =>
                    onTransferToTeach({
                      title: mapTitle,
                      subject: meta?.subject || subject,
                      grade_level: gradeLevel,
                      domain: meta?.domainId || domainId,
                      branch: meta?.branch || branch,
                      context_summary: material,
                      target_tab: targetTab,
                    })
                  }
                />
              </Suspense>
            )}

            {!solution && !isStreaming && !errorMsg && allTopics.length > 0 && (
              <InterdisciplinaryMatrixSection
                topics={allTopics}
                domains={domains}
                onLoadSandbox={handlePushSandboxPreset}
                onCreateMindmap={handleBuildMindmapFromTopic}
                onApplyToTutor={(ft) => {
                  userTouchedMetaRef.current = true;
                  if (ft.domain_id) setDomainId(ft.domain_id);
                  if (ft.branch) setBranch(ft.branch);
                  setSubject(ft.subject);
                  setGradeLevel(ft.grade_level);
                  setQuestion(`请结合“${ft.intuition_models[0]?.name}”直观模型，系统剖析《${ft.title}》，重点辨析：${ft.pitfalls_and_counterexamples[0]}`);
                  if (ft.sandbox_preset) handlePushSandboxPreset(ft.sandbox_preset);
                  setMobilePane('input');
                }}
                onApplyToLesson={(ft) =>
                  onTransferToTeach({
                    title: ft.title.split('：')[0],
                    subject: ft.subject,
                    grade_level: ft.grade_level,
                    domain: ft.domain_id || domainId,
                    branch: ft.branch || branch,
                    context_summary: `【专题】${ft.title}\n【分支】${ft.domain_name} · ${ft.branch}\n【直观模型】${ft.intuition_models.map((m) => `${m.name}:${m.desc}`).join('；')}\n【跨学科视角】${(ft.interdisciplinary_links || []).map((l) => `${l.domain}-${l.title}`).join('；')}\n【板书金句】${ft.board_punchline}`,
                    target_tab: 'lesson',
                  })
                }
                onApplyToPpt={(ft) =>
                  onTransferToTeach({
                    title: ft.title.split('：')[0],
                    subject: ft.subject,
                    grade_level: ft.grade_level,
                    domain: ft.domain_id || domainId,
                    branch: ft.branch || branch,
                    context_summary: `【专题】${ft.title}\n【分支】${ft.domain_name} · ${ft.branch}\n【直观模型】${ft.intuition_models.map((m) => `${m.name}:${m.desc}`).join('；')}\n【易错反例】${ft.pitfalls_and_counterexamples.join('；')}\n【板书金句】${ft.board_punchline}`,
                    target_tab: 'ppt',
                  })
                }
                onOpenVault={onOpenPedagogyVault}
              />
            )}

          {solution && (
            <>
              {/* Condition Marginalia & Trust Badge */}
              <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <span className="stamp-badge stamp-accent">{solution.topic_tag}</span>
                    <h3 className="serif-heading" style={{ margin: '8px 0 0', fontSize: 18 }}>
                      一、条件识别与隐含边界检查
                    </h3>
                  </div>
                  {solution.teaching_bridge && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        onClick={() =>
                          onTransferToTeach({
                            title: solution.teaching_bridge?.suggested_lesson_title || solution.topic_tag,
                            subject,
                            grade_level: gradeLevel,
                            domain: domainId,
                            branch,
                            context_summary: `【原学习题目】${activeSolvedQuestion}\n【核心思想】${solution.knowledge_graph?.core_concept}\n【教学重难点建议】${solution.teaching_bridge?.pedagogical_focus}\n【关键步骤】${solution.steps.map((s) => `${s.step}. ${s.title}: ${s.derivation}`).join('\n')}`,
                            target_tab: 'ppt',
                          })
                        }
                        data-testid="btn-tutor-to-ppt"
                      >
                        🎞️ 转为课件
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          onTransferToTeach({
                            title: solution.teaching_bridge?.suggested_lesson_title || solution.topic_tag,
                            subject,
                            grade_level: gradeLevel,
                            domain: domainId,
                            branch,
                            context_summary: `【原学习题目】${activeSolvedQuestion}\n【核心思想】${solution.knowledge_graph?.core_concept}\n【教学重难点建议】${solution.teaching_bridge?.pedagogical_focus}\n【关键步骤】${solution.steps.map((s) => `${s.step}. ${s.title}: ${s.derivation}`).join('\n')}`,
                            target_tab: 'lesson',
                          })
                        }
                        data-testid="tutor-inline-bridge-btn"
                      >
                        <IconBridgeFlow size={14} /> 转为教案
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                  {(solution.known_conditions || []).map((c, idx) => (
                    <span key={idx} className="stamp-badge stamp-neutral" style={{ fontSize: 12 }}>
                      条件 {idx + 1}：<MathText inline text={c} />
                    </span>
                  ))}
                </div>

                {solution.missing_condition_check && (
                  <div className={solution.missing_condition_check.has_ambiguity ? 'callout-warn' : 'callout-pedagogy'} style={{ fontSize: 13 }}>
                    <strong>边界核查：</strong>
                    <MathText inline text={solution.missing_condition_check.prompt} />
                  </div>
                )}

                <TrustBadgeBar verification={verification || undefined} uncertaintyNote={solution.uncertainty_note} />

                {solution.omniedu_response && (
                  <div
                    className="callout-pedagogy"
                    style={{ fontSize: 13.5 }}
                    data-testid="omniedu-task-card"
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                      解题思路点拨
                    </div>
                    <MathText text={solution.omniedu_response} />
                  </div>
                )}

                {solution.draft_diagnosis?.has_attempt && (
                  <div className="callout-pedagogy" style={{ fontSize: 13 }} data-testid="tutor-draft-diagnosis">
                    <strong>草稿批改与错因定位：</strong>
                    {solution.draft_diagnosis.preserved_steps && (
                      <div style={{ marginTop: 4, color: 'var(--success)' }}>
                        ✓ 已做对的步骤：<MathText inline text={solution.draft_diagnosis.preserved_steps} />
                      </div>
                    )}
                    {solution.draft_diagnosis.first_error && (
                      <div style={{ marginTop: 4, color: 'var(--danger)' }}>
                        ✗ 第一处偏差：<MathText inline text={solution.draft_diagnosis.first_error} />
                      </div>
                    )}
                    <div style={{ marginTop: 4 }}>
                      <MathText text={solution.draft_diagnosis.summary} />
                    </div>
                  </div>
                )}
              </div>

              {pedagogyRefs.length > 0 && (
                <div className="callout-pedagogy">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <IconCompassBook size={15} color="var(--accent)" />
                      延伸讲解参考
                    </span>
                    <a href={pedagogyRefs[0].zhihu_reference_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                      相关讨论检索 ↗
                    </a>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                    <strong>{pedagogyRefs[0].intuition_models[0]?.name}：</strong>
                    {pedagogyRefs[0].intuition_models[0]?.desc}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--accent)', marginTop: 5 }}>
                    <strong>核心要点：</strong>{pedagogyRefs[0].board_punchline}
                  </div>
                </div>
              )}

              {/* Progressive Hints */}
              <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h3 className="serif-heading" style={{ margin: 0, fontSize: 17 }}>
                      二、三级渐进式启发提示
                    </h3>
                    {(solution.hints || []).length > 1 && (
                      <div
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        data-testid="tutor-hint-step-dots"
                        title="按键盘 H 键可快捷解锁下一级提示"
                      >
                        {(solution.hints || []).map((h, hIdx) => {
                          const stepNo = hIdx + 1;
                          const unlocked = stepNo <= unlockedHints;
                          return (
                            <button
                              key={h.level ?? stepNo}
                              type="button"
                              aria-label={`显示至提示 ${stepNo}`}
                              onClick={() => setUnlockedHints(stepNo)}
                              style={{
                                width: stepNo === unlockedHints ? 20 : 8,
                                height: 8,
                                borderRadius: 999,
                                border: 'none',
                                padding: 0,
                                cursor: 'pointer',
                                background: unlocked ? 'var(--accent)' : 'var(--border-strong)',
                                transition: 'width 200ms var(--ease-spring), background-color 160ms var(--ease-out-expo)',
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {unlockedHints > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setUnlockedHints(1)}
                        data-testid="btn-collapse-hints"
                      >
                        收起提示
                      </button>
                    )}
                    {unlockedHints < (solution.hints || []).length && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        title="快捷键 H"
                        onClick={() => setUnlockedHints((h) => h + 1)}
                        data-testid="btn-unlock-next-hint"
                      >
                        <IconUnlockStep size={14} /> 解锁下一级 ({unlockedHints}/{solution.hints.length})
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setShowFullSolution((v) => !v)}
                      data-testid="btn-toggle-full-solution"
                    >
                      {showFullSolution ? '收起完整解析' : '已思考，展开完整分步解析'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(solution.hints || []).slice(0, unlockedHints).map((h) => (
                    <div
                      key={h.level}
                      className="hk-stage-swap"
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--accent)', marginBottom: 4 }}>
                        提示 {h.level} · {h.title}
                      </div>
                      <MathText text={h.content} />
                    </div>
                  ))}
                </div>
              </div>

              <div className={`hk-accordion-wrap ${showFullSolution ? 'open' : ''}`}>
                <div className="hk-accordion-inner">
                  <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <h3 className="serif-heading" style={{ margin: 0, fontSize: 17 }}>
                        三、分步严密推导与依据批注
                      </h3>
                      <CopyActionBtn
                        text={[
                          `【题目】${activeSolvedQuestion}`,
                          ...(solution.steps || []).map((st) => `第 ${st.step} 步（${st.title}）：${st.derivation}`),
                          `【最终结论】${solution.final_answer}`,
                        ].join('\n\n')}
                        label="复制解析"
                        compact
                      />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(solution.steps || []).map((st) => (
                        <div
                          key={st.step}
                          style={{
                            paddingBottom: 12,
                            borderBottom: '1px solid var(--border-hairline)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 5 }}>
                            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink-primary)' }}>
                              第 {st.step} 步：<MathText inline text={st.title} />
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="stamp-badge stamp-accent">
                                依据：<MathText inline text={st.theorem_basis} />
                              </span>
                              {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '1px 8px', height: 24, fontSize: 11.5 }}
                                  onClick={() => {
                                    if (speakingStepIdx === st.step) {
                                      window.speechSynthesis.cancel();
                                      setSpeakingStepIdx(null);
                                      return;
                                    }
                                    window.speechSynthesis.cancel();
                                    setSpeakingFollowupId(null);
                                    const utter = new SpeechSynthesisUtterance(
                                      latexToSpokenZh(`第 ${st.step} 步，${st.title}。${st.derivation}`)
                                    );
                                    utter.lang = 'zh-CN';
                                    utter.rate = 1.05;
                                    utter.onend = () => setSpeakingStepIdx(null);
                                    utter.onerror = () => setSpeakingStepIdx(null);
                                    setSpeakingStepIdx(st.step);
                                    window.speechSynthesis.speak(utter);
                                  }}
                                  data-testid={`btn-speak-step-${st.step}`}
                                >
                                  {speakingStepIdx === st.step ? '⏹ 停止' : '🔊 朗读'}
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '1px 8px', height: 24, fontSize: 11.5, color: 'var(--accent)' }}
                                onClick={() => {
                                  const draftQ = `关于第 ${st.step} 步「${st.title}」，为什么可以这样推导？`;
                                  setFollowupInput(draftQ);
                                  window.requestAnimationFrame(() => {
                                    const el = followupInputRef.current;
                                    if (el) {
                                      el.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
                                      el.focus();
                                      el.setSelectionRange(draftQ.length, draftQ.length);
                                    }
                                  });
                                }}
                                data-testid={`btn-ask-step-${st.step}`}
                              >
                                💬 追问此步
                              </button>
                            </div>
                          </div>
                          <MathText text={st.derivation} />
                        </div>
                      ))}
                    </div>

                    <div className="callout-verified">
                      <strong style={{ color: 'var(--success)', fontSize: 13.5 }}>最终结论：</strong>
                      <MathText text={solution.final_answer} />
                    </div>

                    {solution.knowledge_graph && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, padding: '12px 14px', background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 12.5 }}>
                        <div>
                          <strong>前置基础：</strong>
                          <MathText inline text={(solution.knowledge_graph.prerequisites || []).join('、')} />
                        </div>
                        <div>
                          <strong>高频陷阱：</strong>
                          <MathText inline text={(solution.knowledge_graph.common_traps || []).join('；')} />
                        </div>
                        <div>
                          <strong>高阶迁移：</strong>
                          <MathText inline text={(solution.knowledge_graph.extensions || []).join('、')} />
                        </div>
                        {(solution.knowledge_graph.interdisciplinary_bridges || []).length > 0 && (
                          <div>
                            <strong>跨学科映射：</strong>
                            <MathText inline text={(solution.knowledge_graph.interdisciplinary_bridges || []).join('；')} />
                          </div>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        className="input"
                        style={{ flex: 1, minWidth: 220 }}
                        placeholder={existingErrorEntry ? '补充或修改错因笔记后点击更新…' : '记录出错步骤或原因…'}
                        value={mistakeNote}
                        onChange={(e) => setMistakeNote(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing && !savingErrorBook) {
                            e.preventDefault();
                            void handleSaveToErrorBook();
                          }
                        }}
                      />
                      {existingErrorEntry && !mistakeNote.trim() ? (
                        <button
                          type="button"
                          className="btn btn-surface"
                          onClick={() => onChangeSubTab('errorbook')}
                          data-testid="btn-view-in-errorbook"
                        >
                          <IconVerifyCheck size={15} color="var(--success)" /> 已在错题本 · 查看
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-surface"
                          disabled={savingErrorBook}
                          onClick={handleSaveToErrorBook}
                          data-testid="btn-save-errorbook"
                        >
                          <IconBookmarkPlus size={15} color="var(--accent)" />{' '}
                          {savingErrorBook ? '保存中…' : existingErrorEntry ? '更新错因笔记' : '收入错题本'}
                        </button>
                      )}
                      {savedToast && <span className="hk-stage-swap" style={{ fontSize: 12.5, color: 'var(--success)', fontWeight: 600 }}>{savedToast}</span>}
                    </div>
                  </div>
                </div>
              </div>

              {(solution.variants || []).length > 0 && (
                <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <h3 className="serif-heading" style={{ margin: 0, fontSize: 17 }}>
                    四、同类梯度变式题即时自测
                  </h3>
                  {solution.variants.map((v, vIdx) => {
                    const opts = v.options || [];
                    const getOptLet = (opt: string, oi: number) => {
                      const m = String(opt || '').trim().match(/^([A-F])(?=[.、:：\s)\uff09]|$)/i);
                      return m ? m[1].toUpperCase() : ['A', 'B', 'C', 'D', 'E', 'F'][oi] || '';
                    };
                    const ansLetMatch = String(v.answer || '').trim().match(/^([A-F])(?=[.、:：\s)\uff09]|$)/i);
                    const exactOptIdx = opts.findIndex((o) => o.trim() === String(v.answer || '').trim());
                    const expectedLetter = ansLetMatch
                      ? ansLetMatch[1].toUpperCase()
                      : exactOptIdx >= 0
                      ? getOptLet(opts[exactOptIdx], exactOptIdx)
                      : '';
                    const picked = variantAnswers[vIdx];
                    const pickedIdx = picked ? opts.indexOf(picked) : -1;
                    const pickedLetter =
                      pickedIdx >= 0
                        ? getOptLet(picked, pickedIdx)
                        : String(picked || '').trim().toUpperCase()[0] || '';
                    const isCorrect = Boolean(
                      picked &&
                        (expectedLetter
                          ? pickedLetter === expectedLetter
                          : picked.trim() === String(v.answer || '').trim())
                    );
                    return (
                      <div
                        key={vIdx}
                        tabIndex={opts.length > 0 ? 0 : undefined}
                        data-testid={`tutor-variant-card-${vIdx}`}
                        onKeyDown={(e) => {
                          if (!opts.length || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
                          const target = e.target as HTMLElement | null;
                          const tag = (target?.tagName || '').toUpperCase();
                          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
                          const keyUp = e.key.toUpperCase();
                          const numIdx = /^[1-6]$/.test(keyUp) ? Number(keyUp) - 1 : -1;
                          const matchedIdx =
                            numIdx >= 0 && numIdx < opts.length
                              ? numIdx
                              : opts.findIndex((opt, oi) => getOptLet(opt, oi) === keyUp);
                          if (matchedIdx >= 0) {
                            e.preventDefault();
                            const chosenOpt = opts[matchedIdx];
                            setVariantAnswers((prev) => ({
                              ...prev,
                              [vIdx]: prev[vIdx] === chosenOpt ? '' : chosenOpt,
                            }));
                          }
                        }}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 8,
                          border: '1px solid var(--border-hairline)',
                          background: 'var(--bg-subtle)',
                          outline: 'none',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="stamp-badge stamp-accent">{v.tier}</span>
                            <span style={{ fontWeight: 700, fontSize: 13 }}>变式 {vIdx + 1}</span>
                          </div>
                          {opts.length > 0 && !picked && (
                            <span style={{ fontSize: 11, color: 'var(--ink-faint)' }}>聚焦后可按 A–D 选答</span>
                          )}
                        </div>
                        <MathText text={v.question} />
                        {opts.length > 0 ? (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, marginTop: 10 }}>
                            {opts.map((opt, oi) => {
                              const optLet = getOptLet(opt, oi);
                              const isPickedOpt = picked === opt;
                              const isExpectedOpt = Boolean(picked && expectedLetter && optLet === expectedLetter);
                              const isWrongPickedOpt = Boolean(picked && isPickedOpt && !isCorrect);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  data-testid={`tutor-variant-${vIdx}-opt-${oi}`}
                                  style={{
                                    justifyContent: 'flex-start',
                                    textAlign: 'left',
                                    whiteSpace: 'normal',
                                    ...(isExpectedOpt
                                      ? {
                                          borderColor: 'var(--success)',
                                          background: 'var(--success-soft)',
                                          color: 'var(--ink-primary)',
                                        }
                                      : isWrongPickedOpt
                                      ? {
                                          borderColor: 'var(--danger)',
                                          background: 'var(--danger-soft)',
                                          color: 'var(--ink-primary)',
                                        }
                                      : null),
                                  }}
                                  onClick={() =>
                                    setVariantAnswers((prev) => ({
                                      ...prev,
                                      [vIdx]: prev[vIdx] === opt ? '' : opt,
                                    }))
                                  }
                                >
                                  {isExpectedOpt && (
                                    <span style={{ color: 'var(--success)', fontWeight: 800, marginRight: 2, flexShrink: 0 }}>
                                      ✓
                                    </span>
                                  )}
                                  {isWrongPickedOpt && (
                                    <span style={{ color: 'var(--danger)', fontWeight: 800, marginRight: 2, flexShrink: 0 }}>
                                      ✕
                                    </span>
                                  )}
                                  <MathText text={opt} />
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            style={{ marginTop: 8 }}
                            onClick={() =>
                              setVariantAnswers((prev) => ({
                                ...prev,
                                [vIdx]: prev[vIdx] ? '' : v.answer,
                              }))
                            }
                          >
                            {picked ? '收起参考答案' : '查看参考答案'}
                          </button>
                        )}

                        {picked && (() => {
                          const alreadyInBook =
                            Boolean(savedVariantIdxs[vIdx]) ||
                            errorBook.some((it) => it.question_text.trim() === v.question.trim());
                          return (
                            <div className={`${isCorrect || !v.options?.length ? 'callout-verified' : 'callout-danger'} hk-stage-swap`} style={{ marginTop: 10, fontSize: 12.5 }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, flexWrap: 'wrap' }}>
                                  {isCorrect || !v.options?.length ? (
                                    <IconVerifyCheck size={14} color="var(--success)" />
                                  ) : (
                                    <IconCrossCircle size={14} color="var(--seal)" />
                                  )}
                                  <span>标准答案：<MathText inline text={v.answer} /></span>
                                </div>
                                <button
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  style={{ padding: '2px 9px', fontSize: 11.5 }}
                                  disabled={savingVariantIdx === vIdx}
                                  data-testid={`btn-save-variant-err-${vIdx}`}
                                  onClick={async () => {
                                    if (alreadyInBook) {
                                      onChangeSubTab('errorbook');
                                      return;
                                    }
                                    if (savingVariantIdx !== null) return;
                                    setSavingVariantIdx(vIdx);
                                    try {
                                      await apiJson('/api/tutor/error-book', {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          subject,
                                          grade_level: gradeLevel,
                                          topic_tag: solution.topic_tag,
                                          question_text: v.question,
                                          my_mistake:
                                            !isCorrect && v.options?.length
                                              ? `变式题自测误选「${picked}」，标准答案为 ${v.answer}`
                                              : '同类梯度变式题重点复盘收录',
                                          key_takeaway: (v.explanation || v.answer).slice(0, 240),
                                          solution_json: {
                                            source: 'tutor_variant',
                                            tier: v.tier,
                                            options: v.options || [],
                                            final_answer: v.answer,
                                            explanation: v.explanation,
                                          },
                                        }),
                                      });
                                      setSavedVariantIdxs((prev) => ({ ...prev, [vIdx]: true }));
                                      await refreshErrorBook();
                                      onArtifactsChanged();
                                    } catch (err) {
                                      setErrorMsg(err instanceof Error ? err.message : '收录变式题失败');
                                    } finally {
                                      setSavingVariantIdx(null);
                                    }
                                  }}
                                >
                                  {alreadyInBook
                                    ? '✓ 已在错题本 · 查看'
                                    : savingVariantIdx === vIdx
                                    ? '收录中…'
                                    : '+ 收入错题本'}
                                </button>
                              </div>
                              <MathText text={v.explanation} />
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Multi-turn continuous follow-up Q&A */}
              <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="tutor-followup-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <h3 className="serif-heading" style={{ margin: 0, fontSize: 16.5 }}>
                    五、针对步骤继续追问（多轮对话）
                  </h3>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {['第 1 步依据再解释细一点', '换一种直观例子类比', '这道题最容易在哪里扣分'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="preset-chip"
                        onClick={() => handleSendFollowup(q)}
                        disabled={sendingFollowup}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                {(followups.length > 0 || sendingFollowup) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {followups.map((f) => (
                      <div
                        key={f.id}
                        className="hk-stage-swap"
                        style={{
                          alignSelf: f.role === 'user' ? 'flex-end' : 'stretch',
                          maxWidth: f.role === 'user' ? '82%' : '100%',
                          padding: '9px 12px',
                          borderRadius: 8,
                          background: f.role === 'user' ? 'var(--accent)' : 'var(--bg-subtle)',
                          color: f.role === 'user' ? '#FFFFFF' : 'var(--ink-primary)',
                          fontSize: 13,
                          lineHeight: 1.65,
                        }}
                      >
                         <MathText inline={f.role === 'user'} text={f.content} />
                        {f.role === 'user' ? (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 3 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setFollowupInput(f.content);
                                window.requestAnimationFrame(() => {
                                  const el = followupInputRef.current;
                                  if (el) {
                                    el.focus();
                                    el.setSelectionRange(f.content.length, f.content.length);
                                  }
                                });
                              }}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: 'rgba(255, 255, 255, 0.85)',
                                fontSize: 11,
                                padding: '1px 4px',
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                              }}
                              data-testid={`tutor-followup-reedit-${f.id}`}
                            >
                              ↻ 重新编辑
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, marginTop: 4 }}>
                            {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '1px 8px', height: 24, fontSize: 11.5 }}
                                onClick={() => {
                                  if (speakingFollowupId === f.id) {
                                    window.speechSynthesis.cancel();
                                    setSpeakingFollowupId(null);
                                    return;
                                  }
                                  window.speechSynthesis.cancel();
                                  setSpeakingStepIdx(null);
                                  const utter = new SpeechSynthesisUtterance(latexToSpokenZh(f.content));
                                  utter.lang = 'zh-CN';
                                  utter.rate = 1.05;
                                  utter.onend = () => setSpeakingFollowupId(null);
                                  utter.onerror = () => setSpeakingFollowupId(null);
                                  setSpeakingFollowupId(f.id);
                                  window.speechSynthesis.speak(utter);
                                }}
                                data-testid={`tutor-followup-speak-${f.id}`}
                              >
                                {speakingFollowupId === f.id ? '⏹ 停止' : '🔊 朗读'}
                              </button>
                            )}
                            <CopyActionBtn text={f.content} compact />
                          </div>
                        )}
                      </div>
                    ))}
                    {sendingFollowup && (
                      <div
                        className="hk-stage-swap"
                        data-testid="tutor-followup-thinking"
                        style={{
                          alignSelf: 'flex-start',
                          padding: '9px 14px',
                          borderRadius: 8,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-hairline)',
                          color: 'var(--ink-secondary)',
                          fontSize: 12.5,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span className="hk-wb-wave" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                        <span>正在结合上方推导步骤梳理回答…</span>
                      </div>
                    )}
                    <div ref={followupEndRef} />
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <textarea
                    ref={followupInputRef}
                    className="textarea"
                    rows={1}
                    style={{
                      minHeight: 38,
                      maxHeight: 120,
                      resize: 'none',
                      padding: '8px 12px',
                      lineHeight: 1.5,
                    }}
                    value={followupInput}
                    onChange={(e) => setFollowupInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void handleSendFollowup();
                      }
                    }}
                    placeholder="对某一步推导有疑问？输入继续追问（Enter 发送，Shift+Enter 换行）…"
                    data-testid="tutor-followup-input"
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ height: 38, flexShrink: 0 }}
                    onClick={() => handleSendFollowup()}
                    disabled={sendingFollowup || !followupInput.trim()}
                    data-testid="btn-send-followup"
                  >
                    {sendingFollowup ? '解答中…' : '继续追问'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      </div>
      <ImageLightboxModal
        src={lightboxSrc}
        alt="草稿与题目配图预览"
        onClose={() => setLightboxSrc(null)}
      />
    </>
  );
};
