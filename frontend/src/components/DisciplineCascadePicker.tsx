import React, { useEffect, useRef, useState } from 'react';
import { DISCIPLINE_TAXONOMY } from '../data/disciplineTaxonomy';
import { DisciplineDomain } from '../types';
import { IconChevronRight } from './EduIcons';

interface DisciplineCascadePickerProps {
  domainId: string;
  branch: string;
  subject: string;
  gradeLevel: string;
  domains?: DisciplineDomain[];
  defaultExpanded?: boolean;
  onChange: (next: {
    domainId: string;
    domainName: string;
    branch: string;
    subject: string;
    gradeLevel: string;
  }) => void;
}

export const DisciplineCascadePicker: React.FC<DisciplineCascadePickerProps> = ({
  domainId,
  branch,
  subject,
  gradeLevel,
  domains = DISCIPLINE_TAXONOMY,
  defaultExpanded = false,
  onChange,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const activeDomain = domains.find((d) => d.id === domainId) || domains[0];
  const branches = activeDomain?.branches || [];
  const activeBranchObj = branches.find((b) => b.name === branch) || branches[0];

  useEffect(() => {
    if (!expanded || defaultExpanded) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node | null)) {
        setExpanded(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.key !== 'Escape') return;
      if (rootRef.current?.contains(document.activeElement)) {
        e.preventDefault();
        e.stopPropagation();
        setExpanded(false);
        toggleBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [expanded, defaultExpanded]);

  const handleDomainChange = (nextDomainId: string) => {
    const dom = domains.find((d) => d.id === nextDomainId) || domains[0];
    const firstBranch = dom.branches[0];
    const nextSubject =
      dom.id === 'interdisciplinary'
        ? '跨学科主题学习'
        : `${dom.short_name} · ${firstBranch?.name || dom.name}`;
    onChange({
      domainId: dom.id,
      domainName: dom.name,
      branch: firstBranch?.name || '',
      subject: nextSubject,
      gradeLevel: firstBranch?.default_grade || dom.default_grades[0] || gradeLevel,
    });
  };

  const handleBranchChange = (nextBranchName: string) => {
    const brObj = branches.find((b) => b.name === nextBranchName);
    const nextSubject =
      activeDomain.id === 'interdisciplinary'
        ? `跨学科 · ${nextBranchName}`
        : `${activeDomain.short_name} · ${nextBranchName}`;
    onChange({
      domainId: activeDomain.id,
      domainName: activeDomain.name,
      branch: nextBranchName,
      subject: nextSubject,
      gradeLevel: brObj?.default_grade || gradeLevel,
    });
  };

  const summaryText = `${activeBranchObj?.name || branch || activeDomain?.short_name || subject} · ${gradeLevel || '全学段'}`;
  const activeBranchName = activeBranchObj?.name || branch || activeDomain?.name || '';
  const recommendedSubject =
    activeDomain?.id === 'interdisciplinary'
      ? activeBranchName && activeBranchName !== activeDomain.name
        ? `跨学科 · ${activeBranchName}`
        : '跨学科主题学习'
      : `${activeDomain?.short_name || ''} · ${activeBranchName}`.replace(/^\s*·\s*|\s*·\s*$/g, '');
  const isSubjectCustom = Boolean(recommendedSubject && subject.trim() && subject.trim() !== recommendedSubject);

  return (
    <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span className="field-label" style={{ margin: 0 }}>
          适用学科与学段
        </span>
        <button
          ref={toggleBtnRef}
          type="button"
          className="hk-chip-btn"
          style={{ height: 28, padding: '0 10px', fontSize: 12 }}
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          data-testid="cascade-toggle-btn"
        >
          <span style={{ maxWidth: 185, overflow: 'hidden', textOverflow: 'ellipsis' }}>{summaryText}</span>
          <span className={`hk-chevron-rot ${expanded ? 'open' : ''}`}>
            <IconChevronRight size={12} />
          </span>
        </button>
      </div>

      <div className={`hk-accordion-wrap ${expanded ? 'open' : ''}`}>
        <div className="hk-accordion-inner">
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 11px',
              marginTop: 2,
              borderRadius: 10,
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === 'Escape') {
                e.stopPropagation();
                setExpanded(false);
              }
            }}
          >
            <div>
              <label className="field-label">学科门类</label>
              <select
                className="select"
                value={activeDomain?.id || ''}
                onChange={(e) => handleDomainChange(e.target.value)}
                data-testid="cascade-domain-select"
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 8 }}>
              <div>
                <label className="field-label">细分方向</label>
                <select
                  className="select"
                  value={activeBranchObj?.name || branch}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  data-testid="cascade-branch-select"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="field-label">适用学段</label>
                <input
                  className="input"
                  value={gradeLevel}
                  onChange={(e) =>
                    onChange({
                      domainId: activeDomain.id,
                      domainName: activeDomain.name,
                      branch: activeBranchObj?.name || branch,
                      subject,
                      gradeLevel: e.target.value,
                    })
                  }
                  data-testid="cascade-grade-input"
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <label className="field-label" style={{ margin: 0 }}>学科显示名称</label>
                {isSubjectCustom && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 20, padding: '0 6px', fontSize: 11, color: 'var(--accent)' }}
                    onClick={() =>
                      onChange({
                        domainId: activeDomain.id,
                        domainName: activeDomain.name,
                        branch: activeBranchObj?.name || branch,
                        subject: recommendedSubject,
                        gradeLevel,
                      })
                    }
                    data-testid="cascade-reset-subject-btn"
                  >
                    恢复推荐名称
                  </button>
                )}
              </div>
              <input
                className="input"
                value={subject}
                onChange={(e) =>
                  onChange({
                    domainId: activeDomain.id,
                    domainName: activeDomain.name,
                    branch: activeBranchObj?.name || branch,
                    subject: e.target.value,
                    gradeLevel,
                  })
                }
                placeholder={recommendedSubject || '输入学科名称…'}
                data-testid="cascade-subject-input"
              />
            </div>

            {activeDomain?.default_grades && activeDomain.default_grades.length > 0 && (
              <div
                role="radiogroup"
                aria-label="常用学段"
                style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                  const grades = activeDomain.default_grades;
                  if (!grades.length) return;
                  e.preventDefault();
                  const curIdx = Math.max(0, grades.indexOf(gradeLevel));
                  const nextG = grades[(curIdx + (e.key === 'ArrowRight' ? 1 : grades.length - 1)) % grades.length];
                  onChange({
                    domainId: activeDomain.id,
                    domainName: activeDomain.name,
                    branch: activeBranchObj?.name || branch,
                    subject,
                    gradeLevel: nextG,
                  });
                  const container = e.currentTarget;
                  window.requestAnimationFrame(() => {
                    container.querySelector<HTMLButtonElement>(`[data-grade-chip="${nextG}"]`)?.focus();
                  });
                }}
              >
                <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>常用学段：</span>
                {activeDomain.default_grades.map((g, gIdx) => {
                  const isActiveGrade = gradeLevel === g;
                  const isTabStop = isActiveGrade || (!activeDomain.default_grades.includes(gradeLevel) && gIdx === 0);
                  return (
                    <button
                      key={g}
                      type="button"
                      role="radio"
                      aria-checked={isActiveGrade}
                      tabIndex={isTabStop ? 0 : -1}
                      data-grade-chip={g}
                      className={`hk-chip-btn ${isActiveGrade ? 'active' : ''}`}
                      style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                      onClick={() =>
                        onChange({
                          domainId: activeDomain.id,
                          domainName: activeDomain.name,
                          branch: activeBranchObj?.name || branch,
                          subject,
                          gradeLevel: g,
                        })
                      }
                      data-testid={`cascade-grade-chip-${g}`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
