import React, { useEffect, useRef, useState } from 'react';
import { IconCopyClip, IconVerifyCheck } from './EduIcons';

interface CopyActionBtnProps {
  text?: string;
  getText?: () => string;
  label?: string;
  copiedLabel?: string;
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
}

export const CopyActionBtn: React.FC<CopyActionBtnProps> = ({
  text,
  getText,
  label = '复制',
  copiedLabel = '已复制',
  compact = false,
  className = 'hk-wb-anchor-chip',
  style,
  testId = 'btn-copy-clean-text',
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const resolved = getText ? getText() : text || '';
    const clean = resolved.trim();
    if (!clean) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
      } else {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard permission block */
    }
  };

  const cleanCopiedText = copiedLabel.replace(/^[✓✔]\s*/, '');

  return (
    <button
      type="button"
      className={className}
      onClick={handleCopy}
      title={copied ? '已复制到剪贴板' : '复制纯文本与公式'}
      data-testid={testId}
      style={{
        marginBottom: 0,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        ...(compact ? { padding: '2px 8px', fontSize: 11.5 } : null),
        ...(copied
          ? {
              color: 'var(--success)',
              borderColor: 'var(--success)',
              background: 'var(--success-soft)',
              transform: 'scale(1.02)',
            }
          : null),
        transition:
          'color 150ms var(--ease-out-expo), background-color 150ms var(--ease-out-expo), border-color 150ms var(--ease-out-expo), transform 140ms var(--ease-spring)',
        ...style,
      }}
    >
      {copied ? <IconVerifyCheck size={13} /> : <IconCopyClip size={13} />}
      <span>{copied ? cleanCopiedText : label}</span>
    </button>
  );
};
