import React from 'react';
import { IconCrossCircle, IconSpinnerOrbit } from './EduIcons';

interface AgentStreamTraceProps {
  isStreaming: boolean;
  stageMessage: string;
  thinkingText?: string;
  errorMessage?: string;
}

/**
 * Clean, calm progress banner. Internal reasoning chains (CoT) are strictly hidden from users.
 */
export const AgentStreamTrace: React.FC<AgentStreamTraceProps> = ({
  isStreaming,
  stageMessage,
  errorMessage,
}) => {
  if (!isStreaming && !errorMessage) return null;

  return (
    <div className="stream-trace hk-view-enter" data-testid="agent-stream-trace">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {errorMessage ? (
            <IconCrossCircle size={15} color="var(--seal)" />
          ) : (
            <IconSpinnerOrbit size={15} color="var(--accent)" />
          )}
          <span
            style={{
              fontWeight: 600,
              color: errorMessage ? 'var(--seal)' : 'var(--ink-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {errorMessage || stageMessage || '正在整理内容…'}
          </span>
        </div>

        {isStreaming && !errorMessage && (
          <span className="stamp-badge stamp-accent mono-num">进行中</span>
        )}
      </div>
    </div>
  );
};
