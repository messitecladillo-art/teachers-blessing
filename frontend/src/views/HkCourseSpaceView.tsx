import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson, handleSafeDownload, resolveApiUrl, uploadSourceFile } from '../services/api';
import { CourseLecture, CourseRecord, LectureMastery, SourceChunkHit, SourceDocMeta } from '../types';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { HkIcon, HkUploadBadge } from '../components/HkAssets';
import { MathText } from '../components/MathText';
import { assetUrl } from '../utils/assets';
import { smoothScrollBehavior, useAnimatedPresence, useAutoDismiss } from '../utils/motion';
import { cleanSnippet } from './HkKnowledgeBaseView';

interface HkCourseSpaceViewProps {
  course: CourseRecord;
  materials: SourceDocMeta[];
  onBack: () => void;
  onCourseUpdated: (c: CourseRecord) => void;
  onOpenWhiteboard: (lectureId: string) => void;
  onOpenCheatsheet: () => void;
  onOpenCalendar: () => void;
  onAskInstantHelp: (prompt: string) => void;
  onOpenLinkedTool: (kind: 'lesson' | 'ppt' | 'exam' | 'mindmap', id: string) => void;
  onOpenErrorBook?: () => void;
  onRefreshMaterials?: () => void;
  onArtifactsChanged?: () => void;
}

function quizChoiceMatches(chosen?: string, expected?: string): boolean {
  const sel = (chosen || '').trim().charAt(0).toUpperCase();
  const exp = (expected || '').trim().charAt(0).toUpperCase();
  return Boolean(sel && exp && sel === exp);
}

const MASTERY_CYCLE: LectureMastery[] = ['unstarted', 'attempted', 'familiar', 'proficient', 'mastered'];
const MASTERY_LABEL: Record<LectureMastery, string> = {
  unstarted: '未开始',
  attempted: '已尝试',
  familiar: '熟悉',
  proficient: '熟练',
  mastered: '已掌握',
};

export const HkCourseSpaceView: React.FC<HkCourseSpaceViewProps> = ({
  course,
  materials,
  onBack,
  onCourseUpdated,
  onOpenWhiteboard,
  onOpenCheatsheet,
  onOpenCalendar,
  onAskInstantHelp,
  onOpenLinkedTool,
  onOpenErrorBook,
  onRefreshMaterials,
  onArtifactsChanged,
}) => {
  const [leftTab, setLeftTab] = useState<'units' | 'materials' | 'practice'>('units');
  const [activeUnitIdx, setActiveUnitIdx] = useState<number>(course.units?.[0]?.unit_index || 1);
  const [descExpanded, setDescExpanded] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState(course.title);
  const [editDesc, setEditDesc] = useState(course.description);

  const [expandNote, setExpandNote] = useState('');
  const [expanding, setExpanding] = useState(false);
  const [isExpandDrag, setIsExpandDrag] = useState(false);
  const [generatingCompanion, setGeneratingCompanion] = useState<'lesson' | 'ppt' | 'exam' | 'mindmap' | null>(null);
  const [notice, setNotice] = useState('');
  const [noticeLink, setNoticeLink] = useState<{ kind: 'lesson' | 'ppt' | 'exam' | 'mindmap'; id: string } | null>(null);
  const [noticeSeq, setNoticeSeq] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [undoMastery, setUndoMastery] = useState<{ lecId: string; title: string; prev: LectureMastery } | null>(null);
  const [undoMasterySeq, setUndoMasterySeq] = useState(0);
  useAutoDismiss(
    notice,
    () => {
      setNotice('');
      setNoticeLink(null);
    },
    4500,
    noticeSeq
  );
  useAutoDismiss(undoMastery?.lecId || '', () => setUndoMastery(null), 4500, undoMasterySeq);

  // Course Material Chapter Preview Modal state
  const [previewDoc, setPreviewDoc] = useState<SourceDocMeta | null>(null);
  const [cachedPreviewDoc, setCachedPreviewDoc] = useState<SourceDocMeta | null>(null);
  const { mounted: previewDocMounted, phase: previewDocPhase } = useAnimatedPresence(Boolean(previewDoc));
  const [previewChunks, setPreviewChunks] = useState<SourceChunkHit[]>([]);
  const [loadingPreviewChunks, setLoadingPreviewChunks] = useState(false);
  const [previewChunksError, setPreviewChunksError] = useState('');
  const [previewChunkFilter, setPreviewChunkFilter] = useState('');
  const previewReqRef = useRef(0);
  const previewDocCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const previewPrevFocusRef = useRef<HTMLElement | null>(null);
  const previewFocusedOnOpenRef = useRef(false);
  const previewWasOpenRef = useRef(false);
  const suppressPreviewRestoreRef = useRef(false);

  const pushNotice = (msg: string, link: { kind: 'lesson' | 'ppt' | 'exam' | 'mindmap'; id: string } | null = null) => {
    setErrorMsg('');
    setNotice(msg);
    setNoticeLink(link);
    setNoticeSeq((n) => n + 1);
  };

  // Quick lecture quiz drawer/modal state
  const [quizLecture, setQuizLecture] = useState<CourseLecture | null>(null);
  const [cachedQuizLecture, setCachedQuizLecture] = useState<CourseLecture | null>(null);
  const { mounted: quizMounted, phase: quizPhase } = useAnimatedPresence(Boolean(quizLecture));
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [confirmIncompleteQuiz, setConfirmIncompleteQuiz] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizErrorSavedMap, setQuizErrorSavedMap] = useState<Record<string, 'saving' | 'saved' | 'failed'>>({});
  const quizCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const quizCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const quizPrevFocusRef = useRef<HTMLElement | null>(null);
  const quizFocusedOnOpenRef = useRef(false);
  const quizWasOpenRef = useRef(false);
  useAutoDismiss(confirmIncompleteQuiz, () => setConfirmIncompleteQuiz(false), 4000);

  useEffect(() => {
    const isOpen = Boolean(previewDoc);
    if (isOpen && !previewWasOpenRef.current) {
      previewPrevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      previewFocusedOnOpenRef.current = false;
      suppressPreviewRestoreRef.current = false;
    } else if (!isOpen && previewWasOpenRef.current) {
      previewFocusedOnOpenRef.current = false;
      const shouldRestore = !suppressPreviewRestoreRef.current;
      suppressPreviewRestoreRef.current = false;
      const returnEl = previewPrevFocusRef.current;
      previewPrevFocusRef.current = null;
      if (shouldRestore && returnEl) {
        window.requestAnimationFrame(() => {
          if (returnEl.isConnected) returnEl.focus();
        });
      }
    }
    previewWasOpenRef.current = isOpen;
  }, [previewDoc]);

  useEffect(() => {
    if (!previewDoc || !previewDocMounted || previewFocusedOnOpenRef.current) return;
    previewFocusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      previewDocCloseBtnRef.current?.focus();
    });
  }, [previewDoc, previewDocMounted]);

  useEffect(() => {
    const isOpen = Boolean(quizLecture);
    if (isOpen && !quizWasOpenRef.current) {
      quizPrevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      quizFocusedOnOpenRef.current = false;
    } else if (!isOpen && quizWasOpenRef.current) {
      quizFocusedOnOpenRef.current = false;
      const returnEl = quizPrevFocusRef.current;
      quizPrevFocusRef.current = null;
      if (returnEl) {
        window.requestAnimationFrame(() => {
          if (returnEl.isConnected) returnEl.focus();
        });
      }
    }
    quizWasOpenRef.current = isOpen;
  }, [quizLecture]);

  useEffect(() => {
    if (!quizLecture || !quizMounted || quizFocusedOnOpenRef.current) return;
    quizFocusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      quizCloseBtnRef.current?.focus();
    });
  }, [quizLecture, quizMounted]);

  useEffect(() => {
    if (quizLecture) setCachedQuizLecture(quizLecture);
  }, [quizLecture]);

  useEffect(() => {
    const clearDrag = () => setIsExpandDrag(false);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
    };
  }, []);

  const closeDocPreview = () => {
    previewReqRef.current += 1;
    setPreviewDoc(null);
  };

  const closeQuickQuiz = () => {
    if (submittingQuiz) return;
    setConfirmIncompleteQuiz(false);
    setQuizLecture(null);
  };

  useEffect(() => {
    if (!previewDoc) return;
    setCachedPreviewDoc(previewDoc);
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (previewChunkFilter.trim()) {
          setPreviewChunkFilter('');
        } else {
          closeDocPreview();
        }
        return;
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && materials.length > 1 && !loadingPreviewChunks) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase() || '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
        const curIdx = materials.findIndex((m) => m.id === previewDoc.id);
        if (curIdx === -1) return;
        const nextDoc = e.key === 'ArrowLeft' ? materials[curIdx - 1] : materials[curIdx + 1];
        if (nextDoc) {
          e.preventDefault();
          void handleOpenDocPreview(nextDoc);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewDoc, previewChunkFilter, materials, loadingPreviewChunks]);

  const handleOpenDocPreview = async (doc: SourceDocMeta) => {
    const reqId = ++previewReqRef.current;
    setPreviewDoc(doc);
    setCachedPreviewDoc(doc);
    setPreviewChunkFilter('');
    setPreviewChunksError('');
    setPreviewChunks([]);
    setLoadingPreviewChunks(true);
    try {
      const res = await apiJson<{ chunks: SourceChunkHit[] }>(`/api/sources/${doc.id}/chunks`);
      if (reqId !== previewReqRef.current) return;
      setPreviewChunks(res.chunks || []);
    } catch (err) {
      if (reqId !== previewReqRef.current) return;
      setPreviewChunks([]);
      setPreviewChunksError(err instanceof Error ? err.message : '读取资料章节失败，请稍后重试');
    } finally {
      if (reqId === previewReqRef.current) {
        setLoadingPreviewChunks(false);
      }
    }
  };

  useEffect(() => {
    if (!quizLecture) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (confirmIncompleteQuiz) {
          setConfirmIncompleteQuiz(false);
        } else {
          closeQuickQuiz();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizLecture, confirmIncompleteQuiz, submittingQuiz]);

  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveUnitIdx(course.units?.[0]?.unit_index || 1);
    setEditingMeta(false);
    setEditTitle(course.title);
    setEditDesc(course.description || '');
    setQuizLecture(null);
    closeDocPreview();
    setQuizAnswers({});
    setQuizSubmitted(false);
    setQuizErrorSavedMap({});
    setNotice('');
    setNoticeLink(null);
    setUndoMastery(null);
    setErrorMsg('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.id]);

  const allLectures = course.units.flatMap((u) => u.lectures.map((l) => ({ unit: u.unit_index, lecture: l })));
  const isCourseAllMastered =
    allLectures.length > 0 && allLectures.every((x) => x.lecture.mastery === 'mastered');
  const nextStepTarget =
    allLectures.find((x) => x.lecture.id === course.next_lecture?.id) || allLectures[0] || null;

  const activeUnit = course.units.find((u) => u.unit_index === activeUnitIdx) || course.units[0];
  const materialItemCount =
    1 +
    (course.linked_ids?.deck_id ? 1 : 0) +
    (course.linked_ids?.lesson_id ? 1 : 0) +
    (course.linked_ids?.mindmap_id ? 1 : 0) +
    materials.length;
  const practiceItemCount =
    (course.linked_ids?.exam_id ? 1 : 0) +
    allLectures.filter((x) => (x.lecture.quiz_items && x.lecture.quiz_items.length > 0) || x.lecture.kind === 'quiz')
      .length;

  const handleCycleMastery = async (lec: CourseLecture) => {
    const prevM = lec.mastery;
    const idx = MASTERY_CYCLE.indexOf(prevM);
    const nextM = MASTERY_CYCLE[(idx + 1) % MASTERY_CYCLE.length];
    const optimisticUnits = course.units.map((u) => ({
      ...u,
      lectures: u.lectures.map((l) => (l.id === lec.id ? { ...l, mastery: nextM } : l)),
    }));
    onCourseUpdated({ ...course, units: optimisticUnits });
    setUndoMastery({ lecId: lec.id, title: lec.title, prev: prevM });
    setUndoMasterySeq((n) => n + 1);
    pushNotice(`「${lec.title}」已切换为：${MASTERY_LABEL[nextM]}`);
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ lecture_id: lec.id, mastery: nextM }),
      });
      if (res.course) onCourseUpdated(res.course);
    } catch {
      setUndoMastery(null);
      onCourseUpdated(course);
    }
  };

  const handleUndoMastery = async () => {
    if (!undoMastery) return;
    const snapUndo = undoMastery;
    setUndoMastery(null);
    const restoredUnits = course.units.map((u) => ({
      ...u,
      lectures: u.lectures.map((l) => (l.id === snapUndo.lecId ? { ...l, mastery: snapUndo.prev } : l)),
    }));
    onCourseUpdated({ ...course, units: restoredUnits });
    pushNotice(`已撤回「${snapUndo.title}」为：${MASTERY_LABEL[snapUndo.prev]}`);
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ lecture_id: snapUndo.lecId, mastery: snapUndo.prev }),
      });
      if (res.course) onCourseUpdated(res.course);
    } catch {
      setErrorMsg('撤回掌握度状态失败，请稍后重试');
    }
  };

  const uploadExpandFile = async (f: File) => {
    if (!f || expanding) return;
    setExpanding(true);
    setNotice('');
    setErrorMsg('');
    try {
      const up = await uploadSourceFile(f);
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/expand`, {
        method: 'POST',
        body: JSON.stringify({ source_id: up.source_id, note: up.filename }),
      });
      if (res.course) {
        onCourseUpdated(res.course);
        onRefreshMaterials?.();
        setActiveUnitIdx(res.course.units[res.course.units.length - 1]?.unit_index || 1);
        pushNotice(`已按《${up.filename}》自动扩充新单元讲次`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '扩充失败');
    } finally {
      setExpanding(false);
    }
  };

  const handleUploadExpand = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    await uploadExpandFile(f);
  };

  const handleNoteExpand = async () => {
    if (!expandNote.trim() || expanding) return;
    setExpanding(true);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/expand`, {
        method: 'POST',
        body: JSON.stringify({ note: expandNote.trim() }),
      });
      if (res.course) {
        onCourseUpdated(res.course);
        setExpandNote('');
        setActiveUnitIdx(res.course.units[res.course.units.length - 1]?.unit_index || 1);
        pushNotice('已补充新讲次至课程路线');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '补充章节失败');
    } finally {
      setExpanding(false);
    }
  };

  const handleSaveMeta = async () => {
    if (!editTitle.trim() || savingMeta) return;
    setSavingMeta(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: editTitle.trim(), description: editDesc }),
      });
      if (res.course) onCourseUpdated(res.course);
      setEditingMeta(false);
      pushNotice('课程信息已保存');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存课程信息失败');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleGenerateCompanion = async (kind: 'lesson' | 'ppt' | 'exam' | 'mindmap', openOnReady = false) => {
    if (generatingCompanion) return;
    setGeneratingCompanion(kind);
    setNotice('');
    setErrorMsg('');
    try {
      const res = await apiJson<{ course: CourseRecord; linked_item?: { id?: string; title?: string } }>(
        `/api/courses/${course.id}/generate-companion`,
        {
          method: 'POST',
          body: JSON.stringify({ kind }),
        }
      );
      if (res.course) {
        onCourseUpdated(res.course);
        onArtifactsChanged?.();
        const label =
          kind === 'lesson'
            ? '配套教学教案'
            : kind === 'ppt'
            ? '同步演示课件'
            : kind === 'mindmap'
            ? '知识结构思维导图'
            : '配套随堂测验卷';
        const createdId =
          res.linked_item?.id ||
          (kind === 'lesson'
            ? res.course.linked_ids?.lesson_id
            : kind === 'ppt'
            ? res.course.linked_ids?.deck_id
            : kind === 'mindmap'
            ? res.course.linked_ids?.mindmap_id
            : res.course.linked_ids?.exam_id);
        pushNotice(
          `已生成${label}${res.linked_item?.title ? `《${res.linked_item.title}》` : ''}`,
          createdId ? { kind, id: createdId } : null
        );
        if (openOnReady && createdId) {
          onOpenLinkedTool(kind, createdId);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '配套资源生成失败');
    } finally {
      setGeneratingCompanion(null);
    }
  };

  const handleOpenQuiz = (lec: CourseLecture) => {
    setConfirmIncompleteQuiz(false);
    setQuizErrorSavedMap({});
    if (lec.quiz_items && lec.quiz_items.length > 0) {
      setQuizLecture(lec);
      setQuizAnswers({});
      setQuizSubmitted(false);
      return;
    }
    if (course.linked_ids?.exam_id) {
      onOpenLinkedTool('exam', course.linked_ids.exam_id);
      return;
    }
    setQuizLecture(lec);
    setQuizAnswers({});
    setQuizSubmitted(false);
  };

  const saveQuizItemToErrorBook = async (
    lec: CourseLecture,
    q: NonNullable<CourseLecture['quiz_items']>[number],
    userChoice: string
  ) => {
    setQuizErrorSavedMap((prev) => ({ ...prev, [q.id]: 'saving' }));
    try {
      await apiJson('/api/tutor/error-book', {
        method: 'POST',
        body: JSON.stringify({
          subject: course.subject || '高中数学',
          grade_level: course.grade_level || '高二年级',
          topic_tag: `${course.title} · ${lec.title}`,
          question_text: q.question,
          my_mistake: userChoice ? `作答 ${userChoice}，标准答案 ${q.answer}` : `未作答，标准答案 ${q.answer}`,
          key_takeaway: q.explanation || `正确答案：${q.answer}`,
          solution_json: {
            source: 'course_space_quiz',
            course_id: course.id,
            lecture_id: lec.id,
            options: q.options || [],
            selected: userChoice,
            final_answer: q.answer,
            explanation: q.explanation || '',
            related_block_id: q.related_block_id || '',
            steps: [],
          },
        }),
      });
      setQuizErrorSavedMap((prev) => ({ ...prev, [q.id]: 'saved' }));
      return true;
    } catch {
      setQuizErrorSavedMap((prev) => ({ ...prev, [q.id]: 'failed' }));
      return false;
    }
  };

  const handleSubmitQuickQuiz = async (forceSubmit = false) => {
    if (!quizLecture || submittingQuiz) return;
    const items = quizLecture.quiz_items || [];
    const answered = items.filter((it) => Boolean(quizAnswers[it.id])).length;
    if (answered === 0) return;
    if (answered < items.length && !forceSubmit) {
      setConfirmIncompleteQuiz(true);
      const firstUnanswered = items.find((it) => !quizAnswers[it.id]);
      if (firstUnanswered) {
        window.requestAnimationFrame(() => {
          quizCardRefs.current[firstUnanswered.id]?.scrollIntoView({
            behavior: smoothScrollBehavior(),
            block: 'center',
          });
        });
      }
      return;
    }
    setConfirmIncompleteQuiz(false);
    setSubmittingQuiz(true);
    setQuizSubmitted(true);
    const correctCount = items.filter((it) => quizChoiceMatches(quizAnswers[it.id], it.answer)).length;
    const wrongItems = items.filter((it) => !quizChoiceMatches(quizAnswers[it.id], it.answer));
    const order: Record<LectureMastery, number> = {
      unstarted: 0,
      attempted: 1,
      familiar: 2,
      proficient: 3,
      mastered: 4,
    };
    const earnedMastery: LectureMastery =
      correctCount === items.length && items.length > 0
        ? 'mastered'
        : items.length > 0 && correctCount / items.length >= 0.6
        ? 'proficient'
        : correctCount > 0
        ? 'familiar'
        : 'attempted';
    const latestQuizLec =
      allLectures.find((x) => x.lecture.id === quizLecture.id)?.lecture || quizLecture;
    const baselineMastery: LectureMastery =
      order[latestQuizLec.mastery] > order[quizLecture.mastery]
        ? latestQuizLec.mastery
        : quizLecture.mastery;
    const nextMastery: LectureMastery =
      order[earnedMastery] > order[baselineMastery] ? earnedMastery : baselineMastery;
    try {
      const [progressRes, savedFlags] = await Promise.all([
        apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}/progress`, {
          method: 'PATCH',
          body: JSON.stringify({ lecture_id: quizLecture.id, mastery: nextMastery }),
        }).catch(() => null),
        wrongItems.length > 0
          ? Promise.all(wrongItems.map((q) => saveQuizItemToErrorBook(quizLecture, q, quizAnswers[q.id] || '')))
          : Promise.resolve([] as boolean[]),
      ]);
      if (progressRes?.course) {
        onCourseUpdated(progressRes.course);
        const refreshedLec = progressRes.course.units
          .flatMap((u) => u.lectures)
          .find((l) => l.id === quizLecture.id);
        if (refreshedLec) {
          setQuizLecture((cur) => (cur && cur.id === refreshedLec.id ? refreshedLec : cur));
        }
      }
      if (savedFlags.some(Boolean)) {
        onArtifactsChanged?.();
      }
    } finally {
      setSubmittingQuiz(false);
    }
  };

  return (
    <div className="hk-course-space">
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.docx,.pptx,.md,.txt,.tex,.zip"
        style={{ display: 'none' }}
        onChange={handleUploadExpand}
      />

      {/* LEFT PANEL (300px) */}
      <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <button type="button" className="hk-pill-control" onClick={onBack} data-testid="course-space-back-btn">
            <span>←</span>
            <span>返回我的课程</span>
          </button>
        </div>

        {/* Cover Card + 4 Floating Circular Actions */}
        <div className="hk-course-cover-wrap">
          <img src={assetUrl(course.cover_image)} alt={course.title} />
          <div className="hk-cover-actions">
            <button
              type="button"
              className="hk-cover-fab"
              title="编辑课程信息"
              aria-label="编辑课程信息"
              onClick={() => {
                setEditTitle(course.title);
                setEditDesc(course.description);
                setEditingMeta((v) => !v);
              }}
            >
              ✎
            </button>
            <button
              type="button"
              className="hk-cover-fab"
              title="打开多栏速查表"
              aria-label="打开多栏速查表"
              onClick={onOpenCheatsheet}
            >
              <HkIcon name="cheatsheet" size={16} />
            </button>
            <button
              type="button"
              className="hk-cover-fab"
              title="查看学习日历"
              aria-label="查看学习日历"
              onClick={onOpenCalendar}
            >
              <HkIcon name="calendar" size={16} />
            </button>
            <button
              type="button"
              className="hk-cover-fab"
              title="课程材料清单"
              aria-label="课程材料清单"
              onClick={() => setLeftTab('materials')}
            >
              <HkIcon name="kb" size={16} />
            </button>
            <a
              className="hk-cover-fab"
              title="打包导出整课"
              aria-label="打包导出整课"
              href={resolveApiUrl(`/api/courses/${course.id}/export-zip`)}
              onClick={(e) => handleSafeDownload(e, `/api/courses/${course.id}/export-zip`, `${course.title}.zip`)}
              style={{ textDecoration: 'none' }}
            >
              ⬇
            </a>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--ink-muted)' }}>
          <HkIcon name="courses" size={15} />
          <span>策划自 {course.curator}</span>
        </div>

        {editingMeta ? (
          <div
            className="card-compact hk-stage-swap"
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') {
                e.stopPropagation();
                setEditingMeta(false);
              } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void handleSaveMeta();
              }
            }}
          >
            <input
              className="input"
              autoFocus
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleSaveMeta();
                }
              }}
            />
            <textarea
              className="textarea"
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleSaveMeta();
                }
              }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={!editTitle.trim() || savingMeta} onClick={handleSaveMeta}>
                {savingMeta ? '保存中…' : '保存'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingMeta(false)}>
                取消
              </button>
            </div>
          </div>
        ) : (
          <div>
            <h1 style={{ margin: 0, fontSize: 21, fontWeight: 700, lineHeight: 1.3 }}>{course.title}</h1>
            <p
              style={{
                margin: '8px 0 4px',
                fontSize: 13,
                lineHeight: 1.55,
                color: 'var(--ink-muted)',
                display: descExpanded ? 'block' : '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {course.description}
            </p>
            {(course.description || '').trim().length > 72 && (
              <button
                type="button"
                style={{ border: 'none', background: 'transparent', padding: 0, fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setDescExpanded((v) => !v)}
                data-testid="course-desc-toggle-btn"
              >
                {descExpanded ? '收起简介' : '显示更多'}
              </button>
            )}
          </div>
        )}

        {/* Panel Switcher: 单元 | 资料 | 练习 */}
        <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 12 }}>
          <div style={{ fontSize: 11.5, color: 'var(--ink-faint)', fontWeight: 600, marginBottom: 8 }}>面板</div>
          <div
            className="hk-segmented"
            role="tablist"
            aria-label="课程空间侧栏面板"
            style={{
              width: '100%',
              '--seg-count': 3,
              '--seg-index': leftTab === 'units' ? 0 : leftTab === 'materials' ? 1 : 2,
            } as React.CSSProperties}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
              e.preventDefault();
              const order: ('units' | 'materials' | 'practice')[] = ['units', 'materials', 'practice'];
              const curIdx = order.indexOf(leftTab);
              const next = order[(curIdx + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
              setLeftTab(next);
              const container = e.currentTarget;
              window.requestAnimationFrame(() => {
                container.querySelector<HTMLButtonElement>(`[data-left-tab="${next}"]`)?.focus();
              });
            }}
          >
            <button
              type="button"
              role="tab"
              data-left-tab="units"
              aria-selected={leftTab === 'units'}
              tabIndex={leftTab === 'units' ? 0 : -1}
              className={`hk-segmented-btn tabular-nums ${leftTab === 'units' ? 'active' : ''}`}
              style={{ padding: '6px 6px', fontSize: 12 }}
              onClick={() => setLeftTab('units')}
            >
              单元 ({course.units.length})
            </button>
            <button
              type="button"
              role="tab"
              data-left-tab="materials"
              aria-selected={leftTab === 'materials'}
              tabIndex={leftTab === 'materials' ? 0 : -1}
              className={`hk-segmented-btn tabular-nums ${leftTab === 'materials' ? 'active' : ''}`}
              style={{ padding: '6px 6px', fontSize: 12 }}
              onClick={() => setLeftTab('materials')}
            >
              资料 ({materialItemCount})
            </button>
            <button
              type="button"
              role="tab"
              data-left-tab="practice"
              aria-selected={leftTab === 'practice'}
              tabIndex={leftTab === 'practice' ? 0 : -1}
              className={`hk-segmented-btn tabular-nums ${leftTab === 'practice' ? 'active' : ''}`}
              style={{ padding: '6px 6px', fontSize: 12 }}
              onClick={() => setLeftTab('practice')}
            >
              练习 ({practiceItemCount})
            </button>
          </div>
        </div>

        {/* Left Panel Tab Body */}
        <div key={leftTab} className="hk-stage-swap">
          {leftTab === 'units' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {course.units.map((u) => {
                const masteredCount = u.lectures.filter((l) => l.mastery === 'mastered').length;
                const totalCount = u.lectures.length;
                return (
                  <button
                    key={u.unit_index}
                    type="button"
                    className={`hk-unit-pill ${activeUnit?.unit_index === u.unit_index ? 'active' : ''}`}
                    onClick={() => setActiveUnitIdx(u.unit_index)}
                  >
                    <span className="hk-unit-num">{u.unit_index}</span>
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {u.title}
                    </span>
                    <span
                      className="mono-num"
                      style={{
                        fontSize: 11.5,
                        color: masteredCount === totalCount && totalCount > 0 ? 'var(--success)' : 'var(--ink-muted)',
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {masteredCount}/{totalCount}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {leftTab === 'materials' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="hk-continue-card"
                onClick={onOpenCheatsheet}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13 }}>
                  <HkIcon name="cheatsheet" size={16} />
                  <span>本课高密度速查表</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>点击进入双栏重点汇总与打印页</div>
              </button>

              {course.linked_ids?.deck_id ? (
                <button
                  type="button"
                  className="hk-continue-card"
                  onClick={() => onOpenLinkedTool('ppt', course.linked_ids.deck_id!)}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>同步演示课件</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>打开原生可编辑幻灯片台</div>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ width: '100%' }}
                  disabled={generatingCompanion !== null}
                  onClick={() => handleGenerateCompanion('ppt')}
                >
                  {generatingCompanion === 'ppt' ? '正在生成课件…' : '+ 一键生成演示课件'}
                </button>
              )}

              {course.linked_ids?.lesson_id ? (
                <button
                  type="button"
                  className="hk-continue-card"
                  onClick={() => onOpenLinkedTool('lesson', course.linked_ids.lesson_id!)}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>配套教学教案</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>查看教案文本并导出文档</div>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ width: '100%' }}
                  disabled={generatingCompanion !== null}
                  onClick={() => handleGenerateCompanion('lesson')}
                >
                  {generatingCompanion === 'lesson' ? '正在生成教案…' : '+ 一键生成配套教案'}
                </button>
              )}

              {course.linked_ids?.mindmap_id ? (
                <button
                  type="button"
                  className="hk-continue-card"
                  onClick={() => onOpenLinkedTool('mindmap', course.linked_ids.mindmap_id!)}
                >
                  <div style={{ fontWeight: 600, fontSize: 13 }}>知识结构思维导图</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>查看节点关系与跨学科关联</div>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ width: '100%' }}
                  disabled={generatingCompanion !== null}
                  onClick={() => void handleGenerateCompanion('mindmap')}
                  data-testid="course-gen-mindmap-btn"
                >
                  {generatingCompanion === 'mindmap' ? '正在绘制导图…' : '+ 一键生成知识结构导图'}
                </button>
              )}

              {materials.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  className="hk-continue-card"
                  style={{ padding: '10px 12px', textAlign: 'left', width: '100%' }}
                  onClick={() => void handleOpenDocPreview(doc)}
                  data-testid={`course-material-card-${doc.id}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>{doc.title}</div>
                    <span style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600, flexShrink: 0 }}>查看章节 →</span>
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    已拆分 {doc.chunk_count} 个章节段落 · 点击浏览或提问
                  </div>
                </button>
              ))}

              {materials.length === 0 &&
                !course.linked_ids?.deck_id &&
                !course.linked_ids?.lesson_id && (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '8px 4px' }}>
                    可以在右上方上传讲义文档，自动纳入本课程资料。
                  </div>
                )}
            </div>
          )}

          {leftTab === 'practice' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {course.linked_ids?.exam_id ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => onOpenLinkedTool('exam', course.linked_ids.exam_id!)}
                >
                  开始整卷在线作答与自动批改
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ width: '100%' }}
                  disabled={generatingCompanion !== null}
                  onClick={() => handleGenerateCompanion('exam')}
                >
                  {generatingCompanion === 'exam' ? '正在组卷…' : '+ 一键生成配套随堂卷'}
                </button>
              )}
              {allLectures
                .filter((x) => (x.lecture.quiz_items && x.lecture.quiz_items.length > 0) || x.lecture.kind === 'quiz')
                .map((x) => (
                  <button
                    key={x.lecture.id}
                    type="button"
                    className="hk-continue-card"
                    onClick={() => handleOpenQuiz(x.lecture)}
                  >
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{x.lecture.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--accent)', marginTop: 3 }}>点击进行随堂小测 →</div>
                  </button>
                ))}
            </div>
          )}
        </div>
      </aside>

      {/* RIGHT MAIN WORKSPACE */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Upload Expand Drop Card */}
        <div
          onDragOver={(e) => {
            if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
            e.preventDefault();
            if (!isExpandDrag) setIsExpandDrag(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsExpandDrag(false);
            }
          }}
          onDrop={(e) => {
            const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files');
            setIsExpandDrag(false);
            if (!hasFiles) return;
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) void uploadExpandFile(f);
          }}
          style={{
            background: isExpandDrag ? 'var(--accent-soft)' : 'var(--bg-elevated)',
            border: isExpandDrag ? '1.5px dashed var(--accent)' : '1px solid var(--border-hairline)',
            borderRadius: 18,
            padding: '14px 18px',
            boxShadow: 'var(--shadow-paper)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
            transition: 'background-color 150ms var(--ease-out-expo), border-color 150ms var(--ease-out-expo)',
          }}
          data-testid="course-expand-drop-card"
        >
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer', flex: '1 1 260px' }}
            onClick={() => fileRef.current?.click()}
          >
            <HkUploadBadge size={52} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: isExpandDrag ? 'var(--accent)' : 'var(--ink-primary)' }}>
                {isExpandDrag ? '松开鼠标即可导入讲义并自动扩充课程单元' : '上传材料，扩展这门课程'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                点击或拖入讲义文档，也可在右侧直接输入想补充的专题讲次
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 240px' }}>
            <input
              className="input"
              style={{ borderRadius: 999, height: 36 }}
              placeholder="描述想新增的专题讲次..."
              value={expandNote}
              onChange={(e) => setExpandNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleNoteExpand();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-surface btn-sm"
              disabled={expanding}
              onClick={() => (expandNote.trim() ? handleNoteExpand() : fileRef.current?.click())}
            >
              {expanding ? '处理中…' : expandNote.trim() ? '追加讲次' : '选文件'}
            </button>
          </div>
        </div>

        {errorMsg && <div className="callout-danger hk-stage-swap" style={{ fontSize: 13 }}>{errorMsg}</div>}
        {notice && (
          <div
            className="callout-verified hk-stage-swap"
            style={{
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <span>{notice}</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {undoMastery && (
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ padding: '3px 10px', fontSize: 12 }}
                  onClick={() => void handleUndoMastery()}
                  data-testid="course-mastery-undo-btn"
                >
                  ↶ 撤回
                </button>
              )}
              {noticeLink && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ padding: '3px 11px', fontSize: 12 }}
                  onClick={() => onOpenLinkedTool(noticeLink.kind, noticeLink.id)}
                  data-testid="course-notice-open-btn"
                >
                  立即打开 →
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mastery Legend + Horizontal Path + Next Step CTA */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, fontSize: 12, color: 'var(--ink-muted)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="hk-mastery-dot mastered" style={{ width: 15, height: 15, fontSize: 9 }}>✓</span> 已掌握
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="hk-mastery-dot proficient" style={{ width: 15, height: 15 }} /> 熟练
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="hk-mastery-dot familiar" style={{ width: 15, height: 15 }} /> 熟悉
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="hk-mastery-dot attempted" style={{ width: 15, height: 15 }} /> 已尝试
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span className="hk-mastery-dot" style={{ width: 15, height: 15 }} /> 未开始
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <HkIcon name="quiz" size={14} /> 测验
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {allLectures.map(({ unit, lecture }) => (
              <button
                key={lecture.id}
                type="button"
                title={`单元 ${unit} · ${lecture.title}（${MASTERY_LABEL[lecture.mastery]}，点击切换状态）`}
                aria-label={`切换「${lecture.title}」掌握度（当前：${MASTERY_LABEL[lecture.mastery]}）`}
                className={`hk-mastery-dot ${lecture.mastery}`}
                onClick={() => handleCycleMastery(lecture)}
              >
                {lecture.mastery === 'mastered' ? '✓' : ''}
              </button>
            ))}
          </div>

          {isCourseAllMastered ? (
            <div
              className="callout-verified hk-stage-swap"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}
              data-testid="course-mastered-banner"
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--success)' }}>
                  🎉 已掌握本课程全部 {allLectures.length} 节讲次！
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                  建议通过整卷综合自测检验知识迁移，或打开速查表做结课复盘。
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={generatingCompanion === 'exam'}
                  onClick={() => {
                    if (course.linked_ids?.exam_id) {
                      onOpenLinkedTool('exam', course.linked_ids.exam_id);
                    } else {
                      void handleGenerateCompanion('exam', true);
                    }
                  }}
                >
                  {generatingCompanion === 'exam' ? '正在组卷…' : '开始结课综合测评'}
                </button>
                <button type="button" className="btn btn-surface btn-sm" onClick={onOpenCheatsheet}>
                  整课速查表
                </button>
              </div>
            </div>
          ) : nextStepTarget ? (
            <div>
              <button
                type="button"
                className="hk-pill-control"
                style={{ background: 'var(--bg-elevated)' }}
                onClick={() => onOpenWhiteboard(nextStepTarget.lecture.id)}
              >
                <span>▶</span>
                <span>
                  下一步：单元 {nextStepTarget.unit} · {nextStepTarget.lecture.title}
                </span>
                <span>›</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Unit Lecture Timeline Cards */}
        {activeUnit && (
          <div key={activeUnit.unit_index} className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>第 {activeUnit.unit_index} 单元</div>
                <h2 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 700 }}>{activeUnit.title}</h2>
              </div>
              <button type="button" className="btn btn-surface btn-sm" onClick={onOpenCheatsheet}>
                打开速查表
              </button>
            </div>

            {activeUnit.lectures.map((lec, lIdx) => {
              const isNext = nextStepTarget?.lecture.id === lec.id;
              return (
                <div
                  key={lec.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`进入课堂：讲次 ${lIdx + 1} ${lec.title}`}
                  data-testid={`course-lecture-card-${lec.id}`}
                  onClick={(e) => {
                    if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                    onOpenWhiteboard(lec.id);
                  }}
                  onKeyDown={(e) => {
                    if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenWhiteboard(lec.id);
                    }
                  }}
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 18,
                    padding: '18px 20px',
                    boxShadow: 'var(--shadow-paper)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    cursor: 'pointer',
                    transition: 'border-color 160ms var(--ease-out-expo), box-shadow 160ms var(--ease-out-expo)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 16.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                        讲次 {lIdx + 1}：{lec.title}
                      </div>
                      <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.55 }}>
                        <MathText text={lec.summary} />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      onClick={() =>
                        onAskInstantHelp(`我在学习《${course.title}》的“${lec.title}”，请用直观反例和分步板书给我深入讲解一下。`)
                      }
                    >
                      获取协助
                    </button>
                  </div>

                  {/* Action Sub-row inside lecture card */}
                  <div
                    style={{
                      borderTop: '1px solid var(--border-hairline)',
                      paddingTop: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                        {lec.duration_min} 分钟 · {lec.board_pages?.length || 1} 页板书
                      </span>
                      {isNext && (
                        <span className="badge badge-info" style={{ fontSize: 11 }}>
                          下一个
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ padding: '7px 16px' }}
                        onClick={() => onOpenWhiteboard(lec.id)}
                      >
                        ▶ {lec.mastery === 'unstarted' ? '开始学习' : '继续学习'}
                      </button>

                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        onClick={() => handleOpenQuiz(lec)}
                      >
                        ✎ 练习
                      </button>

                      <button
                        type="button"
                        title={`当前掌握度：${MASTERY_LABEL[lec.mastery]}（点击切换）`}
                        aria-label={`切换「${lec.title}」掌握度（当前：${MASTERY_LABEL[lec.mastery]}）`}
                        className={`hk-mastery-dot ${lec.mastery}`}
                        onClick={() => handleCycleMastery(lec)}
                      >
                        {lec.mastery === 'mastered' ? '✓' : ''}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {course.units.length > 1 && (() => {
              const curPos = course.units.findIndex((u) => u.unit_index === activeUnit.unit_index);
              const prevU = curPos > 0 ? course.units[curPos - 1] : null;
              const nextU = curPos >= 0 && curPos < course.units.length - 1 ? course.units[curPos + 1] : null;
              const switchUnit = (uIdx: number) => {
                setActiveUnitIdx(uIdx);
                document.querySelector<HTMLElement>('.hk-main-column')?.scrollTo?.({ top: 0, behavior: smoothScrollBehavior() });
                window.scrollTo?.({ top: 0, behavior: smoothScrollBehavior() });
              };
              return (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                    paddingTop: 6,
                  }}
                >
                  {prevU ? (
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      onClick={() => switchUnit(prevU.unit_index)}
                      data-testid="course-prev-unit-btn"
                    >
                      ← 上一单元：{prevU.title}
                    </button>
                  ) : (
                    <span />
                  )}
                  {nextU ? (
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      onClick={() => switchUnit(nextU.unit_index)}
                      data-testid="course-next-unit-btn"
                    >
                      下一单元：{nextU.title} →
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </section>

      {/* Course Material Chapter Preview Modal */}
      {previewDocMounted && cachedPreviewDoc && typeof document !== 'undefined' && createPortal(
        <div className={`modal-backdrop ${previewDocPhase}`} onClick={closeDocPreview}>
          <div
            className={`modal-panel ${previewDocPhase}`}
            role="dialog"
            aria-modal="true"
            aria-label={`${cachedPreviewDoc.title} · 资料分章预览`}
            style={{ maxWidth: 660 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                {materials.length > 1 && (() => {
                  const curIdx = materials.findIndex((m) => m.id === cachedPreviewDoc.id);
                  const prevMat = curIdx > 0 ? materials[curIdx - 1] : null;
                  const nextMat = curIdx >= 0 && curIdx < materials.length - 1 ? materials[curIdx + 1] : null;
                  return (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="hk-circle-btn"
                        style={{ width: 28, height: 28 }}
                        disabled={!prevMat || loadingPreviewChunks}
                        title={prevMat ? `上一份：${prevMat.title}` : '已是第一份'}
                        aria-label="上一份参考资料"
                        onClick={() => prevMat && void handleOpenDocPreview(prevMat)}
                        data-testid="course-doc-prev"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="hk-circle-btn"
                        style={{ width: 28, height: 28 }}
                        disabled={!nextMat || loadingPreviewChunks}
                        title={nextMat ? `下一份：${nextMat.title}` : '已是最后一份'}
                        aria-label="下一份参考资料"
                        onClick={() => nextMat && void handleOpenDocPreview(nextMat)}
                        data-testid="course-doc-next"
                      >
                        ›
                      </button>
                    </span>
                  );
                })()}
                <div style={{ minWidth: 0 }}>
                  <span className="badge badge-info">课程参考资料</span>
                  <h2 style={{ margin: '6px 0 0', fontSize: 19, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {cachedPreviewDoc.title}
                  </h2>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const docTitle = cachedPreviewDoc.title;
                    suppressPreviewRestoreRef.current = true;
                    closeDocPreview();
                    onAskInstantHelp(`请结合课程《${course.title}》的参考资料《${docTitle}》帮我梳理核心脉络与易错反例。`);
                  }}
                >
                  围绕此资料提问
                </button>
                <button
                  ref={previewDocCloseBtnRef}
                  type="button"
                  className="hk-collapse-btn"
                  aria-label="关闭资料预览"
                  onClick={closeDocPreview}
                >
                  ✕
                </button>
              </div>
            </div>
            {loadingPreviewChunks ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                正在读取资料章节…
              </div>
            ) : previewChunksError ? (
              <div className="callout-danger hk-stage-swap" style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span>{previewChunksError}</span>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  onClick={() => void handleOpenDocPreview(cachedPreviewDoc)}
                >
                  重试读取
                </button>
              </div>
            ) : previewChunks.length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                暂无分章摘录，可直接点击右上角「围绕此资料提问」深入交流。
              </div>
            ) : (
              <>
                {previewChunks.length > 2 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <div className="hk-input-clear-wrap" style={{ flex: 1 }}>
                      <input
                        className="input"
                        style={{ height: 36, borderRadius: 999, paddingLeft: 14, paddingRight: 32, fontSize: 12.5 }}
                        placeholder={`在本篇 ${previewChunks.length} 个章节中筛选关键词…`}
                        value={previewChunkFilter}
                        onChange={(e) => setPreviewChunkFilter(e.target.value)}
                        data-testid="course-doc-chunk-filter"
                      />
                      {previewChunkFilter && (
                        <button
                          type="button"
                          className="hk-input-clear-btn"
                          aria-label="清空章节筛选"
                          onClick={() => setPreviewChunkFilter('')}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {(() => {
                  const kw = previewChunkFilter.trim().toLowerCase();
                  const visiblePreviewChunks = kw
                    ? previewChunks.filter(
                        (ch) =>
                          cleanSnippet(ch.chapter_title).toLowerCase().includes(kw) ||
                          cleanSnippet(ch.content).toLowerCase().includes(kw)
                      )
                    : previewChunks;
                  if (visiblePreviewChunks.length === 0) {
                    return (
                      <div className="card-compact hk-stage-swap" style={{ textAlign: 'center', padding: '20px 14px' }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                          本篇中未找到包含「{previewChunkFilter.trim()}」的章节
                        </div>
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          style={{ marginTop: 10 }}
                          onClick={() => setPreviewChunkFilter('')}
                        >
                          显示全部章节
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={`${cachedPreviewDoc.id}-${Boolean(kw)}`} className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {kw && (
                        <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                          匹配 {visiblePreviewChunks.length} / {previewChunks.length} 节
                        </div>
                      )}
                      {visiblePreviewChunks.map((ch) => {
                        const cleanedTitle = cleanSnippet(ch.chapter_title);
                        const cleanedBody = cleanSnippet(ch.content);
                        return (
                          <div key={ch.id} className="card-compact">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                              <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)' }}>
                                <MathText text={cleanedTitle} inline highlightQuery={previewChunkFilter} />
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <CopyActionBtn text={`${cleanedTitle}\n${cleanedBody}`} compact />
                                <button
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  style={{ padding: '2px 9px', fontSize: 11.5 }}
                                  onClick={() => {
                                    suppressPreviewRestoreRef.current = true;
                                    closeDocPreview();
                                    onAskInstantHelp(
                                      `我在学习《${course.title}》参考资料《${cachedPreviewDoc.title}》的「${cleanedTitle}」，请帮我深入讲解：\n${cleanedBody.slice(0, 220)}`
                                    );
                                  }}
                                >
                                  围绕此节提问
                                </button>
                              </div>
                            </div>
                            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                              <MathText text={cleanedBody} highlightQuery={previewChunkFilter} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Inline Quick Quiz Modal */}
      {quizMounted && cachedQuizLecture && typeof document !== 'undefined' && createPortal(
        <div className={`modal-backdrop ${quizPhase}`} onClick={closeQuickQuiz}>
          <div
            className={`modal-panel ${quizPhase}`}
            role="dialog"
            aria-modal="true"
            aria-label={`随堂微测 · ${cachedQuizLecture.title}`}
            style={{ maxWidth: 620 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !quizSubmitted) {
                const answered = (cachedQuizLecture.quiz_items || []).filter((it) => Boolean(quizAnswers[it.id])).length;
                if (answered > 0) {
                  e.preventDefault();
                  void handleSubmitQuickQuiz();
                }
                return;
              }
              if (!quizSubmitted && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const targetEl = e.target as HTMLElement | null;
                const tag = targetEl?.tagName?.toLowerCase() || '';
                if (tag === 'input' || tag === 'textarea' || tag === 'select' || targetEl?.isContentEditable) return;
                const keyUpper = e.key.toUpperCase();
                const letterIdx = 'ABCDEF'.indexOf(keyUpper);
                const numIdx = '123456'.indexOf(keyUpper);
                const optIdx = letterIdx !== -1 ? letterIdx : numIdx;
                if (optIdx !== -1) {
                  const qItems = cachedQuizLecture.quiz_items || [];
                  const focusedCardId = targetEl?.closest('[data-quiz-card-id]')?.getAttribute('data-quiz-card-id');
                  const targetQ =
                    (focusedCardId ? qItems.find((it) => it.id === focusedCardId) : undefined) ||
                    qItems.find((it) => !quizAnswers[it.id]) ||
                    (qItems.length === 1 ? qItems[0] : undefined);
                  if (targetQ && targetQ.options[optIdx]) {
                    e.preventDefault();
                    const chosenLetter = targetQ.options[optIdx].trim().charAt(0);
                    setConfirmIncompleteQuiz(false);
                    setQuizAnswers((prev) => ({
                      ...prev,
                      [targetQ.id]: prev[targetQ.id] === chosenLetter ? '' : chosenLetter,
                    }));
                  }
                }
              }
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="badge badge-info">随堂微测</span>
                  {cachedQuizLecture.quiz_items && cachedQuizLecture.quiz_items.length > 0 && (
                    <span className="badge badge-neutral tabular-nums">
                      已答 {cachedQuizLecture.quiz_items.filter((it) => Boolean(quizAnswers[it.id])).length} / {cachedQuizLecture.quiz_items.length} 题
                    </span>
                  )}
                </div>
                <h2 style={{ margin: '6px 0 0', fontSize: 19 }}>{cachedQuizLecture.title}</h2>
              </div>
              <button
                ref={quizCloseBtnRef}
                type="button"
                className="hk-collapse-btn"
                aria-label="关闭随堂微测"
                disabled={submittingQuiz}
                onClick={closeQuickQuiz}
              >
                ✕
              </button>
            </div>

            {!cachedQuizLecture.quiz_items || cachedQuizLecture.quiz_items.length === 0 ? (
              <div style={{ padding: '14px 0 4px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ color: 'var(--ink-muted)', fontSize: 13.5, lineHeight: 1.6 }}>
                  本讲暂无预置随堂小题，可直接一键生成整课配套随堂测验卷，或进入本讲白板课堂现场互动检验。
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={generatingCompanion !== null}
                    onClick={() => {
                      closeQuickQuiz();
                      void handleGenerateCompanion('exam', true);
                    }}
                    data-testid="course-quiz-empty-gen-exam"
                  >
                    ✨ 一键生成配套随堂卷
                  </button>
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    onClick={() => {
                      const lid = cachedQuizLecture.id;
                      closeQuickQuiz();
                      onOpenWhiteboard(lid);
                    }}
                    data-testid="course-quiz-empty-open-wb"
                  >
                    ▶ 进入本讲白板课堂
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {quizSubmitted && (() => {
                  const totalQ = cachedQuizLecture.quiz_items.length;
                  const rightQ = cachedQuizLecture.quiz_items.filter((it) => quizChoiceMatches(quizAnswers[it.id], it.answer)).length;
                  return (
                    <div className={`${rightQ === totalQ ? 'callout-verified' : 'callout-warn'} hk-stage-swap tabular-nums`} style={{ fontSize: 13 }}>
                      <strong>
                        {rightQ === totalQ ? '🎉 全部答对！' : '已完成核对：'}共答对 {rightQ} / {totalQ} 题
                      </strong>
                      <span style={{ marginLeft: 8, color: 'var(--ink-secondary)' }}>已同步更新本讲学习掌握度</span>
                    </div>
                  );
                })()}
                {cachedQuizLecture.quiz_items.map((q, qi) => {
                  const isUnansweredWarn = !quizSubmitted && confirmIncompleteQuiz && !quizAnswers[q.id];
                  const expectedLetter = (q.answer || '').trim().charAt(0).toUpperCase();
                  const selectedLetter = (quizAnswers[q.id] || '').trim().charAt(0).toUpperCase();
                  const isCorrect = quizChoiceMatches(quizAnswers[q.id], q.answer);
                  const errSaveState = quizErrorSavedMap[q.id];
                  return (
                    <div
                      key={q.id}
                      ref={(el) => {
                        quizCardRefs.current[q.id] = el;
                      }}
                      data-quiz-card-id={q.id}
                      tabIndex={-1}
                      className="card-compact"
                      style={
                        isUnansweredWarn
                          ? {
                              borderColor: 'var(--warn)',
                              boxShadow: '0 0 0 2px var(--warn-soft)',
                              transition: 'border-color 180ms var(--ease-out-expo), box-shadow 180ms var(--ease-out-expo)',
                            }
                          : undefined
                      }
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>
                          <MathText text={`${qi + 1}. ${q.question}`} />
                        </div>
                        {isUnansweredWarn && (
                          <span className="badge badge-warn" style={{ flexShrink: 0 }}>
                            待作答
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {q.options.map((opt) => {
                          const letter = opt.trim().charAt(0).toUpperCase();
                          const selected = selectedLetter === letter;
                          const isExpectedOpt = quizSubmitted && Boolean(expectedLetter) && letter === expectedLetter;
                          const isWrongSelectedOpt = quizSubmitted && selected && !isExpectedOpt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              className={`btn ${!quizSubmitted && selected ? 'btn-primary' : 'btn-surface'}`}
                              style={{
                                justifyContent: 'flex-start',
                                borderRadius: 10,
                                padding: '8px 12px',
                                textAlign: 'left',
                                gap: 8,
                                ...(isExpectedOpt
                                  ? {
                                      borderColor: 'var(--success)',
                                      background: 'var(--success-soft)',
                                      color: 'var(--ink-primary)',
                                      opacity: 1,
                                    }
                                  : isWrongSelectedOpt
                                  ? {
                                      borderColor: 'var(--danger)',
                                      background: 'var(--danger-soft)',
                                      color: 'var(--ink-primary)',
                                      opacity: 1,
                                    }
                                  : quizSubmitted
                                  ? { opacity: 0.76 }
                                  : {}),
                              }}
                              disabled={quizSubmitted}
                              data-testid={`course-quiz-opt-${q.id}-${letter}`}
                              onClick={() => {
                                setConfirmIncompleteQuiz(false);
                                setQuizAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: (prev[q.id] || '').toUpperCase() === letter ? '' : letter,
                                }));
                              }}
                            >
                              {isExpectedOpt && (
                                <span style={{ color: 'var(--success)', fontWeight: 800, flexShrink: 0 }} aria-hidden="true">
                                  ✓
                                </span>
                              )}
                              {isWrongSelectedOpt && (
                                <span style={{ color: 'var(--danger)', fontWeight: 800, flexShrink: 0 }} aria-hidden="true">
                                  ✕
                                </span>
                              )}
                              <MathText text={opt} />
                            </button>
                          );
                        })}
                      </div>
                      {quizSubmitted && (
                        <div
                          className={`${isCorrect ? 'callout-verified' : 'callout-warn'} hk-stage-swap`}
                          style={{ marginTop: 10, fontSize: 12.5 }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                            <strong>正确答案：{q.answer}</strong>
                            {!isCorrect && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  style={{ padding: '2px 8px', fontSize: 11.5 }}
                                  onClick={() => {
                                    const chosen = quizAnswers[q.id] || '未作答';
                                    closeQuickQuiz();
                                    onAskInstantHelp(
                                      `我在《${course.title} · ${cachedQuizLecture.title}》随堂微测做错了这道题：\n题目：${q.question}\n选项：${(q.options || []).join(' / ')}\n我的选择：${chosen}，正确答案：${q.answer}。请帮我剖析错因并出一道同类巩固变式。`
                                    );
                                  }}
                                  data-testid={`course-quiz-ask-btn-${q.id}`}
                                >
                                  💬 追问这道题
                                </button>
                                {errSaveState === 'saved' ? (
                                  onOpenErrorBook ? (
                                    <span data-testid={`course-quiz-auto-err-saved-${q.id}`} style={{ display: 'inline-flex' }}>
                                      <button
                                        type="button"
                                        className="btn btn-surface btn-sm"
                                        style={{
                                          padding: '2px 9px',
                                          fontSize: 11.5,
                                          color: 'var(--success)',
                                          borderColor: 'var(--success)',
                                          fontWeight: 600,
                                        }}
                                        onClick={() => {
                                          closeQuickQuiz();
                                          onOpenErrorBook();
                                        }}
                                        data-testid={`course-quiz-open-errorbook-${q.id}`}
                                      >
                                        ✓ 已入错题本 · 查看 →
                                      </button>
                                    </span>
                                  ) : (
                                    <span
                                      className="badge badge-verified"
                                      data-testid={`course-quiz-auto-err-saved-${q.id}`}
                                    >
                                      ✓ 已自动记入错题本
                                    </span>
                                  )
                                ) : errSaveState === 'saving' ? (
                                  <span className="badge badge-neutral">正在记入错题本…</span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-surface btn-sm"
                                    style={{ padding: '2px 8px', fontSize: 11.5 }}
                                    onClick={() => {
                                      void saveQuizItemToErrorBook(cachedQuizLecture, q, quizAnswers[q.id] || '').then((ok) => {
                                        if (ok) onArtifactsChanged?.();
                                      });
                                    }}
                                    data-testid={`course-quiz-retry-err-btn-${q.id}`}
                                  >
                                    + 收入错题本
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          <div style={{ marginTop: 4 }}>
                            <MathText text={q.explanation} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  {!quizSubmitted ? (
                    confirmIncompleteQuiz ? (
                      <div className="hk-inline-confirm" data-testid="course-quiz-incomplete-confirm">
                        <span className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--warn)', fontWeight: 600 }}>
                          还有 {cachedQuizLecture.quiz_items.filter((it) => !quizAnswers[it.id]).length} 题未选，确认直接提交？
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={submittingQuiz}
                          onClick={() => void handleSubmitQuickQuiz(true)}
                        >
                          仍要提交
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setConfirmIncompleteQuiz(false)}
                        >
                          继续作答
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={submittingQuiz || cachedQuizLecture.quiz_items.every((it) => !quizAnswers[it.id])}
                        onClick={() => void handleSubmitQuickQuiz(false)}
                        data-testid="course-quiz-submit-btn"
                      >
                        {cachedQuizLecture.quiz_items.every((it) => !quizAnswers[it.id])
                          ? '请先选择答案'
                          : '提交并更新掌握度'}
                      </button>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-surface"
                        disabled={submittingQuiz}
                        onClick={() => {
                          setQuizAnswers({});
                          setQuizSubmitted(false);
                          setConfirmIncompleteQuiz(false);
                          setQuizErrorSavedMap({});
                        }}
                      >
                        再做一遍
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={submittingQuiz}
                        onClick={closeQuickQuiz}
                      >
                        完成练习
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
