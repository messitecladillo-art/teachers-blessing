import { useState, type CSSProperties } from 'react';
import type { AnalyticsReport } from '../../types';
import './analytics.css';
export function ScoreDistributionChart({stats,selected,onSelect}:{stats:AnalyticsReport['stats'];selected:string|null;onSelect:(b:string)=>void}){
 const [hover,setHover]=useState<number|null>(null),bins=stats.distribution,max=Math.max(1,...bins.map(b=>b.count));
 const x=(p:number)=>48+p*410,y=(n:number)=>222-n/max*165;
 const knots=bins.map((b,i)=>[x((i+.5)/5),y(b.count)]);
 const points=knots.reduce((d,p,i)=>{
   if(!i)return 'M'+p.join(',');
   const prev=knots[i-1],middle=(prev[0]+p[0])/2;
   return d+' C'+middle+','+prev[1]+' '+middle+','+p[1]+' '+p.join(',');
 },'');
 const edges=[0,.2,.4,.6,.8,1];
 return <section className="an-card"><h3>成绩分布与分段趋势</h3><small>五个分段等宽展示 · 曲线连接分段人数</small>
 <div className="an-chart"><svg key={JSON.stringify(bins.map(b=>[b.bucket,b.count]))} viewBox="0 0 500 265" aria-label="成绩分布直方图">
  {[0,.25,.5,.75,1].map(v=><g key={v}><line x1="48" x2="458" y1={y(v*max)} y2={y(v*max)} className="an-grid"/><text x="40" y={y(v*max)+4} textAnchor="end">{(v*max).toFixed(v*max%1?1:0)}</text></g>)}
  <text x="10" y="20">人数</text>
  {bins.map((b,i)=>{
   const l=x(edges[i]),r=x(edges[i+1]),center=(l+r)/2;
   return <g key={b.bucket} role="button" tabIndex={0} aria-label={b.bucket+'，'+b.count+'人，点击分层'} aria-pressed={selected===b.bucket}
    onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)}
    onClick={()=>onSelect(b.bucket)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(b.bucket)}}} data-testid={'analytics-bar-'+b.bucket}>
    <rect className="hk-bar-grow" style={{'--stagger-index':i} as CSSProperties} x={l+3} y={y(b.count)} width={r-l-6} height={222-y(b.count)} rx="5" fill={i===0?'var(--seal)':'var(--role-accent)'} opacity={hover===i||selected===b.bucket?1:.72}/>
    <text x={center} y={y(b.count)-7} textAnchor="middle">{b.count}</text>
    <text x={center} y="245" textAnchor="middle">{b.bucket}</text>
   </g>;
  })}
  {[[.2,'及格 60%'],[.7,'优秀 85%']].map(([n,t])=><g key={t}><line x1={x(Number(n))} x2={x(Number(n))} y1="25" y2="222" stroke="var(--warn)" strokeDasharray="4 4"/><text x={x(Number(n))} y={n===.2?16:29} textAnchor="middle">{t}</text></g>)}
  {<path className="hk-chart-draw hk-trend-draw" pathLength="1" d={points} stroke="var(--teal)" fill="none" strokeWidth="2.5" opacity=".8" pointerEvents="none"/>}
 </svg>
 {hover!=null&&<div className="an-tooltip" role="status">{bins[hover].bucket} · {bins[hover].count} 人 · {(bins[hover].count/(stats.student_count||1)*100).toFixed(1)}%<br/>点击生成该段分层巩固卷</div>}
 </div></section>;
}
