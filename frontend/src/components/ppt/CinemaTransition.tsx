import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {MathText} from '../MathText';
import {prefersReducedMotion} from '../../utils/motion';

function exitSvg(html:string,prefix:string){
 const ids=new Set<string>();
 const scoped=html.replace(/\bid=(["'])(.*?)\1/g,(_,q,id)=>{ids.add(id);return 'id='+q+prefix+id+q});
 return scoped.replace(/url\(#([^)]+)\)/g,(all,id)=>ids.has(id)?'url(#'+prefix+id+')':all)
  .replace(/(href|xlink:href)=(["'])#([^"']+)\2/g,(all,attr,q,id)=>ids.has(id)?attr+'='+q+'#'+prefix+id+q:all);
}
export function CinemaTransition({html,index,notes,showNotes}:{html:string;index:number;notes:string;showNotes:boolean}){
 const last=useRef({html,index,notes}),serial=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [out,setOut]=useState<{html:string;notes:string;id:number}|null>(null),[direction,setDirection]=useState(0);
 useLayoutEffect(()=>{
   const previous=last.current;
   if(previous.index!==index){
     clearTimeout(timer.current);
     if(prefersReducedMotion()){setOut(null);setDirection(0)}
     else{const id=++serial.current;setOut({html:exitSvg(previous.html,'exit-'+id+'-'),notes:previous.notes,id});setDirection(index>previous.index?1:-1);timer.current=setTimeout(()=>setOut(null),300)}
   }
   last.current={html,index,notes};
 },[html,index,notes]);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 return <>
   <div className="ppt-cinema-slide cinema-depth" style={{'--slide-direction':direction||1} as CSSProperties}>
    {out&&<div key={'exit-'+out.id} className="ppt-cinema-layer cinema-exit" aria-hidden="true" dangerouslySetInnerHTML={{__html:out.html}}/>}
    <div key={index} className={'ppt-cinema-layer'+(direction?' cinema-enter':'')} dangerouslySetInnerHTML={{__html:html}}/>
   </div>
   {showNotes&&<aside className="ppt-prompter cinema-notes" aria-label="演讲提词器">
    <b>演讲提词器 · 第 {index+1} 页</b>
    <div className="cinema-note-stack">{out&&<div className="cinema-note-exit" aria-hidden="true"><MathText text={out.notes||'本页暂无讲稿。'}/></div>}
    <div key={index} className="cinema-note-enter"><MathText text={notes||'本页暂无讲稿。'}/></div></div>
   </aside>}
 </>;
}
