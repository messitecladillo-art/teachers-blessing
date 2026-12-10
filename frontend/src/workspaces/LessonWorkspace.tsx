import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DOMAIN_QUICK_PRESETS } from '../data/disciplineTaxonomy';
import { apiJson, handleSafeDownload, isStaticDemoMode, postSseStream, resolveApiUrl, triggerArtifactDownload, uploadSourceFile } from '../services/api';
import { buildLessonPdfBlob, triggerPdfBlobDownload } from '../utils/pdfExporter';
import { ArtifactItem, LessonContent, LessonRecord, TeacherPreferences, TeachingTransferPayload } from '../types';
import { isAbortError, mapPrefLessonType, resolveSubjectDomainBranch, scrollStageToTop, useAutoDismiss } from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';
import { neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';
import { AgentStreamTrace } from '../components/AgentStreamTrace';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { DisciplineCascadePicker } from '../components/DisciplineCascadePicker';
import { MathText } from '../components/MathText';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import {
  IconDownloadBox,
  IconEditPen,
  IconExamPaper,
  IconLessonDoc,
  IconPaperView,
  IconSaveDisc,
  IconSearchGlass,
  IconSlideDeck,
  IconSpeakerPlay,
  IconStopSquare,
  IconUploadCloud,
  IconVerifyCheck,
  IconWandRefine,
} from '../components/EduIcons';

interface LessonWorkspaceProps {
  transferPayload: TeachingTransferPayload | null;
  onConsumeTransfer: () => void;
  externalLessonId?: string | null;
  onConsumeExternalLesson?: () => void;
  onArtifactsChanged: () => void;
  onGeneratePptFromLesson: (
    title: string,
    subject: string,
    grade: string,
    material: string,
    domain?: string,
    branch?: string
  ) => void;
  onVerifyExerciseInTutor?: (subject: string, grade: string, question: string) => void;
  onCreateQuizFromExercises?: (
    topics: string[],
    subject?: string,
    gradeLevel?: string
  ) => void | Promise<void>;
}

function formatLessonForPpt(draft: LessonContent, domainId: string, branch: string): string {
  const lines: string[] = [
    `# ${draft.title}`,
    `- 学科与学段：${draft.subject} · ${draft.grade_level}`,
    `- 学科领域与分支：${domainId} · ${branch}`,
    `- 课型与时长：${draft.lesson_type}（${draft.duration}）`,
    '',
    '## 一、教学目标',
    ...(draft.objectives || []).map((o, idx) => `${idx + 1}. ${o}`),
    '',
    '## 二、学情与教学重难点',
    `- 学情分析：${draft.learner_analysis || ''}`,
    `- 教学重点：${draft.key_points || ''}`,
    `- 教学难点：${draft.difficult_points || ''}`,
    '',
    '## 三、结构化教学过程',
    ...(draft.teaching_steps || []).map(
      (st, idx) =>
        `${idx + 1}. 【${st.phase}｜${st.duration}】教师：${st.teacher_activity}；学生：${st.student_activity}；意图：${st.design_intent}`
    ),
    '',
    '## 四、结构化板书设计',
    draft.blackboard_design || '',
  ];
  if (draft.exercises?.length) {
    lines.push(
      '',
      '## 五、分层随堂练习',
      ...draft.exercises.map((ex, idx) => `${idx + 1}. [${ex.tier}] ${ex.question}（解析：${ex.solution}）`)
    );
  }
  return lines.join('\n');
}

const LESSON_PRESETS = [
  { label: '导数的几何意义 (15min微格)', domainId: 'math', branch: '初等与高中数学', subject: '高中数学', grade: '高二年级', topic: '导数的几何意义与切线方程', ltype: '师范生微格试讲 (15分钟)' },
  { label: '数智交叉·凸函数与梯度下降', domainId: 'cs_ai', branch: '机器学习与优化基础', subject: '人工智能数学基础', grade: '大学本科/研究生', topic: '凸损失函数地形、梯度下降与非凸鞍点辨析', ltype: '数智交叉专题课 (45分钟)' },
  { label: '随机过程·马尔可夫链与布朗运动', domainId: 'math', branch: '概率论与数理统计', subject: '应用概率与随机过程', grade: '大学本科/研究生', topic: '条件期望信息流、马尔可夫转移与布朗运动直观', ltype: '45分钟新授课' },
  { label: '牛顿第二定律探究实验', domainId: 'physics', branch: '经典力学与运动学', subject: '高中物理', grade: '高一年级', topic: '探究加速度与力、质量的关系', ltype: '实验探究课' },
];

export const LessonWorkspace: React.FC<LessonWorkspaceProps> = ({
  transferPayload,
  onConsumeTransfer,
  externalLessonId,
  onConsumeExternalLesson,
  onArtifactsChanged,
  onGeneratePptFromLesson,
  onVerifyExerciseInTutor,
  onCreateQuizFromExercises,
}) => {
  const [lessons, setLessons] = useState<LessonRecord[]>([]);
  const [activeLesson, setActiveLesson] = useState<LessonRecord | null>(null);
  const [draft, setDraft] = useState<LessonContent | null>(null);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [viewMode, setViewMode] = useState<'paper' | 'edit'>('paper');

  const [domainId, setDomainId] = useState('math');
  const [branch, setBranch] = useState('初等与高中数学');
  const [subject, setSubject] = useState('高中数学');
  const [gradeLevel, setGradeLevel] = useState('高二年级');
  const [topic, setTopic] = useState('导数的几何意义与切线方程');
  const [lessonType, setLessonType] = useState('师范生微格试讲 (15分钟)');
  const [sourceContext, setSourceContext] = useState('');
  const [fromTutorCtx, setFromTutorCtx] = useState('');
  const [uploadedFilename, setUploadedFilename] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [stageMsg, setStageMsg] = useState('');
  const [thinkingText, setThinkingText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [stopNote, setStopNote] = useState('');
  const streamAbortRef = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const [rewritingKey, setRewritingKey] = useState<string | null>(null);
  const [rewriteTarget, setRewriteTarget] = useState<{ key: string; instruction: string } | null>(null);
  const [latestArtifact, setLatestArtifact] = useState<ArtifactItem | null>(null);
  const [saveToast, setSaveToast] = useState('');
  const [pendingSwitchLesson, setPendingSwitchLesson] = useState<LessonRecord | null>(null);
  const [archiveQuery, setArchiveQuery] = useState('');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hasSelectedLessonRef = useRef(false);
  const userTouchedFormRef = useRef(Boolean(transferPayload));
  useAutoDismiss(saveToast, () => setSaveToast(''), 4000);
  useAutoDismiss(stopNote, () => setStopNote(''), 3600);

  useEffect(() => {
    const applyPrefs = (prefs?: Partial<TeacherPreferences>) => {
      if (!prefs || userTouchedFormRef.current) return;
      if (prefs.preferred_grade) setGradeLevel(prefs.preferred_grade);
      if (prefs.preferred_lesson_type) setLessonType(mapPrefLessonType(prefs.preferred_lesson_type));
      if (prefs.preferred_subject) {
        setSubject(prefs.preferred_subject);
        const hit = resolveSubjectDomainBranch(prefs.preferred_subject);
        if (hit) {
          setDomainId(hit.domainId);
          setBranch(hit.branch);
          const pr = DOMAIN_QUICK_PRESETS.find((x) => x.domainId === hit.domainId);
          if (pr) setTopic(pr.topicTitle);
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

  const isDirty = useMemo(() => {
    if (!activeLesson || !draft) return false;
    return JSON.stringify(draft) !== JSON.stringify(activeLesson.content);
  }, [activeLesson, draft]);

  const loadLessons = async () => {
    try {
      const res = await apiJson<{ lessons: LessonRecord[] }>('/api/lesson/list');
      setLessons(res.lessons);
      if (!activeLesson && !externalLessonId && !hasSelectedLessonRef.current && res.lessons.length > 0) {
        setActiveLesson(res.lessons[0]);
        setDraft(res.lessons[0].content);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载教案列表失败');
    } finally {
      setLoadingLessons(false);
    }
  };

  useEffect(() => {
    void loadLessons();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!externalLessonId) return;
    hasSelectedLessonRef.current = true;
    apiJson<{ lessons: LessonRecord[] }>('/api/lesson/list')
      .then((res) => {
        setLessons(res.lessons);
        const found = res.lessons.find((l) => l.id === externalLessonId);
        if (found) {
          const prevCtrl = streamAbortRef.current;
          streamAbortRef.current = null;
          prevCtrl?.abort();
          setIsStreaming(false);
          setStopNote('');
          hasSelectedLessonRef.current = true;
          setActiveLesson(found);
          setDraft(found.content);
          setLatestArtifact(null);
          setPendingSwitchLesson(null);
          setSaveToast('');
          setErrorMsg('');
          setRewriteTarget(null);
          setViewMode('paper');
          setMobilePane('stage');
        }
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : '加载指定教案失败');
      })
      .finally(() => onConsumeExternalLesson?.());
  }, [externalLessonId, onConsumeExternalLesson]);

  useEffect(() => {
    if (transferPayload && transferPayload.target_tab === 'lesson') {
      userTouchedFormRef.current = true;
      setTopic(transferPayload.title);
      setSubject(transferPayload.subject);
      setGradeLevel(transferPayload.grade_level);
      if (transferPayload.domain) setDomainId(transferPayload.domain);
      if (transferPayload.branch) setBranch(transferPayload.branch);
      if (transferPayload.lesson_type) setLessonType(transferPayload.lesson_type);
      setFromTutorCtx(transferPayload.context_summary);
      setErrorMsg('');
      setSaveToast('');
      setMobilePane('input');
      onConsumeTransfer();
    }
  }, [transferPayload, onConsumeTransfer]);

  const [mobilePane, setMobilePane] = useState<'stage' | 'input'>('stage');
  const [draggingDoc, setDraggingDoc] = useState(false);
  const [speakingBb, setSpeakingBb] = useState(false);
  const [creatingLessonQuiz, setCreatingLessonQuiz] = useState(false);
  const [checkedChecklistMap, setCheckedChecklistMap] = useState<Record<number, boolean>>({});
  const [confirmDeleteStepIdx, setConfirmDeleteStepIdx] = useState<number | null>(null);
  const [confirmDeleteExIdx, setConfirmDeleteExIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!activeLesson?.id) {
      setCheckedChecklistMap({});
      return;
    }
    try {
      const raw = window.localStorage.getItem(`eduforge_lesson_chk_v1_${activeLesson.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setCheckedChecklistMap(parsed as Record<number, boolean>);
          return;
        }
      }
    } catch {
      /* ignore */
    }
    setCheckedChecklistMap({});
  }, [activeLesson?.id]);

  const toggleChecklistItem = (idx: number) => {
    setCheckedChecklistMap((prev) => {
      const next = { ...prev, [idx]: !prev[idx] };
      if (activeLesson?.id) {
        try {
          window.localStorage.setItem(`eduforge_lesson_chk_v1_${activeLesson.id}`, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  const resetChecklistItems = () => {
    setCheckedChecklistMap({});
    if (activeLesson?.id) {
      try {
        window.localStorage.removeItem(`eduforge_lesson_chk_v1_${activeLesson.id}`);
      } catch {
        /* ignore */
      }
    }
  };

  useAutoDismiss(confirmDeleteStepIdx !== null, () => setConfirmDeleteStepIdx(null), 4000);
  useAutoDismiss(confirmDeleteExIdx !== null, () => setConfirmDeleteExIdx(null), 4000);

  const speechState = useNeuralSpeech();
  const isBbSpeaking = speechState.status !== 'idle' && speechState.activeKey === 'lesson:blackboard';

  useEffect(() => {
    return () => {
      neuralSpeech.stopIfKeyPrefix('lesson:');
    };
  }, []);

  useEffect(() => {
    neuralSpeech.stopIfKeyPrefix('lesson:');
    setSpeakingBb(false);
  }, [activeLesson?.id, viewMode]);

  const ingestLessonFile = async (file: File) => {
    setErrorMsg('');
    setUploadingDoc(true);
    try {
      const res = await uploadSourceFile(file);
      setUploadedFilename(res.filename);
      setSourceContext(res.markdown_full);
      setSaveToast(`✓ 已解析参考资料《${res.filename}》（${res.char_count} 字符）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文档上传失败');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await ingestLessonFile(file);
  };

  const handleGenerate = async () => {
    if (!topic.trim() || isStreaming) return;
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setMobilePane('stage');
    setIsStreaming(true);
    setStageMsg('正在生成教案…');
    setThinkingText('');
    setErrorMsg('');
    setStopNote('');
    setSaveToast('');

    try {
      await postSseStream<{ lesson: LessonRecord; artifact: ArtifactItem }>(
        '/api/lesson/generate',
        {
          subject,
          grade_level: gradeLevel,
          domain: domainId,
          branch,
          topic,
          lesson_type: lessonType,
          source_context: sourceContext,
          from_tutor_context: fromTutorCtx,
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
            hasSelectedLessonRef.current = true;
            setActiveLesson(data.lesson);
            setDraft(data.lesson.content);
            setLatestArtifact(data.artifact);
            setPendingSwitchLesson(null);
            setLessons((prev) => [data.lesson, ...prev]);
            setViewMode('paper');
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
          setStopNote('已停止本次教案生成，原有内容与左侧设定保持不变。');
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

  const handleSaveEdits = async (): Promise<ArtifactItem | boolean> => {
    if (!activeLesson || !draft) return false;
    setSaving(true);
    setSaveToast('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ edit_count: number; edited_char_delta: number; artifact: ArtifactItem }>(
        `/api/lesson/${activeLesson.id}`,
        { method: 'PUT', body: JSON.stringify({ content: draft }) }
      );
      const updatedLesson = {
        ...activeLesson,
        title: draft.title,
        content: draft,
        edit_count: res.edit_count,
        edited_char_delta: res.edited_char_delta,
      };
      setActiveLesson(updatedLesson);
      setLessons((prev) => prev.map((l) => (l.id === updatedLesson.id ? updatedLesson : l)));
      setLatestArtifact(res.artifact);
      setSaveToast(`修改已保存（累计修订 ${res.edit_count} 次，变更 ${res.edited_char_delta} 字）。`);
      onArtifactsChanged();
      return res.artifact || true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存教案修改失败');
      return false;
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || (viewMode === 'edit' && e.key === 'Enter'))) {
        if (activeLesson && draft && isDirty && !saving) {
          e.preventDefault();
          void handleSaveEdits();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLesson, draft, isDirty, saving, viewMode]);

  const handleRewriteSection = async (sectionKey: string, instruction: string) => {
    if (!activeLesson || !instruction.trim()) return;
    if (isDirty) {
      const saved = await handleSaveEdits();
      if (!saved) return;
    }
    setRewritingKey(sectionKey);
    setErrorMsg('');
    try {
      const res = await apiJson<{ content: LessonContent; artifact: ArtifactItem; edit_count: number }>(
        `/api/lesson/${activeLesson.id}/rewrite-section`,
        { method: 'POST', body: JSON.stringify({ section_key: sectionKey, instruction }) }
      );
      setDraft(res.content);
      setLatestArtifact(res.artifact);
      const updatedLesson = { ...activeLesson, title: res.content.title, content: res.content, edit_count: res.edit_count };
      setActiveLesson(updatedLesson);
      setLessons((prev) => prev.map((l) => (l.id === updatedLesson.id ? updatedLesson : l)));
      setRewriteTarget(null);
      setSaveToast('局部内容已更新，教案文件已同步保存。');
      onArtifactsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '局部内容重写失败');
    } finally {
      setRewritingKey(null);
    }
  };

  useEffect(() => {
    scrollStageToTop(stageRef.current);
  }, [activeLesson?.id, viewMode]);

  const applySwitchLesson = (target: LessonRecord) => {
    const prevCtrl = streamAbortRef.current;
    streamAbortRef.current = null;
    prevCtrl?.abort();
    setIsStreaming(false);
    setStopNote('');
    hasSelectedLessonRef.current = true;
    setActiveLesson(target);
    setDraft(target.content);
    setLatestArtifact(null);
    setSaveToast('');
    setErrorMsg('');
    setRewriteTarget(null);
    setPendingSwitchLesson(null);
    setConfirmDeleteStepIdx(null);
    setConfirmDeleteExIdx(null);
    setMobilePane('stage');
  };

  const exportDownloadUrl = latestArtifact?.download_url || (activeLesson?.artifact_id ? `/api/artifacts/${activeLesson.artifact_id}/download` : '');

  const rawBb = String(draft?.blackboard_design || '');
  const [bbMain, bbSub] = (() => {
    const marker = '【副板书】';
    const idx = rawBb.indexOf(marker);
    if (idx === -1) {
      return [rawBb.replace(/^【主板书】\r?\n?/, ''), String(draft?.difficult_points || '')];
    }
    const left = rawBb.slice(0, idx).replace(/^【主板书】\r?\n?/, '').replace(/\r?\n$/, '');
    const right = rawBb.slice(idx + marker.length).replace(/^\r?\n/, '');
    return [left, right];
  })();

  return (
    <>
      <div className="mobile-tutor-toggle no-print" data-testid="lesson-mobile-pane-toggle">
        <div
          className="hk-segmented"
          role="tablist"
          aria-label="教案正文与设定切换"
          style={{ width: '100%', '--seg-count': 2, '--seg-index': mobilePane === 'stage' ? 0 : 1 } as React.CSSProperties}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = mobilePane === 'stage' ? 'input' : 'stage';
            setMobilePane(next);
            const container = e.currentTarget;
            window.requestAnimationFrame(() => {
              container.querySelector<HTMLButtonElement>(`[data-lesson-pane="${next}"]`)?.focus();
            });
          }}
        >
          <button
            type="button"
            role="tab"
            data-lesson-pane="stage"
            aria-selected={mobilePane === 'stage'}
            tabIndex={mobilePane === 'stage' ? 0 : -1}
            className={`hk-segmented-btn ${mobilePane === 'stage' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('stage')}
          >
            教案正文与精修{isDirty ? ' ●' : ''}
          </button>
          <button
            type="button"
            role="tab"
            data-lesson-pane="input"
            aria-selected={mobilePane === 'input'}
            tabIndex={mobilePane === 'input' ? 0 : -1}
            className={`hk-segmented-btn tabular-nums ${mobilePane === 'input' ? 'active' : ''}`}
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => setMobilePane('input')}
          >
            {`设定与归档 (${lessons.length})`}
          </button>
        </div>
      </div>

      <div className="desk-split">
      {/* Left Intent Column */}
      <div className={`pane-intent ${mobilePane === 'input' ? '' : 'mobile-hidden-pane'}`}>
        <div className="pane-intent-scroll">
          <div>
            <h2 className="serif-heading" style={{ margin: '0 0 10px', fontSize: 16.5 }}>教案设计与素材源</h2>
            <div className="preset-strip">
              {LESSON_PRESETS.map((p) => (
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
                    setTopic(p.topic);
                    setLessonType(p.ltype);
                  }}
                >
                  {p.label}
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
              onChange={(next) => {
                userTouchedFormRef.current = true;
                setDomainId(next.domainId);
                setBranch(next.branch);
                setSubject(next.subject);
                setGradeLevel(next.gradeLevel);
                const isStillPreset =
                  !topic.trim() ||
                  LESSON_PRESETS.some((p) => p.topic === topic) ||
                  DOMAIN_QUICK_PRESETS.some((x) => x.topicTitle === topic);
                const pr = DOMAIN_QUICK_PRESETS.find((x) => x.domainId === next.domainId);
                if (pr && isStillPreset) setTopic(pr.topicTitle);
                if (next.domainId === 'interdisciplinary') {
                  setLessonType('跨学科项目式学习 (45分钟)');
                } else if (next.domainId === 'cs_ai') {
                  setLessonType('数智交叉专题课 (45分钟)');
                }
              }}
            />
          </div>

          <div>
            <label className="field-label">课题名称</label>
            <input
              className="input"
              value={topic}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setTopic(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              data-testid="lesson-topic-input"
            />
          </div>

          <div>
            <label className="field-label">课型设定</label>
            <select
              className="select"
              value={lessonType}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setLessonType(e.target.value);
              }}
            >
              <option value="师范生微格试讲 (15分钟)">师范生微格试讲 (15分钟)</option>
              <option value="数智交叉专题课 (45分钟)">数智交叉专题课（数学 × 智能科学）</option>
              <option value="跨学科项目式学习 (45分钟)">跨学科项目式学习 (45分钟)</option>
              <option value="新课标大单元教学设计">新课标大单元教学设计</option>
              <option value="45分钟新授课">45分钟新授课</option>
              <option value="专题复习与讲评课">专题复习与讲评课</option>
              <option value="实验探究课">实验探究课</option>
              {![
                '师范生微格试讲 (15分钟)',
                '数智交叉专题课 (45分钟)',
                '跨学科项目式学习 (45分钟)',
                '新课标大单元教学设计',
                '45分钟新授课',
                '专题复习与讲评课',
                '实验探究课',
              ].includes(lessonType) && <option value={lessonType}>{lessonType}</option>}
            </select>
          </div>

          {fromTutorCtx && (
            <div className="callout-pedagogy" style={{ fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong>已带入刚才的答疑题目与要点：</strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0 6px', fontSize: 11 }}
                  onClick={() => setFromTutorCtx('')}
                >
                  × 移除
                </button>
              </div>
              <div style={{ marginTop: 3, maxHeight: 60, overflow: 'hidden', color: 'var(--ink-secondary)' }}>
                {fromTutorCtx.slice(0, 120)}…
              </div>
            </div>
          )}

          <div
            onDragOver={(e) => {
              if (!e.dataTransfer?.types?.includes('Files')) return;
              e.preventDefault();
              if (!draggingDoc) setDraggingDoc(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDraggingDoc(false);
              }
            }}
            onDrop={(e) => {
              if (!e.dataTransfer?.files?.length) return;
              e.preventDefault();
              setDraggingDoc(false);
              const f = e.dataTransfer.files[0];
              if (f && !uploadingDoc) void ingestLessonFile(f);
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
              <label className="field-label" style={{ margin: 0 }}>参考资料（点击上传或直接拖入文件）</label>
              {uploadedFilename && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0 6px', fontSize: 11 }}
                  onClick={() => {
                    setUploadedFilename('');
                    setSourceContext('');
                  }}
                >
                  × 移除
                </button>
              )}
            </div>
            <label
              className="btn btn-surface btn-sm"
              style={{
                width: '100%',
                cursor: 'pointer',
                ...(draggingDoc
                  ? { borderColor: 'var(--accent)', borderStyle: 'dashed', background: 'var(--accent-soft)' }
                  : null),
              }}
              data-testid="lesson-upload-dropzone"
            >
              <IconUploadCloud size={14} />
              {uploadingDoc
                ? '正在解析资料…'
                : draggingDoc
                ? '松开鼠标即可导入参考资料…'
                : uploadedFilename
                ? `已导入：${uploadedFilename}`
                : '上传或拖入参考资料'}
              <input
                type="file"
                hidden
                disabled={uploadingDoc}
                accept=".pdf,.docx,.pptx,.tex,.latex,.html,.zip,.md,.txt"
                onClick={(e) => {
                  (e.currentTarget as HTMLInputElement).value = '';
                }}
                onChange={handleFileUpload}
              />
            </label>
          </div>

          <div className="pane-section-div">
            <div className="tabular-nums" style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8, color: 'var(--ink-muted)' }}>
              已归档教案 ({lessons.length})
            </div>
            {pendingSwitchLesson && (
              <div className="callout-warn hk-stage-swap" style={{ marginBottom: 8, fontSize: 12, padding: '8px 10px' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>当前教案有未保存修改，如何处理？</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={saving}
                    onClick={async () => {
                      const target = pendingSwitchLesson;
                      const ok = await handleSaveEdits();
                      if (ok && target) applySwitchLesson(target);
                    }}
                  >
                    保存并切换
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => applySwitchLesson(pendingSwitchLesson)}
                  >
                    放弃修改
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPendingSwitchLesson(null)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            {lessons.length >= 5 && (
              <div className="hk-input-clear-wrap" style={{ marginBottom: 6 }}>
                <input
                  className="input"
                  style={{ height: 30, fontSize: 12, paddingLeft: 10, paddingRight: 26, borderRadius: 8 }}
                  placeholder="筛选历史教案…"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && archiveQuery && !e.nativeEvent.isComposing) {
                      e.stopPropagation();
                      setArchiveQuery('');
                    }
                  }}
                  data-testid="lesson-archive-filter"
                />
                {archiveQuery && (
                  <button
                    type="button"
                    className="hk-input-clear-btn"
                    aria-label="清空教案筛选"
                    onClick={() => setArchiveQuery('')}
                  >
                    ×
                  </button>
                )}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 190, overflowY: 'auto' }}>
              {(() => {
                const filteredLessons = lessons.filter(
                  (l) => !archiveQuery.trim() || `${l.title} ${l.subject}`.toLowerCase().includes(archiveQuery.trim().toLowerCase())
                );
                if (archiveQuery.trim() && filteredLessons.length === 0) {
                  return (
                    <div style={{ padding: '8px 4px', fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
                      未匹配到相关归档记录
                    </div>
                  );
                }
                return filteredLessons.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`spine-item ${activeLesson?.id === l.id ? 'active' : ''}`}
                  style={{ padding: '7px 10px' }}
                  onClick={() => {
                    if (activeLesson?.id === l.id) return;
                    if (isDirty) {
                      setPendingSwitchLesson(l);
                      return;
                    }
                    applySwitchLesson(l);
                  }}
                >
                  <span className="spine-item-text" style={{ fontSize: 12.5 }}>{l.title}</span>
                  <span className="spine-count">{l.edit_count} 改</span>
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
              data-testid="btn-stop-lesson"
            >
              <IconStopSquare size={12} /> 停止生成
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '9px 14px' }}
              onClick={handleGenerate}
              disabled={!topic.trim()}
              data-testid="btn-generate-lesson"
            >
              <IconLessonDoc size={15} />
              生成教案
            </button>
          )}
        </div>
      </div>

      {/* Right Stage: Authentic A4 Paper Folio View <-> Section Edit Mode */}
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

          {!draft && loadingLessons && (
            <article className="paper-folio-sheet" style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 380 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>正在调取教案活页档案…</div>
              <div style={{ height: 28, width: '62%', background: 'var(--bg-subtle)', borderRadius: 4 }} />
              <div style={{ height: 14, width: '40%', background: 'var(--bg-subtle)', borderRadius: 4 }} />
              <div style={{ height: 120, width: '100%', background: 'var(--bg-subtle)', borderRadius: 4, marginTop: 8 }} />
            </article>
          )}

          {!draft && !loadingLessons && !isStreaming && (
            <div className="paper-folio hk-stage-swap" style={{ textAlign: 'center', padding: '56px 24px' }} data-testid="lesson-empty-state">
              <div className="serif-heading" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 8 }}>
                当前暂无教案文稿
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', maxWidth: 440, margin: '0 auto 18px', lineHeight: 1.65 }}>
                在左侧填写课题名称、学科与课型，即可生成含教学目标、逐环节师生互动、板书布局与分层作业的标准教案。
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
                开始新建教案
              </button>
            </div>
          )}

          {draft && activeLesson && (
            <>
              <div className="folio-strip" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <LiquidSegmentedTabs<'paper' | 'edit'>
                  ariaLabel="教案视图模式"
                  size="md"
                  value={viewMode}
                  onChange={setViewMode}
                  options={[
                    { value: 'paper', label: '教案预览', icon: <IconPaperView size={13} />, testId: 'lesson-view-paper' },
                    { value: 'edit', label: '编辑内容', icon: <IconEditPen size={13} />, testId: 'lesson-view-edit' },
                  ]}
                />

                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                  {isDirty && <span className="hk-dirty-pill">● 未保存修改</span>}
                  {isDirty && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm hk-stage-swap"
                      disabled={saving}
                      onClick={() => {
                        if (activeLesson) {
                          setDraft(JSON.parse(JSON.stringify(activeLesson.content)) as LessonContent);
                        }
                      }}
                      data-testid="btn-revert-lesson"
                    >
                      还原
                    </button>
                  )}
                  {(viewMode === 'edit' || isDirty) && (
                    <button
                      type="button"
                      className={`btn btn-sm ${isDirty ? 'btn-primary' : 'btn-surface'}`}
                      onClick={() => void handleSaveEdits()}
                      disabled={saving}
                      title="快捷键 Ctrl+S"
                      data-testid="btn-save-lesson"
                    >
                      <IconSaveDisc size={13} /> {saving ? '保存中…' : '保存修改'}
                    </button>
                  )}
                  <CopyActionBtn
                    label="复制全文"
                    className="btn btn-surface btn-sm"
                    getText={() => formatLessonForPpt(draft, domainId, branch)}
                  />
                  {activeLesson && (
                    <a
                      href={resolveApiUrl(`${exportDownloadUrl || `/api/artifacts/${activeLesson.artifact_id}/download`}?format=pdf`)}
                      download
                      onClick={async (e) => {
                        const fname = `${activeLesson?.title || '教学设计'}.pdf`;
                        if (saving) {
                          e.preventDefault();
                          return;
                        }
                        if (isStaticDemoMode() || !exportDownloadUrl) {
                          e.preventDefault();
                          triggerPdfBlobDownload(buildLessonPdfBlob(activeLesson), fname);
                          setSaveToast('已导出标准排版教学设计 PDF。');
                          return;
                        }
                        const pdfUrl = `${exportDownloadUrl}${exportDownloadUrl.includes('?') ? '&' : '?'}format=pdf`;
                        if (isDirty) {
                          e.preventDefault();
                          const saved = await handleSaveEdits();
                          if (!saved) return;
                          const baseNext =
                            typeof saved === 'object' && saved.download_url
                              ? saved.download_url
                              : exportDownloadUrl;
                          const nextPdfUrl = `${baseNext}${baseNext.includes('?') ? '&' : '?'}format=pdf`;
                          await triggerArtifactDownload(nextPdfUrl, fname);
                          return;
                        }
                        handleSafeDownload(e, pdfUrl, fname);
                      }}
                      className="btn btn-primary btn-sm"
                      style={{ textDecoration: 'none' }}
                      data-testid="btn-download-lesson-pdf"
                    >
                      <IconDownloadBox size={13} /> 导出教案 PDF
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    disabled={saving}
                    onClick={async () => {
                      if (isDirty) {
                        if (saving) return;
                        const saved = await handleSaveEdits();
                        if (!saved) return;
                      }
                      onGeneratePptFromLesson(
                        draft.title,
                        draft.subject,
                        draft.grade_level,
                        formatLessonForPpt(draft, domainId, branch),
                        domainId,
                        branch
                      );
                    }}
                    data-testid="btn-lesson-to-ppt"
                  >
                    <IconSlideDeck size={13} color="var(--accent)" /> 转为课件
                  </button>
                </div>
              </div>

              {saveToast && (
                <div className="callout-verified hk-stage-swap" style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <IconVerifyCheck size={15} color="var(--success)" /> {saveToast}
                </div>
              )}

              <div
                key={`${activeLesson.id}-${viewMode}`}
                className="hk-stage-swap"
                style={{
                  opacity: isStreaming ? 0.62 : 1,
                  transition: 'opacity 180ms var(--ease-out-expo)',
                }}
              >
              {viewMode === 'paper' ? (
                <article className="paper-folio-sheet" data-testid="lesson-paper-sheet">
                  {/* Formal Paper Header (auto-adopts Math-for-AI crimson rule chapter aesthetic for AI/Math interdisciplinary topics) */}
                  {(() => {
                    const isMathForAiStyle =
                      domainId === 'cs_ai' ||
                      /数智交叉|人工智能|机器学习|信息论|凸函数|梯度|矩阵分解|随机过程/.test(
                        `${draft.subject} ${draft.lesson_type} ${draft.title}`
                      );
                    return isMathForAiStyle ? (
                      <div style={{ paddingBottom: 16, marginBottom: 22 }}>
                        <div style={{ textAlign: 'right', fontSize: 11.5, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--ink-muted)', marginBottom: 6 }}>
                          数智交叉专题讲义 · {draft.subject}
                        </div>
                        <div style={{ height: 2.5, background: '#B3002D', borderRadius: 2, marginBottom: 14 }} />
                        <h1 className="serif-heading" style={{ margin: '0 0 10px', fontSize: 25, fontWeight: 700, textAlign: 'right' }}>
                          <MathText inline text={draft.title} />
                        </h1>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                          <span>学段：{draft.grade_level}</span>
                          <span>课型：{draft.lesson_type}</span>
                          <span>时长：{draft.duration}</span>
                          <span className="stamp-badge stamp-neutral mono-num">修订 {activeLesson.edit_count} 次</span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', paddingBottom: 16, borderBottom: '2px solid var(--ink-primary)', marginBottom: 20 }}>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 6, letterSpacing: '0.06em' }}>
                          教学设计方案
                        </div>
                        <h1 className="serif-heading" style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 600 }}>
                          <MathText inline text={draft.title} />
                        </h1>
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                          <span>学科：{draft.subject}</span>
                          <span>学段：{draft.grade_level}</span>
                          <span>课型：{draft.lesson_type}</span>
                          <span>时长：{draft.duration}</span>
                          <span className="stamp-badge stamp-neutral mono-num">修订 {activeLesson.edit_count} 次</span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Section 1 */}
                  <section style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <h3 className="serif-heading" style={{ margin: 0, fontSize: 15.5, color: 'var(--accent)' }}>一、教学目标与核心素养</h3>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setRewriteTarget({ key: 'objectives', instruction: '紧扣新课标核心素养表述，进一步突出学生探究主体性' })}
                      >
                        <IconWandRefine size={13} /> 重写本节
                      </button>
                    </div>
                    {rewriteTarget?.key === 'objectives' && (
                      <div className="hk-stage-swap" style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                        <input
                          className="input"
                          autoFocus
                          value={rewriteTarget.instruction}
                          onChange={(e) => setRewriteTarget({ ...rewriteTarget, instruction: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setRewriteTarget(null);
                            } else if (e.key === 'Enter' && rewritingKey !== 'objectives') {
                              e.preventDefault();
                              void handleRewriteSection('objectives', rewriteTarget.instruction);
                            }
                          }}
                        />
                        <button type="button" className="btn btn-primary btn-sm" disabled={rewritingKey === 'objectives'} onClick={() => handleRewriteSection('objectives', rewriteTarget.instruction)}>
                          {rewritingKey === 'objectives' ? '精修中…' : '确认'}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRewriteTarget(null)}>取消</button>
                      </div>
                    )}
                    <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, lineHeight: 1.75, color: 'var(--ink-secondary)' }}>
                      {(draft.objectives || []).map((obj, idx) => (
                        <li key={idx}><MathText text={obj} /></li>
                      ))}
                    </ul>
                  </section>

                  {/* Section 2 */}
                  <section style={{ marginBottom: 20 }}>
                    <h3 className="serif-heading" style={{ margin: '0 0 10px', fontSize: 15.5, color: 'var(--accent)' }}>二、学情预判与教学重难点</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18, fontSize: 13.5, lineHeight: 1.7 }}>
                      <div style={{ padding: '2px 0 4px 12px', borderLeft: '2px solid var(--border-strong)' }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>学情前置分析：</strong>
                        <MathText text={draft.learner_analysis} />
                      </div>
                      <div style={{ padding: '2px 0 4px 12px', borderLeft: '2px solid var(--accent)' }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>教学重点：</strong>
                        <MathText text={draft.key_points || ''} />
                      </div>
                      <div style={{ padding: '2px 0 4px 12px', borderLeft: '2px solid var(--border-strong)' }}>
                        <strong style={{ color: 'var(--ink-primary)' }}>教学难点与突破：</strong>
                        <MathText text={draft.difficult_points} />
                      </div>
                    </div>
                  </section>

                  {/* Section 3: Booktabs Timeline */}
                  <section style={{ marginBottom: 22 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <h3 className="serif-heading" style={{ margin: 0, fontSize: 15.5, color: 'var(--accent)' }}>三、结构化教学过程</h3>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setRewriteTarget({ key: 'teaching_steps', instruction: '增加生活化情境导入并细化课堂板演追问' })}
                      >
                        <IconWandRefine size={13} /> 优化环节
                      </button>
                    </div>
                    {rewriteTarget?.key === 'teaching_steps' && (
                      <div className="hk-stage-swap" style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                        <input
                          className="input"
                          autoFocus
                          value={rewriteTarget.instruction}
                          onChange={(e) => setRewriteTarget({ ...rewriteTarget, instruction: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setRewriteTarget(null);
                            } else if (e.key === 'Enter' && rewritingKey !== 'teaching_steps') {
                              e.preventDefault();
                              void handleRewriteSection('teaching_steps', rewriteTarget.instruction);
                            }
                          }}
                        />
                        <button type="button" className="btn btn-primary btn-sm" disabled={rewritingKey === 'teaching_steps'} onClick={() => handleRewriteSection('teaching_steps', rewriteTarget.instruction)}>
                          {rewritingKey === 'teaching_steps' ? '优化中…' : '确认'}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRewriteTarget(null)}>取消</button>
                      </div>
                    )}
                    <div className="hk-table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th style={{ width: '25%' }}>环节与时长</th>
                            <th style={{ width: '27%' }}>教师主导活动</th>
                            <th style={{ width: '24%' }}>学生探究响应</th>
                            <th style={{ width: '24%' }}>设计意图</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(draft.teaching_steps || []).map((st, idx) => (
                            <tr key={idx}>
                              <td style={{ fontWeight: 700 }}>
                                <div><MathText inline text={st.phase} /></div>
                                <div className="mono-num" style={{ fontSize: 11.5, color: 'var(--accent)', marginTop: 2 }}>{st.duration}</div>
                              </td>
                              <td><MathText text={st.teacher_activity} /></td>
                              <td><MathText text={st.student_activity} /></td>
                              <td><MathText text={st.design_intent} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Section 4: Authentic Dual-Column Pine Chalkboard */}
                  <section style={{ marginBottom: 22 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                      <h3 className="serif-heading" style={{ margin: 0, fontSize: 15.5, color: 'var(--accent)' }}>四、结构化板书设计</h3>
                      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setRewriteTarget({
                              key: 'blackboard_design',
                              instruction: '精炼主板书核心推导骨架，副板书强化直观模型与高频易错警示',
                            })
                          }
                          data-testid="lesson-rewrite-blackboard-btn"
                        >
                          <IconWandRefine size={13} /> 重写板书
                        </button>
                        {(bbMain.trim() || bbSub.trim()) && (
                          <button
                            type="button"
                            className={`btn btn-sm ${isBbSpeaking || speakingBb ? 'btn-danger-soft' : 'btn-surface'}`}
                            style={{ padding: '2px 10px', fontSize: 12 }}
                            onClick={() => {
                              setSpeakingBb(!isBbSpeaking);
                              neuralSpeech.toggle({
                                key: 'lesson:blackboard',
                                title: `${activeLesson?.title || '教案'} · 板书领读`,
                                text: latexToSpokenZh(`主板书要点：${bbMain}。${bbSub ? `副板书与易错提醒：${bbSub}` : ''}`),
                              });
                            }}
                            data-testid="btn-speak-blackboard"
                          >
                            {isBbSpeaking ? (
                              <><IconStopSquare size={12} /> 停止领读</>
                            ) : (
                              <><IconSpeakerPlay size={13} /> 领读板书</>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    {rewriteTarget?.key === 'blackboard_design' && (
                      <div className="hk-stage-swap no-print" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          {[
                            '精简为微格 15 分钟双栏骨架',
                            '副板书强化正反特例与易错警示',
                            '突出四步解题规范口诀',
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className="preset-chip"
                              style={{ fontSize: 11, padding: '2px 8px' }}
                              onClick={() => setRewriteTarget({ key: 'blackboard_design', instruction: preset })}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            className="input"
                            autoFocus
                            value={rewriteTarget.instruction}
                            onChange={(e) => setRewriteTarget({ ...rewriteTarget, instruction: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.nativeEvent.isComposing) return;
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setRewriteTarget(null);
                              } else if (e.key === 'Enter' && rewritingKey !== 'blackboard_design') {
                                e.preventDefault();
                                void handleRewriteSection('blackboard_design', rewriteTarget.instruction);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={rewritingKey === 'blackboard_design'}
                            onClick={() => handleRewriteSection('blackboard_design', rewriteTarget.instruction)}
                          >
                            {rewritingKey === 'blackboard_design' ? '精修中…' : '确认'}
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRewriteTarget(null)}>
                            取消
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="chalkboard-grid" data-testid="lesson-chalkboard">
                      <div className="chalkboard-col">
                        <div className="chalkboard-label">主板书 · 核心逻辑与四步程序</div>
                        <div style={{ fontSize: 13, lineHeight: 1.75 }}><MathText text={bbMain} /></div>
                      </div>
                      <div className="chalkboard-col">
                        <div className="chalkboard-label">副板书 · 直观模型与反例警示</div>
                        <div style={{ fontSize: 13, lineHeight: 1.75 }}><MathText text={bbSub} /></div>
                      </div>
                    </div>
                    {(draft.inserted_visuals || []).length > 0 && (
                      <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="lesson-inserted-visuals">
                        {(draft.inserted_visuals || []).map((vis, vIdx) => (
                          <div
                            key={`${vis.title}-${vIdx}`}
                            style={{
                              padding: '8px 12px',
                              borderRadius: 8,
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border-hairline)',
                              fontSize: 12.5,
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            <strong style={{ color: 'var(--accent)' }}>画板图示 · {vis.title}：</strong>
                            <MathText inline text={`$f(x) = ${vis.expr}$${vis.caption ? ` — ${vis.caption}` : ''}`} />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Section 5: Layered Practice & Verification Checklist */}
                  <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                        <h3 className="serif-heading" style={{ margin: 0, fontSize: 15.5, color: 'var(--accent)' }}>五、随堂分层练习</h3>
                        <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setRewriteTarget({
                                key: 'exercises',
                                instruction: '拉开基础保底与综合变式梯度，细化每题关键评分点与易错提醒',
                              })
                            }
                            data-testid="lesson-rewrite-exercises-btn"
                          >
                            <IconWandRefine size={13} /> 重写练习
                          </button>
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            style={{ padding: '2px 9px', fontSize: 11.5 }}
                            disabled={creatingLessonQuiz}
                            onClick={async () => {
                              if (creatingLessonQuiz) return;
                              const topics = [
                                draft.title,
                                ...(draft.exercises || [])
                                  .map((ex) => String(ex?.question || '').replace(/\$[^$]*\$/g, '').trim().slice(0, 22))
                                  .filter(Boolean),
                              ].slice(0, 3);
                              setCreatingLessonQuiz(true);
                              setErrorMsg('');
                              try {
                                if (onCreateQuizFromExercises) {
                                  await onCreateQuizFromExercises(topics, draft.subject, draft.grade_level);
                                  return;
                                }
                                await apiJson('/api/agent/memory/remediation-quiz', {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    topics,
                                    weak_topics: topics,
                                    count: 4,
                                    subject: draft.subject,
                                    grade_level: draft.grade_level,
                                  }),
                                });
                                setSaveToast('已根据本课随堂练习扩充为 4 题随堂测验卷，可在组卷工作台查看。');
                                onArtifactsChanged();
                              } catch (err) {
                                setErrorMsg(err instanceof Error ? err.message : '扩充随堂测验卷失败');
                              } finally {
                                setCreatingLessonQuiz(false);
                              }
                            }}
                            data-testid="lesson-exercises-to-exam-btn"
                          >
                            {creatingLessonQuiz ? '组卷中…' : <><IconExamPaper size={12} /> 扩充为随堂测验卷</>}
                          </button>
                        </div>
                      </div>
                      {rewriteTarget?.key === 'exercises' && (
                        <div className="hk-stage-swap no-print" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {[
                              '增加一道易错边界辨析题',
                              '拉开基础与拔高梯度并细化评分点',
                              '贴近生活情境重构题干',
                            ].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                className="preset-chip"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() => setRewriteTarget({ key: 'exercises', instruction: preset })}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              className="input"
                              autoFocus
                              value={rewriteTarget.instruction}
                              onChange={(e) => setRewriteTarget({ ...rewriteTarget, instruction: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing) return;
                                if (e.key === 'Escape') {
                                  e.stopPropagation();
                                  setRewriteTarget(null);
                                } else if (e.key === 'Enter' && rewritingKey !== 'exercises') {
                                  e.preventDefault();
                                  void handleRewriteSection('exercises', rewriteTarget.instruction);
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={rewritingKey === 'exercises'}
                              onClick={() => handleRewriteSection('exercises', rewriteTarget.instruction)}
                            >
                              {rewritingKey === 'exercises' ? '精修中…' : '确认'}
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRewriteTarget(null)}>
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
                        {(draft.exercises || []).map((ex, i) => (
                          <div key={i} style={{ padding: '4px 0 6px 12px', borderLeft: '2px solid var(--accent)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                              <span style={{ color: 'var(--accent)', fontFamily: 'var(--font-serif)', fontWeight: 700 }}>
                                【例 {i + 1} · {ex.tier}】
                              </span>
                              <div className="no-print" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <CopyActionBtn
                                  compact
                                  label="复制"
                                  text={`【${ex.tier}】${ex.question}\n解析：${ex.solution}`}
                                />
                                {onVerifyExerciseInTutor && String(ex?.question || '').trim() && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ height: 24, padding: '0 8px', fontSize: 11.5, color: 'var(--accent)' }}
                                    onClick={() => onVerifyExerciseInTutor(draft.subject, draft.grade_level, String(ex.question))}
                                    data-testid={`lesson-verify-ex-${i}`}
                                  >
                                    <IconSearchGlass size={12} /> 答疑验算
                                  </button>
                                )}
                              </div>
                            </div>
                            <div style={{ fontWeight: 600, marginBottom: 4, lineHeight: 1.6 }}>
                              <MathText text={ex.question} />
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
                              <strong style={{ color: 'var(--ink-primary)' }}>解析：</strong><MathText text={ex.solution} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      {(() => {
                        const items = (draft.verification_checklist || []).filter((x) => String(x || '').trim());
                        const checkedCount = items.reduce((acc, _, idx) => acc + (checkedChecklistMap[idx] ? 1 : 0), 0);
                        return (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                              <h3 className="serif-heading" style={{ margin: 0, fontSize: 15.5, color: 'var(--accent)' }}>六、试讲自查核验清单</h3>
                              <div className="no-print" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <span
                                  className={`stamp-badge mono-num tabular-nums ${
                                    items.length > 0 && checkedCount === items.length ? 'stamp-verified' : 'stamp-neutral'
                                  }`}
                                  data-testid="lesson-checklist-progress"
                                >
                                  已自查 {checkedCount} / {items.length}
                                </span>
                                {checkedCount > 0 && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                                    onClick={resetChecklistItems}
                                    data-testid="lesson-checklist-reset"
                                  >
                                    重置
                                  </button>
                                )}
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                              {items.length === 0 ? (
                                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '6px 2px' }}>
                                  暂无自查条目，可在「编辑内容」中补充核验项。
                                </div>
                              ) : items.map((c, i) => {
                                const isChecked = Boolean(checkedChecklistMap[i]);
                                return (
                                  <button
                                    key={i}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={isChecked}
                                    onClick={() => toggleChecklistItem(i)}
                                    data-testid={`lesson-checklist-item-${i}`}
                                    style={{
                                      display: 'flex',
                                      gap: 8,
                                      alignItems: 'flex-start',
                                      padding: '7px 6px',
                                      border: 'none',
                                      borderBottom: '1px solid var(--border-hairline)',
                                      background: isChecked ? 'var(--success-soft)' : 'transparent',
                                      borderRadius: 6,
                                      cursor: 'pointer',
                                      textAlign: 'left',
                                      fontFamily: 'inherit',
                                      fontSize: 13,
                                      color: isChecked ? 'var(--ink-muted)' : 'var(--ink-primary)',
                                      transition: 'background-color 150ms var(--ease-out-expo), color 150ms var(--ease-out-expo)',
                                    }}
                                  >
                                    <span
                                      aria-hidden="true"
                                      style={{
                                        width: 16,
                                        height: 16,
                                        marginTop: 2,
                                        flexShrink: 0,
                                        borderRadius: 4,
                                        border: `1.5px solid ${isChecked ? 'var(--success)' : 'var(--border-strong)'}`,
                                        background: isChecked ? 'var(--success)' : 'var(--bg-paper)',
                                        color: '#ffffff',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: 11,
                                        fontWeight: 800,
                                        transition: 'background-color 140ms var(--ease-out-expo), border-color 140ms var(--ease-out-expo)',
                                      }}
                                    >
                                      {isChecked ? '✓' : ''}
                                    </span>
                                    <span style={{ lineHeight: 1.6, textDecoration: isChecked ? 'line-through' : 'none' }}>
                                      <MathText inline text={c} />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </section>
                </article>
              ) : (
                <div className="paper-folio" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="lesson-edit-panel">
                  <div>
                    <label className="field-label">教案标题</label>
                    <input className="input" style={{ fontSize: 16, fontWeight: 700 }} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                  </div>
                  <div>
                    <label className="field-label">一、教学目标（每行一条）</label>
                    <textarea className="textarea" rows={3} value={(draft.objectives || []).join('\n')} onChange={(e) => setDraft({ ...draft, objectives: e.target.value.split('\n') })} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                    <div>
                      <label className="field-label">二、学情前置分析</label>
                      <textarea className="textarea" rows={3} value={draft.learner_analysis} onChange={(e) => setDraft({ ...draft, learner_analysis: e.target.value })} />
                    </div>
                    <div>
                      <label className="field-label">教学重点</label>
                      <textarea className="textarea" rows={3} value={draft.key_points || ''} onChange={(e) => setDraft({ ...draft, key_points: e.target.value })} />
                    </div>
                    <div>
                      <label className="field-label">教学难点与突破策略</label>
                      <textarea className="textarea" rows={3} value={draft.difficult_points} onChange={(e) => setDraft({ ...draft, difficult_points: e.target.value })} />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <label className="field-label" style={{ margin: 0 }}>三、教学过程表逐单元格精修</label>
                        {(() => {
                          const totalMins = (draft.teaching_steps || []).reduce((acc, st) => {
                            const m = String(st.duration || '').match(/(\d+(?:\.\d+)?)/);
                            return acc + (m ? Number(m[1]) : 0);
                          }, 0);
                          const targetMatch = `${draft.lesson_type || ''} ${draft.duration || ''}`.match(/(\d+)\s*分钟/);
                          const targetMins = targetMatch ? Number(targetMatch[1]) : 0;
                          const roundedTotal = Math.round(totalMins * 10) / 10;
                          const isAligned = targetMins > 0 && Math.abs(roundedTotal - targetMins) <= 1;
                          const isDrifted = targetMins > 0 && Math.abs(roundedTotal - targetMins) > 3;
                          return (
                            <span
                              className={`stamp-badge mono-num tabular-nums ${
                                isAligned ? 'stamp-verified' : isDrifted ? 'stamp-warn' : 'stamp-neutral'
                              }`}
                              data-testid="lesson-total-duration-badge"
                            >
                              合计 {roundedTotal} 分钟
                              {isAligned
                                ? ' · ✓ 时长吻合'
                                : targetMins > 0
                                ? ` / 目标 ${targetMins} 分钟`
                                : ''}
                            </span>
                          );
                        })()}
                      </div>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        style={{ padding: '3px 10px', fontSize: 12 }}
                        onClick={() => {
                          setConfirmDeleteStepIdx(null);
                          const steps = [...(draft.teaching_steps || [])];
                          steps.push({
                            phase: `环节 ${steps.length + 1}：拓展探究`,
                            duration: '5 分钟',
                            teacher_activity: '结合典型变式引导对比辨析',
                            student_activity: '独立动笔推演并同桌互查边界条件',
                            design_intent: '强化核心方法迁移与易错点自检',
                          });
                          setDraft({ ...draft, teaching_steps: steps });
                        }}
                        data-testid="btn-add-lesson-step"
                      >
                        + 新增教学环节
                      </button>
                    </div>
                    <div className="hk-table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th style={{ width: '21%' }}>环节与时长</th>
                            <th>教师主导活动</th>
                            <th>学生探究响应</th>
                            <th>设计意图</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(draft.teaching_steps || []).map((st, idx) => (
                            <tr key={idx}>
                              <td>
                                <textarea
                                  className="textarea"
                                  rows={2}
                                  style={{ fontSize: 12, marginBottom: 4 }}
                                  value={st.phase}
                                  onChange={(e) => {
                                    const next = [...draft.teaching_steps];
                                    next[idx] = { ...next[idx], phase: e.target.value };
                                    setDraft({ ...draft, teaching_steps: next });
                                  }}
                                />
                                <input
                                  className="input"
                                  style={{ fontSize: 11.5 }}
                                  value={st.duration}
                                  onChange={(e) => {
                                    const next = [...draft.teaching_steps];
                                    next[idx] = { ...next[idx], duration: e.target.value };
                                    setDraft({ ...draft, teaching_steps: next });
                                  }}
                                />
                                <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ padding: '1px 6px', fontSize: 11 }}
                                    disabled={idx === 0}
                                    title="上移此环节"
                                    aria-label={`上移第 ${idx + 1} 环节`}
                                    onClick={() => {
                                      if (idx === 0) return;
                                      setConfirmDeleteStepIdx(null);
                                      const next = [...draft.teaching_steps];
                                      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                      setDraft({ ...draft, teaching_steps: next });
                                    }}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ padding: '1px 6px', fontSize: 11 }}
                                    disabled={idx >= (draft.teaching_steps || []).length - 1}
                                    title="下移此环节"
                                    aria-label={`下移第 ${idx + 1} 环节`}
                                    onClick={() => {
                                      if (idx >= (draft.teaching_steps || []).length - 1) return;
                                      setConfirmDeleteStepIdx(null);
                                      const next = [...draft.teaching_steps];
                                      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                      setDraft({ ...draft, teaching_steps: next });
                                    }}
                                  >
                                    ↓
                                  </button>
                                  {(draft.teaching_steps || []).length > 1 &&
                                    (confirmDeleteStepIdx === idx ? (
                                      <span className="hk-inline-confirm">
                                        <button
                                          type="button"
                                          className="btn btn-danger-soft btn-sm"
                                          style={{ padding: '1px 6px', fontSize: 11 }}
                                          onClick={() => {
                                            setConfirmDeleteStepIdx(null);
                                            const next = draft.teaching_steps.filter((_, si) => si !== idx);
                                            setDraft({ ...draft, teaching_steps: next });
                                          }}
                                          data-testid={`btn-confirm-delete-step-${idx}`}
                                        >
                                          确认删除
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          style={{ padding: '1px 5px', fontSize: 11 }}
                                          onClick={() => setConfirmDeleteStepIdx(null)}
                                        >
                                          取消
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        style={{ padding: '1px 6px', fontSize: 11, color: 'var(--seal)' }}
                                        title="删除此环节"
                                        aria-label={`删除第 ${idx + 1} 环节`}
                                        onClick={() => setConfirmDeleteStepIdx(idx)}
                                        data-testid={`btn-delete-step-${idx}`}
                                      >
                                        删除
                                      </button>
                                    ))}
                                </div>
                              </td>
                              <td>
                                <textarea
                                  className="textarea"
                                  rows={3}
                                  style={{ fontSize: 12.5 }}
                                  value={st.teacher_activity}
                                  onChange={(e) => {
                                    const next = [...draft.teaching_steps];
                                    next[idx] = { ...next[idx], teacher_activity: e.target.value };
                                    setDraft({ ...draft, teaching_steps: next });
                                  }}
                                />
                              </td>
                              <td>
                                <textarea
                                  className="textarea"
                                  rows={3}
                                  style={{ fontSize: 12.5 }}
                                  value={st.student_activity}
                                  onChange={(e) => {
                                    const next = [...draft.teaching_steps];
                                    next[idx] = { ...next[idx], student_activity: e.target.value };
                                    setDraft({ ...draft, teaching_steps: next });
                                  }}
                                />
                              </td>
                              <td>
                                <textarea
                                  className="textarea"
                                  rows={3}
                                  style={{ fontSize: 12.5 }}
                                  value={st.design_intent}
                                  onChange={(e) => {
                                    const next = [...draft.teaching_steps];
                                    next[idx] = { ...next[idx], design_intent: e.target.value };
                                    setDraft({ ...draft, teaching_steps: next });
                                  }}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div>
                    <label className="field-label">四、课堂板书设计（左右双栏自动排版）</label>
                    <div className="hk-wb-grid-2">
                      <div>
                        <label className="field-label" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          主板书（核心概念与推导步骤）
                        </label>
                        <textarea
                          className="textarea"
                          rows={4}
                          value={bbMain}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              blackboard_design: `【主板书】\n${e.target.value}\n【副板书】\n${bbSub}`,
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className="field-label" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          副板书（直观草图、特例与易错提醒）
                        </label>
                        <textarea
                          className="textarea"
                          rows={4}
                          value={bbSub}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              blackboard_design: `【主板书】\n${bbMain}\n【副板书】\n${e.target.value}`,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label className="field-label" style={{ margin: 0 }}>五、随堂分层练习</label>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        onClick={() => {
                          setConfirmDeleteExIdx(null);
                          setDraft({
                            ...draft,
                            exercises: [
                              ...(draft.exercises || []),
                              { tier: '巩固变式', question: '', solution: '' },
                            ],
                          });
                        }}
                      >
                        + 新增练习题
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(draft.exercises || []).map((ex, i) => (
                        <div
                          key={i}
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            border: '1px solid var(--border-hairline)',
                            background: 'var(--bg-subtle)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                            <input
                              className="input"
                              style={{ maxWidth: 160, fontSize: 12 }}
                              value={ex.tier}
                              placeholder="分层标签（如：基础巩固）"
                              onChange={(e) => {
                                const next = [...(draft.exercises || [])];
                                next[i] = { ...next[i], tier: e.target.value };
                                setDraft({ ...draft, exercises: next });
                              }}
                            />
                            {(draft.exercises || []).length > 1 &&
                              (confirmDeleteExIdx === i ? (
                                <span className="hk-inline-confirm">
                                  <button
                                    type="button"
                                    className="btn btn-danger-soft btn-sm"
                                    style={{ fontSize: 11.5 }}
                                    onClick={() => {
                                      setConfirmDeleteExIdx(null);
                                      const next = (draft.exercises || []).filter((_, idx) => idx !== i);
                                      setDraft({ ...draft, exercises: next });
                                    }}
                                    data-testid={`btn-confirm-delete-ex-${i}`}
                                  >
                                    确认删除
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ fontSize: 11.5 }}
                                    onClick={() => setConfirmDeleteExIdx(null)}
                                  >
                                    取消
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11.5, color: 'var(--seal)' }}
                                  onClick={() => setConfirmDeleteExIdx(i)}
                                  data-testid={`btn-delete-ex-${i}`}
                                >
                                  删除此题
                                </button>
                              ))}
                          </div>
                          <textarea
                            className="textarea"
                            rows={2}
                            style={{ fontSize: 12.5 }}
                            placeholder="练习题干…"
                            value={ex.question}
                            onChange={(e) => {
                              const next = [...(draft.exercises || [])];
                              next[i] = { ...next[i], question: e.target.value };
                              setDraft({ ...draft, exercises: next });
                            }}
                          />
                          <textarea
                            className="textarea"
                            rows={2}
                            style={{ fontSize: 12.5 }}
                            placeholder="参考解析…"
                            value={ex.solution}
                            onChange={(e) => {
                              const next = [...(draft.exercises || [])];
                              next[i] = { ...next[i], solution: e.target.value };
                              setDraft({ ...draft, exercises: next });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="field-label">六、试讲自查核验清单（每行一条）</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      value={(draft.verification_checklist || []).join('\n')}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          verification_checklist: e.target.value.split('\n'),
                        })
                      }
                    />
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
