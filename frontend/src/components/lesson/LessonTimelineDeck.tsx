import { useState } from 'react';
import type { LessonContent } from '../../types';
import { MathText } from '../MathText';
import './lesson.css';
const stamp=(seconds:number)=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(Math.round(seconds%60)).padStart(2,'0');
export function LessonTimelineDeck({lesson}:{lesson:LessonContent}){
 const [reference,setReference]=useState(false);
 const steps=lesson.teaching_steps||[];
 const weights=steps.map(s=>Number(s.duration.match(/\d+(?:\.\d+)?/)?.[0])||0);
 const total=weights.reduce((a,b)=>a+b,0),fallback=total===0;
 const values=weights.map(w=>reference||fallback?45*(fallback?1/Math.max(1,steps.length):w/total):w);
 let elapsed=0;
 return <section className="lesson-timeline" aria-label="教学环节时间轴">
 <header><div><b>{reference||fallback?'45 分钟参考配比':total+' 分钟课堂节奏'}</b><small>{reference||fallback?'按原环节比例估算，原教案与导出时长保持不变':'依据教案环节时长'}</small></div>
 <button type="button" className="btn btn-ghost btn-sm" aria-pressed={reference} onClick={()=>setReference(v=>!v)}>{reference?'返回原教案时长':'查看 45 分钟参考配比'}</button></header>
 <div className="lesson-rhythm">{steps.map((s,i)=><span key={i} style={{flex:values[i]||1,background:'var(--lesson-tone'+i%4+')'}} title={s.phase+' · '+values[i].toFixed(1)+'m'}>{s.phase} {values[i].toFixed(1)}m</span>)}</div>
 {steps.map((step,i)=>{
  const start=elapsed;elapsed+=values[i]*60;
  return <article className="lesson-timeline-step" key={i}>
    <div className="lesson-time"><b>{stamp(start)} – {stamp(elapsed)}</b><span style={{background:'var(--lesson-tone'+i%4+')'}}/>{step.duration}</div>
    <div className="lesson-step-card"><h4><MathText text={step.phase}/></h4>
      <div className="lesson-activities"><div><b>教师活动</b><MathText text={step.teacher_activity}/></div><div><b>学生活动</b><MathText text={step.student_activity}/></div><div><b>设计意图</b><MathText text={step.design_intent}/></div></div>
      <details><summary>板书要点与提问话术</summary><b>板书参考</b><MathText text={lesson.blackboard_design||'本教案未提供板书设计。'}/><b>本环节话术参考</b><MathText text={step.teacher_activity}/></details>
    </div>
  </article>;
 })}
 {!steps.length&&<p>本教案尚未提供教学流程。</p>}
 </section>;
}
