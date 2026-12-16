import { useEffect, useState, type CSSProperties } from 'react';
import type { CalendarTaskItem, CourseRecord } from '../../types';
import { apiJson } from '../../services/api';
import './review.css';
export function EbbinghausReviewStrip({course,onWhiteboard,onCalendar,onQuiz}:{course:CourseRecord;onWhiteboard:()=>void;onCalendar:()=>void;onQuiz:()=>void}){
 const [tasks,setTasks]=useState<CalendarTaskItem[]>([]);
 useEffect(()=>{
   let live=true;apiJson<{tasks:CalendarTaskItem[]}>('/api/tutor/calendar-tasks').then(r=>{if(live)setTasks(r.tasks.filter(t=>t.course_id===course.id))}).catch(()=>{if(live)setTasks([])});
   return()=>{live=false};
 },[course.id]);
 const dates=Object.keys(course.weekly_sessions||{}).filter(k=>course.weekly_sessions[k]>0).sort();
 const base=dates[0]?new Date(dates[0]+'T12:00:00'):new Date(course.created_at*1000);
 const now=new Date(),ordinal=(d:Date)=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
 const age=Math.max(0,Math.floor(ordinal(now)-ordinal(base)))+1;
 const milestones=[1,2,4,7];
 const states=milestones.map((day,i)=>{
   const group=tasks.filter(t=>{const d=new Date(t.date_str+'T12:00:00');return ordinal(d)-ordinal(base)+1===day});
   const done=i===0?course.progress_pct>0:group.length>0&&group.every(t=>t.completed);
   return done?'done':age>=day?'due':'locked';
 });
 const current=states.findIndex(s=>s==='due');
 return <section className="review-strip" aria-label="七天抗遗忘复习节奏">
 <header><div><h3>7 天抗遗忘复习节奏</h3><small>记忆保持曲线为示意 · 完成状态联动本课程学习与日历记录</small></div><button type="button" className="btn btn-ghost btn-sm" onClick={onCalendar}>复习日历 →</button></header>
 <svg key={course.id} viewBox="0 0 800 90" preserveAspectRatio="none" aria-label="复习节奏参考曲线"><path className="hk-chart-draw" pathLength="1" d="M20 12Q70 65 120 74L140 18Q230 60 315 69L340 18Q460 53 500 62L530 18Q660 43 780 52" fill="none" stroke="var(--role-accent)" strokeWidth="2.5"/><path d="M20 12Q70 65 120 74L140 18Q230 60 315 69L340 18Q460 53 500 62L530 18Q660 43 780 52L780 88H20Z" fill="var(--role-accent-soft)"/></svg>
 <div className="review-nodes">{milestones.map((day,i)=><button key={course.id+day} className="hk-stagger-item" style={{'--stagger-index':i} as CSSProperties} type="button" data-state={states[i]} aria-current={current===i?'step':undefined}
   onClick={i===0||i===2?onWhiteboard:i===3?onQuiz:onCalendar}>
   <small>Day {day}</small><b>{['首学建构','黄金巩固','变式强化','综合检测'][i]}</b><span>{states[i]==='done'?'✓ 已完成':current===i?'今日建议复习':states[i]==='locked'?'待解锁 · 可查看安排':'待复习'}</span>
 </button>)}</div>
 </section>;
}
