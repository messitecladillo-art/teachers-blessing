import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiJson } from '../services/api';
import { CourseRecord, MarketplaceCourse } from '../types';
import { assetUrl } from '../utils/assets';
import { smoothScrollBehavior, useAnimatedPresence } from '../utils/motion';

function normCourseTitle(s: string): string {
  return (s || '').replace(/[\s的·：:—\-()（）]/g, '').toLowerCase();
}

interface HkMarketplaceViewProps {
  courses?: CourseRecord[];
  onOpenExistingCourse?: (course: CourseRecord) => void;
  onCourseEnrolled: (course: CourseRecord) => void;
}

export const HkMarketplaceView: React.FC<HkMarketplaceViewProps> = ({
  courses = [],
  onOpenExistingCourse,
  onCourseEnrolled,
}) => {
  const [tabMode, setTabMode] = useState<'curated' | 'teaching'>('curated');
  const [category, setCategory] = useState('全部');
  const [categories, setCategories] = useState<string[]>(['全部']);
  const [bento, setBento] = useState<MarketplaceCourse[]>([]);
  const [items, setItems] = useState<MarketplaceCourse[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [enrollingId, setEnrollingId] = useState('');
  const [previewItem, setPreviewItem] = useState<MarketplaceCourse | null>(null);
  const [cachedPreview, setCachedPreview] = useState<MarketplaceCourse | null>(null);
  const { mounted: previewMounted, phase: previewPhase } = useAnimatedPresence(Boolean(previewItem));
  const reqSeqRef = useRef(0);
  const catBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const previewCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const previewPrevFocusRef = useRef<HTMLElement | null>(null);
  const previewFocusedOnOpenRef = useRef(false);
  const previewWasOpenRef = useRef(false);
  const suppressPreviewRestoreRef = useRef(false);
  const desiredMode = tabMode === 'teaching' ? 'teaching' : 'self_study';

  useEffect(() => {
    const isOpen = Boolean(previewItem);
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
  }, [previewItem]);

  useEffect(() => {
    if (!previewItem || !previewMounted || previewFocusedOnOpenRef.current) return;
    previewFocusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      previewCloseBtnRef.current?.focus();
    });
  }, [previewItem, previewMounted]);

  const findEnrolled = useCallback(
    (title: string): CourseRecord | undefined => {
      const target = normCourseTitle(title);
      if (!target) return undefined;
      return courses.find(
        (c) => normCourseTitle(c.title) === target && (c.mode || 'self_study') === desiredMode
      );
    },
    [courses, desiredMode]
  );

  useEffect(() => {
    if (previewItem) setCachedPreview(previewItem);
  }, [previewItem]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || enrollingId) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPreviewItem(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [previewItem, enrollingId]);

  const loadMarketplace = async (cat: string, qText: string, mode: 'curated' | 'teaching') => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = new URLSearchParams({ category: cat, q: qText, tab: mode }).toString();
      const res = await apiJson<{
        categories: string[];
        featured_bento: MarketplaceCourse[];
        items: MarketplaceCourse[];
      }>(`/api/courses/marketplace?${qs}`);
      if (seq !== reqSeqRef.current) return;
      setCategories(res.categories || ['全部']);
      setBento(res.featured_bento || []);
      setItems(res.items || []);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '加载课程集市失败，请稍后重试');
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadMarketplace(category, debouncedQuery, tabMode);
  }, [category, debouncedQuery, tabMode]);

  const handleEnroll = async (marketId: string) => {
    setEnrollingId(marketId);
    setErrorMsg('');
    try {
      const res = await apiJson<{ course: CourseRecord }>('/api/courses/enroll', {
        method: 'POST',
        body: JSON.stringify({ market_id: marketId, mode: tabMode === 'teaching' ? 'teaching' : 'self_study' }),
      });
      if (res.course) {
        suppressPreviewRestoreRef.current = true;
        setPreviewItem(null);
        onCourseEnrolled(res.course);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加入课程失败，请稍后重试');
    } finally {
      setEnrollingId('');
    }
  };

  return (
    <div className="hk-page-wrap">
      {/* Centered Hero with Sky-Blue Highlight */}
      <div style={{ textAlign: 'center', margin: '10px auto 24px', maxWidth: 640 }}>
        <h1 style={{ margin: 0, fontSize: 'clamp(26px, 3vw, 34px)', fontWeight: 700, lineHeight: 1.35 }}>
          发现<span className="hk-brush-blue">最适合你的</span>课程
          <br />
          围绕清晰结构打造你的学习节奏
        </h1>

        <div style={{ marginTop: 18, display: 'flex', justifyContent: 'center' }}>
          <div
            className="hk-segmented"
            role="tablist"
            aria-label="课程集市模式切换"
            style={{ '--seg-count': 2, '--seg-index': tabMode === 'curated' ? 0 : 1 } as React.CSSProperties}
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
              aria-selected={tabMode === 'curated'}
              tabIndex={tabMode === 'curated' ? 0 : -1}
              className={`hk-segmented-btn ${tabMode === 'curated' ? 'active' : ''}`}
              onClick={() => setTabMode('curated')}
            >
              官方课程
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tabMode === 'teaching'}
              tabIndex={tabMode === 'teaching' ? 0 : -1}
              className={`hk-segmented-btn ${tabMode === 'teaching' ? 'active' : ''}`}
              onClick={() => setTabMode('teaching')}
            >
              专题教研集
            </button>
          </div>
        </div>

        <div className="hk-input-clear-wrap" style={{ marginTop: 16, maxWidth: 460, width: '100%', marginInline: 'auto' }}>
          <input
            className="input"
            style={{ borderRadius: 999, height: 42, paddingLeft: 18, paddingRight: 34, background: 'var(--bg-paper)', boxShadow: 'var(--shadow-paper)' }}
            placeholder="在课程集市中搜索学科、定理或课题..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
                e.stopPropagation();
                setQuery('');
                setDebouncedQuery('');
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="hk-input-clear-btn"
              aria-label="清空搜索词"
              onClick={() => {
                setQuery('');
                setDebouncedQuery('');
              }}
            >
              ×
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          className="callout-danger hk-stage-swap"
          style={{ marginBottom: 18, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            className="btn btn-surface btn-sm"
            onClick={() => void loadMarketplace(category, debouncedQuery, tabMode)}
          >
            重新加载
          </button>
        </div>
      )}

      {/* Bento Featured Grid */}
      {bento.length > 0 && !query.trim() && category === '全部' && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <span className="badge badge-neutral">精选</span>
            <span style={{ fontSize: 16, fontWeight: 700 }}>编辑精选</span>
          </div>

          <div className="hk-bento-grid">
            {bento.slice(0, 6).map((b) => {
              const enrolledBento = findEnrolled(b.title);
              return (
                <button
                  key={b.market_id}
                  type="button"
                  className={`hk-bento-card size-${b.size || 'medium'}`}
                  onClick={() => setPreviewItem(b)}
                >
                  <img src={assetUrl(b.cover_image)} alt={b.title} />
                  <div className="hk-bento-overlay">
                    <div className="hk-bento-meta-row">
                      <span className="hk-frosted-tag">{b.level}</span>
                      <span className="hk-frosted-tag">{b.hours}</span>
                      {enrolledBento && <span className="hk-frosted-tag">✓ 已加入</span>}
                    </div>
                    <div style={{ fontSize: b.size === 'hero' ? 22 : 15, fontWeight: 700, lineHeight: 1.3 }}>
                      {b.title}
                    </div>
                    {b.size === 'hero' && (
                      <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.88)', marginTop: 6, lineHeight: 1.5 }}>
                        {b.description}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 11-Category Horizontal Bar */}
      <div
        role="tablist"
        aria-label="课程学科分类"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          overflowX: 'auto',
          borderBottom: '1px solid var(--border-hairline)',
          paddingBottom: 10,
          marginBottom: 20,
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || categories.length === 0) return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            const curIdx = Math.max(0, categories.indexOf(category));
            const nextCat =
              e.key === 'Home'
                ? categories[0]
                : e.key === 'End'
                ? categories[categories.length - 1]
                : categories[(curIdx + (e.key === 'ArrowRight' ? 1 : -1) + categories.length) % categories.length];
            setCategory(nextCat);
            window.requestAnimationFrame(() => {
              const btn = catBtnRefs.current[nextCat];
              btn?.focus();
              btn?.scrollIntoView({ behavior: smoothScrollBehavior(), inline: 'center', block: 'nearest' });
            });
          }
        }}
      >
        {categories.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              ref={(el) => {
                catBtnRefs.current[cat] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => {
                setCategory(cat);
                window.requestAnimationFrame(() => {
                  catBtnRefs.current[cat]?.scrollIntoView({
                    behavior: smoothScrollBehavior(),
                    inline: 'center',
                    block: 'nearest',
                  });
                });
              }}
              style={{
                border: 'none',
                borderBottom: active ? '2px solid var(--ink-primary)' : '2px solid transparent',
                background: 'transparent',
                padding: '6px 2px',
                fontSize: 13.5,
                fontWeight: active ? 700 : 500,
                color: active ? 'var(--ink-primary)' : 'var(--ink-muted)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                fontFamily: 'inherit',
                transition: 'color 150ms var(--ease-out-expo), border-color 150ms var(--ease-out-expo)',
              }}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Course Cards Grid */}
      {loading && items.length === 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 18 }}>
          {[0, 1, 2].map((sk) => (
            <div
              key={sk}
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-hairline)',
                borderRadius: 16,
                overflow: 'hidden',
                paddingBottom: 16,
              }}
            >
              <div style={{ height: 148, background: 'var(--bg-subtle)' }} />
              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ width: '40%', height: 12, borderRadius: 4, background: 'var(--bg-subtle)' }} />
                <div style={{ width: '76%', height: 18, borderRadius: 4, background: 'var(--bg-subtle)' }} />
                <div style={{ width: '92%', height: 14, borderRadius: 4, background: 'var(--bg-subtle)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : !loading && items.length === 0 ? (
        <div className="paper-folio hk-stage-swap" style={{ textAlign: 'center', padding: '44px 24px' }}>
          <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 6 }}>
            未找到符合条件的集市课程
          </div>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 16 }}>
            当前分类「{category}」{query.trim() ? `与关键词「${query.trim()}」` : ''}下暂无匹配结果，可重置筛选查看全部专题。
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setCategory('全部');
              setQuery('');
              setDebouncedQuery('');
            }}
          >
            重置筛选条件
          </button>
        </div>
      ) : (
        <div
          key={`${tabMode}-${category}-${debouncedQuery}`}
          className="hk-stage-swap"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
            gap: 18,
            opacity: loading ? 0.56 : 1,
            transition: 'opacity 160ms var(--ease-out-expo)',
          }}
        >
          {items.slice(0, 24).map((it) => {
            const enrolled = findEnrolled(it.title);
            const canDirectOpen = Boolean(enrolled && enrolled.mode === desiredMode && onOpenExistingCourse);
            const isCompleted =
              (enrolled && (enrolled.status === 'completed' || enrolled.progress_pct >= 100)) ||
              (it as unknown as { status?: string; progress_pct?: number }).status === 'completed' ||
              ((it as unknown as { progress_pct?: number }).progress_pct ?? 0) >= 100;
            return (
              <div
                key={it.market_id}
                className="hk-market-card"
                role="button"
                tabIndex={0}
                aria-label={`预览课程：${it.title}`}
                data-testid={`market-card-${it.market_id}`}
                onClick={(e) => {
                  if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                  setPreviewItem(it);
                }}
                onKeyDown={(e) => {
                  if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPreviewItem(it);
                  }
                }}
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 16,
                  overflow: 'hidden',
                  boxShadow: 'var(--shadow-paper)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
              >
                <div>
                  <div style={{ height: 148, overflow: 'hidden', background: 'var(--bg-subtle)' }}>
                    <img
                      src={assetUrl(it.cover_image)}
                      alt={it.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                  <div style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>
                      <span>{it.subject}</span>
                      <span className="tabular-nums" style={{ color: enrolled ? 'var(--success)' : undefined }}>
                        {enrolled
                          ? isCompleted
                            ? '✓ 已完成'
                            : `✓ 已加入 · ${enrolled.progress_pct}%`
                          : `${isCompleted ? '已完成 · ' : ''}${it.level} · ${it.hours}`}
                      </span>
                    </div>
                    <div className="serif-heading" style={{ fontSize: 17, fontWeight: 700, marginTop: 6, color: 'var(--ink-primary)' }}>
                      {it.title}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 6, lineHeight: 1.5 }}>
                      {it.description}
                    </div>
                  </div>
                </div>

                <div style={{ padding: '0 16px 14px', display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${canDirectOpen ? 'btn-surface' : 'btn-primary'}`}
                    style={{ flex: 1 }}
                    disabled={enrollingId === it.market_id}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canDirectOpen && enrolled && onOpenExistingCourse) {
                        onOpenExistingCourse(enrolled);
                      } else {
                        void handleEnroll(it.market_id);
                      }
                    }}
                  >
                    {enrollingId === it.market_id
                      ? '加入中…'
                      : canDirectOpen
                      ? tabMode === 'teaching'
                        ? '✓ 已采用 · 进入课程'
                        : '✓ 已在课程库 · 进入学习'
                      : tabMode === 'teaching'
                      ? '采用此模板备课'
                      : '加入我的课程'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-surface btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewItem(it);
                    }}
                  >
                    预览
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Course Preview Modal (portaled to body for true viewport fixed positioning) */}
      {previewMounted && cachedPreview && typeof document !== 'undefined' && createPortal((() => {
        const previewEnrolled = findEnrolled(cachedPreview.title);
        const previewDirectOpen = Boolean(previewEnrolled && previewEnrolled.mode === desiredMode && onOpenExistingCourse);
        return (
          <div
            className={`modal-backdrop ${previewPhase}`}
            onClick={() => {
              if (!enrollingId) setPreviewItem(null);
            }}
          >
            <div
              className={`modal-panel ${previewPhase}`}
              role="dialog"
              aria-modal="true"
              aria-label={cachedPreview.title}
              style={{ maxWidth: 580, position: 'relative' }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                ref={previewCloseBtnRef}
                type="button"
                className="hk-circle-btn"
                aria-label="关闭预览"
                disabled={Boolean(enrollingId)}
                onClick={() => {
                  if (!enrollingId) setPreviewItem(null);
                }}
                style={{
                  position: 'absolute',
                  top: 14,
                  right: 14,
                  zIndex: 2,
                  width: 30,
                  height: 30,
                  background: 'var(--bg-elevated)',
                  boxShadow: 'var(--shadow-paper)',
                }}
              >
                ✕
              </button>
              <div style={{ height: 190, borderRadius: 12, overflow: 'hidden', marginBottom: 16 }}>
                <img
                  src={assetUrl(cachedPreview.cover_image)}
                  alt={cachedPreview.title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-info">{cachedPreview.subject}</span>
                <span className="badge badge-neutral">{cachedPreview.level}</span>
                <span className="badge badge-neutral">{cachedPreview.hours}</span>
                {previewEnrolled && (
                  <span className="badge badge-verified tabular-nums">
                    ✓ 已在课程库（进度 {previewEnrolled.progress_pct}%）
                  </span>
                )}
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 22 }}>{cachedPreview.title}</h2>
              <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
                {cachedPreview.description}
              </p>
              <div
                style={{
                  background: 'var(--bg-subtle)',
                  borderRadius: 12,
                  padding: '10px 12px',
                  marginBottom: 16,
                  fontSize: 12.5,
                  color: 'var(--ink-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <span>适用学段：<strong>{cachedPreview.grade_level}</strong></span>
                  <span>课程策划：<strong>{cachedPreview.curator}</strong></span>
                </div>
                {previewEnrolled?.units && previewEnrolled.units.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    {previewEnrolled.units.slice(0, 4).map((u) => (
                      <span key={u.unit_index} className="badge badge-neutral">
                        单元 {u.unit_index} · {u.title}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    加入后自动配置互动白板讲堂、分步板书大纲、随堂微测与学科速查表。
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-surface btn-sm"
                  disabled={Boolean(enrollingId)}
                  onClick={() => {
                    if (!enrollingId) setPreviewItem(null);
                  }}
                >
                  关闭
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={enrollingId === cachedPreview.market_id}
                  onClick={() => {
                    if (previewDirectOpen && previewEnrolled && onOpenExistingCourse) {
                      suppressPreviewRestoreRef.current = true;
                      setPreviewItem(null);
                      onOpenExistingCourse(previewEnrolled);
                    } else {
                      void handleEnroll(cachedPreview.market_id);
                    }
                  }}
                >
                  {enrollingId === cachedPreview.market_id
                    ? '加入中…'
                    : previewDirectOpen
                    ? '进入课程空间 →'
                    : '加入并进入课程空间'}
                </button>
              </div>
            </div>
          </div>
        );
      })(), document.body)}
    </div>
  );
};
