import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiJson, handleSafeDownload, resolveApiUrl } from '../services/api';
import { CourseRecord, WeeklyTracker } from '../types';
import { HkIcon } from '../components/HkAssets';
import { CourseCoverArt } from '../components/CourseCoverArt';
import { IconEditPen, IconSearchGlass } from '../components/EduIcons';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import { MathText } from '../components/MathText';
import { useAnimatedNumber, useAnimatedPresence, useAutoDismiss } from '../utils/motion';

interface HkMyCoursesViewProps {
  courses: CourseRecord[];
  weeklyTracker: WeeklyTracker | null;
  onOpenCourseSpace: (courseId: string) => void;
  onOpenWhiteboard: (courseId: string, lectureId: string) => void;
  onOpenCheatsheet: (courseId: string) => void;
  onOpenCalendar?: () => void;
  onOpenMarketplace: () => void;
  onGoCreateCourse: () => void;
  onCourseDeleted?: (courseId: string) => void;
  onCourseUpdated?: (course: CourseRecord) => void;
}

function formatDateZh(ts: number): string {
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return '近期添加';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export const HkMyCoursesView: React.FC<HkMyCoursesViewProps> = ({
  courses,
  weeklyTracker,
  onOpenCourseSpace,
  onOpenWhiteboard,
  onOpenCheatsheet,
  onOpenCalendar,
  onOpenMarketplace,
  onGoCreateCourse,
  onCourseDeleted,
  onCourseUpdated,
}) => {
  const [filter, setFilter] = useState<'all' | 'in_progress' | 'completed'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'progress' | 'newest'>('recent');
  const [query, setQuery] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [cachedMenuId, setCachedMenuId] = useState<string | null>(null);
  const { mounted: menuMounted, phase: menuPhase } = useAnimatedPresence(Boolean(menuId), 140, false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteNotice, setDeleteNotice] = useState('');
  const [deleteNoticeSeq, setDeleteNoticeSeq] = useState(0);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const menuListRef = useRef<HTMLDivElement | null>(null);
  const filterTabRefs = useRef<Record<'all' | 'in_progress' | 'completed', HTMLButtonElement | null>>({
    all: null,
    in_progress: null,
    completed: null,
  });
  const { value: animatedWeeklySessions } = useAnimatedNumber(weeklyTracker?.total_sessions ?? 0, 320);
  useAutoDismiss(deleteError, () => setDeleteError(''), 4500);
  useAutoDismiss(deleteNotice, () => setDeleteNotice(''), 3800, deleteNoticeSeq);
  useAutoDismiss(
    confirmDeleteId,
    () => {
      if (!deletingId) setConfirmDeleteId(null);
    },
    4000
  );

  useEffect(() => {
    if (menuId) setCachedMenuId(menuId);
  }, [menuId]);

  useEffect(() => {
    if (!menuId) return;
    const currentMenuId = menuId;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        if (deletingId) return;
        e.stopPropagation();
        if (confirmDeleteId) {
          setConfirmDeleteId(null);
          return;
        }
        setMenuId(null);
        menuBtnRefs.current[currentMenuId]?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const root = menuListRef.current;
        if (!root) return;
        const items = Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]'));
        if (!items.length) return;
        e.preventDefault();
        const curIdx = items.indexOf(document.activeElement as HTMLElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? curIdx < 0
              ? 0
              : (curIdx + 1) % items.length
            : curIdx <= 0
              ? items.length - 1
              : curIdx - 1;
        items[nextIdx]?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (deletingId) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-course-menu-root="true"]')) return;
      setMenuId(null);
      setConfirmDeleteId(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuId, deletingId, confirmDeleteId]);

  const handleConfirmDelete = async (courseId: string) => {
    const removedTitle = courses.find((c) => c.id === courseId)?.title || '所选课程';
    setDeletingId(courseId);
    setDeleteError('');
    try {
      await apiJson(`/api/courses/${courseId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setMenuId(null);
      setDeleteNotice(`✓ 已从我的课程中移除《${removedTitle}》`);
      setDeleteNoticeSeq((n) => n + 1);
      onCourseDeleted?.(courseId);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '删除课程失败，请稍后重试');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveCourseRename = async (course: CourseRecord) => {
    const nextTitle = renameDraft.trim();
    if (!nextTitle || savingRename) return;
    if (nextTitle === course.title) {
      setRenamingId(null);
      return;
    }
    setSavingRename(true);
    setDeleteError('');
    try {
      const res = await apiJson<{ course: CourseRecord }>(`/api/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: nextTitle, description: course.description }),
      });
      setRenamingId(null);
      setDeleteNotice(`✓ 已将课程重命名为《${nextTitle}》`);
      setDeleteNoticeSeq((n) => n + 1);
      if (res.course) {
        onCourseUpdated?.(res.course);
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '重命名课程失败，请稍后重试');
    } finally {
      setSavingRename(false);
    }
  };

  const queryMatchedCourses = useMemo(() => {
    const qLow = query.trim().toLowerCase();
    if (!qLow) return courses;
    return courses.filter((c) => `${c.title} ${c.subject} ${c.curator} ${c.description}`.toLowerCase().includes(qLow));
  }, [courses, query]);

  const tabCounts = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    for (const c of queryMatchedCourses) {
      if (c.status === 'completed' || c.progress_pct >= 100) completed += 1;
      else inProgress += 1;
    }
    return { all: queryMatchedCourses.length, in_progress: inProgress, completed };
  }, [queryMatchedCourses]);

  const hasActiveFilter = filter !== 'all' || Boolean(query.trim());

  const visibleCourses = useMemo(() => {
    const filtered = queryMatchedCourses.filter((c) => {
      const isDone = c.status === 'completed' || c.progress_pct >= 100;
      if (filter === 'in_progress' && isDone) return false;
      if (filter === 'completed' && !isDone) return false;
      return true;
    });
    const sorted = [...filtered];
    if (sortBy === 'progress') {
      sorted.sort((a, b) => (b.progress_pct || 0) - (a.progress_pct || 0) || (b.updated_at || 0) - (a.updated_at || 0));
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    } else {
      sorted.sort((a, b) => (b.updated_at || b.created_at || 0) - (a.updated_at || a.created_at || 0));
    }
    return sorted;
  }, [queryMatchedCourses, filter, sortBy]);

  return (
    <div className="hk-page-wrap">
      <div
        className="paper-folio"
        style={{
          padding: '20px 24px',
          borderRadius: 20,
          marginBottom: 22,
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
              <HkIcon name="courses" size={23} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 23, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2 }}>我的课程</h1>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                统一管理在学互动板书与自建备课专题，学习进度与讲义速查实时同步
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '8px 18px' }}
            onClick={onGoCreateCourse}
            data-testid="my-courses-create-btn"
          >
            + 打造新课程
          </button>
        </div>

        {/* Filter Pills + Search */}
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
          <LiquidSegmentedTabs<'all' | 'in_progress' | 'completed'>
            ariaLabel="课程进度筛选"
            size="md"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `全部 (${tabCounts.all})` },
              { value: 'in_progress', label: `进行中 (${tabCounts.in_progress})` },
              { value: 'completed', label: `已完成 (${tabCounts.completed})` },
            ]}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: '0 1 460px', justifyContent: 'flex-end' }}>
            <select
              className="select"
              aria-label="课程排序方式"
              data-testid="my-courses-sort"
              style={{ width: 138, height: 38, borderRadius: 999, padding: '0 12px', fontSize: 12.5, background: 'var(--bg-subtle)' }}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'recent' | 'progress' | 'newest')}
            >
              <option value="recent">最近学习</option>
              <option value="progress">进度从高到低</option>
              <option value="newest">最新加入</option>
            </select>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minWidth: 210,
                flex: '1 1 230px',
                height: 38,
                padding: '0 12px',
                borderRadius: 999,
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <IconSearchGlass size={14} color="var(--ink-muted)" />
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
                placeholder="搜索课程..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索词"
                  onClick={() => setQuery('')}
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
      </div>

      {deleteError && (
        <div className="callout-danger hk-stage-swap" style={{ marginBottom: 16, fontSize: 13 }}>
          {deleteError}
        </div>
      )}

      {deleteNotice && (
        <div className="callout-verified hk-stage-swap" style={{ marginBottom: 16, fontSize: 13 }} data-testid="course-delete-notice">
          {deleteNotice}
        </div>
      )}

      {/* 2-Column Perforated Ticket Cards + Weekly Card */}
      <div className="hk-courses-grid">
        <div key={`${filter}-${Boolean(query.trim())}`} className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {visibleCourses.length === 0 ? (
            <div className="paper-folio" style={{ textAlign: 'center', padding: '42px 24px' }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>
                {hasActiveFilter ? '没有符合当前筛选条件的课程' : '暂无已加入课程'}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 16 }}>
                {hasActiveFilter
                  ? '可一键重置筛选与搜索词查看全部课程，或前往集市加入新专题'
                  : '可以从课程集市加入精品专题，或在首页输入目标创建新课程'}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                {hasActiveFilter && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setFilter('all');
                      setQuery('');
                    }}
                  >
                    重置筛选条件
                  </button>
                )}
                <button
                  type="button"
                  className={`btn ${hasActiveFilter ? 'btn-surface' : 'btn-primary'}`}
                  onClick={onGoCreateCourse}
                >
                  前往打造课程
                </button>
                <button type="button" className="btn btn-surface" onClick={onOpenMarketplace}>
                  浏览课程集市
                </button>
              </div>
            </div>
          ) : (
            visibleCourses.map((c) => {
              const isCompleted = c.status === 'completed' || c.progress_pct >= 100;
              const targetLectureId = c.next_lecture?.id || c.last_lecture_id || c.units?.[0]?.lectures?.[0]?.id || '';
              return (
                <div
                  key={c.id}
                  className="hk-ticket-card"
                  style={menuMounted && cachedMenuId === c.id ? { zIndex: 30, transform: 'none' } : undefined}
                >
                  {/* Left main ticket body -> Course Space */}
                  <div
                    className="hk-ticket-main"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (renamingId === c.id) return;
                      onOpenCourseSpace(c.id);
                    }}
                    onKeyDown={(e) => {
                      if (renamingId === c.id) return;
                      if ((e.target as HTMLElement | null)?.closest('[data-course-menu-root="true"], [data-course-rename-root="true"]')) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenCourseSpace(c.id);
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
                      <div
                        style={{
                          width: 64,
                          height: 64,
                          borderRadius: 14,
                          overflow: 'hidden',
                          flexShrink: 0,
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <CourseCoverArt coverImage={c.cover_image} title={c.title} subject={c.subject} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600, marginBottom: 4 }}>
                          {c.subject || '专属课程'} · {c.units?.length || 0} 单元
                        </div>
                        {renamingId === c.id ? (
                          <div
                            data-course-rename-root="true"
                            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              className="input"
                              autoFocus
                              value={renameDraft}
                              style={{ height: 32, fontSize: 14, fontWeight: 700, flex: '1 1 180px' }}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing) return;
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handleSaveCourseRename(c);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setRenamingId(null);
                                }
                              }}
                              data-testid={`course-rename-input-${c.id}`}
                            />
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={!renameDraft.trim() || savingRename}
                              onClick={() => void handleSaveCourseRename(c)}
                              data-testid={`course-rename-save-${c.id}`}
                            >
                              {savingRename ? '保存中…' : '保存'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={savingRename}
                              onClick={() => setRenamingId(null)}
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--ink-primary)', lineHeight: 1.3 }}>
                            <MathText inline text={c.title} highlightQuery={query} />
                          </div>
                        )}
                      </div>
                      <div
                        style={{ position: 'relative' }}
                        data-course-menu-root="true"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          ref={(el) => {
                            menuBtnRefs.current[c.id] = el;
                          }}
                          type="button"
                          className="hk-circle-btn"
                          style={{ width: 28, height: 28, fontSize: 13 }}
                          aria-label="更多操作"
                          aria-haspopup="menu"
                          aria-expanded={menuId === c.id}
                          disabled={deletingId === c.id}
                          onClick={() => {
                            if (deletingId) return;
                            setConfirmDeleteId(null);
                            setMenuId((id) => (id === c.id ? null : c.id));
                          }}
                        >
                          ···
                        </button>
                        {menuMounted && cachedMenuId === c.id && (
                          <div
                            ref={menuId === c.id ? menuListRef : undefined}
                            role="menu"
                            aria-label={`${c.title} 操作菜单`}
                            className={`hk-popover-menu right ${menuId === c.id ? menuPhase : 'leave'}`}
                            style={{ minWidth: 168 }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              className="hk-popover-row"
                              onClick={() => {
                                setMenuId(null);
                                onOpenCourseSpace(c.id);
                              }}
                            >
                              <span>进入课程空间</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="hk-popover-row"
                              onClick={() => {
                                setMenuId(null);
                                setConfirmDeleteId(null);
                                setRenamingId(c.id);
                                setRenameDraft(c.title);
                              }}
                              data-testid={`course-menu-rename-${c.id}`}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <IconEditPen size={13} />
                                <span>重命名课程</span>
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="hk-popover-row"
                              onClick={() => {
                                setMenuId(null);
                                onOpenCheatsheet(c.id);
                              }}
                            >
                              <span>打开本课速查表</span>
                            </button>
                            <a
                              role="menuitem"
                              className="hk-popover-row"
                              href={resolveApiUrl(`/api/courses/${c.id}/export-zip`)}
                              style={{ textDecoration: 'none', color: 'inherit' }}
                              onClick={(e) => {
                                handleSafeDownload(e, `/api/courses/${c.id}/export-zip`, `${c.title}.zip`);
                                setMenuId(null);
                              }}
                            >
                              <span>打包导出整课</span>
                            </a>
                            {confirmDeleteId === c.id ? (
                              <div
                                className="hk-inline-confirm"
                                style={{ display: 'flex', gap: 6, padding: '6px 8px', borderTop: '1px solid var(--border-hairline)' }}
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="btn btn-danger-soft btn-sm"
                                  style={{ flex: 1, fontSize: 11.5 }}
                                  disabled={deletingId === c.id}
                                  onClick={() => handleConfirmDelete(c.id)}
                                >
                                  {deletingId === c.id ? '删除中…' : '确认删除'}
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11.5 }}
                                  disabled={deletingId === c.id}
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                role="menuitem"
                                className="hk-popover-row"
                                style={{ color: 'var(--seal)', borderTop: '1px solid var(--border-hairline)' }}
                                onClick={() => setConfirmDeleteId(c.id)}
                              >
                                <span>删除课程</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 12.5 }}>
                      <div>
                        <div style={{ color: 'var(--ink-faint)', fontSize: 11.5 }}>来源</div>
                        <div style={{ color: 'var(--ink-secondary)', fontWeight: 600, marginTop: 2 }}>{c.curator}</div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--ink-faint)', fontSize: 11.5 }}>添加日期</div>
                        <div style={{ color: 'var(--ink-secondary)', fontWeight: 600, marginTop: 2 }}>{formatDateZh(c.created_at)}</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, height: 6, background: 'var(--bg-muted)', borderRadius: 999, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            background: c.progress_pct >= 95 ? 'var(--success)' : 'var(--accent)',
                            borderRadius: 999,
                            transformOrigin: 'left center',
                            transform: `scaleX(${Math.min(1, Math.max(0, c.progress_pct / 100))})`,
                            transition: 'transform 0.32s var(--ease-out-expo)',
                          }}
                        />
                      </div>
                      <span className="mono-num" style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 600 }}>
                        {c.progress_pct}%
                      </span>
                    </div>
                  </div>

                  {/* Right perforated ticket stub -> Direct to Whiteboard */}
                  <div
                    className="hk-ticket-stub"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (targetLectureId) onOpenWhiteboard(c.id, targetLectureId);
                      else onOpenCourseSpace(c.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (targetLectureId) onOpenWhiteboard(c.id, targetLectureId);
                        else onOpenCourseSpace(c.id);
                      }
                    }}
                  >
                    {isCompleted ? (
                      <>
                        <div>
                          <span className="badge badge-verified">已完成全部讲次</span>
                          <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--ink-primary)', marginTop: 8, lineHeight: 1.4 }}>
                            课程已全数掌握，可复盘板书或打印速查表
                          </div>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>复盘白板课堂 →</div>
                      </>
                    ) : (
                      <>
                        <div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-faint)', marginBottom: 6 }}>接下来</div>
                          <span className="hk-badge-lecture">
                            {c.next_lecture?.kind === 'quiz' ? '测验' : '精讲'}
                          </span>
                          <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--ink-primary)', marginTop: 8, lineHeight: 1.4 }}>
                            {c.next_lecture?.title || '进入课程大纲'}
                          </div>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>进入白板课堂 →</div>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Side Panel: Weekly Study Card + Marketplace Card */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="paper-folio" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>本周</span>
              {onOpenCalendar ? (
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  data-testid="courses-open-calendar-btn"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--accent)',
                    fontFamily: 'inherit',
                  }}
                >
                  <HkIcon name="calendar" size={14} />
                  <span>查看日历 →</span>
                </button>
              ) : (
                <HkIcon name="calendar" size={16} />
              )}
            </div>
            <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink-primary)' }}>
              已学 {animatedWeeklySessions} 个学习单元
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.5 }}>
              完成白板课堂或随堂测验即可累计本周学习节次。
            </div>

            <div
              className="hk-week-tiles"
              role={onOpenCalendar ? 'button' : undefined}
              tabIndex={onOpenCalendar ? 0 : undefined}
              style={onOpenCalendar ? { cursor: 'pointer' } : undefined}
              onClick={onOpenCalendar}
              onKeyDown={(e) => {
                if (onOpenCalendar && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onOpenCalendar();
                }
              }}
            >
              {(weeklyTracker?.days || [
                { label: '一', date: '1', count: 0, is_today: false },
                { label: '二', date: '2', count: 0, is_today: false },
                { label: '三', date: '3', count: 0, is_today: false },
                { label: '四', date: '4', count: 0, is_today: false },
                { label: '五', date: '5', count: 0, is_today: false },
                { label: '六', date: '6', count: 0, is_today: false },
                { label: '日', date: '7', count: 0, is_today: false },
              ]).map((d) => (
                <div
                  key={d.date}
                  className={`hk-week-tile ${d.count > 0 ? 'has-activity' : ''} ${d.is_today ? 'today' : ''}`}
                  title={`周${d.label}${d.is_today ? '（今天）' : ''} · ${d.count > 0 ? `已完成 ${d.count} 个学习单元` : '暂无记录'}`}
                >
                  <div style={{ fontWeight: 600 }}>{d.label}</div>
                  <div className="mono-num" style={{ marginTop: 3 }}>
                    {d.count > 0 ? d.count : '—'}
                  </div>
                </div>
              ))}
            </div>

            {weeklyTracker?.continue_learning && (
              <div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 6 }}>从上次学到的地方继续</div>
                <button
                  type="button"
                  className="hk-continue-card"
                  onClick={() =>
                    onOpenWhiteboard(
                      weeklyTracker.continue_learning!.course_id,
                      weeklyTracker.continue_learning!.lecture_id
                    )
                  }
                >
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-primary)' }}>
                    {weeklyTracker.continue_learning.course_title}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                    下一讲：{weeklyTracker.continue_learning.lecture_title}
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="paper-folio"
            style={{ padding: '18px 20px', textAlign: 'left', cursor: 'pointer', width: '100%' }}
            onClick={onOpenMarketplace}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink-primary)' }}>课程集市</span>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent)' }}>查看更多 ↗</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
              浏览知学教研组整理的各学科示范专题，一键加入我的课程。
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
