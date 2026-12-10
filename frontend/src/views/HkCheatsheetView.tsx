import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiJson } from '../services/api';
import { CheatsheetData, CheatsheetSection, CourseRecord } from '../types';
import { CopyActionBtn } from '../components/CopyActionBtn';
import { MathText } from '../components/MathText';
import { HkIcon } from '../components/HkAssets';
import {
  IconEditPen,
  IconLessonDoc,
  IconSlideDeck,
  IconSpeakerPlay,
  IconStopSquare,
  IconTargetAim,
} from '../components/EduIcons';
import { LiquidSegmentedTabs } from '../components/LiquidSegmentedTabs';
import { smoothScrollBehavior, useAutoDismiss } from '../utils/motion';
import { latexToSpokenZh } from '../utils/speechMath';
import { neuralSpeech, useNeuralSpeech } from '../services/neuralSpeechPlayer';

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
  onExportToLesson?: (title: string, subject: string, gradeLevel: string, material: string) => void;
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
  onExportToLesson,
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
  const speechState = useNeuralSpeech();
  const speakingSheet = speechState.status !== 'idle' && speechState.activeKey === 'cheatsheet:full';
  const [generating, setGenerating] = useState(false);
  const [sheetRevision, setSheetRevision] = useState(0);

  useEffect(() => {
    return () => {
      neuralSpeech.stopIfKeyPrefix('cheatsheet:');
    };
  }, []);

  useEffect(() => {
    neuralSpeech.stopIfKeyPrefix('cheatsheet:');
  }, [selectedCourse?.id, focusUnit, sheetRevision]);
  const [filterQuery, setFilterQuery] = useState('');
  const [flashSecIdx, setFlashSecIdx] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [editingSecIdx, setEditingSecIdx] = useState<number | null>(null);
  const [secDraft, setSecDraft] = useState<CheatsheetSection | null>(null);
  const [savingSec, setSavingSec] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [saveNoticeSeq, setSaveNoticeSeq] = useState(0);
  useAutoDismiss(saveNotice, () => setSaveNotice(''), 3400, saveNoticeSeq);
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

  const beginEditSection = (origIdx: number, sec: CheatsheetSection) => {
    setErrorMsg('');
    setEditingSecIdx(origIdx);
    setSecDraft({
      title: sec.title || '',
      badge: sec.badge || '',
      items: (sec.items || []).map((it) => ({ ...it })),
    });
  };

  const handleSaveSectionEdit = async (origIdx: number): Promise<boolean> => {
    if (!secDraft || savingSec) return false;
    const reqId = reqIdRef.current;
    const targetCourse = selectedCourse;
    const cleanItems = (secDraft.items || [])
      .map((it) => ({
        term: (it.term || '').trim() || '核心要点',
        formula_or_rule: (it.formula_or_rule || '').trim() || (it.term || '').trim(),
        highlight_color: it.highlight_color || 'none',
        trap_note: (it.trap_note || '').trim(),
      }))
      .filter((it) => Boolean(it.term && it.formula_or_rule));
    if (!cleanItems.length) {
      setErrorMsg('本节至少需保留一条有效要点');
      return false;
    }
    const cleanSec: CheatsheetSection = {
      title: (secDraft.title || '').trim() || `重点板块 ${origIdx + 1}`,
      badge: (secDraft.badge || '').trim(),
      items: cleanItems,
    };
    const nextSections = (data.sections || []).map((s, idx) => (idx === origIdx ? cleanSec : s));
    const nextData: CheatsheetData = { ...data, sections: nextSections };

    if (targetCourse && focusUnit === null) {
      setSavingSec(true);
      setErrorMsg('');
      try {
        const res = await apiJson<{ cheatsheet?: CheatsheetData; course?: CourseRecord }>(
          `/api/courses/${targetCourse.id}/cheatsheet`,
          {
            method: 'PUT',
            body: JSON.stringify({ cheatsheet: nextData }),
          }
        );
        if (reqId !== reqIdRef.current) return false;
        const savedCs = hasSections(res.cheatsheet) ? res.cheatsheet : nextData;
        setData(savedCs);
        const updatedCourse = res.course || { ...targetCourse, cheatsheet: savedCs };
        setSelectedCourse(updatedCourse);
        onCourseUpdated?.(updatedCourse);
        setEditingSecIdx(null);
        setSecDraft(null);
        setSaveNotice(`✓ 已保存「${cleanSec.title}」修改并同步至课程速查表`);
        setSaveNoticeSeq((n) => n + 1);
        return true;
      } catch (err) {
        if (reqId === reqIdRef.current) {
          setErrorMsg(err instanceof Error ? err.message : '保存速查表修改失败，请稍后重试');
        }
        return false;
      } finally {
        if (reqId === reqIdRef.current) {
          setSavingSec(false);
        }
      }
    }

    setData(nextData);
    setEditingSecIdx(null);
    setSecDraft(null);
    setSaveNotice(`✓ 已更新「${cleanSec.title}」要点内容`);
    setSaveNoticeSeq((n) => n + 1);
    return true;
  };

  useEffect(() => {
    if (editingSecIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveSectionEdit(editingSecIdx);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingSecIdx, secDraft, savingSec]);

  const handleSafePrint = async () => {
    let changedDom = false;
    if (editingSecIdx !== null && secDraft) {
      const ok = await handleSaveSectionEdit(editingSecIdx);
      if (!ok) return;
      changedDom = true;
    }
    if (filterQuery.trim() && filteredSections.length === 0) {
      setFilterQuery('');
      changedDom = true;
    }
    if (changedDom) {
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
    setEditingSecIdx(null);
    setSecDraft(null);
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
    setEditingSecIdx(null);
    setSecDraft(null);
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
    setEditingSecIdx(null);
    setSecDraft(null);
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
      <div
        className="no-print paper-folio"
        style={{
          padding: '16px 20px',
          borderRadius: 18,
          marginBottom: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {/* Row 1: Navigation, Emblem & Source/Print Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="hk-pill-control" onClick={onBack}>
              <span>←</span>
              <span>{backLabel || (selectedCourse ? '返回课程空间' : '返回首页')}</span>
            </button>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'var(--accent-soft)',
                border: '1px solid rgba(59, 79, 125, 0.16)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <HkIcon name="cheatsheet" size={18} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink-primary)', lineHeight: 1.2 }}>可打印学科速查表</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>结构化归纳定理公式与易错陷阱，支持 A4 多栏打印</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {courses.length > 0 && (
              <select
                className="select"
                aria-label="切换速查表课程"
                data-testid="cheatsheet-course-select"
                disabled={generating || savingSec}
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
            <button type="button" className="btn btn-surface btn-sm" disabled={generating} onClick={handleRegenerate}>
              {generating ? '生成中…' : selectedCourse ? '刷新本课速查' : '生成主题速查'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={savingSec} onClick={() => void handleSafePrint()} data-testid="cheatsheet-print-btn">
              打印 / 导出 PDF
            </button>
          </div>
        </div>

        {/* Row 2: Recessed Optical Filter, Column Lens & Workflow Transfer Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '8px 12px',
            borderRadius: 12,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="hk-input-clear-wrap" style={{ width: 196 }}>
              <input
                className="input"
                style={{ width: '100%', height: 32, borderRadius: 999, padding: '0 28px 0 12px', fontSize: 12.5, background: 'var(--bg-paper)' }}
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
            <LiquidSegmentedTabs<'1' | '2' | '3'>
              ariaLabel="速查表分栏布局"
              size="sm"
              value={String(cols) as '1' | '2' | '3'}
              onChange={(v) => setCols(Number(v) as 1 | 2 | 3)}
              options={[
                { value: '1', label: '1 栏' },
                { value: '2', label: '2 栏' },
                { value: '3', label: '3 栏' },
              ]}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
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
                <IconTargetAim size={13} color="var(--accent)" />
                <span>自测本页考点</span>
              </button>
            )}
            {onExportToLesson && (
              <button
                type="button"
                className="btn btn-surface btn-sm"
                onClick={() => {
                  const cleanTitle = (data.title || topicInput || '重点速查').replace(/\s*·\s*.*$/, '').trim();
                  onExportToLesson(
                    cleanTitle,
                    selectedCourse?.subject || '高中数学',
                    selectedCourse?.grade_level || '高二年级',
                    formatCheatsheetMarkdown(data)
                  );
                }}
                data-testid="btn-cs-to-lesson"
              >
                <IconLessonDoc size={13} color="var(--accent)" />
                <span>转为教案</span>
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
                <IconSlideDeck size={13} color="var(--accent)" />
                <span>转为课件</span>
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${speakingSheet ? 'btn-danger-soft' : 'btn-surface'}`}
              onClick={() => {
                const parts: string[] = [data.title];
                for (const sec of data.sections || []) {
                  parts.push(`${sec.title}：`);
                  for (const it of sec.items || []) {
                    parts.push(
                      `${it.term}，${it.formula_or_rule}。${it.trap_note ? `注意：${it.trap_note}。` : ''}`
                    );
                  }
                }
                neuralSpeech.toggle({
                  key: 'cheatsheet:full',
                  title: `${data.title} · 重点串讲`,
                  text: latexToSpokenZh(parts.join(' ')),
                });
              }}
              data-testid="btn-cs-speak"
            >
              {speakingSheet ? <IconStopSquare size={12} /> : <IconSpeakerPlay size={13} />}
              <span>{speakingSheet ? '停止朗读' : '拟人串讲'}</span>
            </button>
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
          </div>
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
            disabled={generating || savingSec}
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
              disabled={generating || savingSec}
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
      {saveNotice && (
        <div className="callout-verified no-print hk-stage-swap" style={{ marginBottom: 14, fontSize: 13 }} data-testid="cheatsheet-save-notice">
          {saveNotice}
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
          <>
            <div className="hk-stage-swap no-print" style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--ink-muted)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 8 }}>
                本页未找到包含「{filterQuery.trim()}」的公式或要点
              </div>
              <button type="button" className="btn btn-surface btn-sm" onClick={() => setFilterQuery('')}>
                清空页内查找
              </button>
            </div>
            <div className="only-print">
              <div className="hk-cheatsheet-cols" data-cols={cols}>
                {(data.sections || []).map((sec, sIdx) => (
                  <div key={sIdx} className="hk-cheatsheet-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid var(--border-hairline)', paddingBottom: 8, marginBottom: 10 }}>
                      <strong style={{ fontSize: 14.5, color: 'var(--ink-primary)' }}>
                        <MathText text={sec.title} inline />
                      </strong>
                      {sec.badge && <span className="badge badge-info">{sec.badge}</span>}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(sec.items || []).map((it, iIdx) => (
                        <div key={iIdx} style={{ fontSize: 13 }}>
                          <div style={{ display: 'inline-block', fontWeight: 700, marginBottom: 4, padding: '1px 6px', borderRadius: 5, background: 'var(--bg-muted)' }}>
                            <MathText text={it.term} inline />
                          </div>
                          <div style={{ color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                            <MathText text={it.formula_or_rule} />
                          </div>
                          {it.trap_note && (
                            <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 4 }}>
                              注意：<MathText text={it.trap_note} inline />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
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
                  {!filterQuery.trim() && editingSecIdx !== origIdx && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm no-print"
                      style={{ padding: '2px 7px', fontSize: 11.5 }}
                      onClick={() => beginEditSection(origIdx, data.sections[origIdx] || sec)}
                      data-testid={`btn-edit-cs-sec-${origIdx}`}
                    >
                      ✎ 编辑
                    </button>
                  )}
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

              {editingSecIdx === origIdx && secDraft ? (
                <div
                  className="no-print hk-stage-swap"
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditingSecIdx(null);
                      setSecDraft(null);
                    }
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <input
                      className="input"
                      style={{ flex: '1 1 140px', height: 30, fontSize: 12.5, fontWeight: 700 }}
                      placeholder="板块标题"
                      value={secDraft.title}
                      onChange={(e) => setSecDraft({ ...secDraft, title: e.target.value })}
                      data-testid={`cs-sec-title-input-${origIdx}`}
                    />
                    <input
                      className="input"
                      style={{ width: 96, height: 30, fontSize: 12 }}
                      placeholder="分类标签"
                      value={secDraft.badge}
                      onChange={(e) => setSecDraft({ ...secDraft, badge: e.target.value })}
                      data-testid={`cs-sec-badge-input-${origIdx}`}
                    />
                  </div>
                  {(secDraft.items || []).map((draftItem, itemIdx) => (
                    <div
                      key={itemIdx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-hairline)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input
                          className="input"
                          style={{ flex: 1, height: 28, fontSize: 12, fontWeight: 700 }}
                          placeholder="概念 / 定理名"
                          value={draftItem.term}
                          onChange={(e) => {
                            const nextItems = secDraft.items.map((x, k) =>
                              k === itemIdx ? { ...x, term: e.target.value } : x
                            );
                            setSecDraft({ ...secDraft, items: nextItems });
                          }}
                          data-testid={`cs-item-term-${origIdx}-${itemIdx}`}
                        />
                        <select
                          className="select"
                          style={{ width: 88, height: 28, fontSize: 11.5, padding: '0 4px' }}
                          aria-label="高亮样式"
                          value={draftItem.highlight_color}
                          onChange={(e) => {
                            const nextColor = e.target.value as 'blue' | 'yellow' | 'none';
                            const nextItems = secDraft.items.map((x, k) =>
                              k === itemIdx ? { ...x, highlight_color: nextColor } : x
                            );
                            setSecDraft({ ...secDraft, items: nextItems });
                          }}
                        >
                          <option value="blue">蓝色重点</option>
                          <option value="yellow">黄色警示</option>
                          <option value="none">常规底色</option>
                        </select>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '1px 6px', fontSize: 12, color: 'var(--seal)' }}
                          disabled={secDraft.items.length <= 1}
                          title="移除此条要点"
                          onClick={() => {
                            if (secDraft.items.length <= 1) return;
                            setSecDraft({
                              ...secDraft,
                              items: secDraft.items.filter((_, k) => k !== itemIdx),
                            });
                          }}
                        >
                          ×
                        </button>
                      </div>
                      <textarea
                        className="textarea"
                        rows={2}
                        style={{ fontSize: 12, padding: '5px 8px', minHeight: 48 }}
                        placeholder="核心公式或判定规则（支持 $...$ 数学公式）"
                        value={draftItem.formula_or_rule}
                        onChange={(e) => {
                          const nextItems = secDraft.items.map((x, k) =>
                            k === itemIdx ? { ...x, formula_or_rule: e.target.value } : x
                          );
                          setSecDraft({ ...secDraft, items: nextItems });
                        }}
                        data-testid={`cs-item-rule-${origIdx}-${itemIdx}`}
                      />
                      <input
                        className="input"
                        style={{ height: 27, fontSize: 11.5 }}
                        placeholder="易错提示 / 反例边界（选填）"
                        value={draftItem.trap_note}
                        onChange={(e) => {
                          const nextItems = secDraft.items.map((x, k) =>
                            k === itemIdx ? { ...x, trap_note: e.target.value } : x
                          );
                          setSecDraft({ ...secDraft, items: nextItems });
                        }}
                      />
                    </div>
                  ))}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-surface btn-sm"
                      style={{ fontSize: 11.5, padding: '2px 9px' }}
                      onClick={() =>
                        setSecDraft({
                          ...secDraft,
                          items: [
                            ...secDraft.items,
                            { term: '', formula_or_rule: '', highlight_color: 'blue', trap_note: '' },
                          ],
                        })
                      }
                      data-testid={`btn-cs-add-item-${origIdx}`}
                    >
                      + 新增要点
                    </button>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ fontSize: 11.5, padding: '2px 10px' }}
                        disabled={savingSec}
                        onClick={() => void handleSaveSectionEdit(origIdx)}
                        data-testid={`btn-save-cs-sec-${origIdx}`}
                      >
                        {savingSec ? '保存中…' : '保存 (Ctrl+S)'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: 11.5, padding: '2px 8px' }}
                        disabled={savingSec}
                        onClick={() => {
                          setEditingSecIdx(null);
                          setSecDraft(null);
                        }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
              <div
                className={editingSecIdx === origIdx && secDraft ? 'only-print' : undefined}
                style={{ display: editingSecIdx === origIdx && secDraft ? undefined : 'flex', flexDirection: 'column', gap: 10 }}
              >
                {((editingSecIdx === origIdx && secDraft ? secDraft.items : sec.items) || []).map((it, iIdx) => (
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
