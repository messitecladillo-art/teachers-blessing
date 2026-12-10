import React, { useEffect, useRef, useState } from 'react';
import { apiJson } from '../services/api';
import { CourseLecture, CourseRecord, LectureQuizItem, LectureQuizSubmitResult } from '../types';
import { smoothScrollBehavior, useAnimatedNumber, useAutoDismiss } from '../utils/motion';
import { MathText } from './MathText';
import { IconChatBubble } from './EduIcons';

interface WhiteboardQuizPaneProps {
  courseId: string;
  lecture: CourseLecture;
  subject?: string;
  gradeLevel?: string;
  generatingQuiz: boolean;
  onCourseUpdated: (c: CourseRecord) => void;
  onGenerateQuiz: () => void;
  onJumpToBlock: (blockId: string) => void;
  onBackToBoard: () => void;
  onAskAboutWrongQuiz?: (q: LectureQuizItem, chosenLetter: string, expectedLetter: string) => void;
  onOpenErrorBook?: () => void;
}

const MASTERY_LABEL: Record<string, { text: string; bg: string; fg: string }> = {
  mastered: { text: '已掌握', bg: 'var(--success-soft)', fg: 'var(--success)' },
  proficient: { text: '熟练', bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  familiar: { text: '熟悉中', bg: 'var(--warn-soft)', fg: 'var(--warn)' },
  attempted: { text: '探索中', bg: 'var(--bg-muted)', fg: 'var(--ink-secondary)' },
  unstarted: { text: '未开始', bg: 'var(--bg-subtle)', fg: 'var(--ink-muted)' },
};

const getOptionLetter = (opt: string, oi: number) => {
  const m = String(opt || '').trim().match(/^([A-F])(?=[.、:：\s)\uff09]|$)/i);
  return m ? m[1].toUpperCase() : ['A', 'B', 'C', 'D', 'E', 'F'][oi] || 'A';
};

export const WhiteboardQuizPane: React.FC<WhiteboardQuizPaneProps> = ({
  courseId,
  lecture,
  subject,
  gradeLevel,
  generatingQuiz,
  onCourseUpdated,
  onGenerateQuiz,
  onJumpToBlock,
  onBackToBoard,
  onAskAboutWrongQuiz,
  onOpenErrorBook,
}) => {
  const quizItems = Array.isArray(lecture?.quiz_items) ? lecture.quiz_items : [];
  const lectureTitle = lecture?.title || '当前讲次';
  const storageKey = `ef_wb_quiz_v1_${courseId}_${lecture?.id || 'default'}`;

  const readStoredAnswers = (key: string): Record<string, string> => {
    try {
      const raw = window.sessionStorage.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch {
      return {};
    }
  };

  const clearStoredAnswers = (key: string) => {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  };

  const [answers, setAnswers] = useState<Record<string, string>>(() => readStoredAnswers(storageKey));
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<LectureQuizSubmitResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedErrIds, setSavedErrIds] = useState<Record<string, boolean>>({});
  const [savingErrIds, setSavingErrIds] = useState<Record<string, boolean>>({});
  const [batchSaving, setBatchSaving] = useState(false);
  const [confirmRetake, setConfirmRetake] = useState(false);
  const [confirmIncompleteSubmit, setConfirmIncompleteSubmit] = useState(false);
  const [activeQuizIdx, setActiveQuizIdx] = useState(0);
  const [wrongOnly, setWrongOnly] = useState(false);
  useAutoDismiss(confirmRetake, () => setConfirmRetake(false), 4000);
  useAutoDismiss(confirmIncompleteSubmit, () => setConfirmIncompleteSubmit(false), 4000);
  const { value: animatedScorePct, pulsing: scorePulsing } = useAnimatedNumber(result ? result.score_pct : 0, 460);

  const inFlightErrRef = useRef<Set<string>>(new Set());
  const batchInFlightRef = useRef(false);
  const savedErrRef = useRef<Set<string>>(new Set());
  const qCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    inFlightErrRef.current.clear();
    batchInFlightRef.current = false;
    savedErrRef.current.clear();
    setAnswers(readStoredAnswers(storageKey));
    setResult(null);
    setErrorMsg('');
    setSavedErrIds({});
    setSavingErrIds({});
    setBatchSaving(false);
    setConfirmRetake(false);
    setConfirmIncompleteSubmit(false);
    setActiveQuizIdx(0);
    setWrongOnly(false);
  }, [storageKey]);

  useEffect(() => {
    if (result) return;
    try {
      if (Object.keys(answers).length === 0) {
        window.sessionStorage.removeItem(storageKey);
      } else {
        window.sessionStorage.setItem(storageKey, JSON.stringify(answers));
      }
    } catch {
      /* ignore */
    }
  }, [answers, result, storageKey]);

  useEffect(() => {
    if (!result) return;
    const gradedItems = Array.isArray(result.items) ? result.items : [];
    const hasUngraded = quizItems.some((q) => !gradedItems.some((it) => it.id === q.id));
    if (hasUngraded) {
      setResult(null);
      setWrongOnly(false);
      setSavedErrIds({});
      savedErrRef.current.clear();
    }
  }, [quizItems, result]);

  const badge = MASTERY_LABEL[result?.mastery || lecture?.mastery || 'unstarted'] || MASTERY_LABEL.unstarted;
  const gradedItems = Array.isArray(result?.items) ? result.items : [];
  const anySingleSaving = Object.values(savingErrIds).some(Boolean);

  const wrongPairs = result
    ? quizItems.flatMap((q) => {
        const graded = gradedItems.find((it) => it.id === q.id);
        return graded && !graded.correct ? [{ q, graded }] : [];
      })
    : [];
  const unsavedWrongPairs = wrongPairs.filter(({ q }) => !savedErrIds[q.id]);

  const postErrorBookItem = async (
    q: LectureQuizItem,
    graded: LectureQuizSubmitResult['items'][number]
  ) => {
    const selectedOpt = graded.selected
      ? (q.options || []).find((o, oi) => getOptionLetter(o, oi) === graded.selected.toUpperCase())
      : undefined;
    const myMistake = graded.selected
      ? `随堂检验误选 ${graded.selected}${selectedOpt ? `（${selectedOpt}）` : ''}，正确答案为 ${graded.expected}`
      : `随堂检验未作答，正确答案为 ${graded.expected}`;
    const explanationText = graded.explanation || q.explanation || '';
    const safeTitle = (lecture?.title || '当前讲次').trim() || '当前讲次';
    const keyTakeaway = (
      explanationText || `复盘「${safeTitle}」对应板书要点，正确答案：${graded.expected}`
    ).slice(0, 240);

    await apiJson('/api/tutor/error-book', {
      method: 'POST',
      body: JSON.stringify({
        subject: subject?.trim() || '综合学科',
        grade_level: gradeLevel?.trim() || '通用年级',
        topic_tag: safeTitle.slice(0, 48),
        question_text: String(q.question || '随堂诊断题'),
        my_mistake: myMistake,
        key_takeaway: keyTakeaway,
        solution_json: {
          source: 'whiteboard_quiz',
          course_id: courseId,
          lecture_id: lecture?.id || '',
          options: q.options || [],
          selected: graded.selected,
          final_answer: graded.expected,
          explanation: explanationText,
          related_block_id: graded.related_block_id || q.related_block_id || '',
        },
      }),
    });
  };

  const handleSaveSingleWrong = async (
    q: LectureQuizItem,
    graded: LectureQuizSubmitResult['items'][number]
  ) => {
    if (
      batchInFlightRef.current ||
      inFlightErrRef.current.has(q.id) ||
      savedErrRef.current.has(q.id) ||
      savedErrIds[q.id] ||
      savingErrIds[q.id]
    ) {
      return;
    }
    inFlightErrRef.current.add(q.id);
    setSavingErrIds((prev) => ({ ...prev, [q.id]: true }));
    setErrorMsg('');
    try {
      await postErrorBookItem(q, graded);
      savedErrRef.current.add(q.id);
      setSavedErrIds((prev) => ({ ...prev, [q.id]: true }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加入错题本失败');
    } finally {
      inFlightErrRef.current.delete(q.id);
      setSavingErrIds((prev) => ({ ...prev, [q.id]: false }));
    }
  };

  const handleBatchSaveWrong = async () => {
    if (
      !unsavedWrongPairs.length ||
      batchSaving ||
      batchInFlightRef.current ||
      inFlightErrRef.current.size > 0
    ) {
      return;
    }
    batchInFlightRef.current = true;
    setBatchSaving(true);
    setErrorMsg('');
    try {
      for (const { q, graded } of unsavedWrongPairs) {
        if (savedErrRef.current.has(q.id) || inFlightErrRef.current.has(q.id)) continue;
        inFlightErrRef.current.add(q.id);
        try {
          await postErrorBookItem(q, graded);
          savedErrRef.current.add(q.id);
          setSavedErrIds((prev) => ({ ...prev, [q.id]: true }));
        } finally {
          inFlightErrRef.current.delete(q.id);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '批量收录错题失败');
    } finally {
      batchInFlightRef.current = false;
      setBatchSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!quizItems.length || submitting || !lecture?.id) return;
    setConfirmIncompleteSubmit(false);
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await apiJson<LectureQuizSubmitResult>(
        `/api/courses/${courseId}/lectures/${lecture.id}/quiz-submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      setResult(res);
      setWrongOnly(false);
      clearStoredAnswers(storageKey);
      savedErrRef.current.clear();
      setSavedErrIds({});
      if (res.course) onCourseUpdated(res.course);

      // Automatically record wrong items into Error Book so learners never have to click twice
      const nextGraded = Array.isArray(res.items) ? res.items : [];
      for (const graded of nextGraded) {
        if (!graded.correct) {
          const matchedQ = quizItems.find((x) => x.id === graded.id);
          if (matchedQ && !savedErrRef.current.has(matchedQ.id)) {
            try {
              await postErrorBookItem(matchedQ, graded);
              savedErrRef.current.add(matchedQ.id);
              setSavedErrIds((prev) => ({ ...prev, [matchedQ.id]: true }));
            } catch {
              // allow manual retry button if network fails
            }
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提交批改失败');
    } finally {
      setSubmitting(false);
    }
  };

  const answeredCount = quizItems.filter((q) => Boolean(answers[q.id])).length;
  const unansweredCount = Math.max(0, quizItems.length - answeredCount);

  const toggleOptionAnswer = (qid: string, letter: string) => {
    setConfirmIncompleteSubmit(false);
    setAnswers((prev) => {
      const next = { ...prev };
      if (next[qid] === letter) delete next[qid];
      else next[qid] = letter;
      return next;
    });
  };

  const requestSubmitQuiz = () => {
    if (!quizItems.length || submitting || answeredCount === 0) return;
    if (unansweredCount > 0 && !confirmIncompleteSubmit) {
      setConfirmIncompleteSubmit(true);
      const firstUnanswered = quizItems.find((q) => !answers[q.id]);
      if (firstUnanswered) {
        window.requestAnimationFrame(() => {
          qCardRefs.current[firstUnanswered.id]?.scrollIntoView({
            behavior: smoothScrollBehavior(),
            block: 'center',
          });
        });
      }
      return;
    }
    void handleSubmit();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (typeof document !== 'undefined' && document.querySelector('.modal-backdrop, .drawer-backdrop')) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (!result && !submitting && answeredCount > 0) {
          e.preventDefault();
          requestSubmitQuiz();
        }
        return;
      }
      if (!result && !submitting && quizItems.length >= 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = (target?.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
        const clampedIdx = Math.max(0, Math.min(quizItems.length - 1, activeQuizIdx));
        const activeQ = quizItems[clampedIdx];
        const opts = activeQ?.options || [];
        const keyUp = e.key.toUpperCase();
        const numIdx = /^[1-6]$/.test(keyUp) ? Number(keyUp) - 1 : -1;
        const matchedOptIdx =
          numIdx >= 0 && numIdx < opts.length
            ? numIdx
            : opts.findIndex((opt, oi) => getOptionLetter(opt, oi) === keyUp);
        if (matchedOptIdx >= 0 && activeQ) {
          e.preventDefault();
          const chosenLetter = getOptionLetter(opts[matchedOptIdx], matchedOptIdx);
          const wasSame = answers[activeQ.id] === chosenLetter;
          toggleOptionAnswer(activeQ.id, chosenLetter);
          if (!wasSame && quizItems.length > 1) {
            const nextUnansweredIdx = quizItems.findIndex(
              (item, idx) => idx > clampedIdx && !answers[item.id]
            );
            const fallbackUnansweredIdx =
              nextUnansweredIdx >= 0
                ? nextUnansweredIdx
                : quizItems.findIndex((item, idx) => idx !== clampedIdx && !answers[item.id]);
            if (fallbackUnansweredIdx >= 0) {
              setActiveQuizIdx(fallbackUnansweredIdx);
              const nextQ = quizItems[fallbackUnansweredIdx];
              window.requestAnimationFrame(() => {
                const nextEl = qCardRefs.current[nextQ.id];
                nextEl?.scrollIntoView({
                  behavior: smoothScrollBehavior(),
                  block: 'nearest',
                });
                nextEl?.focus({ preventScroll: true });
              });
            }
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, submitting, answeredCount, unansweredCount, confirmIncompleteSubmit, answers, lecture?.id, quizItems, activeQuizIdx]);

  return (
    <div style={{ maxWidth: 780, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-hairline)',
          borderRadius: 16,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18, color: 'var(--ink-primary)' }}>随堂即时检验 · {lectureTitle}</h3>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: '2px 10px',
                borderRadius: 999,
                background: badge.bg,
                color: badge.fg,
              }}
            >
              {badge.text}
            </span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
            共 {quizItems.length} 道诊断检验题 · 提交后自动判分、记录薄弱点并同步课程掌握度
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-surface btn-sm"
            disabled={generatingQuiz}
            onClick={onGenerateQuiz}
            data-testid="wb-generate-quiz-btn"
          >
            {generatingQuiz ? '正在生成新题…' : '+ 再出一道题'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToBoard}>
            返回板书
          </button>
        </div>
      </div>

      {result && (
        <div
          data-testid="wb-quiz-result-banner"
          className="hk-view-enter"
          style={{
            background: result.score_pct >= 60 ? 'var(--success-soft)' : 'var(--warn-soft)',
            border: '1px solid var(--border-strong)',
            borderRadius: 14,
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            <div className={`mono-num tabular-nums ${scorePulsing ? 'hk-num-pulse' : ''}`} style={{ fontSize: 15, fontWeight: 700, color: result.score_pct >= 60 ? 'var(--success)' : 'var(--warn)' }}>
              本次得分：{animatedScorePct}%（答对 {result.correct_count} / {result.total_count} 题）
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
              本讲掌握度已更新为「{badge.text}」{wrongPairs.length > 0 ? `，${wrongPairs.length} 道错题已自动记入错题本` : ''}。
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {wrongPairs.length > 0 && wrongPairs.length < quizItems.length && (
              <button
                type="button"
                className={`btn btn-sm ${wrongOnly ? 'btn-primary' : 'btn-surface'}`}
                aria-pressed={wrongOnly}
                onClick={() => setWrongOnly((v) => !v)}
                data-testid="wb-quiz-wrong-only-toggle"
              >
                {wrongOnly ? `显示全部 (${quizItems.length})` : `仅看错题 (${wrongPairs.length})`}
              </button>
            )}
            {wrongPairs.length > 0 && unsavedWrongPairs.length === 0 && onOpenErrorBook && (
              <button
                type="button"
                className="btn btn-surface btn-sm"
                onClick={onOpenErrorBook}
                data-testid="wb-open-errorbook-btn"
              >
                查看错题本 →
              </button>
            )}
            {unsavedWrongPairs.length > 0 && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={batchSaving || anySingleSaving}
                onClick={handleBatchSaveWrong}
                data-testid="wb-save-all-err-btn"
              >
                {batchSaving ? '正在收录错题…' : '一键补录错题'}
              </button>
            )}
            {confirmRetake ? (
              <span className="hk-inline-confirm">
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  onClick={() => {
                    savedErrRef.current.clear();
                    clearStoredAnswers(storageKey);
                    setConfirmRetake(false);
                    setResult(null);
                    setAnswers({});
                    setSavedErrIds({});
                    setWrongOnly(false);
                    setActiveQuizIdx(0);
                  }}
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
              >
                重新作答
              </button>
            )}
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="callout-danger" style={{ fontSize: 13 }}>
          {errorMsg}
        </div>
      )}

      {quizItems.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-elevated)',
            border: '1px dashed var(--border-strong)',
            borderRadius: 16,
            padding: '36px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-primary)' }}>本讲暂未配置随堂小题</div>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)', maxWidth: 420 }}>
            点击下方按钮，将结合本讲板书要点马上出一道小题检验掌握情况。
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={generatingQuiz}
            onClick={onGenerateQuiz}
            data-testid="wb-empty-generate-quiz-btn"
          >
            {generatingQuiz ? '正在出题…' : '出一道随堂小题'}
          </button>
        </div>
      ) : (
        <>
          {quizItems.length >= 2 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                padding: '8px 14px',
                borderRadius: 12,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-hairline)',
              }}
              data-testid="wb-quiz-nav-strip"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>题号导航：</span>
                {quizItems.map((navQ, nIdx) => {
                  const navChosen = answers[navQ.id];
                  const navGraded = gradedItems.find((it) => it.id === navQ.id);
                  const isFocused = !result && activeQuizIdx === nIdx;
                  return (
                    <button
                      key={navQ.id}
                      type="button"
                      className={`hk-chip-btn tabular-nums ${isFocused ? 'active' : ''}`}
                      style={{
                        height: 26,
                        padding: '0 9px',
                        fontSize: 11.5,
                        ...(navGraded
                          ? {
                              borderColor: navGraded.correct ? 'var(--success)' : 'var(--danger)',
                              background: navGraded.correct ? 'var(--success-soft)' : 'var(--danger-soft)',
                              color: navGraded.correct ? 'var(--success)' : 'var(--danger)',
                            }
                          : navChosen && !isFocused
                          ? {
                              borderColor: 'var(--accent)',
                              color: 'var(--accent)',
                            }
                          : null),
                      }}
                      onClick={() => {
                        if (wrongOnly && navGraded?.correct) {
                          setWrongOnly(false);
                        }
                        setActiveQuizIdx(nIdx);
                        window.requestAnimationFrame(() => {
                          const el = qCardRefs.current[navQ.id];
                          el?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
                          el?.focus();
                        });
                      }}
                      data-testid={`wb-quiz-nav-${nIdx}`}
                    >
                      Q{nIdx + 1}
                      {navGraded ? (navGraded.correct ? ' ✓' : ' ✕') : navChosen ? ` · ${navChosen}` : ''}
                    </button>
                  );
                })}
              </div>
              {!result && (
                <span style={{ fontSize: 11.5, color: 'var(--ink-faint)' }}>
                  当前聚焦 Q{Math.min(quizItems.length, activeQuizIdx + 1)}（可按 A–D 快捷作答）
                </span>
              )}
            </div>
          )}

          {quizItems.map((q, qi) => {
            const chosen = answers[q.id] || '';
            const graded = gradedItems.find((it) => it.id === q.id);
            const effectiveWrongOnly = Boolean(
              result && wrongOnly && wrongPairs.length > 0 && wrongPairs.length < quizItems.length
            );
            if (effectiveWrongOnly && graded?.correct) return null;
            const isUnansweredWarn = !graded && confirmIncompleteSubmit && !chosen;
            const isActiveCard = !result && quizItems.length >= 2 && activeQuizIdx === qi;
            return (
              <div
                key={q.id}
                ref={(el) => {
                  qCardRefs.current[q.id] = el;
                }}
                tabIndex={!graded ? 0 : undefined}
                data-testid={`wb-quiz-card-${q.id}`}
                data-unanswered={isUnansweredWarn ? 'true' : undefined}
                onFocus={() => setActiveQuizIdx(qi)}
                onClick={() => setActiveQuizIdx(qi)}
                style={{
                  background: 'var(--bg-elevated)',
                  border: `${isUnansweredWarn || isActiveCard ? '1.5px' : '1px'} solid ${
                    graded
                      ? graded.correct
                        ? 'var(--success)'
                        : 'var(--danger)'
                      : isUnansweredWarn
                      ? 'var(--warn)'
                      : isActiveCard
                      ? 'var(--accent)'
                      : 'var(--border-hairline)'
                  }`,
                  borderRadius: 16,
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  outline: 'none',
                  transition: 'border-color 180ms var(--ease-out-expo), box-shadow 180ms var(--ease-out-expo)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--ink-primary)', lineHeight: 1.55 }}>
                    <span className="mono-num" style={{ color: 'var(--accent)', marginRight: 6 }}>
                      Q{qi + 1}.
                    </span>
                    <MathText text={q.question || ''} />
                    {isUnansweredWarn && (
                      <span className="badge badge-warn" style={{ marginLeft: 8, verticalAlign: 'middle' }}>
                        待作答
                      </span>
                    )}
                  </div>
                  {(q.related_block_id || graded?.related_block_id) && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ flexShrink: 0, fontSize: 12 }}
                      onClick={() => onJumpToBlock((graded?.related_block_id || q.related_block_id)!)}
                    >
                      回看对应板书
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
                  {(q.options || []).map((opt, oi) => {
                    const letter = getOptionLetter(opt, oi);
                    const isSelected = chosen === letter;
                    const isExpected = graded && graded.expected === letter;
                    const isWrongSelected = graded && isSelected && !graded.correct;
                    let borderColor = isSelected ? 'var(--accent)' : 'var(--border-hairline)';
                    let bg = isSelected ? 'var(--accent-soft)' : 'var(--bg-subtle)';
                    if (isExpected) {
                      borderColor = 'var(--success)';
                      bg = 'var(--success-soft)';
                    } else if (isWrongSelected) {
                      borderColor = 'var(--danger)';
                      bg = 'var(--danger-soft)';
                    }
                    return (
                      <button
                        key={oi}
                        type="button"
                        disabled={Boolean(graded)}
                        onClick={() => toggleOptionAnswer(q.id, letter)}
                        style={{
                          textAlign: 'left',
                          padding: '10px 14px',
                          borderRadius: 12,
                          border: `1.5px solid ${borderColor}`,
                          background: bg,
                          cursor: graded ? 'default' : 'pointer',
                          fontSize: 13.5,
                          color: 'var(--ink-primary)',
                          fontFamily: 'inherit',
                          transition: 'border-color 0.15s var(--ease-out-expo), background-color 0.15s var(--ease-out-expo), transform 0.1s var(--ease-out-expo)',
                        }}
                      >
                        <MathText text={String(opt ?? '')} />
                      </button>
                    );
                  })}
                </div>

                {graded && (
                  <div
                    className="hk-view-enter"
                    style={{
                      marginTop: 4,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: graded.correct ? 'var(--success-soft)' : 'var(--danger-soft)',
                      fontSize: 13,
                      color: 'var(--ink-secondary)',
                      lineHeight: 1.55,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ color: graded.correct ? 'var(--success)' : 'var(--danger)' }}>
                        {graded.correct ? '✓ 回答正确' : `✗ 正确答案 ${graded.expected}`}
                      </strong>
                      {!graded.correct && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {onAskAboutWrongQuiz && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{
                                padding: '2px 10px',
                                fontSize: 12,
                                color: 'var(--accent)',
                                borderColor: 'var(--border-strong)',
                                background: 'var(--bg-elevated)',
                              }}
                              onClick={() => onAskAboutWrongQuiz(q, graded.selected, graded.expected)}
                              data-testid={`wb-ask-wrong-${q.id}`}
                            >
                              <IconChatBubble size={13} />
                            <span>追问错因</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`btn btn-sm ${savedErrIds[q.id] ? 'btn-surface' : 'btn-ghost'}`}
                            style={{
                              padding: '2px 10px',
                              fontSize: 12,
                              color: savedErrIds[q.id] ? 'var(--success)' : 'var(--danger)',
                              borderColor: savedErrIds[q.id] ? 'var(--success)' : 'var(--danger)',
                              background: 'var(--bg-elevated)',
                            }}
                            disabled={
                              Boolean(
                                savingErrIds[q.id] ||
                                  batchSaving ||
                                  (savedErrIds[q.id] && !onOpenErrorBook)
                              )
                            }
                            onClick={() => {
                              if (savedErrIds[q.id] && onOpenErrorBook) {
                                onOpenErrorBook();
                              } else {
                                void handleSaveSingleWrong(q, graded);
                              }
                            }}
                            data-testid={`wb-save-err-${q.id}`}
                          >
                            {savedErrIds[q.id]
                              ? onOpenErrorBook
                                ? '✓ 已入错题本 · 查看 →'
                                : '✓ 已入错题本'
                              : savingErrIds[q.id]
                              ? '收录中…'
                              : '+ 加入错题本'}
                          </button>
                        </div>
                      )}
                    </div>
                    <div>
                      <MathText text={graded.explanation || q.explanation || ''} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {!result && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <span className="tabular-nums" style={{ fontSize: 12.5, color: unansweredCount > 0 && answeredCount > 0 ? 'var(--warn)' : 'var(--ink-muted)' }}>
                已答 {answeredCount} / {quizItems.length} 题
                {unansweredCount > 0 && answeredCount > 0 ? `（尚有 ${unansweredCount} 题未选）` : ''}
              </span>
              {confirmIncompleteSubmit && unansweredCount > 0 ? (
                <span className="hk-inline-confirm" data-testid="wb-incomplete-submit-confirm">
                  <span style={{ fontSize: 12.5, color: 'var(--warn)', fontWeight: 600 }}>
                    还有 {unansweredCount} 题未作答，直接交卷将按未答计分
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={submitting}
                    onClick={() => void handleSubmit()}
                    data-testid="wb-confirm-partial-submit-btn"
                  >
                    {submitting ? '正在自动批改…' : '仍要交卷'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={submitting}
                    onClick={() => setConfirmIncompleteSubmit(false)}
                  >
                    继续作答
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting || answeredCount === 0}
                  title="快捷键 Ctrl+Enter"
                  onClick={requestSubmitQuiz}
                  data-testid="wb-submit-quiz-btn"
                >
                  {submitting ? '正在自动批改…' : '提交批改并更新掌握度'}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
