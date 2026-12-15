import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PptSlide } from '../../types';
import { MathText } from '../MathText';
export function PptCinemaPreviewModal({slides,index,onSelect,onClose,currentSvg,notes}:{slides:PptSlide[];index:number;onSelect:(i:number)=>void;onClose:()=>void;currentSvg:string;notes:string}){
 const ref=useRef<HTMLDialogElement>(null);
 const [prompter,setPrompter]=useState(false);
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[]);
 return createPortal(<dialog ref={ref} className="ppt-cinema" aria-label="影院全屏预演" onCancel={e=>{e.preventDefault();onClose()}}
   onKeyDown={e=>{
     e.stopPropagation();
     if(e.nativeEvent.isComposing||['INPUT','TEXTAREA'].includes((e.target as HTMLElement).tagName))return;
     if(e.key==='ArrowRight'||e.key===' '){e.preventDefault();onSelect(Math.min(slides.length-1,index+1))}
     if(e.key==='ArrowLeft'){e.preventDefault();onSelect(Math.max(0,index-1))}
   }}>
   <header><b>{slides[index]?.title}</b><button type="button" className="btn btn-surface btn-sm" onClick={onClose}>退出预演 · Esc</button></header>
   <div className="ppt-cinema-slide" dangerouslySetInnerHTML={{__html:currentSvg||slides[index]?.svg_code||''}}/>
   {prompter&&<aside className="ppt-prompter" aria-label="演讲提词器"><b>演讲提词器 · 第 {index+1} 页</b><MathText text={notes||'本页暂无讲稿。'}/></aside>}
   <footer><button type="button" className="btn btn-surface btn-sm" disabled={index===0} onClick={()=>onSelect(index-1)}>← 上一页</button>
     <b aria-live="polite">{index+1} / {slides.length}</b>
     <button type="button" className="btn btn-surface btn-sm" disabled={index===slides.length-1} onClick={()=>onSelect(index+1)}>下一页 →</button>
     <button type="button" className="btn btn-surface btn-sm" aria-pressed={prompter} onClick={()=>setPrompter(v=>!v)}>演讲提词器</button></footer>
 </dialog>,document.body);
}
