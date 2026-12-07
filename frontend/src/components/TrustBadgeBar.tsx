import React, { useState } from 'react';
import { VerificationReport } from '../types';
import { cleanUserFacingText } from '../utils/motion';
import { IconAlertWarn, IconChevronRight, IconCrossCircle, IconShieldLock, IconVerifyCheck } from './EduIcons';
import { MathText } from './MathText';

interface TrustBadgeBarProps {
  verification?: VerificationReport;
  uncertaintyNote?: string;
}

export const TrustBadgeBar: React.FC<TrustBadgeBarProps> = ({ verification, uncertaintyNote }) => {
  const [showChecks, setShowChecks] = useState(false);

  if (!verification) return null;

  const isOk = verification.status === 'verified';
  const isMismatch = verification.status === 'mismatch';
  const rawBadge = cleanUserFacingText(verification.badge);
  const displayBadge =
    !rawBadge || /SymPy|OmniEdu|CAS/i.test(rawBadge)
      ? isOk
        ? '推导与计算已自动核对'
        : '建议复核关键步骤'
      : rawBadge === '推导与计算'
      ? '推导与计算已自动核对'
      : rawBadge;

  const hasChecks = Boolean(verification.checks && verification.checks.length > 0);
  const cleanedDetail = verification.detail ? cleanUserFacingText(verification.detail) : '';
  const hasExpandable = hasChecks || Boolean(cleanedDetail);

  return (
    <div className={isOk ? 'callout-verified' : isMismatch ? 'callout-danger' : 'callout-warn'}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          cursor: hasExpandable ? 'pointer' : undefined,
        }}
        onClick={() => {
          if (hasExpandable) setShowChecks((v) => !v);
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {isOk ? (
            <IconShieldLock size={17} color="var(--success)" />
          ) : (
            <IconAlertWarn size={17} color={isMismatch ? 'var(--seal)' : 'var(--warn)'} />
          )}
          <span style={{ fontWeight: 700, fontSize: 13.5, color: isOk ? 'var(--success)' : isMismatch ? 'var(--seal)' : 'var(--warn)' }}>
            {displayBadge}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }} onClick={(e) => e.stopPropagation()}>
          {hasExpandable && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowChecks((v) => !v)}
              aria-expanded={showChecks}
              style={{ padding: '2px 8px', fontSize: 11.5 }}
              data-testid="trust-badge-expand-btn"
            >
              <span>
                {showChecks
                  ? '收起核对明细'
                  : hasChecks
                  ? `查看核对明细 (${verification.checks!.length})`
                  : '查看核对详情'}
              </span>
              <span className={`hk-chevron-rot ${showChecks ? 'open' : ''}`}>
                <IconChevronRight size={12} />
              </span>
            </button>
          )}
          <span className={`stamp-badge ${isOk ? 'stamp-verified' : isMismatch ? 'stamp-seal' : 'stamp-warn'}`}>
            {isOk ? '计算已核对' : '建议复核'}
          </span>
        </div>
      </div>

      {hasExpandable && (
        <div className={`hk-accordion-wrap ${showChecks ? 'open' : ''}`}>
          <div className="hk-accordion-inner">
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {cleanedDetail && (
                <div
                  style={{
                    fontSize: 12.5,
                    lineHeight: 1.6,
                    color: 'var(--ink-secondary)',
                    background: 'var(--bg-paper)',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--border-hairline)',
                    wordBreak: 'break-word',
                  }}
                >
                  <MathText text={cleanedDetail} />
                </div>
              )}
              {hasChecks &&
                verification.checks!.map((chk, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 7,
                      fontSize: 12.5,
                      lineHeight: 1.55,
                      color: 'var(--ink-secondary)',
                      background: 'var(--bg-paper)',
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: '1px solid var(--border-hairline)',
                      wordBreak: 'break-word',
                    }}
                  >
                    {chk.passed ? (
                      <IconVerifyCheck size={15} color="var(--success)" style={{ marginTop: 2, flexShrink: 0 }} />
                    ) : (
                      <IconCrossCircle size={15} color="var(--seal)" style={{ marginTop: 2, flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <strong>{cleanUserFacingText(chk.label)}：</strong>
                      <MathText inline text={cleanUserFacingText(chk.detail)} />
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {uncertaintyNote && uncertaintyNote !== '无歧义' && (
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--warn)' }}>
          <strong>审题与边界提醒：</strong>
          {cleanUserFacingText(uncertaintyNote)}
        </div>
      )}
    </div>
  );
};
