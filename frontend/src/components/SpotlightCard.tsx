import {createElement,useEffect,useRef,type HTMLAttributes,type PointerEvent} from 'react';
import {prefersReducedMotion} from '../utils/motion';

type Props=HTMLAttributes<HTMLElement>&{as?:'div'|'button'|'article';tilt?:boolean;type?:'button';disabled?:boolean};
export function SpotlightCard({as='div',tilt=false,className='',children,onPointerMove,onPointerLeave,...props}:Props){
 const ref=useRef<HTMLElement>(null),raf=useRef(0),point=useRef({x:0,y:0});
 const box=useRef<DOMRect|null>(null);
 const reset=()=>{cancelAnimationFrame(raf.current);raf.current=0;box.current=null;const el=ref.current;if(el){delete el.dataset.spotActive;el.style.setProperty('--spot-rx','0deg');el.style.setProperty('--spot-ry','0deg')}};
 useEffect(()=>{const m=window.matchMedia('(prefers-reduced-motion: reduce)');const change=()=>{if(m.matches)reset()};m.addEventListener('change',change);return()=>{cancelAnimationFrame(raf.current);m.removeEventListener('change',change)}},[]);
 const move=(e:PointerEvent<HTMLElement>)=>{
  onPointerMove?.(e);
  if(e.pointerType!=='mouse'||prefersReducedMotion()||!window.matchMedia('(hover:hover)').matches)return;
  point.current={x:e.clientX,y:e.clientY};if(!box.current)box.current=ref.current!.getBoundingClientRect();
  if(raf.current)return;
  raf.current=requestAnimationFrame(()=>{
   raf.current=0;const el=ref.current,b=box.current;if(!el||!b)return;
   const x=Math.max(0,Math.min(1,(point.current.x-b.left)/b.width)),y=Math.max(0,Math.min(1,(point.current.y-b.top)/b.height));
   const angle=document.documentElement.dataset.presentation==='on'?2.1:3.5;
   el.style.setProperty('--spot-x',(x*100)+'%');el.style.setProperty('--spot-y',(y*100)+'%');
   el.style.setProperty('--spot-rx',((.5-y)*2*angle)+'deg');el.style.setProperty('--spot-ry',((x-.5)*2*angle)+'deg');
   el.dataset.spotActive='true';
  });
 };
 return createElement(as,{...props,ref,className:className+' hk-spotlight'+(tilt?' hk-spot-tilt':''),onPointerMove:move,onPointerLeave:(e:PointerEvent<HTMLElement>)=>{onPointerLeave?.(e);reset()}},children);
}
