import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiJson, handleSafeDownload, resolveApiUrl } from '../services/api';
import { CalendarTaskItem, LearnerWeakTopic, StudyPlanRecord } from '../types';
import { HkIcon } from '../components/HkAssets';
import { smoothScrollBehavior, useAutoDismiss } from '../utils/motion';

interface HkLearningFeedViewProps {
  onStartRemediationExam: (examId: string) => void;
  onOpenCourseSpace?: (courseId: string) => void;
  onPracticeTopic?: (topic: string, subject?: string) => void;
  onArtifactsChanged?: () => void;
}

const WEEKDAYS_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const MONTHS_ZH = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

function formatIsoDate(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export const HkLearningFeedView: React.FC<HkLearningFeedViewProps> = ({
  onStartRemediationExam,
  onOpenCourseSpace,
  onPracticeTopic,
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
  const [dismissingWeakId, setDismissingWeakId] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskMinutes, setEditTaskMinutes] = useState(30);
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);
  const [rollingOver, setRollingOver] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [planDetailOpen, setPlanDetailOpen] = useState(false);
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);
  const [undoTaskInfo, setUndoTaskInfo] = useState<{ id: string; title: string } | null>(null);
  const [undoTaskSeq, setUndoTaskSeq] = useState(0);
  const [planTopic, setPlanTopic] = useState('导数单调性与含参极值');
  const planTopicTouchedRef = useRef(false);
  const [feedNotice, setFeedNotice] = useState('');
  const [feedNoticeSeq, setFeedNoticeSeq] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const calCellRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingFocusIsoRef = useRef<string | null>(null);
  const [focusCellSeq, setFocusCellSeq] = useState(0);
  const togglingTaskIdsRef = useRef<Set<string>>(new Set());
  useAutoDismiss(feedNotice, () => setFeedNotice(''), 3600, feedNoticeSeq);
  useAutoDismiss(confirmDeleteTaskId, () => setConfirmDeleteTaskId(null), 4000);
  useAutoDismiss(confirmDeletePlanId, () => setConfirmDeletePlanId(null), 4000);
  useAutoDismiss(undoTaskInfo?.id || '', () => setUndoTaskInfo(null), 4000, undoTaskSeq);

  const loadFeed = async () => {
    try {
      const [tRes, pRes, mRes] = await Promise.all([
        apiJson<{ tasks: CalendarTaskItem[] }>('/api/tutor/calendar-tasks'),
        apiJson<{ plans: StudyPlanRecord[] }>('/api/tutor/study-plans'),
        apiJson<{ weak_topics: LearnerWeakTopic[] }>('/api/agent/memory'),
      ]);
      setCalendarTasks(tRes.tasks || []);
      const nextPlans = pRes.plans || [];
      setPlans(nextPlans);
      setSelectedPlanId((prev) =>
        prev && nextPlans.some((p) => p.id === prev) ? prev : nextPlans[0]?.id || null
      );
      const loadedWeak = mRes.weak_topics || [];
      setWeakTopics(loadedWeak);
      if (loadedWeak.length > 0 && !planTopicTouchedRef.current) {
        setPlanTopic(loadedWeak[0].topic_tag);
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    loadFeed();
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() !== 't') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      if (document.querySelector('.modal-backdrop, .drawer-backdrop')) return;
      e.preventDefault();
      jumpToToday();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
    if (editingTaskId === taskId) setEditingTaskId(null);
    try {
      await apiJson(`/api/tutor/calendar-tasks/${taskId}`, { method: 'DELETE' });
      setCalendarTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除待办失败');
    }
  };

  const beginEditTask = (tk: CalendarTaskItem) => {
    setConfirmDeleteTaskId(null);
    setEditingTaskId(tk.id);
    setEditTaskTitle(tk.title);
    setEditTaskMinutes(tk.minutes || 30);
  };

  const handleSaveTaskEdit = async (taskId: string) => {
    const nextTitle = editTaskTitle.trim();
    if (!nextTitle || savingTaskEdit) return;
    setSavingTaskEdit(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ task: CalendarTaskItem }>(`/api/tutor/calendar-tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: nextTitle, minutes: editTaskMinutes }),
      });
      if (res.task) {
        setCalendarTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
      }
      setEditingTaskId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '修改待办失败，请稍后重试');
    } finally {
      setSavingTaskEdit(false);
    }
  };

  const handleRolloverOverdue = async (items: CalendarTaskItem[]) => {
    if (!items.length || rollingOver) return;
    setRollingOver(true);
    setErrorMsg('');
    const now = new Date();
    const targetIso = formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
    try {
      const results = await Promise.all(
        items.map((tk) =>
          apiJson<{ task: CalendarTaskItem }>(`/api/tutor/calendar-tasks/${tk.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ date_str: targetIso }),
          })
        )
      );
      const updatedMap = new Map(results.filter((r) => r.task).map((r) => [r.task.id, r.task]));
      setCalendarTasks((prev) => prev.map((t) => updatedMap.get(t.id) || t));
      setTaskTab('confirmed');
      jumpToToday();
      setFeedNotice(`✓ 已将 ${items.length} 项未完成待办顺延至今天`);
      setFeedNoticeSeq((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '顺延待办失败，请稍后重试');
    } finally {
      setRollingOver(false);
    }
  };

  const handleDeleteStudyPlan = async (plan: StudyPlanRecord) => {
    if (deletingPlanId) return;
    setDeletingPlanId(plan.id);
    setErrorMsg('');
    try {
      await apiJson(`/api/tutor/study-plans/${plan.id}`, { method: 'DELETE' });
      setConfirmDeletePlanId(null);
      await loadFeed();
      onArtifactsChanged?.();
      setFeedNotice(`✓ 已移除学习计划《${plan.title}》及关联待办`);
      setFeedNoticeSeq((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除学习计划失败，请稍后重试');
    } finally {
      setDeletingPlanId(null);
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
      const created = await apiJson<{ plan?: StudyPlanRecord }>('/api/tutor/study-plans', {
        method: 'POST',
        body: JSON.stringify({
          title: `${customTopic || topics[0] || '阶段复习'} · 7日计划`,
          goal: `系统巩固${topics.join('、')}`,
          weak_topics: topics,
          daily_minutes: 35,
        }),
      });
      await loadFeed();
      if (created.plan?.id) {
        setSelectedPlanId(created.plan.id);
      }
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

  const handleDismissWeakTopic = async (w: LearnerWeakTopic) => {
    if (dismissingWeakId) return;
    setDismissingWeakId(w.id);
    setErrorMsg('');
    try {
      await apiJson(`/api/agent/memory/weak-topics/${w.id}`, { method: 'DELETE' });
      setWeakTopics((prev) => prev.filter((item) => item.id !== w.id));
      setFeedNotice(`✓ 已将「${w.topic_tag}」标记为已掌握`);
      setFeedNoticeSeq((n) => n + 1);
      window.dispatchEvent(new CustomEvent('eduforge:memory-updated', { detail: { dismissedWeakId: w.id } }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新薄弱点状态失败，请稍后重试');
    } finally {
      setDismissingWeakId(null);
    }
  };

  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[0] || null,
    [plans, selectedPlanId]
  );
  const overdueTasks = useMemo(
    () => calendarTasks.filter((t) => t.date_str < todayIso && !t.completed),
    [calendarTasks, todayIso]
  );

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
      setFocusCellSeq((n) => n + 1);
    }
    setViewYear(y);
    setViewMonth(m0);
    setSelectedDay(d);
  };

  useEffect(() => {
    if (taskTab !== 'confirmed') return;
    const targetIso = pendingFocusIsoRef.current;
    if (!targetIso) return;
    pendingFocusIsoRef.current = null;
    window.requestAnimationFrame(() => {
      const el = calCellRefs.current[`${viewYear}-${viewMonth}:${targetIso}`];
      el?.focus();
      el?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'nearest' });
    });
  }, [viewYear, viewMonth, selectedDay, taskTab, focusCellSeq]);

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
                      {editingTaskId === tk.id ? (
                        <div
                          className="hk-stage-swap"
                          style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}
                          onKeyDown={(e) => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingTaskId(null);
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveTaskEdit(tk.id);
                            }
                          }}
                        >
                          <input
                            className="input"
                            autoFocus
                            style={{ height: 30, fontSize: 12.5, padding: '0 8px' }}
                            value={editTaskTitle}
                            onChange={(e) => setEditTaskTitle(e.target.value)}
                            data-testid={`cal-edit-input-${tk.id}`}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                            <select
                              className="select"
                              style={{ width: 76, height: 28, fontSize: 11.5, padding: '0 4px' }}
                              value={editTaskMinutes}
                              onChange={(e) => setEditTaskMinutes(Number(e.target.value))}
                              aria-label="修改任务时长"
                            >
                              {![15, 30, 45, 60].includes(editTaskMinutes) && (
                                <option value={editTaskMinutes}>{editTaskMinutes}分</option>
                              )}
                              <option value={15}>15分</option>
                              <option value={30}>30分</option>
                              <option value={45}>45分</option>
                              <option value={60}>60分</option>
                            </select>
                            <div style={{ display: 'flex', gap: 5 }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ padding: '2px 8px', fontSize: 11 }}
                                disabled={!editTaskTitle.trim() || savingTaskEdit}
                                onClick={() => void handleSaveTaskEdit(tk.id)}
                                data-testid={`cal-save-edit-${tk.id}`}
                              >
                                {savingTaskEdit ? '保存中…' : '保存'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 11 }}
                                onClick={() => setEditingTaskId(null)}
                              >
                                取消
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div
                            style={{
                              flex: 1,
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 6,
                              minWidth: 0,
                              color: tk.completed ? 'var(--ink-faint)' : 'var(--ink-primary)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => void toggleTaskDone(tk)}
                              aria-pressed={tk.completed}
                              aria-label={tk.completed ? `取消完成标记：${tk.title}` : `标记完成：${tk.title}`}
                              title={tk.completed ? '取消完成标记' : '标记完成'}
                              data-testid={`cal-check-task-${tk.id}`}
                              style={{
                                width: 28,
                                height: 28,
                                margin: '-4px 0 -4px -5px',
                                padding: 0,
                                border: 'none',
                                background: 'transparent',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                borderRadius: 999,
                              }}
                            >
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 17,
                                  height: 17,
                                  borderRadius: '999px',
                                  border: tk.completed ? '1.5px solid var(--success)' : '1.5px solid var(--border-strong)',
                                  background: tk.completed ? 'var(--success)' : 'transparent',
                                  color: '#ffffff',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  transform: tk.completed ? 'scale(1)' : 'scale(0.94)',
                                  transition: 'transform 180ms var(--ease-spring), background-color 150ms var(--ease-out-expo), border-color 150ms var(--ease-out-expo)',
                                }}
                              >
                                {tk.completed ? '✓' : ''}
                              </span>
                            </button>
                            <div
                              style={{ minWidth: 0, flex: 1, cursor: tk.completed ? 'default' : 'text' }}
                              title={tk.completed ? undefined : '双击可修改任务名称与时长'}
                              onDoubleClick={(e) => {
                                if (!tk.completed) {
                                  e.preventDefault();
                                  beginEditTask(tk);
                                }
                              }}
                            >
                              <div style={{ fontSize: 13, fontWeight: 600, textDecoration: tk.completed ? 'line-through' : 'none' }}>
                                {tk.title}
                              </div>
                              <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                                {tk.course_title ? `${tk.course_title} · ` : ''}约 {tk.minutes} 分钟
                              </div>
                            </div>
                          </div>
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
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                              {!tk.completed && (onPracticeTopic || (tk.course_id && onOpenCourseSpace)) && (
                                <button
                                  type="button"
                                  className="btn btn-surface btn-sm"
                                  style={{ padding: '2px 7px', fontSize: 11, height: 22 }}
                                  title={tk.course_id ? '进入对应课程空间继续学习' : '进入分步答疑梳理本项专题'}
                                  onClick={() => {
                                    if (tk.course_id && onOpenCourseSpace) {
                                      onOpenCourseSpace(tk.course_id);
                                    } else {
                                      onPracticeTopic?.(tk.title, tk.subject || tk.course_title);
                                    }
                                  }}
                                  data-testid={`cal-run-task-${tk.id}`}
                                >
                                  ▶ 去学习
                                </button>
                              )}
                              {!tk.completed && (
                                <button
                                  type="button"
                                  title="修改待办内容与时长"
                                  aria-label="修改待办"
                                  onClick={() => beginEditTask(tk)}
                                  data-testid={`cal-edit-task-${tk.id}`}
                                  style={{
                                    border: 'none',
                                    background: 'transparent',
                                    color: 'var(--ink-faint)',
                                    cursor: 'pointer',
                                    fontSize: 12,
                                    lineHeight: 1,
                                    padding: '3px 4px',
                                  }}
                                >
                                  ✎
                                </button>
                              )}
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
                            </span>
                          )}
                        </>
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
                {(showAllCompleted ? completedTasks : completedTasks.slice(0, 3)).map((ct) => (
                  <div
                    key={ct.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 4,
                    }}
                  >
                    <button
                      type="button"
                      title={`点击跳至 ${ct.date_str} 查看或调整`}
                      onClick={() => jumpToIsoDate(ct.date_str)}
                      style={{
                        flex: 1,
                        minWidth: 0,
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
                    <button
                      type="button"
                      title="标回未完成"
                      aria-label={`将「${ct.title}」标回未完成`}
                      onClick={() => void toggleTaskDone(ct, true)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--ink-faint)',
                        cursor: 'pointer',
                        fontSize: 11.5,
                        padding: '2px 4px',
                        flexShrink: 0,
                      }}
                      data-testid={`cal-uncheck-completed-${ct.id}`}
                    >
                      ↶
                    </button>
                  </div>
                ))}
                {completedTasks.length > 3 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm tabular-nums"
                    style={{ alignSelf: 'flex-start', padding: '2px 6px', fontSize: 11.5, marginTop: 2 }}
                    onClick={() => setShowAllCompleted((v) => !v)}
                    data-testid="cal-toggle-completed-all"
                  >
                    {showAllCompleted ? '收起已完成列表 ▴' : `展开全部 ${completedTasks.length} 项 ▾`}
                  </button>
                )}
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
                role="tablist"
                aria-label="学习日程分类"
                style={{ '--seg-count': 2, '--seg-index': taskTab === 'confirmed' ? 0 : 1 } as React.CSSProperties}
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
                <button
                  type="button"
                  role="tab"
                  aria-selected={taskTab === 'confirmed'}
                  tabIndex={taskTab === 'confirmed' ? 0 : -1}
                  className={`hk-segmented-btn ${taskTab === 'confirmed' ? 'active' : ''}`}
                  onClick={() => setTaskTab('confirmed')}
                >
                  已确认任务
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={taskTab === 'pending'}
                  tabIndex={taskTab === 'pending' ? 0 : -1}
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

          {overdueTasks.length > 0 && (
            <div
              className="callout-warn hk-stage-swap"
              data-testid="calendar-overdue-banner"
              style={{
                marginBottom: 12,
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <span className="tabular-nums" style={{ fontWeight: 600 }}>
                有 {overdueTasks.length} 项前序待办尚未完成，可一键顺延至今天继续推进
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  style={{ padding: '3px 10px', fontSize: 11.5 }}
                  onClick={() => {
                    setTaskTab('confirmed');
                    jumpToIsoDate(overdueTasks[0].date_str, true);
                  }}
                  data-testid="btn-locate-overdue"
                >
                  定位查看
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ padding: '3px 10px', fontSize: 11.5 }}
                  disabled={rollingOver}
                  onClick={() => void handleRolloverOverdue(overdueTasks)}
                  data-testid="btn-rollover-overdue"
                >
                  {rollingOver ? '顺延中…' : '一键顺延到今天'}
                </button>
              </div>
            </div>
          )}

          {plans.length > 0 && activePlan && (
            <div
              className="hk-stage-swap"
              data-testid="calendar-plan-strip"
              style={{
                padding: '8px 12px',
                marginBottom: 12,
                borderRadius: 12,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-hairline)',
                fontSize: 12,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                  <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>当前计划：</span>
                  {plans.length > 1 ? (
                    plans.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`hk-chip-btn ${activePlan.id === p.id ? 'active' : ''}`}
                        style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                        onClick={() => {
                          setConfirmDeletePlanId(null);
                          setSelectedPlanId(p.id);
                        }}
                        data-testid={`cal-plan-pill-${p.id}`}
                      >
                        {p.title}
                      </button>
                    ))
                  ) : (
                    <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>{activePlan.title}</span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {(activePlan.days || []).length > 0 && (
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      style={{ padding: '2px 9px', fontSize: 11.5 }}
                      aria-expanded={planDetailOpen}
                      onClick={() => setPlanDetailOpen((v) => !v)}
                      data-testid="cal-toggle-plan-detail"
                    >
                      {planDetailOpen ? '收起每日安排 ▴' : '查看每日安排 ▾'}
                    </button>
                  )}
                  {(activePlan.docx_artifact?.download_url || activePlan.docx_artifact?.id) && (
                    <a
                      href={resolveApiUrl(
                        activePlan.docx_artifact.download_url ||
                          `/api/artifacts/${activePlan.docx_artifact.id}/download`
                      )}
                      onClick={(e) =>
                        handleSafeDownload(
                          e,
                          activePlan.docx_artifact?.download_url ||
                            `/api/artifacts/${activePlan.docx_artifact?.id}/download`,
                          activePlan.docx_artifact?.filename || `${activePlan.title}.docx`
                        )
                      }
                      className="btn btn-surface btn-sm"
                      style={{ padding: '2px 9px', fontSize: 11.5, textDecoration: 'none' }}
                      data-testid="cal-export-plan-docx"
                    >
                      导出计划文档
                    </a>
                  )}
                  {confirmDeletePlanId === activePlan.id ? (
                    <span className="hk-inline-confirm">
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11.5 }}
                        disabled={deletingPlanId === activePlan.id}
                        onClick={() => void handleDeleteStudyPlan(activePlan)}
                        data-testid={`cal-confirm-delete-plan-${activePlan.id}`}
                      >
                        {deletingPlanId === activePlan.id ? '移除中…' : '确认移除计划'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '2px 6px', fontSize: 11.5 }}
                        onClick={() => setConfirmDeletePlanId(null)}
                      >
                        取消
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 8px', fontSize: 11.5, color: 'var(--seal)' }}
                      onClick={() => setConfirmDeletePlanId(activePlan.id)}
                      data-testid={`cal-delete-plan-${activePlan.id}`}
                    >
                      删除此计划
                    </button>
                  )}
                </div>
              </div>
              <div className={`hk-accordion-wrap ${planDetailOpen ? 'open' : ''}`}>
                <div className="hk-accordion-inner">
                  <div
                    style={{
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-hairline)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                    data-testid="cal-plan-detail-panel"
                  >
                    {activePlan.goal && (
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 2 }}>
                        <strong>计划目标：</strong>{activePlan.goal}
                      </div>
                    )}
                    {(activePlan.days || []).map((d, dIdx) => {
                      const planTasks = calendarTasks.filter((t) => t.plan_id === activePlan.id);
                      const matchedTask = planTasks.find((t) => t.title === d.focus) || planTasks[dIdx];
                      const targetIso = matchedTask?.date_str || '';
                      return (
                        <div
                          key={d.day}
                          role={targetIso ? 'button' : undefined}
                          tabIndex={targetIso ? 0 : undefined}
                          title={targetIso ? `点击定位到 ${targetIso} 日历任务` : undefined}
                          onClick={() => {
                            if (targetIso) {
                              setTaskTab('confirmed');
                              jumpToIsoDate(targetIso, true);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (!targetIso || e.nativeEvent.isComposing) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setTaskTab('confirmed');
                              jumpToIsoDate(targetIso, true);
                            }
                          }}
                          data-testid={`cal-plan-day-row-${dIdx}`}
                          className="hk-plan-day-row"
                          style={{
                            background: targetIso === selectedIso ? 'var(--accent-soft)' : 'var(--bg-paper)',
                            border: targetIso === selectedIso ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
                            cursor: targetIso ? 'pointer' : 'default',
                          }}
                        >
                          <span className="mono-num" style={{ fontWeight: 700, color: 'var(--accent)' }}>{d.day}</span>
                          <span className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                            {d.minutes || 45} 分钟
                          </span>
                          <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>{d.focus}</span>
                          <span className="hk-plan-day-task" style={{ color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                            {d.task}
                            {d.checkpoint ? (
                              <span style={{ color: 'var(--ink-muted)' }}>（验收：{d.checkpoint}）</span>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick 7-day generator bar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: '1 1 220px', borderRadius: 999, height: 36 }}
                placeholder="输入想安排 7 日学习计划的专题..."
                value={planTopic}
                onChange={(e) => {
                  planTopicTouchedRef.current = true;
                  setPlanTopic(e.target.value);
                }}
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
            {weakTopics.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
                <span style={{ color: 'var(--ink-muted)' }}>薄弱点快选：</span>
                {weakTopics.slice(0, 3).map((w, wIdx) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`hk-chip-btn ${planTopic === w.topic_tag ? 'active' : ''}`}
                    style={{ height: 24, padding: '0 9px', fontSize: 11.5 }}
                    onClick={() => {
                      planTopicTouchedRef.current = true;
                      setPlanTopic(w.topic_tag);
                    }}
                    data-testid={`cal-weak-chip-${wIdx}`}
                  >
                    {w.topic_tag}
                  </button>
                ))}
              </div>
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
                    <div key={w.id} className="card-compact" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{w.topic_tag}</div>
                        <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {w.subject} · 掌握度 {Math.round(w.mastery_score)}%
                          {w.mistake_patterns[0] ? ` · ${w.mistake_patterns[0]}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {onPracticeTopic && (
                          <button
                            type="button"
                            className="btn btn-surface btn-sm"
                            onClick={() => onPracticeTopic(w.topic_tag, w.subject)}
                            data-testid={`cal-tutor-weak-${w.id}`}
                          >
                            💡 分步精讲
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={remediatingKey !== null}
                          onClick={() => handleQuickRemediation([w.topic_tag])}
                        >
                          {remediatingKey === w.topic_tag ? '组卷中…' : '安排专项练习'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--success)' }}
                          disabled={dismissingWeakId === w.id}
                          onClick={() => void handleDismissWeakTopic(w)}
                          data-testid={`cal-dismiss-weak-${w.id}`}
                        >
                          {dismissingWeakId === w.id ? '更新中…' : '✓ 已掌握'}
                        </button>
                      </div>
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
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          {dayTasks.length > 0 ? (() => {
                            const doneCount = dayTasks.filter((t) => t.completed).length;
                            const allDone = doneCount === dayTasks.length;
                            return (
                              <span
                                className="tabular-nums"
                                data-testid={`cal-cell-progress-${cellIso}`}
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '1px 5px',
                                  borderRadius: 999,
                                  background: allDone ? 'var(--success-soft)' : 'var(--bg-muted)',
                                  color: allDone ? 'var(--success)' : 'var(--ink-muted)',
                                }}
                              >
                                {allDone ? `✓ ${doneCount}/${dayTasks.length}` : `${doneCount}/${dayTasks.length}`}
                              </span>
                            );
                          })() : (
                            <span />
                          )}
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
