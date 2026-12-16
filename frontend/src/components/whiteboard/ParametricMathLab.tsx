import {prefersReducedMotion} from '../../utils/motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MathText } from '../MathText';
import { GraphCanvas } from './GraphCanvas';
import { fmt, graph, type Graph, type Template } from './graph';
import './whiteboard.css';

const templates = {
  log: ['含参对数导数', '$f(x)=\\ln x-ax,\\quad x>0$'],
  cubic: ['三次函数极值', '$f(x)=x^3-3ax+1$'],
  sine: ['三角函数变换', '$f(x)=A\\sin(\\omega x+\\varphi)$'],
};
const limits = {log:[-1.5,3], cubic:[-1.5,2.5], sine:[.5,2.5]};
function Panel({kind,a,w,phi,model}:{kind:Template; a:number; w:number; phi:number; model:Graph}) {
  const activeCase=kind==='sine'?-1:Number(a>0);
  const previous=useRef({kind,activeCase});
  const [pulse,setPulse]=useState<number|null>(null);
  useEffect(()=>{
    if(previous.current.kind===kind && previous.current.activeCase!==activeCase)setPulse(activeCase);
    else if(previous.current.kind!==kind)setPulse(null);
    previous.current={kind,activeCase};
  },[kind,activeCase]);
  if(kind==='sine') return <aside>
    <h4>图像变换</h4>
    <article data-active="true"><b>振幅 {fmt(a)}　初相 {fmt(phi)}</b>
      <MathText text={'最小正周期 $T=\\frac{2\\pi}{\\omega}$ ≈ '+fmt(2*Math.PI/w)}/>
      <div>虚线对照　y = sin x</div>
    </article>
    <article><b>视窗内最值点</b>
      {[a,-a].map(y=><p key={y}>{y>0?'最高':'最低'}　y = {fmt(y)}<br/>x ≈ {model.points.filter(p=>p[1]===y).map(p=>fmt(p[0])).join('、')}</p>)}
    </article>
  </aside>;
  const log = kind==='log';
  const r = fmt(Math.sqrt(Math.max(0,a)));
  const p = fmt(model.points[0]?.[0] ?? 0);
  const details = a<=0 ? (log?'在 (0, +∞) 递增，无极值。':'在全实数域递增，无极值。')
    : log ? '递增 (0, '+p+')，递减 ('+p+', +∞)，极大值 '+fmt(model.points[0][1])
    : '递增 (−∞, −'+r+') 和 ('+r+', +∞)，递减 (−'+r+', '+r+')。极大值 '+fmt(model.points[0][1])+'，极小值 '+fmt(model.points[1][1]);
  const cases = log ? [
    "$f'(x)=\\frac{1-ax}{x}>0$，在 $(0,+\\infty)$ 上递增，无极值。",
    "驻点 $x_0=1/a$。在 $(0,1/a)$ 递增，在 $(1/a,+\\infty)$ 递减。极大值 $-\\ln a-1$。",
  ] : [
    "$f'(x)=3(x^2-a)\\ge 0$，全实数域递增，无极值。",
    "驻点 $x=\\pm\\sqrt a$，导数符号依次为正、负、正。极大值与极小值分别为 $1\\pm2a\\sqrt a$。",
  ];
  return <aside><h4>分类讨论</h4>{cases.map((text,i)=>{
    const active = Number(a>0)===i;
    return <article key={i} data-active={active} className={active && pulse===i?'pm-case-pulse':undefined} onAnimationEnd={e=>{if(e.target===e.currentTarget)setPulse(null)}}>
      <b>{i?'②　a > 0':'①　a ≤ 0'}{active && <small>当前激活</small>}</b>
      <MathText text={text}/>
      {active && <div className="pm-reading">a = {fmt(a)} 时，{details}</div>}
    </article>;
  })}</aside>;
}

export function ParametricMathLab({initialTemplate='log'}:{initialTemplate?:Template}){
  const [kind,setKind]=useState<Template>(initialTemplate);
  const [a,setA]=useState(1);
  const [w,setW]=useState(1);
  const [phi,setPhi]=useState(0);
  const [speed,setSpeed]=useState(1);
  const direction=useRef(-1);
  const scan=useRef(1);
  const [playing,setPlaying]=useState(false);
  const [reduced,setReduced]=useState(prefersReducedMotion);
  useEffect(()=>{
    const media=window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync=()=>{setReduced(media.matches);if(media.matches)setPlaying(false)};
    sync();media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync);
  },[]);
  const [derivative,setDerivative]=useState(true);
  const [trails,setTrails]=useState(true);
  const [grid,setGrid]=useState(true);
  const [tangent,setTangent]=useState(false);
  const [min,max]=limits[kind];
  const model=useMemo(()=>graph(kind,a,w,phi),[kind,a,w,phi]);
  const sine=kind==='sine';
  useEffect(()=>{
    if(!playing) return;
    let frame:number, last=performance.now();
    function advance(time:number) {
      let current=scan.current+direction.current*Math.max(0,Math.min(64,time-last))*speed*(max-min)/6000;
      last=time;
      if(current<=min || current>=max) direction.current=current<=min?1:-1;
      current=Math.min(max,Math.max(min,current));
      scan.current=current;
      // Manual input snaps to 0.05. Interpolate the plot between those ticks.
      setA(Math.abs(current)<.005 ? 0 : current);
      frame=requestAnimationFrame(advance);
    }
    frame=requestAnimationFrame(advance);
    return ()=>cancelAnimationFrame(frame);
  },[playing,speed,kind]);
  function slider(label:string,value:number,lo:number,hi:number,update:(n:number)=>void,step=.05) {
    return <label className="pm-slider"><b>{label}</b>
      <input type="range" aria-label={label} min={lo} max={hi} step={step} value={value}
        onChange={e=>{setPlaying(false);update(e.target.valueAsNumber)}}/>
      <output>{fmt(value)}</output></label>;
  }
  return <section className="pm-lab">
    <div className="pm-row">{(Object.keys(templates) as Template[]).map(k=>
      <button key={k} type="button" aria-pressed={k===kind} onClick={()=>{setPlaying(false);direction.current=-1;setKind(k);setA(1)}}>{templates[k][0]}</button>)}</div>
    <div className="pm-layout">
      <div>
        <div className="pm-heading"><MathText text={templates[kind][1]}/></div>
        <GraphCanvas trails={trails&&!reduced} model={model} kind={kind} grid={grid} derivative={derivative} tangent={tangent}/>
        {slider(sine?'A':'a',a,min,max,setA)}
        {sine ? <>{slider('ω',w,.5,3,setW)}{slider('φ',phi,-3.14,3.14,setPhi,.01)}</> :
          <div className="pm-row">{[-.5,0,1,2].map(n=><button type="button" key={n} aria-pressed={a===n}
            onClick={()=>{setPlaying(false);setA(n)}}>a = {n}{n===0?' (临界点)':''}</button>)}</div>}
      </div>
      <div className="pm-panel">
        <Panel {...{kind,a,w,phi,model}}/>
        <div className="pm-row pm-controls">
          <button className="pm-play" disabled={reduced} title={reduced?'系统已减少动态效果，可手动调节参数':undefined} type="button" onClick={()=>{scan.current=a;setPlaying(!playing)}}>{playing?'⏸ 暂停':'▶ 自动演示'}</button>
          <select aria-label="演示倍速" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
            {[.5,1,1.5].map(n=><option value={n} key={n}>{n}x</option>)}
          </select>
          {!sine && <button type="button" aria-pressed={derivative} onClick={()=>setDerivative(!derivative)}>导函数 f′(x)</button>}
          <button type="button" aria-pressed={tangent} onClick={()=>setTangent(!tangent)}>动态切线</button>
          <button type="button" aria-pressed={trails} onClick={()=>setTrails(!trails)}>残影轨迹</button>
          <button type="button" aria-pressed={grid} onClick={()=>setGrid(!grid)}>网格与刻度</button>
        </div>
      </div>
    </div>
  </section>;
}
