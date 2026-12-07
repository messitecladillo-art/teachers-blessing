import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiJson } from '../services/api';
import { CheatsheetData, CourseRecord } from '../types';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { MathText } from '../components/MathText';
import { HkIcon } from '../components/HkAssets';
import { smoothScrollBehavior } from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';

interface HkCheatsheetViewProps {
  course: CourseRecord | null;
  courses?: CourseRecord[];
  initialTopic?: string;
  initialData?: CheatsheetData | null;
  backLabel?: string;
  onSelectCourse?: (courseId: string | null) => void;
  onBack: () => void;
  onCourseUpdated?: (c: CourseRecord) => void;
  onPracticeSheet?: (subject: string, gradeLevel: string, prompt: string) => void;
  onExportToPpt?: (title: string, subject: string, gradeLevel: string, material: string) => void;
}

const DEFAULT_CHEATSHEET = (topic: string): CheatsheetData => ({
  title: `${topic} · 高密度速查表`,
  subtitle: '重点公式、判定流程与常见误区对比',
  sections: [
    {
      title: '核心定理与符号规范',
      badge: '必背框架',
      items: [
        {
          term: '区间递增判据',
          formula_or_rule: "在某区间内 $f'(x) > 0 \\Rightarrow$ 函数严格递增；$f'(x) \\ge 0$ 且仅在离散点取零依然递增",
          highlight_color: 'blue',
          trap_note: '多段递增区间禁止写并集符号 $\\cup$，应写“和”或逗号',
        },
        {
          term: '四步标准化程序',
          formula_or_rule: '① 先标定义域 $\\rightarrow$ ② 求导因式分解 $\\rightarrow$ ③ 找驻点与无定义点 $\\rightarrow$ ④ 分段列表检号',
          highlight_color: 'yellow',
          trap_note: '对数函数 $\\ln x$ 优先标注 $x>0$',
        },
      ],
    },
    {
      title: '典型反例清单',
      badge: '避坑提示',
      items: [
        {
          term: '驻点无极值反例',
          formula_or_rule: "$f(x)=x^3$ 在 $x=0$ 处 $f'(0)=0$，但导数不变号，无极值",
          highlight_color: 'yellow',
          trap_note: '不可仅凭二阶导为零做判断',
        },
        {
          term: '极值点不可导反例',
          formula_or_rule: '$f(x)=|x|$ 在 $x=0$ 处连续不可导，却是极小值点',
          highlight_color: 'none',
          trap_note: '先画尖点草图复核',
        },
      ],
    },
  ],
});

const hasSections = (cs?: CheatsheetData | null): cs is CheatsheetData => Boolean(cs?.sections?.length);

function formatSectionMarkdown(sec: CheatsheetData['sections'][number]): string {
  const lines: string[] = [`## ${sec.title}${sec.badge ? `（${sec.badge}）` : ''}`];
  for (const it of sec.items || []) {
    lines.push(`- **${it.term}**：${it.formula_or_rule}`);
    if (it.trap_note) lines.push(`  - 注意：${it.trap_note}`);
  }
  return lines.join('\n').trim();
}

function formatCheatsheetMarkdown(cs: CheatsheetData): string {
  const lines: string[] = [`# ${cs.title}`];
  if (cs.subtitle) lines.push(`> ${cs.subtitle}`, '');
  for (const sec of cs.sections || []) {
    lines.push(`## ${sec.title}${sec.badge ? `（${sec.badge}）` : ''}`);
    for (const it of sec.items || []) {
      lines.push(`- **${it.term}**：${it.formula_or_rule}`);
      if (it.trap_note) lines.push(`  - 注意：${it.trap_note}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export const HkCheatsheetView: React.FC<HkCheatsheetViewProps> = ({
  course,
  courses = [],
  initialTopic = '函数单调性与导数',
  initialData,
  backLabel,
  onSelectCourse,
  onBack,
  onCourseUpdated,
  onPracticeSheet,
  onExportToPpt,
}) => {
  const [selectedCourse, setSelectedCourse] = useState<CourseRecord | null>(course);
  const [data, setData] = useState<CheatsheetData>(() => {
    if (hasSections(initialData)) return initialData;
    if (hasSections(course?.cheatsheet)) return course.cheatsheet;
    return DEFAULT_CHEATSHEET(course?.title || initialTopic);
  });
  const [cols, setCols] = useState<1 | 2 | 3>(3);
  const [focusUnit, setFocusUnit] = useState<number | null>(null);
  const [topicInput, setTopicInput] = useState(initialTopic);
  const [speakingSheet, setSpeakingSheet] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sheetRevision, setSheetRevision] = useState(0);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingSheet(false);
  }, [selectedCourse?.id, focusUnit, sheetRevision]);
  const [filterQuery, setFilterQuery] = useState('');
  const [flashSecIdx, setFlashSecIdx] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const reqIdRef = useRef(0);
  const secRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const unitTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const filteredSections = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const rawSections = data.sections || [];
    if (!q) return rawSections.map((sec, origIdx) => ({ sec, origIdx }));
    return rawSections
      .map((sec, origIdx) => {
        const secTitleHit = (sec.title || '').toLowerCase().includes(q) || (sec.badge || '').toLowerCase().includes(q);
        if (secTitleHit) return { sec, origIdx };
        const matchedItems = (sec.items || []).filter(
          (it) =>
            (it.term || '').toLowerCase().includes(q) ||
            (it.formula_or_rule || '').toLowerCase().includes(q) ||
            (it.trap_note || '').toLowerCase().includes(q)
        );
        if (!matchedItems.length) return null;
        return { sec: { ...sec, items: matchedItems }, origIdx };
      })
      .filter((x): x is { sec: CheatsheetData['sections'][number]; origIdx: number } => Boolean(x));
  }, [data.sections, filterQuery]);

  const matchedItemCount = useMemo(
    () => filteredSections.reduce((sum, entry) => sum + (entry.sec.items?.length || 0), 0),
    [filteredSections]
  );

  const handleSafePrint = () => {
    if (filterQuery.trim() && filteredSections.length === 0) {
      setFilterQuery('');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.print();
        });
      });
      return;
    }
    window.print();
  };

  useEffect(() => {
    reqIdRef.current += 1;
    setGenerating(false);
    setSelectedCourse(course);
    setFocusUnit(null);
    setFilterQuery('');
    setErrorMsg('');
    if (hasSections(initialData)) {
      setData(initialData);
    } else if (course) {
      setData(hasSections(course.cheatsheet) ? course.cheatsheet : DEFAULT_CHEATSHEET(course.title));
    } else {
      setData(DEFAULT_CHEATSHEET(initialTopic));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course?.id, initialData]);

  useEffect(() => {
    if (course && selectedCourse?.id === course.id) {
      setSelectedCourse(course);
      if (focusUnit === null && hasSections(course.cheatsheet) && !hasSections(initialData)) {
        setData(course.cheatsheet);
      }
    }
  }, [course, selectedCourse?.id, focusUnit, initialData]);

  useEffect(() => {
    setTopicInput(initialTopic);
  }, [initialTopic]);

  const fetchCourseCheatsheet = async (targetCourse: CourseRecord, unitFilter: number | null) => {
    const reqId = ++reqIdRef.current;
    setGenerating(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ cheatsheet: CheatsheetData }>(`/api/courses/${targetCourse.id}/cheatsheet`, {
        method: 'POST',
        body: JSON.stringify({ focus_unit: unitFilter }),
      });
      if (reqId !== reqIdRef.current) return;
      if (hasSections(res.cheatsheet)) {
        setData(res.cheatsheet);
        setSheetRevision((r) => r + 1);
        if (unitFilter === null) {
          const updated = { ...targetCourse, cheatsheet: res.cheatsheet };
          setSelectedCourse(updated);
          onCourseUpdated?.(updated);
        }
      } else if (res.cheatsheet) {
        setData(res.cheatsheet);
        setSheetRevision((r) => r + 1);
      }
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '速查表生成失败，请稍后重试');
    } finally {
      if (reqId === reqIdRef.current) {
        setGenerating(false);
      }
    }
  };

  const handleRegenerate = async () => {
    if (selectedCourse) {
      await fetchCourseCheatsheet(selectedCourse, focusUnit);
      return;
    }
    const reqId = ++reqIdRef.current;
    setGenerating(true);
    setErrorMsg('');
    try {
      const res = await apiJson<{ cheatsheet: CheatsheetData }>('/api/courses/cheatsheet-custom', {
        method: 'POST',
        body: JSON.stringify({ topic: topicInput.trim() || initialTopic }),
      });
      if (reqId !== reqIdRef.current) return;
      if (hasSections(res.cheatsheet)) {
        setData(res.cheatsheet);
        setSheetRevision((r) => r + 1);
      } else if (res.cheatsheet) {
        setData(res.cheatsheet);
        setSheetRevision((r) => r + 1);
      }
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      setErrorMsg(err instanceof Error ? err.message : '主题速查表生成失败，请稍后重试');
    } finally {
      if (reqId === reqIdRef.current) {
        setGenerating(false);
      }
    }
  };

  const handleSelectUnitPill = (unitIdx: number | null) => {
    setFocusUnit(unitIdx);
    setErrorMsg('');
    if (!selectedCourse) return;
    if (unitIdx === null && hasSections(selectedCourse.cheatsheet)) {
      reqIdRef.current += 1;
      setGenerating(false);
      setData(selectedCourse.cheatsheet);
      return;
    }
    void fetchCourseCheatsheet(selectedCourse, unitIdx);
  };

  const handleCourseChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cid = e.target.value || null;
    reqIdRef.current += 1;
    setGenerating(false);
    setFocusUnit(null);
    setErrorMsg('');
    if (!cid) {
      setSelectedCourse(null);
      setData(DEFAULT_CHEATSHEET(topicInput.trim() || initialTopic));
    } else {
      const found = courses.find((c) => c.id === cid) || null;
      if (found) {
        setSelectedCourse(found);
        setData(hasSections(found.cheatsheet) ? found.cheatsheet : DEFAULT_CHEATSHEET(found.title));
      }
    }
    onSelectCourse?.(cid);
  };

  return (
    <div className="hk-page-wrap">
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="hk-pill-control" onClick={onBack}>
            <span>←</span>
            <span>{backLabel || (selectedCourse ? '返回课程空间' : '返回首页')}</span>
          </button>
          <HkIcon name="cheatsheet" size={20} />
          <span style={{ fontSize: 16, fontWeight: 700 }}>可打印学科速查表</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {courses.length > 0 && (
            <select
              className="select"
              aria-label="切换速查表课程"
              data-testid="cheatsheet-course-select"
              disabled={generating}
              style={{ width: 210, height: 34, borderRadius: 999, padding: '0 12px', fontSize: 12.5 }}
              value={selectedCourse?.id || ''}
              onChange={handleCourseChange}
            >
              <option value="">自由主题速查表</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
          {!selectedCourse && (
            <input
              className="input"
              style={{ width: 220, height: 34, borderRadius: 999 }}
              placeholder="输入任意主题生成速查表..."
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  void handleRegenerate();
                }
              }}
            />
          )}
          <div className="hk-input-clear-wrap" style={{ width: 176 }}>
            <input
              className="input"
              style={{ width: '100%', height: 34, borderRadius: 999, padding: '0 28px 0 12px', fontSize: 12.5 }}
              placeholder="页内查找公式/概念…"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && filterQuery && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  setFilterQuery('');
                }
              }}
              data-testid="cheatsheet-filter-input"
            />
            {filterQuery && (
              <button
                type="button"
                className="hk-input-clear-btn"
                aria-label="清空页内查找"
                onClick={() => setFilterQuery('')}
              >
                ×
              </button>
            )}
          </div>
          {filterQuery.trim() && (
            <span className="badge badge-neutral tabular-nums" data-testid="cheatsheet-match-count">
              匹配 {matchedItemCount} 条
            </span>
          )}
          <div
            className="hk-segmented"
            role="tablist"
            aria-label="速查表分栏布局"
            style={{ '--seg-count': 3, '--seg-index': cols - 1 } as React.CSSProperties}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
              e.preventDefault();
              const order: (1 | 2 | 3)[] = [1, 2, 3];
              const idx = order.indexOf(cols);
              const next = order[(idx + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
              setCols(next);
              const container = e.currentTarget;
              window.requestAnimationFrame(() => {
                container.querySelector<HTMLButtonElement>(`[data-cs-cols="${next}"]`)?.focus();
              });
            }}
          >
            {([1, 2, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                role="tab"
                data-cs-cols={n}
                aria-selected={cols === n}
                tabIndex={cols === n ? 0 : -1}
                className={`hk-segmented-btn ${cols === n ? 'active' : ''}`}
                onClick={() => setCols(n)}
              >
                {n} 栏
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-surface btn-sm" disabled={generating} onClick={handleRegenerate}>
            {generating ? '生成中…' : selectedCourse ? '刷新本课速查' : '生成主题速查'}
          </button>
          {onPracticeSheet && (
            <button
              type="button"
              className="btn btn-surface btn-sm"
              onClick={() => {
                const subj = selectedCourse?.subject || '高中数学';
                const grade = selectedCourse?.grade_level || '高二年级';
                const terms = (data.sections || [])
                  .flatMap((s) => (s.items || []).map((it) => it.term))
                  .filter(Boolean)
                  .slice(0, 4);
                onPracticeSheet(
                  subj,
                  grade,
                  `请围绕《${data.title}》的核心考点（${terms.join('、') || topicInput}）出 1 道典型综合辨析题，并附三级启发提示与变式自测。`
                );
              }}
              data-testid="btn-cs-practice"
            >
              🎯 自测本页考点
            </button>
          )}
          {onExportToPpt && (
            <button
              type="button"
              className="btn btn-surface btn-sm"
              onClick={() => {
                const cleanTitle = (data.title || topicInput || '重点速查').replace(/\s*·\s*.*$/, '').trim();
                onExportToPpt(
                  cleanTitle,
                  selectedCourse?.subject || '高中数学',
                  selectedCourse?.grade_level || '高二年级',
                  formatCheatsheetMarkdown(data)
                );
              }}
              data-testid="btn-cs-to-ppt"
            >
              🎞️ 转为课件
            </button>
          )}
          <CopyActionBtn text={formatCheatsheetMarkdown(data)} label="复制全文" />
          <button
            type="button"
            className="btn btn-surface btn-sm"
            onClick={() => {
              const md = formatCheatsheetMarkdown(data);
              const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${(data.title || '重点速查表').replace(/[\\/:*?"<>|]/g, '_')}.md`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            data-testid="btn-cs-export-md"
          >
            导出 .md
          </button>
          {typeof window !== 'undefined' && 'speechSynthesis' in window && (
            <button
              type="button"
              className="btn btn-surface btn-sm"
              onClick={() => {
                if (speakingSheet) {
                  window.speechSynthesis.cancel();
                  setSpeakingSheet(false);
                  return;
                }
                window.speechSynthesis.cancel();
                const parts: string[] = [data.title];
                for (const sec of data.sections || []) {
                  parts.push(`${sec.title}：`);
                  for (const it of sec.items || []) {
                    parts.push(
                      `${it.term}，${it.formula_or_rule}。${it.trap_note ? `注意：${it.trap_note}。` : ''}`
                    );
                  }
                }
                const utter = new SpeechSynthesisUtterance(latexToSpokenZh(parts.join(' ')));
                utter.lang = 'zh-CN';
                utter.rate = 1.08;
                utter.onend = () => setSpeakingSheet(false);
                utter.onerror = () => setSpeakingSheet(false);
                setSpeakingSheet(true);
                window.speechSynthesis.speak(utter);
              }}
              data-testid="btn-cs-speak"
            >
              {speakingSheet ? '⏹ 停止朗读' : '🔊 语音串讲'}
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={handleSafePrint} data-testid="cheatsheet-print-btn">
            打印 / 导出 PDF
          </button>
        </div>
      </div>

      {selectedCourse && selectedCourse.units && selectedCourse.units.length > 0 && (
        <div
          className="no-print"
          role="tablist"
          aria-label="速查表单元切换"
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const keys: (number | null)[] = [null, ...(selectedCourse.units || []).map((u) => u.unit_index)];
            const curIdx = Math.max(0, keys.indexOf(focusUnit));
            const nextKey = keys[(curIdx + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
            handleSelectUnitPill(nextKey);
            unitTabRefs.current[nextKey === null ? 'all' : String(nextKey)]?.focus();
          }}
        >
          <button
            ref={(el) => { unitTabRefs.current.all = el; }}
            type="button"
            role="tab"
            aria-selected={focusUnit === null}
            aria-busy={generating && focusUnit === null}
            tabIndex={focusUnit === null ? 0 : -1}
            className={`hk-chip-btn ${focusUnit === null ? 'active' : ''}`}
            style={{ height: 30, fontSize: 12 }}
            onClick={() => handleSelectUnitPill(null)}
          >
            全部单元
          </button>
          {selectedCourse.units.map((u) => (
            <button
              key={u.unit_index}
              ref={(el) => { unitTabRefs.current[String(u.unit_index)] = el; }}
              type="button"
              role="tab"
              aria-selected={focusUnit === u.unit_index}
              aria-busy={generating && focusUnit === u.unit_index}
              tabIndex={focusUnit === u.unit_index ? 0 : -1}
              title={u.title}
              className={`hk-chip-btn ${focusUnit === u.unit_index ? 'active' : ''}`}
              style={{ height: 30, fontSize: 12 }}
              onClick={() => handleSelectUnitPill(u.unit_index)}
            >
              单元 {u.unit_index}
            </button>
          ))}
        </div>
      )}

      {!filterQuery.trim() && (data.sections || []).length >= 2 && (
        <div
          className="no-print"
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}
          aria-label="章节快速跳转"
        >
          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>章节速跳：</span>
          {(data.sections || []).map((sec, sIdx) => (
            <button
              key={sIdx}
              type="button"
              className="hk-chip-btn"
              style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
              onClick={() => {
                secRefs.current[sIdx]?.scrollIntoView({ behavior: smoothScrollBehavior(), block: 'center' });
                setFlashSecIdx(sIdx);
                if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
                flashTimerRef.current = window.setTimeout(() => {
                  flashTimerRef.current = null;
                  setFlashSecIdx(null);
                }, 1200);
              }}
              data-testid={`cheatsheet-jump-${sIdx}`}
            >
              {sec.title}
            </button>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="callout-danger no-print hk-stage-swap" style={{ marginBottom: 14, fontSize: 13 }}>
          {errorMsg}
        </div>
      )}

      <div
        key={`${selectedCourse?.id || 'custom'}-${focusUnit ?? 'all'}-${sheetRevision}`}
        className="paper-folio hk-stage-swap"
        style={{
          background: 'var(--bg-paper)',
          borderRadius: 18,
          padding: '24px 28px',
          opacity: generating ? 0.56 : 1,
          transition: 'opacity 180ms var(--ease-out-expo)',
        }}
      >
        <div style={{ borderBottom: '2px solid var(--ink-primary)', paddingBottom: 12, marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h1 className="serif-heading" style={{ margin: 0, fontSize: 22 }}>
              <span className="hk-brush-blue">
                <MathText text={data.title} inline />
              </span>
            </h1>
            <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 5 }}>
              <MathText text={data.subtitle} inline />
            </div>
          </div>
          <span className="badge badge-info">
            {focusUnit !== null ? `单元 ${focusUnit} 专项速查` : '知学高密度一页览'}
          </span>
        </div>

        {filteredSections.length === 0 ? (
          <div className="hk-stage-swap no-print" style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 8 }}>
              本页未找到包含「{filterQuery.trim()}」的公式或要点
            </div>
            <button type="button" className="btn btn-surface btn-sm" onClick={() => setFilterQuery('')}>
              清空页内查找
            </button>
          </div>
        ) : (
        <div key={Boolean(filterQuery.trim()) ? 'filtered' : 'all'} className="hk-cheatsheet-cols hk-stage-swap" data-cols={cols}>
          {filteredSections.map(({ sec, origIdx }) => (
            <div
              key={origIdx}
              ref={(el) => {
                secRefs.current[origIdx] = el;
              }}
              className={`hk-cheatsheet-card ${flashSecIdx === origIdx ? 'flash-target' : ''}`}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid var(--border-hairline)', paddingBottom: 8, marginBottom: 10 }}>
                <strong style={{ fontSize: 14.5, color: 'var(--ink-primary)' }}>
                  <MathText text={sec.title} inline highlightQuery={filterQuery} />
                </strong>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {sec.badge && <span className="badge badge-info">{sec.badge}</span>}
                  <span className="no-print">
                    <CopyActionBtn
                      compact
                      label="复制本节"
                      testId={`btn-copy-cs-sec-${origIdx}`}
                      getText={() => formatSectionMarkdown(sec)}
                    />
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(sec.items || []).map((it, iIdx) => (
                  <div key={iIdx} style={{ fontSize: 13 }}>
                    <div
                      className={it.highlight_color === 'yellow' ? 'hk-cs-term-yellow' : undefined}
                      style={{
                        display: 'inline-block',
                        fontWeight: 700,
                        marginBottom: 4,
                        padding: '1px 6px',
                        borderRadius: 5,
                        ...(it.highlight_color === 'yellow'
                          ? {}
                          : {
                              background:
                                it.highlight_color === 'blue' ? 'var(--accent-soft)' : 'var(--bg-muted)',
                              color: 'var(--ink-primary)',
                            }),
                      }}
                    >
                      <MathText text={it.term} inline highlightQuery={filterQuery} />
                    </div>
                    <div style={{ color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                      <MathText text={it.formula_or_rule} highlightQuery={filterQuery} />
                    </div>
                    {it.trap_note && (
                      <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 4 }}>
                        注意：<MathText text={it.trap_note} inline highlightQuery={filterQuery} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        )}
      </div>
    </div>
  );
};
