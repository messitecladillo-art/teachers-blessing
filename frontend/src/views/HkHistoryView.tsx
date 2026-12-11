import React, { useEffect, useMemo, useState } from 'react';
import { apiJson, handleSafeDownload, resolveApiUrl } from '../services/api';
import { AgentThread, AnalyticsReport, CourseRecord, ErrorBookEntry, ExamRecord, HkRoute, LessonRecord, PptDeck } from '../types';
import { MathText } from '../components/MathText';
import { useAutoDismiss } from '../utils/motion';
import { HkIcon } from '../components/HkAssets';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import { IconDownloadBox, IconEditPen, IconSearchGlass } from '../components/EduIcons';

interface HkHistoryViewProps {
  threads: AgentThread[];
  courses: CourseRecord[];
  onNewChat: () => void;
  onOpenThread: (tid: string) => void;
  onThreadDeleted?: (tid: string) => void;
  onThreadsChanged?: () => void;
  onCourseDeleted?: (courseId: string) => void;
  onArtifactsChanged?: () => void;
  onOpenCourseSpace?: (courseId: string) => void;
  onOpenCourseWhiteboard: (courseId: string, lectureId: string) => void;
  onOpenSpecialist: (route: HkRoute, itemId?: string, viewMode?: 'take' | 'teacher' | 'student') => void;
}

function formatRelativeTimeZh(ts?: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function isNestedActionTarget(target: EventTarget | null): boolean {
  return Boolean((target as HTMLElement | null)?.closest('button, a, input, .hk-inline-confirm, [data-thread-rename-root="true"]'));
}

export const HkHistoryView: React.FC<HkHistoryViewProps> = ({
  threads,
  courses,
  onNewChat,
  onOpenThread,
  onThreadDeleted,
  onThreadsChanged,
  onCourseDeleted,
  onArtifactsChanged,
  onOpenCourseSpace,
  onOpenCourseWhiteboard,
  onOpenSpecialist,
}) => {
  const [subTab, setSubTab] = useState<'chat' | 'courses' | 'teach' | 'exams'>('chat');
  const [teachSubFilter, setTeachSubFilter] = useState<'all' | 'lesson' | 'ppt'>('all');
  const [examSubFilter, setExamSubFilter] = useState<'all' | 'exam' | 'report' | 'error'>('all');
  const [q, setQ] = useState('');
  const [lessons, setLessons] = useState<LessonRecord[]>([]);
  const [decks, setDecks] = useState<PptDeck[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [errors, setErrors] = useState<ErrorBookEntry[]>([]);
  const [reports, setReports] = useState<AnalyticsReport[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [confirmDeleteThreadId, setConfirmDeleteThreadId] = useState<string | null>(null);
  const [deletingThreadId, setDeletingThreadId] = useState<string | null>(null);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const [confirmDeleteErrorId, setConfirmDeleteErrorId] = useState<string | null>(null);
  const [deletingErrorId, setDeletingErrorId] = useState<string | null>(null);
  const [confirmDeleteStudioKey, setConfirmDeleteStudioKey] = useState<string | null>(null);
  const [deletingStudioKey, setDeletingStudioKey] = useState<string | null>(null);
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [threadRenameDraft, setThreadRenameDraft] = useState('');
  const [savingThreadRename, setSavingThreadRename] = useState(false);
  const [historyNotice, setHistoryNotice] = useState('');
  const [historyNoticeSeq, setHistoryNoticeSeq] = useState(0);
  useAutoDismiss(historyNotice, () => setHistoryNotice(''), 3600, historyNoticeSeq);
  useAutoDismiss(
    confirmDeleteThreadId,
    () => {
      if (!deletingThreadId) setConfirmDeleteThreadId(null);
    },
    4000
  );
  useAutoDismiss(
    confirmDeleteCourseId,
    () => {
      if (!deletingCourseId) setConfirmDeleteCourseId(null);
    },
    4000
  );
  useAutoDismiss(
    confirmDeleteErrorId,
    () => {
      if (!deletingErrorId) setConfirmDeleteErrorId(null);
    },
    4000
  );
  useAutoDismiss(
    confirmDeleteStudioKey,
    () => {
      if (!deletingStudioKey) setConfirmDeleteStudioKey(null);
    },
    4000
  );

  const handleDeleteStudioRecord = async (
    kind: 'lesson' | 'ppt' | 'exam' | 'report',
    id: string,
    title: string
  ) => {
    if (deletingStudioKey) return;
    const key = `${kind}:${id}`;
    setDeletingStudioKey(key);
    setLoadError('');
    const endpoint =
      kind === 'lesson'
        ? `/api/lesson/${id}`
        : kind === 'ppt'
        ? `/api/ppt/decks/${id}`
        : kind === 'exam'
        ? `/api/exam/${id}`
        : `/api/analytics/reports/${id}`;
    const labelMap: Record<typeof kind, string> = {
      lesson: '教学教案',
      ppt: '演示课件',
      exam: '试卷记录',
      report: '学情报告',
    };
    try {
      await apiJson(endpoint, { method: 'DELETE' });
      setConfirmDeleteStudioKey(null);
      if (kind === 'lesson') setLessons((prev) => prev.filter((x) => x.id !== id));
      else if (kind === 'ppt') setDecks((prev) => prev.filter((x) => x.id !== id));
      else if (kind === 'exam') setExams((prev) => prev.filter((x) => x.id !== id));
      else setReports((prev) => prev.filter((x) => x.id !== id));
      setHistoryNotice(`✓ 已删除${labelMap[kind]}《${title}》及关联导出文件`);
      setHistoryNoticeSeq((n) => n + 1);
      onArtifactsChanged?.();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : `删除${labelMap[kind]}失败，请稍后重试`);
    } finally {
      setDeletingStudioKey(null);
    }
  };

  const handleDeleteCourse = async (courseId: string, title: string) => {
    if (deletingCourseId) return;
    setDeletingCourseId(courseId);
    setLoadError('');
    try {
      await apiJson(`/api/courses/${courseId}`, { method: 'DELETE' });
      setConfirmDeleteCourseId(null);
      setHistoryNotice(`✓ 已从课程记录中移除《${title}》`);
      setHistoryNoticeSeq((n) => n + 1);
      onCourseDeleted?.(courseId);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '移除课程记录失败，请稍后重试');
    } finally {
      setDeletingCourseId(null);
    }
  };

  const handleDeleteErrorEntry = async (errId: string, topicTag: string) => {
    if (deletingErrorId) return;
    setDeletingErrorId(errId);
    setLoadError('');
    try {
      await apiJson(`/api/tutor/error-book/${errId}`, { method: 'DELETE' });
      setConfirmDeleteErrorId(null);
      setErrors((prev) => prev.filter((x) => x.id !== errId));
      setHistoryNotice(`✓ 已从错题本移除「${topicTag}」`);
      setHistoryNoticeSeq((n) => n + 1);
      onArtifactsChanged?.();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '删除错题记录失败，请稍后重试');
    } finally {
      setDeletingErrorId(null);
    }
  };

  const handleSaveThreadRename = async (t: AgentThread) => {
    const nextTitle = threadRenameDraft.trim();
    if (!nextTitle || savingThreadRename) return;
    if (nextTitle === t.title) {
      setRenamingThreadId(null);
      return;
    }
    setSavingThreadRename(true);
    setLoadError('');
    try {
      await apiJson(`/api/agent/threads/${t.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: nextTitle }),
      });
      setRenamingThreadId(null);
      setHistoryNotice(`✓ 已将对话重命名为《${nextTitle}》`);
      setHistoryNoticeSeq((n) => n + 1);
      onThreadsChanged?.();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '重命名对话失败，请稍后重试');
    } finally {
      setSavingThreadRename(false);
    }
  };

  const handleDeleteThread = async (tid: string, title: string) => {
    if (deletingThreadId) return;
    setDeletingThreadId(tid);
    setLoadError('');
    try {
      await apiJson(`/api/agent/threads/${tid}`, { method: 'DELETE' });
      setConfirmDeleteThreadId(null);
      setHistoryNotice(`✓ 已删除对话记录《${title}》`);
      setHistoryNoticeSeq((n) => n + 1);
      onThreadDeleted?.(tid);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '删除对话记录失败，请稍后重试');
    } finally {
      setDeletingThreadId(null);
    }
  };

  const fetchAllRecords = () => {
    setLoadingRecords(true);
    setLoadError('');
    Promise.all([
      apiJson<{ lessons: LessonRecord[] }>('/api/lesson/list'),
      apiJson<{ decks: PptDeck[] }>('/api/ppt/decks'),
      apiJson<{ exams: ExamRecord[] }>('/api/exam/list'),
      apiJson<{ items: ErrorBookEntry[] }>('/api/tutor/error-book'),
      apiJson<{ reports: AnalyticsReport[] }>('/api/analytics/reports'),
    ])
      .then(([l, p, e, err, r]) => {
        setLessons(l.lessons || []);
        setDecks(p.decks || []);
        setExams(e.exams || []);
        setErrors(err.items || []);
        setReports(r.reports || []);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : '加载归档记录失败，请稍后重试');
      })
      .finally(() => {
        setLoadingRecords(false);
      });
  };

  useEffect(() => {
    fetchAllRecords();
  }, []);

  const qLow = q.trim().toLowerCase();

  const filteredThreads = useMemo(
    () =>
      threads.filter(
        (t) =>
          !qLow ||
          t.title.toLowerCase().includes(qLow) ||
          (t.messages || []).some((m) => (m.content || '').toLowerCase().includes(qLow))
      ),
    [threads, qLow]
  );
  const filteredCourses = useMemo(
    () =>
      courses.filter(
        (c) => !qLow || c.title.toLowerCase().includes(qLow) || c.subject.toLowerCase().includes(qLow)
      ),
    [courses, qLow]
  );
  const filteredDecks = useMemo(
    () =>
      decks.filter(
        (d) => !qLow || d.title.toLowerCase().includes(qLow) || d.subject.toLowerCase().includes(qLow)
      ),
    [decks, qLow]
  );
  const filteredLessons = useMemo(
    () =>
      lessons.filter(
        (l) => !qLow || l.title.toLowerCase().includes(qLow) || l.subject.toLowerCase().includes(qLow)
      ),
    [lessons, qLow]
  );
  const filteredExams = useMemo(
    () =>
      exams.filter(
        (ex) => !qLow || ex.title.toLowerCase().includes(qLow) || ex.subject.toLowerCase().includes(qLow)
      ),
    [exams, qLow]
  );
  const filteredReports = useMemo(
    () =>
      reports.filter(
        (rp) =>
          !qLow ||
          rp.title.toLowerCase().includes(qLow) ||
          (rp.dataset_name || '').toLowerCase().includes(qLow)
      ),
    [reports, qLow]
  );
  const filteredErrors = useMemo(
    () =>
      errors.filter(
        (er) =>
          !qLow ||
          er.topic_tag.toLowerCase().includes(qLow) ||
          er.question_text.toLowerCase().includes(qLow) ||
          er.subject.toLowerCase().includes(qLow) ||
          (er.my_mistake || '').toLowerCase().includes(qLow)
      ),
    [errors, qLow]
  );

  const renderEmptyState = (emptyTitle: string) => (
    <div
      style={{
        border: '1.5px dashed var(--border-strong)',
        borderRadius: 16,
        padding: '44px 24px',
        textAlign: 'center',
        color: 'var(--ink-muted)',
        background: 'var(--bg-paper)',
      }}
    >
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 6 }}>
        {qLow ? `未找到与「${q.trim()}」匹配的记录` : emptyTitle}
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginBottom: 14 }}>
        {qLow ? '请尝试更换搜索词或清空筛选条件' : '可直接点击下方快捷入口立即开始创作或学习'}
      </div>
      {qLow ? (
        <button type="button" className="btn btn-surface btn-sm" onClick={() => setQ('')}>
          清空搜索词
        </button>
      ) : (
        <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {subTab === 'chat' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onNewChat}>
              + 新建对话
            </button>
          )}
          {subTab === 'courses' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenSpecialist('courses')}>
              前往我的课程
            </button>
          )}
          {subTab === 'teach' && (
            <>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenSpecialist('tool_lesson')}>
                编写教案
              </button>
              <button type="button" className="btn btn-surface btn-sm" onClick={() => onOpenSpecialist('tool_ppt')}>
                制作课件
              </button>
            </>
          )}
          {subTab === 'exams' && (
            <>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenSpecialist('tool_exam')}>
                智能组卷
              </button>
              <button type="button" className="btn btn-surface btn-sm" onClick={() => onOpenSpecialist('tool_tutor')}>
                搜题答疑
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="hk-page-wrap">
      <div
        className="paper-folio"
        style={{
          padding: '20px 24px',
          borderRadius: 20,
          marginBottom: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 13,
                background: 'linear-gradient(145deg, var(--accent-soft) 0%, rgba(115, 162, 254, 0.14) 100%)',
                border: '1px solid rgba(59, 79, 125, 0.16)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <HkIcon name="history" size={23} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 23, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2 }}>历史归档</h1>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                统一检索并管理历史问答会话、白板课程、教案课件、测验试卷与脱敏学情档案
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-primary" onClick={onNewChat} style={{ padding: '8px 18px' }}>
            + 新建对话
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--border-hairline)',
          }}
        >
          <LiquidSegmentedTabs<'chat' | 'courses' | 'teach' | 'exams'>
            ariaLabel="历史归档分类"
            size="md"
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: 'chat', label: `对话 (${filteredThreads.length})` },
              { value: 'courses', label: `白板课堂 (${filteredCourses.length})` },
              {
                value: 'teach',
                label: `教案与课件 (${loadingRecords && decks.length + lessons.length === 0 ? '…' : filteredLessons.length + filteredDecks.length})`,
              },
              {
                value: 'exams',
                label: `试卷与学情 (${loadingRecords && exams.length + errors.length + reports.length === 0 ? '…' : filteredExams.length + filteredErrors.length + filteredReports.length})`,
                testId: 'history-tab-exams',
              },
            ]}
          />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minWidth: 240,
              flex: '0 1 300px',
              height: 38,
              padding: '0 12px',
              borderRadius: 999,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <IconSearchGlass size={15} color="var(--ink-muted)" />
            <input
              style={{
                flex: 1,
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                fontSize: 13,
                color: 'var(--ink-primary)',
                fontFamily: 'inherit',
              }}
              placeholder="搜索对话或教学档案..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && q && !e.nativeEvent.isComposing) {
                  e.stopPropagation();
                  setQ('');
                }
              }}
            />
            {q && (
              <button
                type="button"
                aria-label="清空搜索词"
                onClick={() => setQ('')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--ink-muted)',
                  cursor: 'pointer',
                  fontSize: 15,
                  padding: '0 2px',
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>

      {loadError && (
        <div className="callout-danger hk-stage-swap" style={{ marginBottom: 16, fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span>{loadError}</span>
          <button type="button" className="btn btn-surface btn-sm" onClick={fetchAllRecords}>
            重新加载
          </button>
        </div>
      )}

      {historyNotice && (
        <div className="callout-verified hk-stage-swap" style={{ marginBottom: 16, fontSize: 12.5 }} data-testid="history-notice-banner">
          {historyNotice}
        </div>
      )}

      <div key={`${subTab}-${Boolean(qLow)}`} className="hk-stage-swap">

      {subTab === 'chat' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredThreads.map((t) => (
            <div
              key={t.id}
              className="paper-folio"
              role="button"
              tabIndex={0}
              onClick={(e) => {
                if (renamingThreadId === t.id || isNestedActionTarget(e.target)) return;
                onOpenThread(t.id);
              }}
              onKeyDown={(e) => {
                if (renamingThreadId === t.id || isNestedActionTarget(e.target)) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenThread(t.id);
                }
              }}
              style={{
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                cursor: 'pointer',
              }}
              data-testid={`history-thread-card-${t.id}`}
            >
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                {renamingThreadId === t.id ? (
                  <div
                    data-thread-rename-root="true"
                    className="hk-stage-swap"
                    style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      className="input"
                      autoFocus
                      value={threadRenameDraft}
                      style={{ height: 30, fontSize: 13.5, fontWeight: 700, flex: '1 1 180px' }}
                      onChange={(e) => setThreadRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          void handleSaveThreadRename(t);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setRenamingThreadId(null);
                        }
                      }}
                      data-testid={`history-rename-input-${t.id}`}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!threadRenameDraft.trim() || savingThreadRename}
                      onClick={() => void handleSaveThreadRename(t)}
                      data-testid={`history-rename-save-${t.id}`}
                    >
                      {savingThreadRename ? '保存中…' : '保存'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={savingThreadRename}
                      onClick={() => setRenamingThreadId(null)}
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                    <MathText inline text={t.title} highlightQuery={q} />
                  </div>
                )}
                <div className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                  状态：{t.status === 'completed' ? '已完成' : '可继续追问'}
                  {(t.messages?.length || 0) > 0 ? ` · ${t.messages!.length} 条消息` : ''}
                  {formatRelativeTimeZh(t.updated_at || t.created_at) ? ` · ${formatRelativeTimeZh(t.updated_at || t.created_at)}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenThread(t.id);
                  }}
                >
                  打开会话 →
                </button>
                {renamingThreadId !== t.id && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteThreadId(null);
                      setThreadRenameDraft(t.title);
                      setRenamingThreadId(t.id);
                    }}
                    data-testid={`history-rename-thread-${t.id}`}
                  >
                    <IconEditPen size={12} /> 重命名
                  </button>
                )}
                {confirmDeleteThreadId === t.id ? (
                  <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      disabled={deletingThreadId === t.id}
                      onClick={() => void handleDeleteThread(t.id, t.title)}
                      data-testid={`history-confirm-delete-${t.id}`}
                    >
                      {deletingThreadId === t.id ? '删除中…' : '确认删除'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmDeleteThreadId(null)}
                    >
                      取消
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: 'var(--seal)' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingThreadId(null);
                      setConfirmDeleteThreadId(t.id);
                    }}
                    data-testid={`history-delete-thread-${t.id}`}
                  >
                    删除
                  </button>
                )}
              </div>
            </div>
          ))}
          {filteredThreads.length === 0 && renderEmptyState('暂无历史对话记录')}
        </div>
      )}

      {subTab === 'courses' &&
        (filteredCourses.length === 0 ? (
          renderEmptyState('暂无白板课堂学习记录')
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {filteredCourses.map((c) => {
              const lid = c.last_lecture_id || c.units?.[0]?.lectures?.[0]?.id || '';
              const openCardCourse = () => {
                if (lid) onOpenCourseWhiteboard(c.id, lid);
                else onOpenCourseSpace?.(c.id);
              };
              return (
                <div
                  key={c.id}
                  className="paper-folio"
                  role="button"
                  tabIndex={0}
                  style={{ padding: 16, cursor: 'pointer' }}
                  onClick={(e) => {
                    if (isNestedActionTarget(e.target)) return;
                    openCardCourse();
                  }}
                  onKeyDown={(e) => {
                    if (isNestedActionTarget(e.target)) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openCardCourse();
                    }
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                    <MathText inline text={c.subject} highlightQuery={q} />
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>
                    <MathText inline text={c.title} highlightQuery={q} />
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 6 }}>进度 {c.progress_pct}%</div>
                  <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCardCourse();
                      }}
                    >
                      恢复白板课堂
                    </button>
                    {onOpenCourseSpace && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenCourseSpace(c.id);
                        }}
                      >
                        进入课程空间
                      </button>
                    )}
                    {confirmDeleteCourseId === c.id ? (
                      <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          disabled={deletingCourseId === c.id}
                          onClick={() => void handleDeleteCourse(c.id, c.title)}
                          data-testid={`history-confirm-delete-course-${c.id}`}
                        >
                          {deletingCourseId === c.id ? '移除中…' : '确认移除'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setConfirmDeleteCourseId(null)}
                        >
                          取消
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--seal)', marginLeft: 'auto' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteCourseId(c.id);
                        }}
                        data-testid={`history-delete-course-${c.id}`}
                      >
                        移除
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {subTab === 'teach' && (
        <>
          <div
            role="tablist"
            aria-label="教案与课件细分类型"
            data-testid="history-teach-subfilter"
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}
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
            {(
              [
                { id: 'all', label: `全部 (${filteredLessons.length + filteredDecks.length})` },
                { id: 'lesson', label: `教学教案 (${filteredLessons.length})` },
                { id: 'ppt', label: `演示课件 (${filteredDecks.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={teachSubFilter === opt.id}
                tabIndex={teachSubFilter === opt.id ? 0 : -1}
                className={`hk-chip-btn tabular-nums ${teachSubFilter === opt.id ? 'active' : ''}`}
                style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                onClick={() => setTeachSubFilter(opt.id)}
                data-testid={`history-teach-subfilter-${opt.id}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {loadingRecords && decks.length + lessons.length === 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
              {[0, 1, 2].map((k) => (
                <div key={k} className="paper-folio" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ width: 92, height: 18, borderRadius: 999, background: 'var(--bg-subtle)' }} />
                  <div style={{ width: '72%', height: 20, borderRadius: 4, background: 'var(--bg-subtle)' }} />
                  <div style={{ width: '48%', height: 14, borderRadius: 4, background: 'var(--bg-subtle)' }} />
                </div>
              ))}
            </div>
          ) : (() => {
            const visDecks = teachSubFilter === 'all' || teachSubFilter === 'ppt' ? filteredDecks : [];
            const visLessons = teachSubFilter === 'all' || teachSubFilter === 'lesson' ? filteredLessons : [];
            if (visDecks.length + visLessons.length === 0) {
              if (teachSubFilter !== 'all' && filteredDecks.length + filteredLessons.length > 0) {
                return (
                  <div className="paper-folio hk-stage-swap" style={{ padding: '32px 20px', textAlign: 'center' }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 8 }}>
                      当前子分类暂无匹配记录
                    </div>
                    <button type="button" className="btn btn-surface btn-sm" onClick={() => setTeachSubFilter('all')}>
                      显示全部类型
                    </button>
                  </div>
                );
              }
              return renderEmptyState('暂无教案与演示课件记录');
            }
            return (
              <div key={teachSubFilter} className="hk-stage-swap" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {visDecks.map((d) => {
                  const delKey = `ppt:${d.id}`;
                  return (
                    <div
                      key={d.id}
                      className="paper-folio"
                      role="button"
                      tabIndex={0}
                      style={{ padding: 16, cursor: 'pointer' }}
                      onClick={(e) => {
                        if (isNestedActionTarget(e.target)) return;
                        onOpenSpecialist('tool_ppt', d.id);
                      }}
                      onKeyDown={(e) => {
                        if (isNestedActionTarget(e.target)) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenSpecialist('tool_ppt', d.id);
                        }
                      }}
                      data-testid={`history-deck-card-${d.id}`}
                    >
                      <span className="badge badge-info">演示课件 · {d.slides.length} 页</span>
                      <div style={{ fontSize: 15.5, fontWeight: 700, marginTop: 8 }}>
                        <MathText inline text={d.title} highlightQuery={q} />
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                        <MathText inline text={`${d.subject} · ${d.grade_level}`} highlightQuery={q} />
                      </div>
                      <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSpecialist('tool_ppt', d.id);
                            }}
                          >
                            打开课件编辑器
                          </button>
                          {d.pptx_artifact_id && (
                            <a
                              href={resolveApiUrl(`/api/artifacts/${d.pptx_artifact_id}/download?format=pdf`)}
                              download
                              className="btn btn-surface btn-sm"
                              style={{ textDecoration: 'none' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSafeDownload(e, `/api/artifacts/${d.pptx_artifact_id}/download?format=pdf`, `${d.title}.pdf`);
                              }}
                              data-testid={`history-download-${delKey}`}
                            >
                              <IconDownloadBox size={13} /> 下载 PDF
                            </a>
                          )}
                        </div>
                        {confirmDeleteStudioKey === delKey ? (
                          <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deletingStudioKey === delKey}
                              onClick={() => void handleDeleteStudioRecord('ppt', d.id, d.title)}
                              data-testid={`history-confirm-delete-deck-${d.id}`}
                            >
                              {deletingStudioKey === delKey ? '删除中…' : '确认删除'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmDeleteStudioKey(null)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--seal)' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteStudioKey(delKey);
                            }}
                            data-testid={`history-delete-deck-${d.id}`}
                          >
                            删除
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {visLessons.map((l) => {
                  const delKey = `lesson:${l.id}`;
                  return (
                    <div
                      key={l.id}
                      className="paper-folio"
                      role="button"
                      tabIndex={0}
                      style={{ padding: 16, cursor: 'pointer' }}
                      onClick={(e) => {
                        if (isNestedActionTarget(e.target)) return;
                        onOpenSpecialist('tool_lesson', l.id);
                      }}
                      onKeyDown={(e) => {
                        if (isNestedActionTarget(e.target)) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenSpecialist('tool_lesson', l.id);
                        }
                      }}
                      data-testid={`history-lesson-card-${l.id}`}
                    >
                      <span className="badge badge-verified">教学教案 · {l.lesson_type}</span>
                      <div style={{ fontSize: 15.5, fontWeight: 700, marginTop: 8 }}>
                        <MathText inline text={l.title} highlightQuery={q} />
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                        <MathText inline text={`${l.subject} · ${l.grade_level}`} highlightQuery={q} />
                      </div>
                      <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSpecialist('tool_lesson', l.id);
                            }}
                          >
                            打开教案编辑器
                          </button>
                          {l.artifact_id && (
                            <a
                              href={resolveApiUrl(`/api/artifacts/${l.artifact_id}/download?format=pdf`)}
                              download
                              className="btn btn-surface btn-sm"
                              style={{ textDecoration: 'none' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSafeDownload(e, `/api/artifacts/${l.artifact_id}/download?format=pdf`, `${l.title}.pdf`);
                              }}
                              data-testid={`history-download-${delKey}`}
                            >
                              <IconDownloadBox size={13} /> 下载 PDF
                            </a>
                          )}
                        </div>
                        {confirmDeleteStudioKey === delKey ? (
                          <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deletingStudioKey === delKey}
                              onClick={() => void handleDeleteStudioRecord('lesson', l.id, l.title)}
                              data-testid={`history-confirm-delete-lesson-${l.id}`}
                            >
                              {deletingStudioKey === delKey ? '删除中…' : '确认删除'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmDeleteStudioKey(null)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--seal)' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteStudioKey(delKey);
                            }}
                            data-testid={`history-delete-lesson-${l.id}`}
                          >
                            删除
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </>
      )}

      {subTab === 'exams' && (
        <>
          <div
            role="tablist"
            aria-label="试卷与学情细分类型"
            data-testid="history-exams-subfilter"
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}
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
            {(
              [
                { id: 'all', label: `全部 (${filteredExams.length + filteredReports.length + filteredErrors.length})` },
                { id: 'exam', label: `试卷 (${filteredExams.length})` },
                { id: 'report', label: `学情诊断 (${filteredReports.length})` },
                { id: 'error', label: `错题记录 (${filteredErrors.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={examSubFilter === opt.id}
                tabIndex={examSubFilter === opt.id ? 0 : -1}
                className={`hk-chip-btn tabular-nums ${examSubFilter === opt.id ? 'active' : ''}`}
                style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                onClick={() => setExamSubFilter(opt.id)}
                data-testid={`history-subfilter-${opt.id}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {loadingRecords && exams.length + reports.length + errors.length === 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
              {[0, 1, 2].map((k) => (
                <div key={k} className="paper-folio" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ width: 92, height: 18, borderRadius: 999, background: 'var(--bg-subtle)' }} />
                  <div style={{ width: '72%', height: 20, borderRadius: 4, background: 'var(--bg-subtle)' }} />
                  <div style={{ width: '48%', height: 14, borderRadius: 4, background: 'var(--bg-subtle)' }} />
                </div>
              ))}
            </div>
          ) : (() => {
            const visExams = examSubFilter === 'all' || examSubFilter === 'exam' ? filteredExams : [];
            const visReports = examSubFilter === 'all' || examSubFilter === 'report' ? filteredReports : [];
            const visErrors = examSubFilter === 'all' || examSubFilter === 'error' ? filteredErrors : [];
            if (visExams.length + visReports.length + visErrors.length === 0) {
              if (examSubFilter !== 'all' && filteredExams.length + filteredReports.length + filteredErrors.length > 0) {
                return (
                  <div className="paper-folio hk-stage-swap" style={{ padding: '32px 20px', textAlign: 'center' }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 8 }}>
                      当前子分类暂无匹配记录
                    </div>
                    <button type="button" className="btn btn-surface btn-sm" onClick={() => setExamSubFilter('all')}>
                      显示全部类型
                    </button>
                  </div>
                );
              }
              return renderEmptyState('暂无试卷、错题与学情诊断记录');
            }
            return (
              <div key={examSubFilter} className="hk-stage-swap" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {visExams.map((ex) => {
                  const delKey = `exam:${ex.id}`;
                  return (
                  <div
                    key={ex.id}
                    className="paper-folio"
                    role="button"
                    tabIndex={0}
                    style={{ padding: 16, cursor: 'pointer' }}
                    onClick={(e) => {
                      if (isNestedActionTarget(e.target)) return;
                      onOpenSpecialist('tool_exam', ex.id, 'take');
                    }}
                    onKeyDown={(e) => {
                      if (isNestedActionTarget(e.target)) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenSpecialist('tool_exam', ex.id, 'take');
                      }
                    }}
                  >
                    <span className="badge badge-info">试卷 · {ex.exam.questions.length} 题</span>
                    <div style={{ fontSize: 15.5, fontWeight: 700, marginTop: 8 }}>
                      <MathText inline text={ex.title} highlightQuery={q} />
                    </div>
                    <div className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                      <MathText inline text={ex.subject} highlightQuery={q} /> · 满分 {ex.exam.total_score} 分
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSpecialist('tool_exam', ex.id, 'take');
                          }}
                          data-testid={`history-exam-take-${ex.id}`}
                        >
                          开始在线作答
                        </button>
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSpecialist('tool_exam', ex.id, 'teacher');
                          }}
                          data-testid={`history-exam-teacher-${ex.id}`}
                        >
                          查看解析卷
                        </button>
                        {ex.student_artifact_id && (
                          <a
                            href={resolveApiUrl(`/api/artifacts/${ex.student_artifact_id}/download?format=pdf`)}
                            download
                            className="btn btn-surface btn-sm"
                            style={{ textDecoration: 'none' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSafeDownload(e, `/api/artifacts/${ex.student_artifact_id}/download?format=pdf`, `${ex.title}_学生卷.pdf`);
                            }}
                            data-testid={`history-download-${delKey}`}
                          >
                            <IconDownloadBox size={13} /> 下载 PDF
                          </a>
                        )}
                      </div>
                      {confirmDeleteStudioKey === delKey ? (
                        <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            disabled={deletingStudioKey === delKey}
                            onClick={() => void handleDeleteStudioRecord('exam', ex.id, ex.title)}
                            data-testid={`history-confirm-delete-exam-${ex.id}`}
                          >
                            {deletingStudioKey === delKey ? '删除中…' : '确认删除'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmDeleteStudioKey(null)}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--seal)' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteStudioKey(delKey);
                          }}
                          data-testid={`history-delete-exam-${ex.id}`}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
                {visReports.map((rp) => {
                  const delKey = `report:${rp.id}`;
                  return (
                  <div
                    key={rp.id}
                    className="paper-folio"
                    role="button"
                    tabIndex={0}
                    style={{ padding: 16, cursor: 'pointer' }}
                    onClick={(e) => {
                      if (isNestedActionTarget(e.target)) return;
                      onOpenSpecialist('tool_analytics', rp.id);
                    }}
                    onKeyDown={(e) => {
                      if (isNestedActionTarget(e.target)) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenSpecialist('tool_analytics', rp.id);
                      }
                    }}
                  >
                    <span className="badge badge-verified">学情脱敏报告</span>
                    <div style={{ fontSize: 15.5, fontWeight: 700, marginTop: 8 }}>
                      <MathText inline text={rp.title} highlightQuery={q} />
                    </div>
                    <div className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                      样本 {rp.stats.student_count} 人 · 均分 {rp.stats.summary.mean}
                    </div>
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-surface btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSpecialist('tool_analytics', rp.id);
                          }}
                        >
                          查看学情看板
                        </button>
                        {rp.artifact_id && (
                          <a
                            href={resolveApiUrl(`/api/artifacts/${rp.artifact_id}/download?format=pdf`)}
                            download
                            className="btn btn-surface btn-sm"
                            style={{ textDecoration: 'none' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSafeDownload(e, `/api/artifacts/${rp.artifact_id}/download?format=pdf`, `${rp.title}.pdf`);
                            }}
                            data-testid={`history-download-${delKey}`}
                          >
                            <IconDownloadBox size={13} /> 下载 PDF
                          </a>
                        )}
                      </div>
                      {confirmDeleteStudioKey === delKey ? (
                        <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            disabled={deletingStudioKey === delKey}
                            onClick={() => void handleDeleteStudioRecord('report', rp.id, rp.title)}
                            data-testid={`history-confirm-delete-report-${rp.id}`}
                          >
                            {deletingStudioKey === delKey ? '删除中…' : '确认删除'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmDeleteStudioKey(null)}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--seal)' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteStudioKey(delKey);
                          }}
                          data-testid={`history-delete-report-${rp.id}`}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
                {visErrors.map((er) => (
                  <div
                    key={er.id}
                    className="paper-folio"
                    role="button"
                    tabIndex={0}
                    style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', cursor: 'pointer' }}
                    onClick={(e) => {
                      if (isNestedActionTarget(e.target)) return;
                      onOpenSpecialist('tool_tutor', er.id);
                    }}
                    onKeyDown={(e) => {
                      if (isNestedActionTarget(e.target)) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenSpecialist('tool_tutor', er.id);
                      }
                    }}
                  >
                    <div>
                      <span className={`badge ${er.mastery_level >= 3 ? 'badge-verified' : er.mastery_level === 2 ? 'badge-info' : 'badge-warn'}`}>
                        错题本 · {er.mastery_level >= 3 ? '已掌握' : er.mastery_level === 2 ? '较熟悉' : '待巩固'}
                      </span>
                      <div style={{ fontSize: 15, fontWeight: 700, marginTop: 8, color: 'var(--ink-primary)' }}>
                        <MathText inline text={er.topic_tag} highlightQuery={q} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
                        <MathText inline text={`${er.subject} · ${er.grade_level}`} highlightQuery={q} />
                      </div>
                      <div
                        style={{
                          fontSize: 12.5,
                          color: 'var(--ink-secondary)',
                          marginTop: 6,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        <MathText text={er.question_text} inline highlightQuery={q} />
                      </div>
                    </div>
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSpecialist('tool_tutor', er.id);
                        }}
                        data-testid={`history-open-error-${er.id}`}
                      >
                        打开错题本复盘
                      </button>
                      {confirmDeleteErrorId === er.id ? (
                        <span className="hk-inline-confirm" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            disabled={deletingErrorId === er.id}
                            onClick={() => void handleDeleteErrorEntry(er.id, er.topic_tag)}
                            data-testid={`history-confirm-delete-error-${er.id}`}
                          >
                            {deletingErrorId === er.id ? '删除中…' : '确认删除'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmDeleteErrorId(null)}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--seal)' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteErrorId(er.id);
                          }}
                          data-testid={`history-delete-error-${er.id}`}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </>
      )}
      </div>
    </div>
  );
};
