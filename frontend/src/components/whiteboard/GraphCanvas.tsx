import {GhostTrails} from './GhostTrails';
import {prefersReducedMotion} from '../../utils/motion';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { fmt, type Graph, type Template } from './graph';

const width = 540, height = 346;
function ticks(min: number, max: number) {
  const step = [1,2,5,10,20,50].find(n => (max-min)/n <= 12) || 100;
  const out: number[] = [];
  for(let i=Math.ceil(min/step)*step;i<max;i+=step) out.push(i);
  return out;
}

export function GraphCanvas({ model, kind, derivative, grid, tangent, trails=false }: {
  trails?:boolean; model: Graph; kind: Template; derivative: boolean; grid: boolean; tangent: boolean;
}) {
  const previousCase=useRef({kind,count:model.points.length});
  const [ripple,setRipple]=useState<number|null>(null);
  const serial=useRef(0);
  useEffect(()=>{
    const old=previousCase.current;
    if(old.kind!==kind)setRipple(null);
    if(old.kind===kind&&kind!=='sine'&&old.count!==model.points.length&&!prefersReducedMotion())setRipple(++serial.current);
    previousCase.current={kind,count:model.points.length};
  },[kind,model.points.length]);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>{if(media.matches)setRipple(null)};
    media.addEventListener('change',change);return()=>media.removeEventListener('change',change);
  },[]);
  const [hover, setHover] = useState<number>();
  const id = useId();
  const { f,d,xmin,xmax,ymin,ymax,points } = model;
  const X = (x:number) => width*(x-xmin)/(xmax-xmin);
  const Y = (y:number) => height*(ymax-y)/(ymax-ymin);
  const curves = useMemo(() => {
    function path(fn: (x:number)=>number) {
      let result = '';
      for(let i=0;i<=width;i++){
        const x = xmin+(xmax-xmin)*i/width;
        if(kind==='log' && x<=0) continue;
        const y = height*(ymax-fn(x))/(ymax-ymin);
        result += (result ? 'L':'M') + i + ' ' + y.toFixed(2);
      }
      return result;
    }
    return [path(f), kind==='sine' ? path(Math.sin) : derivative ? path(d) : ''];
  }, [model,kind,derivative]);
  const x = hover === undefined ? undefined : xmin + hover*(xmax-xmin);
  const hit = x !== undefined && (kind!=='log'||x>0) ? {x,y:f(x),m:d(x)} : null;
  return <svg className="pm-graph" role="img" aria-label="函数曲线与极值点" viewBox="0 0 540 346"
    onPointerMove={e=>{
      const box=e.currentTarget.getBoundingClientRect();
      setHover((e.clientX-box.left)/box.width);
    }} onPointerLeave={()=>setHover(undefined)}>
    <defs><clipPath id={id}><rect width={width} height={height}/></clipPath></defs>
    {grid && <g className="pm-grid">
      {ticks(xmin,xmax).map(v=><g key={v}><line x1={X(v)} x2={X(v)} y2={height}/>
        {X(v)>10 && X(v)<530 && <text x={X(v)} y={Y(0)+18} textAnchor="middle">{v}</text>}</g>)}
      {ticks(ymin,ymax).map(v=><g key={v}><line y1={Y(v)} y2={Y(v)} x2={width}/>
        {v!==0 && Y(v)>10 && Y(v)<338 && <text x={Math.max(24,X(0)-8)} y={Y(v)+5} textAnchor="end">{v}</text>}</g>)}
    </g>}
    <g stroke="var(--ink-muted)"><line y1={Y(0)} y2={Y(0)} x2={width}/><line x1={X(0)} x2={X(0)} y2={height}/></g>
    <g fill="none" clipPath={'url(#'+id+')'}>
      <GhostTrails model={model} kind={kind} enabled={trails}/>
      {curves[1] && <path d={curves[1]} stroke="var(--teal)" strokeWidth="2" strokeDasharray="7 5"/>}
      <path className="pm-live-curve" d={curves[0]} stroke="var(--pm-line)" strokeWidth="3"/>
      {kind==='log' && points.length>0 && <line x2={width} y1={Y(points[0][1])} y2={Y(points[0][1])} stroke="var(--warn)" strokeDasharray="4 4"/>}
      {hit && <>
        <path d={'M'+X(hit.x)+' 0V346M0 '+Y(hit.y)+'H540'} stroke="var(--ink-muted)" strokeDasharray="4 3"/>
        {tangent && <line x2={width} y1={Y(hit.y+hit.m*(xmin-hit.x))} y2={Y(hit.y+hit.m*(xmax-hit.x))} stroke="var(--seal)" strokeWidth="2"/>}
        <circle cx={X(hit.x)} cy={Y(hit.y)} r={5} fill="var(--seal)"/>
      </>}
    </g>
    {ripple!==null&&<g clipPath={'url(#'+id+')'} aria-hidden="true" pointerEvents="none"><circle key={ripple} className="pm-critical-ripple" cx={X(0)} cy={Y(0)} r="23" fill="none" stroke="var(--role-accent)" strokeWidth="2" onAnimationEnd={()=>setRipple(null)}/></g>}
    {points.map(([px,py],i)=><g key={i} className="pm-extreme">
      <circle cx={X(px)} cy={Y(py)} r={5} fill="var(--warn)" stroke="var(--bg-paper)" strokeWidth="2"/>
      {kind!=='sine' && <text x={Math.max(70,Math.min(470,X(px)))} y={Y(py)+(i?25:-14)} textAnchor="middle">({fmt(px)}, {fmt(py)})</text>}
    </g>)}
    {hit && <g className="pm-hover" transform={'translate('+(X(hit.x)>270?10:347)+' 10)'}>
      <rect width="183" height="54" rx="10" fill="var(--bg-paper)" stroke="var(--border-strong)"/>
      <text x="10" y="21">({fmt(hit.x)}, {fmt(hit.y)})</text>
      <text x="10" y="42">f′(x) = {fmt(hit.m)}</text>
    </g>}
  </svg>;
}
