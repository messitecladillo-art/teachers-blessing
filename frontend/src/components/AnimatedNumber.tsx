import {useEffect,useRef,useState} from 'react';
import {prefersReducedMotion} from '../utils/motion';
export function useAnimatedScalar(value:number,durationMs=480){
 const target=Number.isFinite(value)?value:0;
 const [n,setN]=useState(()=>prefersReducedMotion()?target:0);
 const current=useRef(n),reduced=prefersReducedMotion();
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  let raf=0;const from=current.current,start=performance.now();
  const finish=()=>{cancelAnimationFrame(raf);current.current=target;setN(target)};
  const tick=(now:number)=>{const t=Math.min(1,(now-start)/Math.max(1,durationMs));const v=from+(target-from)*(t===1?1:1-Math.pow(2,-10*t));current.current=v;setN(v);if(t<1)raf=requestAnimationFrame(tick)};
  const change=()=>{if(media.matches)finish()};
  media.addEventListener('change',change);
  if(media.matches||durationMs<=0)finish();else raf=requestAnimationFrame(tick);
  return()=>{cancelAnimationFrame(raf);media.removeEventListener('change',change)};
 },[target,durationMs]);
 return reduced?target:n;
}
export function AnimatedNumber({value,decimals=0,durationMs=480,prefix='',suffix='',className=''}:{value:number;decimals?:number;durationMs?:number;prefix?:string;suffix?:string;className?:string}){
 const n=useAnimatedScalar(value,durationMs),places=Math.min(20,Math.max(0,decimals));
 const text=(Number.isFinite(value)?value:0).toFixed(places);
 return <span className={'hk-animated-number '+className} aria-label={prefix+text+suffix} style={{fontVariantNumeric:'tabular-nums',display:'inline-block',minWidth:(prefix+text+suffix).length+'ch'}}><span aria-hidden="true">{prefix+n.toFixed(places)+suffix}</span></span>;
}
