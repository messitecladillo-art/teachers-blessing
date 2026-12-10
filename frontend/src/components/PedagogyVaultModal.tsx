import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DISCIPLINE_TAXONOMY } from '../data/disciplineTaxonomy';
import { apiJson } from '../services/api';
import { DisciplineDomain, PedagogyTopic } from '../types';
import { smoothScrollBehavior, useAnimatedPresence } from '../utils/motion';
import { CopyActionBtn } from './CopyActionBtn';
import {
  IconAlertWarn,
  IconCloseX,
  IconCompassBook,
  IconCompassRuler,
  IconExamPaper,
  IconLessonDoc,
  IconMindMap,
  IconSlideDeck,
  IconSparkPulse,
} from './EduIcons';
import { MathText } from './MathText';

interface PedagogyVaultModalProps {
  open: boolean;
  onClose: () => void;
  onApplyToTutor: (topic: PedagogyTopic) => void;
  onApplyToLesson: (topic: PedagogyTopic) => void;
  onApplyToPpt: (topic: PedagogyTopic) => void;
  onApplyToExam?: (topic: PedagogyTopic) => void;
  onCreateMindmap?: (topic: PedagogyTopic) => Promise<void> | void;
  onCraftCourse?: (topic: PedagogyTopic) => void;
  onOpenSandbox?: (topic: PedagogyTopic) => void;
}

export const PedagogyVaultModal: React.FC<PedagogyVaultModalProps> = ({
  open,
  onClose,
  onApplyToTutor,
  onApplyToLesson,
  onApplyToPpt,
  onApplyToExam,
  onCreateMindmap,
  onCraftCourse,
  onOpenSandbox,
}) => {
  const { mounted, phase } = useAnimatedPresence(open);
  const [topics, setTopics] = useState<PedagogyTopic[]>([]);
  const [domains, setDomains] = useState<DisciplineDomain[]>(DISCIPLINE_TAXONOMY);
  const [activeDomainId, setActiveDomainId] = useState('all');
  const [activeBranch, setActiveBranch] = useState('全部');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<PedagogyTopic | null>(null);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [creatingMapId, setCreatingMapId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const detailRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const suppressReturnFocusRef = useRef(false);
  const focusedOnOpenRef = useRef(false);
  const wasOpenRef = useRef(false);
  const creatingMapRef = useRef<string | null>(null);
  creatingMapRef.current = creatingMapId;
  const itemBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stepRef = useRef<(delta: 1 | -1) => void>(() => {});
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      suppressReturnFocusRef.current = false;
      focusedOnOpenRef.current = false;
      setActionError('');
      setCreatingMapId(null);
    } else if (!open && wasOpenRef.current) {
      focusedOnOpenRef.current = false;
      const shouldRestore = !suppressReturnFocusRef.current;
      suppressReturnFocusRef.current = false;
      const returnEl = prevFocusRef.current;
      prevFocusRef.current = null;
      if (shouldRestore && returnEl) {
        window.requestAnimationFrame(() => {
          if (returnEl.isConnected) returnEl.focus();
        });
      }
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || !mounted || focusedOnOpenRef.current) return;
    focusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    if (topics.length === 0) setLoadingTopics(true);
    apiJson<{ topics: PedagogyTopic[]; domains?: DisciplineDomain[] }>('/api/pedagogy/topics')
      .then((res) => {
        setTopics(res.topics || []);
        if (res.domains?.length) setDomains(res.domains);
        setSelected((curr) => curr || res.topics?.[0] || null);
      })
      .catch(() => {})
      .finally(() => setLoadingTopics(false));

    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || creatingMapRef.current) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (queryRef.current) {
          setQuery('');
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        stepRef.current(e.key === 'ArrowDown' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);

  const activeDomObj = domains.find((d) => d.id === activeDomainId) || null;
  const visibleBranches = useMemo(() => {
    if (!activeDomObj) return [];
    return activeDomObj.branches.filter((br) =>
      topics.some((t) => t.domain_id === activeDomObj.id && t.branch === br.name)
    );
  }, [activeDomObj, topics]);

  useEffect(() => {
    if (
      activeDomObj &&
      activeBranch !== '全部' &&
      visibleBranches.length > 0 &&
      !visibleBranches.some((br) => br.name === activeBranch)
    ) {
      setActiveBranch('全部');
    }
  }, [activeDomObj, activeBranch, visibleBranches]);

  const queryMatchedTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return topics;
    return topics.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.branch || '').toLowerCase().includes(q) ||
        (t.domain_name || '').toLowerCase().includes(q) ||
        t.keywords.some((k) => k.toLowerCase().includes(q)) ||
        t.board_punchline.toLowerCase().includes(q)
    );
  }, [topics, query]);

  const domainHitCounts = useMemo(() => {
    const map: Record<string, number> = { all: queryMatchedTopics.length };
    for (const d of domains) map[d.id] = 0;
    for (const t of queryMatchedTopics) {
      if (t.domain_id) map[t.domain_id] = (map[t.domain_id] || 0) + 1;
    }
    return map;
  }, [queryMatchedTopics, domains]);

  const filtered = useMemo(
    () =>
      queryMatchedTopics.filter((t) => {
        const matchDom = activeDomainId === 'all' || t.domain_id === activeDomainId;
        const matchBranch = activeBranch === '全部' || t.branch === activeBranch;
        return matchDom && matchBranch;
      }),
    [queryMatchedTopics, activeDomainId, activeBranch]
  );

  useEffect(() => {
    if (filtered.length === 0) {
      if (selected !== null) setSelected(null);
      return;
    }
    if (!selected || !filtered.some((item) => item.id === selected.id)) {
      setSelected(filtered[0]);
    }
  }, [filtered, selected]);

  useEffect(() => {
    detailRef.current?.scrollTo({ top: 0 });
    setActionError('');
  }, [selected?.id]);

  const handleStepSelection = (delta: 1 | -1) => {
    if (filtered.length === 0) return;
    const curIdx = selected ? filtered.findIndex((t) => t.id === selected.id) : -1;
    const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + filtered.length) % filtered.length;
    const nextTopic = filtered[nextIdx];
    if (!nextTopic) return;
    setSelected(nextTopic);
    window.requestAnimationFrame(() => {
      itemBtnRefs.current[nextTopic.id]?.scrollIntoView({ block: 'nearest' });
    });
  };
  stepRef.current = handleStepSelection;

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`modal-backdrop ${phase}`}
      onClick={() => {
        if (!creatingMapId) onClose();
      }}
      data-testid="pedagogy-vault-modal"
    >
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-label="学科专题知识库"
        style={{ width: 'min(1120px, 96vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--border-hairline)' }}>
          <div>
            <h2 className="serif-heading" style={{ margin: 0, fontSize: 20, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconCompassBook size={20} color="var(--accent)" />
              学科专题知识库
            </h2>
            <div className="tabular-nums" style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 3 }}>
              {domains.length} 个学科分类 · 共 {topics.length} 个精选专题，提供讲解步骤、引导问题与易错反例
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="关闭" disabled={Boolean(creatingMapId)} onClick={onClose}>
            <IconCloseX size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="hk-input-clear-wrap">
              <input
                ref={searchInputRef}
                className="input"
                style={{ width: 250 }}
                placeholder="搜索学科、公式、专题关键词…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                data-testid="pedagogy-search-input"
              />
              {query && (
                <button
                  type="button"
                  className="hk-input-clear-btn"
                  aria-label="清空搜索词"
                  onClick={() => setQuery('')}
                >
                  ×
                </button>
              )}
            </div>
            <div
              role="tablist"
              aria-label="学科领域筛选"
              style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const domIds = ['all', ...domains.map((d) => d.id)];
                const curIdx = Math.max(0, domIds.indexOf(activeDomainId));
                const nextId = domIds[(curIdx + (e.key === 'ArrowRight' ? 1 : domIds.length - 1)) % domIds.length];
                setActiveDomainId(nextId);
                setActiveBranch('全部');
                const container = e.currentTarget;
                window.requestAnimationFrame(() => {
                  container.querySelector<HTMLButtonElement>(`[data-dom-tab="${nextId}"]`)?.focus();
                });
              }}
            >
              <button
                type="button"
                role="tab"
                data-dom-tab="all"
                aria-selected={activeDomainId === 'all'}
                tabIndex={activeDomainId === 'all' ? 0 : -1}
                className={`btn btn-sm tabular-nums ${activeDomainId === 'all' ? 'btn-primary' : 'btn-surface'}`}
                onClick={() => {
                  setActiveDomainId('all');
                  setActiveBranch('全部');
                }}
              >
                全科总览 ({domainHitCounts.all})
              </button>
              {domains.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="tab"
                  data-dom-tab={d.id}
                  aria-selected={activeDomainId === d.id}
                  tabIndex={activeDomainId === d.id ? 0 : -1}
                  className={`btn btn-sm tabular-nums ${activeDomainId === d.id ? 'btn-primary' : 'btn-surface'}`}
                  onClick={() => {
                    setActiveDomainId(d.id);
                    setActiveBranch('全部');
                  }}
                >
                  {query.trim() ? `${d.short_name} (${domainHitCounts[d.id] || 0})` : d.short_name}
                </button>
              ))}
            </div>
          </div>

          {activeDomObj && visibleBranches.length > 0 && (
            <div
              role="tablist"
              aria-label="细分方向筛选"
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const brNames = ['全部', ...visibleBranches.map((b) => b.name)];
                const curIdx = Math.max(0, brNames.indexOf(activeBranch));
                const nextName = brNames[(curIdx + (e.key === 'ArrowRight' ? 1 : brNames.length - 1)) % brNames.length];
                setActiveBranch(nextName);
                const container = e.currentTarget;
                window.requestAnimationFrame(() => {
                  const idx = brNames.indexOf(nextName);
                  container.querySelectorAll<HTMLButtonElement>('[role="tab"]')[idx]?.focus();
                });
              }}
            >
              <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>细分方向：</span>
              <button
                type="button"
                role="tab"
                aria-selected={activeBranch === '全部'}
                tabIndex={activeBranch === '全部' ? 0 : -1}
                className={`hk-chip-btn ${activeBranch === '全部' ? 'active' : ''}`}
                style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                onClick={() => setActiveBranch('全部')}
              >
                全部
              </button>
              {visibleBranches.map((br) => (
                <button
                  key={br.id}
                  type="button"
                  role="tab"
                  aria-selected={activeBranch === br.name}
                  tabIndex={activeBranch === br.name ? 0 : -1}
                  className={`hk-chip-btn ${activeBranch === br.name ? 'active' : ''}`}
                  style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                  onClick={() => setActiveBranch(br.name)}
                >
                  {br.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {loadingTopics && topics.length === 0 ? (
          <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13.5 }}>
            正在加载学科专题库…
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 8 }}>
              未找到匹配的学科专题
            </div>
            <button
              type="button"
              className="btn btn-surface btn-sm"
              onClick={() => {
                setQuery('');
                setActiveDomainId('all');
                setActiveBranch('全部');
              }}
            >
              清空筛选条件
            </button>
          </div>
        ) : (
          <div className="hk-pedagogy-vault-grid">
            <div
              className="hk-pedagogy-vault-list"
              style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: '60vh', overflowY: 'auto', paddingRight: 4 }}
            >
              {filtered.map((t) => (
                <button
                  key={t.id}
                  ref={(el) => {
                    itemBtnRefs.current[t.id] = el;
                  }}
                  type="button"
                  className={`spine-item ${selected?.id === t.id ? 'active' : ''}`}
                  data-testid={`pedagogy-topic-item-${t.id}`}
                  style={{ padding: '9px 11px', flexDirection: 'column', alignItems: 'flex-start', gap: 3, height: 'auto' }}
                  onClick={() => {
                    setSelected(t);
                    if (typeof window !== 'undefined' && window.innerWidth <= 900) {
                      window.requestAnimationFrame(() => {
                        detailRef.current?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'nearest' });
                      });
                    }
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 12.5, lineHeight: 1.4, textAlign: 'left' }}>
                    <MathText inline text={t.title} highlightQuery={query} />
                  </div>
                  <div style={{ fontSize: 11, opacity: 0.78 }}>
                    {t.domain_name || t.subject} · {t.branch || t.grade_level}
                  </div>
                </button>
              ))}
            </div>

            {selected && (
              <div
                key={selected.id}
                ref={detailRef}
                className="hk-view-enter"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  maxHeight: '60vh',
                  overflowY: 'auto',
                  padding: '14px 16px',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, paddingBottom: 10, borderBottom: '1px solid var(--border-hairline)' }}>
                  <div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="stamp-badge stamp-accent">{selected.domain_name || selected.subject}</span>
                      {selected.branch && <span className="stamp-badge stamp-neutral">{selected.branch}</span>}
                      <span className="stamp-badge stamp-neutral">{selected.grade_level}</span>
                    </div>
                    <h3 className="serif-heading" style={{ margin: '8px 0 0', fontSize: 18, fontWeight: 600 }}>
                      <MathText inline text={selected.title} />
                    </h3>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <CopyActionBtn
                      label="复制要点"
                      className="btn btn-surface btn-sm"
                      getText={() =>
                        [
                          `# ${selected.title}（${selected.subject} · ${selected.grade_level}）`,
                          selected.core_formula_latex ? `核心公式：${selected.core_formula_latex}` : '',
                          `课堂导入：${selected.micro_teaching_hook}`,
                          `讲解步骤：${(selected.teaching_flow || []).join(' → ')}`,
                          `常见易错点：${(selected.pitfalls_and_counterexamples || []).join('；')}`,
                          `板书金句：${selected.board_punchline}`,
                        ]
                          .filter(Boolean)
                          .join('\n')
                      }
                    />
                    {onCreateMindmap && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={Boolean(creatingMapId)}
                        data-testid="pedagogy-create-mindmap-btn"
                        onClick={async () => {
                          if (creatingMapId) return;
                          setActionError('');
                          setCreatingMapId(selected.id);
                          try {
                            await onCreateMindmap(selected);
                            suppressReturnFocusRef.current = true;
                            onClose();
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : '生成结构导图失败，请稍后重试');
                          } finally {
                            setCreatingMapId(null);
                          }
                        }}
                      >
                        <IconMindMap size={14} color="var(--accent)" />{' '}
                        {creatingMapId === selected.id ? '生成导图中…' : '生成导图'}
                      </button>
                    )}
                    {selected.sandbox_preset && onOpenSandbox && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={Boolean(creatingMapId)}
                        data-testid="pedagogy-open-sandbox-btn"
                        onClick={() => {
                          suppressReturnFocusRef.current = true;
                          onOpenSandbox(selected);
                          onClose();
                        }}
                      >
                        <IconCompassRuler size={14} color="var(--accent)" />
                        <span>交互画板</span>
                      </button>
                    )}
                    {onCraftCourse && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={Boolean(creatingMapId)}
                        data-testid="pedagogy-craft-course-btn"
                        onClick={() => {
                          suppressReturnFocusRef.current = true;
                          onCraftCourse(selected);
                          onClose();
                        }}
                      >
                        <IconSparkPulse size={14} color="var(--accent)" />
                        <span>打造课程</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={Boolean(creatingMapId)}
                      onClick={() => {
                        suppressReturnFocusRef.current = true;
                        onApplyToTutor(selected);
                        onClose();
                      }}
                    >
                      <IconSparkPulse size={14} color="var(--accent)" /> 去答疑
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      disabled={Boolean(creatingMapId)}
                      onClick={() => {
                        suppressReturnFocusRef.current = true;
                        onApplyToLesson(selected);
                        onClose();
                      }}
                    >
                      <IconLessonDoc size={14} color="var(--accent)" /> 写教案
                    </button>
                    {onApplyToExam && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        disabled={Boolean(creatingMapId)}
                        onClick={() => {
                          suppressReturnFocusRef.current = true;
                          onApplyToExam(selected);
                          onClose();
                        }}
                        data-testid="pedagogy-apply-exam-btn"
                      >
                        <IconExamPaper size={14} color="var(--accent)" />
                        <span>出测验卷</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={Boolean(creatingMapId)}
                      onClick={() => {
                        suppressReturnFocusRef.current = true;
                        onApplyToPpt(selected);
                        onClose();
                      }}
                    >
                      <IconSlideDeck size={14} /> 转为课件
                    </button>
                  </div>
                </div>

                {actionError && (
                  <div className="callout-danger hk-stage-swap" style={{ fontSize: 12.5 }}>
                    {actionError}
                  </div>
                )}

                {selected.core_formula_latex && (
                  <div style={{ padding: '8px 12px', borderLeft: '3px solid var(--accent)', background: 'var(--bg-paper)', borderRadius: '0 8px 8px 0', fontSize: 13 }}>
                    <strong>核心公式与结论：</strong>
                    <MathText text={selected.core_formula_latex} />
                  </div>
                )}

                <div className="callout-pedagogy" style={{ fontSize: 13 }}>
                  <strong style={{ color: 'var(--accent)' }}>课堂导入参考：</strong>
                  {selected.micro_teaching_hook}
                </div>

                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>直观理解角度</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
                    {selected.intuition_models.map((im) => (
                      <div key={im.name} style={{ padding: '6px 0 6px 12px', borderLeft: '2px solid var(--border-strong)', fontSize: 12.5 }}>
                        <div style={{ fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 3 }}>{im.name}</div>
                        <div style={{ color: 'var(--ink-secondary)', lineHeight: 1.58 }}><MathText text={im.desc} /></div>
                      </div>
                    ))}
                  </div>
                </div>

                {(selected.socratic_chain || []).length > 0 && (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>分步引导问题</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
                      {(selected.socratic_chain || []).map((sc, i) => (
                        <div key={i} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)' }}>
                          <strong style={{ color: 'var(--seal)' }}>[{sc.step}] </strong>
                          <MathText text={sc.question} />
                          <div style={{ color: 'var(--ink-secondary)', marginTop: 2 }}>↳ 提示：<MathText text={sc.insight} /></div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(selected.interdisciplinary_links || []).length > 0 && (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>跨学科关联</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
                      {(selected.interdisciplinary_links || []).map((lk, i) => (
                        <div key={i} style={{ padding: '6px 10px', borderLeft: '2px solid var(--warn)', background: 'var(--warn-soft)', borderRadius: '0 8px 8px 0' }}>
                          <strong>[{lk.domain}] {lk.title}：</strong>
                          <MathText text={lk.mechanism} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>建议讲解步骤</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                    {selected.teaching_flow.map((step, i) => (
                      <div key={i} style={{ padding: '4px 8px', borderBottom: '1px solid var(--border-hairline)' }}>
                        <MathText text={step} />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="callout-danger">
                  <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--seal)', marginBottom: 5, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <IconAlertWarn size={14} color="var(--seal)" /> 常见易错点与反例
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6 }}>
                    {selected.pitfalls_and_counterexamples.map((p, idx) => (
                      <li key={idx}><MathText text={p} /></li>
                    ))}
                  </ul>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12.5, paddingTop: 6, borderTop: '1px solid var(--border-hairline)' }}>
                  <span>
                    <strong>要点总结：</strong>
                    <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{selected.board_punchline}</span>
                  </span>
                  <a href={selected.zhihu_reference_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                    查看参考讨论 ↗
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
