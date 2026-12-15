import { useEffect, useRef } from 'react';
import type { PptSlide } from '../../types';
import { MathText } from '../MathText';
import './ppt.css';
export const layoutLabel=(s:PptSlide,i:number,count:number)=>i===0?'封面':i===count-1?'总结':/goal|objective|agenda/.test(s.layout)?'目标':/chart|diagram|visual|plot/.test(s.layout)?'图示':'推演';
export function PptFilmstripRail({slides,active,onSelect,currentSvg}:{slides:PptSlide[];active:number;onSelect:(i:number)=>void;currentSvg?:string}){
 const refs=useRef<(HTMLButtonElement|null)[]>([]);
 useEffect(()=>{refs.current[active]?.scrollIntoView({block:'nearest',inline:'nearest'})},[active]);
 return <nav className="ppt-filmstrip" aria-label="幻灯片页序缩略图" onKeyDown={e=>{
   if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();const next=Math.max(0,Math.min(slides.length-1,active+(['ArrowDown','ArrowRight'].includes(e.key)?1:-1)));
   onSelect(next);refs.current[next]?.focus();
 }}>
 {slides.map((slide,i)=><button key={i} ref={el=>{refs.current[i]=el}} type="button" aria-current={active===i?'page':undefined}
   className="ppt-film" onClick={()=>onSelect(i)} data-testid={'slide-thumb-'+(i+1)}>
   <span className="ppt-film-meta"><b>{String(i+1).padStart(2,'0')}</b><small>{layoutLabel(slide,i,slides.length)}</small></span>
   <div className="ppt-film-image" aria-hidden dangerouslySetInnerHTML={{__html:i===active?(currentSvg||slide.svg_code):slide.svg_code}}/>
   <MathText text={slide.title}/>
 </button>)}</nav>;
}
