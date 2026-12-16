import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { AnalyticsReport } from '../../types';
import { MathText } from '../MathText';
type Stats=AnalyticsReport['stats'];
export function StudentCohortDrawer({alias,stats,onClose,onPractice,onTutor}:{alias:string;stats:Stats;onClose:()=>void;onPractice:(topics:string[])=>void;onTutor:(prompt:string)=>void}){
 const ref=useRef<HTMLDialogElement>(null),student=stats.students?.find(s=>s.alias===alias);
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[]);
 const weak=student?[...stats.item_metrics].sort((a,b)=>(student.item_scores[a.item]/a.full_score)-(student.item_scores[b.item]/b.full_score)).slice(0,2):[];
 const high=student?1+(stats.students||[]).filter(s=>s.total>student.total).length:0;
 const low=student?(stats.students||[]).filter(s=>s.total>=student.total).length:0;
 return createPortal(<dialog ref={ref} className="an-drawer hk-drawer-slide" aria-label="个体学情透视与提分处方" onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
 <div className="an-student-scroll"><header><h2>{alias} · 个体学情</h2><button type="button" className="btn btn-ghost" aria-label="关闭学生抽屉" onClick={onClose}>✕</button></header>
 {!student?<p>这份历史报告未保存个体明细，请导入原始成绩表重新分析。</p>:<>
 <div className="an-student-summary"><b>{student.total} / {stats.full_score} 分</b><span>班级排名 {high===low?high:high+'–'+low}</span><span>较均分 {(student.total-stats.summary.mean).toFixed(2)} 分</span></div>
 <small>实线为个人得分率，淡色为班级平均掌握率</small>
 {stats.item_metrics.map(m=><div className="an-student-item" key={m.item}><MathText text={m.item}/><div><span>个人 {(student.item_scores[m.item]/m.full_score*100).toFixed(1)}%</span><progress max={m.full_score} value={student.item_scores[m.item]}/></div>
 <div><span>班级 {m.mastery_pct}%</span><progress className="an-class-average" max="100" value={m.mastery_pct}/></div></div>)}
 <h3>优先补齐 TOP2</h3>{weak.map(m=><MathText key={m.item} text={m.item}/>)}
 </>}
 </div>
 {student && <div className="an-actions"><button type="button" className="btn btn-primary" onClick={()=>onPractice(weak.map(m=>m.item))}>为该生生成个体靶向练习 →</button>
 <button type="button" className="btn btn-surface" onClick={()=>onTutor('请用苏格拉底式提问引导我复盘薄弱点。脱敏代号 '+alias+'，本次 '+student.total+' 分。优先考点 '+weak.map(m=>m.item).join('、'))}>进入错题苏格拉底辅导 →</button></div>
 }
 </dialog>,document.body);
}
