import {useAnimatedScalar} from '../AnimatedNumber';
import type { AnalyticsReport } from '../../types';
export function PsychometricGaugeCard({summary}:{summary:AnalyticsReport['stats']['summary']}){
 const a=summary.cronbach_alpha,s=summary.skewness;
 const animated=useAnimatedScalar(a??0);
 const point=(v:number)=>[110-85*Math.cos(v*Math.PI),110-85*Math.sin(v*Math.PI)];
 const arc=(lo:number,hi:number)=>{const p=point(lo),q=point(hi);return 'M'+p.join(',')+' A85 85 0 '+'0'+' 1 '+q.join(',')};
 const p=point(Math.max(0,Math.min(1,animated)));
 return <section className="an-card an-psychometric">
 <div><h3>Cronbach’s α · 内部一致性</h3><svg viewBox="0 0 220 155" aria-label="信度半圆仪表">
  {[[0,.7,'var(--warn)'],[.7,.8,'var(--accent)'],[.8,1,'var(--success)']].map((v,i)=><path key={i} d={arc(Number(v[0]),Number(v[1]))} stroke={String(v[2])} strokeWidth="12" fill="none"/>)}
  {a!=null&&<line x1="110" y1="110" x2={p[0]} y2={p[1]} stroke="var(--ink-secondary)" strokeWidth="2"/>}
  <text x="110" y="104" textAnchor="middle" className="an-gauge-value">{a==null?'—':animated.toFixed(3)}</text>
  <text x="110" y="143" textAnchor="middle">{a==null?'样本/题量不足，暂不计信度':'信度'+summary.reliability_label}</text>
 </svg><small>α 可为负值，指针仅映射 0–1，数值保留原值。</small></div>
 <div><h3>难度偏度诊断</h3><b>{s==null?'样本不足或分数无变异':s.toFixed(3)+' · '+summary.difficulty_diagnosis}</b>
  <svg viewBox="0 0 320 100" aria-label="偏度标尺"><line x1="20" x2="300" y1="45" y2="45" stroke="var(--border-strong)" strokeWidth="10"/>
  {[-1.5,0,1.5].map(n=><g key={n}><line x1={160+n/1.5*140} x2={160+n/1.5*140} y1="35" y2="55" stroke="var(--ink-muted)"/><text x={160+n/1.5*140} y="77" textAnchor="middle">{n}</text></g>)}
  {s!=null&&<path d={'M'+(160+Math.max(-1.5,Math.min(1.5,s))/1.5*140)+' 22l-7 -11h14z'} fill="var(--role-accent)"/>}
  </svg><p>{s==null?'暂无可用偏度。':s<-.5?'左偏，分数偏高。可检查压轴题是否具有足够梯度。':s>.5?'右偏，分数偏低。建议检查基础题覆盖与前置知识。':'分布梯度较合理，结合区分度评估题目质量。'}</p>
 </div></section>;
}
