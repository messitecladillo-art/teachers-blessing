import React from 'react';
import { IconCrossCircle, IconSpinnerOrbit } from './EduIcons';

interface AgentStreamTraceProps {
  isStreaming: boolean;
  stageMessage: string;
  thinkingText?: string;
  errorMessage?: string;
  stopNote?: string;
  onStop?: () => void;
}

/**
 * Clean, calm progress banner. Internal reasoning chains (CoT) are strictly hidden from users.
 */
export const AgentStreamTrace: React.FC<AgentStreamTraceProps> = ({
  isStreaming,
  stageMessage,
  errorMessage,
  stopNote,
  onStop,
}) => {
  if (!isStreaming && !errorMessage && !stopNote) return null;

  return (
    <div
      className="stream-trace hk-view-enter"
      style={
        !isStreaming && !errorMessage && stopNote
          ? { color: 'var(--ink-secondary)', borderLeftColor: 'var(--border-strong)', background: 'var(--bg-subtle)' }
          : undefined
      }
      data-testid="agent-stream-trace"
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {errorMessage ? (
            <IconCrossCircle size={15} color="var(--seal)" />
          ) : isStreaming ? (
            <IconSpinnerOrbit size={15} color="var(--accent)" />
          ) : null}
          <span
            data-testid={!isStreaming && !errorMessage && stopNote ? 'stream-trace-stop-note' : undefined}
            style={{
              fontWeight: 600,
              color: errorMessage ? 'var(--seal)' : isStreaming ? 'var(--ink-primary)' : 'var(--ink-secondary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {errorMessage || (isStreaming ? stageMessage || '正在整理内容…' : stopNote)}
          </span>
        </div>

        {isStreaming && !errorMessage && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <span className="stamp-badge stamp-accent mono-num">进行中</span>
            {onStop && (
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                style={{ padding: '3px 10px', fontSize: 12 }}
                onClick={onStop}
                data-testid="stream-trace-stop-btn"
              >
                ⏹ 停止
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
