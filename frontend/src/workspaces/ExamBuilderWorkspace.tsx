import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DOMAIN_QUICK_PRESETS } from '../data/disciplineTaxonomy';
import { apiJson, handleSafeDownload, postEventStream, postSseStream, resolveApiUrl, triggerArtifactDownload } from '../services/api';
import {
  cleanUserFacingText,
  isAbortError,
  mapPrefDifficultyToExam,
  resolveSubjectDomainBranch,
  scrollStageToTop,
  smoothScrollBehavior,
  useAnimatedNumber,
  useAutoDismiss,
} from '../utils/motion';
import {
  AgentLinkedItem,
  AgentToolTrace,
  ArtifactItem,
  ExamQuestion,
  ExamRecord,
  ExamSubmissionResult,
  TeacherPreferences,
  TeachingTransferPayload,
} from '../types';
import { AgentStreamTrace } from '../components/AgentStreamTrace';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { DisciplineCascadePicker } from '../components/DisciplineCascadePicker';
import { MathText } from '../components/MathText';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import {
  IconAlertWarn,
  IconClockTimer,
  IconDownloadBox,
  IconExamPaper,
  IconLessonDoc,
  IconRefreshSwap,
  IconSaveDisc,
  IconSearchGlass,
  IconShieldLock,
  IconSlideDeck,
  IconStopSquare,
  IconVerifyCheck,
} from '../components/EduIcons';

interface ExamBuilderWorkspaceProps {
  transferPayload?: TeachingTransferPayload | null;
  onConsumeTransfer?: () => void;
  externalExamId?: string | null;
  externalViewMode?: 'teacher' | 'student' | 'take' | 'edit';
  onConsumeExternalExam?: () => void;
  onArtifactsChanged: () => void;
  onExportExamToPpt: (
    title: string,
    subject: string,
    grade: string,
    material: string,
    domain?: string,
    branch?: string
  ) => void;
  onExportExamToLesson?: (
    title: string,
    subject: string,
    grade: string,
    material: string,
    domain?: string,
    branch?: string
  ) => void;
  onOpenLinkedItem?: (item: AgentLinkedItem, mode?: 'take' | 'view') => void;
  onOpenErrorBook?: () => void;
  onAskTutorQuestion?: (subject: string, grade: string, prompt: string) => void;
}

function optionMatchesAnswer(opt: string, rawAnswer?: string): boolean {
  const ans = (rawAnswer || '').trim();
  if (!ans || !opt) return false;
  if (opt.trim() === ans) return true;
  const optLead = opt.trim().match(/^([A-Fa-f])(?:[\.\、\)\s：:]|$)/);
  const ansLead = ans.match(/^([A-Fa-f])(?:[\.\、\)\s：:]|$)/);
  if (optLead && ansLead) {
    return optLead[1].toUpperCase() === ansLead[1].toUpperCase();
  }
  return false;
}

function getExamLoopActionLabel(kind: AgentLinkedItem['kind']): string {
  switch (kind) {
    case 'exam':
      return '在线作答';
    case 'ppt':
      return '打开课件';
    case 'plan':
      return '查看学习日历';
    case 'lesson':
      return '打开教案';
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

const GAOKAO_CN_NUMS = ['一', '二', '三', '四', '五', '六'];

interface GaokaoExamSection {
  cnNum: string;
  volumeLabel: string | null;
  heading: string;
  score: number;
  kind: 'choice' | 'blank' | 'free';
  items: { globalIdx: number; q: ExamQuestion }[];
}

function groupQuestionsIntoGaokaoSections(questions: ExamQuestion[]): GaokaoExamSection[] {
  const choiceItems: { globalIdx: number; q: ExamQuestion }[] = [];
  const blankItems: { globalIdx: number; q: ExamQuestion }[] = [];
  const freeItems: { globalIdx: number; q: ExamQuestion }[] = [];

  questions.forEach((q, i) => {
    const t = String(q.type || '');
    if ((q.options && q.options.length > 0) || t.includes('选择')) {
      choiceItems.push({ globalIdx: i, q });
    } else if (t.includes('填空')) {
      blankItems.push({ globalIdx: i, q });
    } else {
      freeItems.push({ globalIdx: i, q });
    }
  });

  const sections: GaokaoExamSection[] = [];
  let secIdx = 0;
  if (choiceItems.length > 0) {
    const sc = choiceItems.reduce((acc, it) => acc + (Number(it.q.score) || 5), 0);
    const cn = GAOKAO_CN_NUMS[secIdx++] || '一';
    sections.push({
      cnNum: cn,
      volumeLabel: '第Ⅰ卷（选择题）',
      heading: `${cn}、选择题：本题共 ${choiceItems.length} 小题，共 ${sc} 分。在每小题给出的选项中，选出符合题目要求的一项。`,
      score: sc,
      kind: 'choice',
      items: choiceItems,
    });
  }
  let vol2Added = false;
  if (blankItems.length > 0) {
    const sc = blankItems.reduce((acc, it) => acc + (Number(it.q.score) || 5), 0);
    const cn = GAOKAO_CN_NUMS[secIdx++] || '二';
    sections.push({
      cnNum: cn,
      volumeLabel: vol2Added ? null : '第Ⅱ卷（非选择题）',
      heading: `${cn}、填空题：本题共 ${blankItems.length} 小题，共 ${sc} 分。把答案填在题中的横线上。`,
      score: sc,
      kind: 'blank',
      items: blankItems,
    });
    vol2Added = true;
  }
  if (freeItems.length > 0) {
    const sc = freeItems.reduce((acc, it) => acc + (Number(it.q.score) || 10), 0);
    const cn = GAOKAO_CN_NUMS[secIdx++] || '三';
    sections.push({
      cnNum: cn,
      volumeLabel: vol2Added ? null : '第Ⅱ卷（非选择题）',
      heading: `${cn}、解答题：本题共 ${freeItems.length} 小题，共 ${sc} 分。解答应写出文字说明、证明过程或演算步骤。`,
      score: sc,
      kind: 'free',
      items: freeItems,
    });
  }
  return sections;
}

function resolveGaokaoOptionCols(options: string[]): 4 | 2 | 1 {
  const maxVisual = options.reduce((mx, opt) => {
    const stripped = opt.replace(/^[A-Fa-f][\.\、\)\s]+/, '').replace(/\\[a-zA-Z]+/g, 'xx');
    return Math.max(mx, stripped.length);
  }, 0);
  if (maxVisual <= 11 && options.length === 4) return 4;
  if (maxVisual <= 26) return 2;
  return 1;
}

function buildGaokaoTexSource(rec: ExamRecord): string {
  const secs = groupQuestionsIntoGaokaoSections(rec.exam.questions || []);
  const lines: string[] = [
    '% 标准高考卷排版源稿 (兼容 GEEexam / NEMT 宏包规范)',
    '\\documentclass[11pt]{ctexart}',
    '\\usepackage{amsmath,amssymb,amsthm,bm,geometry,tasks,fancyhdr}',
    '\\geometry{a4paper,hmargin={2.2cm,1.8cm},vmargin={1.8cm,1.8cm}}',
    '\\def\\dif{\\mathop{}\\!\\mathrm{d}}',
    '\\settasks{counter-format={tsk[A].},label-offset={0.4em},item-indent={1pt}}',
    '\\pagestyle{fancy}\\fancyhf{}\\renewcommand{\\headrulewidth}{0pt}',
    `\\fancyfoot[C]{\\kaishu ${rec.subject}试题\\quad 第\\,\\thepage\\,页}`,
    '\\begin{document}\\zihao{5}',
    '\\noindent{\\heiti\\zihao{-4} 绝密$\\bigstar$启用前}',
    `\\begin{center}{\\zihao{3} ${rec.exam.title}}\\\\[4pt]{\\zihao{2}\\heiti ${rec.subject}}\\end{center}`,
    `{\\heiti 注意事项}：本试卷共 ${rec.exam.questions.length} 题，满分 ${rec.exam.total_score} 分，考试用时 ${rec.exam.duration_minutes} 分钟。\\par\\medskip`,
  ];
  for (const sec of secs) {
    if (sec.volumeLabel) {
      lines.push(`\\begin{center}{\\heiti\\zihao{-4} ${sec.volumeLabel}}\\end{center}`);
    }
    lines.push(`\\noindent{\\heiti ${sec.heading}}\\par`);
    lines.push('\\begin{enumerate}[resume]');
    for (const { q } of sec.items) {
      const scorePrefix = sec.kind === 'free' ? `（本小题满分 ${q.score} 分）` : '';
      const blankSuffix = sec.kind === 'blank' && !q.stem.includes('___') ? ' \\underline{\\makebox[3.5em][c]{}}' : '';
      lines.push(`  \\item ${scorePrefix}${q.stem}${blankSuffix}`);
      if (q.options && q.options.length > 0) {
        const cols = resolveGaokaoOptionCols(q.options);
        lines.push(`  \\begin{tasks}(${cols})`);
        for (const opt of q.options) {
          lines.push(`    \\task ${opt.replace(/^[A-Fa-f][\.\、\)\s]+/, '')}`);
        }
        lines.push('  \\end{tasks}');
      }
      if (q.parts && q.parts.length > 0) {
        for (let pi = 0; pi < q.parts.length; pi += 1) {
          lines.push(`  \\par（${pi + 1}）${q.parts[pi].prompt}（${q.parts[pi].points}分）`);
        }
      }
    }
    lines.push('\\end{enumerate}');
  }
  lines.push('\\end{document}');
  return lines.join('\n');
}

function formatExamForPpt(rec: ExamRecord): string {
  const lines: string[] = [
    `# ${rec.exam.title}（讲评提纲）`,
    `- 学科与学段：${rec.subject} · ${rec.grade_level}`,
    `- 满分：${rec.exam.total_score} 分｜建议时长：${rec.exam.duration_minutes} 分钟`,
    '',
  ];
  rec.exam.questions.forEach((q, idx) => {
    lines.push(`## 第 ${idx + 1} 题（${q.type} · ${q.score} 分 · ${q.knowledge_point}）`);
    lines.push(`- 题干：${q.stem}`);
    if (q.options?.length) {
      lines.push(`- 选项：${q.options.join(' ｜ ')}`);
    }
    if (q.parts?.length) {
      q.parts.forEach((pt, pi) => {
        lines.push(`- 第（${pi + 1}）问（${pt.points}分）：${pt.prompt}`);
        lines.push(`  - 答案：${pt.answer}`);
        lines.push(`  - 解析：${pt.explanation}`);
      });
    } else {
      lines.push(`- 参考答案：${q.answer}`);
      lines.push(`- 解析：${q.analysis}`);
    }
    lines.push('');
  });
  return lines.join('\n');
}

interface BankTopic {
  id: string;
  name: string;
  count: number;
}

interface BankChapter {
  id: string;
  book: string;
  name: string;
  label: string;
  count: number;
  topics: BankTopic[];
}

interface BankCatalog {
  books: Record<string, string>;
  chapters: BankChapter[];
  total_items: number;
  reasoning_items: number;
}

const EXAM_REPLACE_PRESETS = [
  '偏重基础概念辨析',
  '改为含参分类讨论',
  '结合实际生活情境',
];

const EXAM_PRESETS = [
  { label: '导数单调性与极值专项测验', subject: '高中数学', grade: '高二年级', kp: '导数符号与单调区间、驻点与极值点辨析、三次函数最值' },
  { label: '三角函数与解三角形过关卷', subject: '高中数学', grade: '高一年级', kp: '正弦定理、余弦定理、诱导公式与图像平移' },
  { label: '电磁感应与法拉第定律', subject: '高中物理', grade: '高二年级', kp: '磁通量变化、楞次定律、右手定则与动生电动势' },
];

export const ExamBuilderWorkspace: React.FC<ExamBuilderWorkspaceProps> = ({
  transferPayload,
  onConsumeTransfer,
  externalExamId,
  externalViewMode,
  onConsumeExternalExam,
  onArtifactsChanged,
  onExportExamToPpt,
  onExportExamToLesson,
  onOpenLinkedItem,
  onOpenErrorBook,
  onAskTutorQuestion,
}) => {
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [batchRecords, setBatchRecords] = useState<ExamRecord[]>([]);
  const [activeExam, setActiveExam] = useState<ExamRecord | null>(null);
  const [loadingExams, setLoadingExams] = useState(true);
  const [viewMode, setViewMode] = useState<'teacher' | 'student' | 'take' | 'edit'>('student');
  const [sourceTab, setSourceTab] = useState<'bank' | 'ai'>('bank');

  // Online taking & auto-grading state
  const [userAnswers, setUserAnswers] = useState<Record<string, unknown>>({});
  const [submittingExam, setSubmittingExam] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<ExamSubmissionResult | null>(null);
  const [takeSeconds, setTakeSeconds] = useState(0);
  const [remediating, setRemediating] = useState(false);
  const [runningExamLoop, setRunningExamLoop] = useState(false);
  const [examLoopStage, setExamLoopStage] = useState('');
  const [examLoopTraces, setExamLoopTraces] = useState<AgentToolTrace[]>([]);
  const [examLoopItems, setExamLoopItems] = useState<AgentLinkedItem[]>([]);
  const examLoopAbortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      const ec = examLoopAbortRef.current;
      examLoopAbortRef.current = null;
      ec?.abort();
    },
    []
  );

  // Question Bank Mode state
  const [catalog, setCatalog] = useState<BankCatalog | null>(null);
  const [bankTopicQuery, setBankTopicQuery] = useState('');
  const [selectedBook, setSelectedBook] = useState('r1');
  const [selectedUnit, setSelectedUnit] = useState('r1-2');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [bankMode, setBankMode] = useState<'strategy' | 'thinking'>('strategy');
  const [bankPref, setBankPref] = useState<'foundation' | 'balanced' | 'challenge'>('balanced');
  const [bankCount, setBankCount] = useState(8);
  const [bankDuration, setBankDuration] = useState(25);
  const [bankVersions, setBankVersions] = useState<1 | 3>(1);
  const [assembling, setAssembling] = useState(false);
  const [recommendedMinutes, setRecommendedMinutes] = useState<number | null>(null);
  const [timeMatches, setTimeMatches] = useState(true);

  // Custom Generation Mode state
  const [domainId, setDomainId] = useState('math');
  const [branch, setBranch] = useState('初等与高中数学');
  const [subject, setSubject] = useState('高中数学');
  const [gradeLevel, setGradeLevel] = useState('高二年级');
  const [knowledgePoints, setKnowledgePoints] = useState(EXAM_PRESETS[0].kp);
  const [difficultyProfile, setDifficultyProfile] = useState('均衡梯度（基础40% / 中档40% / 拔高20%）');
  const [questionCount, setQuestionCount] = useState(4);

  const [isStreaming, setIsStreaming] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [thinkingText, setThinkingText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [stopNote, setStopNote] = useState('');
  const streamAbortRef = useRef<AbortController | null>(null);

  const [replaceTargetIdx, setReplaceTargetIdx] = useState<number | null>(null);
  const [replaceInstruction, setReplaceInstruction] = useState('更换一道考查同一知识点但设问角度不同的新题');
  const [replacingIdx, setReplacingIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [savedExamJson, setSavedExamJson] = useState('');
  const [pendingSwitchExam, setPendingSwitchExam] = useState<ExamRecord | null>(null);
  const [confirmUnansweredSubmit, setConfirmUnansweredSubmit] = useState(false);
  const [confirmRetake, setConfirmRetake] = useState(false);
  const [confirmDeleteQIdx, setConfirmDeleteQIdx] = useState<number | null>(null);
  const [showWrongOnly, setShowWrongOnly] = useState(false);
  const [activeTakeQIdx, setActiveTakeQIdx] = useState(0);
  const [archiveQuery, setArchiveQuery] = useState('');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const editStemRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const userTouchedFormRef = useRef(Boolean(transferPayload));
  const { value: animatedExamScore, pulsing: scorePulsing } = useAnimatedNumber(submissionResult?.score ?? 0, 520);
  useAutoDismiss(toastMsg, () => setToastMsg(''), 4200);
  useAutoDismiss(stopNote, () => setStopNote(''), 3600);
  useAutoDismiss(confirmRetake ? 'retake' : '', () => setConfirmRetake(false), 4000);
  useAutoDismiss(confirmUnansweredSubmit, () => setConfirmUnansweredSubmit(false), 4000);
  useAutoDismiss(confirmDeleteQIdx !== null ? String(confirmDeleteQIdx) : null, () => setConfirmDeleteQIdx(null), 4000);

  useEffect(() => {
    const applyPrefs = (prefs?: Partial<TeacherPreferences>) => {
      if (!prefs || userTouchedFormRef.current) return;
      if (prefs.preferred_grade) setGradeLevel(prefs.preferred_grade);
      if (prefs.preferred_difficulty) {
        const mapped = mapPrefDifficultyToExam(prefs.preferred_difficulty);
        setBankPref(mapped.bankPref);
        setDifficultyProfile(mapped.difficultyProfile);
      }
      if (prefs.preferred_subject) {
        setSubject(prefs.preferred_subject);
        const hit = resolveSubjectDomainBranch(prefs.preferred_subject);
        if (hit) {
          setDomainId(hit.domainId);
          setBranch(hit.branch);
          if (hit.domainId !== 'math') {
            setSourceTab('ai');
          }
          const pr = DOMAIN_QUICK_PRESETS.find((x) => x.domainId === hit.domainId);
          if (pr) setKnowledgePoints(pr.topicTitle);
        }
      }
    };
    apiJson<{ preferences?: Partial<TeacherPreferences> }>('/api/agent/memory')
      .then((res) => applyPrefs(res.preferences))
      .catch(() => {});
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

  const isExamDirty = useMemo(() => {
    if (!activeExam || !savedExamJson) return false;
    return JSON.stringify(activeExam.exam) !== savedExamJson;
  }, [activeExam, savedExamJson]);

  const getExamDraftKey = (examId: string) => `eduforge_exam_ans_${examId}`;

  const readSavedExamAnswers = (examId: string): Record<string, unknown> => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.sessionStorage?.getItem(getExamDraftKey(examId));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

  const clearSavedExamAnswers = (examId?: string | null) => {
    if (!examId || typeof window === 'undefined') return;
    try {
      window.sessionStorage?.removeItem(getExamDraftKey(examId));
    } catch {
      /* ignore */
    }
  };

  const hasSelectedExamRef = useRef(false);
  const takeQRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const isAnswerFilled = (val: unknown): boolean => {
    if (val === undefined || val === null) return false;
    if (typeof val === 'string') return val.trim().length > 0;
    if (typeof val === 'object') {
      return Object.values(val as Record<string, unknown>).some((v) => String(v ?? '').trim().length > 0);
    }
    return false;
  };

  const cancelActiveExamStream = () => {
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    setIsStreaming(false);
    setStopNote('');
  };

  const selectAndSnapshotExam = (target: ExamRecord, preserveCurrentAnswers = false) => {
    hasSelectedExamRef.current = true;
    setActiveExam(target);
    setSavedExamJson(JSON.stringify(target.exam));
    setPendingSwitchExam(null);
    if (!preserveCurrentAnswers) {
      setUserAnswers(readSavedExamAnswers(target.id));
    }
  };

  useEffect(() => {
    if (!activeExam || submissionResult || typeof window === 'undefined') return;
    try {
      const hasAny = Object.values(userAnswers).some((v) => {
        if (typeof v === 'string') return v.trim().length > 0;
        if (v && typeof v === 'object') {
          return Object.values(v as Record<string, unknown>).some((sv) => String(sv ?? '').trim().length > 0);
        }
        return false;
      });
      if (hasAny) {
        window.sessionStorage?.setItem(getExamDraftKey(activeExam.id), JSON.stringify(userAnswers));
      } else {
        window.sessionStorage?.removeItem(getExamDraftKey(activeExam.id));
      }
    } catch {
      /* ignore */
    }
  }, [activeExam, userAnswers, submissionResult]);

  useEffect(() => {
    stageRef.current?.scrollTo({ top: 0 });
  }, [activeExam?.id, viewMode]);

  const resetExamAttemptState = (clearSavedStorage = false) => {
    const prevLoop = examLoopAbortRef.current;
    examLoopAbortRef.current = null;
    prevLoop?.abort();
    setRunningExamLoop(false);
    setExamLoopStage('');
    setExamLoopTraces([]);
    setExamLoopItems([]);
    if (clearSavedStorage) {
      clearSavedExamAnswers(activeExam?.id);
      setUserAnswers({});
    }
    setSubmissionResult(null);
    setShowWrongOnly(false);
    setTakeSeconds(0);
    setReplaceTargetIdx(null);
    setConfirmUnansweredSubmit(false);
    setConfirmRetake(false);
  };

  const totalQuestionCount = activeExam?.exam.questions.length || 0;
  const answeredCount = useMemo(() => {
    if (!activeExam) return 0;
    return activeExam.exam.questions.reduce((acc, q, idx) => {
      const qid = q.id || `q${idx + 1}`;
      const val = userAnswers[qid];
      if (val === undefined || val === null) return acc;
      if (typeof val === 'string') return val.trim().length > 0 ? acc + 1 : acc;
      if (typeof val === 'object') {
        const hasAny = Object.values(val as Record<string, unknown>).some(
          (v) => String(v ?? '').trim().length > 0
        );
        return hasAny ? acc + 1 : acc;
      }
      return acc;
    }, 0);
  }, [activeExam, userAnswers]);

  const loadInitial = async () => {
    try {
      const [exRes, catRes] = await Promise.all([
        apiJson<{ exams: ExamRecord[] }>('/api/exam/list'),
        apiJson<{ ok: boolean } & BankCatalog>('/api/exam/bank/catalog').catch(() => null),
      ]);
      setExams(exRes.exams);
      if (exRes.exams.length > 0 && !hasSelectedExamRef.current && !externalExamId) {
        selectAndSnapshotExam(exRes.exams[0]);
      }
      if (catRes?.chapters?.length) {
        setCatalog(catRes);
        const defCh = catRes.chapters.find((c) => c.id === 'r1-2') || catRes.chapters[0];
        setSelectedBook(defCh.book);
        setSelectedUnit(defCh.id);
        setSelectedTopics(defCh.topics.map((t) => t.id));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载试卷与题库列表失败');
    } finally {
      setLoadingExams(false);
    }
  };

  useEffect(() => {
    void loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (transferPayload && transferPayload.target_tab === 'exam') {
      userTouchedFormRef.current = true;
      setSourceTab('ai');
      const nextSubj = transferPayload.subject || '高中数学';
      setSubject(nextSubj);
      setGradeLevel(transferPayload.grade_level || '高二年级');
      const resolved = resolveSubjectDomainBranch(nextSubj);
      if (transferPayload.domain) setDomainId(transferPayload.domain);
      else if (resolved) setDomainId(resolved.domainId);
      if (transferPayload.branch) setBranch(transferPayload.branch);
      else if (resolved) setBranch(resolved.branch);
      const summaryLines = (transferPayload.context_summary || '')
        .split('\n')
        .map((l) => l.replace(/^[#\-*\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, 4)
        .join('；');
      setKnowledgePoints(
        summaryLines
          ? `${transferPayload.title}（${summaryLines.slice(0, 180)}）`
          : transferPayload.title
      );
      setErrorMsg('');
      setToastMsg(`已带入《${transferPayload.title}》考查范围，点击「生成试卷」即可出题。`);
      setMobilePane('input');
      onConsumeTransfer?.();
    }
  }, [transferPayload, onConsumeTransfer]);

  useEffect(() => {
    if (!externalExamId) return;
    apiJson<{ exams: ExamRecord[] }>('/api/exam/list')
      .then((exRes) => {
        setExams(exRes.exams);
        const found = exRes.exams.find((e) => e.id === externalExamId);
        if (found) {
          cancelActiveExamStream();
          selectAndSnapshotExam(found);
          resetExamAttemptState();
          setErrorMsg('');
          setToastMsg('');
          setMobilePane('stage');
          scrollStageToTop(stageRef.current);
        }
        if (externalViewMode) setViewMode(externalViewMode);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : '加载指定试卷失败');
      })
      .finally(() => onConsumeExternalExam?.());
  }, [externalExamId, externalViewMode, onConsumeExternalExam]);

  const [mobilePane, setMobilePane] = useState<'stage' | 'input'>('stage');

  useEffect(() => {
    if (viewMode !== 'take' || submissionResult) return;
    const t = window.setInterval(() => setTakeSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [viewMode, submissionResult]);

  const handleSubmitOnlineExam = async () => {
    if (!activeExam || submittingExam || answeredCount === 0) return;
    if (answeredCount < totalQuestionCount && !confirmUnansweredSubmit) {
      setConfirmUnansweredSubmit(true);
      const firstUnanswered = activeExam.exam.questions.find((q, idx) => {
        const qid = q.id || `q${idx + 1}`;
        return !isAnswerFilled(userAnswers[qid]);
      });
      if (firstUnanswered) {
        const idx = activeExam.exam.questions.indexOf(firstUnanswered);
        const qid = firstUnanswered.id || `q${idx + 1}`;
        window.requestAnimationFrame(() => {
          takeQRefs.current[qid]?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
        });
      }
      return;
    }
    setConfirmUnansweredSubmit(false);
    setSubmittingExam(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ ok: boolean; submission: ExamSubmissionResult }>(
        `/api/exam/${activeExam.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers: userAnswers, duration_sec: takeSeconds }),
        }
      );
      setSubmissionResult(res.submission);
      clearSavedExamAnswers(activeExam.id);
      const wrongCount = (res.submission.item_results || []).filter((it) => !it.correct).length;
      setToastMsg(
        wrongCount > 0
          ? res.submission.logged_error_count > 0
            ? `批改完成：${res.submission.score}/${res.submission.total_score} 分，共 ${wrongCount} 题待订正（已将 ${res.submission.logged_error_count} 道新错题记入错题本）。`
            : `批改完成：${res.submission.score}/${res.submission.total_score} 分，共 ${wrongCount} 题待订正，已同步更新错题本与学情记忆。`
          : `批改完成：${res.submission.score}/${res.submission.total_score} 分，本次作答全部通过！`
      );
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提交判分失败');
    } finally {
      setSubmittingExam(false);
    }
  };

  useEffect(() => {
    if (viewMode !== 'take') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (typeof document !== 'undefined' && document.querySelector('.modal-backdrop, .drawer-backdrop')) return;
      if (!submissionResult) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submittingExam && answeredCount > 0) {
          e.preventDefault();
          void handleSubmitOnlineExam();
        }
        return;
      }
      const keyLower = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (keyLower === 'k' || keyLower === 'w')) {
        if (e.defaultPrevented) return;
        const target = e.target as HTMLElement | null;
        const tag = (target?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
        if (keyLower === 'k' && target?.closest('[data-take-question-card="true"]')) return;
        if (submissionResult.item_results.some((it) => !it.correct)) {
          e.preventDefault();
          setShowWrongOnly((v) => !v);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, submissionResult, submittingExam, answeredCount, totalQuestionCount, confirmUnansweredSubmit, userAnswers, activeExam?.id]);

  const handlePracticeWeakTopics = async () => {
    if (remediating) return;
    cancelActiveExamStream();
    setRemediating(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ exam_record: ExamRecord }>('/api/agent/memory/remediation-quiz', {
        method: 'POST',
        body: JSON.stringify({ topics: submissionResult?.weak_topics || [], count: 4 }),
      });
      setExams((prev) => [res.exam_record, ...prev]);
      selectAndSnapshotExam(res.exam_record);
      resetExamAttemptState();
      setToastMsg('');
      setViewMode('take');
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成薄弱点巩固卷失败');
    } finally {
      setRemediating(false);
    }
  };

  const handleRunExamDiagnosticLoop = async () => {
    if (!activeExam || !submissionResult || runningExamLoop) return;
    const prevLoop = examLoopAbortRef.current;
    examLoopAbortRef.current = null;
    prevLoop?.abort();
    const controller = new AbortController();
    examLoopAbortRef.current = controller;
    setRunningExamLoop(true);
    setExamLoopStage('正在准备考后巩固包…');
    setExamLoopTraces([]);
    setExamLoopItems([]);
    setErrorMsg('');

    try {
      await postEventStream(
        '/api/agent/diagnostic-loop',
        {
          source_type: 'exam',
          title: activeExam.title,
          subject: activeExam.subject,
          grade_level: activeExam.grade_level,
          weak_topics: submissionResult.weak_topics,
          summary_context: `得分 ${submissionResult.score}/${submissionResult.total_score}`,
          daily_minutes: 30,
        },
        (evt, data) => {
          if (examLoopAbortRef.current !== controller) return;
          if (evt === 'stage') {
            setExamLoopStage(String(data.message || ''));
          } else if (evt === 'plan') {
            if (data.summary) setExamLoopStage(String(data.summary));
          } else if (evt === 'step_start') {
            setExamLoopStage(`正在生成：${String(data.label || data.step_label || '')}`);
          } else if (evt === 'step_done') {
            setExamLoopTraces((prev) => [...prev, data as unknown as AgentToolTrace]);
          } else if (evt === 'result') {
            if (Array.isArray(data.tool_traces) && data.tool_traces.length > 0) {
              setExamLoopTraces(data.tool_traces as AgentToolTrace[]);
            }
            if (Array.isArray(data.linked_items)) {
              setExamLoopItems(data.linked_items as AgentLinkedItem[]);
            }
            setExamLoopStage(String(data.summary || '✓ 已生成变式卷、讲评课件与7日巩固计划'));
            onArtifactsChanged();
            apiJson<{ exams: ExamRecord[] }>('/api/exam/list')
              .then((exRes) => setExams(exRes.exams))
              .catch(() => {});
          } else if (evt === 'error') {
            setErrorMsg(String(data.message || '考后巩固包生成遇到异常'));
          }
        },
        controller.signal
      );
    } catch (err) {
      if (examLoopAbortRef.current === controller) {
        if ((err as { name?: string })?.name === 'AbortError') {
          setExamLoopStage('已停止生成');
        } else {
          setErrorMsg(err instanceof Error ? err.message : '考后巩固包生成失败');
        }
      }
    } finally {
      if (examLoopAbortRef.current === controller) {
        examLoopAbortRef.current = null;
        setRunningExamLoop(false);
      }
    }
  };

  const crossBookTopicHits = useMemo(() => {
    const q = bankTopicQuery.trim().toLowerCase();
    if (!q || !catalog?.chapters?.length) return [];
    const hits: Array<{
      bookId: string;
      bookName: string;
      unitId: string;
      unitName: string;
      topic: BankTopic;
    }> = [];
    for (const ch of catalog.chapters) {
      const bookName = catalog.books?.[ch.book] || ch.book;
      const chMatch = ch.name.toLowerCase().includes(q);
      for (const tp of ch.topics) {
        if (chMatch || tp.name.toLowerCase().includes(q)) {
          hits.push({
            bookId: ch.book,
            bookName,
            unitId: ch.id,
            unitName: ch.name,
            topic: tp,
          });
          if (hits.length >= 12) return hits;
        }
      }
    }
    return hits;
  }, [bankTopicQuery, catalog]);

  const bookChapters = useMemo(
    () => (catalog?.chapters || []).filter((c) => c.book === selectedBook),
    [catalog, selectedBook]
  );

  const currentChapter = useMemo(
    () => (catalog?.chapters || []).find((c) => c.id === selectedUnit) || null,
    [catalog, selectedUnit]
  );

  const handleBookChange = (bookId: string) => {
    setSelectedBook(bookId);
    const firstCh = (catalog?.chapters || []).find((c) => c.book === bookId);
    if (firstCh) {
      setSelectedUnit(firstCh.id);
      setSelectedTopics(firstCh.topics.map((t) => t.id));
    }
  };

  const handleUnitChange = (unitId: string) => {
    setSelectedUnit(unitId);
    const ch = (catalog?.chapters || []).find((c) => c.id === unitId);
    if (ch) {
      setSelectedTopics(ch.topics.map((t) => t.id));
    }
  };

  const toggleTopic = (tid: string) => {
    setSelectedTopics((prev) =>
      prev.includes(tid) ? prev.filter((x) => x !== tid) : [...prev, tid]
    );
  };

  const handleSwitchBankMode = (m: 'strategy' | 'thinking') => {
    setBankMode(m);
    if (m === 'strategy') {
      setBankCount(8);
      setBankDuration(25);
    } else {
      setBankCount(5);
      setBankDuration(45);
    }
  };

  const assembleFromBank = async (overrideDuration?: number) => {
    const dur = overrideDuration ?? bankDuration;
    if (assembling || !selectedTopics.length) return;
    cancelActiveExamStream();
    setMobilePane('stage');
    scrollStageToTop(stageRef.current);
    setAssembling(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      const res = await apiJson<{
        ok: boolean;
        records: ExamRecord[];
        recommended_minutes: number;
        time_matches: boolean;
        estimate_minutes: number;
      }>('/api/exam/bank/assemble', {
        method: 'POST',
        body: JSON.stringify({
          unit: selectedUnit,
          topics: selectedTopics,
          mode: bankMode,
          preference: bankPref,
          count: bankCount,
          duration: dur,
          versions: bankVersions,
        }),
      });
      setRecommendedMinutes(res.recommended_minutes);
      setTimeMatches(res.time_matches);
      if (res.records.length > 0) {
        setBatchRecords(res.records);
        selectAndSnapshotExam(res.records[0]);
        resetExamAttemptState();
        setExams((prev) => {
          const newIds = new Set(res.records.map((r) => r.id));
          return [...res.records, ...prev.filter((x) => !newIds.has(x.id))];
        });
        setToastMsg(
          res.time_matches
            ? `已从题库组卷生成 ${res.records.length} 套试卷，并完成答案核对。`
            : `已生成 ${res.records.length} 套试卷（预计作答 ${res.estimate_minutes} 分钟，建议设为 ${res.recommended_minutes} 分钟）。`
        );
        onArtifactsChanged();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '题库组卷失败');
    } finally {
      setAssembling(false);
    }
  };

  const handleGenerate = async () => {
    if (!knowledgePoints.trim() || isStreaming) return;
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setMobilePane('stage');
    scrollStageToTop(stageRef.current);
    setIsStreaming(true);
    setStageMsg('正在生成试题与解析…');
    setThinkingText('');
    setErrorMsg('');
    setStopNote('');
    setToastMsg('');
    setBatchRecords([]);

    try {
      await postSseStream<{ exam_record: ExamRecord; student_artifact: ArtifactItem; teacher_artifact: ArtifactItem }>(
        '/api/exam/generate',
        {
          subject,
          grade_level: gradeLevel,
          domain: domainId,
          branch,
          knowledge_points: knowledgePoints,
          difficulty_profile: difficultyProfile,
          question_count: questionCount,
        },
        {
          onStage: (_, msg) => {
            if (streamAbortRef.current === controller) setStageMsg(msg);
          },
          onThinking: () => {},
          onResult: (data) => {
            if (streamAbortRef.current !== controller) return;
            selectAndSnapshotExam(data.exam_record);
            resetExamAttemptState();
            setExams((prev) => [data.exam_record, ...prev]);
            setToastMsg('试卷生成完毕，已核对答案并生成可下载文件。');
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
          setStopNote('已停止本次组卷生成，当前试卷与设置保持不变。');
        } else {
          setErrorMsg(err instanceof Error ? err.message : '组卷失败');
        }
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleSaveExam = async (): Promise<ExamRecord | null> => {
    if (!activeExam) return null;
    setSaving(true);
    setErrorMsg('');
    setToastMsg('');
    try {
      const res = await apiJson<{ exam: ExamRecord['exam']; edit_count: number }>(
        `/api/exam/${activeExam.id}`,
        { method: 'PUT', body: JSON.stringify({ exam: activeExam.exam }) }
      );
      const updated = { ...activeExam, exam: res.exam, edit_count: res.edit_count };
      selectAndSnapshotExam(updated, true);
      setExams((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setBatchRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setToastMsg('修改已保存，学生卷与教师卷同步更新。');
      onArtifactsChanged();
      return updated;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存试卷修改失败');
      return null;
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeExam && isExamDirty && !saving) {
          e.preventDefault();
          void handleSaveExam();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeExam, isExamDirty, saving]);

  const handleReplaceQuestion = async (qIdx: number) => {
    if (!activeExam || !replaceInstruction.trim()) return;
    if (isExamDirty) {
      const saved = await handleSaveExam();
      if (!saved) return;
    }
    setReplacingIdx(qIdx);
    setErrorMsg('');
    setToastMsg('');
    try {
      const res = await apiJson<{ exam: ExamRecord['exam']; edit_count: number }>(
        `/api/exam/${activeExam.id}/replace-question`,
        {
          method: 'POST',
          body: JSON.stringify({ question_index: qIdx, instruction: replaceInstruction }),
        }
      );
      const updated = { ...activeExam, exam: res.exam, edit_count: res.edit_count };
      selectAndSnapshotExam(updated, true);
      setExams((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setBatchRecords((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setReplaceTargetIdx(null);
      setToastMsg(`第 ${qIdx + 1} 题已替换并完成核对。`);
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '替换试题失败');
    } finally {
      setReplacingIdx(null);
    }
  };

  const recalcTotalScore = (questions: ExamQuestion[]): number =>
    questions.reduce((acc, q) => acc + Math.max(1, Number(q.score || 5)), 0);

  const updateQuestionField = (idx: number, field: keyof ExamQuestion, value: string) => {
    if (!activeExam) return;
    const questions = [...activeExam.exam.questions];
    questions[idx] = { ...questions[idx], [field]: value };
    setActiveExam({ ...activeExam, exam: { ...activeExam.exam, questions } });
  };

  const updateQuestionScore = (idx: number, rawScore: number) => {
    if (!activeExam) return;
    const clamped = Math.max(1, Math.min(50, Math.round(rawScore || 1)));
    const questions = [...activeExam.exam.questions];
    questions[idx] = { ...questions[idx], score: clamped };
    setActiveExam({
      ...activeExam,
      exam: { ...activeExam.exam, questions, total_score: recalcTotalScore(questions) },
    });
  };

  const moveQuestionInEdit = (idx: number, dir: -1 | 1) => {
    if (!activeExam) return;
    const nextIdx = idx + dir;
    const questions = [...activeExam.exam.questions];
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    [questions[idx], questions[nextIdx]] = [questions[nextIdx], questions[idx]];
    setConfirmDeleteQIdx(null);
    setActiveExam({ ...activeExam, exam: { ...activeExam.exam, questions } });
  };

  const deleteQuestionInEdit = (idx: number) => {
    if (!activeExam || activeExam.exam.questions.length <= 1) return;
    const questions = activeExam.exam.questions.filter((_, i) => i !== idx);
    setConfirmDeleteQIdx(null);
    setActiveExam({
      ...activeExam,
      exam: { ...activeExam.exam, questions, total_score: recalcTotalScore(questions) },
    });
  };

  const addQuestionInEdit = (kind: 'choice' | 'essay') => {
    if (!activeExam) return;
    const nextNo = activeExam.exam.questions.length + 1;
    const qid = `q_custom_${Date.now()}_${nextNo}`;
    const newQ: ExamQuestion =
      kind === 'choice'
        ? {
            id: qid,
            type: '单选题',
            score: 5,
            difficulty: '中档',
            knowledge_point: activeExam.exam.questions[0]?.knowledge_point || '核心考点辨析',
            stem: '请在此输入新增选择题题干（支持 $f(x)$ 公式）',
            options: ['A. 选项 A', 'B. 选项 B', 'C. 选项 C', 'D. 选项 D'],
            answer: 'A',
            analysis: '在此补充本题核心判定依据与排除说明。',
            intent: '考查核心概念与边界条件辨析',
          }
        : {
            id: qid,
            type: '解答题',
            score: 10,
            difficulty: '拔高',
            knowledge_point: activeExam.exam.questions[0]?.knowledge_point || '综合推演',
            stem: '请在此输入新增解答题题干与设问要求',
            options: [],
            answer: '在此填写标准解答结论',
            analysis: '在此补充完整分步推导过程与得分要点。',
            intent: '考查逻辑推演与规范书写能力',
          };
    const questions = [...activeExam.exam.questions, newQ];
    setActiveExam({
      ...activeExam,
      exam: { ...activeExam.exam, questions, total_score: recalcTotalScore(questions) },
    });
    window.requestAnimationFrame(() => {
      const el = editStemRefs.current[qid];
      if (el) {
        el.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
        el.focus();
        el.select();
      }
    });
  };

  const updateQuestionOption = (qIdx: number, optIdx: number, value: string) => {
    if (!activeExam) return;
    const questions = [...activeExam.exam.questions];
    const nextOpts = [...(questions[qIdx].options || [])];
    nextOpts[optIdx] = value;
    questions[qIdx] = { ...questions[qIdx], options: nextOpts };
    setActiveExam({ ...activeExam, exam: { ...activeExam.exam, questions } });
  };

  const updatePartField = (
    qIdx: number,
    pIdx: number,
    field: 'prompt' | 'answer' | 'explanation',
    value: string
  ) => {
    if (!activeExam) return;
    const questions = [...activeExam.exam.questions];
    const parts = [...(questions[qIdx].parts || [])];
    if (!parts[pIdx]) return;
    parts[pIdx] = { ...parts[pIdx], [field]: value };
    questions[qIdx] = { ...questions[qIdx], parts };
    setActiveExam({ ...activeExam, exam: { ...activeExam.exam, questions } });
  };

  return (
    <>
      <div className="mobile-tutor-toggle no-print" data-testid="exam-mobile-pane-toggle">
        <div
          className="hk-segmented"
          role="tablist"
          aria-label="试卷作答与组卷设定切换"
          style={{ width: '100%', '--seg-count': 2, '--seg-index': mobilePane === 'stage' ? 0 : 1 } as React.CSSProperties}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = mobilePane === 'stage' ? 'input' : 'stage';
            setMobilePane(next);
            const container = e.currentTarget;
            window.requestAnimationFrame(() => {
              container.querySelector<HTMLButtonElement>(`[data-exam-pane="${next}"]`)?.focus();
            });
          }}
        >
          <button
            type="button"
            role="tab"
            data-exam-pane="stage"
            aria-selected={mobilePane === 'stage'}
            tabIndex={mobilePane === 'stage' ? 0 : -1}
            className={`hk-segmented-btn ${mobilePane === 'stage' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('stage')}
          >
            试卷作答与编辑{isExamDirty ? ' ●' : ''}
          </button>
          <button
            type="button"
            role="tab"
            data-exam-pane="input"
            aria-selected={mobilePane === 'input'}
            tabIndex={mobilePane === 'input' ? 0 : -1}
            className={`hk-segmented-btn tabular-nums ${mobilePane === 'input' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('input')}
          >
            {`组卷设定与题库 (${exams.length})`}
          </button>
        </div>
      </div>

      <div className="desk-split">
      {/* Left Intent Column */}
      <div className={`pane-intent no-print ${mobilePane === 'input' ? '' : 'mobile-hidden-pane'}`}>
        <div className="pane-intent-scroll">
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h2 className="serif-heading" style={{ margin: 0, fontSize: 16.5 }}>组卷设置</h2>
            </div>
            <LiquidSegmentedTabs<'bank' | 'ai'>
              ariaLabel="组卷来源切换"
              size="sm"
              value={sourceTab}
              onChange={(next) => {
                userTouchedFormRef.current = true;
                setSourceTab(next);
              }}
              style={{ width: '100%', justifyContent: 'space-between' }}
              options={[
                { value: 'bank', label: '题库选题组卷', testId: 'exam-source-bank' },
                { value: 'ai', label: '自定义出题', testId: 'exam-source-ai' },
              ]}
            />
          </div>

          {sourceTab === 'bank' ? (
            <>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }} data-testid="bank-inventory-summary">
                {catalog
                  ? `人教 A 版 · ${catalog.chapters.length} 个单元 · ${catalog.total_items.toLocaleString('zh-CN')} 道题（含 ${catalog.reasoning_items.toLocaleString('zh-CN')} 道递进题）`
                  : '正在读取高中数学题库…'}
              </div>

              {catalog && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="hk-input-clear-wrap">
                    <input
                      className="input"
                      style={{ fontSize: 12.5, height: 32 }}
                      placeholder="搜索全册考点，如：零点、导数、向量…"
                      value={bankTopicQuery}
                      onChange={(e) => setBankTopicQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && bankTopicQuery) {
                          e.stopPropagation();
                          setBankTopicQuery('');
                        }
                      }}
                      data-testid="bank-topic-search-input"
                    />
                    {bankTopicQuery && (
                      <button
                        type="button"
                        className="hk-input-clear-btn"
                        aria-label="清空考点搜索"
                        onClick={() => setBankTopicQuery('')}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {bankTopicQuery.trim() && (
                    <div
                      className="hk-stage-swap"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        maxHeight: 176,
                        overflowY: 'auto',
                        padding: 6,
                        borderRadius: 8,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-hairline)',
                      }}
                      data-testid="bank-topic-search-results"
                    >
                      {crossBookTopicHits.length === 0 ? (
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '4px 6px' }}>
                          未找到匹配考点，可切换到「自定义出题」自由设定范围。
                        </div>
                      ) : (
                        crossBookTopicHits.map((hit) => {
                          const isCurrentChecked =
                            selectedUnit === hit.unitId && selectedTopics.includes(hit.topic.id);
                          return (
                            <button
                              key={`${hit.unitId}-${hit.topic.id}`}
                              type="button"
                              onClick={() => {
                                setSelectedBook(hit.bookId);
                                if (selectedUnit !== hit.unitId) {
                                  setSelectedUnit(hit.unitId);
                                  setSelectedTopics([hit.topic.id]);
                                } else {
                                  toggleTopic(hit.topic.id);
                                }
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '5px 8px',
                                borderRadius: 6,
                                border: `1px solid ${isCurrentChecked ? 'var(--accent)' : 'var(--border-hairline)'}`,
                                background: isCurrentChecked ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                                color: 'var(--ink-primary)',
                                fontSize: 12,
                                textAlign: 'left',
                                cursor: 'pointer',
                              }}
                              data-testid={`bank-search-hit-${hit.topic.id}`}
                            >
                              <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                                <span style={{ fontWeight: 600 }}>
                                  {isCurrentChecked ? '✓ ' : ''}
                                  {hit.topic.name}
                                </span>
                                <span style={{ fontSize: 10.5, color: 'var(--ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {hit.bookName} · {hit.unitName}
                                </span>
                              </span>
                              <span className="mono-num" style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                                {hit.topic.count}题
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="pane-section-div" style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 8 }}>
                <div>
                  <label className="field-label">教材</label>
                  <select
                    className="select"
                    value={selectedBook}
                    onChange={(e) => handleBookChange(e.target.value)}
                    data-testid="bank-book-select"
                  >
                    {Object.entries(catalog?.books || {}).map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">单元</label>
                  <select
                    className="select"
                    value={selectedUnit}
                    onChange={(e) => handleUnitChange(e.target.value)}
                    data-testid="bank-unit-select"
                  >
                    {bookChapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>{ch.name} ({ch.count}题)</option>
                    ))}
                  </select>
                </div>
              </div>

              {currentChapter && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label className="field-label" style={{ margin: 0 }}>知识点</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0 6px', fontSize: 11 }}
                        onClick={() => setSelectedTopics(currentChapter.topics.map((tp) => tp.id))}
                      >
                        全选
                      </button>
                      {selectedTopics.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0 6px', fontSize: 11 }}
                          onClick={() => setSelectedTopics([])}
                        >
                          清空
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {currentChapter.topics.map((tp) => {
                      const checked = selectedTopics.includes(tp.id);
                      return (
                        <label
                          key={tp.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '6px 9px',
                            borderRadius: 6,
                            border: `1px solid ${checked ? 'var(--accent)' : 'var(--border-hairline)'}`,
                            background: checked ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                            fontSize: 12.5,
                            cursor: 'pointer',
                            transition: 'background-color 150ms ease, border-color 150ms ease',
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTopic(tp.id)}
                            />
                            {tp.name}
                          </span>
                          <span className="mono-num" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{tp.count}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="field-label">测验模式</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${bankMode === 'strategy' ? 'btn-primary' : 'btn-surface'}`}
                    style={{ flexDirection: 'column', alignItems: 'flex-start', padding: '7px 9px', height: 'auto', textAlign: 'left' }}
                    onClick={() => handleSwitchBankMode('strategy')}
                    data-testid="bank-mode-strategy"
                  >
                    <strong>限时策略卷</strong>
                    <span style={{ fontSize: 11, opacity: 0.85, fontWeight: 400 }}>侧重解题速度与时间分配</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${bankMode === 'thinking' ? 'btn-primary' : 'btn-surface'}`}
                    style={{ flexDirection: 'column', alignItems: 'flex-start', padding: '7px 9px', height: 'auto', textAlign: 'left' }}
                    onClick={() => handleSwitchBankMode('thinking')}
                    data-testid="bank-mode-thinking"
                  >
                    <strong>充分思考卷</strong>
                    <span style={{ fontSize: 11, opacity: 0.85, fontWeight: 400 }}>含多问递进解答与推理检查</span>
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">时间（分钟）</label>
                  <input
                    type="number"
                    className="input mono-num"
                    min={5}
                    max={180}
                    value={bankDuration}
                    onChange={(e) => setBankDuration(Math.max(5, Math.min(180, Number(e.target.value) || 25)))}
                  />
                </div>
                <div>
                  <label className="field-label">每套题量</label>
                  <input
                    type="number"
                    className="input mono-num"
                    min={4}
                    max={12}
                    value={bankCount}
                    onChange={(e) => setBankCount(Math.max(4, Math.min(12, Number(e.target.value) || 6)))}
                  />
                </div>
                <div>
                  <label className="field-label">难度侧重</label>
                  <select
                    className="select"
                    value={bankPref}
                    onChange={(e) => {
                      userTouchedFormRef.current = true;
                      setBankPref(e.target.value as 'foundation' | 'balanced' | 'challenge');
                    }}
                  >
                    <option value="foundation">基础优先</option>
                    <option value="balanced">均衡</option>
                    <option value="challenge">提高优先</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">试卷套数</label>
                  <select
                    className="select"
                    value={bankVersions}
                    onChange={(e) => setBankVersions(Number(e.target.value) === 3 ? 3 : 1)}
                    data-testid="bank-versions-select"
                  >
                    <option value={1}>1 套</option>
                    <option value={3}>3 套（题目不重复）</option>
                  </select>
                </div>
              </div>

              {recommendedMinutes !== null && !timeMatches && (
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setBankDuration(recommendedMinutes);
                    assembleFromBank(recommendedMinutes);
                  }}
                >
                  按建议设为 {recommendedMinutes} 分钟并重排
                </button>
              )}
            </>
          ) : (
            <>
              <div className="preset-strip">
                {EXAM_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="preset-chip"
                    onClick={() => {
                      userTouchedFormRef.current = true;
                      setSubject(p.subject);
                      setGradeLevel(p.grade);
                      setKnowledgePoints(p.kp);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="pane-section-div">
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
                    const pr = DOMAIN_QUICK_PRESETS.find((x) => x.domainId === next.domainId);
                    const isUntouchedPreset =
                      !knowledgePoints.trim() ||
                      EXAM_PRESETS.some((p) => p.kp === knowledgePoints) ||
                      DOMAIN_QUICK_PRESETS.some((p) => p.topicTitle === knowledgePoints);
                    if (pr && isUntouchedPreset) {
                      setKnowledgePoints(pr.topicTitle);
                    }
                  }}
                />
              </div>

              <div>
                <label className="field-label">考查知识点</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={knowledgePoints}
                  onChange={(e) => setKnowledgePoints(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void handleGenerate();
                    }
                  }}
                  data-testid="exam-kp-input"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 8 }}>
                <div>
                  <label className="field-label">难度配比</label>
                  <select
                    className="select"
                    value={difficultyProfile}
                    onChange={(e) => {
                      userTouchedFormRef.current = true;
                      setDifficultyProfile(e.target.value);
                    }}
                  >
                    <option value="均衡梯度（基础40% / 中档40% / 拔高20%）">均衡梯度（4:4:2）</option>
                    <option value="基础达标（基础70% / 中档30%）">基础过关（7:3）</option>
                    <option value="培优选拔（中档40% / 拔高60%）">竞赛提高（4:6）</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">题量</label>
                  <select className="select" value={questionCount} onChange={(e) => setQuestionCount(Number(e.target.value))}>
                    <option value={3}>3 题</option>
                    <option value={4}>4 题</option>
                    <option value={6}>6 题</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="pane-section-div">
            <div className="tabular-nums" style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: 'var(--ink-muted)' }}>
              已生成试卷 ({exams.length})
            </div>
            {pendingSwitchExam && (
              <div className="callout-warn hk-stage-swap" style={{ marginBottom: 8, fontSize: 12, padding: '8px 10px' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>当前试卷有未保存修改，如何处理？</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={saving}
                    onClick={async () => {
                      const target = pendingSwitchExam;
                      const ok = await handleSaveExam();
                      if (ok && target) {
                        cancelActiveExamStream();
                        selectAndSnapshotExam(target);
                        setToastMsg('');
                        setErrorMsg('');
                        resetExamAttemptState();
                      }
                    }}
                  >
                    保存并切换
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => {
                      cancelActiveExamStream();
                      selectAndSnapshotExam(pendingSwitchExam);
                      setToastMsg('');
                      setErrorMsg('');
                      resetExamAttemptState();
                    }}
                  >
                    放弃修改
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPendingSwitchExam(null)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            {exams.length >= 5 && (
              <div className="hk-input-clear-wrap" style={{ marginBottom: 6 }}>
                <input
                  className="input"
                  style={{ height: 30, fontSize: 12, paddingLeft: 10, paddingRight: 26, borderRadius: 8 }}
                  placeholder="筛选历史试卷…"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && archiveQuery && !e.nativeEvent.isComposing) {
                      e.stopPropagation();
                      setArchiveQuery('');
                    }
                  }}
                  data-testid="exam-archive-filter"
                />
                {archiveQuery && (
                  <button
                    type="button"
                    className="hk-input-clear-btn"
                    aria-label="清空试卷筛选"
                    onClick={() => setArchiveQuery('')}
                  >
                    ×
                  </button>
                )}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 165, overflowY: 'auto' }}>
              {(() => {
                const filteredExams = exams.filter(
                  (ex) => !archiveQuery.trim() || `${ex.title} ${ex.subject}`.toLowerCase().includes(archiveQuery.trim().toLowerCase())
                );
                if (archiveQuery.trim() && filteredExams.length === 0) {
                  return (
                    <div style={{ padding: '8px 4px', fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
                      未匹配到相关归档记录
                    </div>
                  );
                }
                return filteredExams.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className={`spine-item ${activeExam?.id === ex.id ? 'active' : ''}`}
                  style={{ padding: '7px 10px' }}
                  onClick={() => {
                    if (activeExam?.id === ex.id) return;
                    if (isExamDirty) {
                      setPendingSwitchExam(ex);
                      return;
                    }
                    cancelActiveExamStream();
                    selectAndSnapshotExam(ex);
                    setToastMsg('');
                    setErrorMsg('');
                    resetExamAttemptState();
                    setMobilePane('stage');
                    scrollStageToTop(stageRef.current);
                  }}
                >
                  <span className="spine-item-text" style={{ fontSize: 12.5 }}>{ex.title}</span>
                  <span className="spine-count">{ex.exam.questions.length} 题</span>
                </button>
              ));
              })()}
            </div>
          </div>
        </div>

        <div className="pane-sticky-cta">
          {sourceTab === 'bank' ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={() => assembleFromBank()}
              disabled={assembling || !selectedTopics.length}
              data-testid="btn-assemble-bank"
            >
              <IconExamPaper size={15} />
              {assembling ? '组卷中…' : '从题库组卷'}
            </button>
          ) : isStreaming ? (
            <button
              type="button"
              className="btn btn-danger-soft"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={() => streamAbortRef.current?.abort()}
              data-testid="btn-stop-exam"
            >
              <IconStopSquare size={12} /> 停止生成
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={handleGenerate}
              disabled={!knowledgePoints.trim()}
              data-testid="btn-generate-exam"
            >
              <IconExamPaper size={15} />
              生成试卷
            </button>
          )}
        </div>
      </div>

      {/* Right Stage: Exam Paper Preview */}
      <div ref={stageRef} className={`pane-stage ${mobilePane === 'stage' ? '' : 'mobile-hidden-pane'}`}>
        <div className="stage-inner" style={{ maxWidth: 920 }}>
          <AgentStreamTrace
            isStreaming={isStreaming}
            stageMessage={stageMsg}
            thinkingText={thinkingText}
            errorMessage={errorMsg}
            onStop={() => streamAbortRef.current?.abort()}
            stopNote={stopNote}
          />

          {!activeExam && loadingExams && (
            <article className="paper-folio-sheet" style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 380 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>正在加载试卷记录…</div>
              <div style={{ height: 28, width: '64%', margin: '0 auto', background: 'var(--bg-subtle)', borderRadius: 4 }} />
              <div style={{ height: 56, width: '82%', margin: '0 auto', background: 'var(--bg-subtle)', borderRadius: 4 }} />
              <div style={{ height: 140, width: '100%', background: 'var(--bg-subtle)', borderRadius: 4 }} />
            </article>
          )}

          {!activeExam && !loadingExams && !isStreaming && (
            <div className="paper-folio hk-stage-swap" style={{ textAlign: 'center', padding: '56px 24px' }} data-testid="exam-empty-state">
              <div className="serif-heading" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 8 }}>
                当前暂无定制试卷
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', maxWidth: 440, margin: '0 auto 18px', lineHeight: 1.65 }}>
                在左侧设定考查知识点、题量与时长，即可生成含双向细目表、学生练习卷、教师解析卷与在线作答批改的完整套卷。
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setMobilePane('input');
                  window.requestAnimationFrame(() => {
                    document.querySelector<HTMLElement>('.pane-intent input, .pane-intent textarea')?.focus();
                  });
                }}
              >
                开始新建组卷
              </button>
            </div>
          )}

          {activeExam && (
            <>
              <div className="folio-strip no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <LiquidSegmentedTabs<'student' | 'take' | 'teacher' | 'edit'>
                    ariaLabel="试卷视图切换"
                    size="md"
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'student', label: '学生卷', testId: 'exam-view-student' },
                      { value: 'take', label: '在线作答', testId: 'exam-view-take' },
                      { value: 'teacher', label: '教师卷', testId: 'exam-view-teacher' },
                      { value: 'edit', label: '编辑', testId: 'exam-view-edit' },
                    ]}
                  />

                  {batchRecords.length > 1 && (
                    <div
                      className="hk-segmented"
                      role="tablist"
                      aria-label="多套平行卷切换"
                      style={{
                        '--seg-count': batchRecords.length,
                        '--seg-index': Math.max(0, batchRecords.findIndex((r) => r.id === activeExam.id)),
                      } as React.CSSProperties}
                      data-testid="exam-batch-switcher"
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                        e.preventDefault();
                        const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'));
                        if (tabs.length < 2) return;
                        const curIdx = Math.max(0, tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true'));
                        const nextIdx = (curIdx + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
                        tabs[nextIdx]?.click();
                        tabs[nextIdx]?.focus();
                      }}
                    >
                      {batchRecords.map((rec, bi) => (
                        <button
                          key={rec.id}
                          type="button"
                          role="tab"
                          aria-selected={activeExam.id === rec.id}
                          tabIndex={activeExam.id === rec.id ? 0 : -1}
                          className={`hk-segmented-btn ${activeExam.id === rec.id ? 'active' : ''}`}
                          style={{ padding: '6px 10px', fontSize: 12 }}
                          onClick={() => {
                            if (activeExam.id === rec.id) return;
                            if (isExamDirty) {
                              setPendingSwitchExam(rec);
                              return;
                            }
                            cancelActiveExamStream();
                            selectAndSnapshotExam(rec);
                            setToastMsg('');
                            setErrorMsg('');
                            resetExamAttemptState();
                          }}
                          data-testid={`exam-batch-${bi}`}
                        >
                          {'ABC'[bi]}卷
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                  {isExamDirty && <span className="hk-dirty-pill">● 未保存修改</span>}
                  {isExamDirty && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm hk-stage-swap"
                      disabled={saving}
                      onClick={() => {
                        if (!activeExam || !savedExamJson) return;
                        try {
                          setActiveExam({
                            ...activeExam,
                            exam: JSON.parse(savedExamJson) as ExamRecord['exam'],
                          });
                        } catch {
                          /* ignore */
                        }
                      }}
                      data-testid="btn-revert-exam"
                    >
                      还原
                    </button>
                  )}
                  {(viewMode === 'edit' || isExamDirty) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleSaveExam()}
                      disabled={saving}
                      title="快捷键 Ctrl+S"
                    >
                      <IconSaveDisc size={13} /> {saving ? '保存中…' : '保存修改'}
                    </button>
                  )}
                  <a
                    href={resolveApiUrl(`/api/artifacts/${activeExam.student_artifact_id}/download`)}
                    download
                    onClick={async (e) => {
                      const dlUrl = `/api/artifacts/${activeExam.student_artifact_id}/download`;
                      const fname = `${activeExam.exam.title || '测验试卷'}_学生卷.docx`;
                      if (saving) {
                        e.preventDefault();
                        return;
                      }
                      if (isExamDirty) {
                        e.preventDefault();
                        const ok = await handleSaveExam();
                        if (!ok) return;
                        await triggerArtifactDownload(dlUrl, fname);
                        return;
                      }
                      handleSafeDownload(e, dlUrl, fname);
                    }}
                    className={`btn btn-sm ${viewMode === 'student' ? 'btn-primary' : 'btn-surface'}`}
                    style={{ textDecoration: 'none' }}
                    data-testid="btn-download-student-exam"
                  >
                    <IconDownloadBox size={13} /> 下载学生卷
                  </a>
                  {!(viewMode === 'take' && !submissionResult) && (
                    <a
                      href={resolveApiUrl(`/api/artifacts/${activeExam.teacher_artifact_id}/download`)}
                      download
                      onClick={async (e) => {
                        const dlUrl = `/api/artifacts/${activeExam.teacher_artifact_id}/download`;
                        const fname = `${activeExam.exam.title || '测验试卷'}_解析卷.docx`;
                        if (saving) {
                          e.preventDefault();
                          return;
                        }
                        if (isExamDirty) {
                          e.preventDefault();
                          const ok = await handleSaveExam();
                          if (!ok) return;
                          await triggerArtifactDownload(dlUrl, fname);
                          return;
                        }
                        handleSafeDownload(e, dlUrl, fname);
                      }}
                      className={`btn btn-sm ${viewMode === 'teacher' ? 'btn-primary' : 'btn-surface'}`}
                      style={{ textDecoration: 'none' }}
                      data-testid="btn-download-teacher-exam"
                    >
                      <IconDownloadBox size={13} /> 下载解析卷
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    disabled={saving}
                    onClick={async () => {
                      if (isExamDirty) {
                        if (saving) return;
                        const ok = await handleSaveExam();
                        if (!ok) return;
                      }
                      if (viewMode === 'edit') {
                        setViewMode('student');
                        window.requestAnimationFrame(() => {
                          window.requestAnimationFrame(() => {
                            window.print();
                          });
                        });
                        return;
                      }
                      window.print();
                    }}
                    data-testid="btn-print-exam"
                  >
                    打印试卷
                  </button>
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    onClick={() => {
                      const tex = buildGaokaoTexSource(activeExam);
                      const blob = new Blob([tex], { type: 'text/plain;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${(activeExam.exam.title || '标准高考试卷').replace(/[\\/:*?"<>|]/g, '_')}.tex`;
                      a.click();
                      URL.revokeObjectURL(url);
                      setToastMsg('已导出高考标准试卷排版源稿。');
                    }}
                    data-testid="btn-export-gaokao-source"
                  >
                    <IconDownloadBox size={13} /> 导出排版稿
                  </button>
                  {!(viewMode === 'take' && !submissionResult) && (
                    <>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={saving}
                        onClick={async () => {
                          let currentRec = activeExam;
                          if (isExamDirty) {
                            if (saving) return;
                            const saved = await handleSaveExam();
                            if (!saved) return;
                            currentRec = saved;
                          }
                          onExportExamToPpt(
                            `${currentRec.exam.title}·讲评课件`,
                            currentRec.subject,
                            currentRec.grade_level,
                            formatExamForPpt(currentRec),
                            domainId,
                            branch
                          );
                        }}
                        data-testid="btn-exam-to-ppt"
                      >
                        <IconSlideDeck size={13} color="var(--accent)" /> 转讲评课件
                      </button>
                      {onExportExamToLesson && (
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          disabled={saving}
                          onClick={async () => {
                            let currentRec = activeExam;
                            if (isExamDirty) {
                              if (saving) return;
                              const saved = await handleSaveExam();
                              if (!saved) return;
                              currentRec = saved;
                            }
                            onExportExamToLesson(
                              `${currentRec.exam.title}·讲评教案`,
                              currentRec.subject,
                              currentRec.grade_level,
                              formatExamForPpt(currentRec),
                              domainId,
                              branch
                            );
                          }}
                          data-testid="btn-exam-to-lesson"
                        >
                          <IconLessonDoc size={13} /> 转讲评教案
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {toastMsg && (
                <div className="callout-verified hk-stage-swap" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IconVerifyCheck size={15} color="var(--success)" /> {toastMsg}
                </div>
              )}

              <div
                key={`${activeExam.id}-${viewMode}`}
                className="hk-stage-swap"
                style={{
                  opacity: isStreaming ? 0.62 : 1,
                  transition: 'opacity 180ms var(--ease-out-expo)',
                }}
              >
              {viewMode === 'student' && (() => {
                const gaokaoSections = groupQuestionsIntoGaokaoSections(activeExam.exam.questions);
                const spacedSubject =
                  activeExam.subject.length <= 4
                    ? activeExam.subject.split('').join('  ')
                    : activeExam.subject;
                return (
                  <article className="hk-gaokao-sheet" data-testid="exam-student-sheet">
                    <aside className="hk-gaokao-seal-spine" aria-hidden="true">
                      <span>学校：__________ 班级：________ 姓名：________ 准考证号：____________</span>
                      <span>— — 密 — — 封 — — 线 — — 内 — — 不 — — 要 — — 答 — — 题 — —</span>
                    </aside>

                    <div className="hk-gaokao-body">
                      <div className="hk-gaokao-juemi-row">
                        <span>绝密 ★ 启用前</span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>
                          {activeExam.grade_level} · 标准考试原卷
                        </span>
                      </div>

                      <div style={{ textAlign: 'center', marginBottom: 10 }}>
                        <div className="serif-heading" style={{ fontSize: 18.5, fontWeight: 600, letterSpacing: '0.03em' }}>
                          {activeExam.exam.title}
                        </div>
                        <h1 style={{ margin: '4px 0 6px', fontSize: 26, fontWeight: 800, letterSpacing: '0.14em', color: 'var(--ink-primary)' }}>
                          {spacedSubject}
                        </h1>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                          本试卷共 {activeExam.exam.questions.length} 题，满分 {activeExam.exam.total_score} 分。考试用时 {activeExam.exam.duration_minutes} 分钟。
                        </div>
                      </div>

                      <div className="hk-gaokao-notice-box">
                        <div style={{ fontWeight: 800, color: 'var(--ink-primary)', marginBottom: 2 }}>注意事项：</div>
                        <div>1. 答卷前，考生务必将自己的姓名、班级和准考证号填写在密封线内及答题卡指定位置上。</div>
                        <div>2. 回答选择题时，选出每小题答案后，用铅笔把答题卡上对应题目的答案标号涂黑；如需改动，用橡皮擦干净后，再选涂其他答案标号。回答非选择题时，将答案写在答题区域内。</div>
                        <div>3. 考试结束后，将本试卷和答题卡一并交回。</div>
                      </div>

                      <div style={{ overflowX: 'auto', marginBottom: 14 }}>
                        <table className="data-table" style={{ maxWidth: 680, margin: '0 auto', fontSize: 12 }}>
                          <thead>
                            <tr>
                              <th>题号</th>
                              {gaokaoSections.map((sec) => (
                                <th key={sec.cnNum} className="mono-num">{sec.cnNum}（{sec.score}分）</th>
                              ))}
                              <th className="mono-num">总分（{activeExam.exam.total_score}分）</th>
                              <th>核分人</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td style={{ fontWeight: 700 }}>得分</td>
                              {gaokaoSections.map((sec) => (
                                <td key={sec.cnNum} style={{ height: 26 }}></td>
                              ))}
                              <td></td>
                              <td></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {gaokaoSections.map((sec) => (
                        <section key={sec.cnNum}>
                          {sec.volumeLabel && <div className="hk-gaokao-volume-bar">{sec.volumeLabel}</div>}
                          <div className="hk-gaokao-sec-head">{sec.heading}</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {sec.items.map(({ globalIdx, q }) => {
                              const optCols = q.options?.length ? resolveGaokaoOptionCols(q.options) : 1;
                              return (
                                <div key={q.id || globalIdx} style={{ paddingBottom: 8 }}>
                                  <div style={{ fontSize: 14.5, lineHeight: 1.72, color: 'var(--ink-primary)' }}>
                                    <strong className="mono-num" style={{ marginRight: 6 }}>{globalIdx + 1}.</strong>
                                    {sec.kind === 'free' && (
                                      <span style={{ color: 'var(--ink-secondary)', marginRight: 4 }}>
                                        （本小题满分 {q.score} 分）
                                      </span>
                                    )}
                                    <MathText inline text={q.stem} />
                                    {sec.kind === 'blank' && !q.stem.includes('___') && (
                                      <span
                                        aria-label="填空作答横线"
                                        style={{
                                          display: 'inline-block',
                                          minWidth: 88,
                                          borderBottom: '1.4px solid var(--ink-primary)',
                                          marginLeft: 6,
                                          verticalAlign: 'baseline',
                                        }}
                                      >
                                        &nbsp;
                                      </span>
                                    )}
                                  </div>

                                  {q.options && q.options.length > 0 ? (
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: `repeat(${optCols}, minmax(0, 1fr))`,
                                        gap: '6px 16px',
                                        paddingLeft: 20,
                                        marginTop: 6,
                                        fontSize: 14,
                                      }}
                                    >
                                      {q.options.map((o, oi) => (
                                        <MathText key={oi} text={o} />
                                      ))}
                                    </div>
                                  ) : q.parts && q.parts.length > 0 ? (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingLeft: 20, marginTop: 6 }}>
                                      {q.parts.map((pt, pi) => (
                                        <div key={pi}>
                                          <div style={{ fontSize: 14, lineHeight: 1.65 }}>
                                            （{pi + 1}）<MathText inline text={pt.prompt} /> （{pt.points}分）
                                          </div>
                                          {sec.kind === 'free' && (
                                            <div style={{ marginTop: 6, height: 56, borderBottom: '1px dashed var(--border-strong)', borderLeft: '2px solid var(--border-hairline)' }} />
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : sec.kind === 'free' ? (
                                    <div style={{ marginTop: 10, height: 84, borderBottom: '1px dashed var(--border-strong)', borderLeft: '2px solid var(--border-hairline)', marginLeft: 18 }} />
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      ))}

                      <footer className="hk-gaokao-footer">
                        {activeExam.subject}试题 &nbsp; 第 1 页（共 1 页）
                      </footer>
                    </div>
                  </article>
                );
              })()}

              {viewMode === 'take' && (
                <article className="paper-folio-sheet" data-testid="exam-take-sheet">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingBottom: 12, borderBottom: '2px solid var(--ink-primary)', marginBottom: 16 }}>
                    <div>
                      <h2 className="serif-heading" style={{ margin: 0, fontSize: 20 }}>
                        {activeExam.exam.title}（在线作答）
                      </h2>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                        提交后自动判分，未通过题目将自动收录进错题本并生成针对性巩固建议
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span className="stamp-badge stamp-accent mono-num" data-testid="exam-answered-pill">
                        已答 {answeredCount} / {totalQuestionCount} 题
                      </span>
                      {(() => {
                        const recDurMin = Number(activeExam.exam.duration_minutes || 0);
                        const overSuggested =
                          !submissionResult && recDurMin > 0 && takeSeconds > recDurMin * 60;
                        return (
                          <span
                            className={`stamp-badge ${overSuggested ? 'stamp-warn' : 'stamp-neutral'} mono-num tabular-nums`}
                            data-testid="exam-take-timer"
                          >
                            <IconClockTimer size={13} /> {Math.floor(takeSeconds / 60)}:{String(takeSeconds % 60).padStart(2, '0')}
                            {recDurMin > 0 && (
                              <span style={{ opacity: 0.84 }}>
                                {' '}
                                / 建议 {recDurMin}:00
                              </span>
                            )}
                          </span>
                        );
                      })()}
                      {submissionResult && (
                        confirmRetake ? (
                          <span className="hk-inline-confirm">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              onClick={() => {
                                resetExamAttemptState(true);
                                setToastMsg('');
                                setErrorMsg('');
                              }}
                              data-testid="btn-retake-exam-confirm"
                            >
                              确认清空重做
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmRetake(false)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            onClick={() => setConfirmRetake(true)}
                            data-testid="btn-retake-exam"
                          >
                            <IconRefreshSwap size={13} /> 重新作答
                          </button>
                        )
                      )}
                      {confirmUnansweredSubmit && !submissionResult ? (
                        <span className="hk-inline-confirm">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={handleSubmitOnlineExam}
                            disabled={submittingExam}
                            data-testid="btn-submit-exam-confirm"
                          >
                            {submittingExam
                              ? '批改中…'
                              : `还有 ${totalQuestionCount - answeredCount} 题未填，确认交卷`}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmUnansweredSubmit(false)}
                          >
                            继续作答
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={handleSubmitOnlineExam}
                          disabled={submittingExam || Boolean(submissionResult) || answeredCount === 0}
                          title={answeredCount === 0 ? '请先至少作答 1 题再提交' : undefined}
                          data-testid="btn-submit-exam"
                        >
                          {submittingExam ? '批改中…' : '提交并批改'}
                        </button>
                      )}
                    </div>
                  </div>

                  {submissionResult && (
                    <div
                      className={`${
                        submissionResult.item_results.some((it) => !it.correct) &&
                        submissionResult.score < submissionResult.total_score * 0.6
                          ? 'callout-warn'
                          : 'callout-verified'
                      } hk-view-enter`}
                      style={{ marginBottom: 18, padding: '12px 14px' }}
                      data-testid="exam-grade-summary"
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <strong style={{ fontSize: 15, display: 'inline-block' }} className={`mono-num ${scorePulsing ? 'hk-num-pulse' : ''}`}>
                            本次得分：{animatedExamScore} / {submissionResult.total_score} 分
                          </strong>
                          <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 3 }}>
                            {submissionResult.coach_summary ||
                              (submissionResult.logged_error_count > 0
                                ? `已自动收入 ${submissionResult.logged_error_count} 道错题到错题本，并记录薄弱点（${submissionResult.weak_topics.join('、')}）。`
                                : submissionResult.item_results.some((it) => !it.correct)
                                ? `共 ${submissionResult.item_results.filter((it) => !it.correct).length} 题待订正，可点击右侧「仅看错题 (K)」逐题核对标准解析。`
                                : '所有题目均已核对通过，已同步提升对应知识点掌握度。')}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          {submissionResult.item_results.some((it) => !it.correct) && (
                            <button
                              type="button"
                              className={`btn btn-sm tabular-nums ${showWrongOnly ? 'btn-primary' : 'btn-surface'}`}
                              aria-pressed={showWrongOnly}
                              title="快捷键 K"
                              onClick={() => setShowWrongOnly((v) => !v)}
                              data-testid="btn-toggle-wrong-only"
                            >
                              {showWrongOnly
                                ? `显示全部 (K · ${totalQuestionCount})`
                                : `仅看错题 (K · ${submissionResult.item_results.filter((it) => !it.correct).length})`}
                            </button>
                          )}
                          {submissionResult.weak_topics.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-surface btn-sm"
                              onClick={handlePracticeWeakTopics}
                              disabled={remediating}
                              data-testid="btn-exam-remediate"
                            >
                              {remediating ? '组卷中…' : '针对薄弱点再练一组'}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={handleRunExamDiagnosticLoop}
                            disabled={runningExamLoop}
                            data-testid="btn-exam-agent-loop"
                          >
                            {runningExamLoop
                              ? '巩固包生成中…'
                              : '一键生成巩固包（变式卷 + 讲评课件 + 7日计划）'}
                          </button>
                        </div>
                      </div>

                      {(runningExamLoop || examLoopTraces.length > 0 || examLoopItems.length > 0 || Boolean(examLoopStage)) && (
                        <div className="hk-diag-loop-panel" style={{ marginTop: 12 }} data-testid="exam-diag-loop-panel">
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)' }}>
                              {cleanUserFacingText(examLoopStage || '正在生成考后巩固资源…')}
                            </div>
                            {runningExamLoop && (
                              <button
                                type="button"
                                className="btn btn-danger-soft btn-sm"
                                onClick={() => examLoopAbortRef.current?.abort()}
                              >
                                <IconStopSquare size={11} /> 停止
                              </button>
                            )}
                          </div>

                          {examLoopTraces.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {examLoopTraces.map((tr, tIdx) => (
                                <span
                                  key={`${tr.index ?? tIdx}-${tr.tool}`}
                                  className={`badge ${tr.ok ? 'badge-verified' : 'badge-warn'}`}
                                  title={cleanUserFacingText(tr.summary || tr.label)}
                                >
                                  <span>{tr.ok ? '✓' : '!'}</span>
                                  <span>{cleanUserFacingText(tr.label)}</span>
                                </span>
                              ))}
                            </div>
                          )}

                          {examLoopItems.length > 0 && (
                            <div className="hk-diag-loop-grid">
                              {examLoopItems.map((item) => {
                                const triggerOpenLoopItem = () => {
                                  if (onOpenLinkedItem) {
                                    onOpenLinkedItem(item, item.kind === 'exam' ? 'take' : 'view');
                                    return;
                                  }
                                  if (item.kind === 'exam') {
                                    apiJson<{ exams: ExamRecord[] }>('/api/exam/list')
                                      .then((exRes) => {
                                        setExams(exRes.exams);
                                        const found = exRes.exams.find((e) => e.id === item.id);
                                        if (found) {
                                          selectAndSnapshotExam(found);
                                          resetExamAttemptState();
                                          setViewMode('take');
                                        }
                                      })
                                      .catch(() => {});
                                  }
                                };
                                return (
                                  <div
                                    key={`${item.kind}-${item.id}`}
                                    className="hk-diag-loop-card"
                                    role="button"
                                    tabIndex={0}
                                    style={{ cursor: 'pointer' }}
                                    onClick={triggerOpenLoopItem}
                                    onKeyDown={(e) => {
                                      if (e.target !== e.currentTarget) return;
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        triggerOpenLoopItem();
                                      }
                                    }}
                                  >
                                    <div>
                                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}>
                                        {item.subtitle}
                                      </div>
                                      <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)', marginTop: 2 }}>
                                        {item.title}
                                      </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                      <button
                                        type="button"
                                        className="btn btn-primary btn-sm"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          triggerOpenLoopItem();
                                        }}
                                      >
                                        {getExamLoopActionLabel(item.kind)}
                                      </button>
                                      {item.download_url && (
                                        <a
                                          href={resolveApiUrl(item.download_url)}
                                          download
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleSafeDownload(e, item.download_url, item.title);
                                          }}
                                          className="btn btn-surface btn-sm"
                                          style={{ textDecoration: 'none' }}
                                        >
                                          下载
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {activeExam.exam.questions.length > 1 && (
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}
                      data-testid="exam-question-nav"
                      aria-label="题号速跳卡"
                    >
                      <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>题号速跳：</span>
                      {activeExam.exam.questions.map((q, idx) => {
                        const qid = q.id || `q${idx + 1}`;
                        const filled = isAnswerFilled(userAnswers[qid]);
                        const graded = submissionResult?.item_results.find((it) => it.question_id === qid);
                        let bg = filled ? 'var(--accent-soft)' : 'var(--bg-subtle)';
                        let border = filled ? 'var(--accent)' : 'var(--border-hairline)';
                        let fg = filled ? 'var(--accent)' : 'var(--ink-secondary)';
                        if (graded) {
                          bg = graded.correct ? 'var(--success-soft)' : 'var(--danger-soft)';
                          border = graded.correct ? 'var(--success)' : 'var(--danger)';
                          fg = graded.correct ? 'var(--success)' : 'var(--danger)';
                        }
                        return (
                          <button
                            key={qid}
                            type="button"
                            className="mono-num"
                            onClick={() => {
                              setActiveTakeQIdx(idx);
                              if (showWrongOnly && graded?.correct) setShowWrongOnly(false);
                              window.requestAnimationFrame(() => {
                                const el = takeQRefs.current[qid];
                                el?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
                                el?.focus({ preventScroll: true });
                              });
                            }}
                            style={{
                              minWidth: 28,
                              height: 26,
                              padding: '0 7px',
                              borderRadius: 6,
                              border: `1px solid ${border}`,
                              background: bg,
                              color: fg,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              boxShadow: activeTakeQIdx === idx ? '0 0 0 2px var(--accent-soft)' : undefined,
                            }}
                            title={`跳转至第 ${idx + 1} 题`}
                            data-testid={`exam-qnav-${idx + 1}`}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {activeExam.exam.questions.map((q, idx) => {
                      const qid = q.id || `q${idx + 1}`;
                      const curVal = userAnswers[qid];
                      const itemGrade = submissionResult?.item_results.find((it) => it.question_id === qid);
                      if (showWrongOnly && submissionResult && itemGrade?.correct) {
                        return null;
                      }
                      const highlightUnanswered =
                        confirmUnansweredSubmit && !submissionResult && !isAnswerFilled(curVal);

                      return (
                        <div
                          key={qid}
                          ref={(el) => {
                            takeQRefs.current[qid] = el;
                          }}
                          data-take-question-card="true"
                          tabIndex={0}
                          onFocus={() => setActiveTakeQIdx(idx)}
                          onKeyDown={(e) => {
                            if (
                              e.nativeEvent.isComposing ||
                              e.ctrlKey ||
                              e.metaKey ||
                              e.altKey
                            ) {
                              return;
                            }
                            const targetEl = e.target as HTMLElement | null;
                            const tag = targetEl?.tagName?.toLowerCase() || '';
                            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
                            const isCardFocus = targetEl === e.currentTarget;
                            if (
                              e.key === 'j' ||
                              e.key === 'J' ||
                              e.key === 'k' ||
                              e.key === 'K' ||
                              (isCardFocus && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))
                            ) {
                              e.preventDefault();
                              e.stopPropagation();
                              const step = e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown' ? 1 : -1;
                              const visibleIndices = activeExam.exam.questions
                                .map((qq, qi) => ({ qq, qi }))
                                .filter(({ qq, qi }) => {
                                  if (!showWrongOnly || !submissionResult) return true;
                                  const gId = qq.id || `q${qi + 1}`;
                                  return !submissionResult.item_results.find((it) => it.question_id === gId)?.correct;
                                })
                                .map(({ qi }) => qi);
                              const pos = visibleIndices.indexOf(idx);
                              const nextIdx = pos !== -1 ? visibleIndices[pos + step] : undefined;
                              if (nextIdx !== undefined) {
                                setActiveTakeQIdx(nextIdx);
                                const nextQ = activeExam.exam.questions[nextIdx];
                                const nextQid = nextQ.id || `q${nextIdx + 1}`;
                                const nextEl = takeQRefs.current[nextQid];
                                nextEl?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
                                nextEl?.focus({ preventScroll: true });
                              }
                              return;
                            }
                            if (!q.options || q.options.length === 0 || submissionResult) {
                              return;
                            }
                            const keyUp = e.key.toUpperCase();
                            const lIdx = 'ABCDEF'.indexOf(keyUp);
                            const nIdx = '123456'.indexOf(keyUp);
                            const optIdx = lIdx !== -1 ? lIdx : nIdx;
                            if (optIdx !== -1 && q.options[optIdx]) {
                              e.preventDefault();
                              const chosenOpt = q.options[optIdx];
                              setConfirmUnansweredSubmit(false);
                              setUserAnswers((prev) => ({
                                ...prev,
                                [qid]: String(prev[qid] || '') === chosenOpt ? '' : chosenOpt,
                              }));
                            }
                          }}
                          data-unanswered={highlightUnanswered ? 'true' : undefined}
                          style={{
                            padding: '12px 14px',
                            borderRadius: 8,
                            background: 'var(--bg-subtle)',
                            border: highlightUnanswered
                              ? '1.5px solid var(--warn)'
                              : '1px solid var(--border-hairline)',
                            transition: 'border-color 180ms var(--ease-out-expo)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <span className="mono-num" style={{ fontWeight: 700, color: 'var(--accent)', fontSize: 13.5 }}>
                              第 {idx + 1} 题 · {q.type} ({q.score} 分)
                            </span>
                            {itemGrade && (
                              <span className={`stamp-badge ${itemGrade.correct ? 'stamp-verified' : 'stamp-danger'} mono-num`}>
                                {itemGrade.earned} / {itemGrade.max_score} 分
                              </span>
                            )}
                          </div>
                          <MathText text={q.stem} />

                          {q.options && q.options.length > 0 ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, marginTop: 10 }}>
                              {q.options.map((opt, oi) => {
                                const picked = String(curVal || '') === opt;
                                const graded = Boolean(submissionResult && itemGrade);
                                const isCorrectOpt = graded && optionMatchesAnswer(opt, q.answer);
                                const isWrongPicked = graded && picked && !isCorrectOpt && !itemGrade?.correct;
                                return (
                                  <button
                                    key={oi}
                                    type="button"
                                    className={`btn btn-sm ${!graded && picked ? 'btn-primary' : 'btn-surface'}`}
                                    style={{
                                      justifyContent: 'flex-start',
                                      textAlign: 'left',
                                      whiteSpace: 'normal',
                                      ...(isCorrectOpt
                                        ? {
                                            borderColor: 'var(--success)',
                                            background: 'var(--success-soft)',
                                            color: 'var(--success)',
                                            fontWeight: 700,
                                            opacity: 1,
                                          }
                                        : isWrongPicked
                                        ? {
                                            borderColor: 'var(--danger)',
                                            background: 'var(--danger-soft)',
                                            color: 'var(--danger)',
                                            fontWeight: 600,
                                            opacity: 1,
                                          }
                                        : graded
                                        ? { opacity: 0.88 }
                                        : null),
                                    }}
                                    disabled={Boolean(submissionResult)}
                                    onClick={() => {
                                      setConfirmUnansweredSubmit(false);
                                      setUserAnswers((prev) => ({
                                        ...prev,
                                        [qid]: String(prev[qid] || '') === opt ? '' : opt,
                                      }));
                                    }}
                                    data-testid={`take-q${idx}-opt-${oi}`}
                                  >
                                    {isCorrectOpt && <span style={{ marginRight: 5, flexShrink: 0 }}>✓</span>}
                                    {isWrongPicked && <span style={{ marginRight: 5, flexShrink: 0 }}>✕</span>}
                                    <MathText text={opt} />
                                  </button>
                                );
                              })}
                            </div>
                          ) : q.parts && q.parts.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                              {q.parts.map((pt, pi) => {
                                const partMap = (typeof curVal === 'object' && curVal !== null ? curVal : {}) as Record<string, string>;
                                return (
                                  <div key={pi}>
                                    <div style={{ fontSize: 13, marginBottom: 4 }}>
                                      （{pi + 1}）<MathText text={pt.prompt} />
                                    </div>
                                    <input
                                      className="input"
                                      placeholder={`输入第（${pi + 1}）问答案或关键结论…`}
                                      value={partMap[String(pi)] || ''}
                                      onChange={(e) => {
                                        setConfirmUnansweredSubmit(false);
                                        setUserAnswers((prev) => ({
                                          ...prev,
                                          [qid]: { ...(partMap || {}), [String(pi)]: e.target.value },
                                        }));
                                      }}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <textarea
                              className="textarea"
                              rows={2}
                              style={{ marginTop: 10 }}
                              placeholder="在此输入你的答案或关键解答结论…"
                              value={String(curVal || '')}
                              onChange={(e) => {
                                setConfirmUnansweredSubmit(false);
                                setUserAnswers((prev) => ({ ...prev, [qid]: e.target.value }));
                              }}
                              data-testid={`take-q${idx}-input`}
                            />
                          )}

                          {itemGrade && (
                            <div
                              className={`${itemGrade.correct ? 'callout-verified' : 'callout-danger'} hk-view-enter`}
                              style={{ marginTop: 10, fontSize: 12.5 }}
                            >
                              <div>
                                <strong>判分说明：</strong>
                                <MathText inline text={itemGrade.feedback} />
                              </div>
                              {itemGrade.diagnostic_tip && (
                                <div style={{ marginTop: 4, color: 'var(--ink-secondary)' }} data-testid={`take-q${idx}-diag-tip`}>
                                  <strong>{itemGrade.correct ? '掌握点评：' : '错因与订正提示：'}</strong>
                                  <MathText inline text={itemGrade.diagnostic_tip} />
                                </div>
                              )}
                              {q.parts && q.parts.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                                  {q.parts.map((pt, pi) => (
                                    <div
                                      key={pi}
                                      style={{
                                        padding: '6px 9px',
                                        borderRadius: 6,
                                        background: 'var(--bg-elevated)',
                                        borderLeft: '2px solid var(--accent)',
                                      }}
                                    >
                                      <div style={{ fontWeight: 600 }}>
                                        （{pi + 1}）参考答案：<MathText inline text={pt.answer} />
                                      </div>
                                      {pt.explanation && (
                                        <div style={{ color: 'var(--ink-secondary)', marginTop: 2 }}>
                                          解析：<MathText inline text={pt.explanation} />
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                !itemGrade.correct && (
                                  <div style={{ marginTop: 4 }}>
                                    {q.answer && (
                                      <div>
                                        <strong>参考答案：</strong>
                                        <MathText inline text={q.answer} />
                                      </div>
                                    )}
                                    {(q.analysis || !q.answer) && (
                                      <div style={{ marginTop: 2 }}>
                                        <strong>参考解析：</strong>
                                        <MathText text={q.analysis || q.answer} />
                                      </div>
                                    )}
                                  </div>
                                )
                              )}
                              {!itemGrade.correct && (onOpenErrorBook || onAskTutorQuestion) && (
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                                  {onOpenErrorBook && (
                                    <button
                                      type="button"
                                      className="btn btn-surface btn-sm"
                                      onClick={onOpenErrorBook}
                                      data-testid={`take-q${idx}-open-errorbook`}
                                    >
                                      ✓ 已入错题本 · 查看 →
                                    </button>
                                  )}
                                  {onAskTutorQuestion && (
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => {
                                        const optsBlock = q.options?.length ? `\n选项：${q.options.join(' ｜ ')}` : '';
                                        const userText =
                                          typeof curVal === 'object' && curVal !== null
                                            ? Object.values(curVal).filter(Boolean).join('；')
                                            : String(curVal || '未填');
                                        onAskTutorQuestion(
                                          activeExam.subject || '高中数学',
                                          activeExam.grade_level || '高二年级',
                                          `请针对这道测验错题进行分步启发精讲（考点：${q.knowledge_point}）：\n${q.stem}${optsBlock}\n我的作答：${userText}`
                                        );
                                      }}
                                      data-testid={`take-q${idx}-ask-tutor`}
                                    >
                                      <IconSearchGlass size={12} /> 分步答疑精讲 →
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </article>
              )}

              {viewMode === 'teacher' && (() => {
                const gaokaoSections = groupQuestionsIntoGaokaoSections(activeExam.exam.questions);
                const spacedSubject =
                  activeExam.subject.length <= 4
                    ? activeExam.subject.split('').join('  ')
                    : activeExam.subject;
                return (
                  <article className="hk-gaokao-sheet" data-testid="exam-teacher-sheet">
                    <aside className="hk-gaokao-seal-spine" aria-hidden="true">
                      <span>命题与评分标准核验卷 · {activeExam.grade_level}</span>
                      <span>— — 密 — 封 — 线 · 参 考 答 案 与 采 分 点 细 则 — —</span>
                    </aside>

                    <div className="hk-gaokao-body">
                      <div className="hk-gaokao-juemi-row">
                        <span>绝密 ★ 启用前</span>
                        <span className="stamp-badge stamp-accent mono-num">
                          教师解析与评分细则卷 · {activeExam.exam.total_score} 分 / {activeExam.exam.duration_minutes} 分钟
                        </span>
                      </div>

                      <div style={{ textAlign: 'center', paddingBottom: 14, borderBottom: '2px solid var(--ink-primary)', marginBottom: 16 }}>
                        <div className="serif-heading" style={{ fontSize: 18, fontWeight: 600 }}>
                          {activeExam.exam.title}
                        </div>
                        <h1 style={{ margin: '4px 0 4px', fontSize: 25, fontWeight: 800, letterSpacing: '0.14em', color: 'var(--ink-primary)' }}>
                          {spacedSubject}（参考答案与评分标准）
                        </h1>
                      </div>

                      <div style={{ marginBottom: 18 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5, marginBottom: 8, color: 'var(--accent)' }}>
                          <IconExamPaper size={15} color="var(--accent)" /> 双向细目与核验矩阵
                        </div>
                        <div style={{ overflowX: 'auto' }}>
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>题号</th>
                                <th>题型</th>
                                <th>知识点</th>
                                <th>难度 / 分值</th>
                                <th>状态</th>
                              </tr>
                            </thead>
                            <tbody>
                              {activeExam.exam.questions.map((q, idx) => (
                                <tr key={q.id || idx}>
                                  <td className="mono-num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>第 {idx + 1} 题</td>
                                  <td>{q.type}</td>
                                  <td>{q.knowledge_point}</td>
                                  <td className="mono-num">{q.difficulty} · {q.score}分</td>
                                  <td>
                                    {q.verification?.status === 'verified' ? (
                                      <span className="stamp-badge stamp-verified"><IconShieldLock size={12} /> {cleanUserFacingText(q.verification.badge)}</span>
                                    ) : (
                                      <span className="stamp-badge stamp-warn"><IconAlertWarn size={12} /> {cleanUserFacingText(q.verification?.badge || '建议复核')}</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {gaokaoSections.map((sec) => (
                        <section key={sec.cnNum}>
                          {sec.volumeLabel && <div className="hk-gaokao-volume-bar">{sec.volumeLabel}</div>}
                          <div className="hk-gaokao-sec-head">{sec.heading}</div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            {sec.items.map(({ globalIdx: idx, q }) => {
                              const optCols = q.options?.length ? resolveGaokaoOptionCols(q.options) : 1;
                              return (
                                <div key={q.id || idx} style={{ paddingBottom: 14, borderBottom: '1px solid var(--border-hairline)' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                                      <span className="stamp-badge stamp-accent mono-num">第 {idx + 1} 题 · {q.type} · {q.score}分</span>
                                      <span className="stamp-badge stamp-neutral">{q.knowledge_point}</span>
                                    </div>
                                    <div className="no-print" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                      <CopyActionBtn
                                        compact
                                        label="复制本题"
                                        className="btn btn-surface btn-sm"
                                        getText={() =>
                                          [
                                            `${idx + 1}. [${q.type} · ${q.score}分 · ${q.knowledge_point}] ${q.stem}`,
                                            ...(q.options?.length ? [`选项：${q.options.join('  ')}`] : []),
                                            ...(q.parts?.length
                                              ? q.parts.map((pt, pi) => `(${pi + 1}) ${pt.prompt}（${pt.points}分）\n答案：${pt.answer}\n解析：${pt.explanation}`)
                                              : [`参考答案：${q.answer}`, `解析：${q.analysis}`]),
                                          ].join('\n')
                                        }
                                      />
                                      <button
                                        type="button"
                                        className="btn btn-surface btn-sm"
                                        onClick={() => setReplaceTargetIdx(replaceTargetIdx === idx ? null : idx)}
                                      >
                                        <IconRefreshSwap size={13} /> 换一题
                                      </button>
                                    </div>
                                  </div>

                                  {replaceTargetIdx === idx && (
                                    <div className="hk-stage-swap no-print" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid={`exam-replace-presets-${idx}`}>
                                        {EXAM_REPLACE_PRESETS.map((pr) => (
                                          <button
                                            key={pr}
                                            type="button"
                                            className={`preset-chip ${replaceInstruction === pr ? 'active' : ''}`}
                                            onClick={() => setReplaceInstruction(pr)}
                                          >
                                            {pr}
                                          </button>
                                        ))}
                                      </div>
                                      <div style={{ display: 'flex', gap: 6 }}>
                                        <div className="hk-input-clear-wrap" style={{ flex: 1 }}>
                                          <input
                                            className="input"
                                            autoFocus
                                            value={replaceInstruction}
                                            onChange={(e) => setReplaceInstruction(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.nativeEvent.isComposing) return;
                                              if (e.key === 'Escape') {
                                                e.stopPropagation();
                                                setReplaceTargetIdx(null);
                                              } else if (e.key === 'Enter' && replacingIdx !== idx && replaceInstruction.trim()) {
                                                e.preventDefault();
                                                void handleReplaceQuestion(idx);
                                              }
                                            }}
                                            placeholder="输入换题方向…"
                                          />
                                          {replaceInstruction && (
                                            <button
                                              type="button"
                                              className="hk-input-clear-btn"
                                              aria-label="清空换题要求"
                                              onClick={() => setReplaceInstruction('')}
                                            >
                                              ×
                                            </button>
                                          )}
                                        </div>
                                        <button
                                          type="button"
                                          className="btn btn-primary btn-sm"
                                          disabled={replacingIdx === idx || !replaceInstruction.trim()}
                                          onClick={() => handleReplaceQuestion(idx)}
                                        >
                                          {replacingIdx === idx ? '更换中…' : '确认换题'}
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          onClick={() => setReplaceTargetIdx(null)}
                                        >
                                          取消
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  <div style={{ fontSize: 14.5, fontWeight: 600, lineHeight: 1.7, marginBottom: 6 }}>
                                    <span className="mono-num" style={{ marginRight: 6 }}>{idx + 1}.</span>
                                    {sec.kind === 'free' && (
                                      <span style={{ fontWeight: 500, color: 'var(--ink-secondary)', marginRight: 4 }}>
                                        （本小题满分 {q.score} 分）
                                      </span>
                                    )}
                                    <MathText inline text={q.stem} />
                                  </div>

                                  {q.options && q.options.length > 0 && (
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: `repeat(${optCols}, minmax(0, 1fr))`,
                                        gap: '6px 16px',
                                        paddingLeft: 18,
                                        fontSize: 13.5,
                                        color: 'var(--ink-secondary)',
                                        marginBottom: 8,
                                      }}
                                    >
                                      {q.options.map((o, oi) => (
                                        <MathText key={oi} text={o} />
                                      ))}
                                    </div>
                                  )}

                                  <div className="hk-gaokao-sol-box">
                                    {q.parts && q.parts.length > 0 ? (
                                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {q.parts.map((pt, pi) => (
                                          <div key={pi}>
                                            <div style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                                              （{pi + 1}）<MathText inline text={pt.prompt} />
                                            </div>
                                            <div style={{ color: 'var(--success)', marginTop: 2 }}>
                                              <strong>【答案】</strong><MathText inline text={pt.answer} />
                                            </div>
                                            <div style={{ color: 'var(--ink-secondary)', marginTop: 2 }}>
                                              <strong>【解】</strong><MathText inline text={pt.explanation} />
                                            </div>
                                            <div className="hk-gaokao-defen">
                                              <span className="hk-gaokao-defen-dots" />
                                              <span className="mono-num">（{pt.points} 分）</span>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <>
                                        <div style={{ color: 'var(--success)', marginBottom: 4 }}>
                                          <strong style={{ color: 'var(--seal)' }}>【答案】</strong>
                                          <MathText inline text={q.answer} />
                                        </div>
                                        <div style={{ color: 'var(--ink-secondary)' }}>
                                          <strong style={{ color: 'var(--seal)' }}>【解】</strong>
                                          <MathText inline text={q.analysis} />
                                        </div>
                                        <div className="hk-gaokao-defen">
                                          <span className="hk-gaokao-defen-dots" />
                                          <span className="mono-num">（{q.score} 分） ◇</span>
                                        </div>
                                      </>
                                    )}
                                  </div>

                                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 6 }}>
                                    命题说明：<MathText inline text={q.intent} />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      ))}

                      <footer className="hk-gaokao-footer">
                        {activeExam.subject}参考答案与评分细则 &nbsp; 第 1 页（共 1 页）
                      </footer>
                    </div>
                  </article>
                );
              })()}

              {viewMode === 'edit' && (
                <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="exam-edit-panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingBottom: 8, borderBottom: '1px solid var(--border-hairline)' }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)' }}>
                      逐题精修与分值配比
                    </span>
                    <span className="stamp-badge stamp-accent mono-num tabular-nums" data-testid="exam-edit-total-score">
                      共 {activeExam.exam.questions.length} 题 · 总分 {activeExam.exam.total_score} 分
                    </span>
                  </div>
                  {activeExam.exam.questions.map((q, idx) => (
                    <div key={q.id || idx} style={{ paddingBottom: 14, borderBottom: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="stamp-badge stamp-accent mono-num">第 {idx + 1} 题 · {q.type}</span>
                          <span className="stamp-badge stamp-neutral">{q.knowledge_point}</span>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ink-secondary)' }}>
                            <span>分值</span>
                            <input
                              type="number"
                              className="input mono-num"
                              min={1}
                              max={50}
                              style={{ width: 58, height: 26, padding: '0 6px', fontSize: 12 }}
                              value={q.score}
                              onChange={(e) => updateQuestionScore(idx, Number(e.target.value))}
                              data-testid={`exam-edit-score-${idx}`}
                            />
                            <span>分</span>
                          </label>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 7px', fontSize: 11.5 }}
                            disabled={idx === 0}
                            title="上移此题"
                            aria-label={`上移第 ${idx + 1} 题`}
                            onClick={() => moveQuestionInEdit(idx, -1)}
                            data-testid={`exam-edit-up-${idx}`}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 7px', fontSize: 11.5 }}
                            disabled={idx >= activeExam.exam.questions.length - 1}
                            title="下移此题"
                            aria-label={`下移第 ${idx + 1} 题`}
                            onClick={() => moveQuestionInEdit(idx, 1)}
                            data-testid={`exam-edit-down-${idx}`}
                          >
                            ↓
                          </button>
                          {activeExam.exam.questions.length > 1 && (
                            confirmDeleteQIdx === idx ? (
                              <span className="hk-inline-confirm">
                                <button
                                  type="button"
                                  className="btn btn-danger-soft btn-sm"
                                  style={{ padding: '2px 8px', fontSize: 11.5 }}
                                  onClick={() => deleteQuestionInEdit(idx)}
                                  data-testid={`exam-edit-confirm-del-${idx}`}
                                >
                                  确认删除
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '2px 6px', fontSize: 11.5 }}
                                  onClick={() => setConfirmDeleteQIdx(null)}
                                >
                                  取消
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 8px', fontSize: 11.5, color: 'var(--seal)' }}
                                onClick={() => setConfirmDeleteQIdx(idx)}
                                data-testid={`exam-edit-del-${idx}`}
                              >
                                删除此题
                              </button>
                            )
                          )}
                        </div>
                      </div>
                      <div>
                        <label className="field-label">题干</label>
                        <textarea
                          ref={(el) => {
                            editStemRefs.current[q.id || String(idx)] = el;
                          }}
                          className="textarea"
                          rows={2}
                          value={q.stem}
                          onChange={(e) => updateQuestionField(idx, 'stem', e.target.value)}
                          data-testid={`exam-edit-stem-${idx}`}
                        />
                      </div>
                      {q.options && q.options.length > 0 && (
                        <div>
                          <label className="field-label">选择项（逐项编辑）</label>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 6 }}>
                            {q.options.map((opt, oi) => (
                              <input
                                key={oi}
                                className="input"
                                style={{ fontSize: 12.5 }}
                                value={opt}
                                onChange={(e) => updateQuestionOption(idx, oi, e.target.value)}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                      {q.parts && q.parts.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {q.parts.map((pt, pi) => (
                            <div key={pi} style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--bg-subtle)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <div>
                                <label className="field-label">第（{pi + 1}）问设问（{pt.points}分）</label>
                                <input className="input" value={pt.prompt} onChange={(e) => updatePartField(idx, pi, 'prompt', e.target.value)} />
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 8 }}>
                                <div>
                                  <label className="field-label">第（{pi + 1}）问答案</label>
                                  <textarea className="textarea" rows={2} style={{ fontSize: 12.5 }} value={pt.answer} onChange={(e) => updatePartField(idx, pi, 'answer', e.target.value)} />
                                </div>
                                <div>
                                  <label className="field-label">第（{pi + 1}）问解析</label>
                                  <textarea className="textarea" rows={2} style={{ fontSize: 12.5 }} value={pt.explanation} onChange={(e) => updatePartField(idx, pi, 'explanation', e.target.value)} />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 10 }}>
                          <div>
                            <label className="field-label">参考答案</label>
                            <textarea className="textarea" rows={3} style={{ fontSize: 12.5 }} value={q.answer} onChange={(e) => updateQuestionField(idx, 'answer', e.target.value)} />
                          </div>
                          <div>
                            <label className="field-label">分步解析</label>
                            <textarea className="textarea" rows={3} style={{ fontSize: 12.5 }} value={q.analysis} onChange={(e) => updateQuestionField(idx, 'analysis', e.target.value)} />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      onClick={() => addQuestionInEdit('choice')}
                      data-testid="btn-exam-add-choice"
                    >
                      + 新增单选题
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      onClick={() => addQuestionInEdit('essay')}
                      data-testid="btn-exam-add-essay"
                    >
                      + 新增解答题
                    </button>
                  </div>
                </div>
              )}
              </div>
            </>
          )}
        </div>
      </div>
      </div>
    </>
  );
};
