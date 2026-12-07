import React, { useMemo, useRef, useState } from 'react';
import { DISCIPLINE_TAXONOMY } from '../data/disciplineTaxonomy';
import {
  DisciplineDomain,
  PedagogyTopic,
  SandboxPresetConfig,
} from '../types';
import { useAutoDismiss } from '../utils/motion';
import {
  IconCompassBook,
  IconFunctionCurve,
  IconLessonDoc,
  IconMindMap,
  IconSparkPulse,
} from './EduIcons';
import { MathText } from './MathText';

interface InterdisciplinaryMatrixSectionProps {
  topics: PedagogyTopic[];
  domains?: DisciplineDomain[];
  onLoadSandbox: (preset: SandboxPresetConfig) => void;
  onCreateMindmap: (topic: PedagogyTopic) => void;
  onApplyToTutor: (topic: PedagogyTopic) => void;
  onApplyToLesson: (topic: PedagogyTopic) => void;
  onApplyToPpt?: (topic: PedagogyTopic) => void;
  onOpenVault?: () => void;
}

export const InterdisciplinaryMatrixSection: React.FC<InterdisciplinaryMatrixSectionProps> = ({
  topics,
  domains = DISCIPLINE_TAXONOMY,
  onLoadSandbox,
  onCreateMindmap,
  onApplyToTutor,
  onApplyToLesson,
  onApplyToPpt,
  onOpenVault,
}) => {
  const [activeDomainId, setActiveDomainId] = useState<string>('featured');
  const [activeBranch, setActiveBranch] = useState<string>('全部');
  const [searchQ, setSearchQ] = useState<string>('');
  const [showAllMatches, setShowAllMatches] = useState<boolean>(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [buildingMapId, setBuildingMapId] = useState<string>('');
  const [errToast, setErrToast] = useState<string>('');
  const domainTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const branchTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  useAutoDismiss(errToast, () => setErrToast(''), 4000);

  const selectedDomainObj = useMemo(
    () => domains.find((d) => d.id === activeDomainId) || null,
    [domains, activeDomainId]
  );

  const allSearchMatches = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return [];
    return topics.filter((t) => {
      const hay = [
        t.title,
        t.subject,
        t.domain_name || '',
        t.branch || '',
        ...(t.intuition_models || []).map((m) => `${m.name} ${m.desc}`),
        ...(t.keywords || []),
        ...(t.interdisciplinary_links || []).map((l) => `${l.domain} ${l.title}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [topics, searchQ]);

  const displayedTopics = useMemo(() => {
    if (searchQ.trim()) {
      return showAllMatches ? allSearchMatches : allSearchMatches.slice(0, 8);
    }

    if (activeDomainId === 'featured') {
      const picks = [
        'zhihu_deriv_mono',
        'v35_alg_coset_quotient',
        'v35_complex_branch',
        'v35_astro_distance_ladder',
        'v3_pbl_epidemic_sir',
        'v3_hum_chibifu',
      ];
      const byId = new Map(topics.map((t) => [t.id, t]));
      const chosen = picks.map((id) => byId.get(id)).filter((x): x is PedagogyTopic => Boolean(x));
      return chosen.length ? chosen : topics.slice(0, 6);
    }

    return topics.filter((t) => {
      if (t.domain_id !== activeDomainId) return false;
      if (activeBranch !== '全部' && t.branch !== activeBranch) return false;
      return true;
    });
  }, [topics, activeDomainId, activeBranch, searchQ, showAllMatches, allSearchMatches]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="paper-folio" data-testid="interdisciplinary-matrix-section">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <IconCompassBook size={18} color="var(--accent)" />
          <h3 className="serif-heading" style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
            学科专题与教学参考
          </h3>
          <span className="stamp-badge stamp-accent mono-num">
            {domains.length} 个学科分类 · 45 个分支 · {topics.length} 个专题
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="hk-input-clear-wrap">
            <input
              className="input"
              style={{ width: 200, padding: '5px 28px 5px 10px', fontSize: 12 }}
              value={searchQ}
              onChange={(e) => {
                setSearchQ(e.target.value);
                setShowAllMatches(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQ && !e.nativeEvent.isComposing) {
                  e.stopPropagation();
                  setSearchQ('');
                  setShowAllMatches(false);
                }
              }}
              placeholder="搜索专题、公式或概念…"
              data-testid="matrix-search-input"
            />
            {searchQ && (
              <button
                type="button"
                className="hk-input-clear-btn"
                aria-label="清空搜索词"
                onClick={() => {
                  setSearchQ('');
                  setShowAllMatches(false);
                }}
              >
                ×
              </button>
            )}
          </div>
          {onOpenVault && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenVault} data-testid="btn-open-full-vault">
              查看全部专题 →
            </button>
          )}
        </div>
      </div>

      {/* Tier 1: Primary Discipline Domain Tabs */}
      <div
        role="tablist"
        aria-label="学科分类"
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 10, borderBottom: '1px solid var(--border-hairline)', marginBottom: 10 }}
        data-testid="matrix-domain-tabs"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
          e.preventDefault();
          const ids = ['featured', ...domains.filter((d) => topics.some((t) => t.domain_id === d.id)).map((d) => d.id)];
          if (!ids.length) return;
          const curIdx = Math.max(0, ids.indexOf(activeDomainId));
          const nextId = ids[(curIdx + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
          setActiveDomainId(nextId);
          setActiveBranch('全部');
          setSearchQ('');
          domainTabRefs.current[nextId]?.focus();
        }}
      >
        <button
          ref={(el) => {
            domainTabRefs.current.featured = el;
          }}
          type="button"
          role="tab"
          aria-selected={activeDomainId === 'featured'}
          tabIndex={activeDomainId === 'featured' ? 0 : -1}
          className={`btn btn-sm ${activeDomainId === 'featured' ? 'btn-primary' : 'btn-surface'}`}
          onClick={() => {
            setActiveDomainId('featured');
            setActiveBranch('全部');
            setSearchQ('');
          }}
          data-testid="matrix-domain-featured"
        >
          跨学科精选 (6)
        </button>
        {domains.map((d) => {
          const cnt = topics.filter((t) => t.domain_id === d.id).length;
          if (cnt === 0) return null;
          const active = activeDomainId === d.id;
          return (
            <button
              key={d.id}
              ref={(el) => {
                domainTabRefs.current[d.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-surface'}`}
              onClick={() => {
                setActiveDomainId(d.id);
                setActiveBranch('全部');
                setSearchQ('');
              }}
              data-testid={`matrix-domain-${d.id}`}
            >
              {d.short_name}
              <span className="mono-num" style={{ opacity: 0.78 }}>({cnt})</span>
            </button>
          );
        })}
      </div>

      {/* Tier 2: Dynamic Branch Filter Pills (non-empty branches only) */}
      {selectedDomainObj && !searchQ.trim() && (() => {
        const nonEmptyBranches = selectedDomainObj.branches
          .map((br) => ({
            br,
            bCnt: topics.filter((t) => t.domain_id === selectedDomainObj.id && t.branch === br.name).length,
          }))
          .filter((x) => x.bCnt > 0);
        if (nonEmptyBranches.length === 0) return null;
        const branchKeys = ['全部', ...nonEmptyBranches.map((x) => x.br.name)];
        return (
          <div
            role="tablist"
            aria-label="细分分支筛选"
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12, fontSize: 12 }}
            data-testid="matrix-branch-pills"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
              e.preventDefault();
              const curIdx = Math.max(0, branchKeys.indexOf(activeBranch));
              const nextBr = branchKeys[(curIdx + (e.key === 'ArrowRight' ? 1 : branchKeys.length - 1)) % branchKeys.length];
              setActiveBranch(nextBr);
              branchTabRefs.current[nextBr]?.focus();
            }}
          >
            <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>细分分支：</span>
            <button
              ref={(el) => {
                branchTabRefs.current['全部'] = el;
              }}
              type="button"
              role="tab"
              aria-selected={activeBranch === '全部'}
              tabIndex={activeBranch === '全部' ? 0 : -1}
              className={`hk-chip-btn ${activeBranch === '全部' ? 'active' : ''}`}
              style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
              onClick={() => setActiveBranch('全部')}
            >
              全部分支
            </button>
            {nonEmptyBranches.map(({ br, bCnt }) => {
              const bActive = activeBranch === br.name;
              return (
                <button
                  key={br.id}
                  ref={(el) => {
                    branchTabRefs.current[br.name] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={bActive}
                  tabIndex={bActive ? 0 : -1}
                  className={`hk-chip-btn tabular-nums ${bActive ? 'active' : ''}`}
                  style={{ height: 28, padding: '0 10px', fontSize: 11.5 }}
                  onClick={() => setActiveBranch(br.name)}
                  data-testid={`matrix-branch-${br.id}`}
                >
                  {br.name} ({bCnt})
                </button>
              );
            })}
          </div>
        );
      })()}

      {errToast && (
        <div className="callout-danger hk-stage-swap" style={{ marginBottom: 10, padding: '6px 12px', fontSize: 12 }}>
          {errToast}
        </div>
      )}

      {searchQ.trim() && allSearchMatches.length > 0 && (
        <div
          className="hk-stage-swap"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 10,
            fontSize: 12,
            color: 'var(--ink-secondary)',
          }}
          data-testid="matrix-search-summary"
        >
          <span className="tabular-nums">
            找到 <strong>{allSearchMatches.length}</strong> 个与“{searchQ.trim()}”相关的学科专题
            {!showAllMatches && allSearchMatches.length > 8 ? '（当前展示前 8 个）' : ''}
          </span>
          {allSearchMatches.length > 8 && (
            <button
              type="button"
              className="btn btn-surface btn-sm"
              style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
              onClick={() => setShowAllMatches((v) => !v)}
              data-testid="matrix-show-all-matches-btn"
            >
              {showAllMatches ? '收起至前 8 个' : `展开全部 ${allSearchMatches.length} 个结果`}
            </button>
          )}
        </div>
      )}

      {/* Topics Manuscript Grid */}
      {displayedTopics.length === 0 ? (
        <div className="hk-stage-swap" style={{ padding: '26px 12px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
          {searchQ.trim() ? (
            <>
              <div style={{ marginBottom: 10 }}>
                未找到包含“{searchQ.trim()}”的专题，可尝试更换关键词或浏览上方学科分类。
              </div>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                onClick={() => {
                  setSearchQ('');
                  setShowAllMatches(false);
                }}
                data-testid="matrix-clear-empty-search-btn"
              >
                清空搜索
              </button>
            </>
          ) : (
            <>
              <div style={{ marginBottom: 10 }}>
                当前细分分支暂无示范卡片，可切换查看同分类下的全部专题。
              </div>
              {activeBranch !== '全部' && (
                <button type="button" className="btn btn-surface btn-sm" onClick={() => setActiveBranch('全部')}>
                  查看全部分支专题
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <div key={`${activeDomainId}-${activeBranch}-${Boolean(searchQ.trim())}`} className="pedagogy-grid-2x2 hk-stage-swap">
          {displayedTopics.map((ft) => {
            const isExpanded = Boolean(expandedIds[ft.id]);
            const links = ft.interdisciplinary_links || [];
            const socratic = ft.socratic_chain || [];
            return (
              <div
                key={ft.id}
                style={{
                  padding: '12px 14px',
                  borderLeft: '2.5px solid var(--accent)',
                  borderBottom: '1px solid var(--border-hairline)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 8,
                  background: 'var(--bg-elevated)',
                }}
                data-testid={`matrix-card-${ft.id}`}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="stamp-badge stamp-accent">{ft.domain_name || ft.subject}</span>
                      {ft.branch && (
                        <span className="stamp-badge stamp-neutral" style={{ fontSize: 11 }}>
                          <MathText inline text={ft.branch} highlightQuery={searchQ} />
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{ft.grade_level}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleExpand(ft.id)}
                    aria-expanded={isExpanded}
                    className="serif-heading"
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      textAlign: 'left',
                      fontWeight: 600,
                      fontSize: 15,
                      lineHeight: 1.4,
                      cursor: 'pointer',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <MathText inline text={ft.title} highlightQuery={searchQ} />
                  </button>

                  {ft.core_formula_latex && (
                    <div style={{ padding: '5px 8px', background: 'var(--bg-subtle)', borderLeft: '2px solid var(--border-strong)', fontSize: 12, color: 'var(--ink-primary)' }}>
                      <MathText text={ft.core_formula_latex} />
                    </div>
                  )}

                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.58 }}>
                    <strong>
                      <MathText inline text={ft.intuition_models[0]?.name || ''} highlightQuery={searchQ} />：
                    </strong>
                    <MathText
                      inline
                      text={`${ft.intuition_models[0]?.desc.slice(0, 92) || ''}${(ft.intuition_models[0]?.desc?.length || 0) > 92 ? '…' : ''}`}
                      highlightQuery={searchQ}
                    />
                  </div>

                  {links.length > 0 && (
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: 11, color: 'var(--ink-muted)', fontWeight: 600 }}>关联领域：</span>
                      {links.map((lk, idx) => (
                        <span
                          key={idx}
                          className="stamp-badge stamp-warn"
                          style={{ fontSize: 10.5 }}
                          title={lk.mechanism}
                        >
                          {lk.domain} · {lk.title.slice(0, 14)}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Smooth In-place Expandable Socratic Chain */}
                  <div className={`hk-accordion-wrap ${isExpanded ? 'open' : ''}`}>
                    <div className="hk-accordion-inner">
                      <div style={{ marginTop: 6, padding: '8px 10px', background: 'var(--bg-subtle)', borderRadius: 6, border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12 }}>
                        {socratic.length > 0 && (
                          <div>
                            <div style={{ fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>分步引导问题：</div>
                            {socratic.map((sc, i) => (
                              <div key={i} style={{ marginBottom: 4, lineHeight: 1.55 }}>
                                <strong style={{ color: 'var(--seal)' }}>[{sc.step}]</strong> <MathText text={sc.question} />
                                <div style={{ color: 'var(--ink-secondary)', paddingLeft: 10 }}>↳ 提示：<MathText text={sc.insight} /></div>
                              </div>
                            ))}
                          </div>
                        )}
                        {links.length > 0 && (
                          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 5 }}>
                            <div style={{ fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 3 }}>跨学科联系：</div>
                            {links.map((lk, i) => (
                              <div key={i} style={{ color: 'var(--ink-secondary)', marginBottom: 2 }}>
                                • <strong>{lk.domain}（{lk.title}）：</strong><MathText text={lk.mechanism} />
                              </div>
                            ))}
                          </div>
                        )}
                        {(ft.pitfalls_and_counterexamples || []).length > 0 && (
                          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 5 }}>
                            <div style={{ fontWeight: 700, color: 'var(--seal)', marginBottom: 3 }}>常见易错点与反例：</div>
                            {ft.pitfalls_and_counterexamples.map((pf, i) => (
                              <div key={i} style={{ color: 'var(--ink-secondary)', marginBottom: 2, lineHeight: 1.5 }}>
                                • <MathText text={pf} />
                              </div>
                            ))}
                          </div>
                        )}
                        <div style={{ color: 'var(--accent)', borderTop: '1px solid var(--border-hairline)', paddingTop: 5 }}>
                          <strong>核心要点：</strong>{ft.board_punchline}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 11.5, padding: '2px 6px', color: 'var(--seal)' }}
                    onClick={() => toggleExpand(ft.id)}
                    aria-expanded={isExpanded}
                    data-testid={`matrix-expand-${ft.id}`}
                  >
                    <span>{isExpanded ? '收起详情' : `引导问题与 ${ft.pitfalls_and_counterexamples.length} 条反例`}</span>
                    <span className={`hk-chevron-rot ${isExpanded ? 'open' : ''}`}>▸</span>
                  </button>

                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {ft.sandbox_preset && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        style={{ fontSize: 11.5, padding: '4px 8px' }}
                        onClick={() => onLoadSandbox(ft.sandbox_preset!)}
                        data-testid={`matrix-sandbox-${ft.id}`}
                      >
                        <IconFunctionCurve size={12} color="var(--accent)" /> 打开画板
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                      disabled={buildingMapId === ft.id}
                      onClick={async () => {
                        setBuildingMapId(ft.id);
                        setErrToast('');
                        try {
                          await onCreateMindmap(ft);
                        } catch (err) {
                          setErrToast(err instanceof Error ? err.message : '导图生成未完成，请稍后重试');
                        } finally {
                          setBuildingMapId('');
                        }
                      }}
                      data-testid={`matrix-mindmap-${ft.id}`}
                    >
                      <IconMindMap size={12} color="var(--accent)" />
                      {buildingMapId === ft.id ? '生成中…' : '思维导图'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                      onClick={() => onApplyToTutor(ft)}
                    >
                      <IconSparkPulse size={12} /> 答疑
                    </button>
                    {onApplyToPpt && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        style={{ fontSize: 11.5, padding: '4px 8px' }}
                        onClick={() => onApplyToPpt(ft)}
                        data-testid={`matrix-ppt-${ft.id}`}
                      >
                        转课件
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ fontSize: 11.5, padding: '4px 8px' }}
                      onClick={() => onApplyToLesson(ft)}
                    >
                      <IconLessonDoc size={12} /> 转教案
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
