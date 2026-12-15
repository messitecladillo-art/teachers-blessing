import React, { useState } from 'react';
import type { VerificationReport } from '../types';
import { IconAlertWarn, IconBookmarkPlus, IconShieldLock } from './EduIcons';
import { VerificationInspectorDrawer, CheckList, describeReport, BoundaryNote } from './VerificationInspectorDrawer';
import './verification.css';

interface TrustBadgeBarProps {
  initialOpen?: boolean;
  verification?: VerificationReport;
  uncertaintyNote?: string;
}

export const TrustBadgeBar: React.FC<TrustBadgeBarProps> = ({ verification, uncertaintyNote, initialOpen }) => {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(Boolean(initialOpen));
  if (!verification) return null;
  const { tone, title } = describeReport(verification);
  const Icon = tone === 'source' ? IconBookmarkPlus : ['review', 'danger'].includes(tone) ? IconAlertWarn : IconShieldLock;
  const count = verification.checks?.length;
  const canExpand = Boolean(count || verification.detail);
  return <section className="vr-stamp" data-tone={tone}>
    <div className="vr-row">
      <strong className="vr-title"><Icon size={19} />{title}</strong>
      <div className="vr-actions">
        {canExpand && <button type="button" className="btn btn-ghost btn-sm" data-testid="trust-badge-expand-btn"
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起核对明细' : count ? '查看核对明细 (' + count + ')' : '查看核对详情'}
        </button>}
        <button type="button" className="vr-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {tone === 'repaired' ? '查看纠错对比 →' : '展开透视抽屉'}
        </button>
      </div>
    </div>
    {expanded && <CheckList report={verification} />}
    <BoundaryNote note={uncertaintyNote} />
    {open && <VerificationInspectorDrawer report={verification} note={uncertaintyNote} onClose={() => setOpen(false)} />}
  </section>;
};
