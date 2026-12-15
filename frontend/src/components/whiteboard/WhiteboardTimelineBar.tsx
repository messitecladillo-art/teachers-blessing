import { useEffect, useRef, useState } from 'react';
import { MathText } from '../MathText';
import './whiteboard.css';

interface TimelineProps {
  steps: {block:{id:string; heading:string}}[];
  current:number;
  onJump:(n:number)=>void;
  onLab:()=>void;
  onQuiz:()=>void;
  children:React.ReactNode;
}

export function WhiteboardTimelineBar({steps,current,onJump,onLab,onQuiz,children}:TimelineProps){
  const [collapsed,setCollapsed]=useState(false);
  const active=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    active.current?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[current,collapsed]);
  return <section className="wb-time" aria-label="授课微格时间轴">
    <div className="wb-time-head">
      <button type="button" aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>
        {collapsed?'展开':'折叠'} · 步骤 {current+1} / {steps.length}
      </button>
      {children}
      <progress max={steps.length} value={current+1} aria-label="讲次进度"/>
      <button type="button" data-testid="wb-time-lab" onClick={onLab}>动态数形演示</button>
      <button type="button" data-testid="wb-time-quiz" onClick={onQuiz}>发起随堂测</button>
    </div>
    {!collapsed && <>
      <div className="wb-time-steps">
        <button type="button" data-testid="wb-prev-step-btn" disabled={current===0} onClick={()=>onJump(current-1)}>← 上一步</button>
        <div className="wb-time-track">{steps.map(({block},i)=>
          <button key={block.id} type="button" ref={current===i?active:null} title={block.heading}
            aria-current={current===i?'step':undefined} onClick={()=>onJump(i)}>
            <span className={i<current?'wb-time-done':''}>{i<current?'●':'○'} {i+1}</span>
            <MathText inline text={block.heading || '板书'}/>
          </button>)}</div>
        <button type="button" data-testid="wb-next-step-btn" disabled={current>=steps.length-1} onClick={()=>onJump(current+1)}>下一步 →</button>
      </div>
    </>}
  </section>;
}
