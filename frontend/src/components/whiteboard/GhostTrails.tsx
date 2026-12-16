import {useEffect,useMemo,useRef,useState} from 'react';
import type {Graph,Template} from './graph';
/** Retain parameter models, then project them into the live coordinate system. */
export function GhostTrails({model,kind,enabled}:{model:Graph;kind:Template;enabled:boolean}){
 const [history,setHistory]=useState<Graph[]>([]);
 const sample=useRef({model,kind,at:0});
 useEffect(()=>{
  const old=sample.current,now=performance.now();
  if(!enabled||old.kind!==kind){sample.current={model,kind,at:now};setHistory(h=>h.length?[]:h);return}
  if(old.model!==model&&now-old.at>=110){
   setHistory(h=>[old.model,...h].slice(0,3));sample.current={model,kind,at:now};
  }
 },[model,kind,enabled]);
 const paths=useMemo(()=>sample.current.kind!==kind?[]:history.map(g=>{
  let d='';
  for(let i=0;i<=180;i++){
   const x=model.xmin+(model.xmax-model.xmin)*i/180;if(kind==='log'&&x<=0)continue;
   const y=346*(model.ymax-g.f(x))/(model.ymax-model.ymin);
   if(!Number.isFinite(y))continue;
   d+=(d?'L':'M')+(i*3)+' '+y.toFixed(2);
  }
  return d;
 }),[history,kind,model.xmin,model.xmax,model.ymin,model.ymax]);
 return enabled?<g className="pm-ghosts" aria-hidden="true" pointerEvents="none">{paths.map((d,i)=><path key={i} d={d} opacity={[.28,.16,.08][i]} stroke="var(--pm-line)" strokeWidth="1.6" strokeDasharray="5 5" fill="none"/>)}</g>:null;
}
