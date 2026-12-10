import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { handleSafeDownload, resolveApiUrl } from '../services/api';
import { ArtifactItem } from '../types';
import { useAnimatedPresence } from '../utils/motion';
import { MathText } from './MathText';
import {
  IconAlertWarn,
  IconCalendarPlan,
  IconCloseX,
  IconDownloadBox,
  IconLessonDoc,
  IconMindMap,
  IconSlideDeck,
  IconTrashClean,
  IconVerifyCheck,
  IconVoiceWave,
} from './EduIcons';

interface ArtifactVaultDrawerProps {
  open: boolean;
  onClose: () => void;
  artifacts: ArtifactItem[];
  onOpenArtifact?: (art: ArtifactItem) => void;
  onDelete: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRelTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const dt = new Date(ts * 1000);
  return `${dt.getMonth() + 1}月${dt.getDate()}日`;
}

function categoryMeta(art: ArtifactItem): { label: string; icon: React.ReactNode } {
  const cat = art.category;
  const isPlanDoc = typeof art.meta?.plan_id === 'string' && Boolean(art.meta?.plan_id);
  if (cat === 'pptx') {
    return { label: '演示课件', icon: <IconSlideDeck size={18} color="var(--accent)" /> };
  }
  if (cat === 'mp3') {
    return { label: '试讲配音', icon: <IconVoiceWave size={18} color="var(--accent)" /> };
  }
  if (cat === 'ics') {
    return { label: '复习日程', icon: <IconCalendarPlan size={18} color="var(--warn)" /> };
  }
  if (isPlanDoc) {
    return { label: '学习计划', icon: <IconCalendarPlan size={18} color="var(--accent)" /> };
  }
  if (cat === 'drawio') {
    return { label: '思维导图', icon: <IconMindMap size={18} color="var(--accent)" /> };
  }
  if (cat === 'docx_exam_student') {
    return { label: '学生试卷', icon: <IconLessonDoc size={18} color="var(--accent)" /> };
  }
  if (cat === 'docx_exam_teacher') {
    return { label: '解析试卷', icon: <IconLessonDoc size={18} color="var(--success)" /> };
  }
  if (cat === 'docx_analytics') {
    return { label: '成绩报告', icon: <IconLessonDoc size={18} color="var(--seal)" /> };
  }
  return { label: '教学教案', icon: <IconLessonDoc size={18} color="var(--accent)" /> };
}

export const ArtifactVaultDrawer: React.FC<ArtifactVaultDrawerProps> = ({
  open,
  onClose,
  artifacts,
  onOpenArtifact,
  onDelete,
}) => {
  const { mounted, phase } = useAnimatedPresence(open, 180);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState<'all' | 'ppt' | 'lesson' | 'exam' | 'other'>('all');
  const [sortMode, setSortMode] = useState<'newest' | 'size'>('newest');
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(-1);
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const wasOpenRef = useRef(false);
  const suppressReturnFocusRef = useRef(false);
  const focusedCurrentOpenRef = useRef(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const catTabRefs = useRef<Record<'all' | 'ppt' | 'lesson' | 'exam' | 'other', HTMLButtonElement | null>>({
    all: null,
    ppt: null,
    lesson: null,
    exam: null,
    other: null,
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      suppressReturnFocusRef.current = false;
      focusedCurrentOpenRef.current = false;
      returnFocusRef.current = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      setConfirmDeleteId(null);
      setQuery('');
      setCatFilter('all');
      setActiveIdx(-1);
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      focusedCurrentOpenRef.current = false;
      const shouldSuppress = suppressReturnFocusRef.current;
      suppressReturnFocusRef.current = false;
      const prevEl = returnFocusRef.current;
      returnFocusRef.current = null;
      if (!shouldSuppress) {
        const raf = window.requestAnimationFrame(() => {
          if (prevEl?.isConnected) {
            prevEl.focus({ preventScroll: true });
          } else {
            document.querySelector<HTMLElement>('[data-testid="topbar-avatar-btn"]')?.focus({ preventScroll: true });
          }
        });
        return () => window.cancelAnimationFrame(raf);
      }
    }
  }, [open]);

  useEffect(() => {
    if (open && mounted && !focusedCurrentOpenRef.current) {
      focusedCurrentOpenRef.current = true;
      const raf = window.requestAnimationFrame(() => {
        (searchInputRef.current || closeBtnRef.current)?.focus();
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else if (query) {
          setQuery('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose, query, confirmDeleteId]);

  const queryMatchedArtifacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return artifacts;
    return artifacts.filter(
      (art) => art.title.toLowerCase().includes(q) || art.filename.toLowerCase().includes(q)
    );
  }, [artifacts, query]);

  const countByCategory = (list: ArtifactItem[]) => {
    const counts = { all: list.length, ppt: 0, lesson: 0, exam: 0, other: 0 };
    for (const art of list) {
      const isPlanDoc = typeof art.meta?.plan_id === 'string' && Boolean(art.meta?.plan_id);
      if (art.category === 'pptx' || art.category === 'mp3') counts.ppt += 1;
      else if (art.category === 'docx_lesson' && !isPlanDoc) counts.lesson += 1;
      else if (art.category.startsWith('docx_exam')) counts.exam += 1;
      else if (
        art.category === 'drawio' ||
        art.category === 'ics' ||
        art.category === 'docx_analytics' ||
        isPlanDoc
      ) {
        counts.other += 1;
      }
    }
    return counts;
  };

  const totalCatCounts = useMemo(() => countByCategory(artifacts), [artifacts]);
  const catCounts = useMemo(() => countByCategory(queryMatchedArtifacts), [queryMatchedArtifacts]);

  useEffect(() => {
    if (!query.trim() && catFilter !== 'all' && totalCatCounts[catFilter] === 0) {
      setCatFilter('all');
    }
  }, [catFilter, totalCatCounts, query]);

  const visibleCatTabs = useMemo(
    () =>
      (
        [
          { id: 'all', label: `全部 (${catCounts.all})` },
          { id: 'ppt', label: `课件 (${catCounts.ppt})` },
          { id: 'lesson', label: `教案 (${catCounts.lesson})` },
          { id: 'exam', label: `试卷 (${catCounts.exam})` },
          { id: 'other', label: `导图/其他 (${catCounts.other})` },
        ] as const
      ).filter((t) => t.id === 'all' || totalCatCounts[t.id] > 0),
    [catCounts, totalCatCounts]
  );

  const filteredArtifacts = useMemo(() => {
    const matched = queryMatchedArtifacts.filter((art) => {
      const isPlanDoc = typeof art.meta?.plan_id === 'string' && Boolean(art.meta?.plan_id);
      if (catFilter === 'ppt' && art.category !== 'pptx' && art.category !== 'mp3') return false;
      if (catFilter === 'lesson' && (art.category !== 'docx_lesson' || isPlanDoc)) return false;
      if (catFilter === 'exam' && !art.category.startsWith('docx_exam')) return false;
      if (
        catFilter === 'other' &&
        art.category !== 'drawio' &&
        art.category !== 'ics' &&
        art.category !== 'docx_analytics' &&
        !isPlanDoc
      ) {
        return false;
      }
      return true;
    });
    return [...matched].sort((a, b) => {
      if (sortMode === 'size') {
        return (b.size_bytes || 0) - (a.size_bytes || 0);
      }
      const ta = a.updated_at || a.created_at || 0;
      const tb = b.updated_at || b.created_at || 0;
      return tb - ta;
    });
  }, [queryMatchedArtifacts, catFilter, sortMode]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`drawer-backdrop ${phase}`} onClick={onClose} data-testid="artifact-vault-drawer">
      <div
        className={`drawer-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="artifact-vault-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <h3 id="artifact-vault-drawer-title" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>已生成文件</h3>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
              随时下载或管理保存的课件、教案、试卷与导图
            </div>
          </div>
          <button ref={closeBtnRef} type="button" className="btn btn-ghost btn-sm" aria-label="关闭" onClick={onClose}>
            <IconCloseX size={18} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(artifacts.length > 2 || catFilter !== 'all' || Boolean(query.trim())) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="artifact-vault-filter-bar">
              <div className="hk-input-clear-wrap" style={{ width: '100%' }}>
                <input
                  ref={searchInputRef}
                  className="input"
                  style={{ height: 34, fontSize: 12.5, borderRadius: 999, paddingLeft: 14 }}
                  placeholder="筛选文件名或课题…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Escape' && query) {
                      e.preventDefault();
                      e.stopPropagation();
                      setQuery('');
                      setActiveIdx(-1);
                      return;
                    }
                    if (e.key === 'ArrowDown' && filteredArtifacts.length > 0) {
                      e.preventDefault();
                      const next = activeIdx < 0 ? 0 : (activeIdx + 1) % filteredArtifacts.length;
                      setActiveIdx(next);
                      window.requestAnimationFrame(() => {
                        cardRefs.current[next]?.scrollIntoView({ block: 'nearest' });
                      });
                    } else if (e.key === 'ArrowUp' && filteredArtifacts.length > 0) {
                      e.preventDefault();
                      const next =
                        activeIdx <= 0 ? filteredArtifacts.length - 1 : (activeIdx - 1) % filteredArtifacts.length;
                      setActiveIdx(next);
                      window.requestAnimationFrame(() => {
                        cardRefs.current[next]?.scrollIntoView({ block: 'nearest' });
                      });
                    } else if (e.key === 'Enter' && activeIdx >= 0 && filteredArtifacts[activeIdx] && onOpenArtifact) {
                      e.preventDefault();
                      suppressReturnFocusRef.current = true;
                      onOpenArtifact(filteredArtifacts[activeIdx]);
                    }
                  }}
                />
                {query && (
                  <button
                    type="button"
                    className="hk-input-clear-btn"
                    aria-label="清空筛选词"
                    onClick={() => setQuery('')}
                  >
                    ×
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div
                  role="tablist"
                  aria-label="文件类型筛选"
                  style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    if (visibleCatTabs.length <= 1) return;
                    e.preventDefault();
                    const curIdx = Math.max(
                      0,
                      visibleCatTabs.findIndex((t) => t.id === catFilter)
                    );
                    const nextIdx =
                      (curIdx + (e.key === 'ArrowRight' ? 1 : visibleCatTabs.length - 1)) %
                      visibleCatTabs.length;
                    const nextTab = visibleCatTabs[nextIdx];
                    setCatFilter(nextTab.id);
                    catTabRefs.current[nextTab.id]?.focus();
                  }}
                >
                  {visibleCatTabs.map((tab) => (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        catTabRefs.current[tab.id] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={catFilter === tab.id}
                      tabIndex={catFilter === tab.id ? 0 : -1}
                      className={`hk-chip-btn tabular-nums ${catFilter === tab.id ? 'active' : ''}`}
                      style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                      onClick={() => setCatFilter(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ height: 28, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => setSortMode((m) => (m === 'newest' ? 'size' : 'newest'))}
                  title="切换文件排序方式"
                  data-testid="vault-sort-btn"
                >
                  {sortMode === 'newest' ? '最新 ↓' : '大小 ↓'}
                </button>
              </div>
            </div>
          )}

          {artifacts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--ink-muted)', fontSize: 13.5 }}>
              暂无已生成的文件，制作教案、课件、试卷或成绩报告后会自动保存在这里。
            </div>
          ) : filteredArtifacts.length === 0 ? (
            <div className="hk-stage-swap" style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--ink-muted)', fontSize: 13 }}>
              <div>没有匹配当前筛选条件的文件</div>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setQuery('');
                  setCatFilter('all');
                }}
                data-testid="vault-clear-filter-btn"
              >
                清除筛选 · 查看全部 ({artifacts.length})
              </button>
            </div>
          ) : (
            <div key={`${catFilter}-${sortMode}-${Boolean(query.trim())}`} className="hk-stage-swap" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {filteredArtifacts.map((art, artIdx) => {
                const meta = categoryMeta(art);
                const relTime = formatRelTime(art.updated_at || art.created_at);
                const isConfirming = confirmDeleteId === art.id;
                const isRoved = activeIdx === artIdx;
                const openLabel =
                  art.category === 'docx_exam_student'
                    ? '在线作答'
                    : art.category === 'docx_exam_teacher'
                    ? '查看解析'
                    : art.category === 'ics'
                    ? '查看日历'
                    : '打开';
                return (
                  <div
                    key={art.id}
                    ref={(el) => {
                      cardRefs.current[artIdx] = el;
                    }}
                    className="card-compact"
                    data-active={isRoved ? 'true' : undefined}
                    onMouseEnter={() => {
                      if (activeIdx >= 0) setActiveIdx(artIdx);
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      borderColor: isRoved ? 'var(--accent)' : undefined,
                      background: isRoved ? 'var(--accent-soft)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <div
                        role={!isConfirming && onOpenArtifact ? 'button' : undefined}
                        tabIndex={!isConfirming && onOpenArtifact ? 0 : undefined}
                        onClick={() => {
                          if (isConfirming || !onOpenArtifact) return;
                          suppressReturnFocusRef.current = true;
                          onOpenArtifact(art);
                        }}
                        onKeyDown={(e) => {
                          if (isConfirming || !onOpenArtifact) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            suppressReturnFocusRef.current = true;
                            onOpenArtifact(art);
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 10,
                          minWidth: 0,
                          flex: 1,
                          cursor: !isConfirming && onOpenArtifact ? 'pointer' : 'default',
                        }}
                      >
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            background: 'var(--bg-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {meta.icon}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink-primary)', lineHeight: 1.35 }}>
                            <MathText inline text={art.title} highlightQuery={query} />
                          </div>
                          <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {meta.label} · {formatBytes(art.size_bytes)}
                            {relTime ? ` · ${relTime}` : ''}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        {!isConfirming && onOpenArtifact && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              suppressReturnFocusRef.current = true;
                              onOpenArtifact(art);
                            }}
                            data-testid={`vault-open-${art.id}`}
                          >
                            {openLabel}
                          </button>
                        )}
                        {!isConfirming && (() => {
                          const keepNative = art.category === 'ics' || art.category === 'audio' || art.category === 'drawio' || /\.(ics|mp3|wav|drawio)$/i.test(art.filename || '');
                          const dlUrl = keepNative
                            ? art.download_url
                            : `${art.download_url}${art.download_url.includes('?') ? '&' : '?'}format=pdf`;
                          const dlName = keepNative
                            ? art.filename
                            : `${String(art.filename || art.title || '导出文档').replace(/\.[^.]+$/, '')}.pdf`;
                          return (
                            <a
                              href={resolveApiUrl(dlUrl)}
                              download={dlName}
                              onClick={(e) => handleSafeDownload(e, dlUrl, dlName)}
                              className={`btn btn-sm ${onOpenArtifact ? 'btn-surface' : 'btn-primary'}`}
                              style={{ textDecoration: 'none' }}
                            >
                              <IconDownloadBox size={13} /> {keepNative ? '下载' : '下载 PDF'}
                            </a>
                          );
                        })()}
                        {isConfirming ? (
                          <span className="hk-inline-confirm">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDelete(art.id);
                              }}
                            >
                              确认删除
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmDeleteId(art.id)}
                            aria-label="删除文件"
                            title="删除此文件"
                          >
                            <IconTrashClean size={14} color="var(--danger)" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="badge badge-info">{meta.label}</span>
                      <span className="badge badge-neutral mono-num">{formatBytes(art.size_bytes)}</span>
                      {art.verified_status === 'verified' ? (
                        <span className="badge badge-verified">
                          <IconVerifyCheck size={12} /> 已核对
                        </span>
                      ) : (
                        <span className="badge badge-warn">
                          <IconAlertWarn size={12} /> 待复核
                        </span>
                      )}
                      {art.revision_count > 0 && (
                        <span className="badge badge-neutral mono-num">修改 {art.revision_count} 次</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
