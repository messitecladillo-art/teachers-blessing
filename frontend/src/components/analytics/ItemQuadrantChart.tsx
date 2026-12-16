import { useState, type CSSProperties } from 'react';
import type { AnalyticsReport } from '../../types';
import { MathText } from '../MathText';
export function ItemQuadrantChart({items,onSelect}:{items:AnalyticsReport['stats']['item_metrics'];onSelect:(item:string)=>void}){
 const [hover,setHover]=useState<number|null>(null);
 const xmin=Math.min(-.2,...items.map(m=>m.discrimination)),ymax=Math.max(.8,...items.map(m=>m.discrimination));
 const minX=Math.min(60,Math.max(0,Math.floor((Math.min(...items.map(m=>m.mastery_pct),100)-12)/10)*10));
 const X=(p:number)=>55+(Math.min(100,Math.max(minX,p))-minX)/(100-minX)*410,Y=(d:number)=>235-(d-xmin)/(ymax-xmin)*190;
 const labels:{x:number;y:number}[]=[];
 const positions=items.map((m,i)=>{
   const x=X(m.mastery_pct),y=Y(m.discrimination);
   const nearby=items.filter(n=>n!==m && Math.hypot(X(n.mastery_pct)-x,Y(n.discrimination)-y)<29);
   const side=nearby.some(n=>Y(n.discrimination)<y)?1:-1;
   const offsets=[0,29,-29,54,-54,79,-79,104,-104];
   const py=offsets.map(n=>y+n*side).find(v=>v>=54 && v<=227 &&
     !labels.some(p=>Math.abs(p.x-x)<32 && Math.abs(p.y-v)<21) &&
     !items.some(n=>n!==m && Math.abs(X(n.mastery_pct)-x)<30 && Math.abs(Y(n.discrimination)-v)<27)) ?? y;
   const label={x,y:py};labels.push(label);return label;
 });
 const advice=(i:number)=>items[i].discrimination>=.3?items[i].mastery_pct<70?'黄金提分攻坚区':'优生拔尖稳固区':items[i].mastery_pct<70?'集体薄弱回炉区':'基础送分达标区';
 return <section className="an-card"><h3>掌握度 × 区分度</h3><small>点击题号带入课件，专项练习可在下方题目明细生成</small><div className="an-chart">
 <svg key={JSON.stringify(items.map(m=>[m.item,m.mastery_pct,m.discrimination,m.full_score]))} viewBox="0 0 500 285" aria-label="题目四象限诊断矩阵">
  {[['var(--warn-soft)',55,45,X(70)-55,Y(.3)-45],['var(--accent-soft)',X(70),45,465-X(70),Y(.3)-45],['var(--bg-muted)',55,Y(.3),X(70)-55,235-Y(.3)],['var(--success-soft)',X(70),Y(.3),465-X(70),235-Y(.3)]].map((v,i)=><rect key={i} x={Number(v[1])} y={Number(v[2])} width={Number(v[3])} height={Number(v[4])} fill={String(v[0])}/>)}
  <line x1={X(70)} x2={X(70)} y1="45" y2="235" className="an-grid"/><line x1="55" x2="465" y1={Y(.3)} y2={Y(.3)} className="an-grid"/>
  {[minX,...[60,70,80,90,100].filter(n=>n>minX)].map(n=><text key={n} x={X(n)} y="253" textAnchor="middle">{n}%</text>)}
  {[xmin,0,.3,.8].map((d,i)=><text key={i} x="48" y={Y(d)+4} textAnchor="end">{d.toFixed(2)}</text>)}
  <text x="55" y="22">Kelley 区分度</text><text x="315" y="276">平均掌握率 →</text>
  <text x="65" y="62">提分攻坚</text><text x="370" y="62">拔尖稳固</text><text x="65" y="225">薄弱回炉</text><text x="370" y="225">基础达标</text>
  {items.map((m,i)=><g className="hk-bubble-enter" style={{'--stagger-index':i} as CSSProperties} key={m.item} role="button" tabIndex={0} aria-label={'Q'+(i+1)+' '+m.item} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)}
   onClick={()=>onSelect(m.item)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(m.item)}}}>
   <circle cx={X(m.mastery_pct)} cy={Y(m.discrimination)} r={Math.min(18,7+Math.sqrt(m.full_score))} fill="var(--role-accent)" opacity=".85" stroke="var(--surface-elevated)" strokeWidth="2"/>
   {positions[i].y!==Y(m.discrimination)&&<line x1={X(m.mastery_pct)} y1={Y(m.discrimination)} x2={positions[i].x} y2={positions[i].y} stroke="var(--ink-muted)"/>}
   <text x={positions[i].x} y={positions[i].y+4} textAnchor="middle" className="an-bubble-label an-bubble-offset">Q{i+1}</text>
  </g>)}
 </svg>
 {hover!=null&&<div className="an-tooltip"><MathText text={items[hover].item}/><div>满分 {items[hover].full_score} · 均分 {items[hover].mean_score}</div><div>掌握率 {items[hover].mastery_pct}% · 区分度 {items[hover].discrimination}</div><b>{advice(hover)}</b></div>}
 </div></section>;
}
