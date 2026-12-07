import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiJson, handleSafeDownload, resolveApiUrl } from '../services/api';
import { CalendarTaskItem, LearnerWeakTopic, StudyPlanRecord } from '../types';
import { HkIcon } from '../components/HkAssets';
import { useAutoDismiss } from '../utils/motion';

interface HkLearningFeedViewProps {
  onStartRemediationExam: (examId: string) => void;
  onArtifactsChanged?: () => void;
}

const WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const MONTHS_ZH = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

function formatIsoDate(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export const HkLearningFeedView: React.FC<HkLearningFeedViewProps> = ({
  onStartRemediationExam,
  onArtifactsChanged,
}) => {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-indexed
  const [selectedDay, setSelectedDay] = useState(today.getDate());
  const [taskTab, setTaskTab] = useState<'confirmed' | 'pending'>('confirmed');
  const [calRange, setCalRange] = useState<'month' | 'week'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'week' : 'month'
  );

  const [calendarTasks, setCalendarTasks] = useState<CalendarTaskItem[]>([]);
  const [plans, setPlans] = useState<StudyPlanRecord[]>([]);
  const [weakTopics, setWeakTopics] = useState<LearnerWeakTopic[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskMinutes, setNewTaskMinutes] = useState(30);
  const [addingTask, setAddingTask] = useState(false);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [remediatingKey, setRemediatingKey] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [undoTaskInfo, setUndoTaskInfo] = useState<{ id: string; title: string } | null>(null);
  const [undoTaskSeq, setUndoTaskSeq] = useState(0);
  const [planTopic, setPlanTopic] = useState('导数单调性与含参极值');
  const [feedNotice, setFeedNotice] = useState('');
  const [feedNoticeSeq, setFeedNoticeSeq] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const calCellRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingFocusIsoRef = useRef<string | null>(null);
  const togglingTaskIdsRef = useRef<Set<string>>(new Set());
  useAutoDismiss(feedNotice, () => setFeedNotice(''), 3600, feedNoticeSeq);
  useAutoDismiss(confirmDeleteTaskId || '', () => setConfirmDeleteTaskId(null), 4000);
  useAutoDismiss(undoTaskInfo?.id || '', () => setUndoTaskInfo(null), 4000, undoTaskSeq);

  const loadFeed = async () => {
    try {
      const [tRes, pRes, mRes] = await Promise.all([
        apiJson<{ tasks: CalendarTaskItem[] }>('/api/tutor/calendar-tasks'),
        apiJson<{ plans: StudyPlanRecord[] }>('/api/tutor/study-plans'),
        apiJson<{ weak_topics: LearnerWeakTopic[] }>('/api/agent/memory'),
      ]);
      setCalendarTasks(tRes.tasks || []);
      setPlans(pRes.plans || []);
      setWeakTopics(mRes.weak_topics || []);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    loadFeed();
  }, []);

  const todayIso = formatIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
  const selectedIso = formatIsoDate(viewYear, viewMonth, selectedDay);
  const isViewingNonToday =
    selectedIso !== todayIso || viewMonth !== today.getMonth() || viewYear !== today.getFullYear();

  const jumpToToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDay(now.getDate());
  };

  const handleAddTask = async () => {
    const titleVal = newTaskTitle.trim();
    if (!titleVal || addingTask) return;
    setAddingTask(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ task: CalendarTaskItem }>('/api/tutor/calendar-tasks', {
        method: 'POST',
        body: JSON.stringify({
          date_str: selectedIso,
          title: titleVal,
          minutes: newTaskMinutes,
        }),
      });
      if (res.task) {
        setCalendarTasks((prev) => [...prev, res.task]);
        setNewTaskTitle('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '添加待办失败，请稍后重试');
    } finally {
      setAddingTask(false);
    }
  };

  const toggleTaskDone = async (task: CalendarTaskItem, isUndo = false) => {
    if (togglingTaskIdsRef.current.has(task.id)) return;
    togglingTaskIdsRef.current.add(task.id);
    const nextDone = !task.completed;
    setErrorMsg('');
    if (nextDone && !isUndo) {
      setUndoTaskInfo({ id: task.id, title: task.title });
      setUndoTaskSeq((n) => n + 1);
    } else if (undoTaskInfo?.id === task.id) {
      setUndoTaskInfo(null);
    }
    setCalendarTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: nextDone } : t)));
    try {
      const res = await apiJson<{ task: CalendarTaskItem }>(`/api/tutor/calendar-tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed: nextDone }),
      });
      if (res.task) {
        setCalendarTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      }
    } catch (err) {
      if (nextDone && !isUndo) setUndoTaskInfo(null);
      setCalendarTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: task.completed } : t)));
      setErrorMsg(err instanceof Error ? err.message : '更新任务状态失败');
    } finally {
      togglingTaskIdsRef.current.delete(task.id);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setErrorMsg('');
    if (undoTaskInfo?.id === taskId) setUndoTaskInfo(null);
    try {
      await apiJson(`/api/tutor/calendar-tasks/${taskId}`, { method: 'DELETE' });
      setCalendarTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除待办失败');
    }
  };

  const handleGeneratePlan = async () => {
    if (creatingPlan) return;
    setCreatingPlan(true);
    setErrorMsg('');
    try {
      const customTopic = planTopic.trim();
      const weakNames = weakTopics.map((w) => w.topic_tag);
      const topics = customTopic
        ? [customTopic, ...weakNames.filter((t) => t !== customTopic)].slice(0, 3)
        : weakNames.length
        ? weakNames.slice(0, 3)
        : ['核心专题强化'];
      await apiJson('/api/tutor/study-plans', {
        method: 'POST',
        body: JSON.stringify({
          title: `${customTopic || topics[0] || '阶段复习'} · 7日计划`,
          goal: `系统巩固${topics.join('、')}`,
          weak_topics: topics,
          daily_minutes: 35,
        }),
      });
      await loadFeed();
      onArtifactsChanged?.();
      setTaskTab('confirmed');
      jumpToToday();
      setFeedNotice('✓ 已生成 7 日学习计划并排入日历');
      setFeedNoticeSeq((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成 7 日计划失败');
    } finally {
      setCreatingPlan(false);
    }
  };

  const handleQuickRemediation = async (targetTopics?: string[]) => {
    if (remediatingKey) return;
    const lockKey = targetTopics && targetTopics.length === 1 ? targetTopics[0] : 'all';
    const chosen =
      targetTopics && targetTopics.length > 0
        ? targetTopics
        : weakTopics.slice(0, 3).map((w) => w.topic_tag);
    setRemediatingKey(lockKey);
    setErrorMsg('');
    try {
      const res = await apiJson<{ exam_record?: { id: string }; exam_id?: string }>('/api/agent/memory/remediation-quiz', {
        method: 'POST',
        body: JSON.stringify({ topics: chosen, weak_topics: chosen, count: 4 }),
      });
      const examId = res.exam_record?.id || res.exam_id;
      onArtifactsChanged?.();
      if (examId) onStartRemediationExam(examId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成强化测验失败，请稍后重试');
    } finally {
      setRemediatingKey(null);
    }
  };

  const activePlan = plans[0] || null;

  const tasksByDate = useMemo(() => {
    const map: Record<string, CalendarTaskItem[]> = {};
    for (const tk of calendarTasks) {
      map[tk.date_str] = map[tk.date_str] || [];
      map[tk.date_str].push(tk);
    }
    return map;
  }, [calendarTasks]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    const cells: { year: number; month: number; day: number; inMonth: boolean; isToday: boolean }[] = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const isToday = prevYear === today.getFullYear() && prevM === today.getMonth() && d === today.getDate();
      cells.push({ year: prevYear, month: prevM, day: d, inMonth: false, isToday });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday =
        viewYear === today.getFullYear() && viewMonth === today.getMonth() && d === today.getDate();
      cells.push({ year: viewYear, month: viewMonth, day: d, inMonth: true, isToday });
    }
    const rem = 35 - cells.length > 0 ? 35 - cells.length : 42 - cells.length;
    for (let i = 1; i <= rem; i++) {
      const isToday = nextYear === today.getFullYear() && nextM === today.getMonth() && i === today.getDate();
      cells.push({ year: nextYear, month: nextM, day: i, inMonth: false, isToday });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const jumpToIsoDate = (iso: string, focusCell = false) => {
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return;
    const y = Number(m[1]);
    const m0 = Number(m[2]) - 1;
    const d = Number(m[3]);
    if (focusCell) {
      pendingFocusIsoRef.current = iso;
    }
    setViewYear(y);
    setViewMonth(m0);
    setSelectedDay(d);
  };

  useEffect(() => {
    const targetIso = pendingFocusIsoRef.current;
    if (!targetIso) return;
    pendingFocusIsoRef.current = null;
    window.requestAnimationFrame(() => {
      calCellRefs.current[`${viewYear}-${viewMonth}:${targetIso}`]?.focus();
    });
  }, [viewYear, viewMonth, selectedDay]);

  const visibleCalendarCells = useMemo(() => {
    if (calRange === 'month') return calendarCells;
    const selIdx = calendarCells.findIndex((c) => c.inMonth && c.day === selectedDay);
    const weekStart = selIdx >= 0 ? Math.floor(selIdx / 7) * 7 : 0;
    return calendarCells.slice(weekStart, weekStart + 7);
  }, [calRange, calendarCells, selectedDay]);

  const stepCalendarRange = (dir: -1 | 1) => {
    if (calRange === 'week') {
      const target = new Date(viewYear, viewMonth, selectedDay + dir * 7);
      jumpToIsoDate(formatIsoDate(target.getFullYear(), target.getMonth(), target.getDate()));
      return;
    }
    if (dir < 0) prevMonth();
    else nextMonth();
  };

  const selectedDayTasks = tasksByDate[selectedIso] || [];
  const completedTasks = calendarTasks.filter((t) => t.completed);

  const prevMonth = () => {
    const nextYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const nextM = viewMonth === 0 ? 11 : viewMonth - 1;
    const maxDay = new Date(nextYear, nextM + 1, 0).getDate();
    setViewYear(nextYear);
    setViewMonth(nextM);
    setSelectedDay((d) => Math.min(d, maxDay));
  };
  const nextMonth = () => {
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    const maxDay = new Date(nextYear, nextM + 1, 0).getDate();
    setViewYear(nextYear);
    setViewMonth(nextM);
    setSelectedDay((d) => Math.min(d, maxDay));
  };

  return (
    <div className="hk-page-wrap">
      <div className="hk-calendar-shell">
        {/* LEFT COLUMN (268px): Today Card + Todo + Completed */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="paper-folio" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                <HkIcon name="calendar" size={16} />
                <span>日历</span>
              </span>
              <span className="badge badge-info">{selectedIso === formatIsoDate(today.getFullYear(), today.getMonth(), today.getDate()) ? '今天' : selectedIso}</span>
            </div>
            <div key={selectedIso} className="hk-stage-swap">
              <div className="mono-num" style={{ fontSize: 40, fontWeight: 800, color: 'var(--ink-primary)', lineHeight: 1.1 }}>
                {selectedDay}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>
                周{WEEKDAYS_SHORT[new Date(viewYear, viewMonth, selectedDay).getDay()]}，{viewMonth + 1}月 {selectedDay}日
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <span className="badge badge-neutral">{weakTopics.length} 项待复习</span>
                <span className="badge badge-neutral">{selectedDayTasks.length} 个计划任务</span>
              </div>
            </div>
          </div>

          <div className="paper-folio" style={{ padding: '16px 18px', minHeight: 220 }}>
            <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 10 }}>当日待办</div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              <input
                className="input"
                style={{ flex: 1, height: 32, fontSize: 12.5, padding: '0 10px' }}
                placeholder="新增当日待办任务..."
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleAddTask();
                  }
                }}
              />
              <select
                className="select"
                style={{ width: 66, height: 32, fontSize: 11.5, padding: '0 4px' }}
                value={newTaskMinutes}
                onChange={(e) => setNewTaskMinutes(Number(e.target.value))}
                aria-label="任务时长"
              >
                <option value={15}>15分</option>
                <option value={30}>30分</option>
                <option value={45}>45分</option>
                <option value={60}>60分</option>
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: 32, padding: '0 10px', whiteSpace: 'nowrap' }}
                disabled={!newTaskTitle.trim() || addingTask}
                onClick={handleAddTask}
              >
                {addingTask ? '添加中…' : '+ 添加'}
              </button>
            </div>

            <div key={`todo-${selectedIso}`} className="hk-stage-swap">
              {selectedDayTasks.length === 0 ? (
                <div style={{ color: 'var(--ink-muted)', fontSize: 12.5, padding: '18px 0', textAlign: 'center' }}>
                  当天暂无任务，可上方直接添加或点击右侧生成 7 日计划
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedDayTasks.map((tk) => (
                    <div
                      key={tk.id}
                      style={{
                        border: '1px solid var(--border-hairline)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        background: tk.completed ? 'var(--bg-subtle)' : 'var(--bg-elevated)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 6,
                        transition: 'background-color 150ms var(--ease-out-expo), border-color 150ms var(--ease-out-expo)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void toggleTaskDone(tk)}
                        aria-pressed={tk.completed}
                        style={{
                          flex: 1,
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          color: tk.completed ? 'var(--ink-faint)' : 'var(--ink-primary)',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 17,
                            height: 17,
                            marginTop: 2,
                            borderRadius: '999px',
                            border: tk.completed ? '1.5px solid var(--success)' : '1.5px solid var(--border-strong)',
                            background: tk.completed ? 'var(--success)' : 'transparent',
                            color: '#ffffff',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 10.5,
                            fontWeight: 800,
                            flexShrink: 0,
                            transform: tk.completed ? 'scale(1)' : 'scale(0.94)',
                            transition: 'transform 180ms var(--ease-spring), background-color 150ms var(--ease-out-expo), border-color 150ms var(--ease-out-expo)',
                          }}
                        >
                          {tk.completed ? '✓' : ''}
                        </span>
                        <span style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, textDecoration: tk.completed ? 'line-through' : 'none' }}>
                            {tk.title}
                          </div>
                          <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {tk.course_title ? `${tk.course_title} · ` : ''}约 {tk.minutes} 分钟
                          </div>
                        </span>
                      </button>
                      {confirmDeleteTaskId === tk.id ? (
                        <span className="hk-inline-confirm">
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            style={{ padding: '1px 7px', fontSize: 11 }}
                            onClick={() => {
                              setConfirmDeleteTaskId(null);
                              void handleDeleteTask(tk.id);
                            }}
                          >
                            删除
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '1px 6px', fontSize: 11 }}
                            onClick={() => setConfirmDeleteTaskId(null)}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          title="删除待办"
                          aria-label="删除待办"
                          onClick={() => setConfirmDeleteTaskId(tk.id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--ink-faint)',
                            cursor: 'pointer',
                            fontSize: 14,
                            lineHeight: 1,
                            padding: '2px 5px',
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {undoTaskInfo && (
                <div
                  className="hk-stage-swap"
                  data-testid="cal-task-undo-bar"
                  style={{
                    marginTop: 10,
                    padding: '7px 10px',
                    borderRadius: 10,
                    background: 'var(--success-soft)',
                    border: '1px solid var(--success)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <span style={{ color: 'var(--success)', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    ✓ 已完成「{undoTaskInfo.title}」
                  </span>
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    style={{ padding: '2px 8px', fontSize: 11.5, flexShrink: 0 }}
                    onClick={() => {
                      const target = calendarTasks.find((t) => t.id === undoTaskInfo.id);
                      setUndoTaskInfo(null);
                      if (target && target.completed) {
                        void toggleTaskDone(target, true);
                      }
                    }}
                    data-testid="cal-task-undo-btn"
                  >
                    撤回
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="paper-folio" style={{ padding: '16px 18px' }}>
            <div className="tabular-nums" style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 8 }}>已完成 ({completedTasks.length})</div>
            {completedTasks.length === 0 ? (
              <div style={{ color: 'var(--ink-muted)', fontSize: 12.5, textAlign: 'center', padding: '10px 0' }}>
                完成的任务会显示在这里
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--success)', fontWeight: 600 }}>
                  累计完成 {completedTasks.length} 项学习目标
                </div>
                {completedTasks.slice(0, 3).map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    title={`点击跳至 ${ct.date_str} 查看或调整`}
                    onClick={() => jumpToIsoDate(ct.date_str)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: '2px 4px',
                      borderRadius: 6,
                      fontSize: 12,
                      color: 'var(--ink-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                    }}
                  >
                    ✓ {ct.date_str.slice(5)} {ct.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Monthly Calendar Grid & Controls */}
        <div className="paper-folio" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div
                className="hk-segmented"
                style={{ '--seg-count': 2, '--seg-index': taskTab === 'confirmed' ? 0 : 1 } as React.CSSProperties}
              >
                <button
                  type="button"
                  className={`hk-segmented-btn ${taskTab === 'confirmed' ? 'active' : ''}`}
                  onClick={() => setTaskTab('confirmed')}
                >
                  已确认任务
                </button>
                <button
                  type="button"
                  className={`hk-segmented-btn tabular-nums ${taskTab === 'pending' ? 'active' : ''}`}
                  onClick={() => setTaskTab('pending')}
                >
                  待复习薄弱点 ({weakTopics.length})
                </button>
              </div>
              {(activePlan?.ics_artifact_id || activePlan?.ics_artifact?.id) && (
                <a
                  href={resolveApiUrl(`/api/artifacts/${activePlan.ics_artifact_id || activePlan.ics_artifact?.id}/download`)}
                  onClick={(e) =>
                    handleSafeDownload(
                      e,
                      `/api/artifacts/${activePlan.ics_artifact_id || activePlan.ics_artifact?.id}/download`,
                      `${activePlan.title || '学习日程'}.ics`
                    )
                  }
                  className="btn btn-surface btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  添加到系统日历
                </a>
              )}
            </div>

            {taskTab === 'confirmed' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div
                  className="hk-segmented"
                  role="tablist"
                  aria-label="日历时间范围视图"
                  style={{ '--seg-count': 2, '--seg-index': calRange === 'month' ? 0 : 1, padding: 2 } as React.CSSProperties}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={calRange === 'month'}
                    tabIndex={calRange === 'month' ? 0 : -1}
                    className={`hk-segmented-btn ${calRange === 'month' ? 'active' : ''}`}
                    style={{ padding: '3px 9px', fontSize: 12 }}
                    onClick={() => setCalRange('month')}
                    data-testid="cal-range-month"
                  >
                    整月
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={calRange === 'week'}
                    tabIndex={calRange === 'week' ? 0 : -1}
                    className={`hk-segmented-btn ${calRange === 'week' ? 'active' : ''}`}
                    style={{ padding: '3px 9px', fontSize: 12 }}
                    onClick={() => setCalRange('week')}
                    data-testid="cal-range-week"
                  >
                    本周
                  </button>
                </div>
                {isViewingNonToday && (
                  <button
                    type="button"
                    className="hk-chip-btn hk-stage-swap"
                    style={{ height: 30, fontSize: 12 }}
                    onClick={jumpToToday}
                    data-testid="calendar-jump-today"
                  >
                    回到今天
                  </button>
                )}
                <button
                  type="button"
                  className="hk-circle-btn"
                  style={{ width: 30, height: 30 }}
                  onClick={() => stepCalendarRange(-1)}
                  aria-label={calRange === 'week' ? '上一周' : '上个月'}
                  title={calRange === 'week' ? '上一周' : '上个月'}
                >
                  ‹
                </button>
                <span style={{ fontWeight: 700, fontSize: 16, minWidth: 96, textAlign: 'center' }}>
                  {MONTHS_ZH[viewMonth]} {viewYear}
                </span>
                <button
                  type="button"
                  className="hk-circle-btn"
                  style={{ width: 30, height: 30 }}
                  onClick={() => stepCalendarRange(1)}
                  aria-label={calRange === 'week' ? '下一周' : '下个月'}
                  title={calRange === 'week' ? '下一周' : '下个月'}
                >
                  ›
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="callout-danger hk-stage-swap" style={{ marginBottom: 12, fontSize: 12.5 }}>
              {errorMsg}
            </div>
          )}
          {feedNotice && (
            <div className="callout-verified hk-stage-swap" style={{ marginBottom: 12, fontSize: 12.5 }}>
              {feedNotice}
            </div>
          )}

          {/* Quick 7-day generator bar */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: '1 1 220px', borderRadius: 999, height: 36 }}
              placeholder="输入想安排 7 日学习计划的专题..."
              value={planTopic}
              onChange={(e) => setPlanTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !creatingPlan) {
                  void handleGeneratePlan();
                }
              }}
            />
            <button type="button" className="btn btn-primary btn-sm" disabled={creatingPlan} onClick={handleGeneratePlan}>
              {creatingPlan ? '生成中…' : '+ 生成7日学习计划'}
            </button>
            {weakTopics.length > 0 && (
              <button
                type="button"
                className="btn btn-surface btn-sm"
                disabled={remediatingKey !== null}
                onClick={() => handleQuickRemediation()}
                data-testid="feed-remediation-all-btn"
              >
                {remediatingKey === 'all' ? '组卷中…' : '薄弱点立刻强化测验'}
              </button>
            )}
          </div>

          <div key={taskTab === 'pending' ? 'pending' : `${viewYear}-${viewMonth}-${calRange}`} className="hk-stage-swap">
            {taskTab === 'pending' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {weakTopics.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                    当前无到期薄弱知识点。
                  </div>
                ) : (
                  weakTopics.map((w) => (
                    <div key={w.id} className="card-compact" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{w.topic_tag}</div>
                        <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {w.subject} · 掌握度 {Math.round(w.mastery_score)}%
                          {w.mistake_patterns[0] ? ` · ${w.mistake_patterns[0]}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={remediatingKey !== null}
                        onClick={() => handleQuickRemediation([w.topic_tag])}
                      >
                        {remediatingKey === w.topic_tag ? '组卷中…' : '安排专项练习'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                <div className="hk-cal-grid-7" style={{ marginBottom: 6 }}>
                  {WEEKDAYS_SHORT.map((wd) => (
                    <div key={wd} style={{ textAlign: 'center', fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600, paddingBottom: 4 }}>
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="hk-cal-grid-7">
                  {visibleCalendarCells.map((cell, idx) => {
                    const cellIso = formatIsoDate(cell.year, cell.month, cell.day);
                    const dayTasks = tasksByDate[cellIso] || [];
                    const selected = cell.inMonth && cell.day === selectedDay;
                    const maxVisibleTasks = calRange === 'week' ? 4 : 2;
                    return (
                      <div
                        key={cellIso || idx}
                        ref={(el) => {
                          if (cell.inMonth || calRange === 'week') {
                            calCellRefs.current[`${viewYear}-${viewMonth}:${cellIso}`] = el;
                          }
                        }}
                        role="button"
                        tabIndex={selected ? 0 : -1}
                        aria-pressed={selected}
                        aria-label={`${cell.month + 1}月${cell.day}日，${dayTasks.length}项任务`}
                        data-testid={`cal-cell-${cellIso}`}
                        className={`hk-cal-cell ${!cell.inMonth ? 'muted' : ''} ${cell.isToday ? 'today' : ''} ${selected ? 'selected' : ''}`}
                        style={calRange === 'week' ? { minHeight: 118 } : undefined}
                        onClick={() => jumpToIsoDate(cellIso)}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            jumpToIsoDate(cellIso);
                          } else if (
                            e.key === 'ArrowLeft' ||
                            e.key === 'ArrowRight' ||
                            e.key === 'ArrowUp' ||
                            e.key === 'ArrowDown'
                          ) {
                            e.preventDefault();
                            const step =
                              e.key === 'ArrowLeft'
                                ? -1
                                : e.key === 'ArrowRight'
                                ? 1
                                : e.key === 'ArrowUp'
                                ? -7
                                : 7;
                            const target = new Date(cell.year, cell.month, cell.day + step);
                            jumpToIsoDate(
                              formatIsoDate(target.getFullYear(), target.getMonth(), target.getDate()),
                              true
                            );
                          }
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <span
                            className="mono-num"
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: '999px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 12,
                              fontWeight: cell.isToday ? 700 : 600,
                              background: cell.isToday ? 'var(--accent)' : 'transparent',
                              color: cell.isToday ? '#ffffff' : undefined,
                            }}
                          >
                            {cell.day}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {dayTasks.slice(0, maxVisibleTasks).map((tk) => (
                            <div
                              key={tk.id}
                              style={{
                                fontSize: 10.5,
                                padding: '2px 5px',
                                borderRadius: 5,
                                background: tk.completed ? 'var(--success-soft)' : 'var(--accent-soft)',
                                color: tk.completed ? 'var(--success)' : 'var(--accent)',
                                textDecoration: tk.completed ? 'line-through' : 'none',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                fontWeight: 600,
                              }}
                            >
                              {tk.completed ? '✓ ' : ''}
                              {tk.title}
                            </div>
                          ))}
                          {dayTasks.length > maxVisibleTasks && (
                            <div
                              className="mono-num"
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                color: 'var(--accent)',
                                background: 'var(--bg-muted)',
                                borderRadius: 4,
                                padding: '1px 5px',
                                alignSelf: 'flex-start',
                              }}
                            >
                              +{dayTasks.length - maxVisibleTasks}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
