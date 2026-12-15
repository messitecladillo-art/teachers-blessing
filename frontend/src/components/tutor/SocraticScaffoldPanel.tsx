import type { TutorSolution } from '../../types';
import { MathText } from '../MathText';
import './tutor.css';

export function SocraticScaffoldPanel({hints,unlocked,onUnlock,full,onFull,onReset}:{
  hints:TutorSolution['hints'];unlocked:number;onUnlock:(n:number)=>void;
  full:boolean;onFull:()=>void;onReset:()=>void;
}){
  const labels=['直觉破冰提示','核心定理与框架锚点','临界反例与突破口'];
  const list=hints.slice(0,3);
  return <section className="paper-folio socratic-scaffold" aria-label="三级思维脚手架">
    <h3 className="serif-heading">二、三级渐进式启发提示</h3>
    {list.length ? list.map((h,i)=>{
      const open=i<unlocked;
      return <article key={i} className={'scaffold-level '+(open?'unlocked':'locked')}>
        <div className="learning-row"><span className="learning-level">L{i+1}</span><b>{labels[i]}</b>
          <small>{open?'已解锁':'待探索'}</small></div>
        {open ? <div className="learning-reveal"><b>{h.title}</b><MathText text={h.content}/></div>:
          <div className="scaffold-lock"><span aria-hidden>◇</span>
            <button type="button" className="btn btn-surface btn-sm" disabled={i>unlocked}
              onClick={()=>onUnlock(i+1)}>{i===1?'解锁第 2 层点拨':'解锁关键突破'}</button></div>}
      </article>;
    }):<p>本题未返回分层提示，可在下方追问具体卡点。</p>}
    <div className="learning-row"><small>思维探索进度 · 已解锁 {Math.min(unlocked,list.length)} / {list.length} 层</small>
      <progress max={list.length||1} value={Math.min(unlocked,list.length)} aria-label="思维探索进度"/></div>
    <div className="learning-row"><button type="button" className="btn btn-primary" onClick={onFull} data-testid="btn-toggle-full-solution">
      {full?'收起完整推导与答案':'我已思考，展开完整分步推导与答案'}</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>重置思考状态</button></div>
  </section>;
}
