import React, { useEffect, useState } from 'react';
import { IconCrossCircle, IconSpinnerOrbit, IconStopSquare, IconVerifyCheck } from './EduIcons';
import { cleanUserFacingText } from '../utils/motion';
import { MathText } from './MathText';
import './verification.css';

interface AgentStreamTraceProps {
  isStreaming: boolean;
  stageMessage: string;
  thinkingText?: string;
  errorMessage?: string;
  stopNote?: string;
  onStop?: () => void;
  /** Zero-based stage index. Durations are in milliseconds. */
  activeStepIndex?: number;
  stageDurations?: Partial<Record<number, number>>;
}

const stages = [
  ['知识与教学法检索', /检索|知识库|教材|教学法|上下文|解析|脱敏|读取/],
  ['教研逻辑与内容构建', /生成|起草|构思|推导|组卷|编写|排版|绘制/],
  ['SymPy 符号引擎验算', /核对|核验|验算|校验|复查|审校|检查/],
  ['自修复与成品封装', /修正|修复|重写|编译|导出|封装|完成/],
] as const;

function Pipeline({ stageMessage, activeStepIndex, stageDurations, onStop }: AgentStreamTraceProps) {
  const [start] = useState(Date.now);
  const [now, setNow] = useState(start);
  const [run, setRun] = useState<{ step: number; since: number; times: Record<number, number> }>({
    step: -1, since: start, times: {},
  });
  const detected = stages.reduce((index, [,pattern], i) => pattern.test(stageMessage) ? i : index, -1);
  const step = activeStepIndex == null ? Math.max(0, run.step, detected) : Math.max(0, Math.min(3, activeStepIndex));
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    const time = Date.now();
    setRun(prev => prev.step === step ? prev : {
      step, since: time,
      times: prev.step < 0 ? prev.times : { ...prev.times, [prev.step]: time - prev.since },
    });
  }, [step]);

  return <div className="vr-pipeline hk-live-pipeline" data-live="true">
    <div className="vr-row">
      <strong>教研进度 · {step + 1}/4</strong>
      <span data-testid="stream-trace-elapsed">已用 {Math.floor((now-start)/1000)}s</span>
      {onStop && <button type="button" className="btn btn-danger-soft btn-sm" onClick={onStop} data-testid="stream-trace-stop-btn">
        <IconStopSquare size={12} />停止
      </button>}
    </div>
    <ol>{stages.map(([title],i) => {
      const ms = stageDurations?.[i] ?? run.times[i];
      const done = i < step && ms != null;
      return <li key={title} aria-current={step === i ? 'step' : undefined} className={done ? 'vr-done' : ''}>
        <span>{done ? <IconVerifyCheck size={17} /> : step === i ? <IconSpinnerOrbit size={17} /> : i+1}</span>
        <b>{title}</b>
        <small>{done ? (ms/1000).toFixed(1) + 's' : step === i ? '进行中' : step > i ? '未记录' : '待命'}</small>
      </li>;
    })}</ol>
    <MathText text={cleanUserFacingText(stageMessage) || '正在整理内容…'} />
  </div>;
}

// Display only public stage events. Never render thinkingText.
export const AgentStreamTrace: React.FC<AgentStreamTraceProps> = props => {
  const { isStreaming, errorMessage, stopNote } = props;
  if (!isStreaming && !errorMessage && !stopNote) return null;
  return <div role={errorMessage ? 'alert' : 'status'} data-testid="agent-stream-trace" className="vr-trace">
    {errorMessage ? <div className="callout-danger"><IconCrossCircle size={16} /> {cleanUserFacingText(errorMessage)}</div>
      : isStreaming ? <Pipeline {...props} />
      : <div className="callout-warn" data-testid="stream-trace-stop-note">{cleanUserFacingText(stopNote)}</div>}
  </div>;
};
