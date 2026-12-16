import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {prefersReducedMotion} from '../utils/motion';

export function RoleSweep({role}:{role:'teacher'|'student'}){
 const prev=useRef(role),seq=useRef(0);
 const [wave,setWave]=useState<{id:number;x:number;y:number;size:number;role:string}|null>(null);
 useEffect(()=>{
  if(prev.current===role)return;prev.current=role;
  if(prefersReducedMotion()){setWave(null);return}
  let second=0;
  const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
   const box=document.querySelector('[aria-label="工作台视角"] [aria-selected="true"]')?.getBoundingClientRect();
   setWave({id:++seq.current,x:box?box.left+box.width/2:innerWidth/2,y:box?box.top+box.height/2:30,size:2*Math.hypot(innerWidth,innerHeight),role});
  })});
  return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second)};
 },[role]);
 useEffect(()=>{if(!wave)return;const id=setTimeout(()=>setWave(w=>w?.id===wave.id?null:w),520);return()=>clearTimeout(id)},[wave]);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const change=()=>{if(media.matches)setWave(null)};
  media.addEventListener('change',change);return()=>media.removeEventListener('change',change);
 },[]);
 return wave?createPortal(<div className="hk-role-wave-wrap no-print" data-glass-skip="" aria-hidden="true">
  <svg width="100%" height="100%" viewBox={'0 0 '+innerWidth+' '+innerHeight}>
   <g transform={'translate('+wave.x+' '+wave.y+')'}>
    <g key={wave.id} data-wave-role={wave.role} className="hk-role-wave" style={{'--wave-scale':wave.size/120} as CSSProperties} onAnimationEnd={()=>setWave(w=>w?.id===wave.id?null:w)}>
     <circle r="60" fill="none" stroke="currentColor" strokeWidth="12" opacity=".2"/>
     <circle r="60" fill="none" stroke="currentColor" strokeWidth="6" opacity=".5"/>
     <circle r="60" fill="none" stroke="currentColor" strokeWidth="2"/>
    </g>
   </g>
  </svg>
 </div>,document.body):null;
}
